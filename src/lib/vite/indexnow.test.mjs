import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { indexNowPlugin } from '../../../dist/vite/index.js'

const VALID_KEY = '00000000-0000-0000-0000-000000000000'
const SITE_URL = 'https://example.test'

const callHook = async (hook, ...args) => {
    if (!hook) return
    return (typeof hook === 'function' ? hook : hook.handler).call({}, ...args)
}

const setupProject = async (t, manifest = { '/': '2025-01-01', '/docs': '2025-01-02' }) => {
    const root = await mkdtemp(join(tmpdir(), 'docs-kit-indexnow-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    await mkdir(join(root, 'src/lib'), { recursive: true })
    await mkdir(join(root, 'static'), { recursive: true })
    await writeFile(join(root, 'src/lib/sitemap-manifest.json'), JSON.stringify(manifest), 'utf8')
    await writeFile(join(root, `static/${VALID_KEY}.txt`), VALID_KEY, 'utf8')
    return root
}

const withCleanDeployEnv = (t) => {
    const saved = {
        INDEXNOW_SUBMIT: process.env.INDEXNOW_SUBMIT,
        CF_PAGES: process.env.CF_PAGES,
        CF_PAGES_BRANCH: process.env.CF_PAGES_BRANCH
    }
    delete process.env.INDEXNOW_SUBMIT
    delete process.env.CF_PAGES
    delete process.env.CF_PAGES_BRANCH
    t.after(() => {
        for (const [k, v] of Object.entries(saved)) {
            if (v === undefined) delete process.env[k]
            else process.env[k] = v
        }
    })
}

test('rejects invalid IndexNow keys', () => {
    assert.throws(
        () => indexNowPlugin({ siteUrl: SITE_URL, key: '../evil' }),
        /\[docs-kit:indexnow\]/
    )
    assert.throws(
        () => indexNowPlugin({ siteUrl: SITE_URL, key: 'short' }),
        /\[docs-kit:indexnow\]/
    )
})

test('does not POST to IndexNow during a normal local production build when not opted in', async (t) => {
    withCleanDeployEnv(t)
    const root = await setupProject(t)

    let fetchCalls = 0
    const originalFetch = globalThis.fetch
    t.after(() => {
        globalThis.fetch = originalFetch
    })
    globalThis.fetch = async () => {
        fetchCalls += 1
        return new Response('', { status: 200 })
    }

    const plugin = indexNowPlugin({
        root,
        siteUrl: SITE_URL,
        key: VALID_KEY
    })
    await callHook(plugin.configResolved, { root, mode: 'production' })
    await callHook(plugin.closeBundle)

    assert.equal(fetchCalls, 0)
})

test('honors failOnError: false on network rejection and allows retry after recovery', async (t) => {
    withCleanDeployEnv(t)
    const root = await setupProject(t)

    let attempt = 0
    const originalFetch = globalThis.fetch
    t.after(() => {
        globalThis.fetch = originalFetch
    })
    globalThis.fetch = async () => {
        attempt += 1
        if (attempt === 1) {
            return Promise.reject(new Error('offline'))
        }
        return new Response('', { status: 200 })
    }

    const plugin = indexNowPlugin({
        root,
        siteUrl: SITE_URL,
        key: VALID_KEY,
        enabled: true,
        failOnError: false
    })
    await callHook(plugin.configResolved, { root, mode: 'production' })

    // First attempt rejects with network error, must resolve cleanly when failOnError is false.
    await assert.doesNotReject(() => callHook(plugin.closeBundle))
    assert.equal(attempt, 1)

    // Subsequent attempt after recovery must retry (not stuck on cached rejected promise).
    await assert.doesNotReject(() => callHook(plugin.closeBundle))
    assert.equal(attempt, 2)
})

test('applies excludePrefixes after normalizing manifest routes without leading slash', async (t) => {
    withCleanDeployEnv(t)
    const root = await setupProject(t, {
        'social-cards/home': '2025-01-01',
        '/social-cards/docs': '2025-01-01',
        'docs/intro': '2025-01-02'
    })

    let submittedBody = null
    const originalFetch = globalThis.fetch
    t.after(() => {
        globalThis.fetch = originalFetch
    })
    globalThis.fetch = async (_url, init) => {
        submittedBody = JSON.parse(String(init.body))
        return new Response('', { status: 200 })
    }

    const plugin = indexNowPlugin({
        root,
        siteUrl: SITE_URL,
        key: VALID_KEY,
        enabled: true
    })
    await callHook(plugin.configResolved, { root, mode: 'production' })
    await callHook(plugin.closeBundle)

    assert.deepEqual(submittedBody?.urlList, [`${SITE_URL}/docs/intro`])
})

test('gates default submission to production deploy environments and passes timeout signal', async (t) => {
    withCleanDeployEnv(t)
    const root = await setupProject(t)

    const signals = []
    const originalFetch = globalThis.fetch
    t.after(() => {
        globalThis.fetch = originalFetch
    })
    globalThis.fetch = async (_url, init) => {
        signals.push(init.signal)
        return new Response('', { status: 202 })
    }

    // PR preview branch on Cloudflare Pages must not submit.
    process.env.CF_PAGES = '1'
    process.env.CF_PAGES_BRANCH = 'feat/preview'
    const previewPlugin = indexNowPlugin({ root, siteUrl: SITE_URL, key: VALID_KEY })
    await callHook(previewPlugin.configResolved, { root, mode: 'production' })
    await callHook(previewPlugin.closeBundle)
    assert.equal(signals.length, 0)

    // Main branch deploy on Cloudflare Pages submits with an AbortSignal.
    process.env.CF_PAGES_BRANCH = 'main'
    const mainPlugin = indexNowPlugin({ root, siteUrl: SITE_URL, key: VALID_KEY, timeoutMs: 5000 })
    await callHook(mainPlugin.configResolved, { root, mode: 'production' })
    await callHook(mainPlugin.closeBundle)
    assert.equal(signals.length, 1)
    assert.ok(signals[0] instanceof AbortSignal)
})

test('evicts rejected promise when failOnError is true so subsequent retry succeeds', async (t) => {
    withCleanDeployEnv(t)
    const root = await setupProject(t)

    let attempt = 0
    const originalFetch = globalThis.fetch
    t.after(() => {
        globalThis.fetch = originalFetch
    })
    globalThis.fetch = async () => {
        attempt += 1
        if (attempt === 1) {
            return Promise.reject(new Error('temporary outage'))
        }
        return new Response('', { status: 200 })
    }

    const plugin = indexNowPlugin({
        root,
        siteUrl: SITE_URL,
        key: VALID_KEY,
        enabled: true,
        failOnError: true
    })
    await callHook(plugin.configResolved, { root, mode: 'production' })

    await assert.rejects(() => callHook(plugin.closeBundle), /temporary outage/)
    await assert.doesNotReject(() => callHook(plugin.closeBundle))
    assert.equal(attempt, 2)
})
