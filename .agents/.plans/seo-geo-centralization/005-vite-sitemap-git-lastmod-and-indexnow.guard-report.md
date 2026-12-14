# Guard report — 005 vite-sitemap-git-lastmod-and-indexnow

**Recommendation: PASS** — git-history `<lastmod>`, `(group)` route stripping, IndexNow deploy gating/key validation/timeouts/network error handling, write-first stale pruning in `docMirrorsPlugin`, temp-dir cleanup, and 14 new tests all verified green on snapshot `8b0a41f`.
**Reviewed at** `8b0a41f` · 2026-12-14 15:17 · **Plan planned at** `1432451`
**Batch integration** — committed on shared batch branch `feat/seo-geo-centralization` (`8b0a41f`); PR deferred until batch close.

## Done criteria

| Criterion                                                                                                                                        | Result | Evidence                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------- |
| `pnpm run check` exits 0                                                                                                                         | met    | Reproduced on `8b0a41f`: `svelte-check found 0 errors and 0 warnings`                                            |
| `pnpm run test` exits 0                                                                                                                          | met    | Reproduced on `8b0a41f`: 77/77 tests pass                                                                        |
| Targeted Vite tests exit 0                                                                                                                       | met    | Reproduced via `pnpm run test` on `8b0a41f`: all 26 Vite tests pass                                              |
| `trunk check` exits 0                                                                                                                            | met    | Reproduced on `8b0a41f`: `✔ No new issues`                                                                       |
| `sitemapManifestPlugin` uses git commit dates (with `mtime` fallback) and strips `(group)` routes                                                | met    | Verified in `sitemap-manifest.ts:109-180` and real temporary git-repo tests in `sitemap-manifest.test.mjs`       |
| `indexNowPlugin` never submits on local builds unless opted in, validates `key`, uses timeout, and honors `failOnError: false` on network errors | met    | Verified in `indexnow.ts:86-250` and `indexnow.test.mjs`                                                         |
| `docMirrorsPlugin` prunes stale files without `rm -rf` races                                                                                     | met    | Verified in `doc-mirrors.ts` (`pruneStaleMirrors` + `globalThis` build deduplication) and `doc-mirrors.test.mjs` |
| No files outside the in-scope list are modified                                                                                                  | met    | `git diff --stat fcf2db9..8b0a41f` touches only the 7 in-scope files                                             |
| Batch `README.md` status row for `005` updated to `DONE`                                                                                         | met    | Updated by guard alongside this report                                                                           |

## Spirit

The diff completely resolves the CI deploy-date `<lastmod>` poisoning across all 11 sites using a single batched `git log` pass (including symlink-safe `realpath` and dirty/untracked `git status --porcelain -z` fallbacks), eliminates accidental local/PR IndexNow pings and network-error hangs, and removes `rm -rf` build races in `docMirrorsPlugin`.

## Scope & conduct

- In-scope only? Yes — 5 modified + 2 created files strictly within scope.
- STOP conditions respected? Yes — Step 1 red tests failed against baseline before fixes and passed after.
- Plan amendments during execution: none.

## Residual risk / follow-ups

- Consumer CI/Cloudflare Pages builds should checkout full git history (`fetch-depth: 0`) to maximize historical `<lastmod>` precision; shallow clones gracefully fall back to `mtime`.
- `sitemapManifestPlugin` retains `blogDir` default `'src/content/blog'` for backward compatibility; Plan 011's `docsKitVitePlugins` preset defaults `blogDir: false` for route-based blogs.
