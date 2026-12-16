"""Offline sync regressions for manager variants, trigger policies, and workflow drift."""
import importlib.util
import json
import re
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('release_sync', Path(__file__).with_name('sync.py'))
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


def legacy(manager='pnpm', managed=True):
    install = 'pnpm install --frozen-lockfile' if manager == 'pnpm' else 'npm ci\n                  npm run build'
    test = 'pnpm build\n                  pnpm test' if manager == 'pnpm' else 'npm test'
    updater = '''                  # Refresh the managed README footer
                  UPDATER="$RUNNER_TEMP/updater.mjs"
                  curl -fsSL https://example.invalid/main/updater.mjs -o "$UPDATER"
                  node "$UPDATER"

''' if managed else ''
    return '''name: Publish
on:
    pull_request:
        types: [closed]
        paths:
            - src/**
            - package.json
            - package-lock.json
    workflow_dispatch:
        inputs:
            version_bump:
                type: choice
                options: [skip, patch, minor, major]
jobs:
    build:
        runs-on: ubuntu-latest
        steps:
            - name: Checkout
              uses: actions/checkout@v7
              with:
                  persist-credentials: false
            - name: Install
              run: |
                  INSTALL
            - name: Test
              run: |
                  TEST
    coverage-report:
        needs: [build]
        runs-on: ubuntu-latest
        steps:
            - run: echo coverage
    publish-github-packages:
        needs: [build, coverage-report]
        runs-on: ubuntu-latest
        permissions:
            contents: write
        steps:
            - name: Checkout
              uses: actions/checkout@v7
              with:
                  persist-credentials: false
                  fetch-depth: 0
            - name: Check Publishing Status
              id: publish-check
              run: echo ready
            - name: Determine version bump type
              id: version-type
              run: echo patch
            - name: Bump version
              if: steps.publish-check.outputs.should_publish == 'true'
              id: version
              run: |
                  # Set up authentication for push
                  git remote set-url origin "$GITHUB_TOKEN"

                  NEW_VERSION=$(MANAGER version "$BUMP_TYPE" --no-git-tag-version)
UPDATER                  # Commit the version changes
                  git add package.json
                  git commit -m bump
                  git tag -a "$NEW_VERSION" -m release
                  git push
                  git push --tags

            - name: Create Release
              run: gh release create "$NEW_VERSION"

            - name: Publish
              run: |
                  MANAGER config set registry https://registry.npmjs.org/
                  MANAGER publish --provenance --access public
              env:
                  NODE_AUTH_TOKEN: ${{ secrets.NPM_GITHUB_TOKEN }}

            - name: Cleanup on failure
              if: failure()
              run: gh release delete "$NEW_VERSION"

            - name: Notify on failure
              if: failure()
              run: echo failed
'''.replace('INSTALL', install).replace('TEST', test).replace('MANAGER', manager).replace('UPDATER', updater)


