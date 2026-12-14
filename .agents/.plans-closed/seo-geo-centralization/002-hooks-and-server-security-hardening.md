# Plan 002: Harden HTTP hooks (CSP, security headers, Sentry PII) and server/stats helpers with unit tests

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/hooks/json-ld-csp.ts src/lib/hooks/security-headers.ts src/lib/hooks/sentry.ts src/lib/hooks/docs-kit-handle.ts src/lib/server/package-stats.ts src/lib/server/sitemap.ts src/lib/utils/fetchOtherProjects.ts`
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
- **Category**: security
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

Four high-severity security and runtime bugs currently sit untested in `src/lib/hooks/`, `src/lib/server/`, and `src/lib/utils/fetchOtherProjects.ts`:

1. `createJsonLdCspHandle()` hashes **every** inline `<script>` tag in rendered HTML and appends all hashes into `Content-Security-Policy` `script-src`, which auto-whitelists any injected XSS script and buffers every HTML response even though `type="application/ld+json"` blocks are non-executable.
2. `createSecurityHeadersHandle()` mutates `response.headers` directly, throwing `TypeError: Can't modify immutable headers` on proxied or redirected `Response` objects in Cloudflare Workers.
3. `createSentryHandle()` defaults `sendDefaultPii: true`, shipping visitor IPs, cookies, and headers to Sentry across public docs sites.
4. `fetchPackageStats()` fetches full npm tarballs with `GET` instead of `HEAD`, `createPackageStatsLoad()` caches `null` fallback stats in Worker memory and Cloudflare edge cache for a full hour on transient failures with no single-flight coalescing, and `fetchOtherProjects()` leaks a 5s timer on fetch rejection with no TTL cache.

## Current state

- `src/lib/hooks/json-ld-csp.ts:6,34-46`:
    ```ts
    const INLINE_SCRIPT_REGEX = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/g
    // ...
    for (const [, content] of html.matchAll(INLINE_SCRIPT_REGEX)) {
        if (!content.trim()) continue
        const hash = `'sha256-${createHash('sha256').update(content).digest('base64')}'`
        if (!csp.includes(hash)) {
            newHashes.push(hash)
        }
    }
    const newCsp = csp.replace(/script-src(?!-)([^;]*)/, `script-src$1 ${newHashes.join(' ')}`)
    ```
- `src/lib/hooks/security-headers.ts:3-20`:
    ```ts
    const response = await resolve(event)
    response.headers.set('X-Content-Type-Options', 'nosniff')
    // ... 5 more direct response.headers.set calls
    return response
    ```
- `src/lib/hooks/sentry.ts:89-96`:
    ```ts
    initCloudflareSentryHandle({
        environment: config.environment ?? 'local',
        dsn: config.dsn,
        sendDefaultPii: config.sendDefaultPii ?? true,
        tracesSampleRate: config.tracesSampleRate ?? 1.0,
        enableLogs: config.enableLogs ?? true
    })
    ```
- `src/lib/server/package-stats.ts:107-111,188-204`:
    ```ts
    const head = await fetchWithTimeout(dist.tarball, timeoutMs) // missing { method: 'HEAD' }
    const len = head.headers.get('content-length')
    if (head.ok && len) tarballBytes = Number(len)
    // ...
    event.setHeaders({
        'cache-control': `public, max-age=${ttlMs / 1000}, s-maxage=${ttlMs / 1000}`
    })
    // caches fallback() in `memo` for full ttlMs when fresh === null!
    ```
- `src/lib/utils/fetchOtherProjects.ts:17-25`: `clearTimeout(timeoutId)` is called after `await fetch(...)` instead of inside `finally`, and there is no in-memory TTL cache or single-flight coalescing.
- `src/lib/server/sitemap.ts:1-96`: zero unit tests exist today.
- **Test convention**: Node built-in `node:test` + `node:assert/strict` importing compiled `dist/` modules (see `src/lib/mdsvex/keep-case.test.mjs`).

## Commands you will need

