import assert from 'node:assert/strict'
import { test } from 'node:test'

const { rehypeHeadingIds, rehypeKeepCase, docsKitRehypePlugins } = await import(
    new URL('../../../dist/mdsvex/index.js', import.meta.url).href
)
const { extractHeadings } = await import(
    new URL('../../../dist/utils/headings.js', import.meta.url).href
)

const h = (tagName, children, properties) => ({ type: 'element', tagName, properties, children })
const t = (value) => ({ type: 'text', value })
const raw = (value) => ({ type: 'raw', value })

test('rehypeHeadingIds assigns deterministic github-slugger IDs to h1–h6 including nested code, raw nodes, and HTML entities', () => {
    const tree = {
        type: 'root',
        children: [
            h('h1', [t('Getting Started')]),
            h('h2', [t('Using '), h('code', [t('createTable')])]),
            h('h3', [t('Inline '), raw('<code>useSortable</code>'), t(' hook')]),
            h('h4', [t('Props &amp; Config')]),
            h('h5', [raw('<span>It&#39;s &quot;Quoted&quot; &amp; &#x27;Escaped&#x27;</span>')]),
            h('h6', [raw('<code>Readable&lt;Attrs&gt;</code> &amp; &#65;&#x42;')])
        ]
    }

    rehypeHeadingIds()(tree)

    assert.deepEqual(
        tree.children.map((node) => node.properties.id),
        [
            'getting-started',
            'using-createtable',
            'inline-usesortable-hook',
            'props--config',
            'its-quoted--escaped',
            'readableattrs--ab'
        ]
    )
})

test('rehypeHeadingIds preserves pre-existing properties.id and avoids duplicates', () => {
    const tree = {
        type: 'root',
        children: [
            h('h2', [t('Usage')], { id: 'usage' }),
            h('h2', [t('Usage')]),
            h('h2', [t('Custom Section')], { id: 'custom-anchor', className: ['lead'] }),
            h('h2', [t('Custom Anchor')])
        ]
    }

    rehypeHeadingIds()(tree)

    assert.equal(tree.children[0].properties.id, 'usage')
    assert.equal(tree.children[1].properties.id, 'usage-1')
    assert.equal(tree.children[2].properties.id, 'custom-anchor')
    assert.deepEqual(tree.children[2].properties.className, ['lead'])
    assert.equal(tree.children[3].properties.id, 'custom-anchor-1')
})

test('rehypeHeadingIds deduplicates repeated headings across nested elements', () => {
    const tree = {
        type: 'root',
        children: [
            h('h2', [t('Options')]),
            h('section', [h('h3', [t('Options')]), h('h4', [t('Options')])])
        ]
    }

    rehypeHeadingIds()(tree)

    assert.equal(tree.children[0].properties.id, 'options')
    assert.equal(tree.children[1].children[0].properties.id, 'options-1')
    assert.equal(tree.children[1].children[1].properties.id, 'options-2')
})

test('rehypeHeadingIds falls back to heading-<index> for empty headings', () => {
    const tree = {
        type: 'root',
        children: [h('h1', [t('Intro')]), h('h2', []), h('h3', [t('   ')])]
    }

    rehypeHeadingIds()(tree)

    assert.equal(tree.children[0].properties.id, 'intro')
    assert.equal(tree.children[1].properties.id, 'heading-1')
    assert.equal(tree.children[2].properties.id, 'heading-2')
})

test('rehypeHeadingIds leaves non-heading elements untouched', () => {
    const tree = {
        type: 'root',
        children: [
            h('p', [t('Usage')]),
            h('div', [h('span', [t('Options')])]),
            h('h2', [t('Usage')])
        ]
    }

    rehypeHeadingIds()(tree)

    assert.equal(tree.children[0].properties, undefined)
    assert.equal(tree.children[1].properties, undefined)
    assert.equal(tree.children[1].children[0].properties, undefined)
    assert.equal(tree.children[2].properties.id, 'usage')
})

test('docsKitRehypePlugins exports [rehypeHeadingIds, rehypeKeepCase] and composes both transforms', () => {
    assert.deepEqual(docsKitRehypePlugins, [rehypeHeadingIds, rehypeKeepCase])

    const tree = {
        type: 'root',
        children: [h('h2', [t('createColumns')]), h('h2', [t('Usage')])]
    }

    for (const plugin of docsKitRehypePlugins) {
        plugin()(tree)
    }

    assert.equal(tree.children[0].properties.id, 'createcolumns')
    assert.deepEqual(tree.children[0].properties.className, ['dk-keep-case'])
    assert.equal(tree.children[1].properties.id, 'usage')
    assert.equal(tree.children[1].properties.className, undefined)
})

test('rehypeHeadingIds and extractHeadings produce identical slugs for the same heading list', () => {
    const fixtures = [
        { tag: 'h1', text: 'Getting Started' },
        { tag: 'h2', text: 'Installation & Setup' },
        { tag: 'h2', text: 'createColumns' },
        { tag: 'h3', text: 'Usage', id: 'usage' },
        { tag: 'h3', text: 'Usage' },
        { tag: 'h3', text: 'Options' },
        { tag: 'h4', text: 'Options' },
        { tag: 'h4', text: '   ' },
        { tag: 'h5', text: 'API: attrs() => Readable<Attrs>' }
    ]

    const hastTree = {
        type: 'root',
        children: fixtures.map((f) => h(f.tag, [t(f.text)], f.id ? { id: f.id } : undefined))
    }
    rehypeHeadingIds()(hastTree)
    const rehypeIds = hastTree.children.map((node) => node.properties.id)

    const domElements = fixtures.map((f) => ({
        tagName: f.tag.toUpperCase(),
        textContent: f.text,
        id: f.id ?? ''
    }))
    const mockContainer = {
        querySelectorAll: () => domElements
    }
    const domIds = extractHeadings(mockContainer).map((heading) => heading.id)

    assert.deepEqual(rehypeIds, domIds)
})
