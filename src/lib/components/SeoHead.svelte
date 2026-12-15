<script lang="ts">
    import { page } from '$app/state'
    import type { DocsKitConfig } from '../config.js'
    import type { SeoContext } from '../contexts/seo.js'
    import { createHumanspeakOrg, serializeJsonLd } from '../utils/json-ld.js'

    const { seo, config, favicon }: {
        seo: SeoContext
        config: DocsKitConfig
        favicon?: string
    } = $props()

    // Build URLs against the configured site origin rather than
    // `page.url.origin`. During SvelteKit prerender, the latter resolves to
    // the sentinel `http://sveltekit-prerender`, which SvelteKit rewrites in
    // `<link href>` attributes but NOT inside `<meta content="...">` — so
    // og:image / twitter:image leaked the placeholder into production HTML
    // and broke social previews. Trailing slash is stripped defensively so
    // consumers can configure `url` with or without one.
    const siteOrigin = $derived(config.url.replace(/\/+$/, ''))
    const canonicalUrl = $derived(`${siteOrigin}${page.url.pathname}`)
    const pageTitle = $derived(page.data?.title as string | undefined)
    const pageDesc = $derived(page.data?.description as string | undefined)

    const resolvedTitle = $derived(
        seo.title ??
            (pageTitle
                ? pageTitle.includes(config.name)
                    ? pageTitle
                    : `${pageTitle} | ${config.name}`
                : config.name)
    )
    const resolvedDescription = $derived(seo.description ?? pageDesc ?? config.description)
    const ogImageUrl = $derived(
        seo.ogSlug
            ? `${siteOrigin}/social-cards/og-${seo.ogSlug}.png`
            : `${siteOrigin}/og-default.png`
    )

    const websiteJsonLd = $derived.by(() => {
        const sameAs = [
            // A private repo's URL is a 404 for visitors — omit it.
            ...(config.hideGithub ? [] : [`https://github.com/${config.repo}`]),
            ...(config.hideNpm ? [] : [`https://www.npmjs.com/package/${config.npmPackage}`])
        ]
        return serializeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: config.name,
            alternateName: config.npmPackage,
            url: config.url,
            description: config.description,
            publisher: createHumanspeakOrg({ includeLogo: true }),
            ...(sameAs.length > 0 ? { sameAs } : {})
        })
    })
</script>

<svelte:head>
    <title>{resolvedTitle}</title>
    {#if favicon}
        <link rel="icon" href={favicon} />
    {/if}
    <meta name="description" content={resolvedDescription} />
    <link rel="canonical" href={canonicalUrl} />
    <link rel="alternate" type="text/plain" href="/llms.txt" title="LLM-optimized content" />
    {#if seo.markdownHref?.startsWith('/') && !seo.markdownHref.startsWith('//')}
        <link rel="alternate" type="text/markdown" href={seo.markdownHref} title="Markdown mirror" />
    {/if}
    <meta name="robots" content="index, follow, max-image-preview:large" />
    <meta name="author" content="Humanspeak" />
    <meta name="keywords" content={config.keywords.join(', ')} />
    <meta property="og:title" content={resolvedTitle} />
    <meta property="og:description" content={resolvedDescription} />
    <meta property="og:image" content={ogImageUrl} />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:type" content="image/png" />
    <meta
        property="og:image:alt"
        content={seo.ogTitle
            ? `${seo.ogTitle} — ${config.name}`
            : `${config.name} — ${config.description}`}
    />
    <meta property="og:type" content={seo.ogType ?? 'website'} />
    <meta property="og:site_name" content={config.name} />
    <meta property="og:url" content={canonicalUrl} />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content={resolvedTitle} />
    <meta name="twitter:description" content={resolvedDescription} />
    <meta name="twitter:image" content={ogImageUrl} />
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- static JSON-LD, no user input -->
    {@html websiteJsonLd}
</svelte:head>
