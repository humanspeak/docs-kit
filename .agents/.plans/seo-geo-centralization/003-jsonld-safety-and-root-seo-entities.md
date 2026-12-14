# Plan 003: Escape all JSON-LD emitters, unify Organization entity, fix RootLayout SoftwareApplication, and clear SEO/Breadcrumb contexts on unmount

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/components/RootLayout.svelte src/lib/components/SeoHead.svelte src/lib/components/BreadcrumbJsonLd.svelte src/lib/components/BlogArticleJsonLd.svelte src/lib/components/ComparisonPageV2.svelte src/lib/components/CompareIndexV2.svelte src/lib/components/BrutLayoutV2.svelte src/lib/contexts/seo.ts src/lib/components/breadcrumb-json-ld.test.mjs`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.
>
> **Important branch note**: Ensure your worktree branches from `origin/main` (`1432451`, tag `2026.10.1`). Verify with `git merge-base --is-ancestor 1432451 HEAD`.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW
- **Depends on**: none
- **Wave**: 1
- **Category**: security
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

Every JSON-LD emitter in `docs-kit` currently injects raw `JSON.stringify(...)` inside `{@html ...}`, allowing any `</script>` sequence in titles, descriptions, breadcrumbs, blog metadata, or competitor copy to break out of `<script type="application/ld+json">`. In addition, `RootLayout.svelte` fabricates a 5-star `AggregateRating` from GitHub star counts (a Google structured-data spam risk that `svelte-motion` already had to work around locally), omits `SoftwareApplication` entirely when `stars` is unset, and ignores `config.hideNpm`. Meanwhile, `Organization` names diverge across components (`Humanspeak` vs `Humanspeak, Inc.`), `SeoHead` hardcodes `og:type="website"` and lacks per-page `<link rel="alternate" type="text/markdown">`, `CompareIndexV2` interpolates unescaped competitor names into `{@html}`, and `SeoContext`/`BreadcrumbContext` leak stale metadata across client-side navigations because pages never clean up on unmount.

## Current state

- `src/lib/components/RootLayout.svelte:113-177`:
    - Only emits `SoftwareApplication` when `stars != null`.
    - Emits `aggregateRating: { '@type': 'AggregateRating', ratingValue: '5', ratingCount: String(stars), bestRating: '5' }`.
    - Emits `downloadUrl: npmUrl` and npm `sameAs` even when `config.hideNpm` is `true`.
    - Omits `codeRepository` and `softwareVersion`.
    - Uses `name: 'Humanspeak, Inc.'`.
- `src/lib/components/SeoHead.svelte:40-95`:
    - Uses `name: 'Humanspeak'` with string `logo: 'https://humanspeak.com/humanspeak.svg'`.
    - Emits `https://www.npmjs.com/package/${config.npmPackage}` in `sameAs` even when `config.hideNpm` is `true`.
    - Hardcodes `<meta property="og:type" content="website" />`.
    - Emits `<link rel="alternate" type="text/plain" href="/llms.txt" title="LLM-optimized content" />` but no per-page `<link rel="alternate" type="text/markdown" ...>`.
- `src/lib/components/BlogArticleJsonLd.svelte:18-52`:
    - Hardcodes `author` to `Humanspeak, Inc.` (ignoring `post.author`), omits `dateModified`, and injects raw `JSON.stringify`.
- `src/lib/components/ComparisonPageV2.svelte:82-128`:
    - Writes `seo.*` with no unmount cleanup; omits `image` and `dateModified` from `Article` JSON-LD; uses raw `JSON.stringify` and `name: 'Humanspeak'`.
- `src/lib/components/CompareIndexV2.svelte:71-118`:
    - Writes `seo.*` with no unmount cleanup; `defaultIntro` builds raw `<b>${c.name}</b>` / `<b>${ours.npmPackage}</b>` without HTML escaping; injects raw JSON-LD via `{@html}` in markup.
- `src/lib/components/BreadcrumbJsonLd.svelte:23-27`:
    - Injects raw `JSON.stringify` via `{@html}`.
