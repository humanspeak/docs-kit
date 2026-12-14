<!--
  @component
  Brutalist-mono docs shell (v2).

  Wraps the full HeaderV2 + DocSlugStrip + SidebarV2 + article + TableOfContentsV2 + pager + FooterV2
  layout that every Humanspeak docs site re-implements by hand. The boilerplate that previously
  lived in each consumer's `/docs/+layout.svelte` — breadcrumbs setup, TechArticle JSON-LD per
  page, optional FAQPage JSON-LD + visible FAQ section on the configured route, auto-derived
  PagerV2 navigation, SEO article/markdown metadata, headings extraction with `afterNavigate`
  refresh — is internalised so consumer layouts shrink to ~15 lines of configuration.

  Per-consumer customisation flows through props:
   - `config` / `favicon` / `version` / `nav`     — passed straight to HeaderV2
   - `sections` / `otherProjects` / `loveAndRespect` — sidebar nav (and auto-derived PagerV2 items)
   - `siteUrl` (e.g. "https://markdown.svelte.page") — canonical base used in TechArticle JSON-LD
                                                       (defaults to `config.url`)
   - `breadcrumbResolver`                            — same shape as DocsLayout v1
   - `defaultBreadcrumbTitle`                        — fallback when page.data.title is missing
                                                        (used in both SSR and client paths)
   - `faqs`                                          — { q, a } pairs for visible FAQ section & FAQPage JSON-LD
   - `faqRoute`                                      — pathname to emit FAQs on (default '/docs')
   - `showVisibleFaqs`                               — render visible FAQ section beneath article content
                                                       (default `true`; only set `false` when the consumer's
                                                       `.svx` page visibly renders the exact same Q&As!)
   - `sitemapManifest`                               — `{ [pathname]: ISODate }`. When provided,
                                                        the per-page TechArticle JSON-LD picks
                                                        `dateModified` from it; otherwise the current
                                                        date is used.
   - `pager`                                         — custom `Snippet`, `false` to disable, or omit to
                                                       auto-wire `PagerV2` from `sections`.

  Note: this component renders a full page shell (header, sidebars, footer). Mount it from
  `/docs/+layout.svelte` and pass the page content as `children`. Do NOT also include a
  RootLayout wrapper — DocsLayoutV2 is the outer shell.
