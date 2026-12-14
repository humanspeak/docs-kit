import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { compile } from 'svelte/compiler'
import { render } from 'svelte/server'
import * as socialCards from '../../../dist/scripts/generate-social-cards.js'
import { socialCardsPlugin } from '../../../dist/vite/social-cards.js'

const ogCompiledDir = await mkdtemp(new URL('../../../.svelte-kit/og-test-', import.meta.url))
after(() => rm(ogCompiledDir, { recursive: true, force: true }))
const ogSource = await readFile(new URL('../components/OG.svelte', import.meta.url), 'utf8')
const { code: ogCode } = compile(ogSource, { filename: 'OG.svelte', generate: 'server' }).js
await writeFile(`${ogCompiledDir}/OG.mjs`, ogCode)
const { default: OG } = await import(`${ogCompiledDir}/OG.mjs`)

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

test('buildOgHtml escapes HTML entities in title, description, npmPackage, and features', () => {
    assert.equal(typeof socialCards.buildOgHtml, 'function', 'buildOgHtml must be exported')
    assert.equal(typeof socialCards.escapeCardHtml, 'function', 'escapeCardHtml must be exported')

    const html = socialCards.buildOgHtml({
        type: 'og',
        title: 'Using <script> & <T> safely',
        description: 'Pros & Cons of "<script>alert(1)</script>" & \'quotes\'',
        features: ['<script> & <img>', 'Pros & Cons', 'Generic <T>', 'A "quoted" \'pill\''],
        npmPackage: '@humanspeak/<test>&pkg',
        humanspeakSvgDataUri: 'data:image/svg+xml;base64,AAAA'
    })

    assert.ok(!html.includes('<script>'), 'output must not contain raw <script>')
    assert.ok(!html.includes('<img>'), 'output must not contain raw <img> from features')
    assert.ok(!html.includes('Pros & Cons'), 'output must escape & in Pros & Cons')
    assert.ok(!html.includes('<T>'), 'output must escape <T>')
    assert.ok(html.includes('&lt;script&gt;'))
    assert.ok(html.includes('Pros &amp; Cons'))
    assert.ok(html.includes('&lt;T&gt;'))
    assert.ok(html.includes('@humanspeak/&lt;test&gt;&amp;pkg'))
})

test('assertValidOgSlug and generateSocialCards reject path traversal slugs', async (t) => {
    assert.equal(
        typeof socialCards.assertValidOgSlug,
        'function',
        'assertValidOgSlug must be exported'
    )

    for (const badSlug of [
        '../escape',
        'foo/bar',
        'foo\\bar',
        '',
        '-leading',
        'trailing-',
        'a..b'
    ]) {
        assert.throws(() => socialCards.assertValidOgSlug(badSlug), /slug/i)
    }

    for (const goodSlug of ['compare-marked', 'blog-hello-world', 'v2', 'API-Ref-1']) {
        assert.doesNotThrow(() => socialCards.assertValidOgSlug(goodSlug))
    }

    const tempRoot = await mkdtemp(join(tmpdir(), 'docs-kit-social-traversal-'))
    t.after(() => rm(tempRoot, { recursive: true, force: true }))
    const projectDir = join(tempRoot, 'project')
    await mkdir(join(projectDir, 'src/routes'), { recursive: true })

    for (const badSlug of ['../escape', 'foo/bar']) {
        await assert.rejects(
            () =>
                socialCards.generateSocialCards({
                    npmPackage: '@humanspeak/test-kit',
                    defaultTitle: 'Test Kit',
                    defaultDescription: 'Test description',
                    defaultFeatures: ['Fast'],
                    rootDir: projectDir,
                    extraPages: [
                        {
                            ogSlug: badSlug,
                            ogTitle: 'Bad',
                            ogTagline: 'Traversal',
                            ogFeatures: ['One']
                        }
                    ]
                }),
            /slug/i
        )
    }
})

