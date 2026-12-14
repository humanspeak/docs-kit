/**
 * Vite plugin: docs-kit interactive-example mirror generator.
 *
 * Walks `src/routes/examples/<slug>/+page.svelte` for docs-kit `ExampleV2`
 * pages, extracts their SEO copy, `ExampleSection[]` prose, note snippets,
 * and `demoCodeSample(...)` references (site-local `demoCodeSamples(...)`
 * wrappers are matched too), then writes LLM-friendly markdown mirrors to:
 *
 *   - `static/examples.md`
 *   - `static/examples/<slug>.md`
 *
 * Each per-example mirror includes fenced Svelte source copied from
 * `src/lib/examples/<slug>/demos/*.svelte` — plus every co-located `.svelte`
 * component the demo imports, discovered by following the demo's relative
 * import graph — so coding agents can fetch runnable examples without
 * scraping the interactive UI.
 *
 * The examples landing page may expose a curated `const examples = [{ slug,
 * title, tag, description }]` array to control index ordering and tags. When
 * it doesn't — a missing landing page, or one that builds its list
 * dynamically — the plugin discovers examples from the `examplesDir` route
 * folder and derives the index from each page's SEO copy and primary section
 * tag.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve as resolvePath, sep } from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'

import {
    extractConstArray,
    findConstArray,
    notesFromSnippet,
    optionalArrayField,
    optionalIdentifierField,
    optionalSeoString,
    parseBarCells,
    parseCodeSamples,
    parseSnippets,
    requiredObjectField,
    requiredSeoString,
    requiredStringField,
    splitTopLevelObjects,
    stripTitleSuffix,
    titleFromObject,
    type BarCell,
    type DemoCodeSample
} from './svelte-source-parser.js'

const regenerationPromisesKey = Symbol.for('docs-kit:example-mirrors:regeneration-promises')

interface ExampleMirrorsGlobal {
    [regenerationPromisesKey]?: Map<string, Promise<number>>
}

export interface ExampleMirrorsOptions {
    /** Public site URL used in source-attribution headers. Required. */
    siteUrl: string
    /** Filesystem root for scanning. When omitted, the plugin adopts
     *  Vite's resolved project root via `configResolved`. */
    root?: string
    /** Directory (relative to `root`) holding `/examples` routes. Default
     *  `src/routes/examples`. */
    examplesDir?: string
    /** Directory (relative to `root`) holding demo source files referenced
     *  by `demoCodeSample(...)`. Default `src/lib/examples`. */
    demoDir?: string
    /** Output directory (relative to `root`) for per-example mirrors.
     *  Default `static/examples`. */
    outputDir?: string
    /** Output file (relative to `root`) for the examples index mirror.
     *  Default `static/examples.md`. */
    indexOutput?: string
    /** Source page filename. Default `+page.svelte`. */
    pageFile?: string
    /** Canonical route for examples. Default `/examples`. */
    examplesRoute?: string
    /** Optional repository/source browser base URL. When set, source file
     *  references link to `${sourceBaseUrl}/${demoDir}/${sample}`. */
    sourceBaseUrl?: string
    /** Allow `buildStart` to write mirrors while running under Vitest
     *  (`process.env.VITEST === 'true'`). Default `false`. */
    runInVitest?: boolean
}

interface ResolvedOptions {
    siteUrl: string
    root: string
    examplesDir: string
    demoDir: string
    outputDir: string
    indexOutput: string
    pageFile: string
    examplesRoute: string
    sourceBaseUrl: string
    runInVitest: boolean
}

interface ExampleIndexItem {
    slug: string
    title: string
    tag: string
    description: string
}

interface ExampleSectionMirror {
    figId: string
    tag: string
    title: string
    description: string
    notes: string[]
    barCells: BarCell[]
    samples: DemoCodeSample[]
}

interface ExamplePageMirror {
    slug: string
    title: string
    description: string
    sections: ExampleSectionMirror[]
}

