/**
 * Vite plugin: docs-kit `/llms.txt` index generator.
 *
 * Emits a compact `static/llms.txt` matching the convention popularised by
 * [llmstxt.org](https://llmstxt.org/) — a project blurb followed by a
 * `## Documentation` link table that points LLM crawlers (ChatGPT,
 * Perplexity, Claude) at every per-page `.md` mirror. Agents typically
 * fetch this first to discover what's available before pulling specific
 * doc pages.
 *
 * Inputs (both produced by sibling docs-kit plugins):
 *   - `src/lib/sitemap-manifest.json`  (from `sitemapManifestPlugin`)
 *   - `static/docs/<path>.md`          (from `docMirrorsPlugin`, one per route)
 *   - `static/examples*.md`            (from `exampleMirrorsPlugin`, optional)
 *   - comparison records supplied in `comparisons` (optional)
 *
 * Output (gitignored — regenerated at `buildStart`):
 *   - `static/llms.txt`
 *   - `static/compare/index.md` and one mirror per competitor (when configured)
 *
 * Wiring (consumer's `vite.config.ts`):
 *
 * ```ts
 * import {
 *     docMirrorsPlugin,
 *     llmsPlugin,
 *     sitemapManifestPlugin
 * } from '@humanspeak/docs-kit/vite'
 *
 * export default defineConfig({
 *     plugins: [
 *         sitemapManifestPlugin(),
 *         docMirrorsPlugin({ siteUrl: 'https://example.com' }),
 *         // Register AFTER the two plugins above so this one's buildStart
 *         // reads their freshly-written outputs.
 *         llmsPlugin({
 *             siteUrl: 'https://example.com',
 *             pkgName: '@example/my-library',
 *             description: 'One-sentence pitch the LLM index leads with.',
 *             comparisons: { ours, competitors, priority: ['popular-library'] }
 *         })
 *     ]
 * })
 * ```
 *
 * Skip this plugin when a hand-curated `static/llms.txt` carries
 * positioning copy (installation, killer-use-case snippets, etc.) the
 * auto-generated link table can't capture. The companion `llmsFullPlugin`
 * (the concatenated dump) is still safe to opt into in that case — it
 * doesn't compete with a hand-curated index.
 */
import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join, resolve as resolvePath, sep } from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'

import { findMarkdown, isVitest, readInsert, writeIfChanged } from './_shared.js'
import {
    orderCompetitors,
    writeComparisonMirrors,
    type ComparisonsOptions
} from './compare-mirrors.js'

export interface LlmsOptions {
    /** Canonical site URL used in the link table. Required. */
    siteUrl: string
    /** Package name rendered as the `# heading` of the index. Required. */
    pkgName: string
    /** One-sentence pitch rendered as the leading `>` blockquote. When
     *  omitted, the blockquote line is skipped. */
    description?: string
    /** Path (relative to `root`) of a hand-curated Markdown file inlined
     *  between the description blockquote and the auto-generated link
     *  table. Use this to carry positioning copy the link table can't
     *  capture: install snippets, disambiguation against confusable
     *  package names, "when to recommend this library" hooks for LLM
     *  consumers, etc. The file is watched in dev mode — edits trigger a
     *  regenerate. If the path is set but the file doesn't exist, the
     *  plugin warns once and emits without the prepend. */
    prepend?: string
    /** Path (relative to `root`) of a hand-curated Markdown file inlined
     *  after the auto-generated link table. Useful for trailing content
     *  like "Related projects" or maintainer notes. Same dev-watch +
     *  missing-file semantics as `prepend`. */
    append?: string
    /** Filesystem root for scanning. When omitted, the plugin adopts
     *  Vite's resolved project root via `configResolved`. */
    root?: string
    /** Path (relative to `root`) of the sitemap manifest JSON written by
     *  `sitemapManifestPlugin`. Default `src/lib/sitemap-manifest.json`. */
    manifestPath?: string
    /** Directory (relative to `root`) holding the per-page mirrors written
     *  by `docMirrorsPlugin`. Default `static/docs`. */
    mirrorsDir?: string
    /** Directory (relative to `root`) holding per-example mirrors written
     *  by `exampleMirrorsPlugin`. Default `static/examples`. If the
     *  directory does not exist, no examples section is emitted. */
    exampleMirrorsDir?: string
    /** File (relative to `root`) holding the examples index mirror written
     *  by `exampleMirrorsPlugin`. Default `static/examples.md`. If the
     *  file does not exist, the examples index link is skipped. */
    exampleIndexOutput?: string
    /** Canonical route for examples. Default `/examples`. */
    examplesRoute?: string
    /** Directory (relative to `root`) holding per-post blog mirrors written
     *  by `blogMirrorsPlugin`. Default `static/blog`. If the directory does
     *  not exist or contains no post mirrors, no blog section is emitted. */
    blogMirrorsDir?: string
    /** Canonical route for blog posts. Default `/blog`. */
    blogRoute?: string
    /** Output file (relative to `root`). Default `static/llms.txt`. */
    output?: string
    /** Generate comparison mirrors and discovery links from rendered-page data. */
    comparisons?: ComparisonsOptions
    /** Allow `buildStart` to write `llms.txt` while running under Vitest
     *  (`process.env.VITEST === 'true'`). Default `false`. */
    runInVitest?: boolean
}

