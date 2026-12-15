/**
 * Vite plugin: docs-kit demo manifest generator.
 *
 * Scans demo Svelte files inside `src/lib/examples/(any path)/demos/*.svelte`,
 * pre-renders their source with shiki (light + dark themes), and emits a
 * `src/lib/demo-manifest.json` file consumer pages import to populate the
 * "show code" panels in `ExampleV2`.
 *
 * Why a Vite plugin (not a chokidar script):
 *  - Initial generation hooks into `buildStart`, so it fires for both
 *    `vite dev` and `vite build` without consumer-side npm scripts.
 *  - Dev-time watching reuses Vite's own file watcher — no second chokidar
 *    process to keep running.
 *  - HMR: when a demo file changes, we regenerate the manifest and let
 *    Vite's standard JSON-import HMR push the new content to the page.
 *
 * Wiring (consumer's `vite.config.ts`):
 *
 * ```ts
 * import { demoManifestPlugin } from '@humanspeak/docs-kit/vite'
 *
 * export default defineConfig({
 *     plugins: [sveltekit(), demoManifestPlugin()]
 * })
 * ```
 *
 * That's it — no `package.json` scripts to wire, no watcher to manage.
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, relative, resolve as resolvePath, sep } from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'

import {
    buildDemoLoadersTs,
    buildManifestIndexJson,
    buildVirtualDemoTypesDts,
    type DemoDependencyGraph,
    type DemoManifest,
    type DemoManifestEntry
} from './demo-codegen.js'
import {
    stripDocsKitChrome,
    stripMarkedComments,
    stripOrphanCSSRules,
    unwrapMarkedElements
} from './demo-strip.js'

const regenerationPromisesKey = Symbol.for('docs-kit:demo-manifest:regeneration-promises')

interface DemoManifestRegenerationResult {
    manifest: DemoManifest
    changed: boolean
}

interface DemoManifestGlobal {
    [regenerationPromisesKey]?: Map<string, Promise<DemoManifestRegenerationResult>>
}

interface ShikiHighlighter {
    codeToHtml: (code: string, opts: { lang: string; theme: string }) => string
}

type PrettyPrinter = (source: string) => Promise<string>

/** Module-level cache for the lazy-loaded Prettier formatter so subsequent
 *  regenerations never re-import `prettier` / `prettier-plugin-svelte`. */
let prettyPrinterPromise: Promise<PrettyPrinter> | null = null

/** Module-level cache of formatted + highlighted demo entries keyed by
 *  `(absPath, formatting/stripping/theme options)` and validated by SHA-256
 *  content hash, so dev edits and repeated client/SSR builds only re-highlight
 *  files whose content actually changed. */
const entryCache = new Map<string, { contentHash: string; entry: DemoManifestEntry }>()

export interface DemoManifestOptions {
    /** Filesystem root for scanning. When omitted, the plugin adopts
     *  Vite's resolved project root (`config.root`, i.e. the directory
     *  containing `vite.config.{ts,js}`). Override when the plugin
     *  should scan a directory outside the Vite project, or when
     *  reusing the plugin from a non-Vite tool. */
    root?: string
    /** Directory (relative to `root`) that contains the example folders.
     *  The plugin recursively walks this and picks up any `.svelte` file
     *  that lives under a `demos/` segment. Default: `src/lib/examples`. */
    examplesDir?: string
    /** Output manifest path (relative to `root`). Default:
     *  `src/lib/demo-manifest.json`. Keep it inside `src/lib/` so consumer
     *  pages can import it via the `#lib/` alias. */
    output?: string
    /** Emit a lightweight index instead of the historical full manifest.
     *  Heavy code + Shiki HTML payloads are served as virtual modules:
     *  `virtual:docs-kit/demo/<example-path>/demos/Default.svelte`. */
    split?: boolean
    /** Output path for the generated lazy loader/helper module when `split`
     *  is enabled. Default `src/lib/demo-loaders.ts`. Pass `false` to only
     *  emit the JSON index and wire loaders yourself. */
    loaderOutput?: string | false
    /** Output path for the ambient virtual demo module declaration when
     *  `split` is enabled. Default `src/lib/demo-virtual.d.ts`. Pass
     *  `false` only if the consumer provides its own declaration. */
    virtualTypesOutput?: string | false
    /** Virtual module prefix used when `split` is enabled. Most consumers
     *  should keep the default. */
    virtualPrefix?: string
    /** Shiki themes [light, dark]. Default mirrors what mdsvex uses elsewhere
     *  in docs-kit so colours stay consistent across surfaces. */
    themes?: [string, string]
    /** Extra shiki grammars to load beyond the defaults
     *  (`svelte`, `typescript`, `javascript`, `html`). Use for demos that
     *  reach for `css`, `bash`, `json`, etc. */
    extraLangs?: string[]
    /** Marker substrings whose enclosing comment should be stripped before
     *  highlighting. Catches both block comments inside
     *  `<script>` / `<style>` (`/* HUMANSPEAK ... *​/`) and template
     *  comments in markup (`<!-- HUMANSPEAK ... -->`).
     *
     *  Always includes `'dk-strip'`. Defaults are merged, not replaced. */
    stripComments?: string[]
    /** Class names whose wrapping element should be unwrapped — the
     *  opening + closing tags vanish, the element's children stay in
     *  place as siblings. Pairs with stripping the matching CSS rule
     *  from the demo's `<style>` block.
     *
     *  Always includes `'dk-demo-shell'`. Defaults are merged, not replaced. */
    stripWrappers?: string[]
    /** Allow `buildStart` to write manifests while running under Vitest
     *  (`process.env.VITEST === 'true'`). Default `false`. */
    runInVitest?: boolean
}

