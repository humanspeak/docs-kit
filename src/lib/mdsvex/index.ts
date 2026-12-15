import GithubSlugger from 'github-slugger'
import { slugifyHeading } from '../utils/headings.js'
import { keepsCase } from '../utils/keep-case.js'

/** Minimal hast node shape; enough to walk headings without a hast dependency. */
interface HastNode {
    type: string
    tagName?: string
    value?: string
    properties?: Record<string, unknown>
    children?: HastNode[]
}

const HEADING = /^h[1-6]$/

const NAMED_ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'"
}

const decodeHtmlEntities = (text: string): string =>
    text.replace(
        /&(amp|lt|gt|quot|apos|#(\d+)|#x([0-9a-fA-F]+));/gi,
        (match, named: string, dec?: string, hex?: string) => {
            if (dec !== undefined) {
                const codePoint = Number.parseInt(dec, 10)
                return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match
            }
            if (hex !== undefined) {
                const codePoint = Number.parseInt(hex, 16)
                return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : match
            }
            return NAMED_ENTITIES[named.toLowerCase()] ?? match
        }
    )

const textOf = (node: HastNode): string => {
    if (node.type === 'text') return node.value ?? ''
    if (node.type === 'raw') return (node.value ?? '').replace(/<[^>]*>/g, '')
    return (node.children ?? []).map(textOf).join('')
}

const addClass = (node: HastNode, className: string) => {
    const props = (node.properties ??= {})
    const existing = props.className
    const list = Array.isArray(existing)
        ? existing.map(String)
        : typeof existing === 'string'
          ? existing.split(/\s+/).filter(Boolean)
          : []
    if (!list.includes(className)) list.push(className)
    props.className = list
}

/**
 * Rehype plugin: assigns deterministic `github-slugger` `id` attributes to all
 * markdown `h1`–`h6` headings at build time so server-rendered HTML ships with
 * deep-linkable section anchors before client hydration. Preserves manually
 * authored `id` attributes and avoids duplicate IDs across the document.
 *
 * Pass the plugin itself (not a call): unified invokes it to obtain the
 * transformer.
 *
 * @example
 * ```js
 * // svelte.config.js
 * import { rehypeHeadingIds } from '@humanspeak/docs-kit/mdsvex'
 * mdsvex({ rehypePlugins: [rehypeHeadingIds] })
 * ```
 */
export const rehypeHeadingIds = () => (tree: HastNode) => {
    const headings: HastNode[] = []
    const collect = (node: HastNode | undefined) => {
        if (!node) return
        if (node.type === 'element' && node.tagName && HEADING.test(node.tagName)) {
            headings.push(node)
        }
        for (const child of node.children ?? []) collect(child)
    }
    collect(tree)

    const slugger = new GithubSlugger()
    const usedIds = new Set<string>()

    for (const node of headings) {
        const existingId = node.properties?.id
        if (typeof existingId === 'string' && existingId.length > 0) {
            usedIds.add(existingId)
        }
    }

    headings.forEach((node, index) => {
        const existingId = node.properties?.id
        if (typeof existingId === 'string' && existingId.length > 0) {
            return
        }
        const text = decodeHtmlEntities(textOf(node)).trim()
        const id = slugifyHeading(text, slugger, index, usedIds)
        const props = (node.properties ??= {})
        props.id = id
    })
}

/**
 * Rehype plugin: tags markdown headings whose text is a code identifier or a
 * signature (see `keepsCase`) with the `dk-keep-case` class, so the brutalist
 * theme's lowercase heading rule leaves their authored casing alone. Runs at
 * build time, so server-rendered HTML is already correct.
 *
 * Pass the plugin itself (not a call): unified invokes it to obtain the
 * transformer.
 *
 * @example
 * ```js
 * // svelte.config.js
 * import { rehypeKeepCase } from '@humanspeak/docs-kit/mdsvex'
 * mdsvex({ rehypePlugins: [rehypeKeepCase] })
 * ```
 */
export const rehypeKeepCase = () => (tree: HastNode) => {
    const visit = (node: HastNode | undefined) => {
        if (!node) return
        if (node.type === 'element' && node.tagName && HEADING.test(node.tagName)) {
            if (keepsCase(textOf(node))) addClass(node, 'dk-keep-case')
        }
        for (const child of node.children ?? []) visit(child)
    }
    visit(tree)
}

/**
 * Default rehype plugin tuple for docs-kit mdsvex sites.
 *
 * @example
 * ```js
 * // svelte.config.js
 * import { docsKitRehypePlugins } from '@humanspeak/docs-kit/mdsvex'
 * mdsvex({ rehypePlugins: [...docsKitRehypePlugins] })
 * ```
 */
export const docsKitRehypePlugins = [rehypeHeadingIds, rehypeKeepCase]
