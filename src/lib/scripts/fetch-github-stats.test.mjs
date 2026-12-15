import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fetchGitHubStats } from '../../../dist/scripts/fetch-github-stats.js'

test('fetchGitHubStats falls back to fallbackStars when stargazers_count is missing', async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'docs-kit-gh-stats-'))
    const outputPath = join(dir, 'github-stats.json')
    t.after(() => rm(dir, { recursive: true, force: true }))

    t.mock.method(globalThis, 'fetch', async () => ({
        ok: true,
        status: 200,
        json: async () => ({})
    }))

    const stats = await fetchGitHubStats({
        repo: 'humanspeak/docs-kit',
        fallbackStars: 42,
        outputPath
    })

    assert.equal(typeof stats.stars, 'number')
    assert.ok(Number.isFinite(stats.stars))
    assert.equal(stats.stars, 42)

    const written = JSON.parse(await readFile(outputPath, 'utf8'))
    assert.equal(written.stars, 42)
})

test('fetchGitHubStats passes an AbortSignal timeout to fetch', async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'docs-kit-gh-stats-'))
    const outputPath = join(dir, 'github-stats.json')
    t.after(() => rm(dir, { recursive: true, force: true }))

    let receivedInit
    t.mock.method(globalThis, 'fetch', async (_url, init) => {
        receivedInit = init
        return {
            ok: true,
            status: 200,
            json: async () => ({ stargazers_count: 123 })
        }
    })

    const stats = await fetchGitHubStats({
        repo: 'humanspeak/docs-kit',
        fallbackStars: 42,
        outputPath
    })

    assert.equal(stats.stars, 123)
    assert.ok(receivedInit?.signal instanceof AbortSignal, 'expected an AbortSignal timeout')
})