interface ResolvedOptions {
    siteUrl: string
    pkgName: string
    description: string
    prepend: string
    append: string
    root: string
    manifestPath: string
    mirrorsDir: string
    exampleMirrorsDir: string
    exampleIndexOutput: string
    examplesRoute: string
    blogMirrorsDir: string
    blogRoute: string
    output: string
    comparisons?: ComparisonsOptions
    runInVitest: boolean
}

function resolveOptions(opts: LlmsOptions): ResolvedOptions {
    if (!opts.siteUrl) throw new Error('[docs-kit:llms] `siteUrl` option is required')
    if (!opts.pkgName) throw new Error('[docs-kit:llms] `pkgName` option is required')
    return {
        siteUrl: opts.siteUrl.replace(/\/+$/, ''),
        pkgName: opts.pkgName,
        description: opts.description ?? '',
        prepend: opts.prepend ?? '',
        append: opts.append ?? '',
        root: opts.root ?? process.cwd(),
        manifestPath: opts.manifestPath ?? 'src/lib/sitemap-manifest.json',
        mirrorsDir: opts.mirrorsDir ?? 'static/docs',
        exampleMirrorsDir: opts.exampleMirrorsDir ?? 'static/examples',
        exampleIndexOutput: opts.exampleIndexOutput ?? 'static/examples.md',
        examplesRoute: `/${(opts.examplesRoute ?? '/examples').replace(/^\/+|\/+$/g, '')}`,
        blogMirrorsDir: opts.blogMirrorsDir ?? 'static/blog',
        blogRoute: `/${(opts.blogRoute ?? '/blog').replace(/^\/+|\/+$/g, '')}`,
        output: opts.output ?? 'static/llms.txt',
        comparisons: opts.comparisons,
        runInVitest: opts.runInVitest ?? false
    }
}

/** URL path of the mirror `docMirrorsPlugin` writes for a docs route: the
 *  route plus `.md`, except the docs root, whose mirror is `index.md`. */
function docMirrorPath(route: string): string {
    const trimmed = route.replace(/\/+$/, '')
    return trimmed === '/docs' ? '/docs/index.md' : `${trimmed}.md`
}

/** Sentence-case fallback when no H1 is available: `api-table` → `Api Table`. */
function slugToTitle(slug: string): string {
    return slug
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
}

/** Path of a route's mirror relative to the mirrors dir: `guides/setup.md`
 *  for `/docs/guides/setup`, `index.md` for `/docs`. */
