# Plan 009: Centralize GitHub Actions workflows on latest version tags and add prune-closed-plans with automatic skip-publish labeling

> **Executor instructions**: Follow this plan step by step. Run every
> verification command and confirm the expected result before moving to the
> next step. If anything in the "STOP conditions" section occurs, stop and
> report — do not improvise. When done, update the status row for this plan
> in the `README.md` that sits alongside this plan file (`.agents/.plans/seo-geo-centralization/README.md`) —
> unless a reviewer dispatched you and told you they maintain the index.
>
> **Drift check (run first)**: `git diff --stat 1432451..HEAD -- .github/`
> If any in-scope file changed since this plan was written, compare the
> "Current state" excerpts against the live code before proceeding; on a
> mismatch, treat it as a STOP condition.
>
> **Important branch note**: Ensure your worktree branches from `origin/main` (`1432451`, tag `2026.10.1`). Verify with `git merge-base --is-ancestor 1432451 HEAD`.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: LOW
- **Depends on**: none
- **Wave**: 1
- **Category**: dx
- **Planned at**: commit `1432451`, 2026-12-14

## Why this matters

`docs-kit` already owns the centralized workflow sync engine in `.github/release-workflows/sync.py`, yet:

1. Shared CI hygiene workflows (`trunk-check`, `codeql`, `cache-cleanup`, `stale-pr`) are still copy-pasted across all 11 consumer repos with drifted action versions (`actions/checkout` across `v6`/`v7`/`v7.0.1`, `pnpm/action-setup` across `v4`/`v6`/`v6.1.0`, `trunk-io/trunk-action` still on `v1` in `docs-kit` and 8 repos while latest is `v2`, `github/codeql-action` across `v3`/`v4`, `actions/stale` across `v10`/`v11`, `actions/github-script` across `v7`/`v8`/`v9`, `actions/upload-artifact` across `v4`/`v7`, `actions/cache` across `v5`/`v6`, `trunk-io/analytics-uploader` across `@main`/`v2`/`v3`).
2. `docs-kit` and the 11 open-source repos lack the weekly `prune-closed-plans.yml` workflow from `~/Github/genai/.github/workflows/prune-closed-plans.yml` to automatically clean up retired `.agents/.plans-closed/` batches via PR — and on npm-published repos, that cleanup PR **must ALWAYS be labeled `skip-publish` when that label exists on the repository** so merging it never triggers a spurious release.
3. `.github/workflows/run-tests.yml` runs `pnpm run build` immediately before `pnpm run test` (which already runs `pnpm build`), building `dist/` twice per CI leg.

## Current state

