import type { Handle } from '@sveltejs/kit/hooks'

const CSP_HASH_LITERAL_REGEX = /^'sha(?:256|384|512)-[A-Za-z0-9+/_-]+={0,2}'$/
const SCRIPT_SRC_DIRECTIVE_REGEX = /(^|;\s*)(script-src)(?=\s|;|$)([^;]*)/i

export interface JsonLdCspOptions {
    /**
     * Explicit allowlist of CSP hash literals (`'sha256-...'`, `'sha384-...'`,
     * or `'sha512-...'`) to append to the `script-src` directive on HTML responses.
     *
     * Only use this for known, static executable inline scripts (such as a fixed
     * `mode-watcher` initialization snippet). Non-executable
     * `<script type="application/ld+json">` blocks do not require CSP hashes.
     */
    allowedHashes?: string[]
}

const normalizeAllowedHashes = (allowedHashes?: string[]): string[] => {
    if (!allowedHashes?.length) return []

    const deduped: string[] = []
    const seen = new Set<string>()

    for (const hash of allowedHashes) {
        if (!CSP_HASH_LITERAL_REGEX.test(hash)) {
            throw new TypeError(
                `Invalid CSP hash literal "${hash}". Expected 'sha256-...', 'sha384-...', or 'sha512-...'.`
            )
        }
        if (!seen.has(hash)) {
            seen.add(hash)
            deduped.push(hash)
        }
    }

    return deduped
}

/**
 * Creates a handle that optionally appends caller-allowlisted CSP script hashes
 * to the `script-src` directive of `text/html` responses.
 *
 * Historically this handle scanned rendered HTML and hashed every inline
 * `<script>` tag automatically. That behavior was removed because:
 * 1. Auto-hashing arbitrary inline `<script>` tags would whitelist any injected
 *    XSS script and defeat CSP protection.
 * 2. `<script type="application/ld+json">` blocks are non-executable data blocks
 *    under the HTML and CSP specifications and do not need `script-src` hashes.
 * 3. Buffering HTML via `response.text()` disabled response streaming.
 *
 * When `options.allowedHashes` is omitted or empty, this handle is a streaming
 * pass-through no-op. When `options.allowedHashes` is provided, only validated
 * hashes not already present in `script-src` are appended (and `script-src 'none'`
 * is never mutated), while passing `response.body` through without buffering.
 */
export const createJsonLdCspHandle = (options?: JsonLdCspOptions): Handle => {
    const allowedHashes = normalizeAllowedHashes(options?.allowedHashes)

    if (allowedHashes.length === 0) {
        return ({ event, resolve }) => resolve(event)
    }

    return async ({ event, resolve }) => {
        const response = await resolve(event)

        const contentType = response.headers.get('content-type')
        if (!contentType?.toLowerCase().includes('text/html')) return response

        const csp = response.headers.get('content-security-policy')
        if (!csp) return response

        const match = SCRIPT_SRC_DIRECTIVE_REGEX.exec(csp)
        if (!match) return response

        const existingTokens = match[3].trim().split(/\s+/).filter(Boolean)
        if (existingTokens.some((token) => token.toLowerCase() === "'none'")) {
            return response
        }

        const existingSet = new Set(existingTokens)
        const missingHashes = allowedHashes.filter((hash) => !existingSet.has(hash))
        if (missingHashes.length === 0) return response

        const newCsp = csp.replace(SCRIPT_SRC_DIRECTIVE_REGEX, `$1$2$3 ${missingHashes.join(' ')}`)
        const newHeaders = new Headers(response.headers)
        newHeaders.set('content-security-policy', newCsp)

        return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers: newHeaders
        })
    }
}