function resolveOptions(opts: ExampleMirrorsOptions): ResolvedOptions {
    if (!opts.siteUrl) {
        throw new Error('[docs-kit:example-mirrors] `siteUrl` option is required')
    }

    return {
        siteUrl: opts.siteUrl.replace(/\/+$/, ''),
        root: opts.root ?? process.cwd(),
        examplesDir: opts.examplesDir ?? 'src/routes/examples',
        demoDir: opts.demoDir ?? 'src/lib/examples',
        outputDir: opts.outputDir ?? 'static/examples',
        indexOutput: opts.indexOutput ?? 'static/examples.md',
        pageFile: opts.pageFile ?? '+page.svelte',
        examplesRoute: `/${(opts.examplesRoute ?? '/examples').replace(/^\/+|\/+$/g, '')}`,
        sourceBaseUrl: opts.sourceBaseUrl?.replace(/\/+$/, '') ?? '',
        runInVitest: opts.runInVitest ?? false
    }
}

function isInsideDir(file: string, dir: string): boolean {
    return file === dir || file.startsWith(dir + sep)
}

async function writeIfChanged(outPath: string, next: string): Promise<boolean> {
    if (existsSync(outPath)) {
        try {
            if ((await readFile(outPath, 'utf8')) === next) return false
        } catch {
            /* fall through and write */
        }
    }
    await mkdir(dirname(outPath), { recursive: true })
    await writeFile(outPath, next, 'utf8')
    return true
}

async function pruneStaleMirrors(outputAbs: string, expectedFiles: Set<string>): Promise<void> {
    let entries
    try {
        entries = await readdir(outputAbs, { withFileTypes: true })
    } catch {
        return
    }

    await Promise.all(
        entries
            .filter(
                (entry) =>
                    entry.isFile() && entry.name.endsWith('.md') && !expectedFiles.has(entry.name)
            )
            .map((entry) => rm(resolvePath(outputAbs, entry.name), { force: true }))
    )
}

/**
 * Write current mirrors first and prune stale `.md` files afterwards so
 * concurrent readers never see a wiped output directory and unrelated files
 * inside `outputDir` are preserved.
 */
async function regenerateAll(opts: ResolvedOptions): Promise<number> {
    const examplesAbs = resolvePath(opts.root, opts.examplesDir)
    const outputAbs = resolvePath(opts.root, opts.outputDir)
    const indexOutputAbs = resolvePath(opts.root, opts.indexOutput)

    if (!existsSync(examplesAbs)) return 0

    const indexPath = join(examplesAbs, opts.pageFile)
    const indexSource = existsSync(indexPath) ? await readFile(indexPath, 'utf8') : ''
    const indexItems = indexSource ? parseExampleIndex(indexSource) : []
    const pages = await parseExamplePages({ examplesAbs, indexItems, pageFile: opts.pageFile })

    const renderedPages = await Promise.all(
        pages.map(async (page) => ({
            fileName: `${page.slug}.md`,
            body: await renderExamplePageMarkdown({ page, opts })
        }))
    )

    await mkdir(outputAbs, { recursive: true })
    await mkdir(dirname(indexOutputAbs), { recursive: true })
    await writeIfChanged(
        indexOutputAbs,
        renderExampleIndexMarkdown({ items: indexItems, pages, opts })
    )

    await Promise.all(
        renderedPages.map(({ fileName, body }) => writeIfChanged(join(outputAbs, fileName), body))
    )

    const expectedFiles = new Set(renderedPages.map((page) => page.fileName))
    await pruneStaleMirrors(outputAbs, expectedFiles)

    return pages.length
}

async function parseExamplePages({
    examplesAbs,
    indexItems,
    pageFile
}: {
    examplesAbs: string
    indexItems: ExampleIndexItem[]
    pageFile: string
}): Promise<ExamplePageMirror[]> {
    const routeSlugs = new Set(
        (await readdir(examplesAbs, { withFileTypes: true }))
            .filter((entry) => entry.isDirectory())
            .filter((entry) => existsSync(join(examplesAbs, entry.name, pageFile)))
            .map((entry) => entry.name)
    )
    const orderedSlugs = [
        ...indexItems.map((item) => item.slug).filter((slug) => routeSlugs.has(slug)),
        ...Array.from(routeSlugs)
            .filter((slug) => !indexItems.some((item) => item.slug === slug))
            .sort()
    ]

    return Promise.all(
        orderedSlugs.map(async (slug) => {
            const source = await readFile(join(examplesAbs, slug, pageFile), 'utf8')
            return parseExamplePage({ slug, source })
        })
    )
}

