# Plan 004: Export build-time rehypeHeadingIds from mdsvex and seed existing IDs in extractHeadings

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/mdsvex/index.ts src/lib/mdsvex/keep-case.test.mjs src/lib/utils/headings.ts`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.
>
> **Important branch note**: Ensure your worktree branches from `origin/main` (`1432451`, tag `2026.10.1`). Verify with `git merge-base --is-ancestor 1432451 HEAD`.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Wave**: 1
- **Category**: direction
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

9 of the 11 Humanspeak `*.svelte.page` sites currently emit SSR/prerendered HTML headings (`<h2>`, `<h3>`, etc.) with **zero `id` attributes** until client JS hydrates `extractHeadings()`. Crawlers and AI answer engines reading raw HTML cannot deep-link into doc sections (`#installation`), Google cannot generate jump-to-section sitelinks from SSR HTML, and no-JS hash links fail. Meanwhile, `svelte-headless-table` and `svelte-purify` each hand-rolled divergent local `rehypeHeadingIds` plugins, and `extractHeadings()` in `src/lib/utils/headings.ts` fails to register pre-existing `el.id` values with `GithubSlugger`, which can produce duplicate DOM IDs. Centralizing `rehypeHeadingIds` (and `docsKitRehypePlugins`) in `@humanspeak/docs-kit/mdsvex` using the already-installed `github-slugger` runtime dependency fixes all 11 sites cleanly.

## Current state

- `src/lib/mdsvex/index.ts:1-56`:
    ```ts
    import { keepsCase } from '../utils/keep-case.js'

    interface HastNode {
        type: string
        tagName?: string
        value?: string
        properties?: Record<string, unknown>
        children?: HastNode[]
    }
    const HEADING = /^h[1-6]$/
    const textOf = (node: HastNode): string => {
        if (node.type === 'text') return node.value ?? ''
        return (node.children ?? []).map(textOf).join('')
    }
    export const rehypeKeepCase = () => (tree: HastNode) => {
        /* ... */
    }
    ```
- `src/lib/utils/headings.ts:1-39`:
    ```ts
    import GithubSlugger from 'github-slugger'
    export function extractHeadings(container: HTMLElement): TocHeading[] {
        const headingElements = container.querySelectorAll('h1, h2, h3, h4, h5, h6')
        const slugger = new GithubSlugger()
        return Array.from(headingElements).map((el, index) => {
            const text = el.textContent?.trim() || ''
            const level = parseInt(el.tagName.charAt(1))
            let id = el.id
            if (!id) {
                id = text ? slugger.slug(text) : `heading-${index}`
            }
            if (!el.id) {
                el.id = id
            }
            return { id, text, level, element: el as HTMLElement }
        })
    }
    ```
    Notice: when heading 1 already has `id="usage"` and heading 2 has text `"Usage"` with no `id`, `slugger.slug("Usage")` returns `"usage"` (a duplicate ID) because `"usage"` was never registered in `slugger.occurrences`!
- `github-slugger@^2.0.0` is already in `package.json` runtime `dependencies`.
- **Test exemplar**: `src/lib/mdsvex/keep-case.test.mjs` builds minimal HAST trees and imports `dist/mdsvex/index.js`.

## Commands you will need