class SyncTests(unittest.TestCase):
    def policy(self, manager='pnpm', managed=True, event='pull_request'):
        return {'manager': manager, 'event': event, 'manifests': ['package.json'],
                'lockfile': 'package-lock.json' if manager == 'npm' else None,
                'readme': 'managed' if managed else 'unchanged'}

    def test_manager_variants_are_idempotent_and_preserve_publication(self):
        for manager in ['npm', 'pnpm']:
            for managed in [False, True]:
                with self.subTest(manager=manager, managed=managed):
                    policy = self.policy(manager, managed)
                    text = sync.harden(legacy(manager, managed), policy)
                    self.assertEqual(sync.harden(text, policy), text)
                    self.assertIn('needs.build.result', text)
                    self.assertIn('needs.coverage-report.result', text)
                    self.assertIn('NODE_AUTH_TOKEN: ${{ secrets.NPM_GITHUB_TOKEN }}', text)
                    self.assertIn(f'run: {manager} publish --provenance --access public', text)
                    self.assertLess(text.index(f'{manager} run check'), text.index(f'{manager} ' + ('build' if manager == 'pnpm' else 'run build')))
                    self.assertEqual(text.count('bash .github/scripts/refresh-release-readme.sh'), int(managed))
                    self.assertNotIn('git push --tags', text)
                    self.assertNotIn('gh release delete', text)

    def test_existing_consumer_migrates_runner_state_out_of_job_environment(self):
        policy = self.policy()
        text = sync.harden(legacy(), policy)
        initialization = sync.fragment('state') + '\n'
        invalid = text.replace(initialization, '').replace(
            '            PREPARED_SHA:',
            '            RELEASE_STATE: ${{ runner.temp }}/release-${{ github.run_id }}-${{ github.run_attempt }}.json\n'
            '            PREPARED_SHA:')
        corrected = sync.harden(invalid, policy)
        self.assertEqual(corrected, text)
        self.assertNotIn('${{ runner.temp }}', corrected)
        self.assertEqual(corrected.count('Initialize release state path'), 1)
        self.assertEqual(sync.harden(corrected, policy), corrected)

    def test_generated_ci_uses_version_tags_and_has_no_whitespace_only_lines(self):
        for manager in ['npm', 'pnpm']:
            with self.subTest(manager=manager), tempfile.TemporaryDirectory(prefix='release-sync-') as directory:
                target = Path(directory)
                (target / '.github/workflows').mkdir(parents=True)
                (target / '.github/release-policy.json').write_text(json.dumps(self.policy(manager)))
                (target / '.github/workflows/npm-publish.yml').write_text(legacy(manager))
                sync.sync(target, 'a' * 40)
                text = (target / '.github/workflows/run-tests.yml').read_text()
                self.assertFalse(any(line and not line.strip() for line in text.splitlines()))
                self.assertNotRegex(text, r'uses: [^\s]+@[0-9a-f]{40}')
                self.assertIn('actions/setup-node@v7 # zizmor: ignore[unpinned-uses]', text)
                self.assertEqual('pnpm/action-setup@v6 # zizmor: ignore[unpinned-uses]' in text,
                                 manager == 'pnpm')
                self.assertEqual(sync.sync(target, 'a' * 40, check=True), [])

    def test_source_ownership_is_docs_kit_and_reference_consumers_record_provenance(self):
        original_source = sync.SOURCE
        with tempfile.TemporaryDirectory(prefix='release-source-') as directory:
            target = Path(directory)
            shutil.copytree(original_source / '.github/release-workflows', target / '.github/release-workflows',
                            ignore=shutil.ignore_patterns('__pycache__'))
            shutil.copytree(original_source / '.github/scripts', target / '.github/scripts')
            policy = self.policy(managed=False, event='calver')
            (target / '.github/release-policy.json').write_text(json.dumps(policy))
            with patch.object(sync, 'SOURCE', target):
                sync.sync(target, 'a' * 40)
                self.assertEqual(sync.sync(target, 'a' * 40, check=True), [])
            self.assertFalse((target / '.github/release-source.json').exists())
            for name in ['release.yml', 'run-tests.yml']:
                workflow = (target / '.github/workflows' / name).read_text()
                self.assertIn('Test shared workflow synchronization', workflow)
                self.assertIn('RELEASE_UPDATER_TEST_TARGET: helper', workflow)
                self.assertIn('.github/release-workflows/**', workflow)
        with tempfile.TemporaryDirectory(prefix='release-reference-') as directory:
            target = Path(directory)
            (target / '.github/workflows').mkdir(parents=True)
            policy = self.policy()
            policy['reference'] = True
            (target / '.github/release-policy.json').write_text(json.dumps(policy))
            (target / '.github/workflows/npm-publish.yml').write_text(legacy())
            sync.sync(target, 'a' * 40)
            provenance = json.loads((target / '.github/release-source.json').read_text())
            self.assertEqual(provenance['repository'], 'humanspeak/docs-kit')
            self.assertEqual(provenance['revision'], 'a' * 40)

    def test_manual_policy_restores_tag_choices_and_removes_automatic_release(self):
        policy = self.policy(event='manual')
        text = sync.harden(legacy(), policy)
        self.assertNotIn('    pull_request:\n', text)
        self.assertIn('default: alpha', text)
        self.assertIn('options: [alpha, beta, latest]', text)
        self.assertIn('--tag "$DIST_TAG"', text)
        self.assertLess(text.index('case "$DIST_TAG"'), text.index('.mjs registry-attempt'))
        self.assertEqual(sync.harden(text, policy), text)

    def test_sync_check_detects_workflow_drift_and_failure_writes_no_partial_bundle(self):
        with tempfile.TemporaryDirectory(prefix='release-sync-') as directory:
            target = Path(directory)
            (target / '.github/workflows').mkdir(parents=True)
            (target / '.github/release-policy.json').write_text(json.dumps(self.policy()))
            workflow = target / '.github/workflows/npm-publish.yml'
            workflow.write_text(legacy())
            sync.sync(target, 'a' * 40)
            self.assertEqual(sync.sync(target, 'a' * 40, check=True), [])
            original = workflow.read_text()
            workflow.write_text(original.replace('cancel-in-progress: false', 'cancel-in-progress: true'))
            with self.assertRaisesRegex(ValueError, 'Release source drift'):
                sync.sync(target, 'a' * 40, check=True)
        with tempfile.TemporaryDirectory(prefix='release-sync-') as directory:
            target = Path(directory)
            (target / '.github/workflows').mkdir(parents=True)
            (target / '.github/release-policy.json').write_text(json.dumps(self.policy()))
            workflow = target / '.github/workflows/npm-publish.yml'
            workflow.write_text(legacy().replace('            - name: Bump version', '            - name: Unexpected versioning'))
            with self.assertRaises(ValueError):
                sync.sync(target, 'a' * 40)
            self.assertFalse((target / '.github/scripts').exists())
            self.assertIn('Unexpected versioning', workflow.read_text())

    def test_docs_kit_workflows_and_templates_use_canonical_action_version_tags(self):
        versions_path = sync.SOURCE / '.github/release-workflows/action-versions.json'
        self.assertTrue(versions_path.exists(), 'Missing .github/release-workflows/action-versions.json')
        versions = json.loads(versions_path.read_text())
        for action, tag in versions.items():
            self.assertRegex(tag, r'^v\d+\.\d+\.\d+$' if action == 'trunk-io/trunk-action' else r'^v\d+$')
            self.assertNotRegex(tag, r'^[0-9a-f]{40}$', f'Commit SHA forbidden for {action}')

        workflow_files = sorted(
            list((sync.SOURCE / '.github/workflows').glob('*.yml'))
            + list((sync.SOURCE / '.github/workflows').glob('*.yaml'))
            + list((sync.SOURCE / '.github/release-workflows/templates').glob('*.yml'))
        )
        self.assertTrue(workflow_files)
        uses_pattern = re.compile(r'^\s*(?:-\s+)?uses:\s+[\'"]?([^@\s\'"]+)@([^\s#\'"]+)[\'"]?(.*)$')
        for path in workflow_files:
            text = path.read_text()
            for lineno, line in enumerate(text.splitlines(), start=1):
                match = uses_pattern.match(line)
                if not match:
                    continue
                action, ref, trailing = match.groups()
                self.assertNotRegex(
                    ref,
                    r'^[0-9a-f]{40}$',
                    f'{path.relative_to(sync.SOURCE)}:{lineno} must use version tag, not commit SHA',
                )
                self.assertIn(
                    action,
                    versions,
                    f'{path.relative_to(sync.SOURCE)}:{lineno} uses untracked action {action}',
                )
                self.assertEqual(
                    ref,
                    versions[action],
                    f'{path.relative_to(sync.SOURCE)}:{lineno} uses {action}@{ref}, expected @{versions[action]}',
                )
                self.assertIn(
                    'zizmor: ignore[unpinned-uses]',
                    trailing,
                    f'{path.relative_to(sync.SOURCE)}:{lineno} missing zizmor ignore comment',
                )

    def test_docs_kit_run_tests_does_not_build_twice(self):
        run_tests = (sync.SOURCE / '.github/workflows/run-tests.yml').read_text()
        self.assertNotIn('pnpm run build\n', run_tests)
        self.assertIn('pnpm run test', run_tests)

    def test_sync_shared_workflows_and_action_upgrades_are_idempotent_and_detect_drift(self):
        with tempfile.TemporaryDirectory(prefix='release-shared-') as directory:
            target = Path(directory)
            (target / '.github/workflows').mkdir(parents=True)
            (target / '.github/release-policy.json').write_text(json.dumps(self.policy()))
            (target / '.github/workflows/npm-publish.yml').write_text(legacy())
            stale_trunk = (
                'name: Trunk\n'
                'on: [pull_request]\n'
                'jobs:\n'
                '    check:\n'
                '        runs-on: ubuntu-latest\n'
                '        steps:\n'
                '            - uses: actions/checkout@v6\n'
                '            - uses: trunk-io/trunk-action@v1 # zizmor: ignore[unpinned-uses]\n'
            )
            (target / '.github/workflows/trunk-check.yaml').write_text(stale_trunk)

            sync.sync(target, 'a' * 40, sync_shared_workflows=True, sync_actions=True)

            shared_names = [
                'prune-closed-plans.yml',
                'stale-pr.yml',
                'cache-cleanup.yml',
                'codeql.yml',
            ]
            provenance = json.loads((target / '.github/release-source.json').read_text())
            for name in shared_names:
                synced_path = target / '.github/workflows' / name
                self.assertTrue(synced_path.exists(), f'Expected synced {name}')
                content = synced_path.read_text()
                self.assertTrue(
                    content.startswith('# Shared workflow managed by humanspeak/docs-kit .github/release-workflows/sync.py\n')
                )
                self.assertIn(f'.github/workflows/{name}', provenance['files'])

            upgraded_trunk = (target / '.github/workflows/trunk-check.yaml').read_text()
            self.assertIn('actions/checkout@v7 # zizmor: ignore[unpinned-uses]', upgraded_trunk)
            self.assertIn('trunk-io/trunk-action@v2.0.0 # zizmor: ignore[unpinned-uses]', upgraded_trunk)
            self.assertNotIn('actions/checkout@v6', upgraded_trunk)
            self.assertNotIn('trunk-io/trunk-action@v1', upgraded_trunk)
            self.assertNotRegex(upgraded_trunk, r'uses: [^\s]+@[0-9a-f]{40}')

            self.assertEqual(
                sync.sync(target, 'a' * 40, check=True, sync_shared_workflows=True, sync_actions=True),
                [],
            )

            # Drift on a synced hygiene workflow is detected.
            stale_pr = target / '.github/workflows/stale-pr.yml'
            stale_pr.write_text(stale_pr.read_text().replace('days-before-pr-stale: 30', 'days-before-pr-stale: 14'))
            with self.assertRaisesRegex(ValueError, 'Release source drift'):
                sync.sync(target, 'a' * 40, check=True, sync_shared_workflows=True, sync_actions=True)
            sync.sync(target, 'a' * 40, sync_shared_workflows=True, sync_actions=True)

            # Drift on an action version in a consumer workflow is detected.
            (target / '.github/workflows/trunk-check.yaml').write_text(
                upgraded_trunk.replace('trunk-io/trunk-action@v2.0.0', 'trunk-io/trunk-action@v1')
            )
            with self.assertRaisesRegex(ValueError, 'Release source drift'):
                sync.sync(target, 'a' * 40, check=True, sync_shared_workflows=True, sync_actions=True)

    def test_prune_closed_plans_targets_main_and_checks_skip_publish_label(self):
        installed = sync.SOURCE / '.github/workflows/prune-closed-plans.yml'
        template = sync.SOURCE / '.github/release-workflows/templates/prune-closed-plans.yml'
        self.assertTrue(installed.exists(), 'Missing .github/workflows/prune-closed-plans.yml')
        self.assertTrue(template.exists(), 'Missing .github/release-workflows/templates/prune-closed-plans.yml')
        text = installed.read_text()
        self.assertEqual(text, template.read_text())
        self.assertIn('ref: main', text)
        self.assertIn('base: main', text)
        self.assertNotIn('staging', text)
        self.assertIn('issues: read', text)
        self.assertIn('contents: write', text)
        self.assertIn('pull-requests: write', text)
        self.assertIn('gh api "repos/${REPO}/labels/skip-publish"', text)
        self.assertIn('labels: ${{ steps.check_label.outputs.labels }}', text)
        self.assertIn('peter-evans/create-pull-request@v8 # zizmor: ignore[unpinned-uses]', text)
        self.assertIn('sign-commits: true', text)

    def test_normalize_action_versions_replaces_shas_and_preserves_comments(self):
        sample = (
            'steps:\n'
            '    - uses: actions/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd # pinned\n'
            '    - uses: pnpm/action-setup@v4\n'
            '    - uses: trunk-io/analytics-uploader@main # zizmor: ignore[unpinned-uses]\n'
            '    - uses: custom-org/private-action@v1\n'
            '    - uses: ./.github/actions/local\n'
        )
        normalized = sync.normalize_action_versions(sample)
        self.assertIn('actions/checkout@v7 # zizmor: ignore[unpinned-uses] -- pinned', normalized)
        self.assertIn('pnpm/action-setup@v6 # zizmor: ignore[unpinned-uses]', normalized)
        self.assertIn('trunk-io/analytics-uploader@v3 # zizmor: ignore[unpinned-uses]', normalized)
        self.assertIn('custom-org/private-action@v1', normalized)
        self.assertIn('./.github/actions/local', normalized)
        self.assertNotRegex(normalized, r'uses: [^\s]+@[0-9a-f]{40}')
        self.assertEqual(sync.normalize_action_versions(normalized), normalized)

    def test_codeql_template_declares_required_permissions(self):
        codeql = (sync.SOURCE / '.github/release-workflows/templates/codeql.yml').read_text()
        self.assertIn('actions: read', codeql)
        self.assertIn('contents: read', codeql)
        self.assertIn('security-events: write', codeql)

    def test_docs_kit_self_sync_has_zero_drift(self):
        self.assertEqual(sync.sync(sync.SOURCE, 'a' * 40, check=True), [])


if __name__ == '__main__':
    unittest.main()
