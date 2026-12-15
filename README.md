# @humanspeak/docs-kit

Shared documentation infrastructure for Humanspeak Svelte libraries (`*.svelte.page` sites): V2 brutalist layouts, SEO/GEO structured data, Vite build plugins, mdsvex rehype plugins, SvelteKit server/hook helpers, build verifiers, and centralized release-safety workflows.

## Install & Peer Requirements

`@humanspeak/docs-kit` targets **Svelte 5** (`^5.0.0`) and **SvelteKit 3** (`^3.0.0`).

Install from GitHub in your docs app's `package.json`:

```json
{
    "dependencies": {
        "@humanspeak/docs-kit": "github:humanspeak/docs-kit#<tag-or-sha>"
    }
}
```

### Peer dependencies

| Package                       | Version range | Required | Notes                                                 |
| ----------------------------- | ------------- | -------- | ----------------------------------------------------- |
| `svelte`                      | `^5.0.0`      | Yes      | Svelte 5 runes runtime                                |
| `@sveltejs/kit`               | `^3.0.0`      | Yes      | `$app/state`, `$app/paths`, `@sveltejs/kit/hooks`     |
| `mode-watcher`                | `^1.0.0`      | Yes      | Theme persistence in `RootLayout` and `ThemeToggleV2` |
| `@lucide/svelte`              | `>=0.400.0`   | Yes      | UI icons used across V2 chrome                        |
| `@humanspeak/svelte-markdown` | `>=1.0.0`     | Yes      | Required peer for markdown rendering                  |
| `@humanspeak/svelte-motion`   | `>=0.1.0`     | Yes      | `MotionConfig` and interactive transitions            |
| `@sentry/sveltekit`           | `>=10.0.0`    | Optional | Only needed when using Sentry hooks                   |
| `shiki`                       | `>=3.0.0`     | Optional | Only needed when using Shiki syntax highlighting      |

### `pnpm-workspace.yaml` git-tarball note

Because `@humanspeak/docs-kit` is installed from a GitHub tag or commit tarball and compiles `dist/` in its `prepare` script (`svelte-kit sync && svelte-package`), pnpm 10+/12 blocks that build unless explicitly permitted in your repository's `pnpm-workspace.yaml`:

```yaml
onlyBuiltDependencies:
    - '@humanspeak/docs-kit'

# If using allowBuilds in pnpm 12, allow the git/tarball specifier as well:
allowBuilds:
    '@humanspeak/docs-kit@git+https://github.com/humanspeak/docs-kit.git': true

# If minimumReleaseAge is enabled, exempt internal packages:
minimumReleaseAgeExclude:
    - '@humanspeak/*'
```

## Subpath Exports Reference

Every entry exported in `package.json` `exports`:

| Subpath                                                                                  | Purpose & key exports                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@humanspeak/docs-kit` (`.`)                                                             | Core V2 layouts & chrome (`RootLayout`, `DocsLayoutV2`, `BrutLayoutV2`, `BrutIndexV2`, `ExampleLayoutV2`, `ExampleV2`, `EmbeddedExampleV2`, `ExampleDocLinkV2`, `ExamplePagerV2`, `CompareLayoutV2`, `CompareIndexV2`, `ComparisonPageV2`, `HeaderV2`, `FooterV2`, `SidebarV2`, `TableOfContentsV2`, `PagerV2`, `AdmonitionV2`, `CodeReferenceV2`, `DemoSplitV2`, `DocHeroCard`, `DocSlugStrip`, `ThemeToggleV2`, retained `ThemeToggle`), SEO/JSON-LD (`SeoHead`, `SeoH1`, `SeoContextProvider`, `BreadcrumbContextProvider`, `BreadcrumbJsonLd`, `OG`, `createHumanspeakOrg`, `serializeJsonLd`, `escapeHtml`), `DocsKitConfig`, contexts, nav/compare helpers, `enhanceCodeBlocks`, and brand icons (`GitHubIcon`, `NpmIcon`). |
| `@humanspeak/docs-kit/vite` (`./vite`)                                                   | `docsKitVitePlugins` preset, all 9 individual Vite plugins (`sitemapManifestPlugin`, `demoManifestPlugin`, `docMirrorsPlugin`, `blogMirrorsPlugin`, `exampleMirrorsPlugin`, `llmsPlugin`, `llmsFullPlugin`, `socialCardsPlugin`, `indexNowPlugin`), and comparison mirror helpers (`buildComparisonMirrors`, `orderCompetitors`, `writeComparisonMirrors`).                                                                                                                                                                                                                                                                                                                                                                       |
| `@humanspeak/docs-kit/mdsvex` (`./mdsvex`)                                               | mdsvex rehype plugins: `docsKitRehypePlugins` tuple (`[rehypeHeadingIds, rehypeKeepCase]`), `rehypeHeadingIds`, and `rehypeKeepCase`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `@humanspeak/docs-kit/hooks` (`./hooks`)                                                 | SvelteKit hooks: `createDocsKitHandle`, `createJsonLdCspHandle`, `createSecurityHeadersHandle`, `createMarkdownNegotiationHandle` (+ `mirrorPathForRoute`, `prefersMarkdown`), `createSentryHandle`, and `createClientSentryInit`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `@humanspeak/docs-kit/server` (`./server`)                                               | Server-only SvelteKit route & loader helpers: `createSitemapResponse`, `createRobotsResponse` (+ `DEFAULT_AI_CRAWLERS`), `createRssResponse`, `createPackageStatsLoad`, and `fetchPackageStats`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `@humanspeak/docs-kit/blog` (`./blog`)                                                   | Blog V2 components (`BlogLayoutV2`, `BlogIndexV2`, `BlogPostV2`, `BlogArticleJsonLd`), types (`BlogPostData`, `BlogPostMeta`), and helpers (`loadBlogPostsMdsvex`, `filterByTag`, `getAllTags`, `estimateReadingTime`, `generateRssFeed`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `@humanspeak/docs-kit/actions` (`./actions`)                                             | Svelte actions: `enhanceCodeBlocks` (also re-exported from `.`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `@humanspeak/docs-kit/scripts/favicon` (`./scripts/favicon`)                             | Build & post-build favicon tools: `renderFavicon`, `generateFavicon`, `faviconHref`, `validatePng`, `checkFavicon`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `@humanspeak/docs-kit/scripts/geo-seo` (`./scripts/geo-seo`)                             | Post-build GEO & SEO verifier: `verifyGeoSeoOutput` (validates sitemap manifest/XML, `.md` mirrors, `llms.txt`, and `llms-full.txt`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `@humanspeak/docs-kit/scripts/fetch-github-stats` (`./scripts/fetch-github-stats`)       | Pre-build GitHub star count fetcher with fallback: `fetchGitHubStats`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `@humanspeak/docs-kit/scripts/generate-social-cards` (`./scripts/generate-social-cards`) | Satori + Resvg OG/Twitter PNG card generator: `generateSocialCards`, `buildOgHtml`, `escapeCardHtml`, `assertValidOgSlug`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `@humanspeak/docs-kit/styles/base.css` (`./styles/base.css`)                             | Convenience stylesheet importing `fonts.css`, `theme.css`, and `prose.css`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `@humanspeak/docs-kit/styles/brutalist.css` (`./styles/brutalist.css`)                   | Brutalist-mono design tokens and `.brut-wrap` / `.brut` layout styles for V2 pages.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `@humanspeak/docs-kit/styles/fonts.css` (`./styles/fonts.css`)                           | `@font-face` declarations for the bundled Lato font family.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `@humanspeak/docs-kit/styles/prose.css` (`./styles/prose.css`)                           | Retained base prose typography and code-block header styles.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `@humanspeak/docs-kit/styles/prose-v2.css` (`./styles/prose-v2.css`)                     | Brutalist-mono V2 prose styles (opt in via `.prose-v2` alongside `.prose`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `@humanspeak/docs-kit/styles/theme.css` (`./styles/theme.css`)                           | Retained color/surface CSS custom properties for light and dark themes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `@humanspeak/docs-kit/fonts/*` (`./fonts/*`)                                             | Bundled Lato font files (`lato/*.ttf`, `lato/*.woff2`) used by `fonts.css` and social card generation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `@humanspeak/docs-kit/assets/*` (`./assets/*`)                                           | Bundled brand SVG assets (`svg/humanspeak.svg`, `svg/humanspeak-dark.svg`, `svg/svelte-logo.svg`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## Vite & mdsvex Setup (`docsKitVitePlugins`)

Use `docsKitVitePlugins` in `docs/vite.config.ts` to wire sitemap generation, demo manifests, static `.md` mirrors (docs, blog, examples, comparisons), `llms.txt` / `llms-full.txt`, social cards, and optional IndexNow submission in the canonical order:

```ts
// docs/vite.config.ts
import { docsKitVitePlugins } from '@humanspeak/docs-kit/vite'
import { sveltekit } from '@sveltejs/kit/vite'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

import { competitors, ours } from './src/lib/compare-data'
import { docsConfig } from './src/lib/docs-config'

export default defineConfig({
    plugins: [
        tailwindcss(),
        ...docsKitVitePlugins({
            config: docsConfig,
            comparisons: { ours, competitors },
            llms: {
                prepend: '<!-- optional intro block -->'
            }
            // Disable any individual plugin with `false`, e.g. `blogMirrors: false`.
            // Enable IndexNow by passing `indexNow: { key: '...' }`.
        }),
        sveltekit()
    ]
})
```

Wire `docsKitRehypePlugins` in `docs/svelte.config.js` so mdsvex emits deterministic heading `id` attributes (`rehypeHeadingIds`) and preserves code identifier casing (`rehypeKeepCase`) in SSR HTML:

```js
// docs/svelte.config.js
import { docsKitRehypePlugins } from '@humanspeak/docs-kit/mdsvex'
import { mdsvex } from 'mdsvex'

export default {
    extensions: ['.svelte', '.svx'],
    preprocess: [
        mdsvex({
            extensions: ['.svx'],
            rehypePlugins: [...docsKitRehypePlugins]
        })
    ]
}
```

### Individual Vite plugin ordering contract

If you register individual plugins from `@humanspeak/docs-kit/vite` instead of `docsKitVitePlugins`, keep this exact execution order:

1. `sitemapManifestPlugin`
2. `demoManifestPlugin`
3. `docMirrorsPlugin`
4. `blogMirrorsPlugin`
5. `exampleMirrorsPlugin`
6. `llmsPlugin` — **must** run after `sitemapManifestPlugin`, `docMirrorsPlugin`, `blogMirrorsPlugin`, and `exampleMirrorsPlugin` so it reads their freshly generated manifest and `.md` mirrors during `buildStart`.
7. `llmsFullPlugin` — **must** run after `llmsPlugin` when comparisons are enabled so it includes the generated comparison mirrors alongside doc and blog mirrors.
8. `socialCardsPlugin`
9. `indexNowPlugin` (optional; only enabled when an IndexNow `key` is configured)

## Root & V2 Layouts Quickstart

### `RootLayout` (`src/routes/+layout.svelte`)

Wraps `ModeWatcher`, `MotionConfig`, `SeoContextProvider`, `BreadcrumbContextProvider`, `SeoHead`, `SeoH1`, `BreadcrumbJsonLd`, and emits `SoftwareApplication` JSON-LD (including `softwareVersion` when `version` is passed and an `InteractionCounter` for GitHub stars when `stars > 0`):

```svelte
<script lang="ts">
    import { RootLayout } from '@humanspeak/docs-kit'
    import { docsConfig } from '#lib/docs-config'
    import githubStats from '#lib/github-stats.json'
    import { version } from '../../../package.json'

    const { children } = $props()
</script>

<RootLayout config={docsConfig} favicon="/favicon.png" {version} stars={githubStats.stars}>
    {@render children()}
</RootLayout>
```

### `DocsLayoutV2` (`src/routes/docs/+layout.svelte`)

Full brutalist docs shell (`HeaderV2`, `DocSlugStrip`, `SidebarV2`, `TableOfContentsV2`, `FooterV2`). Automatically wires breadcrumbs, per-page `TechArticle` JSON-LD (using `sitemapManifest` for `dateModified`), auto-derived `PagerV2` from `sections` (pass a custom `Snippet` or `pager={false}` to override), and an optional FAQ section + `FAQPage` JSON-LD on `faqRoute` (defaults to `'/docs'` with `showVisibleFaqs = true`; only set `showVisibleFaqs={false}` if your `.svx` page visibly renders the exact same Q&As). Set `docsBaseHref` on `DocsKitConfig` (and `ComparisonOurs`) when your docs landing route is not `'/docs'`:

```svelte
<script lang="ts">
    import { DocsLayoutV2 } from '@humanspeak/docs-kit'
    import logo from '#lib/assets/logo.svg'
    import { docsConfig } from '#lib/docs-config'
    import { docsSections, headerNav } from '#lib/docsNav'
    import sitemapManifest from '#lib/sitemap-manifest.json'
    import { version } from '../../../../package.json'

    const { children } = $props()
    const faqs = [{ q: 'Does it work with Svelte 5?', a: 'Yes, built natively with runes.' }]
</script>

<DocsLayoutV2
    config={docsConfig}
    favicon={logo}
    {version}
    nav={headerNav}
    sections={docsSections}
    {sitemapManifest}
    {faqs}
    faqRoute={docsConfig.docsBaseHref ?? '/docs'}
>
    {@render children()}
</DocsLayoutV2>
```

### `ExampleLayoutV2` (`src/routes/examples/+layout.svelte`)

Brutalist shell for `/examples` and `/examples/<slug>`. Pass `docLink` to render `ExampleDocLinkV2` (links back to related docs) and `pagerItems` to auto-mount `ExamplePagerV2` on `/examples/<slug>` detail routes:

```svelte
<script lang="ts">
    import { ExampleLayoutV2 } from '@humanspeak/docs-kit'
    import logo from '#lib/assets/logo.svg'
    import { docsConfig } from '#lib/docs-config'
    import { examplePagerItems, headerNav } from '#lib/docsNav'

    const { children } = $props()
</script>

<ExampleLayoutV2
    config={docsConfig}
    favicon={logo}
    nav={headerNav}
    docLink={{ href: '/docs/getting-started', title: 'Getting Started' }}
    pagerItems={examplePagerItems}
>
    {@render children()}
</ExampleLayoutV2>
```

### `CompareLayoutV2`, `CompareIndexV2`, and `ComparisonPageV2`

Drive `/compare` and `/compare/[slug]` from one `Competitor[]` array and one `ComparisonOurs` object (including optional `docsBaseHref` for the default `getStartedHref`):

```svelte
<!-- src/routes/compare/+layout.svelte -->
<script lang="ts">
    import { CompareLayoutV2, buildCompareBreadcrumbs } from '@humanspeak/docs-kit'
    import logo from '#lib/assets/logo.svg'
    import { competitors } from '#lib/compare-data'
    import { docsConfig } from '#lib/docs-config'

    const { children } = $props()
    const breadcrumbResolver = buildCompareBreadcrumbs(competitors)
</script>

<CompareLayoutV2 config={docsConfig} favicon={logo} {breadcrumbResolver}>
    {@render children()}
</CompareLayoutV2>
```

Use `CompareIndexV2` on `/compare/+page.svelte`, `createCompareSlugLoad` in `/compare/[slug]/+page.ts`, and `ComparisonPageV2` on `/compare/[slug]/+page.svelte`.

### `BlogLayoutV2`, `BlogIndexV2`, and `BlogPostV2`

Import blog components and utilities from `@humanspeak/docs-kit/blog`:

```svelte
<!-- src/routes/blog/+layout.svelte -->
<script lang="ts">
    import { BlogLayoutV2 } from '@humanspeak/docs-kit/blog'
    import logo from '#lib/assets/logo.svg'
    import { docsConfig } from '#lib/docs-config'

    const { children } = $props()
</script>

<BlogLayoutV2 config={docsConfig} favicon={logo}>
    {@render children()}
</BlogLayoutV2>
```

Pair `BlogLayoutV2` with `BlogIndexV2` + `loadBlogPostsMdsvex` on `/blog/+page.svelte` and `BlogPostV2` (which also emits `BlogArticleJsonLd` and sets SEO/markdown metadata) inside each post's `+page.svx`.

## Server & Hooks

### Composed hook (`src/hooks.server.ts`)

`createDocsKitHandle` sequences `createJsonLdCspHandle` → `createSecurityHeadersHandle` → optional `createMarkdownNegotiationHandle` → optional Sentry (`createSentryHandle`) → `extraHandles`:

```ts
// src/hooks.server.ts
import { createDocsKitHandle } from '@humanspeak/docs-kit/hooks'

export const handle = createDocsKitHandle({
    // Optional: serve static `.md` mirrors on `Accept: text/markdown` and emit
    // `Vary: Accept` + `Link: <...md>; rel="alternate"; type="text/markdown"`.
    // Off by default so CDN cache behavior never changes silently on upgrade.
    markdownNegotiation: true
})
```

- **CSP `allowedHashes` note**: `createJsonLdCspHandle` is a streaming pass-through no-op by default. `<script type="application/ld+json">` blocks are non-executable data and do not require CSP `script-src` hashes (auto-hashing arbitrary inline `<script>` tags was removed to prevent XSS bypass and preserve streaming). Only pass `csp: { allowedHashes: ["'sha256-<hash>'"] }` for known, static executable inline scripts.
- **Opt-in `Accept: text/markdown` negotiation**: Pass `markdownNegotiation: true` (or `{ prefixes: ['/docs', '/compare', '/examples', '/blog'], includeLinkHeader: true }`) to negotiate `Accept: text/markdown` requests directly to pre-generated static `.md` mirrors and advertise them via HTTP `Link` headers on HTML responses.

### Standard server routes

```ts
// src/routes/sitemap.xml/+server.ts
import { createSitemapResponse } from '@humanspeak/docs-kit/server'
import { docsConfig } from '#lib/docs-config'
import manifest from '#lib/sitemap-manifest.json'

export const GET = () => createSitemapResponse({ manifest, siteUrl: docsConfig.url })
```

```ts
// src/routes/robots.txt/+server.ts
import { createRobotsResponse } from '@humanspeak/docs-kit/server'
import { docsConfig } from '#lib/docs-config'

// Emits Allow: /, DEFAULT_AI_CRAWLERS blocks, Sitemap:, and LLMs-Txt:
export const GET = () => createRobotsResponse({ siteUrl: docsConfig.url })
```

```ts
// src/routes/blog/rss.xml/+server.ts
import { loadBlogPostsMdsvex } from '@humanspeak/docs-kit/blog'
import { createRssResponse } from '@humanspeak/docs-kit/server'
import { docsConfig } from '#lib/docs-config'

const posts = loadBlogPostsMdsvex(import.meta.glob('/src/routes/blog/*/+page.svx', { eager: true }))
export const GET = () => createRssResponse({ posts, config: docsConfig })
```

For live npm version and bundle size stats without redeploying docs on every library release, wire `createPackageStatsLoad` (or `fetchPackageStats`) from `@humanspeak/docs-kit/server` in a non-prerendered `+page.server.ts` (`export const prerender = false`).

## Build Verification Scripts

Run post-build verifiers in CI and before deploy:

- **Favicon check (`@humanspeak/docs-kit/scripts/favicon`)**: `generateFavicon` generates `static/favicon.png` from your square SVG logo; `checkFavicon` validates the built HTML and served PNG pixels against your source logo (see [Favicons and visible logos](#favicons-and-visible-logos) below for the full recipe).
- **GEO & SEO verifier (`@humanspeak/docs-kit/scripts/geo-seo`)**: `verifyGeoSeoOutput` validates `src/lib/sitemap-manifest.json` and `createSitemapResponse` XML (zero unresolved `[param]` or `(group)` segments), doc/blog/example/comparison `.md` mirrors, `static/llms.txt` links on disk, and `static/llms-full.txt` coverage, throwing an `AggregateError` with every detected issue at once:

```ts
// docs/scripts/verify-geo-seo.ts
import { verifyGeoSeoOutput } from '@humanspeak/docs-kit/scripts/geo-seo'
import { competitors, ours } from '../src/lib/compare-data'
import { docsConfig } from '../src/lib/docs-config'

