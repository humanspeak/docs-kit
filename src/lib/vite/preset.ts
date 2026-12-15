/**
 * Unified Vite plugin preset for `@humanspeak/docs-kit`.
 *
 * Replaces 120+ lines of manual plugin wiring in consumer `vite.config.ts`
 * files with a single `...docsKitVitePlugins({ config, ... })` call that
 * derives shared metadata from `DocsKitConfig`, propagates `comparisons` to
 * sitemap + social cards + llms, defaults `llms-full.txt` prepend/append to
 * match `llms.txt`, and guarantees canonical plugin execution order.
 */
import type { Plugin } from 'vite'

import type { DocsKitConfig } from '../config.js'
import { blogMirrorsPlugin, type BlogMirrorsOptions } from './blog-mirrors.js'
import { orderCompetitors, type ComparisonsOptions } from './compare-mirrors.js'
import { demoManifestPlugin, type DemoManifestOptions } from './demo-manifest.js'
import { docMirrorsPlugin, type DocMirrorsOptions } from './doc-mirrors.js'
import { exampleMirrorsPlugin, type ExampleMirrorsOptions } from './example-mirrors.js'
import { indexNowPlugin, type IndexNowOptions } from './indexnow.js'
import { llmsFullPlugin, type LlmsFullOptions } from './llms-full.js'
import { llmsPlugin, type LlmsOptions } from './llms.js'
import { sitemapManifestPlugin, type SitemapManifestOptions } from './sitemap-manifest.js'
import { socialCardsPlugin, type PageSeoData, type SocialCardsOptions } from './social-cards.js'

const COMPARE_SOCIAL_FEATURES = [
    'Feature Comparison',
    'Pros & Cons',
    'Migration Guide',
    'Honest Verdict'
]

export interface DocsKitLlmsPresetOptions {
    /** Markdown insert prepended to `llms.txt` (and `llms-full.txt` unless `fullPrepend` is set). */
    prepend?: string
    /** Markdown insert appended to `llms.txt` (and `llms-full.txt` unless `fullAppend` is set). */
    append?: string
    /** Override prepend insert for `llms-full.txt`. Pass `''` to omit while keeping `prepend` on `llms.txt`. */
    fullPrepend?: string
    /** Override append insert for `llms-full.txt`. Pass `''` to omit while keeping `append` on `llms.txt`. */
    fullAppend?: string
    /** Set `false` to disable both `llmsPlugin` and `llmsFullPlugin`. Default `true`. */
    enabled?: boolean
    /** Override `# heading` package name (defaults to `config.name`). */
    pkgName?: string
    /** Override `>` description blockquote (defaults to `config.description`). */
    description?: string
    /** Extra low-level overrides forwarded to `llmsPlugin`. */
    indexOptions?: Partial<LlmsOptions>
    /** Extra low-level overrides forwarded to `llmsFullPlugin`. */
    fullOptions?: Partial<LlmsFullOptions>
}

export interface DocsKitVitePluginsOptions {
    /** Shared docs site configuration. Drives `siteUrl`, `pkgName`, `description`,
     *  `npmPackage`, `defaultTitle`, `defaultDescription`, and `defaultFeatures`. */
    config: DocsKitConfig
    /** Optional filesystem root forwarded to every enabled plugin unless overridden per plugin. */
    root?: string
    /** Comparison data auto-wired into `sitemapManifestPlugin`, `socialCardsPlugin`,
     *  `llmsPlugin`, and `llmsFullPlugin`. */
    comparisons?: ComparisonsOptions
    /** Configuration for `llmsPlugin` + `llmsFullPlugin`, or `false` to disable both. */
    llms?: DocsKitLlmsPresetOptions | false
    /** Configuration for `demoManifestPlugin` (default `{ split: true }`), or `false` to disable. */
    demoManifest?: DemoManifestOptions | false
    /** Configuration for `docMirrorsPlugin`, or `false` to disable. */
    docMirrors?: Partial<DocMirrorsOptions> | false
    /** Configuration for `blogMirrorsPlugin`, or `false` to disable. */
    blogMirrors?: Partial<BlogMirrorsOptions> | false
    /** Configuration for `exampleMirrorsPlugin`, or `false` to disable. */
    exampleMirrors?: Partial<ExampleMirrorsOptions> | false
    /** Configuration for `socialCardsPlugin`, or `false` to disable. */
    socialCards?: Partial<SocialCardsOptions> | false
    /** Configuration for `sitemapManifestPlugin` (default `{ blogDir: false }`), or `false` to disable. */
    sitemap?: Partial<SitemapManifestOptions> | false
    /** IndexNow submission config. Plugin is included only when an object with a non-empty `key` is passed. */
    indexNow?: ({ key: string } & Partial<IndexNowOptions>) | false
}

