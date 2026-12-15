/**
 * Server-only utilities for SvelteKit `+page.server.ts` / `+layout.server.ts`
 * files. Importing from this subpath signals to Vite that the module
 * must not be bundled into client code.
 */

export {
    createPackageStatsLoad,
    fetchPackageStats,
    type FetchPackageStatsOptions,
    type PackageStats,
    type PackageStatsLoadOptions
} from './package-stats.js'
export {
    DEFAULT_AI_CRAWLERS,
    createRobotsResponse,
    type CreateRobotsResponseOptions
} from './robots.js'
export { createRssResponse, type CreateRssResponseOptions } from './rss.js'
export { createSitemapResponse, type CreateSitemapResponseOptions } from './sitemap.js'
