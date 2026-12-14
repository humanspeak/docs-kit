import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { docMirrorsPlugin, llmsFullPlugin, llmsPlugin } from '../../../dist/vite/index.js'

const SITE = 'https://example.test'

const runBuildStart = async (plugin) => {
    const hook = plugin.buildStart
    await (typeof hook === 'function' ? hook : hook.handler).call({})
}

const writePage = async (root, route, title) => {
    const dir = join(root, 'src/routes', route)
    await mkdir(dir, { recursive: true })
    await writeFile(
        join(dir, '+page.svx'),
        `---\ntitle: ${title}\n---\n\n# ${title}\n\nBody of ${title}.\n`
    )
}

const project = async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-mirrors-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    await writePage(root, 'docs', 'Docs Home')
    await writePage(root, 'docs/overview', 'Overview')
    await writePage(root, 'docs/guides/moving-to-current', 'Moving to current')
    await writePage(root, 'docs/api/body-cell', 'BodyCell')
    await mkdir(join(root, 'src/lib'), { recursive: true })
    await writeFile(
        join(root, 'src/lib/sitemap-manifest.json'),
        JSON.stringify({
            '/docs': {},
            '/docs/overview': {},
            '/docs/guides/moving-to-current': {},
            '/docs/api/body-cell': {},
            '/': {}
        })
    )
    await runBuildStart(docMirrorsPlugin({ root, siteUrl: SITE }))
    return root
}

test('a nested page is mirrored at the path that matches its route', async (t) => {
    const root = await project(t)
    const nested = join(root, 'static/docs/guides/moving-to-current.md')
    assert.ok(existsSync(nested), 'guides/moving-to-current.md is written')
    assert.match(await readFile(nested, 'utf8'), /# Moving to current/)
    assert.match(await readFile(nested, 'utf8'), /docs\/guides\/moving-to-current/)
})

test('no flat hyphenated copy is written', async (t) => {
    const root = await project(t)
    assert.ok(existsSync(join(root, 'static/docs/api/body-cell.md')))
    assert.equal(existsSync(join(root, 'static/docs/api-body-cell.md')), false)
    assert.equal(existsSync(join(root, 'static/docs/guides-moving-to-current.md')), false)
})

test('llms-full.txt includes nested mirrors exactly once', async (t) => {
    const root = await project(t)
    await runBuildStart(llmsFullPlugin({ root, siteUrl: SITE, pkgName: '@example/ours' }))
    const full = await readFile(join(root, 'static/llms-full.txt'), 'utf8')
    assert.equal(full.match(/^# Moving to current$/gm)?.length, 1)
    assert.equal(full.match(/^# BodyCell$/gm)?.length, 1)
    assert.match(full, /^# Overview$/m)
})

test('llms.txt discovers nested mirrors without a sitemap manifest', async (t) => {
    const root = await project(t)
    await writeFile(join(root, 'src/lib/sitemap-manifest.json'), 'not json')
    await runBuildStart(llmsPlugin({ root, siteUrl: SITE, pkgName: '@example/ours' }))
    const index = await readFile(join(root, 'static/llms.txt'), 'utf8')
    assert.match(
        index,
        /\[Moving to current\]\(https:\/\/example\.test\/docs\/guides\/moving-to-current\.md\)/
    )
})

test('single-segment pages and the docs root keep one file each', async (t) => {
    const root = await project(t)
    assert.ok(existsSync(join(root, 'static/docs/overview.md')))
    assert.ok(existsSync(join(root, 'static/docs/index.md')))
})

test('every markdown link in llms.txt points at a mirror that exists', async (t) => {
    const root = await project(t)
    await runBuildStart(llmsPlugin({ root, siteUrl: SITE, pkgName: '@example/ours' }))
    const index = await readFile(join(root, 'static/llms.txt'), 'utf8')
    const links = [...index.matchAll(/\]\((https:\/\/example\.test\/docs[^)]*\.md)\)/g)].map(
        (m) => m[1]
    )
    assert.equal(links.length, 4)
    for (const link of links) {
        const file = join(root, 'static', link.slice(SITE.length))
        assert.ok(existsSync(file), `${link} resolves to a file under static/`)
    }
    assert.ok(links.includes(`${SITE}/docs/guides/moving-to-current.md`))
    assert.ok(links.includes(`${SITE}/docs/index.md`))
})

test('strips SvelteKit route groups from canonical routes and mirror paths', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-mirrors-group-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    await writePage(root, 'docs/(guides)/intro', 'Intro Guide')
    await runBuildStart(docMirrorsPlugin({ root, siteUrl: SITE }))

    const mirrorPath = join(root, 'static/docs/intro.md')
    assert.ok(existsSync(mirrorPath), 'static/docs/intro.md is written without (guides) segment')
    assert.equal(existsSync(join(root, 'static/docs/(guides)/intro.md')), false)
    const content = await readFile(mirrorPath, 'utf8')
    assert.match(content, /<!-- Source: https:\/\/example\.test\/docs\/intro -->/)
    assert.match(
        content,
        /\*\*Source:\*\* \[https:\/\/example\.test\/docs\/intro\]\(https:\/\/example\.test\/docs\/intro\)/
    )
})

test('prunes stale markdown mirrors without removing unrelated files and deduplicates concurrent buildStart', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-mirrors-prune-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    await writePage(root, 'docs/overview', 'Overview')
    await mkdir(join(root, 'static/docs/assets'), { recursive: true })
    await mkdir(join(root, 'static/docs/obsolete'), { recursive: true })
    await writeFile(join(root, 'static/docs/keep.txt'), 'keep', 'utf8')
    await writeFile(join(root, 'static/docs/stale.md'), 'stale', 'utf8')
    await writeFile(join(root, 'static/docs/obsolete/old.md'), 'old', 'utf8')

    const p1 = docMirrorsPlugin({ root, siteUrl: SITE })
    const p2 = docMirrorsPlugin({ root, siteUrl: SITE })
    await Promise.all([runBuildStart(p1), runBuildStart(p2)])

    assert.ok(existsSync(join(root, 'static/docs/overview.md')))
    assert.ok(existsSync(join(root, 'static/docs/keep.txt')))
    assert.ok(existsSync(join(root, 'static/docs/assets')))
    assert.equal(existsSync(join(root, 'static/docs/stale.md')), false)
    assert.equal(existsSync(join(root, 'static/docs/obsolete/old.md')), false)
    assert.equal(existsSync(join(root, 'static/docs/obsolete')), false)
})

test('skips buildStart under VITEST=true unless runInVitest is enabled', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-mirrors-vitest-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    await writePage(root, 'docs/overview', 'Overview')

    const prevVitest = process.env.VITEST
    t.after(() => {
        if (prevVitest === undefined) delete process.env.VITEST
        else process.env.VITEST = prevVitest
    })
    process.env.VITEST = 'true'

    await runBuildStart(docMirrorsPlugin({ root, siteUrl: SITE }))
    assert.equal(existsSync(join(root, 'static/docs/overview.md')), false)

    await runBuildStart(docMirrorsPlugin({ root, siteUrl: SITE, runInVitest: true }))
    assert.ok(existsSync(join(root, 'static/docs/overview.md')))
})
