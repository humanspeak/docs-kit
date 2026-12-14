import { with_request_store } from '@sveltejs/kit/internal/server'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const hooksMod = await import(new URL('../../../dist/hooks/index.js', import.meta.url).href)
const {
    createDocsKitHandle,
    createMarkdownNegotiationHandle,
    mirrorPathForRoute,
    prefersMarkdown
} = hooksMod

const makeEvent = (pathname, { accept = null, method = 'GET', fetchImpl = null } = {}) => {
    const headers = new Headers()
    if (accept !== null) headers.set('accept', accept)
    return {
        request: new Request(`https://example.svelte.page${pathname}`, { method, headers }),
        url: new URL(`https://example.svelte.page${pathname}`),
        tracing: { enabled: false },
        fetch:
            fetchImpl ??
            (async () => {
                throw new Error('unexpected event.fetch call')
            })
    }
}

test('prefersMarkdown parses media types and q-values without matching wildcards', () => {
    assert.equal(typeof prefersMarkdown, 'function')

    assert.equal(prefersMarkdown('text/markdown'), true)
    assert.equal(prefersMarkdown('text/markdown; charset=utf-8'), true)
    assert.equal(prefersMarkdown('text/markdown, text/html;q=0.9'), true)
    assert.equal(prefersMarkdown('text/html;q=0.9, text/markdown;q=0.9'), true)
    assert.equal(prefersMarkdown('TEXT/MARKDOWN; q=0.8, text/html; q=0.5'), true)

    assert.equal(prefersMarkdown(null), false)
    assert.equal(prefersMarkdown(''), false)
    assert.equal(prefersMarkdown('*/*'), false)
    assert.equal(prefersMarkdown('text/*'), false)
    assert.equal(prefersMarkdown('text/html,application/xhtml+xml,*/*;q=0.8'), false)
    assert.equal(prefersMarkdown('text/html;q=1.0, text/markdown;q=0.5'), false)
    assert.equal(prefersMarkdown('text/markdown;q=0'), false)
    assert.equal(prefersMarkdown('text/markdown;q=0.0'), false)
})

test('mirrorPathForRoute maps index and sub-routes cleanly and rejects .md, /, and excluded prefixes', () => {
    assert.equal(typeof mirrorPathForRoute, 'function')

    assert.equal(mirrorPathForRoute('/docs'), '/docs/index.md')
    assert.equal(mirrorPathForRoute('/docs/'), '/docs/index.md')
    assert.equal(mirrorPathForRoute('/docs/motion'), '/docs/motion.md')
    assert.equal(mirrorPathForRoute('/docs/motion/'), '/docs/motion.md')
    assert.equal(mirrorPathForRoute('/compare'), '/compare/index.md')
    assert.equal(mirrorPathForRoute('/compare/gsap'), '/compare/gsap.md')
    assert.equal(mirrorPathForRoute('/examples'), '/examples.md')
    assert.equal(mirrorPathForRoute('/examples/drag'), '/examples/drag.md')
    assert.equal(mirrorPathForRoute('/blog'), '/blog/index.md')
    assert.equal(mirrorPathForRoute('/blog/foo'), '/blog/foo.md')

    assert.equal(mirrorPathForRoute('/'), null)
    assert.equal(mirrorPathForRoute('/docs/motion.md'), null)
    assert.equal(mirrorPathForRoute('/docs/index.MD'), null)
    assert.equal(mirrorPathForRoute('/about'), null)
    assert.equal(mirrorPathForRoute('/docs-extra'), null)
    assert.equal(mirrorPathForRoute('/docs/../secret'), null)
    assert.equal(mirrorPathForRoute('/docs/motion', ['/compare']), null)
    assert.equal(mirrorPathForRoute('/guides/intro', ['/guides']), '/guides/intro.md')
})

test('createMarkdownNegotiationHandle serves markdown mirror on Accept: text/markdown', async () => {
    assert.equal(typeof createMarkdownNegotiationHandle, 'function')

    const handle = createMarkdownNegotiationHandle()
    const fetched = []
    let resolveCalled = false

    const event = makeEvent('/docs/motion', {
        accept: 'text/markdown',
        fetchImpl: async (path) => {
            fetched.push(path)
            return new Response('# Motion\n\nSpring animations for Svelte.', {
                status: 200,
                headers: { 'content-type': 'text/plain; charset=utf-8' }
            })
        }
    })

    const res = await handle({
        event,
        resolve: async () => {
            resolveCalled = true
            return new Response('<html></html>', {
                headers: { 'content-type': 'text/html; charset=utf-8' }
            })
        }
    })

    assert.deepEqual(fetched, ['/docs/motion.md'])
    assert.equal(resolveCalled, false)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'text/markdown; charset=utf-8')
    assert.equal(res.headers.get('vary'), 'Accept')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(
        res.headers.get('link'),
        '</docs/motion.md>; rel="alternate"; type="text/markdown"'
    )
    assert.equal(await res.text(), '# Motion\n\nSpring animations for Svelte.')
})