- `src/lib/components/BrutLayoutV2.svelte:55-61`:
    - Writes `breadcrumbContext.breadcrumbs` in top-level + `afterNavigate` with no unmount cleanup.
- **Test exemplar**: `src/lib/components/breadcrumb-json-ld.test.mjs` compiles `.svelte` components with `svelte/compiler` (`generate: 'server'`) and asserts on `render()` output from `svelte/server`.

## Commands you will need

| Purpose        | Command                                                                                                       | Expected on success |
| -------------- | ------------------------------------------------------------------------------------------------------------- | ------------------- |
| Build          | `pnpm run build`                                                                                              | exit 0              |
| Typecheck      | `pnpm run check`                                                                                              | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/utils/json-ld.test.mjs src/lib/components/breadcrumb-json-ld.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                               | all pass            |
| Lint           | `trunk check`                                                                                                 | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/utils/json-ld.ts` (create)
- `src/lib/utils/json-ld.test.mjs` (create)
- `src/lib/contexts/seo.ts`
- `src/lib/components/RootLayout.svelte`
- `src/lib/components/SeoHead.svelte`
- `src/lib/components/BreadcrumbJsonLd.svelte`
- `src/lib/components/BlogArticleJsonLd.svelte`
- `src/lib/components/ComparisonPageV2.svelte`
- `src/lib/components/CompareIndexV2.svelte`
- `src/lib/components/BrutLayoutV2.svelte`
- `src/lib/components/breadcrumb-json-ld.test.mjs`

**Out of scope** (do NOT touch, even though they look related):

- `src/lib/components/DocsLayoutV2.svelte` — owned by Wave 2 Plan 010 (which will adopt `serializeJsonLd` & `createHumanspeakOrg` from this plan).
- `src/lib/components/BlogPostV2.svelte` & `BlogIndexV2.svelte` — owned by Wave 1 Plan 006.
- `src/lib/index.ts` — Wave 2 Plan 010 (exporting any new public helpers from `.` can happen there if needed; internal components import `../utils/json-ld.js` directly).

## Git workflow

- Branch: `advisor/003-jsonld-safety-root-seo` (from `origin/main` `1432451`)
- Commit per logical unit; conventional commits (e.g. `fix(seo): escape JSON-LD output and unify Humanspeak org entity`, `fix(seo): replace RootLayout aggregateRating with InteractionCounter`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write failing reproduction tests

1. Extend `src/lib/components/breadcrumb-json-ld.test.mjs` with a test passing a breadcrumb title containing `</script><img src=x>` and asserting that the rendered `<head>` contains **zero** literal `</script><img` sequences while `JSON.parse` of the `<script type="application/ld+json">` payload still decodes the exact title string.
2. Create `src/lib/utils/json-ld.test.mjs` testing:
    - `serializeJsonLd` escapes `<` as `\u003c`, `\u2028` as `\u2028`, `\u2029` as `\u2029` and wraps in `<script type="application/ld+json">...</script>`.
    - `escapeHtml` escapes `&`, `<`, `>`, `"`, `'`.
    - `createHumanspeakOrg` returns consistent `@id: 'https://humanspeak.com/#org'`, `@type: 'Organization'`, `name: 'Humanspeak'`, `url: 'https://humanspeak.com'`, and `ImageObject` `logo` when requested.
    - SSR compilation test (modeled on `breadcrumb-json-ld.test.mjs`) for `RootLayout` / `SoftwareApplication` asserting: (a) `SoftwareApplication` renders even when `stars` is undefined, (b) `AggregateRating` is NEVER emitted even when `stars` is provided, (c) `interactionStatistic` (`LikeAction`) is emitted when `stars > 0`, (d) npm `downloadUrl`/`sameAs` are omitted when `config.hideNpm` is `true`, and (e) `softwareVersion` is emitted when `version` prop is passed.

**Verify**: `pnpm run build && node --test src/lib/components/breadcrumb-json-ld.test.mjs` → the new `</script>` test FAILS (literal `</script>` breaks the `<script>` tag regex/assertion).

### Step 2: Create `src/lib/utils/json-ld.ts`

Create `src/lib/utils/json-ld.ts` exporting:

- `export function escapeHtml(value: string): string` — replaces `&`, `<`, `>`, `"`, `'` with HTML entities.
- `export function serializeJsonLdPayload(data: unknown): string` — `JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')`.
- `export function serializeJsonLd(data: unknown): string` — returns `` `<${'script'} type="application/ld+json">${serializeJsonLdPayload(data)}</${'script'}>` ``.
- `export function createHumanspeakOrg(opts?: { includeLogo?: boolean; sameAs?: string[] })` — returns canonical:
    ```ts
    {
        '@type': 'Organization',
        '@id': 'https://humanspeak.com/#org',
        name: 'Humanspeak',
        url: 'https://humanspeak.com',
        ...(opts?.includeLogo
            ? {
                  logo: {
                      '@type': 'ImageObject',
                      url: 'https://humanspeak.com/humanspeak.svg'
                  }
              }
            : {}),
        ...(opts?.sameAs && opts.sameAs.length > 0 ? { sameAs: opts.sameAs } : {})
    }
    ```

**Verify**: `pnpm run build && node --test src/lib/utils/json-ld.test.mjs` → helper tests PASS.

### Step 3: Upgrade `SeoContext`, `SeoHead.svelte`, and `RootLayout.svelte`

1. In `src/lib/contexts/seo.ts`: add optional fields to `SeoContext`:
    - `ogType?: 'website' | 'article'`
    - `markdownHref?: string` (site-relative `.md` mirror URL for `<link rel="alternate" type="text/markdown">`)
2. In `src/lib/components/SeoHead.svelte`:
    - Switch `websiteJsonLd` to `serializeJsonLd(...)` + `createHumanspeakOrg({ includeLogo: true })`.
    - Gate `https://www.npmjs.com/package/${config.npmPackage}` in `sameAs` on `!config.hideNpm`.
    - Use `<meta property="og:type" content={seo.ogType ?? 'website'} />`.
    - When `seo.markdownHref` is set (starts with `/`), emit `<link rel="alternate" type="text/markdown" href={seo.markdownHref} title="Markdown mirror" />` right after the `/llms.txt` alternate link.
3. In `src/lib/components/RootLayout.svelte`:
    - Add optional `version?: string` and `emitSoftwareApp?: boolean` (default `true`) props alongside existing `config`, `favicon = '/favicon.png'`, `stars`, `children`.
    - Emit `SoftwareApplication` JSON-LD whenever `emitSoftwareApp` is true (not gated on `stars != null`), using `serializeJsonLd(...)`:
        - Remove `aggregateRating` completely.
        - When `typeof stars === 'number' && stars > 0`, emit:
            ```ts
            interactionStatistic: {
                '@type': 'InteractionCounter',
                interactionType: 'https://schema.org/LikeAction',
                userInteractionCount: stars,
                name: 'GitHub stars'
            }
            ```
        - Add `codeRepository: repoUrl` when `!config.hideGithub`.
        - Add `softwareVersion: version` when `version` is provided.
        - Gate `downloadUrl: npmUrl` and npm `sameAs` on `!config.hideNpm`.
        - Use `author: createHumanspeakOrg({ sameAs: [...] })`.

**Verify**: `pnpm run build && node --test src/lib/utils/json-ld.test.mjs` → all `RootLayout` + helper tests PASS.

### Step 4: Update `BreadcrumbJsonLd`, `BlogArticleJsonLd`, `ComparisonPageV2`, `CompareIndexV2`, and `BrutLayoutV2`

