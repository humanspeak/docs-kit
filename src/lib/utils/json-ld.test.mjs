import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { compile } from 'svelte/compiler'
import { render } from 'svelte/server'

const jsonLdUrl = new URL('../../../dist/utils/json-ld.js', import.meta.url).href
const seoContextUrl = new URL('../../../dist/contexts/seo.js', import.meta.url).href
const {
    escapeHtml,
    serializeJsonLd,
    serializeJsonLdPayload,
    createHumanspeakOrg,
    isHumanspeakOrgAuthor
} = await import(jsonLdUrl)

const output = await mkdtemp(new URL('../../../.svelte-kit/jsonld-test-', import.meta.url))
after(() => rm(output, { recursive: true, force: true }))

await writeFile(
    `${output}/stubs.mjs`,
    `export const ModeWatcher = () => {}
export const MotionConfig = ($$renderer, $$props) => {
    $$props.children?.($$renderer)
}
export default function PassThrough($$renderer, $$props) {
    $$props.children?.($$renderer)
}
`
)

await writeFile(
    `${output}/app-state.mjs`,
    `export const page = { url: new URL('https://test-kit.svelte.page/docs'), data: {} }
`
)

await writeFile(
    `${output}/brut-index-stub.mjs`,
    `export default function BrutIndexStub($$renderer, $$props) {
    $$props.head?.($$renderer)
    $$renderer.push('<div data-subhtml>' + ($$props.hero?.subHtml ?? '') + '</div>')
}
`
)

async function compileComponent(relativePath, filename, replacements) {
    const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
    let { code } = compile(source, { filename: relativePath, generate: 'server' }).js
    for (const [from, to] of replacements) code = code.replaceAll(from, to)
    await writeFile(`${output}/${filename}`, code)
}

await compileComponent('../components/RootLayout.svelte', 'RootLayout.mjs', [
    ["'mode-watcher'", "'./stubs.mjs'"],
    ["'@humanspeak/svelte-motion'", "'./stubs.mjs'"],
    ["'./BreadcrumbContextProvider.svelte'", "'./stubs.mjs'"],
    ["'./BreadcrumbJsonLd.svelte'", "'./stubs.mjs'"],
    ["'./SeoContextProvider.svelte'", "'./stubs.mjs'"],
    ["'./SeoH1.svelte'", "'./stubs.mjs'"],
    ["'./SeoHead.svelte'", "'./stubs.mjs'"],
    ["'../utils/json-ld.js'", JSON.stringify(jsonLdUrl)]
])

await compileComponent('../components/SeoHead.svelte', 'SeoHead.mjs', [
    ["'$app/state'", "'./app-state.mjs'"],
    ["'../utils/json-ld.js'", JSON.stringify(jsonLdUrl)]
])

await compileComponent('../components/BlogArticleJsonLd.svelte', 'BlogArticleJsonLd.mjs', [
    ["'../utils/json-ld.js'", JSON.stringify(jsonLdUrl)]
])

await compileComponent('../components/ComparisonPageV2.svelte', 'ComparisonPageV2.mjs', [
    ["'../contexts/seo.js'", JSON.stringify(seoContextUrl)],
    ["'../utils/json-ld.js'", JSON.stringify(jsonLdUrl)]
])

await compileComponent('../components/CompareIndexV2.svelte', 'CompareIndexV2.mjs', [
    ["'../contexts/seo.js'", JSON.stringify(seoContextUrl)],
    ["'../utils/json-ld.js'", JSON.stringify(jsonLdUrl)],
    ["'./BrutIndexV2.svelte'", "'./brut-index-stub.mjs'"]
])

const { default: RootLayout } = await import(`${output}/RootLayout.mjs`)
const { default: SeoHead } = await import(`${output}/SeoHead.mjs`)
const { default: BlogArticleJsonLd } = await import(`${output}/BlogArticleJsonLd.mjs`)
const { default: ComparisonPageV2 } = await import(`${output}/ComparisonPageV2.mjs`)
const { default: CompareIndexV2 } = await import(`${output}/CompareIndexV2.mjs`)

