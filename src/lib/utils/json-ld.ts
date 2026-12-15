/**
 * Escape HTML special characters for safe interpolation inside HTML strings.
 *
 * @param value - Raw string to escape.
 * @returns HTML-escaped string.
 */
export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

/**
 * Serialize a value as JSON safe for embedding inside a `<script>` element.
 * Escapes `<` (`\u003c`) as well as U+2028 and U+2029 line/paragraph separators.
 *
 * @param data - JSON-serializable structured data payload.
 * @returns Escaped JSON string.
 */
export function serializeJsonLdPayload(data: unknown): string {
    return JSON.stringify(data)
        .replace(/</g, '\\u003c')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029')
}

/**
 * Serialize a JSON-LD structured data payload wrapped in a `<script type="application/ld+json">` tag.
 *
 * @param data - JSON-LD structured data object.
 * @returns Complete `<script type="application/ld+json">...</script>` HTML string.
 */
export function serializeJsonLd(data: unknown): string {
    return `<${'script'} type="application/ld+json">${serializeJsonLdPayload(data)}</${'script'}>`
}

export interface HumanspeakOrgOptions {
    includeLogo?: boolean
    sameAs?: string[]
}

export interface HumanspeakOrgSchema {
    '@type': 'Organization'
    '@id': 'https://humanspeak.com/#org'
    name: 'Humanspeak'
    url: 'https://humanspeak.com'
    logo?: {
        '@type': 'ImageObject'
        url: 'https://humanspeak.com/humanspeak.svg'
    }
    sameAs?: string[]
}

/**
 * Create the canonical Humanspeak Organization JSON-LD entity.
 *
 * @param opts - Optional logo and sameAs links.
 * @returns Schema.org Organization entity.
 */
export function createHumanspeakOrg(opts?: HumanspeakOrgOptions): HumanspeakOrgSchema {
    return {
        '@type': 'Organization',
        '@id': 'https://humanspeak.com/#org',
        name: 'Humanspeak',
        url: 'https://humanspeak.com',
        ...(opts?.includeLogo
            ? {
                  logo: {
                      '@type': 'ImageObject' as const,
                      url: 'https://humanspeak.com/humanspeak.svg' as const
                  }
              }
            : {}),
        ...(opts?.sameAs && opts.sameAs.length > 0 ? { sameAs: opts.sameAs } : {})
    }
}

/**
 * Returns true if an author string is empty or refers to the Humanspeak organization.
 *
 * @param author - Author name from post metadata.
 * @returns Whether the author should resolve to the Humanspeak Organization entity.
 */
export function isHumanspeakOrgAuthor(author?: string): boolean {
    if (!author) return true
    const normalized = author.trim().toLowerCase()
    return normalized === '' || normalized === 'humanspeak' || normalized === 'humanspeak, inc.'
}