| Purpose        | Command                                                                                             | Expected on success |
| -------------- | --------------------------------------------------------------------------------------------------- | ------------------- |
| Build          | `pnpm run build`                                                                                    | exit 0              |
| Typecheck      | `pnpm run check`                                                                                    | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/mdsvex/heading-ids.test.mjs src/lib/utils/headings.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                     | all pass            |
| Lint           | `trunk check`                                                                                       | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/mdsvex/index.ts`
- `src/lib/mdsvex/heading-ids.test.mjs` (create)
- `src/lib/utils/headings.ts`
- `src/lib/utils/headings.test.mjs` (create)

**Out of scope** (do NOT touch, even though they look related):

- `package.json` (`./mdsvex` is already exported from `dist/mdsvex/index.js`).
- `src/lib/components/DocsLayoutV2.svelte` — owned by Plan 010.

## Git workflow

- Branch: `advisor/004-mdsvex-rehype-heading-ids` (from `origin/main` `1432451`)
- Commit message: `feat(mdsvex): export rehypeHeadingIds and deduplicate pre-existing heading IDs`
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write failing reproduction test for duplicate heading IDs in `extractHeadings`

Create `src/lib/utils/headings.test.mjs` using a minimal mock DOM container (`querySelectorAll` returning mock heading elements with `{ tagName, textContent, id }`):

- Test 1: Heading 1 has pre-existing `id: 'usage'`, Heading 2 has `textContent: 'Usage'` and `id: ''`. Assert Heading 2 receives `id: 'usage-1'` (NOT duplicate `'usage'`).
- Test 2: Two headings with identical text `'Options'` and empty IDs receive `'options'` and `'options-1'`.
- Test 3: Empty heading text falls back to `'heading-<index>'`.

**Verify**: `pnpm run build && node --test src/lib/utils/headings.test.mjs` → Test 1 FAILS (`expected 'usage-1', received 'usage'`).

### Step 2: Fix `src/lib/utils/headings.ts` to seed pre-existing IDs in `GithubSlugger`

In `src/lib/utils/headings.ts`:

- Before assigning new IDs, iterate over `headingElements` and track all pre-existing non-empty `el.id` values in a `Set<string>` (or pre-seed `slugger` / ensure generated slugs loop until `!usedIds.has(candidate)`).
- Keep exact `GithubSlugger` output parity for fresh headings (`slugger.slug(text)`), and when a pre-existing `el.id` collides with `slugger.slug(text)`, advance `slugger.slug(text)` until unique (e.g. `'usage-1'`), then record it in `usedIds`.
- Export a pure helper `slugifyHeading(text: string, slugger: GithubSlugger, fallbackIndex: number): string` or keep slugging logic clean and consistent with `rehypeHeadingIds`.

**Verify**: `pnpm run build && node --test src/lib/utils/headings.test.mjs` → all PASS.

### Step 3: Implement `rehypeHeadingIds` and `docsKitRehypePlugins` in `src/lib/mdsvex/index.ts`

In `src/lib/mdsvex/index.ts`:

1. Import `GithubSlugger` from `'github-slugger'`.
2. Add a small `decodeHtmlEntities(text: string): string` helper covering `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#39;`, `&#x27;`, and numeric entities `&#(\d+);` / `&#x([0-9a-fA-F]+);` (matching what `svelte-headless-table`'s local plugin needed for mdsvex raw/code nodes).
3. Also extract text from `raw` HAST nodes (strip HTML tags from `node.value` when `node.type === 'raw'` so inline `<code>...</code>` raw nodes in mdsvex contribute their text to the slug!).
4. Export `export const rehypeHeadingIds = () => (tree: HastNode) => { ... }`:
    - Walks all `h1`–`h6` element nodes in document order (keeping a heading counter `index`).
    - Collects any pre-existing string `properties.id` values first so manually authored IDs are preserved and never duplicated by subsequent headings.
    - For any heading without an `id`, computes `const text = decodeHtmlEntities(textOf(node)).trim()`, generates `slugger.slug(text)` (or `` `heading-${index}` `` if empty), avoids collisions with pre-existing IDs, and sets `node.properties.id = id`.
    - Document with JSDoc matching `rehypeKeepCase`'s style (`Pass the plugin itself (not a call): unified invokes it`).
5. Export `export const docsKitRehypePlugins = [rehypeHeadingIds, rehypeKeepCase]` so consumers can pass `rehypePlugins: [...docsKitRehypePlugins]` in one line.

**Verify**: `pnpm run check && pnpm run build` → exit 0.

### Step 4: Write unit tests for `rehypeHeadingIds` and verify parity with `extractHeadings`

Create `src/lib/mdsvex/heading-ids.test.mjs` (modeled on `src/lib/mdsvex/keep-case.test.mjs`):

- Assigns deterministic `github-slugger` IDs to `h1`–`h6` (including nested `<code>` and `raw` nodes, plus HTML entities like `Props &amp; Config` → `props--config`).
- Preserves pre-existing `properties.id` and avoids duplicates when a later heading has matching text (`usage` → `usage-1`).
- Deduplicates repeated headings (`options`, `options-1`, `options-2`).
- Falls back to `heading-<index>` for empty headings.
- Leaves non-heading elements untouched.
- Verifies `docsKitRehypePlugins` contains `[rehypeHeadingIds, rehypeKeepCase]` and running both together sets both `id` and `className: ['dk-keep-case']` on an identifier heading like `createColumns`.
- Verifies slug parity between `rehypeHeadingIds` and `extractHeadings` on the same heading list.

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run test` → exit 0
- `node --test src/lib/mdsvex/heading-ids.test.mjs src/lib/utils/headings.test.mjs` → all pass
- `trunk check` → exit 0

## Test plan

- **Step 1 red test** reproduces the duplicate-ID bug in `extractHeadings()` when a static `el.id` matches a subsequent heading's text.
- `rehypeHeadingIds` is a net-new export with full unit coverage in `src/lib/mdsvex/heading-ids.test.mjs` verifying HAST walking, HTML entity decoding, `raw` node handling, deduplication, empty-heading fallback, `docsKitRehypePlugins` composition, and slug parity with `extractHeadings()`.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `node --test src/lib/mdsvex/heading-ids.test.mjs src/lib/utils/headings.test.mjs` exits 0
- [ ] `trunk check` exits 0
- [ ] `dist/mdsvex/index.d.ts` exports `rehypeHeadingIds`, `rehypeKeepCase`, and `docsKitRehypePlugins`
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `004` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- `git merge-base --is-ancestor 1432451 HEAD` fails.
- Step 1's duplicate-ID test in `headings.test.mjs` passes before the fix.
- `github-slugger` produces different slugs between `rehypeHeadingIds` and `extractHeadings` for any standard heading.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Once released, all 11 consumer repos can swap `rehypePlugins: [rehypeKeepCase]` (and delete local `rehypeHeadingIds` in `svelte-headless-table` and `svelte-purify`) for `rehypePlugins: [...docsKitRehypePlugins]`.
- Keep `rehypeHeadingIds` and `extractHeadings` using the exact same `github-slugger` rules so SSR HTML anchors and client TOC never diverge.
