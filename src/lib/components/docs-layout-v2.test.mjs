import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { compile } from 'svelte/compiler'
import { render } from 'svelte/server'

const navTypesUrl = new URL('../../../dist/types/nav.js', import.meta.url).href
const jsonLdUrl = new URL('../../../dist/utils/json-ld.js', import.meta.url).href
const seoContextUrl = new URL('../../../dist/contexts/seo.js', import.meta.url).href
const breadcrumbContextUrl = new URL('../../../dist/contexts/breadcrumb.js', import.meta.url).href
const headingsUrl = new URL('../../../dist/utils/headings.js', import.meta.url).href

const navTypes = await import(navTypesUrl)
const { createHumanspeakOrg } = await import(jsonLdUrl)

const output = await mkdtemp(new URL('../../../.svelte-kit/docs-layout-v2-test-', import.meta.url))
after(() => rm(output, { recursive: true, force: true }))

await writeFile(
    `${output}/app-state.mjs`,
    `export const page = {
    url: new URL('https://test-kit.svelte.page/docs'),
    data: {}
}
`
)

await writeFile(
    `${output}/app-navigation.mjs`,
    `export const afterNavigate = () => {}
`
)

await writeFile(
    `${output}/stubs.mjs`,
    `export const enhanceCodeBlocks = () => ({})
export const MotionA = ($$renderer, $$props) => {
    const href = $$props.href ?? ''
    const cls = $$props.class ?? ''
    $$renderer.push('<a href="' + href + '" class="' + cls + '">')
    $$props.children?.($$renderer)
    $$renderer.push('</a>')
}
export function BrutLayoutStub($$renderer, $$props) {
    $$props.children?.($$renderer)
}
export function BrutIndexStub($$renderer, $$props) {
    $$props.head?.($$renderer)
    const ctas = ($$props.hero?.ctas ?? []).map((c) => '<a href="' + c.href + '">' + c.label + '</a>').join('')
    const footerHref = $$props.footer?.big?.href ?? ''
    $$renderer.push('<div data-ctas>' + ctas + '</div><a data-footer-cta href="' + footerHref + '">footer</a>')
}
export default function Noop() {}
`
)

async function compileComponent(relativePath, filename, replacements) {
    const source = await readFile(new URL(relativePath, import.meta.url), 'utf8')
    let { code } = compile(source, { filename: relativePath, generate: 'server' }).js
    for (const [from, to] of replacements) code = code.replaceAll(from, to)
    await writeFile(`${output}/${filename}`, code)
}

await compileComponent('./PagerV2.svelte', 'PagerV2.mjs', [
    ["'@humanspeak/svelte-motion'", "'./stubs.mjs'"],
    ["'$app/state'", "'./app-state.mjs'"]
])

await compileComponent('./ExampleDocLinkV2.svelte', 'ExampleDocLinkV2.mjs', [
    ["'@humanspeak/svelte-motion'", "'./stubs.mjs'"]
])

await compileComponent('./ExamplePagerV2.svelte', 'ExamplePagerV2.mjs', [
    ["'$app/state'", "'./app-state.mjs'"],
    ["'../types/nav.js'", JSON.stringify(navTypesUrl)],
    ["'./PagerV2.svelte'", "'./PagerV2.mjs'"]
])

await compileComponent('./ExampleLayoutV2.svelte', 'ExampleLayoutV2.mjs', [
    ["'../types/nav.js'", JSON.stringify(navTypesUrl)],
    [
        "import BrutLayoutV2 from './BrutLayoutV2.svelte'",
        "import { BrutLayoutStub as BrutLayoutV2 } from './stubs.mjs'"
    ],
    ["'./ExampleDocLinkV2.svelte'", "'./ExampleDocLinkV2.mjs'"],
    ["'./ExamplePagerV2.svelte'", "'./ExamplePagerV2.mjs'"]
])

