<!--
  @component
  Generates Article JSON-LD structured data for a blog post.
-->
<script lang="ts">
    import type { DocsKitConfig } from '../config.js'
    import type { BlogPostMeta } from '../types/blog.js'
    import {
        createHumanspeakOrg,
        isHumanspeakOrgAuthor,
        serializeJsonLd
    } from '../utils/json-ld.js'

    const {
        post,
        config,
        basePath = '/blog'
    }: {
        post: BlogPostMeta
        config: DocsKitConfig
        basePath?: string
    } = $props()

    const siteOrigin = $derived(config.url.replace(/\/+$/, ''))

    const ogImageUrl = $derived(
        post.ogSlug
            ? `${siteOrigin}/social-cards/og-${post.ogSlug}.png`
            : `${siteOrigin}/og-default.png`
    )

    const author = $derived(
        isHumanspeakOrgAuthor(post.author)
            ? createHumanspeakOrg()
            : { '@type': 'Person', name: post.author }
    )

    const jsonLd = $derived(
        serializeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: post.title,
            description: post.description,
            datePublished: post.date,
            dateModified: post.date,
            author,
            publisher: createHumanspeakOrg({ includeLogo: true }),
            mainEntityOfPage: {
                '@type': 'WebPage',
                '@id': `${siteOrigin}${basePath}/${post.slug}`
            },
            image: ogImageUrl,
            keywords: post.tags.join(', ')
        })
    )
</script>

<svelte:head>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- static JSON-LD, no user input -->
    {@html jsonLd}
</svelte:head>
