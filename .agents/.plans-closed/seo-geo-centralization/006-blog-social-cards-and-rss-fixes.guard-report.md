# Guard report — 006 blog-social-cards-and-rss-fixes

**Recommendation: PASS** — generic `BlogIndexV2` defaults, UTC `formatBlogDate`, `BlogPostV2` `enhanceCodeBlocks`/cleanup, RSS XML escaping, Satori HTML escaping + `ogSlug` path containment + `fileURLToPath`, and 13 new unit/SSR tests all verified green on snapshot `81f2853`.
**Reviewed at** `81f2853` · 2026-12-14 15:25 · **Plan planned at** `1432451`
**Batch integration** — committed on shared batch branch `feat/seo-geo-centralization` (`81f2853`); PR deferred until batch close.

## Done criteria

| Criterion                                                                                          | Result | Evidence                                                              |
| -------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------- |
| `pnpm run check` exits 0                                                                           | met    | Reproduced on `81f2853`: `svelte-check found 0 errors and 0 warnings` |
| `pnpm run test` exits 0                                                                            | met    | Reproduced on `81f2853`: 90/90 tests pass                             |
| `node --test src/lib/utils/blog-rss.test.mjs src/lib/scripts/social-cards.test.mjs` exits 0        | met    | Reproduced via `pnpm run test` on `81f2853`: all 13 new tests pass    |
| `trunk check` exits 0                                                                              | met    | Reproduced on `81f2853`: `✔ No new issues`                            |
| `grep -rn "agents · streaming · xss" src/lib/components/BlogIndexV2.svelte` returns no matches     | met    | Reproduced on `81f2853`: `NO_HARDCODED_COPY_OK`                       |
| `grep -rn "import.meta.url).pathname" src/lib/scripts/generate-social-cards.ts` returns no matches | met    | Reproduced on `81f2853`: `NO_URL_PATHNAME_OK`                         |
| No files outside the in-scope list are modified                                                    | met    | `git diff --stat 98b57e8..81f2853` touches only the 10 in-scope files |
| Batch `README.md` status row for `006` updated to `DONE`                                           | met    | Updated by guard alongside this report                                |

## Spirit

The diff eliminates every blog, RSS, and social-card defect in scope: `BlogIndexV2` now derives topics from each site's actual tags with neutral defaults, blog dates render deterministically in UTC across SSR and client, `BlogPostV2` wires `enhanceCodeBlocks` and sets/cleans up `ogType`/`markdownHref`, RSS feeds normalize and XML-escape all URLs, and `generate-social-cards.ts` safely renders HTML-containing feature strings in Satori with `ogSlug` containment and per-file blog frontmatter error isolation.

## Scope & conduct

- In-scope only? Yes — 8 modified + 2 created files strictly within scope.
- STOP conditions respected? Yes — Step 1 red tests failed against baseline before fixes; STOP condition #3 (preserving existing card pixel layout) respected.
- Plan amendments during execution: none.

## Residual risk / follow-ups

- `svelte-markdown` can pass explicit `subtitle` / `topics` props to `BlogIndexV2` on rollout if it wants to keep its specialized copy.