await compileComponent('./CompareIndexV2.svelte', 'CompareIndexV2.mjs', [
    ["'../contexts/seo.js'", JSON.stringify(seoContextUrl)],
    ["'../utils/json-ld.js'", JSON.stringify(jsonLdUrl)],
    [
        "import BrutIndexV2 from './BrutIndexV2.svelte'",
        "import { BrutIndexStub as BrutIndexV2 } from './stubs.mjs'"
    ]
])

await compileComponent('./ComparisonPageV2.svelte', 'ComparisonPageV2.mjs', [
    ["'../contexts/seo.js'", JSON.stringify(seoContextUrl)],
    ["'../utils/json-ld.js'", JSON.stringify(jsonLdUrl)]
])

await compileComponent('./DocsLayoutV2.svelte', 'DocsLayoutV2.mjs', [
    ["'$app/navigation'", "'./app-navigation.mjs'"],
    ["'$app/state'", "'./app-state.mjs'"],
    ["'../actions/enhanceCodeBlocks.js'", "'./stubs.mjs'"],
    ["'../contexts/breadcrumb.js'", JSON.stringify(breadcrumbContextUrl)],
    ["'../contexts/seo.js'", JSON.stringify(seoContextUrl)],
    ["'../types/nav.js'", JSON.stringify(navTypesUrl)],
    ["'../utils/headings.js'", JSON.stringify(headingsUrl)],
    ["'../utils/json-ld.js'", JSON.stringify(jsonLdUrl)],
    ["'./DocSlugStrip.svelte'", "'./stubs.mjs'"],
    ["'./FooterV2.svelte'", "'./stubs.mjs'"],
    ["'./HeaderV2.svelte'", "'./stubs.mjs'"],
    ["'./SidebarV2.svelte'", "'./stubs.mjs'"],
    ["'./TableOfContentsV2.svelte'", "'./stubs.mjs'"],
    ["'./PagerV2.svelte'", "'./PagerV2.mjs'"]
])

// Thin wrapper fixture that provides SeoContext and BreadcrumbContext so tests
// can inspect context mutations during SSR.
const fixtureSource = `<script lang="ts">
    import { setBreadcrumbContext } from '${breadcrumbContextUrl}'
    import { setSeoContext } from '${seoContextUrl}'
    import DocsLayoutV2 from './DocsLayoutV2.mjs'

    const { seo, breadcrumbs, layoutProps } = $props()
    if (seo) setSeoContext(seo)
    if (breadcrumbs) setBreadcrumbContext(breadcrumbs)
</script>

<DocsLayoutV2 {...layoutProps} />
`
const fixtureCompiled = compile(fixtureSource, {
    filename: 'DocsLayoutV2Fixture.svelte',
    generate: 'server'
}).js.code
await writeFile(`${output}/DocsLayoutV2Fixture.mjs`, fixtureCompiled)

const { page } = await import(`${output}/app-state.mjs`)
const { default: DocsLayoutV2Fixture } = await import(`${output}/DocsLayoutV2Fixture.mjs`)
const { default: ExampleDocLinkV2 } = await import(`${output}/ExampleDocLinkV2.mjs`)
const { default: ExamplePagerV2 } = await import(`${output}/ExamplePagerV2.mjs`)
const { default: ExampleLayoutV2 } = await import(`${output}/ExampleLayoutV2.mjs`)
const { default: CompareIndexV2 } = await import(`${output}/CompareIndexV2.mjs`)
const { default: ComparisonPageV2 } = await import(`${output}/ComparisonPageV2.mjs`)

const baseConfig = {
    name: 'Test Kit',
    slug: 'test-kit',
    npmPackage: '@humanspeak/test-kit',
    repo: 'humanspeak/test-kit',
    url: 'https://test-kit.svelte.page/',
    description: 'A test library for Svelte 5',
    keywords: ['svelte', 'test'],
    defaultFeatures: ['Fast'],
    fallbackStars: 42
}

