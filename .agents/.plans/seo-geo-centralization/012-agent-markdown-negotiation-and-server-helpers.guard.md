# Guard log — Plan 012 (`012-agent-markdown-negotiation-and-server-helpers`)

- **Plan:** `.agents/.plans/seo-geo-centralization/012-agent-markdown-negotiation-and-server-helpers.md`
- **Branch:** `feat/seo-geo-centralization`
- **Executor:** `gemini-4-neon` (`thought_level: "high"`, `providerReportedModel: "gemini-4-neon-high"`)
- **Planned at:** `1432451`

---

## 2026-12-14 16:13 — Final checkpoint (PASS)

- **Snapshot commit:** `9b84f39` (`feat(server): add markdown negotiation hook, createRobotsResponse, createRssResponse, and sitemap priorities`)
- **Scope audit (`git diff --stat 95daef6..9b84f39`):** 9 files changed (`src/lib/hooks/{markdown-negotiation,docs-kit-handle,index}.ts`, `src/lib/hooks/markdown-negotiation.test.mjs`, `src/lib/server/{robots,rss,sitemap,index}.ts`, `src/lib/server/robots-rss.test.mjs`). Strictly inside Plan 012's In-scope list.
- **Verification reproduced independently:**
    - `pnpm run check` → exit 0 (`svelte-check found 0 errors and 0 warnings`)
    - `pnpm run test` → exit 0 (`tests 141, pass 141, fail 0`, including `markdown-negotiation.test.mjs`, `hooks.test.mjs`, `robots-rss.test.mjs`, and `server.test.mjs`)
    - `dist/hooks/index.d.ts` exports `createMarkdownNegotiationHandle` (`HOOKS_DTS_OK`)
    - `dist/server/index.d.ts` exports `createRobotsResponse` and `createRssResponse` (`SERVER_DTS_OK`)
    - `trunk check --no-progress` → exit 0 (`Checked 141 modified files`, `✔ No new issues`)
- **Spirit & fidelity check:**
    - `src/lib/hooks/markdown-negotiation.ts`: `prefersMarkdown` uses `q`-value comparison and rejects wildcard `*/*`; `mirrorPathForRoute` maps `/docs`, `/compare`, `/blog`, `/examples` cleanly and rejects `..` traversal; `createMarkdownNegotiationHandle` intercepts only `GET`/`HEAD`, guards against 200 SPA `text/html` fallbacks, falls back cleanly on 404/error, and clones `response.headers` via `new Headers(...)` when adding `Vary: Accept` + `Link` headers (preserving `Vary: Accept` even when `includeLinkHeader: false`).
    - `src/lib/hooks/docs-kit-handle.ts`: keeps `markdownNegotiation` strictly opt-in (`false` default) and preserves Plan 002's `csp` option.
    - `src/lib/server/robots.ts`: emits `User-agent: *`, optional `Disallow:` propagated consistently across wildcard and AI crawler blocks, `DEFAULT_AI_CRAWLERS`, `Sitemap:`, and `LLMs-Txt:`.
    - `src/lib/server/rss.ts`: wraps `generateRssFeed` with `application/rss+xml; charset=utf-8` and `Cache-Control: max-age=0, s-maxage=3600`.
    - `src/lib/server/sitemap.ts`: raises `/docs` to `0.9` and `/compare`, `/compare/*`, `/blog`, `/blog/*` to `0.8`.
- **Verdict:** **PASS**
