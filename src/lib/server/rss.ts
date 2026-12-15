import type { DocsKitConfig } from '../config.js'
import type { BlogPostMeta } from '../types/blog.js'
import { generateRssFeed } from '../utils/rss.js'

export interface CreateRssResponseOptions {
    /** Blog post metadata list (typically sorted newest-first). */
    posts: BlogPostMeta[]
    /** Site configuration used for channel title, link, and description. */
    config: DocsKitConfig
    /** Base path for blog routes. Defaults to `'/blog'`. */
    basePath?: string
    /** Optional extra or override response headers. */
    headers?: HeadersInit
}

/**
 * Generates an RSS 2.0 XML `Response` for a site's blog feed.
 * Mirrors `createSitemapResponse` with standard caching and content-type headers.
 */
export function createRssResponse(options: CreateRssResponseOptions): Response {
    const { posts, config, basePath = '/blog', headers } = options
    const xml = generateRssFeed(posts, config, basePath)

    const responseHeaders = new Headers({
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'max-age=0, s-maxage=3600'
    })
    if (headers) {
        new Headers(headers).forEach((value, key) => {
            responseHeaders.set(key, value)
        })
    }

    return new Response(xml, { headers: responseHeaders })
}
