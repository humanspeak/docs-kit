import assert from 'node:assert/strict'
import { test } from 'node:test'

const { createPackageStatsLoad, createSitemapResponse, fetchPackageStats } = await import(
    new URL('../../../dist/server/index.js', import.meta.url).href
)

test('fetchPackageStats uses HEAD for tarball, parses numeric content-length, and returns null for non-numeric content-length', async () => {
    const originalFetch = globalThis.fetch
    const calls = []

    try {
        globalThis.fetch = async (url, init = {}) => {
            calls.push({ url: String(url), method: init.method ?? 'GET' })
            if (String(url).endsWith('/latest')) {
                return new Response(
                    JSON.stringify({
                        name: '@humanspeak/test-pkg',
                        version: '2.3.4',
                        dist: {
                            tarball:
                                'https://registry.npmjs.org/@humanspeak/test-pkg/-/test-pkg-2.3.4.tgz',
                            unpackedSize: 45678
                        }
                    }),
                    { status: 200, headers: { 'content-type': 'application/json' } }
                )
            }
            return new Response(null, {
                status: 200,
                headers: { 'content-length': '12345' }
            })
        }

        const stats = await fetchPackageStats('@humanspeak/test-pkg')
        assert.ok(stats)
        assert.equal(stats.version, '2.3.4')
        assert.equal(stats.tarballBytes, 12345)
        assert.equal(stats.unpackedBytes, 45678)
        assert.equal(calls.length, 2)
        assert.equal(calls[1].method, 'HEAD')

        // Non-numeric content-length must yield tarballBytes: null (not NaN)
        globalThis.fetch = async (url, init = {}) => {
            if (String(url).endsWith('/latest')) {
                return new Response(
                    JSON.stringify({
                        name: '@humanspeak/test-pkg',
                        version: '2.3.4',
                        dist: {
                            tarball:
                                'https://registry.npmjs.org/@humanspeak/test-pkg/-/test-pkg-2.3.4.tgz',
                            unpackedSize: 45678
                        }
                    }),
                    { status: 200, headers: { 'content-type': 'application/json' } }
                )
            }
            return new Response(null, {
                status: 200,
                headers: { 'content-length': 'not-a-number' }
            })
        }

        const badLenStats = await fetchPackageStats('@humanspeak/test-pkg')
        assert.ok(badLenStats)
        assert.equal(badLenStats.tarballBytes, null)

        // Timeout returns null cleanly
        globalThis.fetch = async (_url, init = {}) =>
            new Promise((_resolve, reject) => {
                init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
            })
        const timedOut = await fetchPackageStats('@humanspeak/test-pkg', 'latest', {
            timeoutMs: 15
        })
        assert.equal(timedOut, null)
    } finally {
        globalThis.fetch = originalFetch
    }
})

test('createPackageStatsLoad does not cache fallback on failure, emits integer max-age, and coalesces concurrent misses', async () => {
    const originalFetch = globalThis.fetch
    let metadataCalls = 0

    try {
        let shouldFail = true
        let releaseFetch = null

        globalThis.fetch = async (url) => {
            if (String(url).endsWith('/latest')) {
                metadataCalls += 1
                if (shouldFail) {
                    return new Response('upstream error', { status: 503 })
                }
                if (releaseFetch) {
                    await releaseFetch
                }
                return new Response(
                    JSON.stringify({
                        name: '@humanspeak/test-pkg',
                        version: '3.0.0',
                        dist: {
                            tarball:
                                'https://registry.npmjs.org/@humanspeak/test-pkg/-/test-pkg-3.0.0.tgz',
                            unpackedSize: 99999
                        }
                    }),
                    { status: 200, headers: { 'content-type': 'application/json' } }
                )
            }
            return new Response(null, {
                status: 200,
                headers: { 'content-length': '22222' }
            })
        }

        const load = createPackageStatsLoad({
            pkg: { name: '@humanspeak/test-pkg', version: '1.0.0' },
            ttlMs: 123450
        })

        // 1. Transient failure must return fallback with short cache-control (<= 60s) and NOT poison memo
        const failedHeaders = []
        const first = await load({ setHeaders: (h) => failedHeaders.push(h) })
        assert.equal(first.packageStats.version, '1.0.0')
        assert.equal(first.packageStats.tarballBytes, null)
        const failCc = failedHeaders[0]['cache-control']
        const failMatch = failCc.match(/max-age=(\d+),\s*s-maxage=(\d+)/)
        assert.ok(failMatch, `expected integer max-age/s-maxage in "${failCc}"`)
        assert.ok(Number(failMatch[1]) <= 60, `fallback max-age must be <= 60, got ${failCc}`)
        assert.ok(Number(failMatch[2]) <= 60, `fallback s-maxage must be <= 60, got ${failCc}`)

        // 2. Subsequent concurrent calls after recovery must retry upstream and coalesce into ONE fetch
        shouldFail = false
        let resolveGate
        releaseFetch = new Promise((resolve) => {
            resolveGate = resolve
        })

        const callsBeforeConcurrent = metadataCalls
        const successHeaders = []
        const p1 = load({ setHeaders: (h) => successHeaders.push(h) })
        const p2 = load({ setHeaders: (h) => successHeaders.push(h) })

        resolveGate()
        const [r1, r2] = await Promise.all([p1, p2])

        assert.equal(
            metadataCalls - callsBeforeConcurrent,
            1,
            'concurrent cache misses must coalesce into a single upstream fetch'
        )
        assert.equal(r1.packageStats.version, '3.0.0')
        assert.equal(r1.packageStats.tarballBytes, 22222)
        assert.equal(r2.packageStats.version, '3.0.0')
        assert.equal(
            successHeaders[0]['cache-control'],
            'public, max-age=123, s-maxage=123',
            'fractional ttlMs must emit integer max-age/s-maxage'
        )

        // 3. Next call hits memo without fetching again
        const cachedHeaders = []
        const r3 = await load({ setHeaders: (h) => cachedHeaders.push(h) })
        assert.equal(metadataCalls - callsBeforeConcurrent, 1)
        assert.equal(r3.packageStats.version, '3.0.0')
        assert.equal(cachedHeaders[0]['cache-control'], 'public, max-age=123, s-maxage=123')
    } finally {
        globalThis.fetch = originalFetch
    }
})

