# Plan 013: Retire zero-consumer V1 components, V1 stylesheets, unused dropdown-menu primitives, and V1 runtime deps

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Revision (2026-12-14, operator-approved):**
>
> - **Keep** `src/lib/styles/theme.css`, `src/lib/styles/prose.css`, and their `package.json` exports intact — `src/lib/styles/base.css` directly `@import`s both and all 11 consumer repos import `@humanspeak/docs-kit/styles/base.css` (and V2 components + `prose-v2.css` rely on `theme.css` tokens).
> - **Keep** `ThemeToggle.svelte`, `src/lib/utils/shadcn.ts`, `bits-ui`/`clsx`/`tailwind-merge`, and the **5** `ui/dropdown-menu/` `.svelte` files it actually uses (`dropdown-menu.svelte`, `dropdown-menu-trigger.svelte`, `dropdown-menu-content.svelte`, `dropdown-menu-item.svelte`, plus transitive `dropdown-menu-portal.svelte`) with a trimmed `ui/dropdown-menu/index.ts`, deleting the **12** unused dropdown-menu `.svelte` files (since `svelte-page` on `origin/main` still imports `ThemeToggle`).
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- src/lib/index.ts src/lib/blog/index.ts package.json`
> Check what Wave 1–2 plans changed in `src/lib/index.ts` and `package.json`, and preserve all Wave 1–2 additions (`ExampleDocLinkV2`, `ExamplePagerV2`, `./scripts/geo-seo`, etc.).

## Status

- **Priority**: P3
- **Effort**: M
- **Risk**: MED
- **Depends on**: 001-tooling-ci-packaging-and-test-baseline.md, 006-blog-social-cards-and-rss-fixes.md, 007-example-drawer-codeblocks-and-ui-perf.md, 010-docs-layout-faqs-pager-and-v2-chrome.md, 011-vite-preset-blog-mirrors-and-geo-verifier.md
- **Wave**: 3
- **Category**: tech-debt
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

A fleet-wide scan across all 11 Humanspeak `*.svelte.page` repos on `origin/main` confirmed that **0 consumers** import 11 of the 12 V1 components (`Admonition`, `BlogCard`, `BlogIndex`, `BlogLayout`, `BlogPost`, `DocsLayout`, `Example`, `Footer`, `Header`, `Sidebar`, `TableOfContents`), `styles/prose.css`, `styles/theme.css`, or `cn` (`src/lib/utils/shadcn.ts`). Only 1 consumer (`svelte-page/docs/src/lib/components/general/Header.svelte`) imports V1 `ThemeToggle`, which is the sole user of 4 of the 18 files in `src/lib/components/ui/dropdown-menu/` (the other 14 files are completely dead code). These dead V1 files accounted for over 35% of the files edited during the SvelteKit 3 migration (`1432451`) and pull 3 unused runtime dependencies (`bits-ui`, `clsx`, `tailwind-merge`) into every consumer.

## Current state

- **Verified zero-consumer V1 components (0 imports across all 11 repos on `origin/main`):**
    - `src/lib/components/Admonition.svelte`
    - `src/lib/components/BlogCard.svelte`
    - `src/lib/components/BlogIndex.svelte`
    - `src/lib/components/BlogLayout.svelte`
    - `src/lib/components/BlogPost.svelte`
    - `src/lib/components/DocsLayout.svelte`
    - `src/lib/components/Example.svelte`
    - `src/lib/components/Footer.svelte`
    - `src/lib/components/Header.svelte`
    - `src/lib/components/Sidebar.svelte`
    - `src/lib/components/TableOfContents.svelte`
- **Verified zero-consumer V1 styles & utils:**
    - `src/lib/styles/prose.css`, `src/lib/styles/theme.css`
    - `src/lib/utils/shadcn.ts` (only imported internally by `src/lib/components/ui/dropdown-menu/*`)
- **Single remaining V1 consumer:**
    - `svelte-page/docs/src/lib/components/general/Header.svelte` imports `ThemeToggle` from `@humanspeak/docs-kit`.
    - `src/lib/components/ThemeToggle.svelte` imports only 4 of 18 files under `src/lib/components/ui/dropdown-menu/`.
- **Runtime `dependencies` used ONLY by V1 `ThemeToggle` / `ui/dropdown-menu`:** `bits-ui`, `clsx`, `tailwind-merge`.
- **Internal demo routes:** Check `src/routes/+page.svelte` (if it imports any V1 component, update it to V2 or remove the V1 import so `pnpm run check` stays green).

## Commands you will need

| Purpose   | Command          | Expected on success |
| --------- | ---------------- | ------------------- |
| Install   | `pnpm install`   | exit 0              |
| Typecheck | `pnpm run check` | exit 0, 0 errors    |
| Build     | `pnpm run build` | exit 0              |
| Tests     | `pnpm run test`  | all tests pass      |
| Lint      | `trunk check`    | exit 0, 0 issues    |

## Scope

**In scope** (the only files you should modify):

- `src/lib/components/Admonition.svelte` (delete)
- `src/lib/components/BlogCard.svelte` (delete)
- `src/lib/components/BlogIndex.svelte` (delete)
- `src/lib/components/BlogLayout.svelte` (delete)
- `src/lib/components/BlogPost.svelte` (delete)
- `src/lib/components/DocsLayout.svelte` (delete)
- `src/lib/components/Example.svelte` (delete)
- `src/lib/components/Footer.svelte` (delete)
- `src/lib/components/Header.svelte` (delete)
- `src/lib/components/Sidebar.svelte` (delete)
- `src/lib/components/TableOfContents.svelte` (delete)
- `src/lib/components/ui/dropdown-menu/*` (delete the 12 unused `.svelte` files; keep `dropdown-menu.svelte`, `dropdown-menu-trigger.svelte`, `dropdown-menu-content.svelte`, `dropdown-menu-item.svelte`, `dropdown-menu-portal.svelte`, and trim `index.ts` to those 5 exports)
- `src/lib/index.ts`
- `src/lib/blog/index.ts`
- `src/routes/+page.svelte` (only if it references a deleted V1 component)

**Out of scope** (do NOT touch, even though they look related):

- `src/lib/styles/base.css`, `src/lib/styles/theme.css`, `src/lib/styles/prose.css`, `src/lib/styles/brutalist.css`, `src/lib/styles/fonts.css`, `src/lib/styles/prose-v2.css` (`base.css` imports `theme.css` and `prose.css` for all 11 consumers).
- `src/lib/components/ThemeToggle.svelte`, `src/lib/utils/shadcn.ts`, `package.json`, `pnpm-lock.yaml` (retained for `svelte-page`'s `ThemeToggle` usage and `base.css` exports).
- Any `*V2.svelte` component, `RootLayout.svelte`, `SeoHead.svelte`, `SeoH1.svelte`, `SeoContextProvider.svelte`, `BreadcrumbContextProvider.svelte`, `BreadcrumbJsonLd.svelte`, `BlogArticleJsonLd.svelte`, `DocHeroCard.svelte`, `DocSlugStrip.svelte`, `OG.svelte`.
- `README.md` — owned by Plan 014.

## Git workflow

- Branch: `advisor/013-retire-v1-components-and-unused-deps` (from post-Wave-2 `main`)
- Commit message: `refactor!: remove unused V1 components, V1 stylesheets, and dead dropdown-menu primitives` (mark breaking `!` for release notes).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Verify zero remaining internal or fleet references before deleting

Run a quick check across `src/` for any imports of the 11 V1 components, `prose.css`, `theme.css`, and check whether `ThemeToggle` is still imported in `../svelte-page` on `origin/main` (`git -C ../svelte-page grep -n "ThemeToggle" origin/main -- docs/src/ 2>/dev/null`).

- If `svelte-page` still imports `ThemeToggle` (not `ThemeToggleV2`): **keep** `ThemeToggle.svelte`, `utils/shadcn.ts`, the 4 dropdown-menu files it imports, and `bits-ui`/`clsx`/`tailwind-merge`, and delete the 11 zero-consumer V1 components + `prose.css`/`theme.css` + the 14 unused `ui/dropdown-menu/` files! (Or if the operator confirms `svelte-page` will be bumped to `ThemeToggleV2` in the same rollout, delete `ThemeToggle.svelte`, all of `ui/dropdown-menu/`, `utils/shadcn.ts`, and `bits-ui`/`clsx`/`tailwind-merge`.)

**Verify**: `grep -rn "from './\(Admonition\|BlogCard\|BlogIndex\|BlogLayout\|BlogPost\|DocsLayout\|Example\|Footer\|Header\|Sidebar\|TableOfContents\).svelte'" src/` → inspect all matches so none break unexpectedly.

### Step 2: Remove dead V1 components, exports, and unused dropdown primitives

1. Delete the 11 zero-consumer V1 `.svelte` files (`Admonition`, `BlogCard`, `BlogIndex`, `BlogLayout`, `BlogPost`, `DocsLayout`, `Example`, `Footer`, `Header`, `Sidebar`, `TableOfContents`). Do **NOT** delete `src/lib/styles/prose.css`, `src/lib/styles/theme.css`, `ThemeToggle.svelte`, or `src/lib/utils/shadcn.ts`.
2. Delete the 12 unused `src/lib/components/ui/dropdown-menu/*.svelte` files, keeping only the 5 files used by `ThemeToggle.svelte` (`dropdown-menu.svelte`, `dropdown-menu-trigger.svelte`, `dropdown-menu-content.svelte`, `dropdown-menu-item.svelte`, `dropdown-menu-portal.svelte`), and trim `src/lib/components/ui/dropdown-menu/index.ts` to export only those 5 components.
3. Remove the 11 deleted V1 component re-exports from `src/lib/index.ts` and `src/lib/blog/index.ts` (preserving `ThemeToggle` and all Wave 1–2 additions).
4. Update `src/routes/+page.svelte` only if it imported any deleted V1 component.

**Verify**:

- `pnpm run check` → exit 0, 0 errors
- `pnpm run test` → exit 0, all pass
- `trunk check` → exit 0, 0 issues

## Test plan

- **Red-first exemption note**: This plan is a dead-code/breaking-export retirement with no bug behavior to reproduce first; verification is the full typecheck (`pnpm run check`), package build + Node test suite (`pnpm run test`), and `trunk check`.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0
- [ ] `trunk check` exits 0
- [ ] All 11 zero-consumer V1 components (`Admonition`, `BlogCard`, `BlogIndex`, `BlogLayout`, `BlogPost`, `DocsLayout`, `Example`, `Footer`, `Header`, `Sidebar`, `TableOfContents`) are removed from disk and exports
- [ ] The 12 unused `ui/dropdown-menu/` `.svelte` files are removed, keeping the 5 files required by `ThemeToggle` (`dropdown-menu`, `trigger`, `content`, `item`, `portal`) + trimmed `index.ts`
- [ ] `src/lib/styles/theme.css`, `src/lib/styles/prose.css`, `ThemeToggle.svelte`, `src/lib/utils/shadcn.ts`, and `package.json` remain intact
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `013` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- Any V2 component (`*V2.svelte`) or test file imports one of the deleted V1 components unexpectedly.
- Removing `bits-ui`, `clsx`, or `tailwind-merge` breaks any remaining file in `src/`.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Tag the release containing this plan as a breaking CalVer/major note so consumers know V1 components were retired (all 10 library docs sites are already on V2; only `svelte-page`'s `Header.svelte` needs `ThemeToggle` → `ThemeToggleV2` if `ThemeToggle` is retired here).