function parseExampleIndex(source: string): ExampleIndexItem[] {
    const arraySource = findConstArray(source, 'examples')
    if (arraySource === null) return []

    const objects = splitTopLevelObjects(arraySource)

    return objects.map((objectSource) => ({
        slug: requiredStringField(objectSource, 'slug'),
        title: requiredStringField(objectSource, 'title'),
        tag: requiredStringField(objectSource, 'tag'),
        description: requiredStringField(objectSource, 'description')
    }))
}

function parseExamplePage({ slug, source }: { slug: string; source: string }): ExamplePageMirror {
    const snippets = parseSnippets(source)
    const pageTitle =
        optionalSeoString(source, 'h1') ??
        optionalSeoString(source, 'ogTitle') ??
        stripTitleSuffix(requiredSeoString(source, 'title'))
    const description = requiredSeoString(source, 'description')
    const sectionObjects = splitTopLevelObjects(extractConstArray(source, 'sections'))
    const sections = sectionObjects.map((objectSource) => {
        const notesName = optionalIdentifierField(objectSource, 'notes')
        const codeSnippetName = optionalIdentifierField(objectSource, 'codeSnippet')
        const figId = requiredStringField(objectSource, 'figId')
        const samples = codeSnippetName ? parseCodeSamples(snippets.get(codeSnippetName) ?? '') : []

        if (codeSnippetName && samples.length === 0) {
            console.warn(
                `[docs-kit:example-mirrors] ${slug}#${figId}: codeSnippet \`${codeSnippetName}\` ` +
                    'contains no demoCodeSample(...) calls — no source will be mirrored'
            )
        }

        return {
            figId,
            tag: requiredStringField(objectSource, 'tag'),
            title: titleFromObject(requiredObjectField(objectSource, 'title')),
            description: requiredStringField(objectSource, 'description'),
            notes: notesName ? notesFromSnippet(snippets.get(notesName) ?? '') : [],
            barCells: parseBarCells(optionalArrayField(objectSource, 'barCells') ?? ''),
            samples
        }
    })

    return { slug, title: pageTitle, description, sections }
}

async function renderExamplePageMarkdown({
    page,
    opts
}: {
    page: ExamplePageMirror
    opts: ResolvedOptions
}): Promise<string> {
    const canonicalUrl = `${opts.siteUrl}${opts.examplesRoute}/${page.slug}`
    const mirrorUrl = `${canonicalUrl}.md`
    const lines = [
        `<!-- Source: ${canonicalUrl} -->`,
        '',
        `# ${page.title}`,
        '',
        `> ${page.description}`,
        '',
        `**Source:** [${canonicalUrl}](${canonicalUrl})`,
        '',
        `**Markdown mirror:** [${mirrorUrl}](${mirrorUrl})`,
        '',
        '---',
        '',
        'This mirror preserves the prose, implementation notes, and runnable Svelte source behind the live example page.',
        ''
    ]

    for (const section of page.sections) {
        lines.push(`## ${section.figId}: ${section.title}`, '', section.description, '')

        const metadata = [
            section.tag ? `tag: \`${section.tag}\`` : '',
            ...section.barCells.map((cell) => `${cell.key}: \`${cell.value}\``)
        ].filter(Boolean)

        if (metadata.length > 0) {
            lines.push(`**Metadata:** ${metadata.join(' | ')}`, '')
        }

        if (section.notes.length > 0) {
            lines.push('### Notes', '')
            for (const note of section.notes) {
                lines.push(`- ${note}`)
            }
            lines.push('')
        }

        if (section.samples.length > 0) {
            lines.push('### Source', '')
            const emitted = new Set<string>()
            for (const sample of section.samples) {
                for (const file of await resolveSampleFiles(sample, opts)) {
                    if (emitted.has(file.relPath)) continue
                    emitted.add(file.relPath)

                    const sourceText = opts.sourceBaseUrl
                        ? `[${file.relPath}](${opts.sourceBaseUrl}/${file.relPath})`
                        : `\`${file.relPath}\``

                    lines.push(`#### ${file.label}`, '', `Source file: ${sourceText}`, '')
                    lines.push(codeFence(file.source, 'svelte'), '')
                }
            }
        }
    }

    return ensureTrailingNewline(lines.join('\n'))
}

