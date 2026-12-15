# Plan 005: Switch sitemapManifestPlugin to git commit dates, harden indexNowPlugin and docMirrorsPlugin, and clean up Vite tests

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/vite/sitemap-manifest.ts src/lib/vite/indexnow.ts src/lib/vite/doc-mirrors.ts src/lib/vite/doc-mirrors.test.mjs src/lib/vite/compare-mirrors.test.mjs`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.
>
> **Important branch note**: Ensure your worktree branches from `origin/main` (`1432451`, tag `2026.10.1`). Verify with `git merge-base --is-ancestor 1432451 HEAD`.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: MED
- **Depends on**: none
- **Wave**: 1
- **Category**: bug
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

Three live SEO/build bugs live in `src/lib/vite/{sitemap-manifest,indexnow,doc-mirrors}.ts`:

1. `sitemapManifestPlugin` derives `<lastmod>` from `stat(file).mtimeMs` (and stamps `/blog` with `new Date()`), so every CI/Cloudflare Pages build overwrites 100% of `sitemap.xml` `<lastmod>` and `TechArticle.dateModified` values with today's deploy date. It also retains SvelteKit `(group)` path segments, misses embedded `[param]` segments like `item-[id]`, and defaults `blogDir: 'src/content/blog'` (which 0 of 11 repos use).
2. `indexNowPlugin` submits live URLs to `api.indexnow.org` on **every** `vite build` (including local `pnpm build` and PR previews), has no request timeout, ignores `failOnError: false` on network exceptions, caches rejected promises forever in `globalThis`, filters `excludePrefixes` before normalizing routes, and interpolates unvalidated `options.key` into file paths.
3. `docMirrorsPlugin` wipes `static/docs` via `rm(outputAbs)` across concurrent client/SSR `buildStart` passes and unserialized dev watcher events (racing with `llmsPlugin`/`llmsFullPlugin`), preserves `(group)` route segments, and runs during Vitest unless consumers hand-guard it. Existing Vite tests also leak temp directories in `os.tmpdir()`.

## Current state

- `src/lib/vite/sitemap-manifest.ts:104-188`:
    - `toRoutePath` does not strip `/^\(.+\)$/` route-group segments.
    - `isDynamicRoute` checks `/^\[.+\]$/` (misses `item-[id]`).
    - `buildManifest` calls `const s = await stat(file); manifest[route] = new Date(s.mtimeMs).toISOString().slice(0, 10)` and sets `manifest['/blog'] = new Date().toISOString().slice(0, 10)`.
    - `default` `blogDir` is `'src/content/blog'`.
- `src/lib/vite/indexnow.ts:95-225`:
    - `resolveKeyFilePath` builds `static/${options.key}.txt` without key-format validation.
    - `shouldSubmit = productionMode === false || config.mode === productionMode` fires on every local/PR `vite build`.
    - `fetch(endpoint, ...)` has no `AbortSignal.timeout`, and throws bypass `failOnError: false`.
    - `submissionPromises` retains rejected promises in `globalThis`.
    - `excludePrefixes` checks raw manifest keys before `normalizeRoute`.
- `src/lib/vite/doc-mirrors.ts:121-134,305-383`:
    - `toRoutePath` keeps `(group)` segments.
    - `regenerateAll` executes `rm(outputAbs, { recursive: true, force: true })` without build deduplication or stale-file pruning.
    - Watcher `onChange`/`onUnlink` and `findPageFiles(...).then(...)` have no error handling or serialization.
- `src/lib/vite/compare-mirrors.test.mjs:103,119,141,155` and `src/lib/vite/doc-mirrors.test.mjs:27`: allocate `mkdtemp(...)` dirs without `t.after(() => rm(...))` cleanup.
- **Exemplar**: `src/lib/vite/compare-mirrors.ts:161-174` writes files first and prunes only stale `.md` files; `src/lib/vite/social-cards.ts:108-142` deduplicates `buildStart` across client/SSR environments.

## Commands you will need

| Purpose        | Command                                                                                                                                                                       | Expected on success |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Build          | `pnpm run build`                                                                                                                                                              | exit 0              |
| Typecheck      | `pnpm run check`                                                                                                                                                              | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/vite/sitemap-manifest.test.mjs src/lib/vite/indexnow.test.mjs src/lib/vite/doc-mirrors.test.mjs src/lib/vite/compare-mirrors.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                                                                                               | all pass            |
| Lint           | `trunk check`                                                                                                                                                                 | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/vite/sitemap-manifest.ts`
- `src/lib/vite/indexnow.ts`
- `src/lib/vite/doc-mirrors.ts`
- `src/lib/vite/sitemap-manifest.test.mjs` (create)
- `src/lib/vite/indexnow.test.mjs` (create)
- `src/lib/vite/doc-mirrors.test.mjs`
- `src/lib/vite/compare-mirrors.test.mjs`

