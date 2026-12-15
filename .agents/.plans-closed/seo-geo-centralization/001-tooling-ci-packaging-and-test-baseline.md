# Plan 001: Fix tooling, packaging metadata, test discovery globs, and add AGENTS.md

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- package.json pnpm-workspace.yaml .trunk/trunk.yaml src/lib/scripts/generate-sitemap-manifest.mjs AGENTS.md CLAUDE.md`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.
>
> **Important branch note**: Ensure your worktree branches from `origin/main` (`1432451`, tag `2026.10.1`), NOT a stale local `main` at `b67e272`. Verify with `git merge-base --is-ancestor 1432451 HEAD`.
>
> **Revision 2026-12-14**: Updated Step 2 `"lint"` / `"lint:fix"` scripts to `"trunk check"` and `"trunk fmt && trunk check --fix"` (matching `.husky/pre-commit` and `.trunk/trunk.yaml`), because raw `prettier --check .` conflicts with Trunk's Prettier version and flags out-of-scope `pnpm-lock.yaml`, `.agents/`, and `.svelte` files.

## Status

- **Priority**: P1
- **Effort**: S
- **Risk**: LOW
- **Depends on**: none
- **Wave**: 1
- **Category**: dx
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

`@humanspeak/docs-kit` currently has a broken `pnpm run lint` script (9 ESLint devDependencies with no `eslint.config.*`), a broken `./scripts/generate-sitemap-manifest` subpath export pointing to a nonexistent `.js` file (0 consumer imports), a `test` script glob that ignores `src/lib/hooks/`, `src/lib/server/`, `src/lib/utils/`, and `src/lib/actions/`, inaccurate `peerDependencies` (`@humanspeak/svelte-markdown` marked optional despite static re-export from `.`, `@sentry/sveltekit` absent from optional peers), 15 obsolete version pins in `pnpm-workspace.yaml`, and no `AGENTS.md` onboarding doc. Fixing this baseline first ensures every subsequent plan's tests are automatically discovered by `pnpm run test` and that packaging, lint, and tooling gates are honest.

## Current state

- `package.json` — scripts, exports, peers, and devDependencies:
    ```json
    // package.json:7-16
    "scripts": {
        "build": "svelte-kit sync && svelte-package",
        "check": "svelte-kit sync && svelte-check --tsconfig ./tsconfig.json",
        "test": "pnpm build && node --test src/lib/vite/*.test.mjs src/lib/components/*.test.mjs src/lib/scripts/*.test.mjs src/lib/mdsvex/*.test.mjs",
        "format": "prettier --write .",
        "lint": "prettier --check . && eslint .",
        "lint:fix": "npm run format && eslint . --fix",
        "prepublishOnly": "npm run build",
        "prepare": "npm run build && husky"
    },
    ```
    - `package.json:36-38` exports `"./scripts/generate-sitemap-manifest": { "default": "./dist/scripts/generate-sitemap-manifest.js" }` while `src/lib/scripts/generate-sitemap-manifest.mjs` compiles to `./dist/scripts/generate-sitemap-manifest.mjs`. Zero of the 11 Humanspeak consumer repos import this subpath.
    - `package.json:127-146` lists `@humanspeak/svelte-markdown` with `"optional": true` in `peerDependenciesMeta`, even though `src/lib/components/ExampleV2.svelte:33` statically imports it and `src/lib/index.ts:25` re-exports `ExampleV2`. `@sentry/sveltekit` is dynamically imported in `src/lib/hooks/sentry.ts:50` and only listed in `devDependencies` (`^11.9.0`), missing from `peerDependencies`.
    - `package.json:148-174` installs 9 ESLint packages (`@eslint/compat`, `@eslint/js`, `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`, `eslint`, `eslint-config-prettier`, `eslint-plugin-svelte`, `globals`, `typescript-eslint`) with no `eslint.config.*` file in the repo.
- `.trunk/trunk.yaml` — Trunk is the repo's lint/format authority (`prettier@3.9.6`, `git-diff-check`, `osv-scanner`, `grype`, `trufflehog`, `shellcheck`, `shfmt`, `svgo`, `checkov`, `yamllint`, `zizmor`). Lines 16 & 26 pin `node@22.16.0` (vs `volta.node: "24.16.0"` in `package.json`) and ignore `convex/_generated/**` (copy-pasted from another repo).
- `pnpm-workspace.yaml` — lines 4–22 contain 15 obsolete `minimumReleaseAgeExclude` pins (`@sentry/*@10.55.0`, `svelte@5.55.10`, `@humanspeak/svelte-markdown@1.5.3`, `@humanspeak/svelte-motion@0.5.4`).
- `src/lib/scripts/generate-sitemap-manifest.mjs` — legacy duplicate of `sitemapManifestPlugin` with a hidden regex rewrite of `src/routes/examples/+page.ts` and 0 consumer importers.
- Repo root has no `AGENTS.md` or `CLAUDE.md`.
- **Documented tradeoffs to preserve in `AGENTS.md`** (quoted from `README.md`):
    - `RootLayout.favicon` is the search/browser icon (`/favicon.png`); `Header`/`HeaderV2`/layout `favicon` prop is intentionally a legacy name for the visible SVG logo.
    - `BreadcrumbJsonLd` intentionally omits unlinked intermediate grouping ancestors and keeps the final current page.

## Commands you will need

| Purpose   | Command          | Expected on success |
| --------- | ---------------- | ------------------- |
| Install   | `pnpm install`   | exit 0              |
| Typecheck | `pnpm run check` | exit 0, 0 errors    |
| Build     | `pnpm run build` | exit 0              |
| Tests     | `pnpm run test`  | all tests pass      |
| Lint      | `trunk check`    | exit 0, 0 issues    |
| Format    | `trunk fmt`      | exit 0              |

## Scope

**In scope** (the only files you should modify):

- `package.json`
- `pnpm-lock.yaml` (only if removing unused ESLint devDependencies requires lockfile update)
- `pnpm-workspace.yaml`
- `.trunk/trunk.yaml`
- `src/lib/scripts/generate-sitemap-manifest.mjs` (delete)
- `AGENTS.md` (create)
- `CLAUDE.md` (create — short pointer to `AGENTS.md`)

**Out of scope** (do NOT touch, even though they look related):

- `.github/workflows/*` — owned by Plan 009 (`009-github-actions-centralization-and-plan-pruning.md`).
- `README.md` — owned by Plan 014 (`014-comprehensive-readme-and-subpath-docs.md`).
- Any file under `src/lib/components/`, `src/lib/hooks/`, `src/lib/server/`, `src/lib/vite/`, `src/lib/mdsvex/`, or `src/lib/utils/`.

## Git workflow

- Branch: `advisor/001-tooling-ci-packaging-baseline` (from `origin/main` `1432451`)
- Commit per logical unit; conventional commits matching `git log` (e.g. `chore(deps): align peer dependencies and prune dead tooling`, `docs: add AGENTS.md with commands and conventions`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Verify the current failures against baseline

Confirm that `package.json` currently points to a missing build artifact and that `pnpm run lint` fails due to missing ESLint config.

**Verify**:

- `pnpm run build && test ! -f dist/scripts/generate-sitemap-manifest.js && test -f dist/scripts/generate-sitemap-manifest.mjs` → exit 0 (confirms export target mismatch)
- `pnpm run lint` → exits non-zero (confirms ESLint fails without config)

### Step 2: Update `package.json` scripts, exports, peers, and dead ESLint devDependencies

In `package.json`:

1. Change `"test"` to:
   `"test": "pnpm run build && node --test 'src/lib/**/*.test.mjs'"`
   (or `"pnpm run build && node --test $(find src/lib -name '*.test.mjs' | sort)"` if Node 22 on CI needs non-glob expansion — test with `node --test 'src/lib/**/*.test.mjs'` on Node 22/24; Node 22+ supports recursive globs when quoted or via `--test` globbing; verify it runs all 7 existing `*.test.mjs` files!).
