import type { BlogPostMeta } from '../types/blog.js'
import { estimateReadingTime } from './reading-time.js'

/** Shape of an mdsvex module returned by import.meta.glob on .svx files. */
interface MdsvexModule {
    metadata?: Record<string, unknown>
}

/**
 * Loads blog post metadata from mdsvex `.svx` route files.
 *
 * @param globResult - Result of `import.meta.glob('/src/routes/blog/&ast;/+page.svx', { eager: true })`.
 * @param includeDrafts - Whether to include draft posts (defaults to false).
 * @returns Array of blog post metadata sorted by date (newest first).
 *
 * @example
 * ```ts
 * const modules = import.meta.glob('/src/routes/blog/&#42;/+page.svx', { eager: true })
 * const posts = loadBlogPostsMdsvex(modules)
 * ```
 */
export const loadBlogPostsMdsvex = (
    globResult: Record<string, MdsvexModule>,
    includeDrafts = false
): BlogPostMeta[] => {
    const posts: BlogPostMeta[] = []

    for (const [filepath, module] of Object.entries(globResult)) {
        const data = module.metadata
        if (!data) continue

        const isDraft = data.draft === true
        if (isDraft && !includeDrafts) continue

        // Extract slug from route path: /src/routes/blog/my-post/+page.svx → my-post
        const segments = filepath.split('/')
        const slug = segments[segments.length - 2] ?? ''
        if (!slug) continue

        const description = String(data.description ?? '')

        posts.push({
            slug,
            title: String(data.title ?? slug),
            date: data.date instanceof Date ? data.date.toISOString() : String(data.date ?? ''),
            description,
            tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
            author: String(data.author ?? 'Humanspeak'),
            draft: isDraft || undefined,
            readingTime: data.readingTime
                ? Number(data.readingTime)
                : estimateReadingTime(description),
            ogSlug: String(data.ogSlug ?? `blog-${slug}`)
        })
    }

    const toTimestamp = (dateStr: string): number => {
        const ms = new Date(dateStr).getTime()
        return Number.isNaN(ms) ? 0 : ms
    }

    return posts.sort((a, b) => toTimestamp(b.date) - toTimestamp(a.date))
}

/**
 * Formats an ISO blog date string in UTC so date-only strings like `'2026-04-01'`
 * render deterministically across all timezones and avoid SSR/client hydration
 * mismatches. Returns the original input string when it cannot be parsed.
 *
 * @param iso - ISO date string (e.g. `'2026-04-01'`).
 * @param month - Month format (`'long'` or `'short'`, defaults to `'long'`).
 * @returns Formatted date string in UTC, or `iso` if invalid.
 */
export const formatBlogDate = (iso: string, month: 'long' | 'short' = 'long'): string => {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return iso
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month,
        day: 'numeric',
        timeZone: 'UTC'
    })
}

/**
 * Filters blog posts by a specific tag.
 *
 * @param posts - Array of blog post metadata.
 * @param tag - Tag to filter by (case-insensitive).
 * @returns Filtered array of posts containing the specified tag.
 */
export const filterByTag = (posts: BlogPostMeta[], tag: string): BlogPostMeta[] => {
    const lower = tag.toLowerCase()
    return posts.filter((p) => p.tags.some((t) => t.toLowerCase() === lower))
}

/**
 * Extracts all unique tags from a list of blog posts, sorted by frequency (most used first).
 *
 * @param posts - Array of blog post metadata.
 * @returns Array of unique tag strings.
 */
export const getAllTags = (posts: BlogPostMeta[]): string[] => {
    const counts = new Map<string, number>()
    for (const post of posts) {
        for (const tag of post.tags) {
            counts.set(tag, (counts.get(tag) ?? 0) + 1)
        }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([tag]) => tag)
}
