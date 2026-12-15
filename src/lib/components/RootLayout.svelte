<!--
  @component
  Root layout wrapper: ModeWatcher, SEO context, breadcrumbs, MotionConfig, and optional JSON-LD.
-->
<script lang="ts">
    import { ModeWatcher } from 'mode-watcher'
    import { MotionConfig } from '@humanspeak/svelte-motion'
    import type { Snippet } from 'svelte'
    import type { DocsKitConfig } from '../config.js'
    import type { SeoContext } from '../contexts/seo.js'
    import { createHumanspeakOrg, serializeJsonLd } from '../utils/json-ld.js'
    import BreadcrumbContextProvider from './BreadcrumbContextProvider.svelte'
    import BreadcrumbJsonLd from './BreadcrumbJsonLd.svelte'
    import SeoContextProvider from './SeoContextProvider.svelte'
    import SeoH1 from './SeoH1.svelte'
    import SeoHead from './SeoHead.svelte'

    const {
        config,
        favicon = '/favicon.png',
        stars,
        version,
        emitSoftwareApp = true,
        children
    }: {
        config: DocsKitConfig
        /** Stable public PNG/ICO URL. Keep visible header logos separate. */
        favicon?: string
        stars?: number
        version?: string
        emitSoftwareApp?: boolean
        children: Snippet
    } = $props()

    // SEO state — owned here, passed to SeoContextProvider for child access
    const seo = $state<SeoContext>({})

    const npmUrl = $derived(`https://www.npmjs.com/package/${config.npmPackage}`)
    const repoUrl = $derived(`https://github.com/${config.repo}`)

    const softwareAppJsonLd = $derived(
        emitSoftwareApp
            ? serializeJsonLd({
                  '@context': 'https://schema.org',
                  '@type': 'SoftwareApplication',
                  name: config.name,
                  description: config.description,
                  url: config.url,
                  ...(config.hideNpm ? {} : { downloadUrl: npmUrl }),
                  applicationCategory: 'DeveloperApplication',
                  operatingSystem: 'Any',
                  softwareRequirements: config.softwareRequirements ?? 'Svelte 5',
                  ...(version ? { softwareVersion: version } : {}),
                  license: 'https://opensource.org/licenses/MIT',
                  keywords: config.keywords,
                  // A private repo's URLs are 404s for visitors — omit them.
                  ...(config.hideGithub
                      ? {}
                      : {
                            codeRepository: repoUrl,
                            releaseNotes: `${repoUrl}/releases`
                        }),
                  ...(config.programmingLanguages
                      ? { programmingLanguage: config.programmingLanguages }
                      : {}),
                  author: createHumanspeakOrg({
                      sameAs: [
                          'https://github.com/humanspeak',
                          ...(config.hideNpm ? [] : [npmUrl]),
                          ...(config.hideGithub ? [] : [repoUrl])
                      ]
                  }),
                  offers: {
                      '@type': 'Offer',
                      price: '0',
                      priceCurrency: 'USD'
                  },
                  ...(typeof stars === 'number' && stars > 0
                      ? {
                            interactionStatistic: {
                                '@type': 'InteractionCounter',
                                interactionType: 'https://schema.org/LikeAction',
                                userInteractionCount: stars,
                                name: 'GitHub stars'
                            }
                        }
                      : {})
              })
            : null
    )
</script>

<svelte:head>
    {#if softwareAppJsonLd}
        <!-- JSON-LD structured data: SoftwareApplication -->
        <!-- trunk-ignore(eslint/svelte/no-at-html-tags) -->
        {@html softwareAppJsonLd}
    {/if}
</svelte:head>

<ModeWatcher />
<SeoContextProvider {seo}>
    <BreadcrumbContextProvider>
        <MotionConfig transition={{ duration: 0.5 }}>
            {@render children()}
        </MotionConfig>
        <BreadcrumbJsonLd {config} />
    </BreadcrumbContextProvider>
    <SeoH1 {seo} />
    <SeoHead {seo} {config} {favicon} />
</SeoContextProvider>