/** Stripped automatically — see `stripComments` / `stripWrappers` docs. */
const DEFAULT_STRIP_COMMENTS = ['dk-strip']
const DEFAULT_STRIP_WRAPPERS = ['dk-demo-shell']
const DEFAULT_VIRTUAL_PREFIX = 'virtual:docs-kit/demo/'
const RESOLVED_VIRTUAL_PREFIX = '\0docs-kit:demo:'
const RESOLVED_VIRTUAL_SUFFIX = ':entry'

interface ResolvedOptions {
    root: string
    examplesDir: string
    output: string
    themes: [string, string]
    langs: string[]
    stripComments: string[]
    stripWrappers: string[]
    split: boolean
    loaderOutput: string | false
    virtualTypesOutput: string | false
    virtualPrefix: string
    runInVitest: boolean
}

const DEFAULT_LANGS = ['svelte', 'typescript', 'javascript', 'html']

function resolveOptions(opts: DemoManifestOptions): ResolvedOptions {
    const root = opts.root ?? process.cwd()
    return {
        root,
        examplesDir: opts.examplesDir ?? 'src/lib/examples',
        output: opts.output ?? 'src/lib/demo-manifest.json',
        themes: opts.themes ?? ['github-light', 'one-dark-pro'],
        langs: Array.from(new Set([...DEFAULT_LANGS, ...(opts.extraLangs ?? [])])),
        stripComments: Array.from(
            new Set([...DEFAULT_STRIP_COMMENTS, ...(opts.stripComments ?? [])])
        ),
        stripWrappers: Array.from(
            new Set([...DEFAULT_STRIP_WRAPPERS, ...(opts.stripWrappers ?? [])])
        ),
        split: opts.split ?? false,
        loaderOutput: opts.loaderOutput ?? (opts.split ? 'src/lib/demo-loaders.ts' : false),
        virtualTypesOutput:
            opts.virtualTypesOutput ?? (opts.split ? 'src/lib/demo-virtual.d.ts' : false),
        virtualPrefix: opts.virtualPrefix ?? DEFAULT_VIRTUAL_PREFIX,
        runInVitest: opts.runInVitest ?? false
    }
}

/**
 * Recursively walk the examples directory and collect every `.svelte` file
 * that lives under a `demos/` segment somewhere on its path. These files
 * are the public demo entrypoints; co-located component files are pulled in
 * later by following each demo's local import graph.
 */
async function findDemoFiles(dir: string, out: string[] = []): Promise<string[]> {
    let entries
    try {
        entries = await readdir(dir, { withFileTypes: true })
    } catch {
        // Examples directory doesn't exist yet — fine, return an empty list
        // so the manifest is `{}` rather than a build-time crash.
        return out
    }
    for (const entry of entries) {
        const full = resolvePath(dir, entry.name)
        if (entry.isDirectory()) {
            await findDemoFiles(full, out)
            continue
        }
        if (!entry.name.endsWith('.svelte')) continue
        if (!full.split(sep).includes('demos')) continue
        out.push(full)
    }
    return out
}