-->
<script lang="ts">
    import { afterNavigate } from '$app/navigation'
    import { page } from '$app/state'
    import { onDestroy, untrack, type Snippet } from 'svelte'
    import { enhanceCodeBlocks } from '../actions/enhanceCodeBlocks.js'
    import type { DocsKitConfig } from '../config.js'
    import { getBreadcrumbContext, type Breadcrumb } from '../contexts/breadcrumb.js'
    import { getSeoContext } from '../contexts/seo.js'
    import {
        deriveDocsPagerItems,
        normalizeDocPath,
        type NavItem,
        type NavLink,
        type NavSection
    } from '../types/nav.js'
    import { extractHeadings, type TocHeading } from '../utils/headings.js'
    import { createHumanspeakOrg, serializeJsonLd } from '../utils/json-ld.js'
    import DocSlugStrip from './DocSlugStrip.svelte'
    import FooterV2 from './FooterV2.svelte'
    import HeaderV2 from './HeaderV2.svelte'
    import PagerV2 from './PagerV2.svelte'
    import SidebarV2 from './SidebarV2.svelte'
    import TableOfContentsV2 from './TableOfContentsV2.svelte'

    interface Faq {
        q: string
        a: string
    }

    interface Props {
        config: DocsKitConfig
        favicon: string
        sections: NavSection[]
        otherProjects?: NavItem[]
        loveAndRespect?: NavItem[]
        version?: string
        nav?: NavLink[]
        siteUrl?: string
        breadcrumbResolver?: (pathname: string) => Breadcrumb[]
        defaultBreadcrumbTitle?: string
        faqs?: Faq[]
        faqRoute?: string
        /**
         * Whether to render a visible FAQ section in the DOM alongside FAQPage JSON-LD.
         * Defaults to `true`. Only set `false` when the consumer's `.svx` page already
         * renders the exact same Q&As visibly in the DOM.
         */
        showVisibleFaqs?: boolean
        sitemapManifest?: Record<string, string>
        children: Snippet
        /**
         * Optional prev/next strip (typically `PagerV2`), rendered at the bottom of
         * the content column (beneath the article, not under the table of
         * contents), flush above the footer, with the brutalist tokens available
         * but no separate background.
         *
         * - Omit (`undefined`) to auto-wire `PagerV2` from `sections`.
         * - Pass a `Snippet` to render a custom pager.
         * - Pass `false` to suppress the pager altogether.
         */
        pager?: Snippet | false
    }

    const {
        config,
        favicon,
        sections,
        otherProjects = [],
        loveAndRespect,
        version,
        nav,
        siteUrl,
        breadcrumbResolver,
        defaultBreadcrumbTitle = 'Get Started',
        faqs,
        faqRoute = '/docs',
        showVisibleFaqs = true,
        sitemapManifest,
        children,
        pager
    }: Props = $props()

    const breadcrumbContext = getBreadcrumbContext()
    const seo = getSeoContext()

    const normalizedPath = $derived(normalizeDocPath(page.url.pathname))
    const isFaqRoute = $derived(normalizedPath === normalizeDocPath(faqRoute))
    const resolvedSiteUrl = $derived((siteUrl ?? config.url).replace(/\/+$/, ''))
    const autoPagerItems = $derived(deriveDocsPagerItems(sections))

    /** Build breadcrumbs for a pathname. Uses the resolver if provided, otherwise the
     *  page title (or default) under a "Docs" root. The "Docs" root is suppressed on
     *  the doc index so a visitor never sees "Docs > Docs". */
    const buildCrumbs = (pathname: string): Breadcrumb[] => {
        if (breadcrumbResolver) return breadcrumbResolver(pathname)
        const title = (page.data?.title as string | undefined) || defaultBreadcrumbTitle
        if (normalizeDocPath(pathname) === '/docs') {
            return [{ title }]
        }
        return [{ title: 'Docs', href: '/docs' }, { title }]
    }

    // Top-level assignment populates the context during SSR so HeaderV2 and any
    // BreadcrumbJsonLd consumer see crumbs in the server HTML; the $effect catches
    // client-side navigation between sibling doc pages where the layout doesn't remount.
    //
    // The write inside the $effect is wrapped in `untrack` because Svelte 5's `$state`
    // proxy reads the existing value during a `set` to dedupe equal writes, and that
    // read would otherwise subscribe this effect to `.breadcrumbs` — i.e. the effect
    // would observe its own writes and re-fire, blowing up as
    // `effect_update_depth_exceeded`. We still need the dependency on
    // `page.url.pathname`, so that read stays outside `untrack`.
    if (breadcrumbContext) {
        breadcrumbContext.breadcrumbs = buildCrumbs(page.url.pathname)
    }
    $effect(() => {
        if (!breadcrumbContext) return
        const next = buildCrumbs(page.url.pathname)
        untrack(() => {
            breadcrumbContext.breadcrumbs = next
        })
    })

    const computeMarkdownHref = (path: string) =>
        path === '/docs' ? '/docs/index.md' : `${path}.md`

    // Populate article OG type and markdown mirror link synchronously for SSR,
    // keep them reactive across client-side doc navigations, and clear on unmount.
    if (seo) {
        seo.ogType = 'article'
        seo.markdownHref = computeMarkdownHref(normalizeDocPath(page.url.pathname))
    }
    $effect(() => {
        if (!seo) return
        const nextMarkdownHref = computeMarkdownHref(normalizedPath)
        untrack(() => {
            seo.ogType = 'article'
            seo.markdownHref = nextMarkdownHref
        })
        return () => {
            untrack(() => {
                seo.ogType = undefined
                seo.markdownHref = undefined
            })
        }
    })

    /** Pretty slug for the brut strip: "/docs" → "index", "/docs/use-spring" → "use-spring".
     *  Consumer can override the visual via the slug strip directly if a different mapping
     *  is desired — but for the standard case this is what every consumer wants. */
    const docSlug = $derived.by(() => {
        if (normalizedPath === '/docs' || normalizedPath === '/' || normalizedPath === '') {
            return 'index'
        }
        return normalizedPath.replace(/^\/docs\//, '')
    })

    const techArticleJsonLd = $derived.by(() => {
        const title = page.data?.title as string | undefined
        const description = page.data?.description as string | undefined
        if (!title) return ''
        const pathname = page.url.pathname
        const lastmod =
            sitemapManifest?.[normalizedPath] ??
            sitemapManifest?.[pathname] ??
            new Date().toISOString().split('T')[0]
        const url = `${resolvedSiteUrl}${normalizedPath}`
        return serializeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'TechArticle',
            headline: title,
            description: description || title,
            url,
            dateModified: lastmod,
            author: createHumanspeakOrg(),
            publisher: createHumanspeakOrg(),
            about: {
                '@type': 'SoftwareApplication',
                name: config.name,
                url: config.url
            },
            proficiencyLevel: 'Beginner'
        })
    })

    // FAQPage JSON-LD rides the configured route so the consumer can pin the FAQs to
    // their highest-authority doc URL. FAQ rich results lift CTR at typical SERP
    // positions and LLMs preferentially cite Q&A-structured content.
    const faqJsonLd = $derived.by(() => {
        if (!faqs || faqs.length === 0 || !isFaqRoute) return ''
        return serializeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqs.map(({ q, a }) => ({
                '@type': 'Question',
                name: q,
                acceptedAnswer: { '@type': 'Answer', text: a }
            }))
        })
    })

    const hasVisibleFaqs = $derived(
        Boolean(faqs && faqs.length > 0 && isFaqRoute && showVisibleFaqs)
    )

    // Headings extraction. Refreshed by afterNavigate (route change swaps the whole
    // content tree) and by the initial $effect once contentElement binds. Cheap and
    // doesn't fight with motion animations the way a MutationObserver-based approach
    // would in svelte-motion's prose subtree.
    let contentElement: HTMLElement | undefined = $state(undefined)
    let headings: TocHeading[] = $state([])

    const refreshHeadings = () => {
        if (!contentElement) return
        const next = extractHeadings(contentElement)
        // Untracked to avoid the same self-cycle the breadcrumb effect can hit:
        // assignment to a `$state` reads the existing value to dedupe, and that
        // read inside an `$effect` would subscribe the effect to its own write.
        untrack(() => {
            headings = next
        })
    }

    $effect(() => {
        if (contentElement) refreshHeadings()
    })

    let rafId: number | undefined

    afterNavigate(() => {
        if (rafId !== undefined) cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(() => {
            rafId = undefined
            refreshHeadings()
        })
    })

    onDestroy(() => {
        if (rafId !== undefined) {
            cancelAnimationFrame(rafId)
            rafId = undefined
        }
        if (breadcrumbContext) {
            breadcrumbContext.breadcrumbs = []
        }
    })
