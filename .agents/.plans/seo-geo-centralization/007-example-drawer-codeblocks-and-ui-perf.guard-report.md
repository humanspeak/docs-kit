# Guard report — 007 example-drawer-codeblocks-and-ui-perf

**Recommendation: PASS** — deferred `ExampleV2`/`CodeReferenceV2` loading + `inert` drawer + retry, `enhanceCodeBlocks` UTF-8 decoding & full cleanup, `Admonition*` deep Lucide imports, `TableOfContentsV2` scroll/rAF fix, `fetchGitHubStats` timeout/validation, and 4 new tests all verified green on snapshot `6da2af0`.
**Reviewed at** `6da2af0` · 2026-12-14 15:31 · **Plan planned at** `1432451`
**Batch integration** — committed on shared batch branch `feat/seo-geo-centralization` (`6da2af0`); PR deferred until batch close.

## Done criteria

| Criterion                                                                                                      | Result | Evidence                                                              |
| -------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------- |
| `pnpm run check` exits 0                                                                                       | met    | Reproduced on `6da2af0`: `svelte-check found 0 errors and 0 warnings` |
| `pnpm run test` exits 0                                                                                        | met    | Reproduced on `6da2af0`: 94/94 tests pass                             |
| `node --test src/lib/actions/enhance-code-blocks.test.mjs src/lib/scripts/fetch-github-stats.test.mjs` exits 0 | met    | Reproduced via `pnpm run test` on `6da2af0`: all 4 new tests pass     |
| `trunk check` exits 0                                                                                          | met    | Reproduced on `6da2af0`: `✔ No new issues`                            |
| `grep -rn "from '@lucide/svelte'" src/lib/components/Admonition*.svelte` returns no matches                    | met    | Reproduced on `6da2af0`: `NO_BARREL_IMPORTS_OK`                       |
| `grep -rn "inert={!codeOpen}" src/lib/components/ExampleV2.svelte` returns a match                             | met    | Matched at `src/lib/components/ExampleV2.svelte:357`                  |
| No files outside the in-scope list are modified                                                                | met    | `git diff --stat 5d694e7..6da2af0` touches only the 9 in-scope files  |
| Batch `README.md` status row for `007` updated to `DONE`                                                       | met    | Updated by guard alongside this report                                |

## Spirit

The diff fixes every UI correctness and performance issue targeted by Plan 007: collapsed example drawers no longer download split demo chunks eagerly or expose hidden Copy buttons to keyboard focus, `preload={false}` loads cleanly with retry support, copy actions await `clipboard.writeText` before playing confirmation feedback, `enhanceCodeBlocks` preserves multi-byte UTF-8 and disposes all listeners/timers/rAF handles, `Admonition*` uses deep icon imports, `TableOfContentsV2` scrolls inner containers properly, and `fetchGitHubStats` validates numeric star counts with a 10s timeout.

## Scope & conduct

- In-scope only? Yes — 7 modified + 2 created files strictly within scope.
- STOP conditions respected? Yes — Step 1 red tests failed against baseline before fixes and passed after.
- Plan amendments during execution: none.

## Residual risk / follow-ups

- `docs-kit` has no browser E2E runner, so interactive drawer focus/height transitions and TOC scrolling were verified by static typing (`svelte-check`) and code audit rather than live DOM execution.