const baseConfig = {
    name: 'Test Kit',
    slug: 'test-kit',
    npmPackage: '@humanspeak/test-kit',
    repo: 'humanspeak/test-kit',
    url: 'https://test-kit.svelte.page',
    description: 'A test library for Svelte 5',
    keywords: ['svelte', 'test'],
    defaultFeatures: ['Fast'],
    fallbackStars: 42
}

function renderRootLayout(props) {
    const { head } = render(RootLayout, {
        props: {
            config: baseConfig,
            children: () => {},
            ...props
        }
    })
    const scripts = [...head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    return { head, scripts }
}

test('serializeJsonLd escapes <, U+2028, and U+2029 and wraps in ld+json script tag', () => {
    const data = {
        text: '</script><img src=x>',
        separators: 'a\u2028b\u2029c'
    }
    const payload = serializeJsonLdPayload(data)
    assert.ok(!payload.includes('<'), 'payload must escape all < characters')
    assert.ok(payload.includes('\\u003c/script>\\u003cimg'))
    assert.ok(!payload.includes('\u2028'), 'payload must escape U+2028')
    assert.ok(!payload.includes('\u2029'), 'payload must escape U+2029')
    assert.ok(payload.includes('\\u2028'))
    assert.ok(payload.includes('\\u2029'))
    assert.deepEqual(JSON.parse(payload), data)

    const wrapped = serializeJsonLd(data)
    assert.ok(wrapped.startsWith('<script type="application/ld+json">'))
    assert.ok(wrapped.endsWith('</script>'))
    assert.doesNotMatch(wrapped, /<\/script><img/i)
    const match = wrapped.match(/^<script type="application\/ld\+json">(.*)<\/script>$/s)
    assert.ok(match)
    assert.deepEqual(JSON.parse(match[1]), data)
})

test('escapeHtml escapes &, <, >, ", and single quote', () => {
    assert.equal(
        escapeHtml(`A & B <script> "quoted" 'single'`),
        'A &amp; B &lt;script&gt; &quot;quoted&quot; &#39;single&#39;'
    )
})

test('createHumanspeakOrg returns canonical Organization shape', () => {
    assert.deepEqual(createHumanspeakOrg(), {
        '@type': 'Organization',
        '@id': 'https://humanspeak.com/#org',
        name: 'Humanspeak',
        url: 'https://humanspeak.com'
    })

    assert.deepEqual(createHumanspeakOrg({ includeLogo: true }), {
        '@type': 'Organization',
        '@id': 'https://humanspeak.com/#org',
        name: 'Humanspeak',
        url: 'https://humanspeak.com',
        logo: {
            '@type': 'ImageObject',
            url: 'https://humanspeak.com/humanspeak.svg'
        }
    })

    assert.deepEqual(
        createHumanspeakOrg({
            includeLogo: false,
            sameAs: ['https://github.com/humanspeak']
        }),
        {
            '@type': 'Organization',
            '@id': 'https://humanspeak.com/#org',
            name: 'Humanspeak',
            url: 'https://humanspeak.com',
            sameAs: ['https://github.com/humanspeak']
        }
    )

    assert.equal(createHumanspeakOrg({ sameAs: [] }).sameAs, undefined)
})

test('RootLayout emits SoftwareApplication even when stars is undefined and never emits AggregateRating', () => {
    const { head, scripts } = renderRootLayout({ stars: undefined })
    assert.doesNotMatch(head, /AggregateRating/)
    assert.doesNotMatch(head, /Humanspeak, Inc\./)
    assert.equal(scripts.length, 1)

    const schema = JSON.parse(scripts[0][1])
    assert.equal(schema['@context'], 'https://schema.org')
    assert.equal(schema['@type'], 'SoftwareApplication')
    assert.equal(schema.name, baseConfig.name)
    assert.equal(schema.aggregateRating, undefined)
    assert.equal(schema.interactionStatistic, undefined)
    assert.equal(schema.codeRepository, 'https://github.com/humanspeak/test-kit')
    assert.equal(schema.downloadUrl, 'https://www.npmjs.com/package/@humanspeak/test-kit')
    assert.equal(schema.softwareVersion, undefined)
    assert.deepEqual(schema.author, {
        '@type': 'Organization',
        '@id': 'https://humanspeak.com/#org',
        name: 'Humanspeak',
        url: 'https://humanspeak.com',
        sameAs: [
            'https://github.com/humanspeak',
            'https://www.npmjs.com/package/@humanspeak/test-kit',
            'https://github.com/humanspeak/test-kit'
        ]
    })
})

test('RootLayout emits interactionStatistic (LikeAction) when stars > 0 and never emits AggregateRating', () => {
    const { head, scripts } = renderRootLayout({ stars: 123, version: '1.2.3' })
    assert.doesNotMatch(head, /AggregateRating/)
    assert.equal(scripts.length, 1)

    const schema = JSON.parse(scripts[0][1])
    assert.equal(schema.aggregateRating, undefined)
    assert.deepEqual(schema.interactionStatistic, {
        '@type': 'InteractionCounter',
        interactionType: 'https://schema.org/LikeAction',
        userInteractionCount: 123,
        name: 'GitHub stars'
    })
    assert.equal(schema.softwareVersion, '1.2.3')
})

test('RootLayout omits interactionStatistic when stars is 0', () => {
    const { scripts } = renderRootLayout({ stars: 0 })
    assert.equal(scripts.length, 1)
    const schema = JSON.parse(scripts[0][1])
    assert.equal(schema.aggregateRating, undefined)
    assert.equal(schema.interactionStatistic, undefined)
})

test('RootLayout omits npm URLs when hideNpm is true and GitHub URLs when hideGithub is true', () => {
    const { scripts } = renderRootLayout({
        config: { ...baseConfig, hideNpm: true, hideGithub: true },
        stars: 50
    })
    assert.equal(scripts.length, 1)

    const schema = JSON.parse(scripts[0][1])
    assert.equal(schema.downloadUrl, undefined)
    assert.equal(schema.codeRepository, undefined)
    assert.equal(schema.releaseNotes, undefined)
    assert.deepEqual(schema.author.sameAs, ['https://github.com/humanspeak'])
})

test('RootLayout omits SoftwareApplication when emitSoftwareApp is false', () => {
    const { scripts } = renderRootLayout({ emitSoftwareApp: false, stars: 50 })
    assert.equal(scripts.length, 0)
})

test('RootLayout escapes </script> in config fields inside SoftwareApplication JSON-LD', () => {
    const evilDescription = 'Breakout </script><img src=x> test'
    const { head, scripts } = renderRootLayout({
        config: { ...baseConfig, description: evilDescription }
    })
    assert.doesNotMatch(head, /<\/script><img/i)
    assert.equal(scripts.length, 1)
    const schema = JSON.parse(scripts[0][1])
    assert.equal(schema.description, evilDescription)
})

test('SeoHead respects ogType, markdownHref, hideNpm, and canonical Humanspeak publisher', () => {
    const { head } = render(SeoHead, {
        props: {
            config: { ...baseConfig, hideNpm: true },
            seo: { ogType: 'article', markdownHref: '/compare/foo.md' }
        }
    })
    assert.match(head, /<meta property="og:type" content="article"/)
    assert.match(
        head,
        /<link rel="alternate" type="text\/markdown" href="\/compare\/foo\.md" title="Markdown mirror"/
    )
    const scripts = [...head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    assert.equal(scripts.length, 1)
    const schema = JSON.parse(scripts[0][1])
    assert.deepEqual(schema.publisher, createHumanspeakOrg({ includeLogo: true }))
    assert.deepEqual(schema.sameAs, ['https://github.com/humanspeak/test-kit'])

    const defaultRender = render(SeoHead, {
        props: {
            config: baseConfig,
            seo: { markdownHref: 'https://evil.example/a.md' }
        }
    })
    assert.match(defaultRender.head, /<meta property="og:type" content="website"/)
    assert.doesNotMatch(defaultRender.head, /type="text\/markdown"/)
})

test('BlogArticleJsonLd resolves Person vs Humanspeak author, strips trailing slash, sets dateModified, and escapes </script>', () => {
    assert.equal(isHumanspeakOrgAuthor('Humanspeak'), true)
    assert.equal(isHumanspeakOrgAuthor('Humanspeak, Inc.'), true)
    assert.equal(isHumanspeakOrgAuthor(''), true)
    assert.equal(isHumanspeakOrgAuthor('Jason Kummerl'), false)

    const basePost = {
        slug: 'hello-world',
        title: 'Hello </script><img src=x>',
        date: '2026-01-15',
        description: 'Post desc',
        tags: ['svelte', 'seo'],
        author: 'Jason Kummerl',
        readingTime: 3,
        ogSlug: 'blog-hello'
    }
    const { head } = render(BlogArticleJsonLd, {
        props: {
            post: basePost,
            config: { ...baseConfig, url: 'https://test-kit.svelte.page/' }
        }
    })
    assert.doesNotMatch(head, /<\/script><img/i)
    const scripts = [...head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    assert.equal(scripts.length, 1)
    const schema = JSON.parse(scripts[0][1])
    assert.equal(schema.headline, basePost.title)
    assert.equal(schema.datePublished, '2026-01-15')
    assert.equal(schema.dateModified, '2026-01-15')
    assert.deepEqual(schema.author, { '@type': 'Person', name: 'Jason Kummerl' })
    assert.deepEqual(schema.publisher, createHumanspeakOrg({ includeLogo: true }))
    assert.equal(schema.mainEntityOfPage['@id'], 'https://test-kit.svelte.page/blog/hello-world')
    assert.equal(schema.image, 'https://test-kit.svelte.page/social-cards/og-blog-hello.png')

    const orgRender = render(BlogArticleJsonLd, {
        props: {
            post: { ...basePost, author: 'Humanspeak' },
            config: baseConfig
        }
    })
    const orgScripts = [
        ...orgRender.head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)
    ]
    const orgSchema = JSON.parse(orgScripts[0][1])
    assert.deepEqual(orgSchema.author, createHumanspeakOrg())
})

test('ComparisonPageV2 emits escaped Article JSON-LD with image and canonical org', () => {
    const competitor = {
        slug: 'other-lib',
        name: 'Other </script><img src=x>',
        tagline: 'Tagline',
        description: 'Description',
        type: 'Runtime',
        approach: 'Direct',
        features: [],
        prosUs: [],
        prosThem: [],
        consUs: [],
        consThem: [],
        verdict: 'Verdict',
        keywords: ['compare']
    }
    const { head } = render(ComparisonPageV2, {
        props: {
            competitor,
            others: [],
            ours: {
                name: 'Test Kit',
                npmPackage: '@humanspeak/test-kit',
                slug: 'test-kit',
                url: 'https://test-kit.svelte.page/'
            }
        }
    })
    assert.doesNotMatch(head, /<\/script><img/i)
    const scripts = [...head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    assert.equal(scripts.length, 1)
    const schema = JSON.parse(scripts[0][1])
    assert.equal(schema.image, 'https://test-kit.svelte.page/social-cards/og-compare-other-lib.png')
    assert.deepEqual(schema.author, createHumanspeakOrg())
    assert.deepEqual(schema.publisher, createHumanspeakOrg())
})

test('CompareIndexV2 HTML-escapes defaultIntro and escapes JSON-LD', () => {
    const competitor = {
        slug: 'evil',
        name: '<img src=x onerror=1> </script>',
        tagline: 'Tagline',
        description: 'Description',
        type: 'Runtime',
        approach: 'Direct',
        features: [],
        prosUs: [],
        prosThem: [],
        consUs: [],
        consThem: [],
        verdict: 'Verdict',
        keywords: ['compare']
    }
    const { body } = render(CompareIndexV2, {
        props: {
            competitors: [competitor],
            ours: {
                name: 'Test Kit',
                npmPackage: '@humanspeak/<test>',
                slug: 'test-kit',
                url: 'https://test-kit.svelte.page'
            }
        }
    })
    assert.ok(body.includes('<b>&lt;img src=x onerror=1&gt; &lt;/script&gt;</b>'))
    assert.ok(body.includes('<b>@humanspeak/&lt;test&gt;</b>'))
    assert.doesNotMatch(body, /<img src=x/)
    const scripts = [...body.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    assert.equal(scripts.length, 1)
    const schema = JSON.parse(scripts[0][1])
    assert.deepEqual(schema.publisher, createHumanspeakOrg())
})
