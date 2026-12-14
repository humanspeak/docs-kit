import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// `@humanspeak/svelte-motion` only exports under the `"svelte"` condition,
// so stub it when importing the built action module directly in Node.
const motionStub = registerHooks({
    resolve(specifier, context, nextResolve) {
        if (specifier === '@humanspeak/svelte-motion') {
            return {
                shortCircuit: true,
                url: 'data:text/javascript,export const animate = () => {}; export const hover = () => () => {}; export const press = () => () => {};'
            }
        }
        return nextResolve(specifier, context)
    }
})

const mod = await import(
    new URL('../../../dist/actions/enhanceCodeBlocks.js', import.meta.url).href
)
motionStub.deregister()

test('decodeBase64Utf8 decodes multi-byte UTF-8 sequences without mojibake', () => {
    assert.equal(typeof mod.decodeBase64Utf8, 'function', 'decodeBase64Utf8 must be exported')
    const sample = 'const arrow = "→ — café 🚀"'
    const encoded = Buffer.from(sample, 'utf8').toString('base64')
    assert.equal(mod.decodeBase64Utf8(encoded), sample)
})

test('decodeBase64Utf8 returns null without throwing on malformed Base64', () => {
    assert.equal(typeof mod.decodeBase64Utf8, 'function', 'decodeBase64Utf8 must be exported')
    assert.equal(mod.decodeBase64Utf8('!!!not-base64!!!'), null)
})