const report = await verifyGeoSeoOutput({
    siteUrl: docsConfig.url,
    ours,
    competitors,
    requireBlogMirrors: false,
    requireExampleMirrors: false
})
console.log('GEO/SEO verified:', report)
```

Additional build scripts are exported at `@humanspeak/docs-kit/scripts/fetch-github-stats` (`fetchGitHubStats`) and `@humanspeak/docs-kit/scripts/generate-social-cards` (`generateSocialCards`).

## Shared GitHub Actions & Release Safety

`docs-kit` owns the shared release-safety helpers and hygiene workflows synced into Humanspeak consumer repositories. See [.github/release-workflows/README.md](.github/release-workflows/README.md) for the full sync and validation guide, including:

- Syncing consumers against an immutable 40-character commit SHA via `python3 .github/release-workflows/sync.py <consumer-path> --revision <SHA> --sync-shared-workflows --sync-actions` (and `--check` for drift detection).
- **Canonical version-tag policy** (`.github/release-workflows/action-versions.json`): every GitHub Action `uses:` reference uses a canonical version tag (for example `@v6`, `@v2`) paired with `# zizmor: ignore[unpinned-uses]` — never a commit SHA. Use major tags except for Trunk, which publishes only full release tags.
- **Shared hygiene workflows**, including `prune-closed-plans.yml`, which automatically queries the repository for a `skip-publish` label and attaches it to cleanup PRs whenever present so merging plan cleanup PRs never triggers a spurious release.

