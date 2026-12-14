import assert from 'node:assert/strict'
import { execFile as execFileCallback } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

import { sitemapManifestPlugin } from '../../../dist/vite/index.js'

const execFile = promisify(execFileCallback)

const runBuildStart = async (plugin) => {
    const hook = plugin.buildStart
    await (typeof hook === 'function' ? hook : hook.handler).call({})
}

const git = async (cwd, args, env = {}) => {
    await execFile('git', args, {
        cwd,
        env: {
            ...process.env,
            GIT_CONFIG_NOSYSTEM: '1',
            ...env
        }
    })
}

const initGitRepo = async (dir) => {
    await git(dir, ['init'])
    await git(dir, ['config', 'user.name', 'Test User'])
    await git(dir, ['config', 'user.email', 'test@example.com'])
    await git(dir, ['config', 'commit.gpgsign', 'false'])
}

const commitAll = async (dir, message, isoDate) => {
    await git(dir, ['add', '-A'])
    await git(dir, ['commit', '-m', message], {
        GIT_AUTHOR_DATE: isoDate,
        GIT_COMMITTER_DATE: isoDate
    })
}

test('derives lastmod from git commit date even when file mtime is newer', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-sitemap-git-'))
    t.after(() => rm(root, { recursive: true, force: true }))

    await initGitRepo(root)
    const docsPage = join(root, 'src/routes/docs/+page.svx')
    await mkdir(join(root, 'src/routes/docs'), { recursive: true })
    await writeFile(docsPage, '# Docs\n', 'utf8')
    await commitAll(root, 'add docs page', '2025-03-15T12:00:00Z')

    // Simulate a fresh CI checkout stamping today's mtime onto the file.
    const today = new Date('2026-12-14T12:00:00Z')
    await utimes(docsPage, today, today)

    await runBuildStart(sitemapManifestPlugin({ root, blogDir: false }))

    const manifest = JSON.parse(await readFile(join(root, 'src/lib/sitemap-manifest.json'), 'utf8'))
    assert.equal(manifest['/docs'], '2025-03-15')
})

test('strips SvelteKit route groups and excludes embedded dynamic segments', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-sitemap-routes-'))
    t.after(() => rm(root, { recursive: true, force: true }))

    await initGitRepo(root)
    const aboutPage = join(root, 'src/routes/(marketing)/about/+page.svelte')
    const dynamicPage = join(root, 'src/routes/item-[id]/+page.svelte')
    await mkdir(join(root, 'src/routes/(marketing)/about'), { recursive: true })
    await mkdir(join(root, 'src/routes/item-[id]'), { recursive: true })
    await writeFile(aboutPage, '<h1>About</h1>\n', 'utf8')
    await writeFile(dynamicPage, '<h1>Item</h1>\n', 'utf8')
    await commitAll(root, 'add routes', '2025-04-01T12:00:00Z')

    await runBuildStart(sitemapManifestPlugin({ root, blogDir: false }))

    const manifest = JSON.parse(await readFile(join(root, 'src/lib/sitemap-manifest.json'), 'utf8'))
    assert.equal(manifest['/about'], '2025-04-01')
    assert.equal(manifest['/(marketing)/about'], undefined)
    assert.equal(manifest['/item-[id]'], undefined)
})

test('sets /blog lastmod to the max blog post commit date rather than today', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-sitemap-blog-'))
    t.after(() => rm(root, { recursive: true, force: true }))

    await initGitRepo(root)
    const blogDir = join(root, 'src/content/blog')
    await mkdir(blogDir, { recursive: true })

    const firstPost = join(blogDir, 'first-post.md')
    await writeFile(firstPost, '# First\n', 'utf8')
    await commitAll(root, 'add first post', '2025-01-10T12:00:00Z')

    const secondPost = join(blogDir, 'second-post.md')
    await writeFile(secondPost, '# Second\n', 'utf8')
    await commitAll(root, 'add second post', '2025-06-20T12:00:00Z')

    const today = new Date('2026-12-14T12:00:00Z')
    await utimes(firstPost, today, today)
    await utimes(secondPost, today, today)

    await runBuildStart(sitemapManifestPlugin({ root, blogDir: 'src/content/blog' }))

    const manifest = JSON.parse(await readFile(join(root, 'src/lib/sitemap-manifest.json'), 'utf8'))
    assert.equal(manifest['/blog/first-post'], '2025-01-10')
    assert.equal(manifest['/blog/second-post'], '2025-06-20')
    assert.equal(manifest['/blog'], '2025-06-20')
})

