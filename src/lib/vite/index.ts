/**
 * `@humanspeak/docs-kit/vite` — Vite-plugin entry point.
 *
 * Plugins exported from here are meant to be added to a consumer's
 * `vite.config.ts` plugins array. They handle build-time and dev-time
 * concerns that can't be solved from inside Svelte components themselves
 * (filesystem scanning, manifest emission, etc.).
 */
export { blogMirrorsPlugin, type BlogMirrorsOptions } from './blog-mirrors.js'
export {
    buildComparisonMirrors,
    orderCompetitors,
    writeComparisonMirrors,
    type ComparisonsOptions
} from './compare-mirrors.js'
export { demoManifestPlugin, type DemoManifestOptions } from './demo-manifest.js'
export { docMirrorsPlugin, type DocMirrorsOptions } from './doc-mirrors.js'
export { exampleMirrorsPlugin, type ExampleMirrorsOptions } from './example-mirrors.js'
export { indexNowPlugin, type IndexNowOptions } from './indexnow.js'
export { llmsFullPlugin, type LlmsFullOptions } from './llms-full.js'
export { llmsPlugin, type LlmsOptions } from './llms.js'
export {
    docsKitVitePlugins,
    type DocsKitLlmsPresetOptions,
    type DocsKitVitePluginsOptions
} from './preset.js'
export { sitemapManifestPlugin, type SitemapManifestOptions } from './sitemap-manifest.js'
export { socialCardsPlugin, type PageSeoData, type SocialCardsOptions } from './social-cards.js'
