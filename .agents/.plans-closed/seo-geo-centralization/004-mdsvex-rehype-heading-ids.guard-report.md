# Guard report — 004 mdsvex-rehype-heading-ids

**Recommendation: PASS** — `rehypeHeadingIds`, `docsKitRehypePlugins`, shared `slugifyHeading()`, pre-existing ID deduplication in `extractHeadings()`, and 10 new tests all verified green on snapshot `230ed47`.
**Reviewed at** `230ed47` · 2026-12-14 15:08 · **Plan planned at** `1432451`
**Batch integration** — committed on shared batch branch `feat/seo-geo-centralization` (`230ed47`); PR deferred until batch close.

## Done criteria

| Criterion                                                                                         | Result | Evidence                                                              |
| ------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------- |
| `pnpm run check` exits 0                                                                          | met    | Reproduced on `230ed47`: `svelte-check found 0 errors and 0 warnings` |
| `pnpm run test` exits 0                                                                           | met    | Reproduced on `230ed47`: 63/63 tests pass                             |
| `node --test src/lib/mdsvex/heading-ids.test.mjs src/lib/utils/headings.test.mjs` exits 0         | met    | Reproduced via `pnpm run test` on `230ed47`: all 10 new tests pass    |
| `trunk check` exits 0                                                                             | met    | Reproduced on `230ed47`: `✔ No new issues`                            |
| `dist/mdsvex/index.d.ts` exports `rehypeHeadingIds`, `rehypeKeepCase`, and `docsKitRehypePlugins` | met    | Verified directly in `dist/mdsvex/index.d.ts`                         |
| No files outside the in-scope list are modified                                                   | met    | `git diff --stat 7c0864c..230ed47` touches only the 4 in-scope files  |
| Batch `README.md` status row for `004` updated to `DONE`                                          | met    | Updated by guard alongside this report                                |

## Spirit

The diff cleanly delivers build-time SSR heading anchors across all `docs-kit` consumers via `rehypeHeadingIds` and `docsKitRehypePlugins`, while fixing the pre-existing ID collision bug in `extractHeadings()` and sharing `slugifyHeading()` so build-time IDs and runtime TOC extraction stay in guaranteed parity.

## Scope & conduct

- In-scope only? Yes — 2 modified + 2 created files strictly within scope.
- STOP conditions respected? Yes — Step 1 red test failed (`'usage' !== 'usage-1'`) before the fix and flipped green after.
- Plan amendments during execution: none.

## Residual risk / follow-ups

- None; consumers can adopt `rehypePlugins: [...docsKitRehypePlugins]` on tag rollout and remove bespoke local `rehypeHeadingIds` implementations.
