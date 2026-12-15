import assert from 'node:assert/strict'
import { test } from 'node:test'

const { extractHeadings } = await import(
    new URL('../../../dist/utils/headings.js', import.meta.url).href
)

/**
 * Create a minimal mock DOM container for extractHeadings().
 * @param {Array<{ tagName: string; textContent: string; id?: string }>} headings
 */
const createMockContainer = (headings) => {
    const elements = headings.map((h) => ({
        tagName: h.tagName,
        textContent: h.textContent,
        id: h.id ?? ''
    }))
    return {
        elements,
        container: {
            querySelectorAll(selector) {
                assert.equal(selector, 'h1, h2, h3, h4, h5, h6')
                return elements
            }
        }
    }
}

test('extractHeadings avoids duplicating pre-existing heading IDs', () => {
    const { container, elements } = createMockContainer([
        { tagName: 'H2', textContent: 'Usage', id: 'usage' },
        { tagName: 'H2', textContent: 'Usage', id: '' }
    ])

    const result = extractHeadings(container)

    assert.equal(result.length, 2)
    assert.equal(result[0].id, 'usage')
    assert.equal(result[1].id, 'usage-1')
    assert.equal(elements[0].id, 'usage')
    assert.equal(elements[1].id, 'usage-1')
})

test('extractHeadings deduplicates identical headings with empty IDs', () => {
    const { container, elements } = createMockContainer([
        { tagName: 'H2', textContent: 'Options', id: '' },
        { tagName: 'H3', textContent: 'Options', id: '' }
    ])

    const result = extractHeadings(container)

    assert.deepEqual(
        result.map((h) => ({ id: h.id, text: h.text, level: h.level })),
        [
            { id: 'options', text: 'Options', level: 2 },
            { id: 'options-1', text: 'Options', level: 3 }
        ]
    )
    assert.equal(elements[0].id, 'options')
    assert.equal(elements[1].id, 'options-1')
})

test('extractHeadings falls back to heading-<index> for empty heading text', () => {
    const { container, elements } = createMockContainer([
        { tagName: 'H2', textContent: 'Intro', id: '' },
        { tagName: 'H3', textContent: '   ', id: '' },
        { tagName: 'H4', textContent: '', id: '' }
    ])

    const result = extractHeadings(container)

    assert.equal(result[0].id, 'intro')
    assert.equal(result[1].id, 'heading-1')
    assert.equal(result[2].id, 'heading-2')
    assert.equal(elements[1].id, 'heading-1')
    assert.equal(elements[2].id, 'heading-2')
})
