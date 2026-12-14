# Guard report — 001 tooling-ci-packaging-and-test-baseline

**Recommendation: PASS** — tooling baseline, recursive test discovery, packaging exports/peers, Trunk lint alignment, and `AGENTS.md` all verified green on snapshot `4f356c7`.
**Reviewed at** `4f356c7` · 2026-12-14 14:47 · **Plan planned at** `1432451`
**Batch integration** — committed on shared batch branch `feat/seo-geo-centralization` (`4f356c7`); PR deferred until batch close.

## Done criteria

| Criterion                                                                                                                 | Result | Evidence                                                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm run check` exits 0                                                                                                  | met    | Reproduced on `4f356c7`: `svelte-check found 0 errors and 0 warnings`                                                              |
| `pnpm run test` exits 0 and uses recursive glob covering `src/lib/**/*.test.mjs`                                          | met    | Reproduced on `4f356c7`: `package.json` `scripts.test` is `pnpm run build && node --test 'src/lib/**/*.test.mjs'`, 29/29 passed    |
| `pnpm run lint` exits 0                                                                                                   | met    | Reproduced on `4f356c7`: `scripts.lint` is `trunk check`, exit 0 (`✔ No issues`)                                                   |
| `trunk check` exits 0                                                                                                     | met    | Reproduced on `4f356c7`: `Checked 22 modified files`, `✔ No issues`                                                                |
| `src/lib/scripts/generate-sitemap-manifest.mjs` deleted and absent from `package.json` `exports`                          | met    | `test ! -f src/lib/scripts/generate-sitemap-manifest.mjs` passed; `'./scripts/generate-sitemap-manifest' in pkg.exports === false` |
| `package.json` marks `@humanspeak/svelte-markdown` `optional: false` and declares `@sentry/sveltekit` as an optional peer | met    | Verified via Node check: `sm_opt: false`, `sentry_peer: >=10.0.0`, `sentry_opt: true`                                              |
| `AGENTS.md` and `CLAUDE.md` exist at repo root                                                                            | met    | Created at repo root with verified commands, subpath layout, conventions, and documented tradeoffs                                 |
| No files outside the in-scope list are modified                                                                           | met    | `git diff --stat 6be66e1..4f356c7` touches only the 7 in-scope paths                                                               |
| Batch `README.md` status row for `001` updated to `DONE`                                                                  | met    | Updated by guard alongside this report                                                                                             |

## Spirit

The diff cleanly achieves Plan 001's intent: every subsequent plan's `*.test.mjs` files anywhere under `src/lib/` are now automatically discovered by `pnpm run test`, `pnpm run lint` matches Trunk (the repo's real lint authority), dead ESLint packages and the broken `./scripts/generate-sitemap-manifest` export are gone, peerDependencies reflect real static/dynamic imports, and `AGENTS.md` provides a clear single entry point for agents.

## Scope & conduct

- In-scope only? Yes — only `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.trunk/trunk.yaml`, `src/lib/scripts/generate-sitemap-manifest.mjs` (deleted), `AGENTS.md`, and `CLAUDE.md`.
- STOP conditions respected? Yes — the first run cleanly stopped at Step 2 when raw `prettier --check .` conflicted with Trunk and out-of-scope files, without improvising.
- Plan amendments during execution: 2026-12-14 (`6be66e1`) — updated Step 2 `"lint"`/`"lint:fix"` to `trunk check` / `trunk fmt && trunk check --fix` with operator approval.

## Residual risk / follow-ups

- `node --test 'src/lib/**/*.test.mjs'` was verified locally on Node 24.22.1; CI matrix runs Node 22 and 24 (Node 22+ supports recursive globs in `node --test`, will be verified in CI).
- `AGENTS.md` lists `node --test .github/scripts/*.test.mjs`; Plan 009 can clarify `RELEASE_UPDATER_TEST_TARGET=helper` if needed when touching `.github/` docs.