**Out of scope** (do NOT touch, even though they look related):

- `src/lib/vite/llms.ts`, `src/lib/vite/llms-full.ts`, `src/lib/vite/index.ts`, `src/lib/vite/_shared.ts` — Wave 2 Plan 011.
- `src/lib/vite/demo-manifest.ts`, `src/lib/vite/example-mirrors.ts` — Wave 1 Plan 008.
- `src/lib/vite/social-cards.ts` — Wave 1 Plan 006.

## Git workflow

- Branch: `advisor/005-vite-sitemap-git-lastmod-indexnow` (from `origin/main` `1432451`)
- Commit per logical unit; conventional commits (e.g. `fix(vite): derive sitemap lastmod from git commit dates`, `fix(vite): gate indexNowPlugin to deploy runs and handle network errors`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write failing reproduction tests for `sitemapManifestPlugin`, `indexNowPlugin`, and `docMirrorsPlugin`

1. Create `src/lib/vite/sitemap-manifest.test.mjs`:
    - Initialize a temporary git repo (`git init`), commit a route `src/routes/docs/+page.svx` with `GIT_AUTHOR_DATE="2025-03-15T12:00:00Z" GIT_COMMITTER_DATE="2025-03-15T12:00:00Z"`, then `utimes` the file to today's date (`2026-12-14`) to simulate a fresh CI checkout. Assert `sitemapManifestPlugin` writes `"2025-03-15"` (not today's date).
    - Add a route inside a SvelteKit group `src/routes/(marketing)/about/+page.svelte` and an embedded dynamic route `src/routes/item-[id]/+page.svelte`. Assert `/about` is emitted (without `(marketing)`) and `item-[id]` is excluded.
    - Add two blog files with commit dates `2025-01-10` and `2025-06-20`; assert `/blog` gets `"2025-06-20"` (max post date, not today).
    - Register `t.after(() => rm(root, { recursive: true, force: true }))` on every test.
2. Create `src/lib/vite/indexnow.test.mjs`:
    - Assert `indexNowPlugin` rejects invalid keys (e.g. `'../evil'` or `'short'`).
    - Assert `indexNowPlugin` does **not** POST to IndexNow during a normal local `production` build when `enabled` is not opted in (no deploy env var).
    - Assert when `enabled: true` and `failOnError: false`, a mocked `fetch` network rejection (`Promise.reject(new Error('offline'))`) resolves cleanly without throwing, and a subsequent retry after recovery succeeds (rejected promise not stuck in `globalThis` cache).
    - Assert `excludePrefixes` filters manifest entries even when a key lacks a leading `/`.
3. In `src/lib/vite/doc-mirrors.test.mjs`:
    - Add a test with `src/routes/docs/(guides)/intro/+page.svx` asserting canonical route is `/docs/intro` (no `(guides)` segment).
    - Add `t.after(() => rm(...))` cleanup in both `doc-mirrors.test.mjs` and `compare-mirrors.test.mjs`.

**Verify**: `pnpm run build && node --test src/lib/vite/sitemap-manifest.test.mjs src/lib/vite/indexnow.test.mjs src/lib/vite/doc-mirrors.test.mjs` → the new tests FAIL on `mtimeMs` returning today's date, `(marketing)`/`(guides)` leaking, `item-[id]` included, invalid IndexNow key accepted, and network throw bypassing `failOnError: false`.

### Step 2: Upgrade `src/lib/vite/sitemap-manifest.ts`

1. Strip SvelteKit route groups (`segment => !/^\(.+\)$/.test(segment)`) in `toRoutePath`, and change `isDynamicRoute` to check `/\[.+\]/`.
2. Add a single batched git-date resolver `loadGitLastmodMap(root: string): Promise<Map<string, string>>`:
    - Runs one `execFile('git', ['log', '--format=__DATE__%cs', '--name-only'], { cwd: root, maxBuffer: 20 * 1024 * 1024 })` (gracefully returning an empty Map when `root` is not a git repo or `git` fails).
    - Records the **first** (most recent) `YYYY-MM-DD` date seen for each repo-relative path (resolve git toplevel via `git rev-parse --show-toplevel` so subdirectories like `docs/` map cleanly!).
    - Also check `git status --porcelain` (or fall back to `stat(file).mtimeMs` for untracked / locally modified files not yet committed, and when git returns no entry).
    - For `manifest['/blog']`, compute the max `lastmod` across all discovered `/blog/*` entries (falling back to `mtime`/today only when none exist).
    - For `extraPages` with `source`, resolve via the same git-date map before falling back to `stat(source).mtimeMs`.
