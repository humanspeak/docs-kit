import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { compile } from 'svelte/compiler'
import { render } from 'svelte/server'

const blogUtilsUrl = new URL('../../../dist/utils/blog.js', import.meta.url).href
const rssUtilsUrl = new URL('../../../dist/utils/rss.js', import.meta.url).href
const seoContextUrl = new URL('../../../dist/contexts/seo.js', import.meta.url).href
const jsonLdUrl = new URL('../../../dist/utils/json-ld.js', import.meta.url).href

const blogUtils = await import(blogUtilsUrl)
const { generateRssFeed } = await import(rssUtilsUrl)

const compiledDir = await mkdtemp(new URL('../../../.svelte-kit/blog-rss-test-', import.meta.url))
after(() => rm(compiledDir, { recursive: true, force: true }))

await writeFile(
    `${compiledDir}/stubs.mjs`,
    `export const enhanceCodeBlocks = () => ({ destroy() {} })
export default function PassThrough($$renderer, $$props) {
    $$props.children?.($$renderer)
}
`
)

async function compileComponent(relativePath, filename, replacements) {
    const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
    let { code } = compile(source, { filename: relativePath, generate: 'server' }).js
    for (const [from, to] of replacements) code = code.replaceAll(from, to)
    await writeFile(`${compiledDir}/${filename}`, code)
}

await compileComponent('../components/BlogIndexV2.svelte', 'BlogIndexV2.mjs', [
    ["'../utils/blog.js'", JSON.stringify(blogUtilsUrl)]
])

await compileComponent('../components/BlogArticleJsonLd.svelte', 'BlogArticleJsonLd.mjs', [
    ["'../utils/json-ld.js'", JSON.stringify(jsonLdUrl)]
])

await compileComponent('../components/BlogPostV2.svelte', 'BlogPostV2.mjs', [
    ["'../actions/enhanceCodeBlocks.js'", "'./stubs.mjs'"],
    ["'../contexts/seo.js'", JSON.stringify(seoContextUrl)],
    ["'../utils/blog.js'", JSON.stringify(blogUtilsUrl)],
    ["'./BlogArticleJsonLd.svelte'", "'./BlogArticleJsonLd.mjs'"]
])

await compileComponent('../components/BlogLayoutV2.svelte', 'BlogLayoutV2.mjs', [
    ["'./BrutLayoutV2.svelte'", "'./stubs.mjs'"]
])

const { default: BlogIndexV2 } = await import(`${compiledDir}/BlogIndexV2.mjs`)
const { default: BlogPostV2 } = await import(`${compiledDir}/BlogPostV2.mjs`)
const { default: BlogLayoutV2 } = await import(`${compiledDir}/BlogLayoutV2.mjs`)
const { setSeoContext } = await import(seoContextUrl)

const baseConfig = {
    name: 'Test Kit',
    slug: 'test-kit',
    npmPackage: '@humanspeak/test-kit',
    repo: 'humanspeak/test-kit',
    url: 'https://test-kit.svelte.page/',
    description: 'A test library & toolkit',
    keywords: ['svelte'],
    defaultFeatures: ['Fast'],
    fallbackStars: 10
}

test('generateRssFeed normalizes URL slashes, escapes XML in URLs, and omits invalid pubDate', () => {
    const posts = [
        {
            slug: 'a&b<c>"d\'',
            title: 'Post & <Title>',
            date: '2026-04-01',
            description: 'Desc & <more>',
            tags: ['svelte', 'a&b'],
            author: 'Jane & Doe',
            readingTime: 3,
            ogSlug: 'blog-abc'
        },
        {
            slug: 'bad-date-post',
            title: 'Bad Date Post',
            date: 'not-a-valid-date',
            description: 'Invalid date test',
            tags: [],
            author: 'Humanspeak',
            readingTime: 2,
            ogSlug: 'blog-bad-date'
        }
    ]

    const xml = generateRssFeed(
        posts,
        { ...baseConfig, url: 'https://example.com/site/?a=1&b=2/' },
        '/blog/'
    )

    // Trailing slash normalized on config.url and basePath (no double slash before /blog)
    assert.doesNotMatch(xml, /https:\/\/example\.com\/site\/\?a=1&amp;b=2\/\/blog/)

    // Channel link and atom:link must be XML-escaped (& -> &amp;)
    assert.ok(
        xml.includes('<link>https://example.com/site/?a=1&amp;b=2/blog</link>'),
        `expected escaped channel <link> without double slashes, got:\n${xml}`
    )
    assert.ok(
        xml.includes(
            '<atom:link href="https://example.com/site/?a=1&amp;b=2/blog/rss.xml" rel="self" type="application/rss+xml"/>'
        ),
        `expected escaped <atom:link>, got:\n${xml}`
    )

    // Item <link> and <guid> must XML-escape &, <, >, ", '
    const expectedItemUrl =
        'https://example.com/site/?a=1&amp;b=2/blog/a&amp;b&lt;c&gt;&quot;d&apos;'
    assert.ok(
        xml.includes(`<link>${expectedItemUrl}</link>`),
        `expected escaped item <link>, got:\n${xml}`
    )
    assert.ok(
        xml.includes(`<guid isPermaLink="true">${expectedItemUrl}</guid>`),
        `expected escaped item <guid>, got:\n${xml}`
    )

    // Valid date emits RFC 2822 pubDate
    assert.ok(xml.includes('<pubDate>Wed, 01 Apr 2026 00:00:00 GMT</pubDate>'))

    // Invalid date must never emit Invalid Date
    assert.ok(!xml.includes('Invalid Date'), `RSS output must not contain Invalid Date:\n${xml}`)
    assert.equal((xml.match(/<pubDate>/g) ?? []).length, 1)
})

