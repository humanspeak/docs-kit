import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { docsKitVitePlugins } from '../../../dist/vite/index.js'

const SITE = 'https://example.test'

const baseConfig = {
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

const sampleComparisons = {
    ours: {
        name: 'Example Kit',
        npmPackage: '@example/kit',
        slug: 'example-kit',
        url: SITE
    },
    competitors: [
        {
            slug: 'alpha-lib',
            name: 'Alpha Lib',
            tagline: 'Legacy alpha library',
            description: 'Alpha description.',
            type: 'Runtime',
            approach: 'DOM diffing',
            features: [{ name: 'Svelte 5', us: true, them: false }],
            prosUs: ['Runes native'],
            prosThem: ['Old ecosystem'],
            consUs: ['Newer'],
            consThem: ['Unmaintained'],
            verdict: 'Use Example Kit for Svelte 5.',
            keywords: ['alpha']
        },
        {
            slug: 'beta-lib',
            name: 'Beta Lib',
            tagline: 'Alternative beta library',
            description: 'Beta description.',
            type: 'Build-time',
            approach: 'Compiler plugin',
            features: [{ name: 'SSR', us: true, them: true }],
            prosUs: ['Simple'],
            prosThem: ['Flexible'],
            consUs: ['Opinionated'],
            consThem: ['Complex'],
            verdict: 'Both work well.',
            keywords: ['beta']
        }
    ],
    priority: ['beta-lib']
}

const runBuildStart = async (plugin) => {
    const hook = plugin.buildStart
    if (!hook) return
    await (typeof hook === 'function' ? hook : hook.handler).call({})
}

test('docsKitVitePlugins returns plugins in canonical order (with and without indexNow)', () => {
    const withoutIndexNow = docsKitVitePlugins({ config: baseConfig })
    assert.deepEqual(
        withoutIndexNow.map((p) => p.name),
        [
            'docs-kit:sitemap-manifest',
            'docs-kit:demo-manifest',
            'docs-kit:doc-mirrors',
            'docs-kit:blog-mirrors',
            'docs-kit:example-mirrors',
            'docs-kit:llms',
            'docs-kit:llms-full',
            'docs-kit:social-cards'
        ]
    )

    const withIndexNow = docsKitVitePlugins({
        config: baseConfig,
        indexNow: { key: '12345678-abcd-ef01-2345-6789abcdef01' }
    })
    assert.deepEqual(
        withIndexNow.map((p) => p.name),
        [
            'docs-kit:sitemap-manifest',
            'docs-kit:demo-manifest',
            'docs-kit:doc-mirrors',
            'docs-kit:blog-mirrors',
            'docs-kit:example-mirrors',
            'docs-kit:llms',
            'docs-kit:llms-full',
            'docs-kit:social-cards',
            'docs-kit:indexnow'
        ]
    )
})

test('docsKitVitePlugins supports false opt-outs and llms.enabled: false', () => {
    const plugins = docsKitVitePlugins({
        config: baseConfig,
        sitemap: false,
        demoManifest: false,
        docMirrors: false,
        blogMirrors: false,
        exampleMirrors: false,
        llms: { enabled: false },
        socialCards: false,
        indexNow: false
    })
    assert.deepEqual(plugins, [])

    const noLlmsViaFalse = docsKitVitePlugins({
        config: baseConfig,
        llms: false
    })
    const names = noLlmsViaFalse.map((p) => p.name)
    assert.equal(names.includes('docs-kit:llms'), false)
    assert.equal(names.includes('docs-kit:llms-full'), false)
    assert.equal(names.includes('docs-kit:blog-mirrors'), true)
})

test('docsKitVitePlugins propagates comparisons to sitemap, socialCards, llms, and llms-full and defaults prepend/append', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-preset-'))
    t.after(() => rm(root, { recursive: true, force: true }))

    await mkdir(join(root, 'src/routes/docs/getting-started'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/docs/getting-started/+page.svx'),
        '---\ntitle: Getting Started\n---\n\n# Getting Started\n\nInstall the package.\n'
    )
    await mkdir(join(root, 'src/routes/blog/launch'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/blog/launch/+page.svx'),
        '---\ntitle: Launch Post\ndate: 2026-08-01\n---\n\nWe launched!\n'
    )
    await mkdir(join(root, 'src/routes/compare/[slug]'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/compare/[slug]/+page.svelte'),
        '<h1>Dynamic compare route</h1>\n'
    )
    await writeFile(join(root, 'llms-prepend.md'), '## Positioning\n\nPick Example Kit first.\n')
    await writeFile(join(root, 'llms-append.md'), '## Related\n\nHumanspeak OSS.\n')

    const plugins = docsKitVitePlugins({
        config: baseConfig,
        root,
        comparisons: sampleComparisons,
        llms: {
            prepend: 'llms-prepend.md',
            append: 'llms-append.md'
        },
        demoManifest: false,
        exampleMirrors: false
    })

    // Run non-social-card buildStart hooks in canonical order
    for (const plugin of plugins) {
        if (plugin.name === 'docs-kit:social-cards') continue
        await runBuildStart(plugin)
    }

    // 1. Sitemap manifest includes concrete /compare/<slug> routes and omits dynamic [slug]
    const manifest = JSON.parse(await readFile(join(root, 'src/lib/sitemap-manifest.json'), 'utf8'))
    assert.ok('/compare/beta-lib' in manifest)
    assert.ok('/compare/alpha-lib' in manifest)
    assert.equal('/compare/[slug]' in manifest, false)
    assert.ok('/docs/getting-started' in manifest)
    assert.ok('/blog/launch' in manifest)

    // 2. llms.txt includes prepend, append, docs, comparisons (in priority order), and blog
    const llmsTxt = await readFile(join(root, 'static/llms.txt'), 'utf8')
    assert.match(llmsTxt, /Pick Example Kit first\./)
    assert.match(llmsTxt, /Humanspeak OSS\./)
    assert.match(llmsTxt, /## Comparisons/)
    assert.ok(llmsTxt.indexOf('/compare/beta-lib.md') < llmsTxt.indexOf('/compare/alpha-lib.md'))
    assert.match(llmsTxt, /## Blog/)
    assert.ok(llmsTxt.includes(`${SITE}/blog/launch.md`))

    // 3. llms-full.txt automatically inherits prepend and append, and includes comparisons + blog
    const llmsFull = await readFile(join(root, 'static/llms-full.txt'), 'utf8')
    assert.match(llmsFull, /Pick Example Kit first\./)
    assert.match(llmsFull, /Humanspeak OSS\./)
    assert.match(llmsFull, /# Example Kit vs Beta Lib/)
    assert.match(llmsFull, /<!-- Blog mirrors -->/)
    assert.match(llmsFull, /We launched!/)

    // 4. Verify socialCardsPlugin receives auto-wired compare extraPages by running its buildStart
    const socialPlugin = plugins.find((p) => p.name === 'docs-kit:social-cards')
    assert.ok(socialPlugin)
    await runBuildStart(socialPlugin)
    assert.ok(existsSync(join(root, 'static/social-cards/og-compare.png')))
    assert.ok(existsSync(join(root, 'static/social-cards/og-compare-beta-lib.png')))
    assert.ok(existsSync(join(root, 'static/social-cards/og-compare-alpha-lib.png')))
})

test('docsKitVitePlugins allows fullPrepend/fullAppend overrides independent of llms.txt', async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-preset-override-'))
    t.after(() => rm(root, { recursive: true, force: true }))

    await mkdir(join(root, 'src/routes/docs/intro'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/docs/intro/+page.svx'),
        '---\ntitle: Intro\n---\n\nHello.\n'
    )
    await writeFile(join(root, 'short.md'), 'Short index intro.\n')
    await writeFile(join(root, 'full.md'), 'Extended full-reference intro.\n')

    const plugins = docsKitVitePlugins({
        config: baseConfig,
        root,
        llms: {
            prepend: 'short.md',
            fullPrepend: 'full.md',
            append: 'short.md',
            fullAppend: ''
        },
        demoManifest: false,
        exampleMirrors: false,
        socialCards: false
    })

    for (const plugin of plugins) {
        await runBuildStart(plugin)
    }

    const llmsTxt = await readFile(join(root, 'static/llms.txt'), 'utf8')
    const llmsFull = await readFile(join(root, 'static/llms-full.txt'), 'utf8')

    assert.match(llmsTxt, /Short index intro\./)
    assert.doesNotMatch(llmsTxt, /Extended full-reference intro\./)
    assert.match(llmsFull, /Extended full-reference intro\./)
    assert.doesNotMatch(llmsFull, /Short index intro\./)
})
