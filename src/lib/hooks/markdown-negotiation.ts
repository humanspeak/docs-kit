import type { Handle } from '@sveltejs/kit/hooks'

const DEFAULT_MARKDOWN_PREFIXES = ['/docs', '/compare', '/examples', '/blog']

export interface MarkdownNegotiationOptions {
    /**
     * Route prefixes eligible for static `.md` mirror negotiation.
     * Defaults to `['/docs', '/compare', '/examples', '/blog']`.
     */
    prefixes?: string[]
    /**
     * Append `Link: <...md>; rel="alternate"; type="text/markdown"` on `text/html`
     * responses for mirrorable routes. Defaults to `true`.
     */
    includeLinkHeader?: boolean
}

function normalizePathname(pathname: string): string {
    if (!pathname) return '/'
    const withLeadingSlash = pathname.startsWith('/') ? pathname : `/${pathname}`
    if (withLeadingSlash === '/') return '/'
    const stripped = withLeadingSlash.replace(/\/+$/, '')
    return stripped || '/'
}

function appendVaryHeader(headers: Headers, token: string): void {
    const existing = headers.get('Vary')
    if (!existing) {
        headers.set('Vary', token)
        return
    }

    const tokens = existing
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)

    if (tokens.some((part) => part === '*' || part.toLowerCase() === token.toLowerCase())) {
        return
    }

    headers.set('Vary', `${tokens.join(', ')}, ${token}`)
}

function appendAlternateMarkdownLink(headers: Headers, mirrorPath: string): void {
    const linkValue = `<${mirrorPath}>; rel="alternate"; type="text/markdown"`
    const existing = headers.get('Link')
    if (!existing || !existing.includes(linkValue)) {
        headers.append('Link', linkValue)
    }
}

/**
 * Parses an HTTP `Accept` header and returns `true` only when `text/markdown` is
 * explicitly requested with `q > 0` and its quality value is `>=` any explicit
 * `text/html` quality value. Never matches wildcard media ranges.
 */
export function prefersMarkdown(acceptHeader: string | null): boolean {
    if (!acceptHeader) return false

    let markdownQ = -1
    let htmlQ = -1

    for (const rawRange of acceptHeader.split(',')) {
        const parts = rawRange.split(';').map((part) => part.trim())
        const mediaType = parts[0]?.toLowerCase()
        if (mediaType !== 'text/markdown' && mediaType !== 'text/html') continue

        let q = 1
        for (let i = 1; i < parts.length; i++) {
            const param = parts[i]
            const eqIdx = param.indexOf('=')
            if (eqIdx === -1) continue

            const key = param.slice(0, eqIdx).trim().toLowerCase()
            if (key !== 'q') continue

            const rawVal = param.slice(eqIdx + 1).trim()
            const parsed = Number(rawVal)
            if (!rawVal || !Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
                q = 0
            } else {
                q = parsed
            }
            break
        }

        if (mediaType === 'text/markdown') {
            markdownQ = Math.max(markdownQ, q)
        } else {
            htmlQ = Math.max(htmlQ, q)
        }
    }

    return markdownQ > 0 && markdownQ >= htmlQ
}

/**
 * Maps a normalized route pathname to its static `.md` mirror path when it falls
 * under one of the configured prefixes. Returns `null` for `/`, paths already
 * ending in `.md`, path traversal segments, or non-matching routes.
 */
export function mirrorPathForRoute(
    pathname: string,
    prefixes: readonly string[] = DEFAULT_MARKDOWN_PREFIXES
): string | null {
    const normalized = normalizePathname(pathname)
    if (normalized === '/') return null
    if (normalized.toLowerCase().endsWith('.md')) return null
    if (normalized.split('/').includes('..')) return null

    for (const rawPrefix of prefixes) {
        const prefix = normalizePathname(rawPrefix)
        if (prefix === '/') continue

        if (normalized === prefix) {
            return prefix === '/examples' ? '/examples.md' : `${prefix}/index.md`
        }
        if (normalized.startsWith(`${prefix}/`)) {
            return `${normalized}.md`
        }
    }

    return null
}

/**
 * Creates a SvelteKit `Handle` that negotiates `Accept: text/markdown` requests
 * to pre-generated static `.md` mirrors and advertises the mirror via HTTP
 * `Link` + `Vary: Accept` headers on HTML responses.
 */
export const createMarkdownNegotiationHandle = (options?: MarkdownNegotiationOptions): Handle => {
    const prefixes = options?.prefixes ?? DEFAULT_MARKDOWN_PREFIXES
    const includeLinkHeader = options?.includeLinkHeader ?? true

    return async ({ event, resolve }) => {
        const method = event.request.method.toUpperCase()
        if (method !== 'GET' && method !== 'HEAD') {
            return resolve(event)
        }

        const mirrorPath = mirrorPathForRoute(event.url.pathname, prefixes)
        if (!mirrorPath) {
            return resolve(event)
        }

        if (prefersMarkdown(event.request.headers.get('accept'))) {
            try {
                const mirrorResponse = await event.fetch(mirrorPath)
                const mirrorContentType =
                    mirrorResponse.headers.get('content-type')?.toLowerCase() ?? ''

                if (mirrorResponse.ok && !mirrorContentType.includes('text/html')) {
                    const headers = new Headers(mirrorResponse.headers)
                    headers.set('Content-Type', 'text/markdown; charset=utf-8')
                    headers.set('X-Content-Type-Options', 'nosniff')
                    appendVaryHeader(headers, 'Accept')
                    appendAlternateMarkdownLink(headers, mirrorPath)

                    if (method === 'HEAD') {
                        await mirrorResponse.body?.cancel().catch(() => {})
                        return new Response(null, { status: 200, headers })
                    }

                    return new Response(mirrorResponse.body, { status: 200, headers })
                }

                await mirrorResponse.body?.cancel().catch(() => {})
            } catch {
                // Fall through cleanly to normal HTML rendering when the mirror is unavailable.
            }

            return resolve(event)
        }

        const response = await resolve(event)
        const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
        if (!contentType.includes('text/html')) {
            return response
        }

        const headers = new Headers(response.headers)
        appendVaryHeader(headers, 'Accept')
        if (includeLinkHeader) {
            appendAlternateMarkdownLink(headers, mirrorPath)
        }

        return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers
        })
    }
}
