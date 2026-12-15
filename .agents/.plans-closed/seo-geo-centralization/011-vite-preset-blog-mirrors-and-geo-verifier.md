# Plan 011: Add blog markdown mirrors, vite/_shared.ts, unified docsKitVitePlugins preset, and verifyGeoSeoOutput script

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/vite/llms.ts src/lib/vite/llms-full.ts src/lib/vite/index.ts package.json`
> If any in-scope file changed beyond Plans 001/005/008, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW
- **Depends on**: 001-tooling-ci-packaging-and-test-baseline.md, 005-vite-sitemap-git-lastmod-and-indexnow.md, 008-vite-demo-example-mirrors-hardening.md
- **Wave**: 2
- **Category**: direction
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

Every library repo currently hand-wires 160–296 lines of `docs/vite.config.ts` across 8 separate plugins, which caused widespread drift across the 11-site fleet:

- 4 of 10 repos inverted `llmsFullPlugin` before `llmsPlugin` (causing clean builds to silently omit comparisons from `llms-full.txt`).
- 3 of 10 omitted `prepend` from `llmsFullPlugin`.
- **0 of 11 sites include `/blog/*` posts in `llms.txt` or `llms-full.txt`** (missing all 12 technical blog posts across 6 sites, including 7 on `svelte-markdown`).
- Only 1 of 11 repos (`svelte-motion`) runs an automated post-build GEO/SEO verification test (`geo-seo-output.test.ts`).
- `llms.ts` and `llms-full.ts` duplicate `readInsert`, `findMarkdown`, `_warned`, and `writeIfChanged`.

Adding `blogMirrorsPlugin`, a single `docsKitVitePlugins(...)` preset in canonical order (with ordering warnings if individual plugins are misordered), shared `vite/_shared.ts`, and an exported `verifyGeoSeoOutput(...)` helper eliminates all 4 classes of drift in one release.

## Current state

- `src/lib/vite/llms.ts` & `src/lib/vite/llms-full.ts`:
    - Duplicate `_warned`, `readInsert()`, `findMarkdown()`, and `writeIfChanged` patterns.
    - `llms.ts` indexes `## Documentation`, `## Examples`, and `## Comparisons` — NO `## Blog` section.
    - `llms-full.ts` concatenates `mirrorsDir` (`static/docs`) and `comparisonMirrorsDir` (`static/compare`) — NO `blogMirrorsDir` (`static/blog`) and NO warning if `llmsFullPlugin` appears before `llmsPlugin` in Vite's `config.plugins`.
    - Neither skips `buildStart` when `process.env.VITEST === 'true'`.
- `src/lib/vite/index.ts`: exports the 8 individual plugins (`sitemapManifestPlugin`, `demoManifestPlugin`, `docMirrorsPlugin`, `exampleMirrorsPlugin`, `llmsPlugin`, `llmsFullPlugin`, `socialCardsPlugin`, `indexNowPlugin`) plus `compare-mirrors` helpers — no `blogMirrorsPlugin` and no `docsKitVitePlugins` preset.
- `package.json`: exports `./scripts/favicon`, `./scripts/fetch-github-stats`, `./scripts/generate-social-cards` — no `./scripts/geo-seo`.
- Exemplar verifier (`svelte-motion/docs/scripts/geo-seo-output.test.ts`): validates `static/compare/index.md` + per-competitor mirrors, `static/llms.txt` + `static/llms-full.txt` links & headings, and `src/lib/sitemap-manifest.json` + `createSitemapResponse` (no unresolved `[slug]` placeholders).

## Commands you will need

| Purpose        | Command                                                                                                                          | Expected on success |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Build          | `pnpm run build`                                                                                                                 | exit 0              |
| Typecheck      | `pnpm run check`                                                                                                                 | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/vite/blog-mirrors.test.mjs src/lib/vite/preset.test.mjs src/lib/scripts/geo-seo.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                                                  | all pass            |
| Lint           | `trunk check`                                                                                                                    | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/vite/_shared.ts` (create)
- `src/lib/vite/blog-mirrors.ts` (create)
- `src/lib/vite/blog-mirrors.test.mjs` (create)
- `src/lib/vite/llms.ts`
- `src/lib/vite/llms-full.ts`
- `src/lib/vite/preset.ts` (create)
- `src/lib/vite/preset.test.mjs` (create)
- `src/lib/vite/index.ts`
- `src/lib/scripts/geo-seo.ts` (create)
- `src/lib/scripts/geo-seo.test.mjs` (create)
- `package.json` (add `"./scripts/geo-seo"` export ONLY)

**Out of scope** (do NOT touch, even though they look related):

- `src/lib/vite/sitemap-manifest.ts`, `indexnow.ts`, `doc-mirrors.ts` — already hardened in Plan 005.
- `src/lib/vite/demo-manifest.ts`, `example-mirrors.ts` — already hardened in Plan 008.
- `src/lib/hooks/*`, `src/lib/server/*` — owned by Plans 002 & 012.
- `README.md` — Wave 3 Plan 014.

## Git workflow

- Branch: `advisor/011-vite-preset-blog-mirrors-geo-verifier` (from post-Wave-1 `main`)
- Commit per logical unit; conventional commits (e.g. `feat(vite): add blogMirrorsPlugin and wire blog posts into llms.txt/llms-full.txt`, `feat(vite): export unified docsKitVitePlugins preset`, `feat(scripts): export verifyGeoSeoOutput verifier`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Extract `src/lib/vite/_shared.ts` and implement `src/lib/vite/blog-mirrors.ts`

1. Create `src/lib/vite/_shared.ts` (internal — NOT re-exported from `vite/index.ts`) exporting:
    - `writeIfChanged(outPath: string, next: string): Promise<boolean>`
    - `findMarkdown(dir: string, prefix?: string): Promise<string[]>`
    - `readInsert(rel: string, root: string, label: 'prepend' | 'append', pluginTag: string): Promise<string>`
    - `pruneStaleMarkdown(outputAbs: string, expectedRelPaths: Set<string>): Promise<void>`
    - `isVitest(): boolean` (`process.env.VITEST === 'true'`)
2. Create `src/lib/vite/blog-mirrors.ts` exporting `blogMirrorsPlugin(options: BlogMirrorsOptions)`:
    - Scans `blogDir` (default `'src/routes/blog'`) for `*/+page.svx` (or `+page.md`) files — skipping any post with `draft: true` in frontmatter!
    - Strips `<script>` blocks and Svelte component wrappers (e.g. `<BlogPostV2 ...>...</BlogPostV2>` preserving inner markdown prose, keeping fenced code blocks verbatim — matching `docMirrorsPlugin`'s `stripSvelte` rules).
    - Writes `static/blog/<slug>.md` with `<!-- Source: ${siteUrl}/blog/${slug} -->`, `# ${title}`, optional `> ${description}`, date/tags metadata line, `**Source:** ...`, and cleaned body, plus `static/blog/index.md` listing posts newest-first.
    - Deduplicates client/SSR `buildStart`, prunes stale `.md` files without `rm -rf`, skips when `isVitest()` unless `runInVitest: true`, and watches `blogDir` cleanly in dev.

