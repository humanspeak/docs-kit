# Guard Report — Plan 012: Markdown Negotiation Hook & Server Helpers

- **Verdict:** **PASS**
- **Plan:** `.agents/.plans/seo-geo-centralization/012-agent-markdown-negotiation-and-server-helpers.md`
- **Branch:** `feat/seo-geo-centralization`
- **Reviewed range:** `95daef6..9b84f39`
- **Executor:** `gemini-4-neon` (`thought_level: "high"`)
- **Reviewed at:** 2026-12-14 16:13

## Done Criteria Verification

| Criterion                                                                     | Status | Evidence                                                                           |
| ----------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------- |
| `pnpm run check` exits 0                                                      | PASS   | `svelte-check found 0 errors and 0 warnings`                                       |
| `pnpm run test` exits 0                                                       | PASS   | `tests 141, pass 141, fail 0`                                                      |
| `trunk check` exits 0                                                         | PASS   | `Checked 141 modified files`, `✔ No new issues`                                    |
| `dist/hooks/index.d.ts` exports `createMarkdownNegotiationHandle`             | PASS   | Verified in compiled `dist/hooks/index.d.ts`                                       |
| `dist/server/index.d.ts` exports `createRobotsResponse` & `createRssResponse` | PASS   | Verified in compiled `dist/server/index.d.ts`                                      |
| `createDocsKitHandle` keeps `markdownNegotiation` opt-in (`false` default)    | PASS   | Verified in `src/lib/hooks/docs-kit-handle.ts` and `markdown-negotiation.test.mjs` |
| No files outside in-scope list modified                                       | PASS   | `git diff --stat 95daef6..9b84f39` lists only the 9 in-scope files                 |
| `README.md` status row `012` updated to `DONE`                                | PASS   | Updated by guard alongside this report                                             |

## Summary

Wave 2 is now 3/3 PASS (12/14 batch plans complete). `@humanspeak/docs-kit/hooks` now offers opt-in `Accept: text/markdown` content negotiation with `Vary: Accept` and alternate `Link` headers, and `@humanspeak/docs-kit/server` exports standardized `createRobotsResponse` and `createRssResponse` alongside tuned sitemap priorities for `/docs`, `/compare/*`, and `/blog/*`.