test('generateSocialCards renders a real PNG when ogFeatures contains <script> & <img>', async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'docs-kit-social-render-'))
    t.after(() => rm(tempRoot, { recursive: true, force: true }))
    await mkdir(join(tempRoot, 'src/routes'), { recursive: true })

    await socialCards.generateSocialCards({
        npmPackage: '@humanspeak/test-kit',
        defaultTitle: 'Test Kit',
        defaultDescription: 'Pros & Cons of <T>',
        defaultFeatures: ['<script> & <img>', 'Pros & Cons', 'Generic <T>', 'Safe'],
        rootDir: tempRoot,
        extraPages: [
            {
                ogSlug: 'xss-safe-card',
                ogTitle: 'XSS <script> & Safety',
                ogTagline: 'Escaping <img src=x> & "quotes"',
                ogFeatures: ['<script> & <img>', 'Pros & Cons']
            }
        ]
    })

    const ogPng = await readFile(join(tempRoot, 'static/social-cards/og-xss-safe-card.png'))
    const twitterPng = await readFile(
        join(tempRoot, 'static/social-cards/twitter-xss-safe-card.png')
    )
    const defaultOgPng = await readFile(join(tempRoot, 'static/og-default.png'))

    assert.ok(ogPng.subarray(0, 8).equals(PNG_SIGNATURE), 'og card must be a valid PNG')
    assert.ok(twitterPng.subarray(0, 8).equals(PNG_SIGNATURE), 'twitter card must be a valid PNG')
    assert.ok(defaultOgPng.subarray(0, 8).equals(PNG_SIGNATURE), 'default og card must be a PNG')
})

test('generateSocialCards handles blogContentDir per-file errors without dropping remaining posts', async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'docs-kit-social-blog-'))
    t.after(() => rm(tempRoot, { recursive: true, force: true }))
    await mkdir(join(tempRoot, 'src/routes'), { recursive: true })
    await mkdir(join(tempRoot, 'src/content/blog'), { recursive: true })

    await writeFile(
        join(tempRoot, 'src/content/blog/good-post.md'),
        `---
title: Good Post & Notes
description: A valid blog post
tags:
  - svelte
  - guides
---

Hello world.
`
    )

    // Make a directory with a .md name or an unreadable/invalid file?
    // Or a post with invalid ogSlug / malformed frontmatter
    await writeFile(
        join(tempRoot, 'src/content/blog/bad-post.md'),
        `---
title: [unclosed
ogSlug: ../bad
---
`
    )

    await socialCards.generateSocialCards({
        npmPackage: '@humanspeak/test-kit',
        defaultTitle: 'Test Kit',
        defaultDescription: 'Blog card test',
        defaultFeatures: ['Fast'],
        rootDir: tempRoot,
        blogContentDir: 'src/content/blog'
    })

    const blogPng = await readFile(join(tempRoot, 'static/social-cards/og-blog-good-post.png'))
    assert.ok(blogPng.subarray(0, 8).equals(PNG_SIGNATURE), 'valid blog post card must be rendered')
})

test('socialCardsPlugin evicts rejected generation promises so subsequent builds can retry', async (t) => {
    const tempRoot = await mkdtemp(join(tmpdir(), 'docs-kit-social-plugin-'))
    t.after(() => rm(tempRoot, { recursive: true, force: true }))

    // Do NOT create src/routes yet so the first buildStart() rejects
    const plugin = socialCardsPlugin({
        npmPackage: '@humanspeak/test-kit',
        defaultTitle: 'Test Kit',
        defaultDescription: 'Plugin retry test',
        defaultFeatures: ['Fast'],
        rootDir: tempRoot
    })

    const buildStart =
        typeof plugin.buildStart === 'function' ? plugin.buildStart : plugin.buildStart?.handler
    assert.equal(typeof buildStart, 'function')

    await assert.rejects(() => buildStart.call({}, {}))

    // Now create src/routes so the second attempt should succeed (not replay cached rejection)
    await mkdir(join(tempRoot, 'src/routes'), { recursive: true })
    await buildStart.call({}, {})

    const defaultOgPng = await readFile(join(tempRoot, 'static/og-default.png'))
    assert.ok(defaultOgPng.subarray(0, 8).equals(PNG_SIGNATURE))
})

test('OG.svelte defaults edition label to DOCS · EDITION and supports editionLabel override', () => {
    const config = {
        name: 'Test Kit',
        slug: 'test-kit',
        npmPackage: '@humanspeak/test-kit',
        repo: 'humanspeak/test-kit',
        url: 'https://test-kit.svelte.page',
        description: 'A test library',
        keywords: ['svelte'],
        defaultFeatures: ['Fast'],
        fallbackStars: 10
    }

    const defaultRender = render(OG, { props: { type: 'og', url: config.url, config } })
    assert.ok(defaultRender.body.includes('DOCS · EDITION'))
    assert.ok(!defaultRender.body.includes('SPRING · 2026'))

    const customRender = render(OG, {
        props: { type: 'og', url: config.url, config, editionLabel: 'V2 · RELEASE' }
    })
    assert.ok(customRender.body.includes('V2 · RELEASE'))
})