**Verify**: `pnpm run check && pnpm run build` → exit 0.

### Step 2: Update `llms.ts` and `llms-full.ts` for blog mirrors, shared helpers, and ordering guard

1. Refactor `src/lib/vite/llms.ts` and `src/lib/vite/llms-full.ts` to import `writeIfChanged`, `findMarkdown`, `readInsert`, and `isVitest` from `./_shared.js`.
2. In `llms.ts`:
    - Add optional `blogMirrorsDir?: string` (default `'static/blog'`) and `blogRoute?: string` (default `'/blog'`).
    - When `blogMirrorsDir` exists and contains per-post `.md` files (excluding `index.md`), emit a `## Blog` section in `static/llms.txt`:
      `- [Post Title](${siteUrl}${blogRoute}/${slug}.md): ${siteUrl}${blogRoute}/${slug}`
    - Watch `blogMirrorsDir` in dev, skip `buildStart` when `isVitest()` unless `runInVitest: true`, and serialize dev regenerations with error logging.
3. In `llms-full.ts`:
    - Add optional `blogMirrorsDir?: string` (default `'static/blog'`).
    - Append any per-post blog mirrors (excluding `index.md`) under `<!-- Blog mirrors -->` after comparisons.
    - In `configResolved(config)`, check plugin order: if `docs-kit:llms` or `docs-kit:doc-mirrors` appears AFTER `docs-kit:llms-full` in `config.plugins`, emit a loud `console.warn('[docs-kit:llms-full] Register llmsFullPlugin AFTER docMirrorsPlugin, blogMirrorsPlugin, and llmsPlugin so all mirrors exist during buildStart.')`.
    - Skip `buildStart` when `isVitest()` unless `runInVitest: true`.

**Verify**: Write `src/lib/vite/blog-mirrors.test.mjs` testing `blogMirrorsPlugin` + `llmsPlugin` + `llmsFullPlugin` end-to-end (including `draft: true` exclusion and plugin-order warning). Run `pnpm run build && node --test src/lib/vite/blog-mirrors.test.mjs` → all PASS.

### Step 3: Implement `docsKitVitePlugins` preset in `src/lib/vite/preset.ts` and export from `vite/index.ts`

