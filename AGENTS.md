# AGENTS.md

Guidance for AI coding agents and contributors working in `@humanspeak/docs-kit`.

## Package Purpose

`@humanspeak/docs-kit` is the shared documentation infrastructure library for the 11 Humanspeak `*.svelte.page` documentation sites. It is built on **Svelte 5**, **SvelteKit 3**, **Vite 8**, **TypeScript 6**, and **pnpm 12** (`volta.node: 24.16.0`).

It provides shared layouts, components, SEO/structured-data helpers, SvelteKit hooks, server utilities, Vite build plugins, mdsvex plugins, blog helpers, stylesheets, scripts, and shared release-safety workflows.

## Verification Commands

Run these from the repository root:

```bash
# Typecheck and Svelte diagnostics
pnpm run check

# Build distributable library output into dist/
pnpm run build

# Build and run all unit/SSR tests under src/lib/**/*.test.mjs
pnpm run test

# Lint and format (Trunk is the lint/format authority)
trunk fmt
trunk check
pnpm run lint       # alias for: trunk check
pnpm run lint:fix   # alias for: trunk fmt && trunk check --fix

# Release helper tests (Node)
node --test .github/scripts/*.test.mjs

# Release workflow sync tests (Python)
python3 -m unittest discover -s .github/release-workflows -p '*test.py'
```

## Directory Layout & Subpath Exports

Public package entry points are built from `src/lib/` into `dist/` by `svelte-package` (see `exports` in `package.json`):

```text
src/lib/
├── index.ts          # Root barrel ('.'): components, contexts, types, core utilities
├── config.ts         # DocsKitConfig type
├── components/       # Svelte 5 UI, layout, SEO, breadcrumb, compare, and brutalist components
├── hooks/            # './hooks' — SvelteKit server/client hooks (e.g., Sentry)
├── server/           # './server' — server-only helpers (sitemap, package stats)
├── vite/             # './vite' — Vite plugins (sitemap, doc/example/compare mirrors, llms, IndexNow, social cards)
├── mdsvex/           # './mdsvex' — mdsvex/rehype plugins (e.g., rehypeKeepCase)
├── scripts/          # './scripts/fetch-github-stats', './scripts/generate-social-cards', './scripts/favicon'
├── blog/             # './blog' — blog layouts, components, and helpers
├── actions/          # './actions' — Svelte actions (e.g., enhanceCodeBlocks)
├── utils/            # Shared utilities (headings, nav, compare helpers, keep-case, cn)
├── styles/           # './styles/*.css' — base, brutalist, fonts, prose, prose-v2, theme stylesheets
├── contexts/         # Svelte context helpers (breadcrumb, seo)
├── types/            # Shared TypeScript interfaces
├── fonts/            # './fonts/*' — bundled font assets
└── assets/           # './assets/*' — shared static assets
```

## Coding Conventions

- **Svelte 5 runes**: Use `$props()`, `$state()`, `$derived()`, and `$effect()`. Wrap non-tracking reads/writes inside `$effect` with `untrack(...)` when needed to prevent self-triggering reactive cycles.
- **SvelteKit 3**: Use `$app/state` (not deprecated `$app/stores`) and `@sveltejs/kit/hooks`.
- **Tests**: Use Node's built-in `node:test` and `node:assert/strict` in `*.test.mjs` files under `src/lib/`. Tests import compiled outputs from `dist/`, which is why `pnpm run test` runs `pnpm run build` first and discovers all `src/lib/**/*.test.mjs` files recursively.
- **Linting & formatting**: Trunk (`.trunk/trunk.yaml`) is the sole lint and formatting authority (also enforced by `.husky/pre-commit`). Always use `trunk fmt` and `trunk check` (or `pnpm run lint` / `pnpm run lint:fix`) rather than invoking raw `prettier` directly.
- **Commits**: Use [Conventional Commits](https://www.conventionalcommits.org/) matching `git log` (e.g., `feat(vite): ...`, `fix(seo): ...`, `chore(deps): ...`, `docs: ...`).

## Decided Tradeoffs (Do Not Revert)

- **Favicons vs. visible logos (`README.md`)**:
    - `RootLayout.favicon` is the browser/search icon and defaults to `/favicon.png` (a stable, square public PNG at `static/favicon.png` — never a Vite-inlined data URL or SVG). `SeoHead` callers should pass `favicon="/favicon.png"` themselves.
    - The `favicon` prop on `Header`, `HeaderV2`, and the docs/blog/example/compare layouts is **intentionally preserved as a legacy prop name for the visible SVG logo**; it does not declare a search favicon.
- **Breadcrumb structured data (`README.md`)**:
    - `BreadcrumbJsonLd` intentionally omits unlinked intermediate grouping ancestors (missing or empty `href`) from JSON-LD `BreadcrumbList` while preserving the final current page even without an `href`. Positions are renumbered contiguously and the visible breadcrumb context is left unchanged.
- **Vite plugin ordering (`src/lib/vite/`)**:
    - `sitemapManifestPlugin`, `docMirrorsPlugin`, and `exampleMirrorsPlugin` **must** be registered **before** `llmsPlugin` so `llmsPlugin` reads their freshly written manifest and `.md` mirrors during `buildStart`.
    - `llmsPlugin` **must** be registered **before** `llmsFullPlugin` when comparisons are enabled so `llmsFullPlugin` sees the generated comparison mirrors alongside doc mirrors.
- **Shared release-safety workflows (`.github/release-workflows/`)**:
    - `.github/release-workflows/` (together with `.github/scripts/`) is the canonical shared release-safety source owned by `docs-kit` and synced into consumer repositories via `python3 .github/release-workflows/sync.py <consumer-path> --revision <40-char-sha>`. Always run both the Node `.github/scripts/*.test.mjs` and Python `unittest` suites after modifying release helpers or templates.