test('createMarkdownNegotiationHandle supports HEAD without response body', async () => {
    const handle = createMarkdownNegotiationHandle()
    const event = makeEvent('/docs/motion', {
        method: 'HEAD',
        accept: 'text/markdown',
        fetchImpl: async () => new Response('# Motion', { status: 200 })
    })

    const res = await handle({
        event,
        resolve: async () => new Response(null, { status: 200 })
    })

    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'text/markdown; charset=utf-8')
    assert.equal(res.headers.get('vary'), 'Accept')
    assert.equal(res.body, null)
})

test('createMarkdownNegotiationHandle falls back to HTML when mirror fetch returns 404 or throws', async () => {
    const handle = createMarkdownNegotiationHandle()

    const event404 = makeEvent('/docs/missing', {
        accept: 'text/markdown',
        fetchImpl: async () => new Response('Not Found', { status: 404 })
    })
    const res404 = await handle({
        event: event404,
        resolve: async () =>
            new Response('<html><body>HTML fallback</body></html>', {
                status: 200,
                headers: { 'content-type': 'text/html; charset=utf-8' }
            })
    })
    assert.equal(res404.status, 200)
    assert.equal(res404.headers.get('content-type'), 'text/html; charset=utf-8')
    assert.equal(await res404.text(), '<html><body>HTML fallback</body></html>')

    const eventErr = makeEvent('/docs/error', {
        accept: 'text/markdown',
        fetchImpl: async () => {
            throw new Error('network failure')
        }
    })
    const resErr = await handle({
        event: eventErr,
        resolve: async () =>
            new Response('<html><body>Recovered</body></html>', {
                status: 200,
                headers: { 'content-type': 'text/html; charset=utf-8' }
            })
    })
    assert.equal(resErr.status, 200)
    assert.equal(await resErr.text(), '<html><body>Recovered</body></html>')
})

test('createMarkdownNegotiationHandle appends Link and Vary: Accept on HTML responses without mutating immutable headers', async () => {
    const handle = createMarkdownNegotiationHandle()

    const immutableHeaders = new Headers({
        'content-type': 'text/html; charset=utf-8',
        vary: 'Accept-Encoding'
    })
    // Simulate Fetch immutable headers guard by throwing on direct mutation
    const originalResponse = new Response('<html><body>Docs</body></html>', {
        status: 200,
        headers: immutableHeaders
    })
    Object.defineProperty(originalResponse.headers, 'set', {
        value: () => {
            throw new TypeError('Headers are immutable')
        }
    })
    Object.defineProperty(originalResponse.headers, 'append', {
        value: () => {
            throw new TypeError('Headers are immutable')
        }
    })

    const event = makeEvent('/docs/motion', {
        accept: 'text/html,application/xhtml+xml,*/*;q=0.8'
    })
    const res = await handle({
        event,
        resolve: async () => originalResponse
    })

    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8')
    assert.equal(res.headers.get('vary'), 'Accept-Encoding, Accept')
    assert.equal(
        res.headers.get('link'),
        '</docs/motion.md>; rel="alternate"; type="text/markdown"'
    )
    assert.equal(await res.text(), '<html><body>Docs</body></html>')
})

