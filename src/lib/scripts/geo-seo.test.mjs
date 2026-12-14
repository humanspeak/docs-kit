import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { verifyGeoSeoOutput } from '../../../dist/scripts/geo-seo.js'
import { docsKitVitePlugins } from '../../../dist/vite/index.js'

const SITE = 'https://example.test'

const config = {
    name: 'Example Kit',
    slug: 'example-kit',
    npmPackage: '@example/kit',
    repo: 'example/kit',
    url: SITE,
    description: 'Fast Svelte 5 example library.',
    keywords: ['svelte', 'example'],
    defaultFeatures: ['Fast', 'Typed', 'SSR Safe', 'Zero Config'],
    fallbackStars: 42
}

const ours = {
    name: 'Example Kit',
    npmPackage: '@example/kit',
    slug: 'example-kit',
    url: SITE
}

const competitors = [
    {
        slug: 'other-lib',
        name: 'Other Lib',
        tagline: 'Another library',
        description: 'Comparison description.',
        type: 'Runtime',
        approach: 'Client-side',
        features: [{ name: 'Svelte 5', us: true, them: false }],
        prosUs: ['Fast'],
        prosThem: ['Mature'],
        consUs: ['New'],
        consThem: ['Heavy'],
        verdict: 'Choose Example Kit for Svelte 5.',
        keywords: ['svelte']
    }
]

const runBuildStart = async (plugin) => {
    const hook = plugin.buildStart
    if (!hook) return
    await (typeof hook === 'function' ? hook : hook.handler).call({})
}

const buildValidSite = async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-geo-seo-'))
    t.after(() => rm(root, { recursive: true, force: true }))

    await mkdir(join(root, 'src/routes/docs/overview'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/docs/overview/+page.svx'),
        '---\ntitle: Overview\n---\n\n# Overview\n\nDocs overview.\n'
    )
    await mkdir(join(root, 'src/routes/blog/hello-world'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/blog/hello-world/+page.svx'),
        '---\ntitle: Hello World\ndate: 2026-08-01\n---\n\nBlog content.\n'
    )

    const plugins = docsKitVitePlugins({
        config,
        root,
        comparisons: { ours, competitors },
        demoManifest: false,
        exampleMirrors: false,
        socialCards: false
    })

    for (const plugin of plugins) {
        await runBuildStart(plugin)
    }

    return root
}

test('verifyGeoSeoOutput succeeds on a valid docsKitVitePlugins build output', async (t) => {
    const root = await buildValidSite(t)

    const report = await verifyGeoSeoOutput({
        rootDir: root,
        siteUrl: SITE,
        ours,
        competitors,
        requireBlogMirrors: true
    })

    assert.equal(report.siteUrl, SITE)
    assert.equal(report.docMirrors, 1)
    assert.equal(report.blogMirrors, 1)
    assert.equal(report.comparisonMirrors, 1)
    assert.ok(report.sitemapRoutes >= 3)
    assert.ok(report.llmsLinksVerified >= 3)
})

test('verifyGeoSeoOutput aggregates all failures on dynamic placeholder, missing mirror, and missing comparison link', async (t) => {
    const root = await buildValidSite(t)

    // 1. Inject an unresolved dynamic [slug] route and a (group) segment into sitemap-manifest.json
    const manifestPath = join(root, 'src/lib/sitemap-manifest.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    manifest['/compare/[slug]'] = '2026-08-01'
    manifest['/(marketing)/pricing'] = '2026-08-01'
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2))

    // 2. Inject a broken .md link and strip the comparison link from static/llms.txt
    const llmsPath = join(root, 'static/llms.txt')
    const llmsTxt = (await readFile(llmsPath, 'utf8'))
        .replace(/.*other-lib\.md.*\n?/g, '')
        .concat(`\n- [Ghost Page](${SITE}/docs/does-not-exist.md): ${SITE}/docs/does-not-exist\n`)
    await writeFile(llmsPath, llmsTxt)

    // 3. Delete a generated blog mirror that llms.txt still points to
    await rm(join(root, 'static/blog/hello-world.md'))

    await assert.rejects(
        () =>
            verifyGeoSeoOutput({
                rootDir: root,
                siteUrl: SITE,
                ours,
                competitors,
                requireBlogMirrors: true
            }),
        (err) => {
            assert.ok(err instanceof AggregateError, 'should throw an AggregateError')
            assert.ok(
                err.errors.length >= 4,
                `expected >= 4 aggregated errors, got ${err.errors.length}`
            )
            assert.match(err.message, /\[slug\]/)
            assert.match(err.message, /\(marketing\)/)
            assert.match(err.message, /does-not-exist\.md/)
            assert.match(err.message, /other-lib\.md/)
            assert.match(err.message, /Expected at least one blog mirror/)
            return true
        }
    )
})