test('generateRssFeed strips trailing slash from clean config.url', () => {
    const xml = generateRssFeed(
        [
            {
                slug: 'hello',
                title: 'Hello',
                date: '2026-04-01',
                description: 'World',
                tags: [],
                author: 'Humanspeak',
                readingTime: 1,
                ogSlug: 'blog-hello'
            }
        ],
        baseConfig
    )
    assert.ok(xml.includes('<link>https://test-kit.svelte.page/blog</link>'))
    assert.ok(xml.includes('<link>https://test-kit.svelte.page/blog/hello</link>'))
    assert.ok(
        xml.includes(
            '<atom:link href="https://test-kit.svelte.page/blog/rss.xml" rel="self" type="application/rss+xml"/>'
        )
    )
})

test('formatBlogDate formats date-only ISO strings in UTC regardless of TZ and handles invalid dates', () => {
    assert.equal(typeof blogUtils.formatBlogDate, 'function', 'formatBlogDate must be exported')

    const prevTz = process.env.TZ
    try {
        process.env.TZ = 'America/Los_Angeles'
        assert.equal(blogUtils.formatBlogDate('2026-04-01'), 'April 1, 2026')
        assert.equal(blogUtils.formatBlogDate('2026-04-01', 'long'), 'April 1, 2026')
        assert.equal(blogUtils.formatBlogDate('2026-04-01', 'short'), 'Apr 1, 2026')

        const invalid = blogUtils.formatBlogDate('not-a-date')
        assert.notEqual(invalid, 'Invalid Date')
        assert.equal(invalid, 'not-a-date')
    } finally {
        if (prevTz === undefined) {
            delete process.env.TZ
        } else {
            process.env.TZ = prevTz
        }
    }
})

test('loadBlogPostsMdsvex filters drafts, sorts deterministically with invalid/missing dates, and tag helpers work', () => {
    const modules = {
        '/src/routes/blog/old-post/+page.svx': {
            metadata: {
                title: 'Old Post',
                date: '2026-01-10',
                description: 'Old description',
                tags: ['Svelte', 'Guides']
            }
        },
        '/src/routes/blog/bad-date/+page.svx': {
            metadata: {
                title: 'Bad Date',
                date: 'not-a-date',
                description: 'Invalid date post',
                tags: ['svelte']
            }
        },
        '/src/routes/blog/new-post/+page.svx': {
            metadata: {
                title: 'New Post',
                date: '2026-06-15',
                description: 'New description',
                tags: ['Svelte', 'Release']
            }
        },
        '/src/routes/blog/missing-date/+page.svx': {
            metadata: {
                title: 'Missing Date',
                description: 'No date field',
                tags: ['Guides']
            }
        },
        '/src/routes/blog/draft-post/+page.svx': {
            metadata: {
                title: 'Draft Post',
                date: '2026-12-01',
                description: 'Hidden draft',
                draft: true,
                tags: ['DraftOnly']
            }
        }
    }

    const posts = blogUtils.loadBlogPostsMdsvex(modules)
    assert.equal(posts.length, 4)
    assert.ok(!posts.some((p) => p.slug === 'draft-post'))

    // Newest valid post must come first, then older valid post, then invalid/missing dates
    assert.equal(posts[0].slug, 'new-post')
    assert.equal(posts[1].slug, 'old-post')
    assert.deepEqual(
        new Set(posts.slice(2).map((p) => p.slug)),
        new Set(['bad-date', 'missing-date'])
    )

    // Including drafts returns all 5 with draft-post first
    const withDrafts = blogUtils.loadBlogPostsMdsvex(modules, true)
    assert.equal(withDrafts.length, 5)
    assert.equal(withDrafts[0].slug, 'draft-post')

    // Case-insensitive tag filtering
    const sveltePosts = blogUtils.filterByTag(posts, 'SVELTE')
    assert.equal(sveltePosts.length, 3)

    // Frequency-sorted unique tags
    const tags = blogUtils.getAllTags(posts)
    assert.equal(tags[0], 'Svelte')
    assert.equal(tags[1], 'Guides')
    assert.ok(tags.includes('Release'))
})