1. Create `src/lib/vite/preset.ts` exporting `docsKitVitePlugins(options: DocsKitVitePluginsOptions): Plugin[]`:
    - Required: `config: DocsKitConfig` (derives `siteUrl`, `pkgName`, `description`, `npmPackage`, `defaultTitle`, `defaultDescription`, `defaultFeatures` automatically!).
    - Optional high-level knobs + per-plugin override or `false` opt-out:
        - `comparisons?: ComparisonsOptions` (auto-wires `extraPages` into BOTH `sitemapManifestPlugin` AND `socialCardsPlugin`, plus `comparisons` into `llmsPlugin`!)
        - `llms?: { prepend?: string; append?: string; fullPrepend?: string; fullAppend?: string; enabled?: boolean }` (defaults `fullPrepend` to `prepend` and `fullAppend` to `append` so they never silently drift unless overridden!)
        - `demoManifest?: DemoManifestOptions | false` (default `{ split: true }`)
        - `docMirrors?: Partial<DocMirrorsOptions> | false`
        - `blogMirrors?: Partial<BlogMirrorsOptions> | false`
        - `exampleMirrors?: Partial<ExampleMirrorsOptions> | false`
        - `socialCards?: Partial<SocialCardsOptions> | false`
        - `sitemap?: Partial<SitemapManifestOptions> | false` (default `blogDir: false` since route-based `/blog/[slug]/+page.svx` is standard across all sites, still overridable!)
        - `indexNow?: ({ key: string } & Partial<IndexNowOptions>) | false`
    - Guarantees canonical plugin order:
        1. `sitemapManifestPlugin`
        2. `demoManifestPlugin`
        3. `docMirrorsPlugin`
        4. `blogMirrorsPlugin`
        5. `exampleMirrorsPlugin`
        6. `llmsPlugin`
        7. `llmsFullPlugin`
        8. `socialCardsPlugin`
        9. `indexNowPlugin` (only when `indexNow` with `key` is passed)
2. Export `blogMirrorsPlugin`, `BlogMirrorsOptions`, `docsKitVitePlugins`, `DocsKitVitePluginsOptions` from `src/lib/vite/index.ts`.
3. Create `src/lib/vite/preset.test.mjs` verifying canonical plugin ordering, `comparisons` propagation to sitemap/socialCards/llms, `prepend` defaulting into `llmsFull`, and `false` opt-outs.

**Verify**: `pnpm run build && node --test src/lib/vite/preset.test.mjs` → all PASS.

### Step 4: Implement `verifyGeoSeoOutput` in `src/lib/scripts/geo-seo.ts` and export `./scripts/geo-seo`

1. Create `src/lib/scripts/geo-seo.ts` exporting `verifyGeoSeoOutput(options: VerifyGeoSeoOptions): Promise<GeoSeoReport>`:
    - Options: `rootDir?: string`, `siteUrl: string`, `ours?: ComparisonOurs`, `competitors?: Competitor[]`, `requireBlogMirrors?: boolean`, `requireExampleMirrors?: boolean`, `requireDocsMirrors?: boolean` (default `true`).
    - Verifies (throwing an `AggregateError` or detailed `Error` listing ALL failures at once):
        - `src/lib/sitemap-manifest.json` exists, parses cleanly, contains zero unresolved `[param]` or `(group)` segments, and every competitor route `/compare/<slug>` is present when `competitors` is given.
        - `createSitemapResponse({ manifest, siteUrl })` produces valid XML containing every expected route.
        - `static/llms.txt` and `static/llms-full.txt` exist, are non-empty, and link/contain every doc mirror, every competitor comparison (when `competitors` given), and every blog mirror (when `static/blog/*.md` exists).
        - Every `.md` URL advertised in `static/llms.txt` exists on disk under `static/`.
2. Add `"./scripts/geo-seo"` export to `package.json`:
    ```json
    "./scripts/geo-seo": {
        "types": "./dist/scripts/geo-seo.d.ts",
        "default": "./dist/scripts/geo-seo.js"
    }
    ```
3. Create `src/lib/scripts/geo-seo.test.mjs` testing both a passing fixture and clear error diagnostics on missing mirror / dynamic `[slug]` placeholder / missing comparison link.

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run test` → exit 0
- `trunk check` → exit 0

## Test plan

- **Net-new feature note**: `blogMirrorsPlugin`, `docsKitVitePlugins`, and `verifyGeoSeoOutput` are net-new capabilities (no prior behavior to pin down first), while the `llmsFullPlugin` plugin-order warning and `blog` indexing are tested thoroughly in `blog-mirrors.test.mjs`, `preset.test.mjs`, and `geo-seo.test.mjs`.
- All 3 new test suites use `node:test` + `t.after(() => rm(root, { recursive: true, force: true }))`.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0 (and discovers `blog-mirrors.test.mjs`, `preset.test.mjs`, `geo-seo.test.mjs`)
- [ ] `trunk check` exits 0
- [ ] `dist/vite/index.d.ts` exports `docsKitVitePlugins` and `blogMirrorsPlugin`
- [ ] `dist/scripts/geo-seo.js` and `dist/scripts/geo-seo.d.ts` exist and match `package.json` `"./scripts/geo-seo"` export
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `011` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- Plans `001`, `005`, or `008` are not yet merged onto your base branch.
- `blogMirrorsPlugin` strips fenced code blocks or corrupts markdown inside `<BlogPostV2>` slots.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Once released, all 10 plugin-using consumer repos can replace 120+ lines of manual plugin wiring in `docs/vite.config.ts` with one `...docsKitVitePlugins({ config: docsConfig, comparisons: { ours, competitors }, llms: { prepend: '...' }, indexNow: { key: indexNowKey } })` call, and add a 5-line `docs/scripts/check-geo-seo.mjs` calling `verifyGeoSeoOutput(...)` (matching `check-favicon.mjs`).