function mergeSocialExtraPages(
    generated: PageSeoData[],
    custom: PageSeoData[] | undefined
): PageSeoData[] | undefined {
    const bySlug = new Map<string, PageSeoData>()
    for (const page of generated) {
        bySlug.set(page.ogSlug, page)
    }
    for (const page of custom ?? []) {
        bySlug.set(page.ogSlug, page)
    }
    return bySlug.size > 0 ? Array.from(bySlug.values()) : undefined
}

/**
 * Create the canonical ordered array of `@humanspeak/docs-kit` Vite plugins:
 *
 *   1. `sitemapManifestPlugin`
 *   2. `demoManifestPlugin`
 *   3. `docMirrorsPlugin`
 *   4. `blogMirrorsPlugin`
 *   5. `exampleMirrorsPlugin`
 *   6. `llmsPlugin`
 *   7. `llmsFullPlugin`
 *   8. `socialCardsPlugin`
 *   9. `indexNowPlugin` (only when `indexNow.key` is provided)
 */
export function docsKitVitePlugins(options: DocsKitVitePluginsOptions): Plugin[] {
    const {
        config,
        root,
        comparisons,
        llms,
        demoManifest,
        docMirrors,
        blogMirrors,
        exampleMirrors,
        socialCards,
        sitemap,
        indexNow
    } = options

    if (!config) {
        throw new Error('[docs-kit:preset] `config` option is required')
    }

    const orderedCompetitors = comparisons
        ? orderCompetitors(comparisons.competitors, comparisons.priority)
        : []

    const plugins: Plugin[] = []

    // 1. sitemapManifestPlugin
    if (sitemap !== false) {
        const compareSitemapPages = orderedCompetitors.map((competitor) => ({
            route: `/compare/${competitor.slug}`
        }))
        const extraPages = [...compareSitemapPages, ...(sitemap?.extraPages ?? [])]
        plugins.push(
            sitemapManifestPlugin({
                blogDir: false,
                ...(root !== undefined ? { root } : {}),
                ...sitemap,
                ...(extraPages.length > 0 ? { extraPages } : {})
            })
        )
    }

    // 2. demoManifestPlugin
    if (demoManifest !== false) {
        plugins.push(
            demoManifestPlugin({
                split: true,
                ...(root !== undefined ? { root } : {}),
                ...demoManifest
            })
        )
    }

    // 3. docMirrorsPlugin
    if (docMirrors !== false) {
        plugins.push(
            docMirrorsPlugin({
                siteUrl: config.url,
                ...(root !== undefined ? { root } : {}),
                ...docMirrors
            })
        )
    }

    // 4. blogMirrorsPlugin
    if (blogMirrors !== false) {
        plugins.push(
            blogMirrorsPlugin({
                siteUrl: config.url,
                ...(root !== undefined ? { root } : {}),
                ...blogMirrors
            })
        )
    }

    // 5. exampleMirrorsPlugin
    if (exampleMirrors !== false) {
        plugins.push(
            exampleMirrorsPlugin({
                siteUrl: config.url,
                ...(root !== undefined ? { root } : {}),
                ...exampleMirrors
            })
        )
    }

    // 6 & 7. llmsPlugin + llmsFullPlugin
    const llmsEnabled = llms !== false && llms?.enabled !== false
    if (llmsEnabled) {
        const llmsOpts = typeof llms === 'object' && llms !== null ? llms : {}
        const pkgName = llmsOpts.pkgName ?? config.name
        const description = llmsOpts.description ?? config.description
        const prepend = llmsOpts.prepend
        const append = llmsOpts.append
        const fullPrepend = llmsOpts.fullPrepend !== undefined ? llmsOpts.fullPrepend : prepend
        const fullAppend = llmsOpts.fullAppend !== undefined ? llmsOpts.fullAppend : append

        const manifestPath = sitemap !== false ? sitemap?.output : undefined
        const mirrorsDir = docMirrors !== false ? docMirrors?.outputDir : undefined
        const blogMirrorsDir = blogMirrors !== false ? blogMirrors?.outputDir : undefined
        const blogRoute = blogMirrors !== false ? blogMirrors?.blogRoute : undefined
        const exampleMirrorsDir = exampleMirrors !== false ? exampleMirrors?.outputDir : undefined
        const exampleIndexOutput =
            exampleMirrors !== false ? exampleMirrors?.indexOutput : undefined
        const examplesRoute = exampleMirrors !== false ? exampleMirrors?.examplesRoute : undefined
        const comparisonMirrorsDir = comparisons?.outputDir

        plugins.push(
            llmsPlugin({
                siteUrl: config.url,
                pkgName,
                description,
                ...(root !== undefined ? { root } : {}),
                ...(prepend !== undefined ? { prepend } : {}),
                ...(append !== undefined ? { append } : {}),
                ...(manifestPath !== undefined ? { manifestPath } : {}),
                ...(mirrorsDir !== undefined ? { mirrorsDir } : {}),
                ...(blogMirrorsDir !== undefined ? { blogMirrorsDir } : {}),
                ...(blogRoute !== undefined ? { blogRoute } : {}),
                ...(exampleMirrorsDir !== undefined ? { exampleMirrorsDir } : {}),
                ...(exampleIndexOutput !== undefined ? { exampleIndexOutput } : {}),
                ...(examplesRoute !== undefined ? { examplesRoute } : {}),
                ...(comparisons !== undefined ? { comparisons } : {}),
                ...llmsOpts.indexOptions
            })
        )

        plugins.push(
            llmsFullPlugin({
                siteUrl: config.url,
                pkgName,
                ...(root !== undefined ? { root } : {}),
                ...(fullPrepend !== undefined ? { prepend: fullPrepend } : {}),
                ...(fullAppend !== undefined ? { append: fullAppend } : {}),
                ...(mirrorsDir !== undefined ? { mirrorsDir } : {}),
                ...(blogMirrorsDir !== undefined ? { blogMirrorsDir } : {}),
                ...(comparisonMirrorsDir !== undefined ? { comparisonMirrorsDir } : {}),
                ...llmsOpts.fullOptions
            })
        )
    }

    // 8. socialCardsPlugin
    if (socialCards !== false) {
        const compareSocialPages: PageSeoData[] = comparisons
            ? [
                  {
                      ogSlug: 'compare',
                      ogTitle: `${config.name} vs Alternatives`,
                      ogTagline: `Honest, side-by-side comparisons against ${config.name} alternatives.`,
                      ogFeatures: COMPARE_SOCIAL_FEATURES
                  },
                  ...orderedCompetitors.map((competitor) => ({
                      ogSlug: `compare-${competitor.slug}`,
                      ogTitle: `vs ${competitor.name}`,
                      ogTagline: competitor.tagline,
                      ogFeatures: COMPARE_SOCIAL_FEATURES
                  }))
              ]
            : []

        const extraPages = mergeSocialExtraPages(compareSocialPages, socialCards?.extraPages)

        plugins.push(
            socialCardsPlugin({
                npmPackage: config.npmPackage,
                defaultTitle: config.name,
                defaultDescription: config.description,
                defaultFeatures: config.defaultFeatures,
                ...(root !== undefined ? { rootDir: root } : {}),
                ...socialCards,
                ...(extraPages !== undefined ? { extraPages } : {})
            })
        )
    }

    // 9. indexNowPlugin (only when indexNow with a key is passed)
    if (indexNow && indexNow.key) {
        plugins.push(
            indexNowPlugin({
                siteUrl: config.url,
                ...(root !== undefined ? { root } : {}),
                ...indexNow
            })
        )
    }

    return plugins
}
