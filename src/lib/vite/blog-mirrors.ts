/**
 * Vite plugin: docs-kit blog markdown mirror generator.
 *
 * Scans `src/routes/blog/*\/+page.{svx,md}` for published blog posts (skipping
 * `draft: true` frontmatter), strips Svelte `<script>` blocks and component
 * wrappers (such as `<BlogPostV2 ...>...</BlogPostV2>`) while preserving fenced
 * code blocks and inline code spans verbatim, and emits:
 *
 *   - `static/blog/<slug>.md`  (one per published post)
 *   - `static/blog/index.md`   (newest-first index of published posts)
 *
 * Companion to `docMirrorsPlugin` and `exampleMirrorsPlugin` so LLM crawlers
 * and `llmsPlugin` / `llmsFullPlugin` can index and cite technical blog posts.
 */
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join, relative, resolve as resolvePath, sep } from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'

import { isVitest, pruneStaleMarkdown, toPosix, writeIfChanged } from './_shared.js'

const regenerationPromisesKey = Symbol.for('docs-kit:blog-mirrors:regeneration-promises')

interface BlogMirrorsGlobal {
    [regenerationPromisesKey]?: Map<string, Promise<number>>
}

export interface BlogMirrorsOptions {
    /** Public site URL used in source-attribution headers. Required. */
    siteUrl: string
    /** Filesystem root for scanning. When omitted, adopts Vite's resolved root. */
    root?: string
    /** Directory (relative to `root`) holding blog route folders. Default `src/routes/blog`. */
    blogDir?: string
    /** Output directory (relative to `root`) for mirrors. Default `static/blog`. */
    outputDir?: string
    /** Canonical route prefix for blog posts. Default `/blog`. */
    blogRoute?: string
    /** Source page filenames to match inside each post folder. Default `['+page.svx', '+page.md']`. */
    pageFiles?: string[]
    /** Allow `buildStart` to write mirrors while running under Vitest
     *  (`process.env.VITEST === 'true'`). Default `false`. */
    runInVitest?: boolean
}

interface ResolvedOptions {
    siteUrl: string
    root: string
    blogDir: string
    outputDir: string
    blogRoute: string
    pageFiles: string[]
    runInVitest: boolean
}

interface BlogFrontmatter {
    title?: string
    description?: string
    date?: string
    author?: string
    tags: string[]
    draft: boolean
}

interface ParsedBlogPost {
    slug: string
    title: string
    description: string
    date: string
    author: string
    tags: string[]
    body: string
}

function resolveOptions(opts: BlogMirrorsOptions): ResolvedOptions {
    if (!opts.siteUrl) {
        throw new Error('[docs-kit:blog-mirrors] `siteUrl` option is required')
    }
    return {
        siteUrl: opts.siteUrl.replace(/\/+$/, ''),
        root: opts.root ?? process.cwd(),
        blogDir: opts.blogDir ?? 'src/routes/blog',
        outputDir: opts.outputDir ?? 'static/blog',
        blogRoute: `/${(opts.blogRoute ?? '/blog').replace(/^\/+|\/+$/g, '')}`,
        pageFiles: opts.pageFiles ?? ['+page.svx', '+page.md'],
        runInVitest: opts.runInVitest ?? false
    }
}

function unquote(value: string): string {
    const trimmed = value.trim()
    if (
        (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
        return trimmed.slice(1, -1)
    }
    return trimmed
}

/**
 * Parse YAML-ish blog frontmatter supporting scalar fields (`title`,
 * `description`, `date`, `author`, `draft`) and `tags` in either block list
 * (`tags:\n  - a\n  - b`) or inline flow (`tags: [a, b]`) syntax.
 */
function parseFrontmatter(src: string): { fm: BlogFrontmatter; rest: string } {
    const match = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
    const fm: BlogFrontmatter = { tags: [], draft: false }
    if (!match) return { fm, rest: src }

    const lines = match[1].split(/\r?\n/)
    let activeListKey: string | null = null

    for (const line of lines) {
        const listItem = line.match(/^\s+-\s+(.*?)\s*$/)
        if (listItem && activeListKey === 'tags') {
            const tag = unquote(listItem[1])
            if (tag) fm.tags.push(tag)
            continue
        }

        const field = line.match(/^(\w+):\s*(.*?)\s*$/)
        if (!field) {
            if (line.trim() !== '') activeListKey = null
            continue
        }

        const [, key, rawValue] = field
        activeListKey = null

        if (key === 'tags') {
            if (rawValue === '') {
                activeListKey = 'tags'
            } else if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
                const inner = rawValue.slice(1, -1).trim()
                if (inner) {
                    for (const part of inner.split(',')) {
                        const tag = unquote(part)
                        if (tag) fm.tags.push(tag)
                    }
                }
            } else {
                const tag = unquote(rawValue)
                if (tag) fm.tags.push(tag)
            }
            continue
        }

        const value = unquote(rawValue)
        if (key === 'draft') {
            fm.draft = value.toLowerCase() === 'true'
        } else if (key === 'title') {
            fm.title = value
        } else if (key === 'description') {
            fm.description = value
        } else if (key === 'date') {
            fm.date = value
        } else if (key === 'author') {
            fm.author = value
        }
    }

    return { fm, rest: src.slice(match[0].length) }
}

