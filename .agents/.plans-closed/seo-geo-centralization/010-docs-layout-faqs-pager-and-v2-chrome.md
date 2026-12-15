# Plan 010: Upgrade DocsLayoutV2 (visible FAQs, auto-PagerV2, safe JSON-LD, normalized routes) and centralize ExampleDocLinkV2, ExamplePagerV2, docsBaseHref, and NavLink

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/config.ts src/lib/types/nav.ts src/lib/types/compare.ts src/lib/components/DocsLayoutV2.svelte src/lib/components/ExampleLayoutV2.svelte src/lib/components/HeaderV2.svelte src/lib/components/CompareLayoutV2.svelte src/lib/components/CompareIndexV2.svelte src/lib/components/ComparisonPageV2.svelte src/lib/components/docs-layout-pager.test.mjs src/lib/index.ts`
> If any in-scope file changed beyond Plans 003/004/005, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: MED
- **Depends on**: 003-jsonld-safety-and-root-seo-entities.md, 004-mdsvex-rehype-heading-ids.md, 005-vite-sitemap-git-lastmod-and-indexnow.md
- **Wave**: 2
- **Category**: direction
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

Every library docs site currently hits four structural SEO & centralization gaps in the V2 layout layer:

1. `DocsLayoutV2.svelte` emits `FAQPage` JSON-LD **only** in `<svelte:head>` without rendering visible Q&As in the DOM (violating Google's structured-data visibility guidelines), uses strict `page.url.pathname !== faqRoute` & `sitemapManifest?.[pathname]` lookups that break on trailing slashes, emits relative `TechArticle.url` if `siteUrl` is omitted instead of falling back to `config.url`, leaves `TechArticle`/`FAQPage` unescaped via raw `JSON.stringify`, doesn't set `seo.ogType = 'article'` / `seo.markdownHref`, doesn't clear `breadcrumbContext` on unmount, and leaks pending rAF from `afterNavigate`.
2. All 10 `DocsLayoutV2` consumers manually flatten `sections` into `{#snippet pager()}<PagerV2 ... />{/snippet}`.
3. `ExampleDocLink` (duplicated in `svelte-motion` & `svelte-purify`) and `ExamplePager` (duplicated across 4+ repos) are not in `docs-kit`.
4. `DocsKitConfig` / `ComparisonOurs` lack `docsBaseHref`, forcing 12 repeated `getStartedHref` overrides across 9 repos, and `interface NavLink` is identically re-declared in 6 components.

## Current state

- `src/lib/components/DocsLayoutV2.svelte:140-215`:
    - `techArticleJsonLd`: `const lastmod = sitemapManifest?.[pathname] ?? ...`, `const url = siteUrl ? \`${siteUrl}${pathname}\` : pathname`, raw `JSON.stringify`with`name: 'Humanspeak'`.
    - `faqJsonLd`: `if (page.url.pathname !== faqRoute) return ''`, injects `<script type="application/ld+json">` without any visible FAQ DOM section.
    - `afterNavigate(() => { requestAnimationFrame(refreshHeadings) })` does not cancel rAF on unmount; `breadcrumbContext` is never cleared on unmount.
    - `pager?: Snippet` requires every consumer to build `PagerV2` manually even though `sections: NavSection[]` is already a required prop.
- `src/lib/types/nav.ts:1-16`: exports `NavItem` and `NavSection` but NOT `NavLink` (which is copy-pasted identically in `HeaderV2`, `DocsLayoutV2`, `BrutLayoutV2`, `BlogLayoutV2`, `CompareLayoutV2`, `ExampleLayoutV2`).
- `src/lib/config.ts` (`DocsKitConfig`) and `src/lib/types/compare.ts` (`ComparisonOurs`): lack `docsBaseHref?: string`; `CompareIndexV2.svelte` and `ComparisonPageV2.svelte` default `getStartedHref = '/docs'`.
- Exemplar brutalist `ExampleDocLink` / `ExamplePager` pattern (from `svelte-motion`):
    - `ExampleDocLinkV2`: brutalist top-bordered strip (`border-top: 1px solid var(--brut-rule-2)`) showing `// related docs` kicker + `Read the <title> docs ↗` label linked via `MotionA`.
    - `ExamplePagerV2`: wraps `PagerV2` with `ariaLabel="Example pagination"` and `items` derived from `{ href, label }[]` (or `{ slug, route }[]`).
- Plan 003 already added `serializeJsonLd`, `createHumanspeakOrg` in `src/lib/utils/json-ld.ts`, and `ogType`/`markdownHref` on `SeoContext`.

## Commands you will need

| Purpose        | Command                                                                                                                  | Expected on success |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Build          | `pnpm run build`                                                                                                         | exit 0              |
| Typecheck      | `pnpm run check`                                                                                                         | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/components/docs-layout-pager.test.mjs src/lib/components/docs-layout-v2.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                                          | all pass            |
| Lint           | `trunk check`                                                                                                            | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/config.ts`
- `src/lib/types/nav.ts`
- `src/lib/types/compare.ts`
- `src/lib/components/DocsLayoutV2.svelte`
- `src/lib/components/ExampleDocLinkV2.svelte` (create)
- `src/lib/components/ExamplePagerV2.svelte` (create)
- `src/lib/components/ExampleLayoutV2.svelte`
- `src/lib/components/HeaderV2.svelte`
- `src/lib/components/CompareLayoutV2.svelte`
- `src/lib/components/CompareIndexV2.svelte`
- `src/lib/components/ComparisonPageV2.svelte`
- `src/lib/components/docs-layout-pager.test.mjs`
- `src/lib/components/docs-layout-v2.test.mjs` (create)
- `src/lib/index.ts`

**Out of scope** (do NOT touch, even though they look related):

- `src/lib/components/BlogLayoutV2.svelte` & `BrutLayoutV2.svelte` (optional `NavLink` import cleanup can wait or stay separate to avoid touching Wave-1 files unnecessarily — keep `NavLink` exported from `types/nav.ts` and adopt it in `HeaderV2`, `DocsLayoutV2`, `CompareLayoutV2`, `ExampleLayoutV2`).
- `src/lib/vite/*`, `src/lib/hooks/*`, `src/lib/server/*`.
- `package.json`, `README.md`.

## Git workflow

- Branch: `advisor/010-docs-layout-faqs-pager-v2-chrome` (from post-Wave-1 `main`)
- Commit per logical unit; conventional commits (e.g. `feat(docs-layout): render visible FAQ section, auto-derive PagerV2, and normalize routes`, `feat(components): add ExampleDocLinkV2, ExamplePagerV2, and docsBaseHref`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write failing reproduction tests in `src/lib/components/docs-layout-v2.test.mjs`

Create `src/lib/components/docs-layout-v2.test.mjs` (testing extracted pure helpers and/or SSR compilation modeled on `breadcrumb-json-ld.test.mjs`):

1. Normalize pathname helper: `normalizeDocPath('/docs/') === '/docs'`, matching `faqRoute: '/docs'` and `sitemapManifest['/docs']` even when `page.url.pathname` has a trailing slash.
2. Auto-pager derivation helper `deriveDocsPagerItems(sections)`: flattens internal non-external `NavItem`s under `/docs` (preserving order, deduplicating hrefs) into `{ href, label }[]` items for `PagerV2`.
3. `DocsLayoutV2` renders visible FAQ `<section>` / `<details>` / `<dl>` DOM elements containing every `{ q, a }` when `faqs` is active on `faqRoute` (so `FAQPage` JSON-LD is always backed by visible DOM content), escapes `</script>` in `TechArticle` and `FAQPage` JSON-LD via `serializeJsonLd`, and defaults `siteUrl` to `config.url.replace(/\/+$/, '')`.

**Verify**: `pnpm run build && node --test src/lib/components/docs-layout-v2.test.mjs` → FAILS (helpers/visible FAQ section/escaping/auto-pager not yet implemented).

### Step 2: Centralize `NavLink` and `docsBaseHref` in types & config

1. In `src/lib/types/nav.ts`:
    - Export `export type NavLink = { label: string; href: string; external?: boolean }`.
    - Export `export function deriveDocsPagerItems(sections: NavSection[]): { href: string; label: string }[]` that flattens `sections.flatMap(s => s.items)` filtering `!item.external && (item.href === '/docs' || item.href.startsWith('/docs/'))` and deduplicating by normalized `href`.
2. In `src/lib/config.ts`: add optional `docsBaseHref?: string` (`/** Default docs landing route, e.g. '/docs' or '/docs/getting-started'. */`) to `DocsKitConfig`.
3. In `src/lib/types/compare.ts`: add optional `docsBaseHref?: string` to `ComparisonOurs`.
4. Update `CompareIndexV2.svelte` and `ComparisonPageV2.svelte`: default `getStartedHref` to `ours.docsBaseHref ?? '/docs'` (preserving explicit prop overrides).
5. Replace local `interface NavLink` declarations in `HeaderV2.svelte`, `DocsLayoutV2.svelte`, `CompareLayoutV2.svelte`, and `ExampleLayoutV2.svelte` with `import type { NavLink } from '../types/nav.js'`.

**Verify**: `pnpm run check` → exit 0.

### Step 3: Upgrade `DocsLayoutV2.svelte`

In `src/lib/components/DocsLayoutV2.svelte`:

1. Import `serializeJsonLd` and `createHumanspeakOrg` from `../utils/json-ld.js`, `getSeoContext` from `../contexts/seo.js`, `deriveDocsPagerItems` from `../types/nav.js`, and `PagerV2` from `./PagerV2.svelte`.
2. Normalize pathnames via `const normalizePath = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p)`:
    - Use normalized pathname for `faqRoute` matching (`normalizePath(page.url.pathname) === normalizePath(faqRoute)`), `sitemapManifest` lookup (`sitemapManifest?.[normalizedPath] ?? sitemapManifest?.[pathname]`), and `docSlug`.
    - Compute `const resolvedSiteUrl = (siteUrl ?? config.url).replace(/\/+$/, '')` so `TechArticle.url` is ALWAYS an absolute URL.
3. Switch `techArticleJsonLd` and `faqJsonLd` to `serializeJsonLd(...)` + `createHumanspeakOrg()` for `author`/`publisher`, and add `about: { '@type': 'SoftwareApplication', name: config.name, url: config.url }` to `TechArticle`.
4. Set `seo.ogType = 'article'` and derive `seo.markdownHref` from the normalized path. Use `/docs/index.md` for `/docs` and append `.md` otherwise (synchronous + `$effect`, cleared on unmount) when `seo` context is present.
5. **Visible FAQ section**: Add prop `showVisibleFaqs?: boolean` (default `true`). When `faqs && faqs.length > 0 && isFaqRoute && showVisibleFaqs`, render a clean brutalist-styled `<section class="dk-docs-faq" aria-labelledby="dk-faq-heading">` beneath `{@render children()}` inside the content column (with `<h2 id="dk-faq-heading">Frequently Asked Questions</h2>` and `<dl>` / `<details>` rendering each `q` and `a` cleanly). Only emit `faqJsonLd` when `faqs.length > 0 && isFaqRoute` (document that setting `showVisibleFaqs={false}` should only be used when the consumer's `.svx` page renders the exact same Q&As visibly!).
6. **Auto-wired `PagerV2`**: Change `pager?: Snippet | false`. When `pager` is a `Snippet`, render `{@render pager()}` (100% backward compatible); when `pager === false`, render no pager; when `pager === undefined`, automatically compute `autoPagerItems = $derived(deriveDocsPagerItems(sections))` and render `<PagerV2 items={autoPagerItems} counterLabel="doc" ariaLabel="Docs pagination" />` whenever `autoPagerItems.length > 1`.
7. Cleanup hygiene: cancel any pending `requestAnimationFrame` from `afterNavigate` in `onDestroy`, and clear `breadcrumbContext.breadcrumbs = []` on unmount.

**Verify**: `pnpm run build && node --test src/lib/components/docs-layout-pager.test.mjs src/lib/components/docs-layout-v2.test.mjs` → all PASS.

### Step 4: Add `ExampleDocLinkV2.svelte` and `ExamplePagerV2.svelte` and export from `src/lib/index.ts`

1. Create `src/lib/components/ExampleDocLinkV2.svelte`:
    - Props: `href?: string | null`, `title?: string | null`, `kicker?: string` (default `'// related docs'`), `label?: string` (default `` `Read the ${title} docs ↗` ``), `ariaLabel?: string` (default `'Related documentation'`).
    - Renders nothing when `!href || (!title && !label)`. Uses `MotionA` and brutalist `--brut-*` tokens matching `svelte-motion`/`svelte-purify`'s verified styling (`border-top: 1px solid var(--brut-rule-2)`, hover `var(--brut-accent-soft)`, JetBrains Mono).
2. Create `src/lib/components/ExamplePagerV2.svelte`:
    - Props: `items: { href: string; label: string }[]`, `ariaLabel?: string` (default `'Example pagination'`), `counterLabel?: string` (default `'example'`).
    - Thin brutalist wrapper around `PagerV2` that renders cleanly on `/examples/<slug>` detail routes and renders nothing on `/examples` index.
3. Update `src/lib/components/ExampleLayoutV2.svelte` with optional `docLink?: { href: string; title: string } | null` and `pagerItems?: { href: string; label: string }[]` props so consumer `/examples/+layout.svelte` can mount both in 2 lines (backward-compatible when omitted).
4. Export `ExampleDocLinkV2`, `ExamplePagerV2`, `NavLink`, `deriveDocsPagerItems`, `serializeJsonLd`, `createHumanspeakOrg`, and `escapeHtml` from `src/lib/index.ts`.

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run test` → exit 0
- `trunk check` → exit 0