const sampleSections = [
    {
        title: 'Getting Started',
        items: [
            { title: 'Overview', href: '/docs/' },
            { title: 'Overview Dup', href: '/docs' },
            { title: 'Installation', href: '/docs/installation' },
            { title: 'GitHub', href: 'https://github.com/humanspeak/test-kit', external: true },
            { title: 'Examples', href: '/examples' }
        ]
    },
    {
        title: 'API',
        items: [
            { title: 'Components', href: '/docs/components/' },
            { title: 'External Docs', href: '/docs/external', external: true }
        ]
    }
]

function extractJsonLdScripts(head) {
    return [...head.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) =>
        JSON.parse(m[1])
    )
}

test('normalizeDocPath trims trailing slashes while preserving root', () => {
    assert.equal(typeof navTypes.normalizeDocPath, 'function')
    assert.equal(navTypes.normalizeDocPath('/docs/'), '/docs')
    assert.equal(navTypes.normalizeDocPath('/docs///'), '/docs')
    assert.equal(navTypes.normalizeDocPath('/docs'), '/docs')
    assert.equal(navTypes.normalizeDocPath('/docs/getting-started/'), '/docs/getting-started')
    assert.equal(navTypes.normalizeDocPath('/'), '/')
})

test('deriveDocsPagerItems flattens internal /docs nav items in order and deduplicates by normalized href', () => {
    assert.equal(typeof navTypes.deriveDocsPagerItems, 'function')
    assert.deepEqual(navTypes.deriveDocsPagerItems(sampleSections), [
        { href: '/docs', label: 'Overview' },
        { href: '/docs/installation', label: 'Installation' },
        { href: '/docs/components', label: 'Components' }
    ])
})

test('DocsLayoutV2 normalizes trailing slashes, renders visible FAQs, escapes JSON-LD, and defaults siteUrl to config.url', () => {
    page.url = new URL('https://test-kit.svelte.page/docs/')
    page.data = {
        title: 'Intro </script><img src=x>',
        description: 'Getting started with Test Kit'
    }

    const seo = {}
    const breadcrumbs = { breadcrumbs: [] }
    const faqs = [
        { q: 'Does it escape </script><img src=x>?', a: 'Yes, safely in JSON-LD and DOM.' },
        { q: 'Does it support Svelte 5?', a: 'Yes, built natively with runes.' }
    ]

    const { head, body } = render(DocsLayoutV2Fixture, {
        props: {
            seo,
            breadcrumbs,
            layoutProps: {
                config: baseConfig,
                favicon: '/favicon.svg',
                sections: sampleSections,
                faqs,
                faqRoute: '/docs',
                sitemapManifest: { '/docs': '2026-04-01' },
                children: ($$renderer) => {
                    $$renderer.push('<p>Doc body content</p>')
                }
            }
        }
    })

    // Escaping check — raw </script><img must never appear in head or body
    assert.doesNotMatch(head, /<\/script><img/i)
    assert.doesNotMatch(body, /<\/script><img/i)

    const schemas = extractJsonLdScripts(head)
    assert.equal(schemas.length, 2, 'should emit both TechArticle and FAQPage JSON-LD')

    const techArticle = schemas.find((s) => s['@type'] === 'TechArticle')
    assert.ok(techArticle, 'TechArticle JSON-LD should be emitted')
    assert.equal(techArticle.headline, 'Intro </script><img src=x>')
    assert.equal(
        techArticle.url,
        'https://test-kit.svelte.page/docs',
        'TechArticle.url should default siteUrl to config.url without double slashes'
    )
    assert.equal(
        techArticle.dateModified,
        '2026-04-01',
        'sitemapManifest lookup should match normalized pathname'
    )
    assert.deepEqual(techArticle.author, createHumanspeakOrg())
    assert.deepEqual(techArticle.publisher, createHumanspeakOrg())
    assert.deepEqual(techArticle.about, {
        '@type': 'SoftwareApplication',
        name: baseConfig.name,
        url: baseConfig.url
    })

    const faqSchema = schemas.find((s) => s['@type'] === 'FAQPage')
    assert.ok(faqSchema, 'FAQPage JSON-LD should match faqRoute even with trailing slash')
    assert.equal(faqSchema.mainEntity.length, 2)
    assert.equal(faqSchema.mainEntity[0].name, faqs[0].q)
    assert.equal(faqSchema.mainEntity[0].acceptedAnswer.text, faqs[0].a)

    // Visible FAQ DOM section rendered alongside FAQPage JSON-LD
    assert.match(
        body,
        /<section[^>]*class="[^"]*dk-docs-faq[^"]*"[^>]*aria-labelledby="dk-faq-heading"/
    )
    assert.match(body, /<h2[^>]*id="dk-faq-heading"[^>]*>Frequently Asked Questions<\/h2>/)
    assert.ok(body.includes('Yes, safely in JSON-LD and DOM.'))
    assert.ok(body.includes('Does it support Svelte 5?'))
    assert.ok(body.includes('Yes, built natively with runes.'))

    // SEO context updated for article + markdown mirror
    assert.equal(seo.ogType, 'article')
    assert.equal(seo.markdownHref, '/docs/index.md')

    // Auto-derived PagerV2 rendered when pager prop is omitted
    assert.match(body, /aria-label="Docs pagination"/)
    assert.ok(body.includes('Installation'))
})