2. Standardize all script calls on `pnpm run` (replace `npm run format` and `npm run build` in `lint:fix`, `prepublishOnly`, `prepare`).
3. Because `.trunk/trunk.yaml` and `.husky/pre-commit` are the repo's lint authority and no `eslint.config.*` exists, remove the 9 dead ESLint devDependencies (`@eslint/compat`, `@eslint/js`, `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`, `eslint`, `eslint-config-prettier`, `eslint-plugin-svelte`, `globals`, `typescript-eslint`) and change `"lint"` to `"trunk check"` and `"lint:fix"` to `"trunk fmt && trunk check --fix"`.
4. Remove the broken `"./scripts/generate-sitemap-manifest"` export block from `package.json` `exports`, and delete `src/lib/scripts/generate-sitemap-manifest.mjs`.
5. In `peerDependencies` / `peerDependenciesMeta`:
    - Set `"@humanspeak/svelte-markdown": { "optional": false }` (since `ExampleV2` statically imports it from the root barrel).
    - Add `"@sentry/sveltekit": ">=10.0.0"` to `peerDependencies` with `"@sentry/sveltekit": { "optional": true }` in `peerDependenciesMeta`.

Run `pnpm install` to refresh `pnpm-lock.yaml`.

**Verify**:

- `pnpm run check` → exit 0, 0 errors
- `pnpm run test` → exit 0, executes all 7 existing test files under `src/lib/`
- `pnpm run lint` → exit 0

### Step 3: Clean `pnpm-workspace.yaml` and `.trunk/trunk.yaml`