test('resolves git dates from a subdirectory root, extraPages source, dirty files, and Vitest guard', async (t) => {
    const repoRoot = await mkdtemp(join(tmpdir(), 'docs-kit-sitemap-sub-'))
    t.after(() => rm(repoRoot, { recursive: true, force: true }))

    await initGitRepo(repoRoot)
    const docsRoot = join(repoRoot, 'docs')
    const homePage = join(docsRoot, 'src/routes/+page.svelte')
    const compareSource = join(docsRoot, 'src/lib/compare-data.ts')
    const dirtyPage = join(docsRoot, 'src/routes/dirty/+page.svx')
    await mkdir(join(docsRoot, 'src/routes/dirty'), { recursive: true })
    await mkdir(join(docsRoot, 'src/lib'), { recursive: true })
    await writeFile(homePage, '<h1>Home</h1>\n', 'utf8')
    await writeFile(compareSource, 'export const competitors = []\n', 'utf8')
    await writeFile(dirtyPage, '# Dirty v1\n', 'utf8')
    await commitAll(repoRoot, 'initial docs', '2025-02-11T12:00:00Z')

    const today = new Date('2026-12-14T12:00:00Z')
    await utimes(homePage, today, today)
    await utimes(compareSource, today, today)

    // Modify dirtyPage locally without committing; mtime should be used instead of git date.
    await writeFile(dirtyPage, '# Dirty v2\n', 'utf8')
    const localEdit = new Date('2025-11-22T12:00:00Z')
    await utimes(dirtyPage, localEdit, localEdit)

    // Under VITEST=true without runInVitest, buildStart should skip writing.
    const prevVitest = process.env.VITEST
    t.after(() => {
        if (prevVitest === undefined) delete process.env.VITEST
        else process.env.VITEST = prevVitest
    })
    process.env.VITEST = 'true'

    const manifestPath = join(docsRoot, 'src/lib/sitemap-manifest.json')
    await runBuildStart(
        sitemapManifestPlugin({
            root: docsRoot,
            blogDir: false,
            extraPages: [{ route: '/compare/foo', source: 'src/lib/compare-data.ts' }]
        })
    )
    await assert.rejects(() => readFile(manifestPath, 'utf8'))

    // Opting in via runInVitest: true writes the manifest.
    await runBuildStart(
        sitemapManifestPlugin({
            root: docsRoot,
            blogDir: false,
            runInVitest: true,
            extraPages: [{ route: '/compare/foo', source: 'src/lib/compare-data.ts' }]
        })
    )

    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    assert.equal(manifest['/'], '2025-02-11')
    assert.equal(manifest['/compare/foo'], '2025-02-11')
    assert.equal(manifest['/dirty'], '2025-11-22')
})

test('falls back gracefully to mtime when root is not a git repository', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-sitemap-nogit-'))
    t.after(() => rm(root, { recursive: true, force: true }))

    const page = join(root, 'src/routes/guide/+page.svx')
    await mkdir(join(root, 'src/routes/guide'), { recursive: true })
    await writeFile(page, '# Guide\n', 'utf8')
    const stamped = new Date('2025-07-04T12:00:00Z')
    await utimes(page, stamped, stamped)

    await runBuildStart(sitemapManifestPlugin({ root, blogDir: false }))

    const manifest = JSON.parse(await readFile(join(root, 'src/lib/sitemap-manifest.json'), 'utf8'))
    assert.equal(manifest['/guide'], '2025-07-04')
})