test('DocsLayoutV2 respects showVisibleFaqs=false, pager=false, custom pager snippet, and non-faqRoute markdownHref', () => {
    page.url = new URL('https://test-kit.svelte.page/docs/installation/')
    page.data = { title: 'Installation', description: 'How to install' }

    const seo = {}
    const faqs = [{ q: 'Q1?', a: 'A1.' }]

    const { head: nonFaqHead, body: nonFaqBody } = render(DocsLayoutV2Fixture, {
        props: {
            seo,
            layoutProps: {
                config: baseConfig,
                favicon: '/favicon.svg',
                sections: sampleSections,
                faqs,
                faqRoute: '/docs',
                pager: false,
                children: () => {}
            }
        }
    })
    assert.equal(seo.ogType, 'article')
    assert.equal(seo.markdownHref, '/docs/installation.md')
    assert.doesNotMatch(nonFaqHead, /FAQPage/)
    assert.doesNotMatch(nonFaqBody, /dk-docs-faq/)
    assert.doesNotMatch(nonFaqBody, /Docs pagination/)

    // On faqRoute with showVisibleFaqs=false and custom pager snippet
    page.url = new URL('https://test-kit.svelte.page/docs')
    const { head: hiddenFaqHead, body: hiddenFaqBody } = render(DocsLayoutV2Fixture, {
        props: {
            layoutProps: {
                config: baseConfig,
                favicon: '/favicon.svg',
                sections: sampleSections,
                faqs,
                faqRoute: '/docs',
                showVisibleFaqs: false,
                pager: ($$renderer) => {
                    $$renderer.push('<nav data-custom-pager>Custom</nav>')
                },
                children: () => {}
            }
        }
    })
    assert.match(hiddenFaqHead, /FAQPage/)
    assert.doesNotMatch(hiddenFaqBody, /dk-docs-faq/)
    assert.ok(hiddenFaqBody.includes('data-custom-pager'))
    assert.doesNotMatch(hiddenFaqBody, /Docs pagination/)
})

