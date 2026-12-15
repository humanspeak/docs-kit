# Plan 006: Fix BlogIndexV2 hardcoded copy, UTC blog dates, RSS XML escaping, and social-cards safety/reliability

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/components/BlogIndexV2.svelte src/lib/components/BlogPostV2.svelte src/lib/components/BlogLayoutV2.svelte src/lib/components/OG.svelte src/lib/utils/blog.ts src/lib/utils/rss.ts src/lib/scripts/generate-social-cards.ts src/lib/vite/social-cards.ts`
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
- **Category**: bug
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

Several user-visible and build-breaking bugs sit across the blog, RSS, and social-card pipeline:

1. `BlogIndexV2.svelte` hardcodes `svelte-markdown`'s marketing copy (`topics · agents · streaming · xss` and `"Long-form notes on rendering streaming AI agent output safely..."`), so every other library site (`svelte-motion`, `svelte-virtual-list`, `svelte-virtual-chat`, `svelte-json-view-lite`, `svelte-purify`) displays the wrong library's blog description.
2. `BlogIndexV2` and `BlogPostV2` format date-only ISO strings (`2026-04-01`) with `toLocaleDateString('en-US', ...)` without `timeZone: 'UTC'`, shifting dates back by one day in Western timezones and causing SSR/client hydration mismatches. `BlogPostV2` also forgets to clear `seo.*` on unmount and omits `use:enhanceCodeBlocks`, while `BlogLayoutV2` unconditionally emits `<link rel="alternate" type="application/rss+xml" href="/blog/rss.xml">` even on sites that don't expose an RSS route.
3. `generateRssFeed()` in `src/lib/utils/rss.ts` leaves `config.url`, `basePath`, and `post.slug` unescaped in XML and emits `Invalid Date` on malformed dates.
4. `generate-social-cards.ts` interpolates `title`, `description`, `npmPackage`, and `features` unescaped into `satori-html` (crashing builds on `<script>` or `&`), omits path-containment validation on `ogSlug`, uses `new URL(...).pathname` (breaks on Windows/spaces), reads an unused `svelte-logo.svg`, and swallows `gray-matter` / per-post errors silently; `social-cards.ts` leaves rejected promises cached forever in `globalThis`.

## Current state

- `src/lib/components/BlogIndexV2.svelte:41-46,59-64,85,92-95`:
    ```svelte
    hint: 'every defense, every renderer'
    // ...
    const formatDate = (iso: string) =>
        new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
    // line 85:
    <div><span class="k">topics</span> · <span class="v accent">agents · streaming · xss</span></div>
    // line 92-95:
    <p class="sub">Long-form notes on rendering streaming AI agent output safely — security, sanitization, performance, and the patterns that hold up in production.</p>
    ```
- `src/lib/components/BlogPostV2.svelte:51-68,108-111`:
    - Writes `seo.title`, `seo.description`, `seo.h1`, `seo.ogSlug`, `seo.ogTitle` with no unmount cleanup and without setting `seo.ogType = 'article'` or `seo.markdownHref`.
    - Formats `post.date` without `timeZone: 'UTC'`.
    - `<article class="brut-post-body">` does not attach `use:enhanceCodeBlocks`.
- `src/lib/components/BlogLayoutV2.svelte:78-82`: unconditionally emits `<link rel="alternate" type="application/rss+xml" title="{config.name} Blog" href="/blog/rss.xml" />`.
- `src/lib/utils/rss.ts:24-55`: interpolates `${config.url}${basePath}/${post.slug}` without `escapeXml` or trailing-slash normalization, and calls `new Date(post.date).toUTCString()` without guarding `NaN`.
- `src/lib/utils/blog.ts:57`: sorts with `new Date(b.date).getTime() - new Date(a.date).getTime()` without guarding invalid dates (`NaN`).
- `src/lib/scripts/generate-social-cards.ts:68-156,230-350`:
    - `buildOgHtml` interpolates raw `${feature}`, `${npmPackage}`, `${displayTitle}`, `${description}` before passing to `satori-html`.
    - `ogSlug` is joined directly into `path.join(outDir, \`${type}-${page.ogSlug}.png\`)` without slug validation.
    - Lines 268, 275 use `new URL(import.meta.url).pathname` instead of `fileURLToPath(import.meta.url)`.
    - Lines 238-259 wrap `import('gray-matter')` and all blog post parsing in one silent `try {} catch {}`.
    - Lines 309, 312 read `svelte-logo.svg` even though `svelteSvgDataUri` is unused in `buildOgHtml`.
- `src/lib/vite/social-cards.ts:138`: retains rejected promises in `globalThis[generationPromisesKey]`.

## Commands you will need

| Purpose        | Command                                                                                               | Expected on success |
| -------------- | ----------------------------------------------------------------------------------------------------- | ------------------- |
| Build          | `pnpm run build`                                                                                      | exit 0              |
| Typecheck      | `pnpm run check`                                                                                      | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/utils/blog-rss.test.mjs src/lib/scripts/social-cards.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                       | all pass            |
| Lint           | `trunk check`                                                                                         | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/components/BlogIndexV2.svelte`
- `src/lib/components/BlogPostV2.svelte`
- `src/lib/components/BlogLayoutV2.svelte`
- `src/lib/components/OG.svelte`
- `src/lib/utils/blog.ts`
- `src/lib/utils/rss.ts`
- `src/lib/utils/blog-rss.test.mjs` (create)
- `src/lib/scripts/generate-social-cards.ts`
- `src/lib/vite/social-cards.ts`
- `src/lib/scripts/social-cards.test.mjs` (create)

**Out of scope** (do NOT touch, even though they look related):

- `src/lib/components/BlogArticleJsonLd.svelte` — owned by Plan 003.
- `src/lib/actions/enhanceCodeBlocks.ts` — owned by Plan 007.
- `src/lib/server/rss.ts` — Wave 2 Plan 012.

## Git workflow

- Branch: `advisor/006-blog-rss-social-cards-fixes` (from `origin/main` `1432451`)
- Commit per logical unit; conventional commits (e.g. `fix(blog): remove hardcoded svelte-markdown copy and format dates in UTC`, `fix(social-cards): escape HTML entities, validate ogSlug, and use fileURLToPath`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write failing reproduction tests for `rss.ts`, `blog.ts`, and `generate-social-cards.ts`

1. Create `src/lib/utils/blog-rss.test.mjs` testing:
    - `generateRssFeed` strips trailing slash on `config.url`, escapes `&` / `<` / `"` inside `<link>`, `<guid>`, and `<atom:link href="...">`, and omits or safely handles invalid `post.date` (never emits `<pubDate>Invalid Date</pubDate>`).
    - `formatBlogDate('2026-04-01')` returns `'April 1, 2026'` / `'Apr 1, 2026'` deterministically in UTC regardless of `TZ` (test with `TZ=America/Los_Angeles` awareness) and handles invalid date strings without returning `'Invalid Date'`.
    - `loadBlogPostsMdsvex` filters drafts, handles missing/invalid dates deterministically without `NaN` comparator instability, and `filterByTag` / `getAllTags` work case-insensitively and frequency-sorted.
2. Create `src/lib/scripts/social-cards.test.mjs` testing:
    - `buildOgHtml` (exported from `generate-social-cards.ts`) escapes `<script>`, `Pros & Cons`, and `<T>` in `title`, `description`, `npmPackage`, and `features` (no raw `<script>` or unescaped `&` in output).
    - `validateOgSlug` / `generateSocialCards` rejects path traversal slugs (`../escape`, `foo/bar`).
    - `generateSocialCards` renders a real PNG card when `ogFeatures` contains `'<script> & <img>'` (verifying Satori does not crash!).

**Verify**: `pnpm run build && node --test src/lib/utils/blog-rss.test.mjs src/lib/scripts/social-cards.test.mjs` → FAILS on unescaped RSS XML URLs, `Invalid Date`, unescaped `<script>` crashing Satori, and missing `ogSlug` validation.

### Step 2: Fix `src/lib/utils/blog.ts` and `src/lib/utils/rss.ts`

1. In `src/lib/utils/blog.ts`:
    - Export `formatBlogDate(iso: string, month: 'long' | 'short' = 'long'): string` using `timeZone: 'UTC'` and returning `iso` (never `'Invalid Date'`) if `Number.isNaN(date.getTime())`.
    - Guard `loadBlogPostsMdsvex` sorting so invalid dates map to `0` instead of `NaN`.
2. In `src/lib/utils/rss.ts`:
    - Normalize `const baseUrl = config.url.replace(/\/+$/, '')` and `const normalizedBasePath = '/' + basePath.replace(/^\/+|\/+$/g, '')`.
    - Wrap every `<link>`, `<guid>`, and `<atom:link href="...">` interpolation in `escapeXml(...)`.
    - Guard `post.date`: only emit `<pubDate>...</pubDate>` when `!Number.isNaN(parsed.getTime())`.

**Verify**: `pnpm run build && node --test src/lib/utils/blog-rss.test.mjs` → all PASS.

### Step 3: Fix `BlogIndexV2.svelte`, `BlogPostV2.svelte`, and `BlogLayoutV2.svelte`

1. In `BlogIndexV2.svelte`:
    - Add optional props:
        - `subtitle?: string` (default: `'Release notes, architecture deep dives, and practical guides.'`)
        - `topics?: string` (default: derived from `allTags.slice(0, 3).join(' · ')` or `'guides · architecture · releases'` when no tags)
        - `kicker?: string` (default: `'// notes from the field'`)
    - Change default `footerCta.hint` from `'every defense, every renderer'` to `'guides & api reference'`.
    - Replace local `formatDate` with `formatBlogDate(iso, 'short')` from `../utils/blog.js`.
2. In `BlogPostV2.svelte`:
    - Replace local `formattedDate` with `formatBlogDate(post.date, 'long')`.
    - Attach `use:enhanceCodeBlocks` (imported from `../actions/enhanceCodeBlocks.js`) to `<article class="brut-post-body">`.
    - In `applySeo`: also set `seo.ogType = 'article'` and `seo.markdownHref = \`${basePath}/${post.slug}.md\``(if`ogType`/`markdownHref`exist on`SeoContext`after Plan 003; to stay Wave-1 independent of Plan 003, only set the existing`SeoContext`properties here and leave`ogType`/`markdownHref`or use safe typed assignment if Plan 003 isn't merged yet — WAIT: check`src/lib/contexts/seo.ts`! Since Plan 003 adds `ogType`/`markdownHref`to`SeoContext`, do NOT reference them in Wave-1 `006`so`006`passes`pnpm run check`independently! Instead, add the`$effect`unmount cleanup clearing`seo.title`, `seo.description`, `seo.h1`, `seo.ogSlug`, `seo.ogTitle`!).
3. In `BlogLayoutV2.svelte`:
    - Add optional `rssHref?: string | false` prop (default `'/blog/rss.xml'` for backward compatibility, allowing sites without an RSS route to pass `rssHref={false}` until they mount `createRssResponse` from Plan 012). Only render `<link rel="alternate" type="application/rss+xml" ...>` when `rssHref` is a non-empty string.

**Verify**: `pnpm run check` → exit 0, 0 errors.

### Step 4: Harden `generate-social-cards.ts`, `OG.svelte`, and `vite/social-cards.ts`

1. In `src/lib/scripts/generate-social-cards.ts`:
    - Export `escapeCardHtml(value: string): string` (`&`, `<`, `>`, `"`, `'`) and apply it to `npmPackage`, `displayTitle`, `description`, and every `feature` inside `buildOgHtml` (export `buildOgHtml` for direct unit testing).
    - Export `assertValidOgSlug(slug: string): void` validating `/^[a-z0-9]+(?:-[a-z0-9]+)*$/i` and enforce it before `path.join(outDir, ...)` (and verify resolved path stays inside `outDir`).
    - Replace `new URL(import.meta.url).pathname` with `fileURLToPath(import.meta.url)` from `'node:url'`.
    - Remove the dead `svelte-logo.svg` file read and unused `svelteSvgDataUri` parameter.
    - Replace the blanket `try {} catch {}` around `blogContentDir` with targeted diagnostics: if `blogContentDir` is configured and `gray-matter` fails to import, emit a clear `console.warn` (or parse simple YAML frontmatter natively without requiring `gray-matter`!), and wrap each individual blog file parse in its own `try/catch` with `console.warn` so one bad post does not drop all remaining blog cards.
2. In `src/lib/components/OG.svelte`: replace the hardcoded `'SPRING · 2026'` text with a prop (defaulting to current/configured label or clean neutral `'DOCS · EDITION'`) if present, keeping visual layout identical.
3. In `src/lib/vite/social-cards.ts`: evict rejected promises from `generationPromises` via `.catch((err) => { generationPromises.delete(generationKey); throw err })` so a failed build attempt doesn't poison subsequent builds in the same process.

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run build && node --test src/lib/utils/blog-rss.test.mjs src/lib/scripts/social-cards.test.mjs` → all pass
- `pnpm run test` → exit 0
- `trunk check` → exit 0

## Test plan

- **Step 1 red tests** reproduce RSS unescaped URLs + `Invalid Date`, non-UTC date shift, Satori crash on `<script>` in `ogFeatures`, and unvalidated `ogSlug` path traversal.
- `src/lib/utils/blog-rss.test.mjs` and `src/lib/scripts/social-cards.test.mjs` verify all fixes including a real end-to-end Satori PNG render with `<script> & <img>` text.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `node --test src/lib/utils/blog-rss.test.mjs src/lib/scripts/social-cards.test.mjs` exits 0
- [ ] `trunk check` exits 0
- [ ] `grep -rn "agents · streaming · xss" src/lib/components/BlogIndexV2.svelte` returns no matches
- [ ] `grep -rn "import.meta.url).pathname" src/lib/scripts/generate-social-cards.ts` returns no matches
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `006` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- `git merge-base --is-ancestor 1432451 HEAD` fails.
- Step 1's Satori `<script>` or RSS escaping tests pass before the fix.
- Removing `svelte-logo.svg` read changes any pixel of an existing generated card without escaping changes.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- `svelte-markdown` can pass its custom `subtitle` and `topics="agents · streaming · xss"` props to `<BlogIndexV2>` if it wants to preserve its specialized wording; all other sites now get accurate generic copy + their own tags automatically.
- `BlogPostV2.svelte` can later set `seo.ogType = 'article'` and `seo.markdownHref` in Plan 012 / consumer rollout once Plan 003's `SeoContext` fields are merged.