1. In `pnpm-workspace.yaml`, remove the 15 obsolete `minimumReleaseAgeExclude` entries (`@sentry/*@10.55.0`, `@sentry-internal/*@10.55.0`, `svelte@5.55.10`, `@humanspeak/svelte-markdown@1.5.3`, `@humanspeak/svelte-motion@0.5.4`). Keep `'@humanspeak/*'`, `'@humanspeak/svelte-satori-fix@0.0.6'` only if needed (note `'@humanspeak/*'` already covers `@humanspeak/svelte-satori-fix`), and `'@lucide/svelte@1.17.0'` if still matching `package.json`. Run `pnpm install --frozen-lockfile` to confirm resolution succeeds cleanly.
2. In `.trunk/trunk.yaml`:
    - Remove the unused `convex/_generated/**` ignore path.
    - Update `node@22.16.0` under `runtimes.enabled` to `node@24.16.0` (matching `volta.node` in `package.json`) if Trunk supports it; if Trunk rejects `24.16.0`, keep the latest Node 24 version supported by `trunk check` (or leave `node@22.16.0` and note why).

**Verify**: `trunk check` → exit 0, 0 issues

### Step 4: Create `AGENTS.md` and `CLAUDE.md`

Create `AGENTS.md` at the repo root containing:

1. Package purpose (`@humanspeak/docs-kit`, Svelte 5 + SvelteKit 3 + Vite 8 + TypeScript 6 shared docs library for the 11 Humanspeak `*.svelte.page` repos).
2. Exact verification commands (`pnpm run check`, `pnpm run build`, `pnpm run test`, `trunk check`, `trunk fmt`, plus `node --test .github/scripts/*.test.mjs` and `python3 -m unittest discover -s .github/release-workflows -p '*test.py'`).
3. Subpath directory layout (`src/lib/components/`, `hooks/`, `server/`, `vite/`, `mdsvex/`, `scripts/`, `blog/`, `actions/`, `utils/`, `styles/`).
4. Conventions: Svelte 5 runes (`$props`, `$state`, `$derived`, `$effect` with `untrack` to prevent self-cycles), SvelteKit 3 (`$app/state`, `@sveltejs/kit/hooks`), Node built-in `node:test` + `node:assert/strict` tests importing compiled `dist/` outputs, Trunk as lint/format authority, conventional commits.
5. Decided tradeoffs (copied accurately from `README.md`):
    - `RootLayout.favicon` = search favicon (`/favicon.png`), whereas `Header`/`HeaderV2`/layout `favicon` prop is intentionally a legacy name for the visible SVG logo.
    - `BreadcrumbJsonLd` intentionally omits unlinked intermediate ancestors and preserves the final current page.
    - Vite plugin ordering (`sitemapManifestPlugin`, `docMirrorsPlugin`, `exampleMirrorsPlugin` must run before `llmsPlugin`, which must run before `llmsFullPlugin`).
    - `.github/release-workflows/` is the shared release-safety source synced to consumer repos via `sync.py`.

Create `CLAUDE.md` with a concise 3-line pointer referencing `AGENTS.md` (matching consumer repo convention).

**Verify**: `trunk fmt && trunk check && pnpm run check && pnpm run test` → all exit 0

## Test plan

- **Red-first exemption note**: This plan fixes packaging metadata, test discovery globs, and static tooling configuration rather than a runtime code path; Step 1 verifies the two concrete baseline failures (`dist/scripts/generate-sitemap-manifest.js` missing and `pnpm run lint` failing) before applying fixes.
- Verification: `pnpm run test` runs all existing `*.test.mjs` files via the widened glob, `pnpm run check` and `trunk check` exit 0, and `pnpm install --frozen-lockfile` succeeds after cleaning `pnpm-workspace.yaml`.

## Done criteria

- [ ] `pnpm run check` exits 0
- [ ] `pnpm run test` exits 0 and uses a recursive glob covering all `src/lib/**/*.test.mjs`
- [ ] `pnpm run lint` exits 0
- [ ] `trunk check` exits 0
- [ ] `src/lib/scripts/generate-sitemap-manifest.mjs` is deleted and absent from `package.json` `exports`
- [ ] `package.json` marks `@humanspeak/svelte-markdown` `optional: false` and declares `@sentry/sveltekit` as an optional peer
- [ ] `AGENTS.md` and `CLAUDE.md` exist at repo root
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `001` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- `git merge-base --is-ancestor 1432451 HEAD` fails (worktree is based on stale local `main`).
- Removing any `minimumReleaseAgeExclude` entry causes `pnpm install` to fail due to `minimumReleaseAge: 2880`.
- `node --test 'src/lib/**/*.test.mjs'` fails to discover all 7 existing test files on Node 22/24.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Whenever a new `*.test.mjs` file is added anywhere under `src/lib/`, `pnpm run test` will now automatically discover and run it.
- Note that `eslint-disable-next-line` comments in `src/lib/` can remain harmlessly for consumers running ESLint on imported `.svelte` files, or be revisited if ESLint is ever re-introduced.
- `.github/workflows/run-tests.yml` (duplicate `pnpm run build`) is intentionally left for Plan 009 to avoid file collisions in Wave 1.
