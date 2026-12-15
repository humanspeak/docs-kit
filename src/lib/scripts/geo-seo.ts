/**
 * Post-build GEO & SEO artifact verifier for `@humanspeak/docs-kit` sites.
 *
 * Validates that a consumer's generated build artifacts are complete and
 * mutually consistent:
 *   - `src/lib/sitemap-manifest.json` parses cleanly, contains zero unresolved
 *     dynamic `[param]` or SvelteKit `(group)` route segments, and includes all
 *     concrete `/compare/<slug>` routes when `competitors` is provided.
 *   - `createSitemapResponse({ manifest, siteUrl })` produces valid XML with
 *     every expected `<loc>` URL.
 *   - `static/compare/index.md` and `static/compare/<slug>.md` exist and match
 *     the expected structure when `competitors` is provided.
 *   - `static/llms.txt` and `static/llms-full.txt` exist, are non-empty, and
 *     advertise / inline every doc mirror, comparison mirror, and blog mirror.
 *   - Every `.md` URL advertised in `static/llms.txt` resolves to a file on
 *     disk under `static/`.
 *
 * Collects all failures in a single pass and throws an `AggregateError` whose
 * message lists every issue at once.
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve as resolvePath, sep } from 'node:path'

import { createSitemapResponse } from '../server/sitemap.js'
import type { ComparisonOurs, Competitor } from '../types/compare.js'
import { findMarkdown } from '../vite/_shared.js'

export interface VerifyGeoSeoOptions {
    /** Project root containing `src/` and `static/`. Default `process.cwd()`. */
    rootDir?: string
    /** Canonical public site URL, e.g. `https://motion.svelte.page`. Required. */
    siteUrl: string
    /** Optional brand identity for comparison mirror heading verification. */
    ours?: ComparisonOurs
    /** Optional competitor list; when provided, verifies comparison mirrors,
     *  sitemap routes, and `llms.txt` / `llms-full.txt` entries. */
    competitors?: Competitor[]
    /** Require at least one blog post mirror under `static/blog/`. Default `false`. */
    requireBlogMirrors?: boolean
    /** Require at least one example mirror under `static/examples/`. Default `false`. */
    requireExampleMirrors?: boolean
    /** Require at least one doc mirror under `static/docs/`. Default `true`. */
    requireDocsMirrors?: boolean
}

export interface GeoSeoReport {
    siteUrl: string
    sitemapRoutes: number
    docMirrors: number
    blogMirrors: number
    exampleMirrors: number
    comparisonMirrors: number
    llmsLinksVerified: number
}

const DEFAULT_SITEMAP_EXCLUDE_PREFIXES = ['/social-cards']
const DYNAMIC_SEGMENT_RE = /\[[^\]]+\]/
const ROUTE_GROUP_RE = /(?:^|\/)\([^)]+\)(?:\/|$)/

function normalizeSiteUrl(siteUrl: string): string {
    return siteUrl.replace(/\/+$/, '')
}

function normalizeRoute(route: string): string {
    return route === '' ? '/' : route.startsWith('/') ? route : `/${route}`
}

function extractMirrorMarker(content: string): string | null {
    const sourceComment = content.match(/^<!--\s*(?:Source|Canonical):[^\n]+-->/m)
    if (sourceComment) return sourceComment[0]
    const h1 = content.match(/^#\s+.+$/m)
    if (h1) return h1[0].trim()
    const firstNonEmpty = content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0)
    return firstNonEmpty ?? null
}

function isInsideDir(target: string, parent: string): boolean {
    return target === parent || target.startsWith(parent + sep)
}

async function readOptionalFile(absPath: string): Promise<string | null> {
    if (!existsSync(absPath)) return null
    try {
        return await readFile(absPath, 'utf8')
    } catch {
        return null
    }
}

/**
 * Verify generated GEO and SEO build artifacts under `rootDir`.
 * Throws an `AggregateError` containing every detected failure if any check fails.
 */
