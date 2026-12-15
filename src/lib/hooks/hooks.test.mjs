import { with_request_store } from '@sveltejs/kit/internal/server'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const {
    createDocsKitHandle,
    createJsonLdCspHandle,
    createSecurityHeadersHandle,
    createSentryHandle
} = await import(new URL('../../../dist/hooks/index.js', import.meta.url).href)

const ALLOWED_HASH = "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='"
const EXISTING_HASH = "'sha256-abcdef1234567890abcdef1234567890abcdef12345='"

test('createJsonLdCspHandle does not hash arbitrary inline scripts or JSON-LD blocks and does not mutate script-src none', async () => {
    const handle = createJsonLdCspHandle()
    const html = [
        '<!doctype html><html><head>',
        '<script type="application/ld+json">{"@context":"https://schema.org"}</script>',
        '<script>alert(1)</script>',
        '</head><body>Hello</body></html>'
    ].join('')

    const csp = "default-src 'self'; script-src 'self'"
    const res = await handle({
        event: {},
        resolve: async () =>
            new Response(html, {
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'content-security-policy': csp
                }
            })
    })

    assert.equal(res.headers.get('content-security-policy'), csp)
    assert.equal(res.bodyUsed, false)

    const strictCsp = "default-src 'self'; script-src 'none'"
    const strictRes = await handle({
        event: {},
        resolve: async () =>
            new Response(html, {
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'content-security-policy': strictCsp
                }
            })
    })

    assert.equal(strictRes.headers.get('content-security-policy'), strictCsp)
})

test('createJsonLdCspHandle appends allowlisted hashes without duplicating existing hashes or mutating script-src none', async () => {
    const handle = createJsonLdCspHandle({
        allowedHashes: [EXISTING_HASH, ALLOWED_HASH, ALLOWED_HASH]
    })

    const html = '<!doctype html><html><body>No inline scripts</body></html>'
    const res = await handle({
        event: {},
        resolve: async () =>
            new Response(html, {
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'content-security-policy': `default-src 'self'; script-src 'self' ${EXISTING_HASH}; style-src 'self'`
                }
            })
    })

    const updatedCsp = res.headers.get('content-security-policy')
    assert.ok(updatedCsp)
    assert.ok(updatedCsp.includes(ALLOWED_HASH), 'expected allowlisted hash to be appended')
    assert.equal(
        updatedCsp.split(EXISTING_HASH).length - 1,
        1,
        'existing hash must not be duplicated'
    )
    assert.equal(
        updatedCsp.split(ALLOWED_HASH).length - 1,
        1,
        'allowlisted hash must not be duplicated'
    )
    assert.equal(res.bodyUsed, false)

    const strictRes = await handle({
        event: {},
        resolve: async () =>
            new Response(html, {
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'content-security-policy': "default-src 'self'; script-src 'none'"
                }
            })
    })

    assert.equal(
        strictRes.headers.get('content-security-policy'),
        "default-src 'self'; script-src 'none'"
    )

    // Non-HTML responses pass through untouched
    const jsonRes = await handle({
        event: {},
        resolve: async () =>
            new Response('{}', {
                headers: {
                    'content-type': 'application/json',
                    'content-security-policy': "default-src 'self'; script-src 'self'"
                }
            })
    })
    assert.equal(
        jsonRes.headers.get('content-security-policy'),
        "default-src 'self'; script-src 'self'"
    )

    // Invalid hash literals are rejected eagerly
    assert.throws(() => createJsonLdCspHandle({ allowedHashes: ["'unsafe-inline'"] }), TypeError)
    assert.throws(
        () => createJsonLdCspHandle({ allowedHashes: ['sha256-missing-quotes='] }),
        TypeError
    )
})

test('createSecurityHeadersHandle clones immutable headers (e.g. Response.redirect) and sets all 6 security headers', async () => {
    const handle = createSecurityHeadersHandle()
    const redirectResponse = Response.redirect('https://example.com/docs', 302)

    const res = await handle({
        event: {},
        resolve: async () => redirectResponse
    })

    assert.equal(res.status, 302)
    assert.equal(res.headers.get('location'), 'https://example.com/docs')
    assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff')
    assert.equal(res.headers.get('X-Frame-Options'), 'DENY')
    assert.equal(res.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin')
    assert.equal(
        res.headers.get('Permissions-Policy'),
        'camera=(), microphone=(), geolocation=(), payment=()'
    )
    assert.equal(
        res.headers.get('Strict-Transport-Security'),
        'max-age=31536000; includeSubDomains; preload'
    )
    assert.equal(res.headers.get('Cross-Origin-Opener-Policy'), 'same-origin')
})

test('createSentryHandle defaults sendDefaultPii to false and honors explicit true', () => {
    const calls = []
    const initCloudflareSentryHandle = (config) => {
        calls.push(config)
        return async ({ event, resolve }) => resolve(event)
    }
    const sentryHandle =
        () =>
        async ({ event, resolve }) =>
            resolve(event)

    const defaultHandles = createSentryHandle(initCloudflareSentryHandle, sentryHandle, {
        dsn: 'https://example@sentry.io/1'
    })
    assert.equal(defaultHandles.length, 2)
    assert.equal(calls[0].sendDefaultPii, false)

    const optInHandles = createSentryHandle(initCloudflareSentryHandle, sentryHandle, {
        dsn: 'https://example@sentry.io/1',
        sendDefaultPii: true
    })
    assert.equal(optInHandles.length, 2)
    assert.equal(calls[1].sendDefaultPii, true)
})

test('createDocsKitHandle composes CSP allowlist, security headers, Sentry, and extraHandles cleanly', async () => {
    const order = []
    let sentryConfigSeen = null

    const handle = createDocsKitHandle({
        csp: { allowedHashes: [ALLOWED_HASH] },
        sentry: {
            config: { dsn: 'https://example@sentry.io/1' },
            initCloudflareSentryHandle: (config) => {
                sentryConfigSeen = config
                return async ({ event, resolve }) => {
                    order.push('sentry-init')
                    return resolve(event)
                }
            },
            sentryHandle:
                () =>
                async ({ event, resolve }) => {
                    order.push('sentry-handle')
                    return resolve(event)
                }
        },
        extraHandles: [
            async ({ event, resolve }) => {
                order.push('extra')
                return resolve(event)
            }
        ]
    })

    const event = { tracing: { enabled: false } }
    const res = await with_request_store({ event, state: {} }, () =>
        handle({
            event,
            resolve: async () =>
                new Response('<html><body><script>alert(1)</script></body></html>', {
                    headers: {
                        'content-type': 'text/html',
                        'content-security-policy': "default-src 'self'; script-src 'self'"
                    }
                })
        })
    )

    assert.deepEqual(order, ['sentry-init', 'sentry-handle', 'extra'])
    assert.equal(sentryConfigSeen?.sendDefaultPii, false)
    assert.equal(
        res.headers.get('content-security-policy'),
        `default-src 'self'; script-src 'self' ${ALLOWED_HASH}`
    )
    assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff')

    const redirectRes = await with_request_store({ event, state: {} }, () =>
        handle({
            event,
            resolve: async () => Response.redirect('https://example.com/next', 301)
        })
    )
    assert.equal(redirectRes.status, 301)
    assert.equal(redirectRes.headers.get('X-Frame-Options'), 'DENY')
})