test('createMarkdownNegotiationHandle ignores non-GET/HEAD methods and wildcard */* requests', async () => {
    const handle = createMarkdownNegotiationHandle()
    let fetchCalled = false

    const postEvent = makeEvent('/docs/motion', {
        method: 'POST',
        accept: 'text/markdown',
        fetchImpl: async () => {
            fetchCalled = true
            return new Response('# Should not be fetched', { status: 200 })
        }
    })
    const postRes = await handle({
        event: postEvent,
        resolve: async () =>
            new Response('{"ok":true}', {
                status: 200,
                headers: { 'content-type': 'application/json' }
            })
    })
    assert.equal(fetchCalled, false)
    assert.equal(postRes.headers.get('content-type'), 'application/json')
    assert.equal(postRes.headers.get('link'), null)

    const wildcardEvent = makeEvent('/docs/motion', {
        method: 'GET',
        accept: '*/*',
        fetchImpl: async () => {
            fetchCalled = true
            return new Response('# Should not be fetched', { status: 200 })
        }
    })
    const wildcardRes = await handle({
        event: wildcardEvent,
        resolve: async () =>
            new Response('<html><body>Wildcard HTML</body></html>', {
                status: 200,
                headers: { 'content-type': 'text/html; charset=utf-8' }
            })
    })
    assert.equal(fetchCalled, false)
    assert.equal(wildcardRes.headers.get('content-type'), 'text/html; charset=utf-8')
    assert.equal(wildcardRes.headers.get('vary'), 'Accept')
})

test('createDocsKitHandle keeps markdownNegotiation opt-in (false by default) and composes when enabled', async () => {
    // Default: opt-in false — Accept: text/markdown passes through to HTML without fetching mirror
    const defaultHandle = createDocsKitHandle()
    let defaultFetchCalled = false
    const defaultEvent = makeEvent('/docs/motion', {
        accept: 'text/markdown',
        fetchImpl: async () => {
            defaultFetchCalled = true
            return new Response('# Motion', { status: 200 })
        }
    })

    const defaultRes = await with_request_store({ event: defaultEvent, state: {} }, () =>
        defaultHandle({
            event: defaultEvent,
            resolve: async () =>
                new Response('<html><body>Default HTML</body></html>', {
                    headers: { 'content-type': 'text/html; charset=utf-8' }
                })
        })
    )
    assert.equal(defaultFetchCalled, false)
    assert.equal(defaultRes.headers.get('content-type'), 'text/html; charset=utf-8')
    assert.equal(defaultRes.headers.get('link'), null)
    assert.equal(defaultRes.headers.get('X-Frame-Options'), 'DENY')

    // Opt-in enabled: serves markdown mirror and preserves security headers
    const enabledHandle = createDocsKitHandle({ markdownNegotiation: true })
    const enabledEvent = makeEvent('/docs/motion', {
        accept: 'text/markdown',
        fetchImpl: async (path) => {
            assert.equal(path, '/docs/motion.md')
            return new Response('# Motion Docs', { status: 200 })
        }
    })

    const enabledRes = await with_request_store({ event: enabledEvent, state: {} }, () =>
        enabledHandle({
            event: enabledEvent,
            resolve: async () =>
                new Response('<html><body>Should not run</body></html>', {
                    headers: { 'content-type': 'text/html; charset=utf-8' }
                })
        })
    )
    assert.equal(enabledRes.status, 200)
    assert.equal(enabledRes.headers.get('content-type'), 'text/markdown; charset=utf-8')
    assert.equal(enabledRes.headers.get('vary'), 'Accept')
    assert.equal(enabledRes.headers.get('X-Frame-Options'), 'DENY')
    assert.equal(await enabledRes.text(), '# Motion Docs')

    // Opt-in with custom MarkdownNegotiationOptions object
    const customHandle = createDocsKitHandle({
        markdownNegotiation: { prefixes: ['/compare'], includeLinkHeader: false }
    })
    const customEvent = makeEvent('/compare/gsap', {
        accept: 'text/html'
    })
    const customRes = await with_request_store({ event: customEvent, state: {} }, () =>
        customHandle({
            event: customEvent,
            resolve: async () =>
                new Response('<html><body>Compare</body></html>', {
                    headers: { 'content-type': 'text/html; charset=utf-8' }
                })
        })
    )
    assert.equal(customRes.headers.get('vary'), 'Accept')
    assert.equal(customRes.headers.get('link'), null)
})

test('createMarkdownNegotiationHandle falls back if mirror fetch returns 200 text/html SPA fallback', async () => {
    const handle = createMarkdownNegotiationHandle()
    const event = makeEvent('/docs/missing', {
        accept: 'text/markdown',
        fetchImpl: async () =>
            new Response('<html><body>SPA 404</body></html>', {
                status: 200,
                headers: { 'content-type': 'text/html; charset=utf-8' }
            })
    })
    const res = await handle({
        event,
        resolve: async () =>
            new Response('<html><body>Real SSR page</body></html>', {
                status: 200,
                headers: { 'content-type': 'text/html; charset=utf-8' }
            })
    })
    assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8')
    assert.equal(await res.text(), '<html><body>Real SSR page</body></html>')
})