test('ExampleDocLinkV2 renders related docs link and hides when href or label/title missing', () => {
    const { body: shown } = render(ExampleDocLinkV2, {
        props: { href: '/docs/spring', title: 'Spring' }
    })
    assert.match(shown, /aria-label="Related documentation"/)
    assert.ok(shown.includes('// related docs'))
    assert.ok(shown.includes('Read the Spring docs ↗'))
    assert.ok(shown.includes('href="/docs/spring"'))

    const { body: custom } = render(ExampleDocLinkV2, {
        props: {
            href: '/docs/spring',
            kicker: '// api reference',
            label: 'Open Spring API ↗',
            ariaLabel: 'Spring API docs'
        }
    })
    assert.match(custom, /aria-label="Spring API docs"/)
    assert.ok(custom.includes('// api reference'))
    assert.ok(custom.includes('Open Spring API ↗'))

    const { body: noHref } = render(ExampleDocLinkV2, {
        props: { href: null, title: 'Spring' }
    })
    assert.doesNotMatch(noHref, /<nav/)

    const { body: noTitleOrLabel } = render(ExampleDocLinkV2, {
        props: { href: '/docs/spring' }
    })
    assert.doesNotMatch(noTitleOrLabel, /<nav/)
})

test('ExamplePagerV2 renders on /examples/<slug> detail routes and hides on /examples index', () => {
    const items = [
        { href: '/examples/alpha', label: 'alpha.' },
        { href: '/examples/beta', label: 'beta.' }
    ]

    page.url = new URL('https://test-kit.svelte.page/examples')
    const { body: indexBody } = render(ExamplePagerV2, { props: { items } })
    assert.doesNotMatch(indexBody, /Example pagination/)

    page.url = new URL('https://test-kit.svelte.page/examples/alpha/')
    const { body: detailBody } = render(ExamplePagerV2, { props: { items } })
    assert.match(detailBody, /aria-label="Example pagination"/)
    assert.ok(detailBody.includes('example'))
    assert.ok(detailBody.includes('beta.'))
})

test('ExampleLayoutV2 mounts optional docLink and pagerItems cleanly', () => {
    page.url = new URL('https://test-kit.svelte.page/examples/alpha')
    const { body } = render(ExampleLayoutV2, {
        props: {
            config: baseConfig,
            favicon: '/favicon.svg',
            docLink: { href: '/docs/alpha', title: 'Alpha' },
            pagerItems: [
                { href: '/examples/alpha', label: 'alpha.' },
                { href: '/examples/beta', label: 'beta.' }
            ],
            children: ($$renderer) => {
                $$renderer.push('<div data-demo>Demo</div>')
            }
        }
    })
    assert.ok(body.includes('data-demo'))
    assert.ok(body.includes('Read the Alpha docs ↗'))
    assert.match(body, /aria-label="Example pagination"/)
})

test('CompareIndexV2 and ComparisonPageV2 default getStartedHref to ours.docsBaseHref ?? "/docs"', () => {
    const competitor = {
        slug: 'other-lib',
        name: 'Other Lib',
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
    const oursWithDocsBase = {
        name: 'Test Kit',
        npmPackage: '@humanspeak/test-kit',
        slug: 'test-kit',
        url: 'https://test-kit.svelte.page',
        docsBaseHref: '/docs/getting-started'
    }

    const { body: indexDefault } = render(CompareIndexV2, {
        props: { competitors: [competitor], ours: oursWithDocsBase }
    })
    assert.ok(indexDefault.includes('href="/docs/getting-started"'))

    const { body: indexOverride } = render(CompareIndexV2, {
        props: {
            competitors: [competitor],
            ours: oursWithDocsBase,
            getStartedHref: '/docs/custom'
        }
    })
    assert.ok(indexOverride.includes('href="/docs/custom"'))
    assert.ok(!indexOverride.includes('href="/docs/getting-started"'))

    const { body: pageDefault } = render(ComparisonPageV2, {
        props: { competitor, others: [], ours: oursWithDocsBase }
    })
    assert.ok(pageDefault.includes('href="/docs/getting-started"'))

    const { body: pageOverride } = render(ComparisonPageV2, {
        props: {
            competitor,
            others: [],
            ours: oursWithDocsBase,
            getStartedHref: '/docs/custom'
        }
    })
    assert.ok(pageOverride.includes('href="/docs/custom"'))
    assert.ok(!pageOverride.includes('href="/docs/getting-started"'))
})