3. Skip `buildStart` writes when `process.env.VITEST === 'true'` unless caller explicitly sets `runInVitest: true`.
4. Add `try/catch` around `configureServer` watcher callbacks and `.catch(...)` on `findPageFiles(...)`.

**Verify**: `pnpm run build && node --test src/lib/vite/sitemap-manifest.test.mjs` → all PASS.

### Step 3: Harden `src/lib/vite/indexnow.ts`

1. Validate `options.key` against `/^[A-Za-z0-9-]{8,128}$/` in `assertOptions`; throw a descriptive error otherwise.
2. Add `enabled?: boolean` option (default: `process.env.INDEXNOW_SUBMIT === 'true' || process.env.CF_PAGES === '1' && process.env.CF_PAGES_BRANCH === 'main'` — i.e., production deploy environments only, NEVER local `pnpm build` or PR preview branches unless `enabled: true` is explicitly passed! Document this clearly in JSDoc).
3. Add `timeoutMs?: number` (default `10_000`) and pass `signal: AbortSignal.timeout(timeoutMs)` to `fetch`.
4. Wrap the entire `fetch` + response handling in `try/catch`: on network/timeout errors, respect `failOnError` (warn when `false`, rethrow when `true`).
5. Evict failed promises from `submissionPromises` (`.catch((err) => { submissionPromises.delete(submissionKey); throw err })`).
6. Normalize manifest route keys (`route.startsWith('/') ? route : '/' + route`) BEFORE applying `excludePrefixes`.

**Verify**: `pnpm run build && node --test src/lib/vite/indexnow.test.mjs` → all PASS.

### Step 4: Harden `src/lib/vite/doc-mirrors.ts` and clean up existing Vite test temp dirs

1. Strip `/^\(.+\)$/` route-group segments in `toRoutePath` and `mirrorOutput`.
2. Replace `rm(outputAbs, { recursive: true, force: true })` in `regenerateAll` with write-first + prune-stale-`.md`-files (matching `compare-mirrors.ts`), and deduplicate concurrent `buildStart` invocations per `(root, docsAbs, outputAbs)` key via a `globalThis` promise map (evicting on settle).
3. Skip `buildStart` when `process.env.VITEST === 'true'` unless `runInVitest: true`.
4. Serialize dev watcher `onChange`/`onUnlink` calls behind a promise queue with `try/catch` error logging and add `.catch()` to `findPageFiles(...)`.
5. Ensure all `mkdtemp` calls in `doc-mirrors.test.mjs` and `compare-mirrors.test.mjs` clean up via `t.after(() => rm(..., { recursive: true, force: true }))`.

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run test` → exit 0
- `node --test src/lib/vite/sitemap-manifest.test.mjs src/lib/vite/indexnow.test.mjs src/lib/vite/doc-mirrors.test.mjs src/lib/vite/compare-mirrors.test.mjs` → all pass
- `trunk check` → exit 0

## Test plan

- **Step 1 red tests** pin all regressions: deploy-date `mtimeMs` overwriting git commit dates, `(group)` route leakage, embedded `[param]` routes, unvalidated IndexNow keys, unintended local IndexNow POSTs, `failOnError: false` network throws, and `doc-mirrors` `(group)` segments.
- New & updated test files: `sitemap-manifest.test.mjs`, `indexnow.test.mjs`, `doc-mirrors.test.mjs`, `compare-mirrors.test.mjs`.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `node --test src/lib/vite/sitemap-manifest.test.mjs src/lib/vite/indexnow.test.mjs src/lib/vite/doc-mirrors.test.mjs src/lib/vite/compare-mirrors.test.mjs` exits 0
- [ ] `trunk check` exits 0
- [ ] `sitemapManifestPlugin` uses git commit dates (with `mtime` fallback) and strips `(group)` routes
- [ ] `indexNowPlugin` never submits on local builds unless opted in, validates `key`, uses timeout, and honors `failOnError: false` on network errors
- [ ] `docMirrorsPlugin` prunes stale files without `rm -rf` races
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `005` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- `git merge-base --is-ancestor 1432451 HEAD` fails.
- Step 1's reproduction tests pass before any source edits.
- Any existing test in `doc-mirrors.test.mjs` or `compare-mirrors.test.mjs` breaks unexpectedly.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Note on shallow CI clones: Cloudflare Pages and GitHub Actions checkouts must use `fetch-depth: 0` (full history) for git `<lastmod>` to see historical commit dates; on shallow clones, `sitemapManifestPlugin` gracefully falls back to `mtime` for commits beyond the shallow boundary.
- Plan 011 (`docsKitVitePlugins` preset + `vite/_shared.ts`) consumes these hardened plugins in Wave 2.