function toManifestKey(examplesRoot: string, file: string): string {
    return relative(examplesRoot, file).split(sep).join('/')
}

function getExampleRoot(examplesRoot: string, demoFile: string): string {
    const [exampleSlug] = toManifestKey(examplesRoot, demoFile).split('/')
    return resolvePath(examplesRoot, exampleSlug)
}

function isInsideDir(file: string, dir: string): boolean {
    return file === dir || file.startsWith(dir + sep)
}

function localSvelteImports(source: string): string[] {
    const imports: string[] = []
    const importRe = /\bimport\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+\.svelte)['"]/g
    let match: RegExpExecArray | null

    while ((match = importRe.exec(source))) {
        const specifier = match[1]
        if (specifier.startsWith('.')) imports.push(specifier)
    }

    return imports
}

async function collectLocalDemoSources(
    demoFiles: string[],
    examplesRoot: string
): Promise<{ files: string[]; dependencies: DemoDependencyGraph }> {
    const files = new Set(demoFiles)
    const dependencies: DemoDependencyGraph = {}

    const visit = async (
        file: string,
        exampleRoot: string,
        seen: Set<string>
    ): Promise<string[]> => {
        if (seen.has(file)) return []
        seen.add(file)

        let source = ''
        try {
            source = await readFile(file, 'utf8')
        } catch {
            return []
        }

        const deps: string[] = []
        for (const specifier of localSvelteImports(source)) {
            const resolved = resolvePath(dirname(file), specifier)
            if (!isInsideDir(resolved, exampleRoot)) continue
            if (!resolved.endsWith('.svelte')) continue
            if (!existsSync(resolved)) continue

            files.add(resolved)
            deps.push(resolved)
            deps.push(...(await visit(resolved, exampleRoot, seen)))
        }

        return Array.from(new Set(deps))
    }

    for (const demoFile of demoFiles) {
        const exampleRoot = getExampleRoot(examplesRoot, demoFile)
        const demoKey = toManifestKey(examplesRoot, demoFile)
        dependencies[demoKey] = (await visit(demoFile, exampleRoot, new Set()))
            .filter((dep) => dep !== demoFile)
            .map((dep) => toManifestKey(examplesRoot, dep))
    }

    return {
        files: Array.from(files).sort(),
        dependencies
    }
}

function entryCacheKey(absPath: string, options: ResolvedOptions): string {
    return JSON.stringify({
        absPath,
        themes: options.themes,
        stripComments: options.stripComments,
        stripWrappers: options.stripWrappers
    })
}

/**
 * Build the manifest. Returns the new JSON text rather than writing it so
 * the caller can compare against the on-disk version and skip the write
 * when nothing changed (avoids triggering reload loops in dev).
 */
async function buildManifestJson(
    files: string[],
    options: ResolvedOptions,
    getHighlighter: () => Promise<ShikiHighlighter>
): Promise<{ manifest: DemoManifest; json: string }> {
    const examplesRoot = resolvePath(options.root, options.examplesDir)
    const manifest: DemoManifest = {}
    let formatter: PrettyPrinter | null = null
    let highlighter: ShikiHighlighter | null = null

    for (const file of files) {
        const rel = toManifestKey(examplesRoot, file)
        const raw = await readFile(file, 'utf8')
        const contentHash = createHash('sha256').update(raw).digest('hex')
        const cacheKey = entryCacheKey(file, options)
        const cached = entryCache.get(cacheKey)

        if (cached && cached.contentHash === contentHash) {
            manifest[rel] = cached.entry
            continue
        }

        formatter ??= await getPrettyPrinter()
        highlighter ??= await getHighlighter()

        // Display copy pipeline (order matters):
        //   1. Drop consumer-marked comments (`stripComments`)
        //   2. Unwrap consumer-marked wrapper elements (`stripWrappers`)
        //   3. Strip orphan CSS rules targeting those marker classes
        //   4. Strip docs-kit chrome (imports + tags + snippet wrappers)
        //   5. Prettier-format the result
        const noComments = stripMarkedComments(raw, options.stripComments)
        const unwrapped = unwrapMarkedElements(noComments, options.stripWrappers)
        const noOrphanCSS = stripOrphanCSSRules(unwrapped, options.stripWrappers)
        const stripped = stripDocsKitChrome(noOrphanCSS)
        const code = await formatter(stripped)
        const entry: DemoManifestEntry = {
            code,
            lang: 'svelte',
            html: {
                light: highlighter.codeToHtml(code, {
                    lang: 'svelte',
                    theme: options.themes[0]
                }),
                dark: highlighter.codeToHtml(code, {
                    lang: 'svelte',
                    theme: options.themes[1]
                })
            }
        }
        entryCache.set(cacheKey, { contentHash, entry })
        manifest[rel] = entry
    }
    return { manifest, json: JSON.stringify(manifest, null, 2) + '\n' }
}

