import assert from 'node:assert/strict'
import { test } from 'node:test'

const mod = await import(new URL('../../../dist/utils/fetchOtherProjects.js', import.meta.url).href)
const { fetchOtherProjects } = mod

const SAMPLE_PROJECTS = [
    { slug: 'Markdown', url: 'https://markdown.svelte.page', shortDescription: 'Markdown' },
    { slug: 'Motion', url: 'https://motion.svelte.page', shortDescription: 'Motion' },
    { slug: 'Runed', url: 'https://runed.dev', shortDescription: 'Runed' }
]

test('fetchOtherProjects caches responses in memory, coalesces concurrent requests, and filters by slug', async () => {
    const originalFetch = globalThis.fetch
    let fetchCount = 0

    try {
        mod.resetOtherProjectsCache?.()

        let releaseFetch
        const gate = new Promise((resolve) => {
            releaseFetch = resolve
        })

        globalThis.fetch = async () => {
            fetchCount += 1
            await gate
            return new Response(JSON.stringify(SAMPLE_PROJECTS), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            })
        }

        const p1 = fetchOtherProjects('Markdown')
        const p2 = fetchOtherProjects('Motion')
        releaseFetch()

        const [forMarkdown, forMotion] = await Promise.all([p1, p2])
        assert.equal(fetchCount, 1, 'concurrent calls must coalesce into one fetch')
        assert.deepEqual(
            forMarkdown.map((i) => i.title),
            ['motion', 'runed']
        )
        assert.deepEqual(
            forMotion.map((i) => i.title),
            ['markdown', 'runed']
        )

        // Second call within TTL must hit in-memory cache
        const cached = await fetchOtherProjects('Runed')
        assert.equal(fetchCount, 1, 'subsequent call within TTL must use in-memory cache')
        assert.deepEqual(
            cached.map((i) => i.title),
            ['markdown', 'motion']
        )
    } finally {
        globalThis.fetch = originalFetch
        mod.resetOtherProjectsCache?.()
    }
})

test('fetchOtherProjects clears timeout and returns empty array on rejection without caching failure', async () => {
    const originalFetch = globalThis.fetch
    const originalSetTimeout = globalThis.setTimeout
    const originalClearTimeout = globalThis.clearTimeout
    const originalConsoleError = console.error

    const createdTimers = []
    const clearedTimers = []

    try {
        mod.resetOtherProjectsCache?.()
        console.error = () => {}

        globalThis.setTimeout = (...args) => {
            const id = originalSetTimeout(...args)
            createdTimers.push(id)
            return id
        }
        globalThis.clearTimeout = (id) => {
            clearedTimers.push(id)
            return originalClearTimeout(id)
        }

        let attempt = 0
        globalThis.fetch = async () => {
            attempt += 1
            if (attempt === 1) {
                throw new Error('network down')
            }
            return new Response(JSON.stringify(SAMPLE_PROJECTS), {
                status: 200,
                headers: { 'content-type': 'application/json' }
            })
        }

        const failed = await fetchOtherProjects('Markdown')
        assert.deepEqual(failed, [])
        assert.ok(createdTimers.length >= 1, 'expected timeout timer to be created')
        for (const id of createdTimers) {
            assert.ok(
                clearedTimers.includes(id),
                'timeout timer must be cleared in finally when fetch rejects'
            )
        }

        // Next call must retry because failure was not cached
        const recovered = await fetchOtherProjects('Markdown')
        assert.equal(attempt, 2)
        assert.deepEqual(
            recovered.map((i) => i.title),
            ['motion', 'runed']
        )
    } finally {
        globalThis.fetch = originalFetch
        globalThis.setTimeout = originalSetTimeout
        globalThis.clearTimeout = originalClearTimeout
        console.error = originalConsoleError
        mod.resetOtherProjectsCache?.()
    }
})
