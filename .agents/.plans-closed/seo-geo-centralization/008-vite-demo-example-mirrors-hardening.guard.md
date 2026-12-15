# Guard log — Plan 008 (`008-vite-demo-example-mirrors-hardening`)

- **Plan:** `.agents/.plans/seo-geo-centralization/008-vite-demo-example-mirrors-hardening.md`
- **Branch:** `feat/seo-geo-centralization`
- **Executor:** `gemini-4-neon` (`thought_level: "high"`, `providerReportedModel: "gemini-4-neon-high"`)
- **Planned at:** `1432451`

---

## 2026-12-14 15:39 — Final checkpoint (PASS)

- **Snapshot commit:** `00a93ca` (`refactor(vite): harden and decompose demo-manifest and example-mirrors with tests`)
- **Scope audit (`git diff --stat 883efcd..00a93ca`):** 7 files changed (`src/lib/vite/demo-manifest.ts`, `src/lib/vite/demo-strip.ts`, `src/lib/vite/demo-codegen.ts`, `src/lib/vite/demo-manifest.test.mjs`, `src/lib/vite/example-mirrors.ts`, `src/lib/vite/svelte-source-parser.ts`, `src/lib/vite/example-mirrors.test.mjs`). Strictly inside the plan's in-scope list; `src/lib/vite/index.ts` untouched so internal helper modules are not leaked publicly.
- **Verification reproduced independently:**
    - `pnpm run check` → exit 0 (`svelte-check found 0 errors and 0 warnings`)
    - `pnpm run test` → exit 0 (`tests 108, pass 108, fail 0`, including all 7 `demo-manifest.test.mjs` and 7 `example-mirrors.test.mjs` tests)
    - `trunk check` → exit 0 (`Checked 92 modified files`, `✔ No new issues`)
- **Spirit & fidelity check:**
    - `demo-strip.ts`: removed dead `sameTagSelfCloseRe`, returned `closes.index` directly in `findMatchingClose`, and computed `closeEnd` from `source.indexOf('>', closeStart) + 1` so whitespace closing tags (`</div >`) strip cleanly.
    - `demo-codegen.ts`: uses `JSON.stringify(...)` for all keys/import paths and interpolates normalized `${options.virtualPrefix}*` in `demo-virtual.d.ts`.
    - `demo-manifest.ts`: delegates stripping + codegen, caches Prettier at module level, caches highlighted entries by SHA-256 content hash, deduplicates concurrent `buildStart()` via `globalThis` promise map (evicting on `.finally()`), skips under `VITEST=true` unless `runInVitest: true`, and serializes watcher regenerations with error logging.
    - `svelte-source-parser.ts`: `parseSnippets` tracks `{#snippet` / `{/snippet}` nesting depth; `decodeStringBody` uses a single-pass escape replacer so `\\n` decodes to literal `\n`.
    - `example-mirrors.ts`: delegates parsing to `svelte-source-parser.ts`, enforces `isInsideDir(entryAbs, demoAbs)` failing closed on `sample.key` traversal, writes-first + prunes stale `.md` files instead of `rm(outputAbs)`, deduplicates concurrent `buildStart()`, skips under `VITEST=true` unless opted in, and serializes watcher regenerations with error logging.
- **Verdict:** **PASS**
