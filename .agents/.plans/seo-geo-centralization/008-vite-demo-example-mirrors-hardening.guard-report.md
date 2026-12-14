# Guard Report — Plan 008: Harden and Decompose `demo-manifest.ts` & `example-mirrors.ts`

- **Verdict:** **PASS**
- **Plan:** `.agents/.plans/seo-geo-centralization/008-vite-demo-example-mirrors-hardening.md`
- **Branch:** `feat/seo-geo-centralization`
- **Reviewed range:** `883efcd..00a93ca`
- **Executor:** `gemini-4-neon` (`thought_level: "high"`)
- **Reviewed at:** 2026-12-14 15:39

## Done Criteria Verification

| Criterion                                                                              | Status | Evidence                                                                                        |
| -------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------- |
| `pnpm run check` exits 0                                                               | PASS   | `svelte-check found 0 errors and 0 warnings`                                                    |
| `pnpm run test` exits 0                                                                | PASS   | `tests 108, pass 108, fail 0`                                                                   |
| `demo-manifest.test.mjs` & `example-mirrors.test.mjs` pass                             | PASS   | 14/14 targeted tests pass inside `pnpm run test`                                                |
| `trunk check` exits 0                                                                  | PASS   | `Checked 92 modified files`, `✔ No new issues`                                                  |
| `demo-manifest.ts` delegates to `demo-strip.ts` & `demo-codegen.ts`                    | PASS   | Verified imports and extraction; internal modules not exported from `src/lib/vite/index.ts`     |
| `example-mirrors.ts` delegates to `svelte-source-parser.ts` and rejects path traversal | PASS   | Verified `isInsideDir(entryAbs, demoAbs)` fail-closed check in `resolveSampleFiles` + unit test |
| No files outside in-scope list modified                                                | PASS   | `git diff --stat 883efcd..00a93ca` lists exactly the 7 in-scope files                           |
| `README.md` status row `008` updated to `DONE`                                         | PASS   | Updated by guard alongside this report                                                          |

## Summary

Both god modules were cleanly decomposed into pure, well-tested helper modules (`demo-strip.ts`, `demo-codegen.ts`, `svelte-source-parser.ts`), all five targeted bugs (`virtualPrefix` in `.d.ts`, `</div >` close-tag offset, `sample.key` path traversal, nested `{#snippet}`, and `\\n` unescaping) are fixed with regression tests, and both plugins now deduplicate concurrent client/SSR `buildStart` calls and respect the `VITEST` guard.
