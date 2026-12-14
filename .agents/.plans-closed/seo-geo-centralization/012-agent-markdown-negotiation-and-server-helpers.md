# Plan 012: Add opt-in Accept: text/markdown negotiation hook, createRobotsResponse, createRssResponse, and sitemap priority tuning

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/hooks/docs-kit-handle.ts src/lib/hooks/index.ts src/lib/server/sitemap.ts src/lib/server/index.ts`
> If any in-scope file changed beyond Plan 002, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.

## Status

- **Priority**: P2
- **Effort**: M
- **Risk**: MED
- **Depends on**: 002-hooks-and-server-security-hardening.md
- **Wave**: 2
- **Category**: direction
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

Four agent/crawler HTTP surface gaps remain fragmented or broken across all 11 consumer repos:

1. Sending `Accept: text/markdown` to any doc/compare/example/blog URL currently returns `text/html` instead of the pre-generated `.md` mirror (with `Content-Type: text/markdown; charset=utf-8` and `Vary: Accept`) and HTML responses don't include an HTTP `Link: <...md>; rel="alternate"; type="text/markdown"` header.
2. `BlogLayoutV2.svelte` advertises `/blog/rss.xml`, yet **0 of the 6 blog sites** mount `/blog/rss.xml` because `@humanspeak/docs-kit/server` has no `createRssResponse` helper mirroring `createSitemapResponse`.
3. `static/robots.txt` has drifted into 4 incompatible variants across the 11 repos (5 omit explicit AI bot allows and `LLMs-Txt:` / `Sitemap:` conventions disagree).
4. `src/lib/server/sitemap.ts` assigns `/compare/*` and `/blog/*` routes the lowest fallback priority (`0.5`) instead of `0.8`.

## Current state

- `src/lib/hooks/docs-kit-handle.ts` (hardened by Plan 002): composes `createJsonLdCspHandle`, `createSecurityHeadersHandle`, optional Sentry, and `extraHandles`.
- `src/lib/hooks/index.ts`: exports `createDocsKitHandle`, `createJsonLdCspHandle`, `createSecurityHeadersHandle`, `createSentryHandle`, `createClientSentryInit`.
- `src/lib/server/sitemap.ts:38-44`:
    ```ts
    function getDefaultPriority(route: string): string {
        if (route === '/') return '1.0'
        if (route === '/docs/getting-started' || route.startsWith('/docs/api/')) return '0.9'
        if (route.startsWith('/docs/')) return '0.8'
        if (route.startsWith('/examples')) return '0.7'
        return '0.5'
    }
    ```
- `src/lib/server/index.ts`: exports `createSitemapResponse` and `createPackageStatsLoad` / `fetchPackageStats` — no `createRobotsResponse` or `createRssResponse`.
- `src/lib/utils/rss.ts` (escaped in Plan 006 or existing `generateRssFeed`): generates RSS 2.0 XML string.

## Commands you will need

| Purpose        | Command                                                                                                                                       | Expected on success |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Build          | `pnpm run build`                                                                                                                              | exit 0              |
| Typecheck      | `pnpm run check`                                                                                                                              | exit 0, 0 errors    |
| Targeted tests | `pnpm run build && node --test src/lib/hooks/markdown-negotiation.test.mjs src/lib/server/robots-rss.test.mjs src/lib/server/server.test.mjs` | all pass            |
| Full tests     | `pnpm run test`                                                                                                                               | all pass            |
| Lint           | `trunk check`                                                                                                                                 | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/hooks/markdown-negotiation.ts` (create)
- `src/lib/hooks/docs-kit-handle.ts`
- `src/lib/hooks/index.ts`
- `src/lib/hooks/markdown-negotiation.test.mjs` (create)
- `src/lib/server/robots.ts` (create)
- `src/lib/server/rss.ts` (create)
- `src/lib/server/sitemap.ts`
- `src/lib/server/index.ts`
- `src/lib/server/robots-rss.test.mjs` (create)

**Out of scope** (do NOT touch, even though they look related):

- `src/lib/utils/rss.ts` — owned by Wave 1 Plan 006 (import `generateRssFeed` from `../utils/rss.js`).
- `src/lib/components/*` — owned by Plans 003/006/010.
- `package.json`, `README.md`.

## Git workflow

- Branch: `advisor/012-agent-markdown-negotiation-server-helpers` (from post-Wave-1 `main`)
- Commit per logical unit; conventional commits (e.g. `feat(hooks): add opt-in Accept text/markdown negotiation handle`, `feat(server): add createRobotsResponse, createRssResponse, and raise compare/blog sitemap priority`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write failing test for sitemap priority bump and new server/hook contracts

1. Create `src/lib/server/robots-rss.test.mjs`:
    - Assert `createSitemapResponse` assigns priority `0.8` to `/compare`, `/compare/framer-motion`, `/blog`, `/blog/my-post`, and `/docs` (currently `0.5`!).
    - Assert `createRobotsResponse({ siteUrl: 'https://example.svelte.page' })` returns `text/plain; charset=utf-8`, `User-agent: *` + `Allow: /`, explicit AI crawler allows (`GPTBot`, `ChatGPT-User`, `OAI-SearchBot`, `ClaudeBot`, `Claude-Web`, `PerplexityBot`, `Google-Extended`, `Applebot-Extended`), `Sitemap: https://example.svelte.page/sitemap.xml`, and `LLMs-Txt: https://example.svelte.page/llms.txt` (with optional `disallow` and `includeAiCrawlers?: boolean` overrides).
    - Assert `createRssResponse({ posts, config })` returns `application/rss+xml; charset=utf-8`, `Cache-Control: max-age=0, s-maxage=3600`, and valid RSS XML body.
2. Create `src/lib/hooks/markdown-negotiation.test.mjs`:
    - `prefersMarkdown(acceptHeader)` returns `true` for `text/markdown`, `text/markdown, text/html;q=0.9`, and `false` for `*/*`, `text/html,application/xhtml+xml,*/*;q=0.8`, or `text/html;q=1.0, text/markdown;q=0.5`.
    - `mirrorPathForRoute(pathname, prefixes)` maps `/docs` → `/docs/index.md`, `/docs/motion` → `/docs/motion.md`, `/compare` → `/compare/index.md`, `/compare/gsap` → `/compare/gsap.md`, `/examples` → `/examples.md`, `/examples/drag` → `/examples/drag.md`, `/blog/foo` → `/blog/foo.md`, and returns `null` for paths already ending in `.md`, `/`, or excluded prefixes.
    - When `Accept: text/markdown` is sent to `/docs/motion` and `event.fetch('/docs/motion.md')` returns 200 markdown, `createMarkdownNegotiationHandle()` responds with HTTP `200`, `Content-Type: text/markdown; charset=utf-8`, `Vary: Accept`, and `Link: </docs/motion.md>; rel="alternate"; type="text/markdown"`.
    - When `event.fetch` returns 404 for the mirror, it falls back cleanly to `resolve(event)` (the normal HTML response) without failing.
    - When `Accept: text/html` is sent to a mirrorable route, it calls `resolve(event)` and appends `Link: </docs/motion.md>; rel="alternate"; type="text/markdown"` and `Vary: Accept` to cloned headers (without mutating immutable headers!).

**Verify**: `pnpm run build && node --test src/lib/server/robots-rss.test.mjs src/lib/hooks/markdown-negotiation.test.mjs` → FAILS (sitemap priority is `0.5`; new modules do not exist yet).

### Step 2: Implement `createRobotsResponse`, `createRssResponse`, and sitemap priority update in `src/lib/server/`

1. Update `src/lib/server/sitemap.ts`:
    - In `getDefaultPriority(route)`:
        - `'/'` → `'1.0'`
        - `'/docs'`, `'/docs/getting-started'`, `'/docs/getting-started/overview'`, or `route.startsWith('/docs/api/')` → `'0.9'`
        - `route.startsWith('/docs/')`, `route === '/compare'`, `route.startsWith('/compare/')`, `route === '/blog'`, `route.startsWith('/blog/')` → `'0.8'`
        - `route.startsWith('/examples')` → `'0.7'`
        - fallback → `'0.5'`
2. Create `src/lib/server/robots.ts` exporting `createRobotsResponse(options: CreateRobotsResponseOptions): Response` and `DEFAULT_AI_CRAWLERS`.
3. Create `src/lib/server/rss.ts` exporting `createRssResponse(options: CreateRssResponseOptions): Response` (wrapping `generateRssFeed` from `../utils/rss.js` with `Content-Type: application/rss+xml; charset=utf-8` and `Cache-Control: max-age=0, s-maxage=3600`).
4. Export `createRobotsResponse`, `CreateRobotsResponseOptions`, `DEFAULT_AI_CRAWLERS`, `createRssResponse`, `CreateRssResponseOptions` from `src/lib/server/index.ts`.

**Verify**: `pnpm run build && node --test src/lib/server/robots-rss.test.mjs src/lib/server/server.test.mjs` → all PASS.

### Step 3: Implement opt-in `createMarkdownNegotiationHandle` in `src/lib/hooks/`

1. Create `src/lib/hooks/markdown-negotiation.ts` exporting:
    - `MarkdownNegotiationOptions`: `{ prefixes?: string[]; includeLinkHeader?: boolean }` (default `prefixes: ['/docs', '/compare', '/examples', '/blog']`, `includeLinkHeader: true`).
    - `prefersMarkdown(acceptHeader: string | null): boolean` — parses media types with `q`-values; returns `true` ONLY when `text/markdown` is explicitly present with `q > 0` and its `q` is `>=` any explicit `text/html` `q` (never matches wildcard `*/*`!).
    - `mirrorPathForRoute(pathname: string, prefixes?: string[]): string | null` — maps normalized route paths cleanly (`/docs` → `/docs/index.md`, `/compare` → `/compare/index.md`, `/blog` → `/blog/index.md`, `/examples` → `/examples.md`, sub-routes → `<path>.md`).
    - `createMarkdownNegotiationHandle(options?: MarkdownNegotiationOptions): Handle`:
        - Only intercepts `GET` and `HEAD` requests on matching `mirrorPath`.
        - If `prefersMarkdown(event.request.headers.get('accept'))`: calls `await event.fetch(mirrorPath)`; if `res.ok`, returns a `new Response(event.request.method === 'HEAD' ? null : res.body, { status: 200, headers })` with `Content-Type: text/markdown; charset=utf-8`, `Vary: Accept`, `X-Content-Type-Options: nosniff`, and `Link: <${mirrorPath}>; rel="alternate"; type="text/markdown"`. On non-OK or fetch error, falls through cleanly to `resolve(event)`.
        - Otherwise calls `resolve(event)` and, if `includeLinkHeader` and response is `text/html`, clones headers (`new Headers(response.headers)`), appends `Vary: Accept` (preserving existing `Vary` tokens) and `Link: <${mirrorPath}>; rel="alternate"; type="text/markdown"`, and returns `new Response(response.body, { status, statusText, headers })`.
2. In `src/lib/hooks/docs-kit-handle.ts`: add optional `markdownNegotiation?: boolean | MarkdownNegotiationOptions` (default `false` — strictly opt-in so CDN cache behavior never changes silently on upgrade!). When enabled, insert `createMarkdownNegotiationHandle(...)` after security headers.
3. Export `createMarkdownNegotiationHandle`, `prefersMarkdown`, `mirrorPathForRoute`, `MarkdownNegotiationOptions` from `src/lib/hooks/index.ts`.

**Verify**:

- `pnpm run check` → exit 0
- `pnpm run build && node --test src/lib/hooks/markdown-negotiation.test.mjs src/lib/hooks/hooks.test.mjs src/lib/server/robots-rss.test.mjs src/lib/server/server.test.mjs` → all PASS
- `pnpm run test` → exit 0
- `trunk check` → exit 0

## Test plan

- **Step 1 red test** verifies the `/compare/*` and `/blog/*` sitemap priority bump (`0.5` → `0.8`) plus full unit coverage for `createRobotsResponse`, `createRssResponse`, `prefersMarkdown` (with `q`-value tiebreakers and `*/*` rejection), `mirrorPathForRoute`, `Accept: text/markdown` happy-path + 404 fallback, and `Vary: Accept` + `Link` header addition without immutable-header mutation.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `trunk check` exits 0
- [ ] `dist/hooks/index.d.ts` exports `createMarkdownNegotiationHandle`
- [ ] `dist/server/index.d.ts` exports `createRobotsResponse` and `createRssResponse`
- [ ] `createDocsKitHandle` keeps `markdownNegotiation` opt-in (`false` by default)
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `012` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- Plan `002` is not yet merged onto your base branch.
- `createMarkdownNegotiationHandle` matches `*/*` browsers or intercepts `POST`/non-GET requests.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- When enabling `markdownNegotiation: true` on Cloudflare Pages/Workers consumer sites, verify Cloudflare's cache respects `Vary: Accept` (or confirm `.md` responses are served dynamically via Workers rather than static HTML prerender bypasses) before enabling on all 11 repos.
- Every blog-bearing consumer site can now add a 5-line `docs/src/routes/blog/rss.xml/+server.ts` calling `createRssResponse({ posts, config: docsConfig })` to eliminate the 404 advertised by `BlogLayoutV2`.