test('BlogIndexV2 uses generic defaults, derives topics from tags, supports overrides, and formats dates in UTC', () => {
    const prevTz = process.env.TZ
    try {
        process.env.TZ = 'America/Los_Angeles'

        const posts = [
            {
                slug: 'first',
                title: 'First Post',
                date: '2026-04-01',
                description: 'First description',
                tags: ['motion', 'svelte', 'spring', 'perf'],
                author: 'Humanspeak',
                readingTime: 4,
                ogSlug: 'blog-first'
            }
        ]

        const defaultRender = render(BlogIndexV2, { props: { posts } })
        assert.ok(!defaultRender.body.includes('agents · streaming · xss'))
        assert.ok(!defaultRender.body.includes('every defense, every renderer'))
        assert.ok(
            defaultRender.body.includes(
                'Release notes, architecture deep dives, and practical guides.'
            )
        )
        assert.ok(defaultRender.body.includes('guides &amp; api reference'))
        assert.ok(defaultRender.body.includes('motion · svelte · spring'))
        assert.ok(defaultRender.body.includes('Apr 1, 2026'))

        const emptyRender = render(BlogIndexV2, { props: { posts: [] } })
        assert.ok(emptyRender.body.includes('guides · architecture · releases'))

        const customRender = render(BlogIndexV2, {
            props: {
                posts,
                subtitle: 'Custom blog subtitle.',
                topics: 'custom · topics',
                kicker: '// custom kicker'
            }
        })
        assert.ok(customRender.body.includes('Custom blog subtitle.'))
        assert.ok(customRender.body.includes('custom · topics'))
        assert.ok(customRender.body.includes('// custom kicker'))
    } finally {
        if (prevTz === undefined) {
            delete process.env.TZ
        } else {
            process.env.TZ = prevTz
        }
    }
})

test('BlogPostV2 formats dates in UTC and sets SEO context including ogType and markdownHref', () => {
    const prevTz = process.env.TZ
    try {
        process.env.TZ = 'America/Los_Angeles'
        const seo = {}
        const post = {
            slug: 'hello-world',
            title: 'Hello World',
            date: '2026-04-01',
            description: 'A test post',
            tags: ['svelte'],
            author: 'Humanspeak',
            readingTime: 3,
            ogSlug: 'blog-hello-world'
        }

        const Wrapper = ($$renderer) => {
            setSeoContext(seo)
            BlogPostV2($$renderer, {
                post,
                config: baseConfig,
                children: (r) => r.push('<p>Body</p>')
            })
        }

        const { body } = render(Wrapper)
        assert.ok(body.includes('April 1, 2026'))
        assert.equal(seo.title, 'Hello World | Test Kit')
        assert.equal(seo.description, 'A test post')
        assert.equal(seo.ogSlug, 'blog-hello-world')
        assert.equal(seo.ogTitle, 'Hello World')
        assert.equal(seo.ogType, 'article')
        assert.equal(seo.markdownHref, '/blog/hello-world.md')
    } finally {
        if (prevTz === undefined) {
            delete process.env.TZ
        } else {
            process.env.TZ = prevTz
        }
    }
})

test('BlogLayoutV2 conditionally renders RSS alternate link via rssHref prop', () => {
    const baseProps = {
        config: baseConfig,
        favicon: '/favicon.png',
        children: () => {}
    }

    const defaultRender = render(BlogLayoutV2, { props: baseProps })
    assert.ok(
        defaultRender.head.includes(
            '<link rel="alternate" type="application/rss+xml" title="Test Kit Blog" href="/blog/rss.xml">'
        ) ||
            defaultRender.head.includes(
                '<link rel="alternate" type="application/rss+xml" title="Test Kit Blog" href="/blog/rss.xml"/>'
            ) ||
            defaultRender.head.includes('href="/blog/rss.xml"')
    )

    const disabledRender = render(BlogLayoutV2, { props: { ...baseProps, rssHref: false } })
    assert.doesNotMatch(disabledRender.head, /application\/rss\+xml/)

    const emptyRender = render(BlogLayoutV2, { props: { ...baseProps, rssHref: '' } })
    assert.doesNotMatch(emptyRender.head, /application\/rss\+xml/)

    const customRender = render(BlogLayoutV2, {
        props: { ...baseProps, rssHref: '/feed.xml' }
    })
    assert.ok(customRender.head.includes('href="/feed.xml"'))
})