function normalizeVirtualDemoId(id: string, options: ResolvedOptions): string | null {
    if (id.startsWith(RESOLVED_VIRTUAL_PREFIX)) {
        const encoded = id
            .slice(RESOLVED_VIRTUAL_PREFIX.length)
            .replace(RESOLVED_VIRTUAL_SUFFIX, '')
        return decodeURIComponent(encoded)
    }

    if (!id.startsWith(options.virtualPrefix)) return null
    return id.slice(options.virtualPrefix.length)
}

/**
 * Build a prettier formatter for Svelte source. Lazy-loads `prettier` +
 * `prettier-plugin-svelte` so the plugin doesn't pay the parse cost when
 * neither is installed — falls back to a passthrough if either dep is
 * missing or fails.
 */
async function loadPrettyPrinter(): Promise<PrettyPrinter> {
    try {
        const [{ default: prettier }, sveltePlugin] = await Promise.all([
            import('prettier'),
            import('prettier-plugin-svelte').then((m: { default?: unknown }) => m.default ?? m)
        ])
        return async (source: string) => {
            try {
                return await prettier.format(source, {
                    parser: 'svelte',
                    plugins: [sveltePlugin as never],
                    printWidth: 100,
                    tabWidth: 4,
                    useTabs: false,
                    singleQuote: true,
                    semi: false,
                    trailingComma: 'none'
                })
            } catch {
                return source
            }
        }
    } catch {
        return async (source: string) => source
    }
}

