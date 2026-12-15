export const DEFAULT_AI_CRAWLERS = [
    'GPTBot',
    'ChatGPT-User',
    'OAI-SearchBot',
    'ClaudeBot',
    'Claude-Web',
    'PerplexityBot',
    'Google-Extended',
    'Applebot-Extended'
] as const

export interface CreateRobotsResponseOptions {
    /** Canonical public site URL, e.g. `'https://example.svelte.page'`. Trailing slashes are stripped. */
    siteUrl: string
    /** Optional paths to disallow across user-agent blocks (e.g. `['/private', '/admin/']`). */
    disallow?: string[]
    /** Whether to emit explicit `Allow: /` blocks for AI crawlers. Defaults to `true`. */
    includeAiCrawlers?: boolean
    /** Custom list of AI crawler User-agent names. Defaults to `DEFAULT_AI_CRAWLERS`. */
    aiCrawlers?: readonly string[]
    /** Path to the sitemap relative to `siteUrl`. Defaults to `'/sitemap.xml'`. */
    sitemapPath?: string
    /** Path to `llms.txt` relative to `siteUrl`, or `false` to omit the `LLMs-Txt:` directive. Defaults to `'/llms.txt'`. */
    llmsTxtPath?: string | false
    /** Optional extra or override response headers. */
    headers?: HeadersInit
}

function normalizeSiteUrl(siteUrl: string): string {
    return siteUrl.replace(/\/+$/, '')
}

function normalizeRelativePath(path: string): string {
    return path.startsWith('/') ? path : `/${path}`
}

function buildUserAgentBlock(userAgent: string, disallow: readonly string[]): string {
    const lines = [`User-agent: ${userAgent}`, 'Allow: /']
    for (const path of disallow) {
        const trimmed = path.trim()
        if (trimmed) {
            lines.push(`Disallow: ${trimmed}`)
        }
    }
    return lines.join('\n')
}

/**
 * Generates a standardized `robots.txt` `Response` with `Allow: /`, optional
 * `Disallow` rules, explicit AI crawler allow blocks, `Sitemap:`, and `LLMs-Txt:`.
 */
export function createRobotsResponse(options: CreateRobotsResponseOptions): Response {
    const {
        siteUrl,
        disallow = [],
        includeAiCrawlers = true,
        aiCrawlers = DEFAULT_AI_CRAWLERS,
        sitemapPath = '/sitemap.xml',
        llmsTxtPath = '/llms.txt',
        headers
    } = options

    const base = normalizeSiteUrl(siteUrl)
    const blocks: string[] = [buildUserAgentBlock('*', disallow)]

    if (includeAiCrawlers) {
        for (const crawler of aiCrawlers) {
            blocks.push(buildUserAgentBlock(crawler, disallow))
        }
    }

    const directives: string[] = [`Sitemap: ${base}${normalizeRelativePath(sitemapPath)}`]
    if (llmsTxtPath !== false) {
        directives.push(`LLMs-Txt: ${base}${normalizeRelativePath(llmsTxtPath)}`)
    }
    blocks.push(directives.join('\n'))

    const body = `${blocks.join('\n\n')}\n`

    const responseHeaders = new Headers({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'max-age=0, s-maxage=3600'
    })
    if (headers) {
        new Headers(headers).forEach((value, key) => {
            responseHeaders.set(key, value)
        })
    }

    return new Response(body, { headers: responseHeaders })
}