export async function verifyGeoSeoOutput(options: VerifyGeoSeoOptions): Promise<GeoSeoReport> {
    if (!options.siteUrl) {
        throw new Error('[docs-kit:geo-seo] `siteUrl` option is required')
    }

    const rootDir = resolvePath(options.rootDir ?? process.cwd())
    const siteUrl = normalizeSiteUrl(options.siteUrl)
    const competitors = options.competitors ?? []
    const ours = options.ours
    const requireDocsMirrors = options.requireDocsMirrors ?? true
    const requireBlogMirrors = options.requireBlogMirrors ?? false
    const requireExampleMirrors = options.requireExampleMirrors ?? false

    const staticAbs = resolvePath(rootDir, 'static')
    const docsAbs = join(staticAbs, 'docs')
    const blogAbs = join(staticAbs, 'blog')
    const examplesAbs = join(staticAbs, 'examples')
    const compareAbs = join(staticAbs, 'compare')
    const manifestAbs = resolvePath(rootDir, 'src/lib/sitemap-manifest.json')
    const llmsTxtAbs = join(staticAbs, 'llms.txt')
    const llmsFullAbs = join(staticAbs, 'llms-full.txt')

    const failures: string[] = []
    let sitemapRoutes = 0
    let llmsLinksVerified = 0

    // 1. Sitemap manifest & XML verification
    const manifestRaw = await readOptionalFile(manifestAbs)
    if (manifestRaw === null) {
        failures.push('Missing sitemap manifest: src/lib/sitemap-manifest.json')
    } else {
        let parsed: unknown
        try {
            parsed = JSON.parse(manifestRaw)
        } catch (err) {
            const detail = err instanceof Error ? err.message : String(err)
            failures.push(`Invalid JSON in src/lib/sitemap-manifest.json: ${detail}`)
            parsed = null
        }

        if (parsed !== null) {
            if (typeof parsed !== 'object' || Array.isArray(parsed)) {
                failures.push('src/lib/sitemap-manifest.json must be a JSON object')
            } else {
                const manifest = parsed as Record<string, string>
                const routes = Object.keys(manifest)
                sitemapRoutes = routes.length

                for (const route of routes) {
                    if (DYNAMIC_SEGMENT_RE.test(route)) {
                        failures.push(
                            `Unresolved dynamic route placeholder in sitemap manifest: "${route}"`
                        )
                    }
                    if (ROUTE_GROUP_RE.test(route)) {
                        failures.push(
                            `Unresolved SvelteKit route group in sitemap manifest: "${route}"`
                        )
                    }
                }

                for (const competitor of competitors) {
                    const expectedRoute = `/compare/${competitor.slug}`
                    if (!(expectedRoute in manifest)) {
                        failures.push(
                            `Missing competitor route in sitemap manifest: "${expectedRoute}"`
                        )
                    }
                }

                const response = createSitemapResponse({ manifest, siteUrl })
                const xml = await response.text()
                if (
                    !xml.startsWith('<?xml') ||
                    !xml.includes('<urlset') ||
                    !xml.includes('</urlset>')
                ) {
                    failures.push('createSitemapResponse() did not produce valid sitemap XML')
                }
                if (DYNAMIC_SEGMENT_RE.test(xml)) {
                    failures.push('Generated sitemap XML contains unresolved [param] placeholder')
                }
                if (ROUTE_GROUP_RE.test(xml)) {
                    failures.push('Generated sitemap XML contains unresolved (group) segment')
                }

                for (const route of routes) {
                    const normalized = normalizeRoute(route)
                    if (DEFAULT_SITEMAP_EXCLUDE_PREFIXES.some((p) => normalized.startsWith(p))) {
                        continue
                    }
                    const expectedLoc = `<loc>${siteUrl}${normalized}</loc>`
                    if (!xml.includes(expectedLoc)) {
                        failures.push(`Generated sitemap XML missing expected URL: ${expectedLoc}`)
                    }
                }

                for (const competitor of competitors) {
                    const expectedLoc = `<loc>${siteUrl}/compare/${competitor.slug}</loc>`
                    if (!xml.includes(expectedLoc)) {
                        failures.push(
                            `Generated sitemap XML missing competitor URL: ${expectedLoc}`
                        )
                    }
                }
            }
        }
    }

    // 2. Discover mirrors on disk
    const [docMirrors, allBlogMirrors, exampleMirrors] = await Promise.all([
        findMarkdown(docsAbs),
        findMarkdown(blogAbs),
        findMarkdown(examplesAbs)
    ])
    const blogMirrors = allBlogMirrors.filter((file) => file !== 'index.md')

    if (requireDocsMirrors && docMirrors.length === 0) {
        failures.push('Expected at least one doc mirror under static/docs/')
    }
    if (requireBlogMirrors && blogMirrors.length === 0) {
        failures.push('Expected at least one blog mirror under static/blog/')
    }
    if (requireExampleMirrors && exampleMirrors.length === 0) {
        failures.push('Expected at least one example mirror under static/examples/')
    }

    // 3. Comparison mirrors on disk (when competitors provided)
    if (competitors.length > 0) {
        const compareIndex = await readOptionalFile(join(compareAbs, 'index.md'))
        if (compareIndex === null || compareIndex.trim().length === 0) {
            failures.push('Missing or empty comparison index mirror: static/compare/index.md')
        }

        for (const competitor of competitors) {
            const relMirror = `static/compare/${competitor.slug}.md`
            const mirror = await readOptionalFile(join(compareAbs, `${competitor.slug}.md`))
            if (compareIndex && !compareIndex.includes(`${competitor.slug}.md`)) {
                failures.push(`static/compare/index.md does not reference "${competitor.slug}.md"`)
            }
            if (mirror === null || mirror.trim().length === 0) {
                failures.push(`Missing or empty comparison mirror: ${relMirror}`)
                continue
            }
            const canonical = `${siteUrl}/compare/${competitor.slug}`
            if (
                !mirror.includes(`<!-- Canonical: ${canonical} -->`) &&
                !mirror.includes(`<!-- Source: ${canonical} -->`)
            ) {
                failures.push(`${relMirror} is missing canonical/source comment for ${canonical}`)
            }
            if (ours) {
                const expectedHeading = `# ${ours.name} vs ${competitor.name}`
                if (!mirror.includes(expectedHeading)) {
                    failures.push(`${relMirror} is missing heading "${expectedHeading}"`)
                }
                if (!mirror.includes('## Feature comparison')) {
                    failures.push(`${relMirror} is missing "## Feature comparison" section`)
                }
                if (!mirror.includes('## Verdict')) {
                    failures.push(`${relMirror} is missing "## Verdict" section`)
                }
            }
        }
    }

    // 4. static/llms.txt and static/llms-full.txt verification
    const [llmsTxt, llmsFull] = await Promise.all([
        readOptionalFile(llmsTxtAbs),
        readOptionalFile(llmsFullAbs)
    ])

    if (llmsTxt === null || llmsTxt.trim().length === 0) {
        failures.push('Missing or empty static/llms.txt')
    }
    if (llmsFull === null || llmsFull.trim().length === 0) {
        failures.push('Missing or empty static/llms-full.txt')
    }

    if (llmsTxt && llmsTxt.trim().length > 0) {
        // Every doc mirror must be linked in llms.txt
        for (const rel of docMirrors) {
            const expectedUrl = `${siteUrl}/docs/${rel}`
            if (!llmsTxt.includes(expectedUrl)) {
                failures.push(`static/llms.txt is missing doc mirror link: ${expectedUrl}`)
            }
        }

        // Every competitor comparison must be linked in llms.txt
        if (competitors.length > 0) {
            if (!llmsTxt.includes('## Comparisons')) {
                failures.push('static/llms.txt is missing "## Comparisons" section')
            }
            for (const competitor of competitors) {
                const expectedUrl = `${siteUrl}/compare/${competitor.slug}.md`
                if (!llmsTxt.includes(expectedUrl)) {
                    failures.push(
                        `static/llms.txt is missing comparison mirror link: ${expectedUrl}`
                    )
                }
            }
        }

        // Every blog mirror on disk must be linked in llms.txt
        if (blogMirrors.length > 0) {
            if (!llmsTxt.includes('## Blog')) {
                failures.push('static/llms.txt is missing "## Blog" section')
            }
            for (const rel of blogMirrors) {
                const expectedUrl = `${siteUrl}/blog/${rel}`
                if (!llmsTxt.includes(expectedUrl)) {
                    failures.push(`static/llms.txt is missing blog mirror link: ${expectedUrl}`)
                }
            }
        }

        // When example mirrors are required, ensure each is linked in llms.txt
        if (requireExampleMirrors) {
            for (const rel of exampleMirrors) {
                const expectedUrl = `${siteUrl}/examples/${rel}`
                if (!llmsTxt.includes(expectedUrl)) {
                    failures.push(`static/llms.txt is missing example mirror link: ${expectedUrl}`)
                }
            }
        }

        // Every concrete `.md` link under `siteUrl` advertised in llms.txt must exist on disk under `static/`
        const linkRe = /\]\((https?:\/\/[^)\s]+\.md)\)/g
        const seenLinks = new Set<string>()
        let match: RegExpExecArray | null
        while ((match = linkRe.exec(llmsTxt)) !== null) {
            const url = match[1]
            if (!url.startsWith(`${siteUrl}/`)) continue
            if (url.includes('<') || url.includes('>')) continue
            if (seenLinks.has(url)) continue
            seenLinks.add(url)

            const relPath = decodeURIComponent(url.slice(siteUrl.length + 1))
            const fileAbs = resolvePath(staticAbs, relPath)
            if (!isInsideDir(fileAbs, staticAbs) || !existsSync(fileAbs)) {
                failures.push(
                    `static/llms.txt advertises missing mirror "${url}" (expected static/${relPath})`
                )
            } else {
                llmsLinksVerified += 1
            }
        }
    }

    if (llmsFull && llmsFull.trim().length > 0) {
        // Every doc mirror must be included in llms-full.txt
        for (const rel of docMirrors) {
            const content = await readOptionalFile(join(docsAbs, rel))
            if (!content) continue
            const marker = extractMirrorMarker(content)
            if (marker && !llmsFull.includes(marker)) {
                failures.push(
                    `static/llms-full.txt is missing doc mirror "static/docs/${rel}" (expected "${marker}")`
                )
            }
        }

        // Every competitor comparison must be included in llms-full.txt
        for (const competitor of competitors) {
            const canonical = `${siteUrl}/compare/${competitor.slug}`
            const hasCanonical =
                llmsFull.includes(`<!-- Canonical: ${canonical} -->`) ||
                llmsFull.includes(`<!-- Source: ${canonical} -->`)
            const hasHeading = ours
                ? llmsFull.includes(`# ${ours.name} vs ${competitor.name}`)
                : true
            if (!hasCanonical || !hasHeading) {
                failures.push(
                    `static/llms-full.txt is missing comparison mirror for "${competitor.slug}"`
                )
            }
        }

        // Every blog mirror on disk must be included in llms-full.txt
        for (const rel of blogMirrors) {
            const content = await readOptionalFile(join(blogAbs, rel))
            if (!content) continue
            const marker = extractMirrorMarker(content)
            if (marker && !llmsFull.includes(marker)) {
                failures.push(
                    `static/llms-full.txt is missing blog mirror "static/blog/${rel}" (expected "${marker}")`
                )
            }
        }
    }

    if (failures.length > 0) {
        const message = `[docs-kit:geo-seo] Verification failed with ${failures.length} error(s):\n${failures.map((f) => `  - ${f}`).join('\n')}`
        throw new AggregateError(
            failures.map((f) => new Error(f)),
            message
        )
    }

    return {
        siteUrl,
        sitemapRoutes,
        docMirrors: docMirrors.length,
        blogMirrors: blogMirrors.length,
        exampleMirrors: exampleMirrors.length,
        comparisonMirrors: competitors.length,
        llmsLinksVerified
    }
}