## Favicons and visible logos

`RootLayout.favicon` is the browser/search icon and defaults to `/favicon.png`.
Every site must ship its own branded, square PNG at `static/favicon.png` before
using this default. An explicit favicon URL still overrides it. `SeoHead` callers
should pass `favicon="/favicon.png"` themselves. Do not import the favicon through
Vite: small assets can become data URLs, and SVG is not among Google's supported
search favicon formats. Use a stable public PNG URL on the homepage and nested
routes, and allow Googlebot and Googlebot-Image to crawl it.

Visible header logos have a separate purpose. The existing `favicon` prop on
`Header`, `HeaderV2`, and the docs/blog/example/compare layouts is a **legacy name
for the visible logo**; it does not declare a search favicon. Continue passing
the SVG there to preserve crisp branding. Name that import `logo` in new sites:

```svelte
<script lang="ts">
    import { RootLayout, HeaderV2 } from '@humanspeak/docs-kit'
    import logo from '#lib/assets/logo.svg'
    import { docsConfig } from '#lib/docs-config'

    const { children } = $props()
</script>

<RootLayout config={docsConfig} favicon="/favicon.png">
    <HeaderV2 config={docsConfig} favicon={logo} />
    {@render children()}
</RootLayout>
```

For a new site, select its actual brand mark first; never retain a copied Svelte
placeholder. Generate and commit a 192×192 PNG from that square SVG:

```js
import { generateFavicon } from '@humanspeak/docs-kit/scripts/favicon'
await generateFavicon('src/lib/assets/logo.svg')
```

After `vite build`, verify the rendered production HTML and served PNG using a
Vite preview. This checks the homepage even if only nested paths are supplied,
rejects duplicate, data, blob, relative, SVG, or hashed icon declarations, checks
HTTP status, MIME type and dimensions, and compares decoded PNG pixels against the source
logo to catch stale or copied placeholder assets:

```js
import { checkFavicon } from '@humanspeak/docs-kit/scripts/favicon'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
try {
    await checkFavicon({
        origin: server.resolvedUrls.local[0],
        logo: 'src/lib/assets/logo.svg',
        paths: ['/', '/docs/getting-started']
    })
} finally {
    await server.close()
}
// Cloudflare emulators may retain handles after Vite closes. This standalone
// check exits successfully only after validation and cleanup have completed.
process.exit(0)
```

Use a real nested route for the site. Put this check after **both** normal and
deployment builds. For post-deploy verification, pass the public origin instead
of starting a preview. Lossless PNG optimization is supported. The pixel comparison validates consistency, not the artistic
identity of the SVG: visually review the source mark during setup. Then request
homepage indexing in Search Console and record the request date. Google may take
days or weeks to process the favicon, and display is not guaranteed. See
[Google's favicon guidance](https://developers.google.com/search/docs/appearance/favicon-in-search).

## Breadcrumb structured data

`BreadcrumbJsonLd` serializes the breadcrumb context into a `BreadcrumbList`,
prepending Home. Intermediate breadcrumbs without an href (including an empty
href) are UI-only grouping labels and are omitted from structured data. The final
breadcrumb represents the current page and is retained even without an href.
Positions are contiguous after filtering, and empty or absent context emits no
breadcrumb list.

For example, Docs (`/docs`) → Renderers (unlinked) → HTML (unlinked) produces
Home → Docs → HTML in JSON-LD. The original context is unchanged, so visible
navigation can still show Renderers. Linked breadcrumbs keep their existing URL
construction: the canonical `config.url` followed by the breadcrumb href. Supply
a base URL without a trailing slash and site-relative hrefs beginning with `/`.

Run `pnpm test` to build the package and run the Node tests, including SSR tests
that compile the actual breadcrumb component and render it with a context fixture.