## Test plan

- **Step 1 red tests** in `src/lib/components/docs-layout-v2.test.mjs` verify trailing-slash normalization, `deriveDocsPagerItems`, visible FAQ rendering alongside `FAQPage` JSON-LD, `serializeJsonLd` escaping, and absolute `TechArticle.url` fallback.
- Existing `src/lib/components/docs-layout-pager.test.mjs` continues to pass (updating only if auto-pager structure changes expected marker order).

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `trunk check` exits 0
- [ ] `DocsLayoutV2.svelte` renders visible FAQs when `faqs` is active on `faqRoute`, auto-wires `PagerV2` from `sections`, uses `serializeJsonLd` + `createHumanspeakOrg`, and normalizes trailing slashes
- [ ] `ExampleDocLinkV2`, `ExamplePagerV2`, `NavLink`, and `deriveDocsPagerItems` are exported from `src/lib/index.ts`
- [ ] `DocsKitConfig` and `ComparisonOurs` support `docsBaseHref?: string`
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `010` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- Plans `003`, `004`, or `005` are not yet merged onto your base branch (`src/lib/utils/json-ld.ts` missing).
- Existing `docs-layout-pager.test.mjs` breaks in a way that violates the pager placement contract (pager MUST remain inside the content column beneath `<article>`, NOT under the right-hand TOC!).
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Once released, all 10 library sites can remove manual `{#snippet pager()}<PagerV2 ... />{/snippet}` boilerplate, delete local `ExampleDocLink.svelte` / `ExamplePager.svelte`, set `docsBaseHref` once in `docsConfig` / `ours`, and verify `svelte-json-view-lite` passes `faqRoute="/docs/getting-started"`.