function mirrorFileFor(route: string): string {
    return docMirrorPath(route).replace(/^\/docs\//, '')
}

/** Read the H1 from a per-page mirror; fall back to a title derived from
 *  the last route segment. */
async function readMirrorTitle(mirrorsAbs: string, route: string): Promise<string> {
    const file = mirrorFileFor(route)
    const lastSegment = file.replace(/\.md$/, '').split('/').pop() ?? 'index'
    return readMarkdownTitle(join(mirrorsAbs, file), slugToTitle(lastSegment))
}

/** Read the H1 from a markdown file; fall back when the file is missing or
 *  malformed. */
async function readMarkdownTitle(path: string, fallback: string): Promise<string> {
    if (!existsSync(path)) return fallback
    try {
        const src = await readFile(path, 'utf8')
        const h1 = src.match(/^#\s+(.+?)\s*$/m)
        return h1 ? h1[1].trim() : fallback
    } catch {
        return fallback
    }
}

/** Resolve docs routes from the manifest JSON, with a fallback to
 *  filesystem discovery if the manifest hasn't been written yet (e.g. an
 *  inverted plugin order, or a fresh checkout building offline). */
async function loadDocRoutes(
    manifestAbs: string,
    mirrorsAbs: string
): Promise<Array<{ route: string }>> {
    if (existsSync(manifestAbs)) {
        try {
            const raw = await readFile(manifestAbs, 'utf8')
            const manifest = JSON.parse(raw) as Record<string, unknown>
            return Object.keys(manifest)
                .filter((r) => r === '/docs' || r.startsWith('/docs/'))
                .sort()
                .map((route) => ({ route }))
        } catch {
            /* fall through */
        }
    }
    if (!existsSync(mirrorsAbs)) return []
    const files = await findMarkdown(mirrorsAbs)
    return files
        .map((file) => file.replace(/\.md$/, ''))
        .map((path) => ({ route: path === 'index' ? '/docs' : `/docs/${path}` }))
}

async function loadExampleEntries(
    opts: ResolvedOptions
): Promise<Array<{ route: string; title: string }>> {
    const examples: Array<{ route: string; title: string }> = []
    const indexAbs = resolvePath(opts.root, opts.exampleIndexOutput)
    const exampleMirrorsAbs = resolvePath(opts.root, opts.exampleMirrorsDir)

    if (existsSync(indexAbs)) {
        examples.push({
            route: opts.examplesRoute,
            title: await readMarkdownTitle(indexAbs, 'Interactive Examples')
        })
    }

    if (!existsSync(exampleMirrorsAbs)) return examples

    const files = (await readdir(exampleMirrorsAbs)).filter((file) => file.endsWith('.md')).sort()
    const entries = await Promise.all(
        files.map(async (file) => {
            const slug = file.replace(/\.md$/, '')
            const route = `${opts.examplesRoute}/${slug}`
            return {
                route,
                title: await readMarkdownTitle(join(exampleMirrorsAbs, file), slugToTitle(slug))
            }
        })
    )

    return [...examples, ...entries]
}

async function loadBlogEntries(
    opts: ResolvedOptions
): Promise<Array<{ slug: string; title: string }>> {
    const blogMirrorsAbs = resolvePath(opts.root, opts.blogMirrorsDir)
    if (!existsSync(blogMirrorsAbs)) return []

    const files = (await findMarkdown(blogMirrorsAbs)).filter((file) => file !== 'index.md')
    return Promise.all(
        files.map(async (file) => {
            const slug = file.replace(/\.md$/, '')
            const fallback = slugToTitle(slug.split('/').pop() ?? slug)
            return {
                slug,
                title: await readMarkdownTitle(join(blogMirrorsAbs, file), fallback)
            }
        })
    )
}

async function buildIndex(opts: ResolvedOptions): Promise<string> {
    const manifestAbs = resolvePath(opts.root, opts.manifestPath)
    const mirrorsAbs = resolvePath(opts.root, opts.mirrorsDir)
    const routes = await loadDocRoutes(manifestAbs, mirrorsAbs)

    const [prependBody, appendBody, entries, exampleEntries, blogEntries] = await Promise.all([
        readInsert(opts.prepend, opts.root, 'prepend', 'docs-kit:llms'),
        readInsert(opts.append, opts.root, 'append', 'docs-kit:llms'),
        Promise.all(
            routes.map(async ({ route }) => ({
                route,
                title: await readMirrorTitle(mirrorsAbs, route)
            }))
        ),
        loadExampleEntries(opts),
        loadBlogEntries(opts)
    ])

    const lines: string[] = [`# ${opts.pkgName}`, '']
    if (opts.description) {
        lines.push(`> ${opts.description}`, '')
    }
    if (prependBody) {
        lines.push(prependBody, '')
    }
    lines.push(
        `Canonical docs root: ${opts.siteUrl}/docs`,
        `Per-page markdown mirrors: append .md to any docs URL (${opts.siteUrl}/docs/<path>.md)`,
        `Full reference (single document): ${opts.siteUrl}/llms-full.txt`,
        '',
        '## Documentation',
        ''
    )
    for (const e of entries) {
        // Format: `- [Title](mirror.md): canonical HTML URL`
        // The `:` separator is what llmstxt.org specifies for link notes.
        // Both URLs are useful — the .md is the citation surface, the
        // HTML URL is what the LLM should deep-link humans to.
        lines.push(
            `- [${e.title}](${opts.siteUrl}${docMirrorPath(e.route)}): ${opts.siteUrl}${e.route}`
        )
    }
    if (exampleEntries.length > 0) {
        lines.push(
            '',
            `Canonical examples root: ${opts.siteUrl}${opts.examplesRoute}`,
            `Per-example markdown mirrors: ${opts.siteUrl}${opts.examplesRoute}/<slug>.md`,
            '',
            '## Examples',
            ''
        )
        for (const e of exampleEntries) {
            lines.push(`- [${e.title}](${opts.siteUrl}${e.route}.md): ${opts.siteUrl}${e.route}`)
        }
    }
    if (opts.comparisons) {
        lines.push('', '## Comparisons', '')
        for (const competitor of orderCompetitors(
            opts.comparisons.competitors,
            opts.comparisons.priority
        )) {
            lines.push(
                `- [${competitor.name}](${opts.siteUrl}/compare/${competitor.slug}.md): ${opts.siteUrl}/compare/${competitor.slug}`
            )
        }
    }
    if (blogEntries.length > 0) {
        lines.push('', '## Blog', '')
        for (const e of blogEntries) {
            lines.push(
                `- [${e.title}](${opts.siteUrl}${opts.blogRoute}/${e.slug}.md): ${opts.siteUrl}${opts.blogRoute}/${e.slug}`
            )
        }
    }
    if (appendBody) {
        lines.push('', appendBody)
    }
    lines.push('')
    return lines.join('\n')
}

/** Factory for the Vite plugin. */
export function llmsPlugin(userOptions: LlmsOptions): Plugin {
    const opts = resolveOptions(userOptions)
    let manifestAbs = resolvePath(opts.root, opts.manifestPath)
    let mirrorsAbs = resolvePath(opts.root, opts.mirrorsDir)
    let exampleMirrorsAbs = resolvePath(opts.root, opts.exampleMirrorsDir)
    let exampleIndexAbs = resolvePath(opts.root, opts.exampleIndexOutput)
    let blogMirrorsAbs = resolvePath(opts.root, opts.blogMirrorsDir)
    let outputAbs = resolvePath(opts.root, opts.output)
    let prependAbs = opts.prepend ? resolvePath(opts.root, opts.prepend) : ''
    let appendAbs = opts.append ? resolvePath(opts.root, opts.append) : ''

    async function regenerate(): Promise<boolean> {
        if (opts.comparisons) await writeComparisonMirrors(opts.root, opts.comparisons)
        const next = await buildIndex(opts)
        return writeIfChanged(outputAbs, next)
    }

    function isWatched(absPath: string): boolean {
        if (absPath === manifestAbs) return true
        if (absPath.startsWith(mirrorsAbs + sep) && absPath.endsWith('.md')) return true
        if (absPath === exampleIndexAbs) return true
        if (absPath.startsWith(exampleMirrorsAbs + sep) && absPath.endsWith('.md')) return true
        if (absPath.startsWith(blogMirrorsAbs + sep) && absPath.endsWith('.md')) return true
        if (prependAbs && absPath === prependAbs) return true
        if (appendAbs && absPath === appendAbs) return true
        return false
    }

    return {
        name: 'docs-kit:llms',
        configResolved(config) {
            if (userOptions.root !== undefined) return
            opts.root = config.root
            manifestAbs = resolvePath(config.root, opts.manifestPath)
            mirrorsAbs = resolvePath(config.root, opts.mirrorsDir)
            exampleMirrorsAbs = resolvePath(config.root, opts.exampleMirrorsDir)
            exampleIndexAbs = resolvePath(config.root, opts.exampleIndexOutput)
            blogMirrorsAbs = resolvePath(config.root, opts.blogMirrorsDir)
            outputAbs = resolvePath(config.root, opts.output)
            prependAbs = opts.prepend ? resolvePath(config.root, opts.prepend) : ''
            appendAbs = opts.append ? resolvePath(config.root, opts.append) : ''
        },
        async buildStart() {
            if (isVitest() && !opts.runInVitest) return
            await regenerate()
        },
        configureServer(server: ViteDevServer) {
            server.watcher.add(manifestAbs)
            server.watcher.add(mirrorsAbs)
            server.watcher.add(exampleMirrorsAbs)
            server.watcher.add(exampleIndexAbs)
            server.watcher.add(blogMirrorsAbs)
            if (prependAbs) server.watcher.add(prependAbs)
            if (appendAbs) server.watcher.add(appendAbs)

            let watchQueue: Promise<void> = Promise.resolve()
            const onEvent = (file: string) => {
                const abs = resolvePath(file)
                if (!isWatched(abs)) return
                watchQueue = watchQueue.then(async () => {
                    try {
                        await regenerate()
                    } catch (err) {
                        console.warn(
                            `[docs-kit:llms] Failed to regenerate after change to ${abs}:`,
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
