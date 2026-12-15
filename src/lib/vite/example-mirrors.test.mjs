import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { exampleMirrorsPlugin } from '../../../dist/vite/index.js'
import {
    decodeStringBody,
    extractConstArray,
    findConstArray,
    notesFromSnippet,
    parseBarCells,
    parseCodeSamples,
    parseSnippets,
    readBalanced,
    splitTopLevelArguments,
    splitTopLevelObjects
} from '../../../dist/vite/svelte-source-parser.js'

const SITE = 'https://example.test'

const runBuildStart = async (plugin) => {
    const hook = plugin.buildStart
    await (typeof hook === 'function' ? hook : hook.handler).call({})
}

const createFixture = async (t, files) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-example-mirrors-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    for (const [rel, content] of Object.entries(files)) {
        const abs = join(root, rel)
        await mkdir(join(abs, '..'), { recursive: true })
        await writeFile(abs, content, 'utf8')
    }
    return root
}

test('characterization: parses curated index and example page with sections, notes, barCells, and transitive demo files', async (t) => {
    const root = await createFixture(t, {
        'src/routes/examples/+page.svelte': `<script lang="ts">
    const examples = [
        {
            slug: 'basic',
            title: 'Basic Demo',
            tag: 'CORE',
            description: 'A basic interactive example.'
        }
    ]
</script>
`,
        'src/routes/examples/basic/+page.svelte': `<script lang="ts">
    seo.title = 'Basic Demo | Examples | Test'
    seo.description = 'Demonstrates basic usage and helpers.'
    seo.h1 = { title: 'Basic Demo' }

    const sections = [
        {
            figId: 'FIG.01',
            tag: 'CORE',
            title: { prefix: 'Basic ', accent: 'Counter', suffix: ' Setup' },
            description: 'A minimal counter with a helper component.',
            notes: basicNotes,
            barCells: [
                { k: 'State', v: 'Reactive' },
                { k: 'Files', v: '2 components' }
            ],
            codeSnippet: basicCode
        }
    ]
</script>

{#snippet basicNotes()}
    <ul>
        <li>Uses <code>{'$state(0)'}</code> for local reactivity.</li>
        <li>See <a href="/docs/api">the API docs</a> for details.</li>
    </ul>
{/snippet}

{#snippet basicCode()}
    <CodeReferenceV2
        samples={[
            demoCodeSample('basic/demos/Default.svelte', 'default', 'Default.svelte')
        ]}
    />
{/snippet}
`,
        'src/lib/examples/basic/demos/Default.svelte': `<script lang="ts">
    import Helper from './Helper.svelte'
    let count = $state(0)
</script>

<Helper {count} />
`,
        'src/lib/examples/basic/demos/Helper.svelte': `<script lang="ts">
    let { count }: { count: number } = $props()
</script>

<span>{count}</span>
`
    })

    await runBuildStart(exampleMirrorsPlugin({ root, siteUrl: SITE }))

    const indexPath = join(root, 'static/examples.md')
    const pagePath = join(root, 'static/examples/basic.md')
    assert.ok(existsSync(indexPath), 'static/examples.md is written')
    assert.ok(existsSync(pagePath), 'static/examples/basic.md is written')

    const indexMd = await readFile(indexPath, 'utf8')
    assert.match(indexMd, /# Interactive Examples/)
    assert.match(
        indexMd,
        /\[Basic Demo\]\(https:\/\/example\.test\/examples\/basic\.md\).*tag: `CORE`/
    )

    const pageMd = await readFile(pagePath, 'utf8')
    assert.match(pageMd, /# Basic Demo/)
    assert.match(pageMd, /## FIG\.01: Basic Counter Setup/)
    assert.match(
        pageMd,
        /\*\*Metadata:\*\* tag: `CORE` \| State: `Reactive` \| Files: `2 components`/
    )
    assert.match(pageMd, /- Uses `\$state\(0\)` for local reactivity\./)
    assert.match(pageMd, /- See \[the API docs\]\(\/docs\/api\) for details\./)
    assert.match(pageMd, /#### Default\.svelte/)
    assert.match(pageMd, /import Helper from '\.\/Helper\.svelte'/)
    assert.match(pageMd, /#### Helper\.svelte/)
    assert.match(pageMd, /<span>\{count\}<\/span>/)
})

test('rejects path traversal in demoCodeSample sample.key outside demoDir', async (t) => {
    const root = await createFixture(t, {
        'outside.svelte': '<p>SECRET_OUTSIDE_CONTENT</p>\n',
        'src/routes/examples/escape/+page.svelte': `<script lang="ts">
    seo.title = 'Escape | Examples | Test'
    seo.description = 'Attempt traversal.'

    const sections = [
        {
            figId: 'FIG.01',
            tag: 'SEC',
            title: { prefix: 'Escape' },
            description: 'Should never read outside demoDir.',
            codeSnippet: escapeCode
        }
    ]
</script>

{#snippet escapeCode()}
    <CodeReferenceV2
        samples={[
            demoCodeSample('../../../outside.svelte', 'escape', 'Escape.svelte')
        ]}
    />
{/snippet}
`
    })

    await assert.rejects(
        () => runBuildStart(exampleMirrorsPlugin({ root, siteUrl: SITE })),
        /escapes|outside|demoDir|traversal/i
    )
    const mirrorPath = join(root, 'static/examples/escape.md')
    if (existsSync(mirrorPath)) {
        const content = await readFile(mirrorPath, 'utf8')
        assert.doesNotMatch(content, /SECRET_OUTSIDE_CONTENT/)
    }
})

test('extracts outer snippet cleanly when it contains a nested {#snippet} block', async (t) => {
    const root = await createFixture(t, {
        'src/routes/examples/nested/+page.svelte': `<script lang="ts">
    seo.title = 'Nested | Examples | Test'
    seo.description = 'Tests nested snippets.'

    const sections = [
        {
            figId: 'FIG.01',
            tag: 'NESTED',
            title: { prefix: 'Nested' },
            description: 'Snippet with nested child snippet.',
            codeSnippet: code
        }
    ]
</script>

{#snippet code()}
    {#snippet inner()}
        <span>inner snippet</span>
    {/snippet}
    <CodeReferenceV2
        samples={[
            demoCodeSample('nested/demos/Default.svelte', 'default', 'Default.svelte')
        ]}
    />
{/snippet}
`,
        'src/lib/examples/nested/demos/Default.svelte': '<p>Nested demo works</p>\n'
    })

    await runBuildStart(exampleMirrorsPlugin({ root, siteUrl: SITE }))

    const pageMd = await readFile(join(root, 'static/examples/nested.md'), 'utf8')
    assert.match(pageMd, /#### Default\.svelte/)
    assert.match(pageMd, /<p>Nested demo works<\/p>/)
})

test('decodes escaped backslash followed by n as literal \\n rather than backslash plus newline', async (t) => {
    const root = await createFixture(t, {
        'src/routes/examples/escapes/+page.svelte': `<script lang="ts">
    seo.title = 'Escapes | Examples | Test'
    seo.description = 'Tests string literal unescaping.'

    const sections = [
        {
            figId: 'FIG.01',
            tag: 'ESC',
            title: { prefix: 'Escapes' },
            description: 'Keep literal line1\\\\nline2 intact.',
            barCells: [
                { k: 'Pattern', v: 'line1\\\\nline2' }
            ]
        }
    ]
</script>
`
    })

    await runBuildStart(exampleMirrorsPlugin({ root, siteUrl: SITE }))

    const pageMd = await readFile(join(root, 'static/examples/escapes.md'), 'utf8')
    assert.match(pageMd, /Keep literal line1\\nline2 intact\./)
    assert.match(pageMd, /Pattern: `line1\\nline2`/)
})

test('prunes stale markdown mirrors while preserving unrelated files and deduplicates concurrent buildStart', async (t) => {
    const root = await createFixture(t, {
        'src/routes/examples/basic/+page.svelte': `<script lang="ts">
    seo.title = 'Basic | Examples | Test'
    seo.description = 'Basic page.'
    const sections = [
        {
            figId: 'FIG.01',
            tag: 'CORE',
            title: { prefix: 'Basic' },
            description: 'Basic section.'
        }
    ]
</script>
`,
        'static/examples/stale.md': 'stale mirror\n',
        'static/examples/keep.txt': 'unrelated file\n',
        'static/examples/assets/icon.txt': 'asset\n'
    })

    const p1 = exampleMirrorsPlugin({ root, siteUrl: SITE })
    const p2 = exampleMirrorsPlugin({ root, siteUrl: SITE })
    await Promise.all([runBuildStart(p1), runBuildStart(p2)])

    assert.ok(existsSync(join(root, 'static/examples/basic.md')))
    assert.ok(existsSync(join(root, 'static/examples/keep.txt')))
    assert.ok(existsSync(join(root, 'static/examples/assets/icon.txt')))
    assert.equal(existsSync(join(root, 'static/examples/stale.md')), false)
})

test('skips buildStart under VITEST=true unless runInVitest is enabled', async (t) => {
    const root = await createFixture(t, {
        'src/routes/examples/basic/+page.svelte': `<script lang="ts">
    seo.title = 'Basic | Examples | Test'
    seo.description = 'Basic page.'
    const sections = []
</script>
`
    })

    const prevVitest = process.env.VITEST
    t.after(() => {
        if (prevVitest === undefined) delete process.env.VITEST
        else process.env.VITEST = prevVitest
    })
    process.env.VITEST = 'true'

    await runBuildStart(exampleMirrorsPlugin({ root, siteUrl: SITE }))
    assert.equal(existsSync(join(root, 'static/examples.md')), false)

    await runBuildStart(exampleMirrorsPlugin({ root, siteUrl: SITE, runInVitest: true }))
    assert.ok(existsSync(join(root, 'static/examples.md')))
})

test('svelte-source-parser pure helpers handle nested snippets, single-pass escapes, arrays, and args', () => {
    const snippets = parseSnippets(
        '{#snippet outer()}before{#snippet inner(x)}mid{/snippet}after{/snippet}{#snippet sib()}ok{/snippet}'
    )
    assert.equal(snippets.get('outer'), 'before{#snippet inner(x)}mid{/snippet}after')
    assert.equal(snippets.get('sib'), 'ok')

    assert.equal(decodeStringBody('line1\\\\nline2', "'"), 'line1\\nline2')
    assert.equal(decodeStringBody('line1\\nline2', "'"), 'line1\nline2')
    assert.equal(decodeStringBody('tab\\there\\\\tliteral', '"'), 'tab\there\\tliteral')
    assert.equal(decodeStringBody("it\\'s \\\\'", "'"), "it's \\'")

    const src = 'const items = [{ a: 1 }, { b: [2, 3] }]'
    assert.equal(findConstArray(src, 'missing'), null)
    const arr = extractConstArray(src, 'items')
    assert.deepEqual(splitTopLevelObjects(arr), [' a: 1 ', ' b: [2, 3] '])
    assert.deepEqual(splitTopLevelArguments("'a, b', fn(1, 2), /* c, d */ 'e'"), [
        "'a, b'",
        'fn(1, 2)',
        "/* c, d */ 'e'"
    ])
    assert.equal(readBalanced('(a(b)c)', 0, '(', ')'), 'a(b)c')

    assert.deepEqual(parseCodeSamples("demoCodeSample('a/b.svelte', 'id', 'Label')"), [
        { key: 'a/b.svelte', id: 'id', label: 'Label' }
    ])
    assert.deepEqual(parseBarCells("[{ k: 'A', v: 'line1\\\\nline2' }]"), [
        { key: 'A', value: 'line1\\nline2' }
    ])
    assert.deepEqual(notesFromSnippet('<ul><li>Hello <code>{"foo"}</code></li></ul>'), [
        'Hello `foo`'
    ])
})