- **Maintainer preference (CRITICAL — honor strictly):** Prefer **version tags over commit SHAs** on every `uses:` reference, accompanied by `# zizmor: ignore[unpinned-uses]` so `trunk check` (`zizmor@1.30.0`) passes cleanly.
- **Verified latest GitHub Action versions (as of 2026-12-14 via GitHub Releases API):**
    - `actions/checkout@v7` (latest release `v7.0.1`)
    - `actions/setup-node@v7` (latest release `v7.2.0`)
    - `actions/upload-artifact@v7` (latest release `v7.0.2`)
    - `actions/cache@v6` (latest release `v6.1.0`)
    - `actions/github-script@v9` (latest release `v9.0.0`)
    - `actions/stale@v11` (latest release `v11.0.0`)
    - `pnpm/action-setup@v6` (latest release `v6.1.1`)
    - `peter-evans/create-pull-request@v8` (latest release `v8.1.4`)
    - `trunk-io/trunk-action@v2` (latest release `v2.0.0` — `docs-kit/.github/workflows/trunk-check.yaml:24` is currently stale at `@v1`!)
    - `trunk-io/analytics-uploader@v3` (latest release `v3.0.0`)
    - `github/codeql-action/init@v4` & `github/codeql-action/analyze@v4`
    - `crazy-max/ghaction-import-gpg@v7` (latest release `v7.1.0`)
    - `coverallsapp/github-action@v2` (latest release `v2.3.8`)
    - `cloudflare/wrangler-action@v4` (latest release `v4.1.3`)
      _(Note: verify before editing whether the repo's existing convention is major tags like `@v7` — yes, `docs-kit/.github/workflows/release.yml` and `run-tests.yml` consistently use major tags `@v7`, `@v6`, `@v4` with `# zizmor: ignore[unpinned-uses]`! Match that convention consistently across every template and workflow.)_
- `.github/workflows/trunk-check.yaml:24`:
    ```yaml
    - name: Trunk Code Quality
      uses: trunk-io/trunk-action@v1 # zizmor: ignore[unpinned-uses]
    ```
- `.github/workflows/run-tests.yml:59-62`:
    ```yaml
    - name: Build and test
      run: |
          pnpm run build
          pnpm run test
    ```
- `.github/release-workflows/sync.py` & `.github/release-workflows/sync_test.py`:
    - Currently syncs release-safety scripts and release/test workflow fragments from `.github/release-workflows/templates/*.yml` to consumers listed in `.github/release-workflows/consumers.json`, recording hashes in `.github/release-source.json` and supporting `--check` drift detection.
- Reference `prune-closed-plans.yml` (adapted from `/Users/jasonkummerl/Github/genai/.github/workflows/prune-closed-plans.yml`):
    - Weekly cron (`0 6 * * 0`) + `workflow_dispatch` (`dry_run: boolean`, `retention_days: number` default `30`).
    - Checks out `main` (NOT `staging` — open-source Humanspeak repos use `main` as default branch!) with `fetch-depth: 0` and `persist-credentials: false`.
    - Walks `.agents/.plans-closed/*/` and `git rm -r -q`s any batch whose `git log -1 --format=%ct -- "$dir"` is older than `retention_days`.
    - **CRITICAL `skip-publish` requirement**: Before calling `peter-evans/create-pull-request@v8`, query the repository's labels via `gh api "repos/${GITHUB_REPOSITORY}/labels/skip-publish"` (with `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`); if HTTP 200 (label exists), output `labels=skip-publish`, otherwise `labels=` (empty), and pass `labels: ${{ steps.check_label.outputs.labels }}` to `peter-evans/create-pull-request@v8`! That way the PR is **ALWAYS** created with `skip-publish` whenever the label exists on the repo, and never fails on repos (like `docs-kit` or `svelte-page`) that don't define `skip-publish`.

## Commands you will need

| Purpose                              | Command                                                                     | Expected on success |
| ------------------------------------ | --------------------------------------------------------------------------- | ------------------- |
| Workflow sync tests                  | `python3 -m unittest discover -s .github/release-workflows -p '*test.py'`   | all tests pass      |
| Release script tests                 | `RELEASE_UPDATER_TEST_TARGET=helper node --test .github/scripts/*.test.mjs` | all tests pass      |
| Lint (incl. zizmor/yamllint/checkov) | `trunk check`                                                               | exit 0, 0 issues    |
| Format                               | `trunk fmt`                                                                 | exit 0              |

## Scope

**In scope** (the only files you should modify):

- `.github/workflows/trunk-check.yaml`
- `.github/workflows/run-tests.yml`
- `.github/workflows/release.yml`
- `.github/workflows/prune-closed-plans.yml` (create)
- `.github/release-workflows/action-versions.json` (create — single source of truth for canonical major version tags)
- `.github/release-workflows/templates/calver.yml`
- `.github/release-workflows/templates/package-tests.yml`
- `.github/release-workflows/templates/prepare.yml`
- `.github/release-workflows/templates/prune-closed-plans.yml` (create)
- `.github/release-workflows/templates/stale-pr.yml` (create)
- `.github/release-workflows/templates/cache-cleanup.yml` (create)
- `.github/release-workflows/templates/codeql.yml` (create)
- `.github/release-workflows/templates/trunk-check.yml` (create)
- `.github/release-workflows/sync.py`
- `.github/release-workflows/sync_test.py`
- `.github/release-workflows/README.md`

**Out of scope** (do NOT touch, even though they look related):

- Consumer repos under `../svelte-*` or `../memory-cache` — this plan establishes the centralized templates & sync capability inside `docs-kit`; syncing consumer repos happens in a follow-up rollout once this merges to `docs-kit` `main`.
- `package.json`, `src/**`, `README.md`.
- `.github/scripts/*` (unless a test strictly requires matching a template change; prefer keeping release safety scripts untouched).

## Git workflow

- Branch: `advisor/009-github-actions-centralization-plan-pruning` (from `origin/main` `1432451`)
- Commit per logical unit; conventional commits (e.g. `ci: upgrade action versions and add prune-closed-plans workflow`, `ci: centralize shared hygiene workflows and version tags in sync.py`).
- Do NOT push or open a PR unless the operator instructed it.

## Steps

### Step 1: Write failing tests in `.github/release-workflows/sync_test.py` for centralized action versions and shared hygiene workflows

Add test cases in `.github/release-workflows/sync_test.py` asserting:

1. Every `.github/workflows/*.yml|yaml` and `.github/release-workflows/templates/*.yml` in `docs-kit` uses ONLY the canonical version tags declared in `.github/release-workflows/action-versions.json` (no stale `@v1` for `trunk-action`, no `@v6` for `checkout`, no 40-char commit SHAs on `uses:` lines!).
2. Running `sync.py` with `--include-shared-workflows` (or syncing standard hygiene workflows) writes `prune-closed-plans.yml`, `stale-pr.yml`, `cache-cleanup.yml`, and `codeql.yml` (plus refreshes action version tags across consumer workflow files when `--upgrade-actions` is passed) and passes `--check` idempotently.
3. The synced `prune-closed-plans.yml` targets `base: main` (not `staging`), checks whether `skip-publish` label exists via `gh api`, passes `labels: ${{ steps.check_label.outputs.labels }}` to `peter-evans/create-pull-request@v8`, and uses `sign-commits: true`.

**Verify**: `python3 -m unittest discover -s .github/release-workflows -p '*test.py'` → new tests FAIL (`action-versions.json` missing, `trunk-action@v1` found, `prune-closed-plans.yml` missing).

### Step 2: Create `.github/release-workflows/action-versions.json` and upgrade `docs-kit`'s own workflows

1. Create `.github/release-workflows/action-versions.json` mapping every GitHub Action used across the Humanspeak fleet to its latest major version tag (NEVER commit SHAs):
    ```json
    {
        "actions/checkout": "v7",
        "actions/setup-node": "v7",
        "actions/upload-artifact": "v7",
        "actions/cache": "v6",
        "actions/github-script": "v9",
        "actions/stale": "v11",
        "pnpm/action-setup": "v6",
        "peter-evans/create-pull-request": "v8",
        "trunk-io/trunk-action": "v2",
        "trunk-io/analytics-uploader": "v3",
        "github/codeql-action/init": "v4",
        "github/codeql-action/analyze": "v4",
        "crazy-max/ghaction-import-gpg": "v7",
        "coverallsapp/github-action": "v2",
        "cloudflare/wrangler-action": "v4"
    }
    ```
2. Update `.github/workflows/trunk-check.yaml`: upgrade `trunk-io/trunk-action@v1` → `trunk-io/trunk-action@v2 # zizmor: ignore[unpinned-uses]`.
3. Update `.github/workflows/run-tests.yml` (and `.github/release-workflows/templates/package-tests.yml` where applicable): remove the redundant `pnpm run build` line before `pnpm run test` (since `pnpm run test` already builds `dist/`), and verify all `uses:` lines match `action-versions.json`.
4. Verify `.github/workflows/release.yml` and `.github/release-workflows/templates/{calver,prepare,package-tests}.yml` match `action-versions.json` with `# zizmor: ignore[unpinned-uses]`.

**Verify**: `trunk check` → exit 0 (zizmor, yamllint, checkov all pass on modified workflows).

### Step 3: Add `.github/workflows/prune-closed-plans.yml` and shared hygiene workflow templates

1. Create `.github/release-workflows/templates/prune-closed-plans.yml` (and install the identical synced copy at `.github/workflows/prune-closed-plans.yml`):
    - Based on `genai`'s `prune-closed-plans.yml` with these exact adaptations:
        - `ref: main` and `base: main` (instead of `staging`), and PR body says `whose last commit on \`main\` is more than ... days old`.
        - `actions/checkout@v7 # zizmor: ignore[unpinned-uses]` with `fetch-depth: 0` and `persist-credentials: false`.
        - Retention prune step identical in logic (`PLANS_DIR: .agents/.plans-closed`, default `30` days, `dry_run` input with `# trunk-ignore(checkov/CKV_GHA_7)`).
        - Add a `check_label` step before `Open cleanup PR`:
            ```yaml
            - name: Check for skip-publish label
              id: check_label
              if: steps.prune.outputs.count != '0' && steps.prune.outputs.dry_run != 'true'
              env:
                  GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
                  REPO: ${{ github.repository }}
              run: |
                  if gh api "repos/${REPO}/labels/skip-publish" >/dev/null 2>&1; then
                    echo "labels=skip-publish" >> "$GITHUB_OUTPUT"
                  else
                    echo "labels=" >> "$GITHUB_OUTPUT"
                  fi
            ```
        - In `Open cleanup PR`, use `peter-evans/create-pull-request@v8 # zizmor: ignore[unpinned-uses]` with:
            - `base: main`
            - `branch: chore/prune-closed-plans`
            - `delete-branch: true`
            - `sign-commits: true`
            - `labels: ${{ steps.check_label.outputs.labels }}`
            - `commit-message`, `title`, and `body` matching `genai`'s copy (referencing `main`).
        - Ensure `permissions:` has `contents: write`, `pull-requests: write`, and `issues: read` (if needed for label lookup — `contents: read` / `issues: read` with `GITHUB_TOKEN` works cleanly on public/private repos; include `issues: read` explicitly so zizmor/least-privilege checks stay happy!).
2. Create standardized shared workflow templates under `.github/release-workflows/templates/` (all using `action-versions.json` tags + `# zizmor: ignore[unpinned-uses]` + passing `trunk check`):
    - `stale-pr.yml` (`actions/stale@v11`, 30d stale / 5d close, `exempt-pr-labels: no-stale,security,dependencies`)
    - `cache-cleanup.yml` (monthly schedule `0 0 1 * *`, `permissions: actions: write` — note: deleting caches needs `actions: write`!)
    - `codeql.yml` (`actions/checkout@v7`, `github/codeql-action/init@v4`, `github/codeql-action/analyze@v4`, `languages: javascript-typescript`)
    - `trunk-check.yml` (`actions/checkout@v7`, `trunk-io/trunk-action@v2`, minimal standalone baseline)

**Verify**: `trunk check` → exit 0 on all new `.yml` files (no yamllint, zizmor, or checkov errors).

### Step 4: Extend `.github/release-workflows/sync.py`, `sync_test.py`, and `README.md`

1. Extend `sync.py` (preserving 100% backward compatibility with existing release-safety sync tests!):
    - Add an action-version normalizer backed by `.github/release-workflows/action-versions.json` that upgrades any known `uses: <action>@<old-ref>` across synced consumer workflows to the canonical version tag (preserving `# zizmor: ignore[unpinned-uses]` and never replacing version tags with SHAs), controlled via `--sync-actions` / `--sync-shared-workflows` (or opt-in config in `consumers.json` so existing `--check` on release-only consumers stays green until rolled out).
    - Support syncing `prune-closed-plans.yml`, `stale-pr.yml`, `cache-cleanup.yml`, and `codeql.yml` from `.github/release-workflows/templates/` into a target consumer's `.github/workflows/` with the standard managed header comment and hash tracking in `.github/release-source.json`.
2. Update `.github/release-workflows/README.md` documenting `action-versions.json`, the version-tag (non-SHA) policy, the new shared hygiene templates, and `prune-closed-plans.yml`'s automatic `skip-publish` label detection.
3. Run all Python and Node release tests plus `trunk check`.

**Verify**:

- `python3 -m unittest discover -s .github/release-workflows -p '*test.py'` → exit 0, all pass
- `RELEASE_UPDATER_TEST_TARGET=helper node --test .github/scripts/*.test.mjs` → exit 0, all pass
- `trunk check` → exit 0, 0 issues

## Test plan

- **Step 1 red tests** in `.github/release-workflows/sync_test.py` enforce:
    - Every `uses:` in `docs-kit`'s `.github/workflows/*` and `.github/release-workflows/templates/*` matches `.github/release-workflows/action-versions.json` (version tags only, zero commit SHAs, zero stale versions like `trunk-action@v1`).
    - `prune-closed-plans.yml` checks `skip-publish` label existence and passes `labels:` to `peter-evans/create-pull-request@v8` targeting `main`.
    - `sync.py` syncs shared hygiene workflows and upgrades action versions idempotently and detects drift under `--check`.
- `trunk check` validates all YAML via `yamllint`, `zizmor`, `checkov`, and `prettier`.

## Done criteria

- [ ] `python3 -m unittest discover -s .github/release-workflows -p '*test.py'` exits 0
- [ ] `RELEASE_UPDATER_TEST_TARGET=helper node --test .github/scripts/*.test.mjs` exits 0
- [ ] `trunk check` exits 0 (including zizmor, checkov, yamllint)
- [ ] `.github/workflows/prune-closed-plans.yml` exists, targets `main`, checks for `skip-publish` label existence, and uses `peter-evans/create-pull-request@v8`
- [ ] `.github/release-workflows/action-versions.json` exists and zero workflow/template files use commit SHAs or stale action versions (`trunk-action@v1`, `checkout@v6`, etc.)
- [ ] `.github/workflows/run-tests.yml` does not run `pnpm run build` twice
- [ ] No files outside the in-scope list are modified (`git status`)
- [ ] `.agents/.plans/seo-geo-centralization/README.md` status row for `009` updated to `DONE`

## STOP conditions

Stop and report back (do not improvise) if:

- `git merge-base --is-ancestor 1432451 HEAD` fails.
- Existing tests in `.github/release-workflows/sync_test.py` or `.github/scripts/*.test.mjs` break due to template header or layout changes.
- `zizmor` or `checkov` flags a rule that cannot be cleanly fixed or annotated with the repo's existing `# zizmor: ignore[unpinned-uses]` / `# trunk-ignore(checkov/...)` convention.
- A step's verification fails twice after a reasonable fix attempt.

## Maintenance notes

- Once this merges to `docs-kit` `main`, run `python3 .github/release-workflows/sync.py /path/to/<consumer> --revision <NEW_SHA> --sync-shared-workflows --sync-actions` across all 11 consumer repos in the rollout wave (with `skip-publish` on every rollout PR!).
- When bumping any GitHub Action major version in the future, edit `.github/release-workflows/action-versions.json` once, update templates, and re-run `sync.py`.
