import assert from 'node:assert/strict'
import { test } from 'node:test'

const serverMod = await import(new URL('../../../dist/server/index.js', import.meta.url).href)
const { createSitemapResponse, createRobotsResponse, createRssResponse, DEFAULT_AI_CRAWLERS } =
    serverMod

const extractPriority = (xml, loc) => {
    const escapedLoc = loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const match = xml.match(
        new RegExp(`<url>\\s*<loc>${escapedLoc}</loc>[\\s\\S]*?<priority>([^<]+)</priority>`)
    )
    return match ? match[1] : null
}

test('createSitemapResponse assigns tuned priorities for docs, compare, blog, examples, and fallback routes', async () => {
    const res = createSitemapResponse({
        siteUrl: 'https://example.svelte.page',
        manifest: {
            '/': '2026-12-01',
            '/docs': '2026-12-01',
            '/docs/getting-started': '2026-12-01',
            '/docs/getting-started/overview': '2026-12-01',
            '/docs/api/motion': '2026-12-01',
            '/docs/motion': '2026-12-01',
            '/compare': '2026-12-01',
            '/compare/framer-motion': '2026-12-01',
            '/blog': '2026-12-01',
            '/blog/my-post': '2026-12-01',
            '/examples': '2026-12-01',
            '/examples/spring': '2026-12-01',
            '/about': '2026-12-01'
        }
    })

    const xml = await res.text()

    assert.equal(extractPriority(xml, 'https://example.svelte.page/'), '1.0')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/docs'), '0.9')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/docs/getting-started'), '0.9')
    assert.equal(
        extractPriority(xml, 'https://example.svelte.page/docs/getting-started/overview'),
        '0.9'
    )
    assert.equal(extractPriority(xml, 'https://example.svelte.page/docs/api/motion'), '0.9')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/docs/motion'), '0.8')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/compare'), '0.8')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/compare/framer-motion'), '0.8')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/blog'), '0.8')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/blog/my-post'), '0.8')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/examples'), '0.7')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/examples/spring'), '0.7')
    assert.equal(extractPriority(xml, 'https://example.svelte.page/about'), '0.5')
})

test('createRobotsResponse emits text/plain, default AI crawler allows, Sitemap, and LLMs-Txt', async () => {
    assert.equal(typeof createRobotsResponse, 'function')
    assert.ok(Array.isArray(DEFAULT_AI_CRAWLERS))

    const res = createRobotsResponse({ siteUrl: 'https://example.svelte.page/' })
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'text/plain; charset=utf-8')
    assert.equal(res.headers.get('cache-control'), 'max-age=0, s-maxage=3600')

    const body = await res.text()
    assert.ok(body.includes('User-agent: *\nAllow: /'))

    const expectedCrawlers = [
        'GPTBot',
        'ChatGPT-User',
        'OAI-SearchBot',
        'ClaudeBot',
        'Claude-Web',
        'PerplexityBot',
        'Google-Extended',
        'Applebot-Extended'
    ]
    for (const crawler of expectedCrawlers) {
        assert.ok(DEFAULT_AI_CRAWLERS.includes(crawler), `DEFAULT_AI_CRAWLERS missing ${crawler}`)
        assert.ok(
            body.includes(`User-agent: ${crawler}\nAllow: /`),
            `robots.txt missing explicit Allow block for ${crawler}`
        )
    }

    assert.ok(body.includes('Sitemap: https://example.svelte.page/sitemap.xml'))
    assert.ok(body.includes('LLMs-Txt: https://example.svelte.page/llms.txt'))
})

test('createRobotsResponse supports disallow, includeAiCrawlers: false, and custom headers', async () => {
    const res = createRobotsResponse({
        siteUrl: 'https://example.svelte.page',
        disallow: ['/private', '/drafts/'],
        includeAiCrawlers: false,
        headers: { 'X-Robots-Source': 'docs-kit' }
    })

    assert.equal(res.headers.get('x-robots-source'), 'docs-kit')
    const body = await res.text()
    assert.ok(body.includes('User-agent: *\nAllow: /\nDisallow: /private\nDisallow: /drafts/'))
    assert.ok(!body.includes('User-agent: GPTBot'))
    assert.ok(!body.includes('User-agent: ClaudeBot'))
    assert.ok(body.includes('Sitemap: https://example.svelte.page/sitemap.xml'))
    assert.ok(body.includes('LLMs-Txt: https://example.svelte.page/llms.txt'))
})

test('createRobotsResponse propagates disallow rules to AI crawler blocks when enabled', async () => {
    const res = createRobotsResponse({
        siteUrl: 'https://example.svelte.page',
        disallow: ['/admin'],
        llmsTxtPath: false
    })
    const body = await res.text()
    assert.ok(body.includes('User-agent: GPTBot\nAllow: /\nDisallow: /admin'))
    assert.ok(!body.includes('LLMs-Txt:'))
})

test('createRssResponse returns RSS 2.0 XML with expected Content-Type and Cache-Control', async () => {
    assert.equal(typeof createRssResponse, 'function')

    const config = {
        name: 'Example Kit',
        slug: 'example',
        npmPackage: '@humanspeak/example',
        repo: 'humanspeak/example',
        url: 'https://example.svelte.page/',
        description: 'Docs & guides for Svelte 5',
        keywords: ['svelte'],
        defaultFeatures: ['Fast'],
        fallbackStars: 42
    }
    const posts = [
        {
            slug: 'launch-post',
            title: 'Launching v1 & Beyond',
            date: '2026-12-10T00:00:00Z',
            description: 'Release notes for <Example>.',
            tags: ['release', 'svelte'],
            author: 'Humanspeak',
            readingTime: 3
        }
    ]

    const res = createRssResponse({ posts, config })
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'application/rss+xml; charset=utf-8')
    assert.equal(res.headers.get('cache-control'), 'max-age=0, s-maxage=3600')

    const xml = await res.text()
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'))
    assert.ok(xml.includes('<rss version="2.0"'))
    assert.ok(xml.includes('<title>Example Kit Blog</title>'))
    assert.ok(xml.includes('<link>https://example.svelte.page/blog</link>'))
    assert.ok(
        xml.includes(
            '<atom:link href="https://example.svelte.page/blog/rss.xml" rel="self" type="application/rss+xml"/>'
        )
    )
    assert.ok(xml.includes('<title>Launching v1 &amp; Beyond</title>'))
    assert.ok(xml.includes('<link>https://example.svelte.page/blog/launch-post</link>'))
    assert.ok(xml.includes('<description>Release notes for &lt;Example&gt;.</description>'))
    assert.ok(xml.includes('</rss>'))
})