interface TextSegment {
    kind: 'prose' | 'code'
    text: string
}

/**
 * Split markdown into alternating `prose` and `code` (fenced block) segments
 * using CommonMark fence rules (3+ backticks or 3+ tildes; closing fence must
 * use the same character with length >= opening fence). Guarantees fenced code
 * blocks are preserved 100% verbatim.
 */
function splitFencedCode(body: string): TextSegment[] {
    const segments: TextSegment[] = []
    const lines = body.split(/(\r?\n)/)
    const logicalLines: string[] = []
    for (let i = 0; i < lines.length; i += 2) {
        logicalLines.push(lines[i] + (lines[i + 1] ?? ''))
    }

    let buffer: string[] = []
    let inFence: { char: '`' | '~'; length: number } | null = null

    const flush = (kind: 'prose' | 'code') => {
        if (buffer.length > 0) {
            segments.push({ kind, text: buffer.join('') })
            buffer = []
        }
    }

    for (const line of logicalLines) {
        const bare = line.replace(/\r?\n$/, '')
        if (!inFence) {
            const open = bare.match(/^[ ]{0,3}(`{3,}|~{3,})(.*)$/)
            if (open) {
                const fenceChar = open[1][0] as '`' | '~'
                const info = open[2]
                // Per CommonMark, backtick info strings cannot contain backticks.
                if (fenceChar !== '`' || !info.includes('`')) {
                    flush('prose')
                    inFence = { char: fenceChar, length: open[1].length }
                    buffer.push(line)
                    continue
                }
            }
            buffer.push(line)
        } else {
            buffer.push(line)
            const closeRe = new RegExp(`^[ ]{0,3}${inFence.char}{${inFence.length},}[ \\t]*$`)
            if (closeRe.test(bare)) {
                flush('code')
                inFence = null
            }
        }
    }

    flush(inFence ? 'code' : 'prose')
    return segments
}

/**
 * Strip Svelte-specific syntax from a blog `.svx` body while preserving fenced
 * code blocks and inline code spans verbatim.
 */
function stripSvelte(body: string, siteUrl: string): string {
    const segments = splitFencedCode(body)

    const processProse = (text: string): string => {
        let out = text

        // Strip <script> and <style> blocks first (before inline-code protection,
        // because scripts may contain template literals with backticks).
        out = out.replace(/<script\b[^>]*>[\s\S]*?<\/script>\s*/gi, '')
        out = out.replace(/<style\b[^>]*>[\s\S]*?<\/style>\s*/gi, '')

        // Protect inline code spans (`...`) so mentions like `<BlogPostV2 />`
        // or `Promise<BlogPostMeta>` in prose are preserved verbatim.
        const inlineCodes: string[] = []
        out = out.replace(/(`+)([\s\S]*?)\1/g, (match) => {
            const idx = inlineCodes.length
            inlineCodes.push(match)
            return `\u0000INLINE_CODE_${idx}\u0000`
        })

        // <Example exampleUrl="/examples/x" ...>...</Example> → marker link.
        out = out.replace(/<Example\b([^>]*)>[\s\S]*?<\/Example>/g, (_match, attrs) => {
            const urlMatch = (attrs as string).match(/exampleUrl=["']([^"']+)["']/)
            if (urlMatch) {
                return `\n> Live example: [${urlMatch[1]}](${siteUrl}${urlMatch[1]})\n`
            }
            return ''
        })

        // Self-closing component tags: <SomeComponent ... /> → drop.
        out = out.replace(/<([A-Z][\w.]*)\b[^>]*\/>\s*/g, '')

        // Paired component tags: <SomeComponent ...>...</SomeComponent> → keep inner.
        // Loop to unwrap nested component tags cleanly.
        for (let pass = 0; pass < 10; pass++) {
            const next = out.replace(
                /<([A-Z][\w.]*)\b[^>]*>([\s\S]*?)<\/\1>\s*/g,
                (...m) => m[2] as string
            )
            if (next === out) break
            out = next
        }

        // Drop leftover standalone component open/close tags (e.g. `<BlogPostV2 ...>`
        // and `</BlogPostV2>` separated across fenced code blocks).
        out = out.replace(/^[ \t]*<\/?[A-Z][\w.]*\b[^>]*>[ \t]*\r?\n?/gm, '')

        // Restore inline code spans.
        out = out.replace(
            /\u0000INLINE_CODE_(\d+)\u0000/g,
            (_match, idx) => inlineCodes[Number(idx)]
        )

        return out
    }

    const merged = segments
        .map((s) => (s.kind === 'prose' ? processProse(s.text) : s.text))
        .join('')
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')

    return merged.trim() + '\n'
}

/** Recursively find blog post page files under `blogRoot` (skipping root index and dynamic routes). */
async function findBlogPageFiles(
    dir: string,
    blogRoot: string,
    pageFiles: string[],
    foundBySlug = new Map<string, string>()
): Promise<Map<string, string>> {
    let entries
    try {
        entries = await readdir(dir, { withFileTypes: true })
    } catch {
        return foundBySlug
    }

    const fileNames = new Set(entries.filter((e) => e.isFile()).map((e) => e.name))
    const rel = toPosix(relative(blogRoot, dir))
    const segments = rel
        .split('/')
        .filter((segment) => segment.length > 0 && !/^\(.+\)$/.test(segment))

    // Only collect posts inside slug directories (not the blog index itself, not dynamic `[slug]` routes).
    if (segments.length > 0 && !segments.some((s) => /\[.+\]/.test(s))) {
        const matchedFile = pageFiles.find((name) => fileNames.has(name))
        if (matchedFile) {
            const slug = segments.join('/')
            if (!foundBySlug.has(slug)) {
                foundBySlug.set(slug, join(dir, matchedFile))
            }
        }
    }

    for (const entry of entries) {
        if (entry.isDirectory()) {
            await findBlogPageFiles(join(dir, entry.name), blogRoot, pageFiles, foundBySlug)
        }
    }

    return foundBySlug
}

function toTimestamp(dateStr: string): number {
    if (!dateStr) return 0
    const ms = new Date(dateStr).getTime()
    return Number.isNaN(ms) ? 0 : ms
}

function formatDateBadge(dateStr: string): string {
    if (!dateStr) return ''
    const isoDate = dateStr.match(/^(\d{4}-\d{2}-\d{2})/)
    return isoDate ? isoDate[1] : dateStr
}

function slugToTitle(slug: string): string {
    const leaf = slug.split('/').pop() ?? slug
    return leaf
        .split('-')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
}

function renderPostMarkdown(post: ParsedBlogPost, opts: ResolvedOptions): string {
    const canonical = `${opts.siteUrl}${opts.blogRoute}/${post.slug}`
    let cleanedBody = stripSvelte(post.body, opts.siteUrl)

    const leadingH1 = cleanedBody.match(/^#\s+(.+?)\s*\n/)
    if (leadingH1 && leadingH1[1].trim().toLowerCase() === post.title.trim().toLowerCase()) {
        cleanedBody = cleanedBody.slice(leadingH1[0].length).trimStart()
    }

    const headerLines = [`<!-- Source: ${canonical} -->`, '', `# ${post.title}`, '']
    if (post.description) {
        headerLines.push(`> ${post.description}`, '')
    }

    const metaParts: string[] = []
    if (post.date) metaParts.push(`**Published:** ${formatDateBadge(post.date)}`)
    if (post.author) metaParts.push(`**Author:** ${post.author}`)
    if (post.tags.length > 0) metaParts.push(`**Tags:** ${post.tags.join(', ')}`)
    if (metaParts.length > 0) {
        headerLines.push(metaParts.join(' | '), '')
    }

    headerLines.push(`**Source:** [${canonical}](${canonical})`, '', '---', '')

    return headerLines.join('\n') + '\n' + cleanedBody
}

function renderBlogIndexMarkdown(posts: ParsedBlogPost[], opts: ResolvedOptions): string {
    const canonical = `${opts.siteUrl}${opts.blogRoute}`
    const lines = [
        `<!-- Source: ${canonical} -->`,
        '',
        '# Blog',
        '',
        `**Source:** [${canonical}](${canonical})`,
        '',
        '---',
        ''
    ]

    for (const post of posts) {
        const postUrl = `${canonical}/${post.slug}`
        const dateBadge = post.date ? ` (${formatDateBadge(post.date)})` : ''
        const descSuffix = post.description ? ` — ${post.description}` : ''
        lines.push(`- [${post.title}](${postUrl}.md)${dateBadge}${descSuffix}`)
    }

    lines.push('')
    return lines.join('\n')
}

async function regenerateAll(
    opts: ResolvedOptions,
    blogAbs: string,
    outputAbs: string
): Promise<number> {
    if (!existsSync(blogAbs)) return 0

    const filesBySlug = await findBlogPageFiles(blogAbs, blogAbs, opts.pageFiles)
    const posts: ParsedBlogPost[] = []

    for (const [slug, filePath] of filesBySlug.entries()) {
        const raw = await readFile(filePath, 'utf8')
        const { fm, rest } = parseFrontmatter(raw)
        if (fm.draft) continue

        posts.push({
            slug,
            title: fm.title || slugToTitle(slug),
            description: fm.description || '',
            date: fm.date || '',
            author: fm.author || '',
            tags: fm.tags,
            body: rest
        })
    }

    // Sort newest first, with deterministic slug tie-breaker.
    posts.sort((a, b) => {
        const diff = toTimestamp(b.date) - toTimestamp(a.date)
        return diff !== 0 ? diff : a.slug.localeCompare(b.slug)
    })

    if (posts.length === 0) {
        await pruneStaleMarkdown(outputAbs, new Set())
        return 0
    }

    await mkdir(outputAbs, { recursive: true })

    const expectedRelPaths = new Set<string>(['index.md'])
    await Promise.all([
        writeIfChanged(join(outputAbs, 'index.md'), renderBlogIndexMarkdown(posts, opts)),
        ...posts.map((post) => {
            const relPath = `${post.slug}.md`
            expectedRelPaths.add(relPath)
            return writeIfChanged(join(outputAbs, relPath), renderPostMarkdown(post, opts))
        })
    ])

    await pruneStaleMarkdown(outputAbs, expectedRelPaths)
    return posts.length
}

/** Factory for the Vite plugin. */
export function blogMirrorsPlugin(userOptions: BlogMirrorsOptions): Plugin {
    const opts = resolveOptions(userOptions)
    let blogAbs = resolvePath(opts.root, opts.blogDir)
    let outputAbs = resolvePath(opts.root, opts.outputDir)

    function isWatched(absPath: string): boolean {
        if (!absPath.startsWith(blogAbs + sep)) return false
        return opts.pageFiles.some((pageFile) => absPath.endsWith(sep + pageFile))
    }

    async function regenerateOnce(): Promise<number> {
        const globalState = globalThis as typeof globalThis & BlogMirrorsGlobal
        const inFlight = globalState[regenerationPromisesKey] ?? new Map<string, Promise<number>>()
        globalState[regenerationPromisesKey] = inFlight

        const key = JSON.stringify({
            root: opts.root,
            blogAbs,
            outputAbs,
            blogRoute: opts.blogRoute,
            siteUrl: opts.siteUrl
        })
        let promise = inFlight.get(key)
        if (!promise) {
            promise = regenerateAll(opts, blogAbs, outputAbs).finally(() => {
                if (inFlight.get(key) === promise) {
                    inFlight.delete(key)
                }
            })
            inFlight.set(key, promise)
        }
        return promise
    }

    return {
        name: 'docs-kit:blog-mirrors',
        configResolved(config) {
            if (userOptions.root !== undefined) return
            opts.root = config.root
            blogAbs = resolvePath(config.root, opts.blogDir)
            outputAbs = resolvePath(config.root, opts.outputDir)
        },
        async buildStart() {
            if (isVitest() && !opts.runInVitest) return
            if (!existsSync(blogAbs)) return
            await regenerateOnce()
        },
        configureServer(server: ViteDevServer) {
            findBlogPageFiles(blogAbs, blogAbs, opts.pageFiles)
                .then((filesBySlug) => {
                    for (const file of filesBySlug.values()) server.watcher.add(file)
                    server.watcher.add(blogAbs)
                })
                .catch((err) => {
                    console.warn('[docs-kit:blog-mirrors] Failed to scan blog for watcher:', err)
                })

            let watchQueue: Promise<void> = Promise.resolve()
            const onEvent = (file: string) => {
                const abs = relative('', file) ? resolvePath(file) : file
                if (!isWatched(abs)) return
                watchQueue = watchQueue.then(async () => {
                    try {
                        await regenerateAll(opts, blogAbs, outputAbs)
                    } catch (err) {
                        console.warn(
                            `[docs-kit:blog-mirrors] Failed to regenerate after change to ${abs}:`,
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
