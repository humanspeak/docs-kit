import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { buildDemoLoadersTs, buildVirtualDemoTypesDts } from '../../../dist/vite/demo-codegen.js'
import {
    findMatchingClose,
    stripDocsKitChrome,
    stripMarkedComments,
    stripOrphanCSSRules,
    unwrapMarkedElements
} from '../../../dist/vite/demo-strip.js'
import { demoManifestPlugin } from '../../../dist/vite/index.js'

const runBuildStart = async (plugin) => {
    const hook = plugin.buildStart
    await (typeof hook === 'function' ? hook : hook.handler).call({})
}

const runResolveId = (plugin, id) => {
    const hook = plugin.resolveId
    return (typeof hook === 'function' ? hook : hook.handler).call({}, id)
}

const runLoad = async (plugin, id) => {
    const hook = plugin.load
    return (typeof hook === 'function' ? hook : hook.handler).call({}, id)
}

const parseVirtualModule = (code) => {
    assert.equal(typeof code, 'string')
    const match = /^export default ([\s\S]+);\n?$/.exec(code)
    assert.ok(match, 'virtual module exports default JSON payload')
    return JSON.parse(match[1])
}

const createFixture = async (t, files) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-demo-manifest-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    for (const [rel, content] of Object.entries(files)) {
        const abs = join(root, rel)
        await mkdir(join(abs, '..'), { recursive: true })
        await writeFile(abs, content, 'utf8')
    }
    return root
}