function getPrettyPrinter(): Promise<PrettyPrinter> {
    if (!prettyPrinterPromise) {
        prettyPrinterPromise = loadPrettyPrinter()
    }
    return prettyPrinterPromise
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

/**
 * Factory for the Vite plugin. Each call returns a fresh plugin so a
 * project can register the plugin multiple times with different scan dirs
 * if it ever needs to (one for `src/lib/examples`, another for
 * `src/lib/playbook`, say).
 */
export function demoManifestPlugin(userOptions: DemoManifestOptions = {}): Plugin {
    const opts = resolveOptions(userOptions)
    let examplesAbs = resolvePath(opts.root, opts.examplesDir)
    let outputAbs = resolvePath(opts.root, opts.output)
    let loaderOutputAbs: string | false =
        opts.loaderOutput === false ? false : resolvePath(opts.root, opts.loaderOutput)
    let virtualTypesOutputAbs: string | false =
        opts.virtualTypesOutput === false ? false : resolvePath(opts.root, opts.virtualTypesOutput)
    let manifestCache: DemoManifest = {}

    let highlighter: ShikiHighlighter | null = null

    async function getHighlighter(): Promise<ShikiHighlighter> {
        if (highlighter) return highlighter
        const { createHighlighter } = await import('shiki')
        highlighter = await createHighlighter({
            themes: opts.themes,
            langs: opts.langs
        })
        return highlighter
    }

    async function regenerate(): Promise<DemoManifestRegenerationResult> {
        const demoFiles = await findDemoFiles(examplesAbs)
        const { files, dependencies } = await collectLocalDemoSources(demoFiles, examplesAbs)
        const { manifest, json: fullJson } = await buildManifestJson(files, opts, getHighlighter)
        manifestCache = manifest
        const json = opts.split ? buildManifestIndexJson(manifest, opts) : fullJson
        let changed = await writeIfChanged(outputAbs, json)

        if (opts.split && typeof loaderOutputAbs === 'string') {
            const loaderTs = buildDemoLoadersTs(manifest, dependencies, opts)
            if (await writeIfChanged(loaderOutputAbs, loaderTs)) {
                changed = true
            }
        }

        if (opts.split && typeof virtualTypesOutputAbs === 'string') {
            const virtualTypesDts = buildVirtualDemoTypesDts(opts)
            if (await writeIfChanged(virtualTypesOutputAbs, virtualTypesDts)) {
                changed = true
            }
        }

        return { manifest, changed }
    }

    async function regenerateOnce(): Promise<DemoManifestRegenerationResult> {
        const globalState = globalThis as typeof globalThis & DemoManifestGlobal
        const inFlight =
            globalState[regenerationPromisesKey] ??
            new Map<string, Promise<DemoManifestRegenerationResult>>()
        globalState[regenerationPromisesKey] = inFlight

        const key = JSON.stringify({
            root: opts.root,
            examplesAbs,
            outputAbs,
            loaderOutputAbs,
            virtualTypesOutputAbs,
            split: opts.split,
            virtualPrefix: opts.virtualPrefix,
            themes: opts.themes,
            langs: opts.langs,
            stripComments: opts.stripComments,
            stripWrappers: opts.stripWrappers
        })

        let promise = inFlight.get(key)
        if (!promise) {
            promise = regenerate().finally(() => {
                if (inFlight.get(key) === promise) {
                    inFlight.delete(key)
                }
            })
            inFlight.set(key, promise)
        }
        const result = await promise
        manifestCache = result.manifest
        return result
    }

    async function loadVirtualDemo(id: string) {
        const key = normalizeVirtualDemoId(id, opts)
        if (!key) return null

        if (!manifestCache[key]) {
            await regenerateOnce()
        }

        const entry = manifestCache[key]
        if (!entry) {
            throw new Error(
                `[docs-kit:demo-manifest] Unknown demo virtual module: ${opts.virtualPrefix}${key}`
            )
        }

        return `export default ${JSON.stringify(entry)};\n`
    }

    /** Test whether a path that just changed should retrigger generation:
     *  it must live under the examples dir and be a Svelte source file. */
    function isWatchedExampleSvelteFile(absPath: string): boolean {
        if (!absPath.startsWith(examplesAbs + sep)) return false
        return absPath.endsWith('.svelte')
    }

    return {
        name: 'docs-kit:demo-manifest',
        enforce: 'pre',
        resolveId(id) {
            const key = normalizeVirtualDemoId(id, opts)
            if (!key) return null
            return `${RESOLVED_VIRTUAL_PREFIX}${encodeURIComponent(key)}${RESOLVED_VIRTUAL_SUFFIX}`
        },
        async load(id) {
            return loadVirtualDemo(id)
        },
        configResolved(config) {
            if (userOptions.root !== undefined) return
            opts.root = config.root
            examplesAbs = resolvePath(config.root, opts.examplesDir)
            outputAbs = resolvePath(config.root, opts.output)
            loaderOutputAbs =
                opts.loaderOutput === false ? false : resolvePath(config.root, opts.loaderOutput)
            virtualTypesOutputAbs =
                opts.virtualTypesOutput === false
                    ? false
                    : resolvePath(config.root, opts.virtualTypesOutput)
        },
        async buildStart() {
            if (process.env.VITEST === 'true' && !opts.runInVitest) return
            await regenerateOnce()
        },
        configureServer(server: ViteDevServer) {
            findDemoFiles(examplesAbs)
                .then(async (demoFiles) => {
                    const { files } = await collectLocalDemoSources(demoFiles, examplesAbs)
                    for (const file of files) server.watcher.add(file)
                    server.watcher.add(examplesAbs)
                })
                .catch((err) => {
                    console.warn('[docs-kit:demo-manifest] Failed to scan demos for watcher:', err)
                })

            let watchQueue: Promise<void> = Promise.resolve()
            const onWatcherEvent = (file: string) => {
                const abs = relative('', file) ? resolvePath(file) : file
                if (!isWatchedExampleSvelteFile(abs)) return
                watchQueue = watchQueue.then(async () => {
                    try {
                        const { changed } = await regenerate()
                        if (changed) {
                            server.ws.send({ type: 'full-reload', path: '*' })
                        }
                    } catch (err) {
                        console.warn(
                            `[docs-kit:demo-manifest] Failed to regenerate after change to ${abs}:`,
                            err
                        )
                    }
                })
            }
            server.watcher.on('add', onWatcherEvent)
            server.watcher.on('change', onWatcherEvent)
            server.watcher.on('unlink', onWatcherEvent)
        }
    }
}