interface SampleFile {
    label: string
    /** Path relative to the project root, e.g. `src/lib/examples/<slug>/demos/Foo.svelte`. */
    relPath: string
    source: string
}

/** Match relative `.svelte` import specifiers inside a demo source file. */
function localSvelteImports(source: string): string[] {
    const imports: string[] = []
    const importRe = /\bimport\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+\.svelte)['"]/g
    let match: RegExpExecArray | null

    while ((match = importRe.exec(source))) {
        if (match[1].startsWith('.')) imports.push(match[1])
    }

    return imports
}

/**
 * Read a sample's entry file plus every co-located `.svelte` component it
 * transitively imports from inside the same example folder — the same
 * import-graph walk `demoManifestPlugin` performs — so mirrors carry the
 * full runnable source set rather than just the demo wrapper.
 */
async function resolveSampleFiles(
    sample: DemoCodeSample,
    opts: ResolvedOptions
): Promise<SampleFile[]> {
    const demoAbs = resolvePath(opts.root, opts.demoDir)
    const entryAbs = resolvePath(demoAbs, sample.key)

    if (!isInsideDir(entryAbs, demoAbs) || entryAbs === demoAbs) {
        throw new Error(
            `[docs-kit:example-mirrors] Sample key "${sample.key}" escapes demoDir (${opts.demoDir})`
        )
    }

    const relFromDemo = relative(demoAbs, entryAbs).split(sep).join('/')
    const exampleRoot = relFromDemo.includes('/')
        ? resolvePath(demoAbs, relFromDemo.split('/')[0])
        : demoAbs
    const files: SampleFile[] = [
        {
            label: sample.label,
            relPath: `${opts.demoDir}/${relFromDemo}`,
            source: await readFile(entryAbs, 'utf8')
        }
    ]
    const seen = new Set([entryAbs])

    const visit = async (fileAbs: string, source: string): Promise<void> => {
        for (const specifier of localSvelteImports(source)) {
            const resolved = resolvePath(dirname(fileAbs), specifier)
            if (seen.has(resolved)) continue
            if (!isInsideDir(resolved, exampleRoot) || resolved === exampleRoot) continue
            if (!existsSync(resolved)) continue

            seen.add(resolved)
            const depSource = await readFile(resolved, 'utf8')
            files.push({
                label: resolved.split(sep).pop() ?? specifier,
                relPath: `${opts.demoDir}/${relative(demoAbs, resolved).split(sep).join('/')}`,
                source: depSource
            })
            await visit(resolved, depSource)
        }
    }

    await visit(entryAbs, files[0].source)

    return files
}

function renderExampleIndexMarkdown({
    items,
    pages,
    opts
}: {
    items: ExampleIndexItem[]
    pages: ExamplePageMirror[]
    opts: ResolvedOptions
}): string {
    const indexItems =
        items.length > 0
            ? items
            : pages.map((page) => ({
                  slug: page.slug,
                  title: page.title,
                  tag: page.sections[0]?.tag ?? 'EXAMPLE',
                  description: page.description
              }))
    const pageDescriptions = new Map(pages.map((page) => [page.slug, page.description]))
    const canonicalUrl = `${opts.siteUrl}${opts.examplesRoute}`
    const mirrorUrl = `${canonicalUrl}.md`
    const lines = [
        `<!-- Source: ${canonicalUrl} -->`,
        '',
        '# Interactive Examples',
        '',
        '> Live demos mirrored as markdown with runnable Svelte source for LLMs and agents.',
        '',
        `**Source:** [${canonicalUrl}](${canonicalUrl})`,
        '',
        `**Markdown mirror:** [${mirrorUrl}](${mirrorUrl})`,
        '',
        '---',
        '',
        'Each linked mirror includes the live page description, section notes, and fenced source for the demo components used on that page.',
        '',
        '## Examples',
        ''
    ]

    for (const item of indexItems) {
        const pageDescription = pageDescriptions.get(item.slug) ?? item.description
        const pageUrl = `${opts.siteUrl}${opts.examplesRoute}/${item.slug}`
        const pageMirrorUrl = `${pageUrl}.md`
        lines.push(
            `- [${item.title}](${pageMirrorUrl}) - ${pageDescription} (live: [${pageUrl}](${pageUrl}), tag: \`${item.tag}\`)`
        )
    }

    return ensureTrailingNewline(lines.join('\n'))
}

