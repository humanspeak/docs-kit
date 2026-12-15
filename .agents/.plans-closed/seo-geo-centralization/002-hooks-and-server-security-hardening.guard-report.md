# Guard report — 002 hooks-and-server-security-hardening

**Recommendation: PASS** — CSP allowlist replacement, immutable-header safety, Sentry PII default, HEAD tarball stats + non-poisoning cache/single-flight, `fetchOtherProjects` cache/timeout cleanup, and 10 new unit tests all verified green on snapshot `049f02c`.
**Reviewed at** `049f02c` · 2026-12-14 14:54 · **Plan planned at** `1432451`
**Batch integration** — committed on shared batch branch `feat/seo-geo-centralization` (`049f02c`); PR deferred until batch close.

## Done criteria

| Criterion                                                                                                                                       | Result | Evidence                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------- |
| `pnpm run check` exits 0                                                                                                                        | met    | Reproduced on `049f02c`: `svelte-check found 0 errors and 0 warnings` |
| `pnpm run build && node --test src/lib/hooks/hooks.test.mjs src/lib/server/server.test.mjs src/lib/utils/fetch-other-projects.test.mjs` exits 0 | met    | Reproduced via `pnpm run test` on `049f02c`: all 10 new tests pass    |
| `pnpm run test` exits 0                                                                                                                         | met    | Reproduced on `049f02c`: 39/39 tests pass                             |
| `trunk check` exits 0                                                                                                                           | met    | Reproduced on `049f02c`: `Checked 32 modified files`, `✔ No issues`   |
| `grep -rn "INLINE_SCRIPT_REGEX" src/lib/hooks/` returns no matches                                                                              | met    | Reproduced on `049f02c`: `NO_INLINE_SCRIPT_REGEX_OK`                  |
| `grep -rn "sendDefaultPii ?? true" src/lib/hooks/` returns no matches                                                                           | met    | Reproduced on `049f02c`: `NO_DEFAULT_PII_OK`                          |
| No files outside the in-scope list are modified                                                                                                 | met    | `git diff --stat 6c1d26d..049f02c` touches only the 9 in-scope files  |
| Batch `README.md` status row for `002` updated to `DONE`                                                                                        | met    | Updated by guard alongside this report                                |

## Spirit

The diff completely delivers Plan 002's security and reliability intent: arbitrary inline scripts are no longer auto-whitelisted in CSP (and streaming is preserved via `response.body` pass-through), `security-headers.ts` clones headers safely, Sentry defaults to `sendDefaultPii: false`, `fetchPackageStats` uses `HEAD` with non-poisoning fallback caching and single-flight coalescing, and `fetchOtherProjects` clears its timeout in `finally` with a 1-hour in-memory TTL cache. Every test exercises real defect scenarios with substantive assertions.

## Scope & conduct

- In-scope only? Yes — 6 modified + 3 created files strictly within scope.
- STOP conditions respected? Yes — no STOP conditions triggered; Step 1 red tests failed for the expected baseline reasons before the fixes.
- Plan amendments during execution: none.

## Residual risk / follow-ups

- `JsonLdCspOptions` is currently exported from `src/lib/hooks/json-ld-csp.ts` and referenced via `DocsKitHandleOptions['csp']`; Plan 012 (which owns `src/lib/hooks/index.ts`) can re-export `type JsonLdCspOptions` from the hooks barrel if desired.
- `hooks.test.mjs` uses SvelteKit 3's internal `with_request_store` to exercise `sequence()` in isolation outside a running SvelteKit server.
