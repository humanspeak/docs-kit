import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
    blogMirrorsPlugin,
    docMirrorsPlugin,
    llmsFullPlugin,
    llmsPlugin
} from '../../../dist/vite/index.js'

const SITE = 'https://example.test'

const runBuildStart = async (plugin) => {
    const hook = plugin.buildStart
    await (typeof hook === 'function' ? hook : hook.handler).call({})
}

const runConfigResolved = (plugin, config) => {
    const hook = plugin.configResolved
    if (!hook) return
    ;(typeof hook === 'function' ? hook : hook.handler).call({}, config)
}

const createFixture = async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-blog-mirrors-'))
    t.after(() => rm(root, { recursive: true, force: true }))

    await mkdir(join(root, 'src/routes/docs/overview'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/docs/overview/+page.svx'),
        `---\ntitle: Overview\n---\n\n# Overview\n\nDocs overview content.\n`
    )

    // Published post 1 (older, block-list YAML tags, <BlogPostV2> wrapper + fenced code blocks)
    await mkdir(join(root, 'src/routes/blog/using-marked'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/blog/using-marked/+page.svx'),
        [
            '---',
            'title: Using marked in Svelte (Safely)',
            "date: '2026-06-10T12:00:00-04:00'",
            'description: Safe markdown rendering patterns in Svelte 5.',
            'tags:',
            '    - marked',
            '    - svelte-5',
            'author: Jason Kummerl',
            '---',
            '',
            '<script lang="ts">',
            "    import { BlogPostV2 } from '@humanspeak/docs-kit/blog'",
            '    const note = `template with backticks`',
            '</script>',
            '',
            '<BlogPostV2 {post} config={docsConfig}>',
            '',
            'Wrap your article with `<BlogPostV2 />` and keep `Promise<BlogPostMeta>` intact.',
            '',
            '<AdmonitionV2 type="tip">',
            'Always sanitize untrusted HTML.',
            '</AdmonitionV2>',
            '',
            '```svelte',
            '<script lang="ts">',
            "    import { marked } from 'marked'",
            '</script>',
            '',
            '<BlogPostV2 {post}>',
            '    <article>{@html html}</article>',
            '</BlogPostV2>',
            '```',
            '',
            'And a nested 4-backtick markdown fence:',
            '',
            '````markdown',
            '```ts',
            'const x: Array<string> = []',
            '```',
            '````',
            '',
            '</BlogPostV2>',
            ''
        ].join('\n')
    )
    // Non-page markdown file in the same folder should be ignored
    await writeFile(
        join(root, 'src/routes/blog/using-marked/EDITOR-NOTES.md'),
        '# Internal notes\nDo not publish.\n'
    )

    // Published post 2 (newer, +page.md, inline YAML tags)
    await mkdir(join(root, 'src/routes/blog/svelte-5-migration'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/blog/svelte-5-migration/+page.md'),
        [
            '---',
            'title: Migrating to Svelte 5',
            'date: 2026-08-23',
            'description: Upgrade guide for Svelte 5 runes.',
            "tags: ['svelte-5', 'migration']",
            '---',
            '',
            '# Migrating to Svelte 5',
            '',
            'Upgrade your components with runes.',
            ''
        ].join('\n')
    )

    // Draft post (must be skipped!)
    await mkdir(join(root, 'src/routes/blog/secret-draft'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/blog/secret-draft/+page.svx'),
        [
            '---',
            'title: Unreleased Draft Post',
            'date: 2026-09-01',
            'description: Should never be published.',
            'draft: true',
            '---',
            '',
            'Secret draft content.',
            ''
        ].join('\n')
    )

    // Dynamic route placeholder (must be skipped!)
    await mkdir(join(root, 'src/routes/blog/[slug]'), { recursive: true })
    await writeFile(
        join(root, 'src/routes/blog/[slug]/+page.svx'),
        '---\ntitle: Dynamic\n---\nDynamic route.\n'
    )

    return root
}

test('blogMirrorsPlugin emits post mirrors, preserves fenced code and inline code, skips drafts, and sorts index newest-first', async (t) => {
    const root = await createFixture(t)
    await runBuildStart(blogMirrorsPlugin({ root, siteUrl: SITE }))

    const markedMirrorPath = join(root, 'static/blog/using-marked.md')
    const migrationMirrorPath = join(root, 'static/blog/svelte-5-migration.md')
    const indexPath = join(root, 'static/blog/index.md')

    assert.ok(existsSync(markedMirrorPath))
    assert.ok(existsSync(migrationMirrorPath))
    assert.ok(existsSync(indexPath))
    assert.equal(existsSync(join(root, 'static/blog/secret-draft.md')), false)
    assert.equal(existsSync(join(root, 'static/blog/[slug].md')), false)

    const markedMirror = await readFile(markedMirrorPath, 'utf8')
    assert.match(markedMirror, /^<!-- Source: https:\/\/example\.test\/blog\/using-marked -->/)
    assert.match(markedMirror, /^# Using marked in Svelte \(Safely\)$/m)
    assert.match(markedMirror, /^> Safe markdown rendering patterns in Svelte 5\.$/m)
    assert.match(
        markedMirror,
        /\*\*Published:\*\* 2026-06-10 \| \*\*Author:\*\* Jason Kummerl \| \*\*Tags:\*\* marked, svelte-5/
    )
    assert.match(
        markedMirror,
        /\*\*Source:\*\* \[https:\/\/example\.test\/blog\/using-marked\]\(https:\/\/example\.test\/blog\/using-marked\)/
    )

    // Outer <script> and <BlogPostV2> / <AdmonitionV2> wrappers stripped from prose
    assert.doesNotMatch(markedMirror, /template with backticks/)
    assert.doesNotMatch(markedMirror, /<BlogPostV2 \{post\} config=\{docsConfig\}>/)
    assert.doesNotMatch(markedMirror, /<AdmonitionV2/)
    assert.match(markedMirror, /Always sanitize untrusted HTML\./)

    // Inline code spans in prose preserved verbatim
    assert.ok(
        markedMirror.includes(
            'Wrap your article with `<BlogPostV2 />` and keep `Promise<BlogPostMeta>` intact.'
        )
    )

    // Fenced code blocks preserved verbatim (including <script> and <BlogPostV2> inside code!)
    assert.ok(
        markedMirror.includes(
            [
                '```svelte',
                '<script lang="ts">',
                "    import { marked } from 'marked'",
                '</script>',
                '',
                '<BlogPostV2 {post}>',
                '    <article>{@html html}</article>',
                '</BlogPostV2>',
                '```'
            ].join('\n')
        )
    )
    assert.ok(
        markedMirror.includes(
            ['````markdown', '```ts', 'const x: Array<string> = []', '```', '````'].join('\n')
        )
    )

    // Duplicate leading H1 stripped in +page.md post
    const migrationMirror = await readFile(migrationMirrorPath, 'utf8')
    assert.equal(migrationMirror.match(/^# Migrating to Svelte 5$/gm)?.length, 1)
    assert.match(migrationMirror, /\*\*Tags:\*\* svelte-5, migration/)

    // Index lists published posts newest-first and excludes drafts
    const index = await readFile(indexPath, 'utf8')
    assert.doesNotMatch(index, /secret-draft|Unreleased Draft/)
    const migrationIdx = index.indexOf('svelte-5-migration.md')
    const markedIdx = index.indexOf('using-marked.md')
    assert.ok(migrationIdx !== -1 && markedIdx !== -1)
    assert.ok(migrationIdx < markedIdx, 'newer post should appear before older post in index.md')
})

test('blogMirrorsPlugin prunes stale mirrors without removing unrelated files and deduplicates concurrent buildStart', async (t) => {
    const root = await createFixture(t)
    await mkdir(join(root, 'static/blog/assets'), { recursive: true })
    await writeFile(join(root, 'static/blog/keep.txt'), 'keep', 'utf8')
    await writeFile(join(root, 'static/blog/stale-post.md'), 'stale', 'utf8')

    const p1 = blogMirrorsPlugin({ root, siteUrl: SITE })
    const p2 = blogMirrorsPlugin({ root, siteUrl: SITE })
    await Promise.all([runBuildStart(p1), runBuildStart(p2)])

    assert.ok(existsSync(join(root, 'static/blog/using-marked.md')))
    assert.ok(existsSync(join(root, 'static/blog/keep.txt')))
    assert.ok(existsSync(join(root, 'static/blog/assets')))
    assert.equal(existsSync(join(root, 'static/blog/stale-post.md')), false)
})

test('llmsPlugin and llmsFullPlugin index blog mirrors and exclude index.md and drafts', async (t) => {
    const root = await createFixture(t)
    const comparisons = {
        ours: {
            name: 'Example Kit',
            npmPackage: '@example/kit',
            slug: 'example-kit',
            url: SITE
        },
        competitors: [
            {
                slug: 'other-lib',
                name: 'Other Lib',
                tagline: 'Another library',
                description: 'A comparison target.',
                type: 'Runtime',
                approach: 'Client-side',
                features: [{ name: 'SSR', us: true, them: false }],
                prosUs: ['Fast'],
                prosThem: ['Mature'],
                consUs: ['New'],
                consThem: ['Heavy'],
                verdict: 'Choose Example Kit for Svelte 5.',
                keywords: ['svelte']
            }
        ]
    }

    await runBuildStart(docMirrorsPlugin({ root, siteUrl: SITE }))
    await runBuildStart(blogMirrorsPlugin({ root, siteUrl: SITE }))
    await runBuildStart(
        llmsPlugin({
            root,
            siteUrl: SITE,
            pkgName: 'Example Kit',
            comparisons
        })
    )
    await runBuildStart(
        llmsFullPlugin({
            root,
            siteUrl: SITE,
            pkgName: 'Example Kit'
        })
    )

    const llmsTxt = await readFile(join(root, 'static/llms.txt'), 'utf8')
    assert.match(llmsTxt, /^## Blog$/m)
    assert.ok(
        llmsTxt.includes(
            `- [Using marked in Svelte (Safely)](${SITE}/blog/using-marked.md): ${SITE}/blog/using-marked`
        )
    )
    assert.ok(
        llmsTxt.includes(
            `- [Migrating to Svelte 5](${SITE}/blog/svelte-5-migration.md): ${SITE}/blog/svelte-5-migration`
        )
    )
    assert.doesNotMatch(llmsTxt, /blog\/index\.md/)
    assert.doesNotMatch(llmsTxt, /secret-draft/)

    const llmsFull = await readFile(join(root, 'static/llms-full.txt'), 'utf8')
    const compareIdx = llmsFull.indexOf('<!-- Comparison mirrors -->')
    const blogIdx = llmsFull.indexOf('<!-- Blog mirrors -->')
    assert.ok(compareIdx !== -1, 'llms-full.txt contains comparison mirrors marker')
    assert.ok(blogIdx !== -1, 'llms-full.txt contains blog mirrors marker')
    assert.ok(blogIdx > compareIdx, 'blog mirrors appear after comparison mirrors')
    assert.ok(llmsFull.includes(`<!-- Source: ${SITE}/blog/using-marked -->`))
    assert.ok(llmsFull.includes(`<!-- Source: ${SITE}/blog/svelte-5-migration -->`))
    assert.doesNotMatch(llmsFull, /<!-- Source: https:\/\/example\.test\/blog -->/)
    assert.doesNotMatch(llmsFull, /secret-draft/)
})

test('llmsFullPlugin warns when registered before docMirrorsPlugin, blogMirrorsPlugin, or llmsPlugin', (t) => {
    const warnings = []
    const origWarn = console.warn
    console.warn = (...args) => warnings.push(args.join(' '))
    t.after(() => {
        console.warn = origWarn
    })

    const doc = docMirrorsPlugin({ siteUrl: SITE })
    const blog = blogMirrorsPlugin({ siteUrl: SITE })
    const llms = llmsPlugin({ siteUrl: SITE, pkgName: 'Example' })
    const full = llmsFullPlugin({ siteUrl: SITE, pkgName: 'Example' })

    // Canonical order: no warning
    runConfigResolved(full, { root: '/tmp', plugins: [doc, blog, llms, full] })
    assert.equal(warnings.length, 0)

    // Misordered (llmsFull before llms): emits loud warning
    runConfigResolved(full, { root: '/tmp', plugins: [doc, blog, full, llms] })
    assert.equal(warnings.length, 1)
    assert.match(
        warnings[0],
        /\[docs-kit:llms-full\] Register llmsFullPlugin AFTER docMirrorsPlugin, blogMirrorsPlugin, and llmsPlugin/
    )

    // Misordered (llmsFull before docMirrors): emits loud warning
    warnings.length = 0
    runConfigResolved(full, { root: '/tmp', plugins: [full, doc, blog, llms] })
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /Register llmsFullPlugin AFTER/)
})

test('blogMirrorsPlugin, llmsPlugin, and llmsFullPlugin skip buildStart under VITEST=true unless runInVitest is true', async (t) => {
    const root = await createFixture(t)
    const prevVitest = process.env.VITEST
    t.after(() => {
        if (prevVitest === undefined) delete process.env.VITEST
        else process.env.VITEST = prevVitest
    })
    process.env.VITEST = 'true'

    await runBuildStart(blogMirrorsPlugin({ root, siteUrl: SITE }))
    await runBuildStart(llmsPlugin({ root, siteUrl: SITE, pkgName: 'Example' }))
    await runBuildStart(llmsFullPlugin({ root, siteUrl: SITE, pkgName: 'Example' }))

    assert.equal(existsSync(join(root, 'static/blog/using-marked.md')), false)
    assert.equal(existsSync(join(root, 'static/llms.txt')), false)
    assert.equal(existsSync(join(root, 'static/llms-full.txt')), false)

    await runBuildStart(blogMirrorsPlugin({ root, siteUrl: SITE, runInVitest: true }))
    await runBuildStart(llmsPlugin({ root, siteUrl: SITE, pkgName: 'Example', runInVitest: true }))
    await runBuildStart(
        llmsFullPlugin({ root, siteUrl: SITE, pkgName: 'Example', runInVitest: true })
    )

    assert.ok(existsSync(join(root, 'static/blog/using-marked.md')))
    assert.ok(existsSync(join(root, 'static/llms.txt')))
    assert.ok(existsSync(join(root, 'static/llms-full.txt')))
})