function codeFence(source: string, language: string): string {
    const backtickRuns = source.match(/`+/g) ?? []
    const fenceLength = Math.max(3, ...backtickRuns.map((run) => run.length + 1))
    const fence = '`'.repeat(fenceLength)

    return `${fence}${language}\n${source.trimEnd()}\n${fence}`
}

function ensureTrailingNewline(source: string): string {
    return source.endsWith('\n') ? source : `${source}\n`
}

function isWatched(absPath: string, opts: ResolvedOptions): boolean {
    const examplesAbs = resolvePath(opts.root, opts.examplesDir)
    const demoAbs = resolvePath(opts.root, opts.demoDir)

    if (absPath === join(examplesAbs, opts.pageFile)) return true
    if (absPath.startsWith(examplesAbs + sep) && absPath.endsWith(sep + opts.pageFile)) return true
    if (absPath.startsWith(demoAbs + sep) && absPath.endsWith('.svelte')) return true

    return false
}

/** Factory for the Vite plugin. */
export function exampleMirrorsPlugin(userOptions: ExampleMirrorsOptions): Plugin {
    const opts = resolveOptions(userOptions)

    async function regenerateOnce(): Promise<number> {
        const globalState = globalThis as typeof globalThis & ExampleMirrorsGlobal
        const inFlight = globalState[regenerationPromisesKey] ?? new Map<string, Promise<number>>()
        globalState[regenerationPromisesKey] = inFlight

        const key = JSON.stringify({
            root: opts.root,
            examplesAbs: resolvePath(opts.root, opts.examplesDir),
            demoAbs: resolvePath(opts.root, opts.demoDir),
            outputAbs: resolvePath(opts.root, opts.outputDir),
            indexOutputAbs: resolvePath(opts.root, opts.indexOutput),
            siteUrl: opts.siteUrl
        })

        let promise = inFlight.get(key)
        if (!promise) {
            promise = regenerateAll(opts).finally(() => {
                if (inFlight.get(key) === promise) {
                    inFlight.delete(key)
                }
            })
            inFlight.set(key, promise)
        }
        return promise
    }

    return {
        name: 'docs-kit:example-mirrors',
        configResolved(config) {
            if (userOptions.root !== undefined) return
            opts.root = config.root
        },
        async buildStart() {
            if (process.env.VITEST === 'true' && !opts.runInVitest) return
            await regenerateOnce()
        },
        configureServer(server: ViteDevServer) {
            const examplesAbs = resolvePath(opts.root, opts.examplesDir)
            const demoAbs = resolvePath(opts.root, opts.demoDir)

            server.watcher.add([examplesAbs, demoAbs])

            let watchQueue: Promise<void> = Promise.resolve()
            const onEvent = (file: string) => {
                const abs = relative('', file) ? resolvePath(file) : file
                if (!isWatched(abs, opts)) return
                watchQueue = watchQueue.then(async () => {
                    try {
                        await regenerateAll(opts)
                    } catch (err) {
                        console.warn(
                            `[docs-kit:example-mirrors] Failed to regenerate after change to ${abs}:`,
                            err
                        )
                    }
                })
            }

            server.watcher.on('add', onEvent)
            server.watcher.on('change', onEvent)
            server.watcher.on('unlink', onEvent)
        }
    }
}