1. `BreadcrumbJsonLd.svelte`: use `serializeJsonLd(...)`.
2. `BlogArticleJsonLd.svelte`:
    - Use `serializeJsonLd(...)` + `createHumanspeakOrg({ includeLogo: true })` for `publisher`.
    - Respect `post.author`: if `post.author` is provided and not `'Humanspeak'`/`'Humanspeak, Inc.'`, emit `{ '@type': 'Person', name: post.author }`, otherwise `createHumanspeakOrg()`.
    - Add `dateModified: post.updated ?? post.date` (if `BlogPostMeta` doesn't have `updated`, keep `post.date` or check `src/lib/types/blog.ts` first — do not break types!).
    - Strip trailing slash on `config.url` before constructing `ogImageUrl` and `@id`.
3. `ComparisonPageV2.svelte`:
    - Use `serializeJsonLd(...)` + `createHumanspeakOrg()` for `author` and `publisher`.
    - Set `seo.ogType = 'article'` and `seo.markdownHref = \`/compare/${competitor.slug}.md\``.
    - Add `image: \`${ours.url.replace(/\/+$/, '')}/social-cards/og-compare-${competitor.slug}.png\``to`Article` JSON-LD.
    - Return a cleanup function from `$effect` that resets `seo.title`, `seo.description`, `seo.h1`, `seo.ogTitle`, `seo.ogTagline`, `seo.ogFeatures`, `seo.ogSlug`, `seo.ogType`, and `seo.markdownHref` to `undefined` on unmount.
4. `CompareIndexV2.svelte`:
    - Use `serializeJsonLd(...)` + `createHumanspeakOrg()` for `publisher`.
    - Set `seo.markdownHref = '/compare/index.md'`.
    - Escape `c.name` and `ours.npmPackage` with `escapeHtml(...)` inside `defaultIntro` before wrapping in `<b>...</b>`.
    - Return an unmount cleanup from `$effect` clearing the `seo.*` fields it set.
5. `BrutLayoutV2.svelte`:
    - Add `$effect` cleanup (or `onDestroy`) clearing `breadcrumbContext.breadcrumbs = []` when the layout unmounts (only when `breadcrumbResolver` was supplied).

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run build && node --test src/lib/utils/json-ld.test.mjs src/lib/components/breadcrumb-json-ld.test.mjs` → all pass
- `pnpm run test` → exit 0
- `trunk check` → exit 0

## Test plan

- **Step 1 red tests** fail against current `BreadcrumbJsonLd.svelte` (unescaped `</script>`) and `RootLayout.svelte` (`AggregateRating` emitted / `SoftwareApplication` omitted when `stars` is unset).
- Unit & SSR tests in `src/lib/utils/json-ld.test.mjs` and `src/lib/components/breadcrumb-json-ld.test.mjs` cover:
    - `serializeJsonLd` escaping `<`, `\u2028`, `\u2029`.
    - `escapeHtml` covering `& < > " '`.
    - `createHumanspeakOrg` canonical shape.
    - `RootLayout` SSR JSON-LD with/without `stars`, `version`, `hideNpm`, `hideGithub`, and verifying zero `AggregateRating`.
    - `BreadcrumbJsonLd` SSR JSON-LD with `</script>` inside a breadcrumb title.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `node --test src/lib/utils/json-ld.test.mjs src/lib/components/breadcrumb-json-ld.test.mjs` exits 0
- [ ] `trunk check` exits 0
- [ ] `grep -rn "AggregateRating" src/lib/components/RootLayout.svelte` returns no matches
- [ ] `grep -rn "Humanspeak, Inc." src/lib/components/` returns no matches
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `003` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- `git merge-base --is-ancestor 1432451 HEAD` fails.
- Step 1's `</script>` test in `breadcrumb-json-ld.test.mjs` unexpectedly passes before the fix.
- Compiling `RootLayout.svelte` in SSR test fails due to `mode-watcher` or `@humanspeak/svelte-motion` resolution — if so, test `RootLayout` JSON-LD logic via an extracted pure builder function in `src/lib/utils/json-ld.ts` (e.g. `buildSoftwareApplicationSchema(config, { stars, version })`) AND keep the `BreadcrumbJsonLd` SSR test.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Plan 010 (`DocsLayoutV2.svelte`) and Plan 006 (`BlogPostV2.svelte`) will reuse `serializeJsonLd`, `createHumanspeakOrg`, and `seo.ogType`/`seo.markdownHref`.
- Note for consumer rollouts: `svelte-motion` and `svelte-scoped-props` can remove their custom `SoftwareApplication` JSON-LD from `+page.svelte` once upgraded to this `RootLayout`, and `memory-cache`/`svelte-scoped-props` should switch from manual `SeoContextProvider` to `RootLayout`.
