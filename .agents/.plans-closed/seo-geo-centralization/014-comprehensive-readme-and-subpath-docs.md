# Plan 014: Document all package exports, peer requirements, V2 layouts, Vite preset, and GitHub Actions sync in README.md

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- README.md`
> Confirm all exports documented match the live `package.json`, `src/lib/index.ts`, `src/lib/vite/index.ts`, `src/lib/mdsvex/index.ts`, `src/lib/hooks/index.ts`, `src/lib/server/index.ts`, and `.github/release-workflows/README.md` on `HEAD`.

## Status

- **Priority**: P2
- **Effort**: S
- **Risk**: LOW
- **Depends on**: 009-github-actions-centralization-and-plan-pruning.md, 010-docs-layout-faqs-pager-and-v2-chrome.md, 011-vite-preset-blog-mirrors-and-geo-verifier.md, 012-agent-markdown-negotiation-and-server-helpers.md
- **Wave**: 3
- **Category**: docs
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

`README.md` currently documents only 2 narrow topics (favicons and `BreadcrumbJsonLd`), leaving 18+ subpath exports, `DocsKitConfig`, V2 layouts, the `docsKitVitePlugins` preset, `docsKitRehypePlugins`, `createDocsKitHandle`, `createSitemapResponse`/`createRobotsResponse`/`createRssResponse`, `verifyGeoSeoOutput`, and the centralized GitHub Actions sync completely undocumented. Onboarding or maintaining any of the 11 `*.svelte.page` sites currently requires reading `src/lib/` source files or copy-pasting from another repo.

## Current state

- `README.md` (92 lines): documents only `## Favicons and visible logos` and `## Breadcrumb structured data`.
- After Waves 1–2 land, `package.json` `exports` exposes:
    - `.` (V2 layouts, `RootLayout`, `SeoHead`, `BreadcrumbJsonLd`, `ExampleDocLinkV2`, `ExamplePagerV2`, `PagerV2`, `ComparisonPageV2`, `CompareIndexV2`, `DocsKitConfig`, JSON-LD helpers)
    - `./vite` (`docsKitVitePlugins` preset + all 9 individual plugins + ordering contract)
    - `./mdsvex` (`docsKitRehypePlugins`, `rehypeHeadingIds`, `rehypeKeepCase`)
    - `./hooks` (`createDocsKitHandle`, `createJsonLdCspHandle`, `createSecurityHeadersHandle`, `createMarkdownNegotiationHandle`, `createSentryHandle`, `createClientSentryInit`)
    - `./server` (`createSitemapResponse`, `createRobotsResponse`, `createRssResponse`, `createPackageStatsLoad`, `fetchPackageStats`)
    - `./blog` (`BlogLayoutV2`, `BlogIndexV2`, `BlogPostV2`, `BlogArticleJsonLd`, `loadBlogPostsMdsvex`, `generateRssFeed`, `formatBlogDate`)
    - `./actions` (`enhanceCodeBlocks`)
    - `./scripts/favicon`, `./scripts/geo-seo`, `./scripts/fetch-github-stats`, `./scripts/generate-social-cards`
    - `./styles/*`, `./fonts/*`, `./assets/*`

## Commands you will need

| Purpose | Command       | Expected on success |
| ------- | ------------- | ------------------- |
| Format  | `trunk fmt`   | exit 0              |
| Lint    | `trunk check` | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `README.md`

**Out of scope** (do NOT touch, even though they look related):

- Any source code, `package.json`, or `.github/` files.

## Git workflow

- Branch: `advisor/014-comprehensive-readme-docs` (from post-Wave-2 `main`)
- Commit message: `docs: document all docs-kit exports, Vite preset, SEO/GEO helpers, and CI sync`
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Audit current exports on `HEAD`

Read `package.json` `exports` and `peerDependencies`, plus the `index.ts` barrels in `src/lib/{,vite,mdsvex,hooks,server,blog,actions}/index.ts`, so every single documented symbol and subpath matches the real compiled package verbatim.

**Verify**: `node -e "const p = require('./package.json'); console.log(Object.keys(p.exports).join('\n'))"` → exact list of exported subpaths.

### Step 2: Expand `README.md` while preserving existing favicon and breadcrumb guidance

Keep the existing `## Favicons and visible logos` and `## Breadcrumb structured data` sections intact (those encode important settled design decisions), and add concise, copy-paste-ready sections for:

1. **Install & Peer Requirements** (Svelte 5, SvelteKit 3, required vs optional peers, `pnpm-workspace.yaml` git-tarball note).
2. **Subpath Exports Reference Table** (every entry in `package.json` `exports`, one-line purpose).
3. **Vite Setup (`docsKitVitePlugins`)** — minimal `docs/vite.config.ts` using `docsKitVitePlugins(...)` + `docsKitRehypePlugins`, plus explicit plugin ordering note for consumers using individual plugins.
4. **Root & V2 Layouts Quickstart** — `RootLayout` (`version`, `stars`, `InteractionCounter` JSON-LD), `DocsLayoutV2` (visible FAQs, auto-`PagerV2`, `docsBaseHref`), `ExampleLayoutV2` (`ExampleDocLinkV2`, `ExamplePagerV2`), `CompareLayoutV2`/`ComparisonPageV2`, `BlogLayoutV2`/`BlogIndexV2`/`BlogPostV2`.
5. **Server & Hooks (`createDocsKitHandle`, `sitemap.xml`, `robots.txt`, `blog/rss.xml`, opt-in `Accept: text/markdown`)** — minimal 5-line snippets for each route + CSP `allowedHashes` note.
6. **Build Verification Scripts** — `checkFavicon` (`./scripts/favicon`) and `verifyGeoSeoOutput` (`./scripts/geo-seo`).
7. **Shared GitHub Actions & Release Safety** — brief pointer to `.github/release-workflows/README.md` (including `action-versions.json` version-tag policy and `prune-closed-plans.yml` with automatic `skip-publish` labeling).

**Verify**: `trunk fmt && trunk check` → exit 0, 0 issues.

## Test plan

- **Red-first exemption note**: Documentation-only plan with no runtime surface. Verified by cross-checking every listed subpath against `package.json` `exports` and running `trunk check`.

## Done criteria

- [ ] Every subpath in `package.json` `exports` is documented in `README.md`
- [ ] Existing `## Favicons and visible logos` and `## Breadcrumb structured data` sections remain intact
- [ ] `trunk check` exits 0
- [ ] No files outside `README.md` are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `014` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- Wave 2 plans (`009`–`012`) have not yet landed on `HEAD`, leaving documented symbols nonexistent.
- `trunk check` fails on `README.md` formatting/linting after `trunk fmt`.

## Maintenance notes

- Keep `README.md` synchronized whenever new subpath exports are added to `package.json` or when Plan 013 removes V1 exports.