| Purpose        | Command                                                                                                                                 | Expected on success |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Build          | `pnpm run build`                                                                                                                        | exit 0              |
| Typecheck      | `pnpm run check`                                                                                                                        | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/hooks/hooks.test.mjs src/lib/server/server.test.mjs src/lib/utils/fetch-other-projects.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                                                         | all pass            |
| Lint           | `trunk check`                                                                                                                           | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/hooks/json-ld-csp.ts`
- `src/lib/hooks/security-headers.ts`
- `src/lib/hooks/sentry.ts`
- `src/lib/hooks/docs-kit-handle.ts`
- `src/lib/hooks/hooks.test.mjs` (create)
- `src/lib/server/package-stats.ts`
- `src/lib/server/sitemap.ts`
- `src/lib/server/server.test.mjs` (create)
- `src/lib/utils/fetchOtherProjects.ts`
- `src/lib/utils/fetch-other-projects.test.mjs` (create)

**Out of scope** (do NOT touch, even though they look related):

- `package.json` — owned by Plan 001 (do not edit `test` glob here; invoke new test files directly with `node --test` during verification).
- `src/lib/hooks/markdown-negotiation.ts`, `src/lib/server/robots.ts`, `src/lib/server/rss.ts` — Wave 2 (Plan 012).
- `src/lib/components/*` — owned by Plans 003/006/007/010.

## Git workflow

- Branch: `advisor/002-hooks-server-security-hardening` (from `origin/main` `1432451`)
- Commit per logical unit; conventional commits (e.g. `fix(hooks): stop auto-hashing arbitrary inline scripts in CSP`, `fix(server): use HEAD for npm tarball stats and avoid caching failures`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write failing reproduction tests for hooks, server, and `fetchOtherProjects`

Create three `node:test` suites importing from `../../../dist/...`:

1. `src/lib/hooks/hooks.test.mjs`:
    - `createJsonLdCspHandle` MUST NOT append SHA-256 hashes for arbitrary inline `<script>alert(1)</script>` tags or `type="application/ld+json"` blocks into `script-src`, and MUST NOT mutate `script-src 'none'`.
    - `createJsonLdCspHandle` MUST append an allowlisted hash (when configured via `allowedScriptHashes` or matching an explicit allowlist) without duplicating hashes already in the CSP header.
    - `createSecurityHeadersHandle` MUST succeed (no `TypeError`) when `resolve()` returns a `Response` with immutable headers (e.g. `Response.redirect('https://example.com/docs', 302)`), and MUST set all 6 security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`).
    - `createSentryHandle` MUST default `sendDefaultPii` to `false` when omitted and honor explicit `sendDefaultPii: true`.
    - `createDocsKitHandle` composes handles cleanly without throwing.
2. `src/lib/server/server.test.mjs`:
    - `fetchPackageStats` MUST issue `{ method: 'HEAD' }` (not `GET`) to `dist.tarball`, parse valid numeric `content-length`, and return `tarballBytes: null` when `content-length` is non-numeric.
    - `createPackageStatsLoad` MUST NOT cache `fallback()` for `ttlMs` (subsequent request after transient failure retries upstream and succeeds; fallback sets short `cache-control` ≤ 60s), MUST emit integer `max-age`/`s-maxage` when `ttlMs` is fractional seconds, and MUST coalesce two concurrent cache-miss calls into a single upstream fetch.
    - `createSitemapResponse` escapes XML special characters (`&`, `<`, `>`, `"`, `'`), excludes `/social-cards`, normalizes routes/siteUrl, and sorts deterministically.
3. `src/lib/utils/fetch-other-projects.test.mjs`:
    - `fetchOtherProjects` caches successful responses in memory (second call within TTL does not call `fetch` again), coalesces concurrent requests, filters out the current `slug`, and returns `[]` cleanly on rejection without leaving an uncancelled timeout.

**Verify**: `pnpm run build && node --test src/lib/hooks/hooks.test.mjs src/lib/server/server.test.mjs src/lib/utils/fetch-other-projects.test.mjs` → FAILS on: CSP auto-hashing arbitrary `<script>`, `Response.redirect` immutable-headers throw, `sendDefaultPii` being `true`, `fetchPackageStats` calling `GET` instead of `HEAD`, and `createPackageStatsLoad` returning cached `null` on retry.

### Step 2: Fix `src/lib/hooks/json-ld-csp.ts` and `docs-kit-handle.ts`

1. Rewrite `createJsonLdCspHandle(options?: JsonLdCspOptions)` so it NEVER hashes arbitrary inline `<script>` tags from HTML responses:
    - Export `export interface JsonLdCspOptions { allowedHashes?: string[] }` (each entry validated as a CSP hash literal `'sha256-...'` / `'sha384-...'` / `'sha512-...'`).
    - Remember: `<script type="application/ld+json">` is a non-executable data block under HTML/CSP specs and does NOT require `script-src` hashes; only executable inline scripts (like `mode-watcher`'s known init script if a consumer passes its hash) should ever be added, and ONLY from an explicit caller-supplied `allowedHashes` allowlist.
    - If `allowedHashes` is empty/omitted (the default), return `response` untouched without reading `response.text()` (preserves response streaming!).
    - When `allowedHashes` is non-empty and the response is `text/html` with a `content-security-policy` header containing `script-src` (and NOT `script-src 'none'`), append only the allowlisted hashes not already present (deduplicated) into `script-src` on a cloned `new Headers(response.headers)` while passing `response.body` through without buffering!
    - Update JSDoc to explain why arbitrary inline script hashing was removed (preventing CSP bypass) and how `allowedHashes` works.
2. In `src/lib/hooks/docs-kit-handle.ts`, pass through optional `csp?: JsonLdCspOptions` on `DocsKitHandleOptions` to `createJsonLdCspHandle(options?.csp)`.

**Verify**: `pnpm run build && node --test src/lib/hooks/hooks.test.mjs` → CSP tests PASS.

### Step 3: Fix `src/lib/hooks/security-headers.ts` and `src/lib/hooks/sentry.ts`

1. In `src/lib/hooks/security-headers.ts`: clone headers with `const headers = new Headers(response.headers)`, set all 6 headers on `headers`, and return `new Response(response.body, { status: response.status, statusText: response.statusText, headers })`.
2. In `src/lib/hooks/sentry.ts`: change `sendDefaultPii: config.sendDefaultPii ?? true` (line 92) to `sendDefaultPii: config.sendDefaultPii ?? false` and document the opt-in default in `SentryConfig`.

**Verify**: `pnpm run build && node --test src/lib/hooks/hooks.test.mjs` → all hook tests PASS.

### Step 4: Fix `src/lib/server/package-stats.ts` and `src/lib/utils/fetchOtherProjects.ts`

1. In `src/lib/server/package-stats.ts`:
    - Extend `fetchWithTimeout(url: string, timeoutMs: number, init?: RequestInit)`.
    - In `fetchPackageStats`, call `fetchWithTimeout(dist.tarball, timeoutMs, { method: 'HEAD' })`, parse `const parsed = Number(len)`, set `tarballBytes = Number.isFinite(parsed) && parsed >= 0 ? parsed : null`, and call `await head.body?.cancel()` defensively in `finally`.
    - In `createPackageStatsLoad`:
        - Add single-flight `let inFlight: Promise<PackageStats | null> | null = null` cleared in `finally`.
        - Compute `const maxAgeSec = Math.max(0, Math.floor(ttlMs / 1000))`.
        - Only store `memo` and set `public, max-age=${maxAgeSec}, s-maxage=${maxAgeSec}` when `fresh !== null`.
        - When `fresh === null`, do NOT overwrite `memo` for `ttlMs`; set a short fallback header `public, max-age=60, s-maxage=60` (capped at `maxAgeSec`) and return `{ packageStats: fallback() }`.
2. In `src/lib/utils/fetchOtherProjects.ts`:
    - Move `clearTimeout(timeoutId)` into a `finally` block around `fetch(...)`.
    - Add an in-memory TTL cache (default 1 hour, optional `options?: { ttlMs?: number; bypassCache?: boolean }`) + single-flight `inFlight` promise for the raw `OtherProject[]` array, filtering out `slug` per call so one fetch serves all slugs. Do not cache failures. Export a test-only reset helper or accept `bypassCache` so unit tests stay deterministic.

**Verify**: `pnpm run build && node --test src/lib/server/server.test.mjs src/lib/utils/fetch-other-projects.test.mjs` → all PASS.

### Step 5: Full verification gate

Run typecheck, full test suite, and Trunk check/format.

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run test` → exit 0
- `node --test src/lib/hooks/hooks.test.mjs src/lib/server/server.test.mjs src/lib/utils/fetch-other-projects.test.mjs` → all pass
- `trunk check` → exit 0

## Test plan

- **Step 1 red tests** pin all 6 regressions: arbitrary `<script>` auto-hashing in CSP, `Response.redirect` immutable-headers throw, `sendDefaultPii: true` default, `GET` vs `HEAD` tarball request, 1-hour fallback cache poisoning, and missing single-flight / timer cleanup.
- New test suites modeled on `src/lib/mdsvex/keep-case.test.mjs` (`node:test` + `node:assert/strict` importing from `dist/`):
    - `src/lib/hooks/hooks.test.mjs` (CSP no-op default, allowlist dedup, `'none'` safety, immutable headers, Sentry PII default/override, `createDocsKitHandle` sequence).
    - `src/lib/server/server.test.mjs` (`fetchPackageStats` HEAD + non-numeric content-length + timeout, `createPackageStatsLoad` cache hit/miss/failure-no-poison/single-flight/integer `max-age`, `createSitemapResponse` XML escaping + prefix exclusion + sorting).
    - `src/lib/utils/fetch-other-projects.test.mjs` (slug filtering, TTL cache hit, concurrent single-flight, error fallback + timer cleanup).

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run build && node --test src/lib/hooks/hooks.test.mjs src/lib/server/server.test.mjs src/lib/utils/fetch-other-projects.test.mjs` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `trunk check` exits 0
- [ ] `grep -rn "INLINE_SCRIPT_REGEX" src/lib/hooks/` returns no matches
- [ ] `grep -rn "sendDefaultPii ?? true" src/lib/hooks/` returns no matches
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `002` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- `git merge-base --is-ancestor 1432451 HEAD` fails.
- Any test in `src/lib/hooks/hooks.test.mjs` unexpectedly passes in Step 1 before the fix.
- A step's verification fails twice after a reasonable fix attempt.
- Removing `INLINE_SCRIPT_REGEX` breaks any existing test in the repo.

## Maintenance notes

- Consumers using `mode-watcher` with strict SvelteKit CSP hash mode should rely on SvelteKit's built-in CSP nonce/hash support or pass `mode-watcher`'s known script hash via `createDocsKitHandle({ csp: { allowedHashes: [...] } })`.
- Plan 012 (`012-agent-markdown-negotiation-and-server-helpers.md`) builds directly on `docs-kit-handle.ts` and `src/lib/server/` once this plan lands.
