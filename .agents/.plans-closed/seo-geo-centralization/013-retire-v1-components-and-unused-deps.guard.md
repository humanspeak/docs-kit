# Guard log — Plan 013 (`013-retire-v1-components-and-unused-deps`)

- **Plan:** `.agents/.plans/seo-geo-centralization/013-retire-v1-components-and-unused-deps.md`
- **Branch:** `feat/seo-geo-centralization`
- **Executor:** `gemini-4-neon` (`thought_level: "high"`, `providerReportedModel: "gemini-4-neon-high"`)
- **Planned at:** `1432451`

---

## 2026-12-14 16:15 — Checkpoint 1 (STOP / PLAN DEFECT)

- Executor (`docs-kit-plan-013-r1`) stopped cleanly in Step 1 before modifying any files after discovering two plan defects:
    1. `src/lib/styles/base.css` directly `@import`s `./theme.css` and `./prose.css` (and all 11 consumer sites import `@humanspeak/docs-kit/styles/base.css`, while V2 components + `prose-v2.css` rely on `theme.css` tokens). Deleting them would break CSS builds across all 11 sites.
    2. `src/lib/components/ui/dropdown-menu/dropdown-menu-content.svelte` transitively imports `./dropdown-menu-portal.svelte`, so retaining `ThemeToggle.svelte` requires 5 `.svelte` files (+ trimmed `index.ts`) and deletes 12 unused dropdown `.svelte` files (not 4 / 14).
- Guard verified both findings directly in `base.css:8-10` and `dropdown-menu-content.svelte:3` and escalated to operator.

## 2026-12-14 17:39 — PLAN AMENDED (operator-approved)

- Operator approved keeping `theme.css`, `prose.css`, and their `package.json` exports intact, keeping `ThemeToggle.svelte` + `shadcn.ts` + 5 required `ui/dropdown-menu/` `.svelte` files + trimmed `index.ts`, deleting all 11 verified zero-consumer V1 components + their exports, and deleting the 12 unused dropdown-menu `.svelte` files.
- Plan amended with dated `> Revision` note and committed prior to re-dispatch (`r2`).

## 2026-12-14 17:42 — Final checkpoint (PASS)

- **Snapshot commit:** `7c48540` (`refactor!: remove 11 unused V1 components and 12 dead dropdown-menu primitives`)
- **Scope audit (`git diff --stat 517622a..7c48540`):** 26 files changed (`1 insertion(+), 1458 deletions(-)`): 11 zero-consumer V1 components deleted, 12 unused `ui/dropdown-menu/*.svelte` files deleted, and 3 barrels (`src/lib/index.ts`, `src/lib/blog/index.ts`, `src/lib/components/ui/dropdown-menu/index.ts`) trimmed cleanly. Strictly inside the amended Plan 013 In-scope list.
- **Verification reproduced independently:**
    - `test -f src/lib/styles/theme.css && test -f src/lib/styles/prose.css && test -f src/lib/components/ThemeToggle.svelte && test -f src/lib/utils/shadcn.ts` → `RETAINED_FILES_OK`
    - `pnpm run check` → exit 0 (`svelte-check found 0 errors and 0 warnings`)
    - `pnpm run test` → exit 0 (`tests 141, pass 141, fail 0`)
    - `trunk check --no-progress` → exit 0 (`Checked 145 modified files`, `✔ No new issues`)
- **Spirit & fidelity check:**
    - All 11 verified zero-consumer V1 components and their re-exports removed while preserving `ThemeToggle`, `cn`, and every Wave 1–2 export (`ExampleDocLinkV2`, `ExamplePagerV2`, `NavLink`, `deriveDocsPagerItems`, `normalizeDocPath`, `serializeJsonLd`, `createHumanspeakOrg`, `escapeHtml`).
    - `ui/dropdown-menu/` retains exactly the 5 `.svelte` files required by `ThemeToggle` (`dropdown-menu`, `trigger`, `content`, `item`, `portal`) + trimmed `index.ts`.
    - `src/lib/styles/theme.css`, `src/lib/styles/prose.css`, `package.json`, and `pnpm-lock.yaml` untouched so `@humanspeak/docs-kit/styles/base.css` stays 100% functional for all 11 consumers.
- **Verdict:** **PASS**