test('characterization: split mode scans demos, walks transitive imports, strips chrome, emits files, and resolves virtual modules', async (t) => {
    const root = await createFixture(t, {
        'src/lib/examples/foo/demos/Default.svelte': `<script lang="ts">
    import Helper from './Helper.svelte'
    /* dk-strip: internal maintainer note */
    let count = $state(0)
</script>

<!-- dk-strip: positioning wrapper -->
<div class="dk-demo-shell">
    <Helper {count} />
</div>

<style>
    .dk-demo-shell {
        display: grid;
        place-items: center;
    }

    .keep-me {
        color: red;
    }
</style>
`,
        'src/lib/examples/foo/demos/Helper.svelte': `<script lang="ts">
    let { count }: { count: number } = $props()
</script>

<button type="button">{count}</button>
`
    })

    const plugin = demoManifestPlugin({ root, split: true })
    await runBuildStart(plugin)

    const manifestPath = join(root, 'src/lib/demo-manifest.json')
    const loadersPath = join(root, 'src/lib/demo-loaders.ts')
    const typesPath = join(root, 'src/lib/demo-virtual.d.ts')

    assert.ok(existsSync(manifestPath), 'demo-manifest.json is written')
    assert.ok(existsSync(loadersPath), 'demo-loaders.ts is written')
    assert.ok(existsSync(typesPath), 'demo-virtual.d.ts is written')

    const index = JSON.parse(await readFile(manifestPath, 'utf8'))
    assert.deepEqual(Object.keys(index).sort(), [
        'foo/demos/Default.svelte',
        'foo/demos/Helper.svelte'
    ])
    assert.equal(
        index['foo/demos/Default.svelte'].importPath,
        'virtual:docs-kit/demo/foo/demos/Default.svelte'
    )
    assert.ok(index['foo/demos/Default.svelte'].codeBytes > 0)
    assert.ok(index['foo/demos/Default.svelte'].htmlBytes > 0)

    const loadersTs = await readFile(loadersPath, 'utf8')
    assert.match(loadersTs, /virtual:docs-kit\/demo\/foo\/demos\/Default\.svelte/)
    assert.match(loadersTs, /virtual:docs-kit\/demo\/foo\/demos\/Helper\.svelte/)
    assert.match(
        loadersTs,
        /foo\/demos\/Default\.svelte['"]\s*:\s*\[['"]foo\/demos\/Helper\.svelte['"]\]/
    )

    const typesDts = await readFile(typesPath, 'utf8')
    assert.match(typesDts, /declare module ['"]virtual:docs-kit\/demo\/\*['"]/)

    const resolvedId = runResolveId(plugin, 'virtual:docs-kit/demo/foo/demos/Default.svelte')
    assert.ok(resolvedId, 'resolveId resolves virtual demo module')
    const loaded = parseVirtualModule(await runLoad(plugin, resolvedId))
    assert.equal(loaded.lang, 'svelte')
    assert.doesNotMatch(loaded.code, /dk-strip/)
    assert.doesNotMatch(loaded.code, /dk-demo-shell/)
    assert.match(loaded.code, /<Helper \{count\} \/>/)
    assert.match(loaded.code, /\.keep-me/)
    assert.match(loaded.html.light, /<pre/)
    assert.match(loaded.html.dark, /<pre/)
})

test('custom virtualPrefix appears in generated demo-virtual.d.ts', async (t) => {
    const root = await createFixture(t, {
        'src/lib/examples/foo/demos/Default.svelte': '<p>Hello</p>\n'
    })

    const plugin = demoManifestPlugin({
        root,
        split: true,
        virtualPrefix: 'virtual:custom-demo/'
    })
    await runBuildStart(plugin)

    const typesDts = await readFile(join(root, 'src/lib/demo-virtual.d.ts'), 'utf8')
    assert.match(typesDts, /declare module ['"]virtual:custom-demo\/\*['"]/)
    assert.doesNotMatch(typesDts, /virtual:docs-kit\/demo\/\*/)
})

test('strips marked wrapper whose closing tag contains whitespace without corrupting surrounding markup', async (t) => {
    const root = await createFixture(t, {
        'src/lib/examples/foo/demos/Default.svelte':
            '<div class="dk-demo-shell"><p>Inner</p></div   ><p>After</p>\n'
    })

    const plugin = demoManifestPlugin({ root, split: true })
    await runBuildStart(plugin)

    const resolvedId = runResolveId(plugin, 'virtual:docs-kit/demo/foo/demos/Default.svelte')
    const loaded = parseVirtualModule(await runLoad(plugin, resolvedId))
    assert.doesNotMatch(loaded.code, /dk-demo-shell/)
    assert.doesNotMatch(loaded.code, /<\/d\b|<\/div/)
    assert.match(loaded.code, /<p>Inner<\/p>/)
    assert.match(loaded.code, /<p>After<\/p>/)
})

test('deduplicates concurrent and repeated buildStart calls for the same options without re-highlighting', async (t) => {
    const root = await createFixture(t, {
        'src/lib/examples/foo/demos/Default.svelte': '<div class="dk-demo-shell" />\n<p>Probe</p>\n'
    })

    let warnCount = 0
    const origWarn = console.warn
    t.after(() => {
        console.warn = origWarn
    })
    console.warn = (...args) => {
        if (String(args[0] ?? '').includes('stripWrappers: self-closing')) {
            warnCount += 1
        }
    }

    const p1 = demoManifestPlugin({ root, split: true })
    const p2 = demoManifestPlugin({ root, split: true })
    await Promise.all([runBuildStart(p1), runBuildStart(p2)])

    assert.equal(warnCount, 1, 'concurrent client+SSR buildStart passes only process once')

    await runBuildStart(p2)
    assert.equal(warnCount, 1, 'repeated buildStart with unchanged content hits entry cache')

    await writeFile(
        join(root, 'src/lib/examples/foo/demos/Default.svelte'),
        '<div class="dk-demo-shell" />\n<p>Updated Probe</p>\n',
        'utf8'
    )
    await runBuildStart(p2)
    assert.equal(warnCount, 2, 'modified file invalidates content-hash cache and re-processes')
})

test('skips buildStart under VITEST=true unless runInVitest is enabled', async (t) => {
    const root = await createFixture(t, {
        'src/lib/examples/foo/demos/Default.svelte': '<p>Vitest guard</p>\n'
    })

    const prevVitest = process.env.VITEST
    t.after(() => {
        if (prevVitest === undefined) delete process.env.VITEST
        else process.env.VITEST = prevVitest
    })
    process.env.VITEST = 'true'

    await runBuildStart(demoManifestPlugin({ root, split: true }))
    assert.equal(existsSync(join(root, 'src/lib/demo-manifest.json')), false)

    await runBuildStart(demoManifestPlugin({ root, split: true, runInVitest: true }))
    assert.ok(existsSync(join(root, 'src/lib/demo-manifest.json')))
})

test('demo-strip pure helpers handle nested tags, whitespace closes, comments, CSS, and docs-kit chrome', () => {
    const html = '<div class="dk-demo-shell"><div>nested</div><div /></div  ><p>tail</p>'
    const openEnd = html.indexOf('>') + 1
    const closeIdx = findMatchingClose(html, 'div', openEnd)
    assert.equal(html.slice(closeIdx, closeIdx + 8), '</div  >')
    assert.equal(
        unwrapMarkedElements(html, ['dk-demo-shell']),
        '<div>nested</div><div /><p>tail</p>'
    )

    assert.equal(
        stripMarkedComments('<!-- dk-strip: bye --><!-- keep -->/* dk-strip: gone */', [
            'dk-strip'
        ]),
        '<!-- keep -->'
    )
    assert.equal(
        stripOrphanCSSRules('<style>\n.dk-demo-shell { color: red; }\n</style>', ['dk-demo-shell']),
        ''
    )
    const strippedChrome = stripDocsKitChrome(
        [
            "import { DemoSplitV2 } from '@humanspeak/docs-kit'",
            '<DemoSplitV2>',
            '{#snippet preview()}',
            '<p>Visible</p>',
            '{/snippet}',
            '</DemoSplitV2>'
        ].join('\n')
    )
    assert.equal(strippedChrome.trim(), '<p>Visible</p>')
})

test('demo-codegen escapes special characters in keys and normalizes virtualPrefix in d.ts', () => {
    const key = "it's/demos/Default.svelte"
    const dep = "it's/demos/Helper's.svelte"
    const manifest = {
        [key]: { code: '<p/>', lang: 'svelte', html: { light: '', dark: '' } },
        [dep]: { code: '<span/>', lang: 'svelte', html: { light: '', dark: '' } }
    }
    const loadersTs = buildDemoLoadersTs(
        manifest,
        { [key]: [dep] },
        { virtualPrefix: 'virtual:my-demos/' }
    )
    assert.match(
        loadersTs,
        /"it's\/demos\/Default\.svelte": \(\) => import\("virtual:my-demos\/it's\/demos\/Default\.svelte"\)/
    )
    assert.match(loadersTs, /"it's\/demos\/Default\.svelte": \["it's\/demos\/Helper's\.svelte"\]/)

    const dts = buildVirtualDemoTypesDts({ virtualPrefix: 'virtual:my-demos/*' })
    assert.match(dts, /declare module "virtual:my-demos\/\*"/)
})