</script>

<svelte:head>
    {#if techArticleJsonLd}
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- static JSON-LD, no user input -->
        {@html techArticleJsonLd}
    {/if}
    {#if faqJsonLd}
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- static JSON-LD, no user input -->
        {@html faqJsonLd}
    {/if}
</svelte:head>

<div class="flex min-h-screen flex-col justify-between bg-background">
    <HeaderV2 {config} {favicon} {version} {nav} />

    <DocSlugStrip slug={docSlug} />

    <div class="flex flex-1">
        <!-- Left sidebar -->
        <aside
            class="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar-background/95 shadow-sm lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto"
        >
            <SidebarV2
                {config}
                {sections}
                currentPath={normalizedPath}
                {otherProjects}
                {loveAndRespect}
            />
        </aside>

        <!-- Main content area -->
        <main class="min-w-0 flex-1">
            <div class="flex min-w-0 min-h-full">
                <!-- Content column: article plus the optional pager pinned beneath it -->
                <div class="flex min-w-0 flex-1 flex-col">
                    <article
                        bind:this={contentElement}
                        use:enhanceCodeBlocks
                        class="min-w-0 flex-1 px-4 py-8 sm:px-6 lg:px-8"
                    >
                        <div
                            class="prose-v2 prose max-w-none text-text-primary prose-slate dark:prose-invert prose-headings:scroll-mt-20"
                        >
                            {@render children()}
                        </div>
                        {#if hasVisibleFaqs && faqs}
                            <section
                                class="dk-docs-faq brut-tokens not-prose"
                                aria-labelledby="dk-faq-heading"
                            >
                                <div class="dk-docs-faq-kicker">// faq</div>
                                <h2 id="dk-faq-heading" class="dk-docs-faq-heading">
                                    Frequently Asked Questions
                                </h2>
                                <dl class="dk-docs-faq-list">
                                    {#each faqs as faq (faq.q)}
                                        <div class="dk-docs-faq-item">
                                            <dt class="dk-docs-faq-q">{faq.q}</dt>
                                            <dd class="dk-docs-faq-a">{faq.a}</dd>
                                        </div>
                                    {/each}
                                </dl>
                            </section>
                        {/if}
                    </article>
                    {#if typeof pager === 'function'}
                        <!-- Pinned to the bottom of the content column by the pager's
                             own `margin-top: auto`, flush above the footer and not
                             under the table of contents; `brut-tokens` supplies the
                             `--brut-*` variables without a background. -->
                        <div class="brut-tokens not-prose">
                            {@render pager()}
                        </div>
                    {:else if pager !== false && autoPagerItems.length > 1}
                        <div class="brut-tokens not-prose">
                            <PagerV2
                                items={autoPagerItems}
                                currentHref={normalizedPath}
                                counterLabel="doc"
                                ariaLabel="Docs pagination"
                            />
                        </div>
                    {/if}
                </div>

                <!-- Right sidebar - Table of Contents -->
                <aside
                    class="hidden w-56 shrink-0 border-l border-sidebar-border bg-sidebar-background/95 shadow-sm xl:sticky xl:top-0 xl:block xl:h-screen xl:overflow-y-auto"
                >
                    <TableOfContentsV2 {headings} />
                </aside>
            </div>
        </main>
    </div>
    <FooterV2 {version} />
</div>

<style>
    .dk-docs-faq {
        margin-top: 3rem;
        padding-top: 2rem;
        border-top: 1px solid var(--brut-rule-2, var(--border));
    }

    .dk-docs-faq-kicker {
        font-family: 'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace;
        font-size: 0.6875rem;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--brut-ink-3, var(--muted-foreground));
        margin-bottom: 0.5rem;
    }

    .dk-docs-faq-heading {
        font-family: 'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace;
        font-size: 1.5rem;
        font-weight: 500;
        letter-spacing: -0.025em;
        text-transform: lowercase;
        color: var(--brut-ink, var(--foreground));
        margin: 0 0 1.25rem;
        scroll-margin-top: 5rem;
    }

    .dk-docs-faq-list {
        margin: 0;
        border-top: 1px solid var(--brut-rule, var(--border));
    }

    .dk-docs-faq-item {
        padding: 1rem 0;
        border-bottom: 1px dashed var(--brut-rule, var(--border));
    }

    .dk-docs-faq-q {
        font-family: 'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace;
        font-size: 0.9375rem;
        font-weight: 600;
        line-height: 1.45;
        color: var(--brut-ink, var(--foreground));
        margin: 0 0 0.5rem;
    }

    .dk-docs-faq-a {
        font-family:
            'Inter Variable',
            'Inter',
            system-ui,
            -apple-system,
            sans-serif;
        font-size: 0.9375rem;
        line-height: 1.6;
        color: var(--brut-ink-2, var(--muted-foreground));
        margin: 0;
    }
</style>