test('createSitemapResponse escapes XML entities, excludes /social-cards, normalizes routes/siteUrl, and sorts deterministically', async () => {
    const res = createSitemapResponse({
        siteUrl: 'https://docs.example.com/',
        manifest: {
            'docs/z-last': '2026-01-01',
            '/social-cards/home': '2026-01-01',
            '': '2026-01-02',
            '/docs/a&b<c>"d\'e': '2026-01-03',
            '/examples/demo': '2026-01-04'
        }
    })

    assert.equal(res.headers.get('content-type'), 'application/xml')
    const xml = await res.text()

    assert.ok(!xml.includes('/social-cards'), 'must exclude /social-cards by default')
    assert.ok(xml.includes('<loc>https://docs.example.com/</loc>'))
    assert.ok(xml.includes('<loc>https://docs.example.com/docs/z-last</loc>'))
    assert.ok(
        xml.includes('<loc>https://docs.example.com/docs/a&amp;b&lt;c&gt;&quot;d&apos;e</loc>'),
        'must escape &, <, >, ", and \' in XML'
    )

    const locs = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])
    assert.deepEqual(locs, [
        'https://docs.example.com/',
        'https://docs.example.com/docs/a&amp;b&lt;c&gt;&quot;d&apos;e',
        'https://docs.example.com/docs/z-last',
        'https://docs.example.com/examples/demo'
    ])
})

test('a range supplies the full size when HEAD omits it, and counts only direct dependencies', async (t) => {
    const requests = []
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        requests.push(init)
        if (requests.length === 1)
            return Response.json({
                version: '2.4.2',
                dependencies: { marked: '1', htmlparser2: '2' },
                peerDependencies: { svelte: '5' },
                devDependencies: { vite: '8' },
                dist: { tarball: 'https://example.org/test.tgz' }
            })
        if (init.method === 'HEAD') return new Response(null)
        return new Response('x', {
            status: 206,
            headers: { 'content-length': '1', 'content-range': 'bytes 0-0/226965' }
        })
    })
    const result = await fetchPackageStats('test')
    assert.equal(result.tarballBytes, 226965)
    assert.equal(result.dependencyCount, 2)
    assert.equal(requests[2].method, 'GET')
    assert.equal(new Headers(requests[2].headers).get('range'), 'bytes=0-0')
})

test('invalid partial lengths use the short cache and recover on the next lookup', async (t) => {
    let gets = 0
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        if (url.endsWith('/latest'))
            return Response.json({ dist: { tarball: 'https://example.org/test.tgz' } })
        if (init.method === 'HEAD') return new Response(null, { status: 405 })
        gets++
        return gets === 1
            ? new Response('x', {
                  status: 206,
                  headers: { 'content-length': '1', 'content-range': 'bytes 0-0/*' }
              })
            : new Response(null, { headers: { 'content-length': '456' } })
    })
    const load = createPackageStatsLoad({ pkg: { name: 'test', version: '1' } })
    let cache
    const event = {
        setHeaders: (headers) => {
            cache = headers['cache-control']
        }
    }
    const first = await load(event)
    assert.equal(first.packageStats.tarballBytes, null)
    assert.equal(first.packageStats.dependencyCount, 0)
    assert.equal(cache, 'public, max-age=60, s-maxage=60')
    assert.equal((await load(event)).packageStats.tarballBytes, 456)
    assert.equal(cache, 'public, max-age=3600, s-maxage=3600')
})
