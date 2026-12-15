/**
 * Pure Svelte/HTML/CSS stripping helpers for `demoManifestPlugin`.
 *
 * Keeps raw demo files on disk intact while producing copy-pasteable
 * code snippets free of maintainer comments, positioning shells, orphan
 * CSS rules, and docs-kit wrapper chrome.
 */

/**
 * Collapse 3+ consecutive blank lines down to 2. Keeps deliberate
 * visual gaps the consumer might have authored, but tidies the
 * artefacts that the strip pass leaves behind when an entire block
 * evaporated.
 */
export function collapseBlanks(source: string): string {
    return source.replace(/\n{3,}/g, '\n\n')
}

/**
 * Strip block (`/* … *​/`) and template (`<!-- … -->`) comments whose body
 * contains any of the marker substrings. Lets consumers leave maintainer
 * notes inside demo files (explaining positioning chrome, internal
 * intent, etc.) without leaking that prose into the published code panel.
 *
 * Both comment forms are matched with non-greedy bodies so adjacent
 * comments don't accidentally fuse into a single regex match. Match is
 * `String.includes` — case-sensitive, no regex syntax to escape.
 *
 * Heuristic: doesn't try to tell apart comments inside strings/templates
 * from real comments. Demo files we ship don't embed comment delimiters
 * inside string literals, so we accept the simpler implementation.
 */
export function stripMarkedComments(source: string, markers: string[]): string {
    if (markers.length === 0) return source

    // Block comments: /* … */, possibly multi-line.
    const blockCommentRe = /\/\*[\s\S]*?\*\//g
    // Template comments: <!-- … -->, possibly multi-line.
    const templateCommentRe = /<!--[\s\S]*?-->/g

    const shouldStrip = (body: string): boolean => markers.some((m) => body.includes(m))

    return source
        .replace(blockCommentRe, (match) => (shouldStrip(match) ? '' : match))
        .replace(templateCommentRe, (match) => (shouldStrip(match) ? '' : match))
}

/**
 * Find the start index of the matching closing tag for `<tagName>` starting
 * scanning at `from`. Depth-balanced by `tagName` so nested same-tag
 * children don't fool us. Returns `-1` if no balanced close is found.
 */
export function findMatchingClose(source: string, tagName: string, from: number): number {
    const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const sameTagOpenRe = new RegExp(`<${escapedTag}\\b[^<>]*?>`, 'g')
    const sameTagCloseRe = new RegExp(`</${escapedTag}\\s*>`, 'g')

    let depth = 1
    let cursor = from
    while (depth > 0) {
        sameTagOpenRe.lastIndex = cursor
        sameTagCloseRe.lastIndex = cursor
        const opens = sameTagOpenRe.exec(source)
        const closes = sameTagCloseRe.exec(source)
        if (!closes) return -1

        // Pick whichever event happens first.
        const next = opens && opens.index < closes.index ? opens : closes

        // Self-closing same-tag elements aren't real depth changes; we
        // detect them by checking whether the open match ends with `/>`.
        if (next === opens) {
            if (!/\/>\s*$/.test(opens[0])) depth++
        } else {
            depth--
            if (depth === 0) return closes.index
        }

        cursor = next.index + next[0].length
    }
    return -1
}

/**
 * Unwrap every element whose `class` attribute contains any of the
 * given class tokens. The element's opening + closing tags vanish; the
 * children stay where they were as siblings of the original parent.
 *
 * Tag matching is depth-balanced by tag name so nested same-tag children
 * (e.g. a `<div>` inside our marker `<div>`) don't fool the close-tag
 * search. Multi-line attribute layouts are tolerated — we look at the
 * full text between `<` and `>` regardless of newlines.
 *
 * Self-closing matches (`<MarkerDiv ... />`) have no body to preserve;
 * we leave them in place and log a single warning per call.
 */
export function unwrapMarkedElements(source: string, classTokens: string[]): string {
    if (classTokens.length === 0) return source

    // Match opening tags + capture tag name and attrs body.
    const openTagRe = /<(\w[\w-]*)([^<>]*?)>/g

    // Within a captured attrs body, look for `class="…"` or `class='…'`
    // and split the value on whitespace.
    const classValueRe = /\bclass\s*=\s*(?:["']([^"']*)["']|\{([^}]*)\})/

    const hasMarkerClass = (attrs: string): boolean => {
        const m = classValueRe.exec(attrs)
        if (!m) return false
        const raw = m[1] ?? m[2] ?? ''
        const tokens = raw.replace(/['"]/g, '').split(/\s+/).filter(Boolean)
        return tokens.some((t) => classTokens.includes(t))
    }

    // Collect ranges to delete; apply them right-to-left so earlier
    // offsets stay valid as the string shrinks.
    type Range = { start: number; end: number }
    const deletions: Range[] = []
    let warned = false

    const matches: { tag: string; openStart: number; openEnd: number; isSelfClose: boolean }[] = []
    let m: RegExpExecArray | null
    while ((m = openTagRe.exec(source))) {
        const [full, tag, attrs] = m
        if (!hasMarkerClass(attrs)) continue
        const isSelfClose = /\/>\s*$/.test(full)
        matches.push({
            tag,
            openStart: m.index,
            openEnd: m.index + full.length,
            isSelfClose
        })
    }

    for (const { tag, openStart, openEnd, isSelfClose } of matches) {
        if (isSelfClose) {
            if (!warned) {
                // eslint-disable-next-line no-console
                console.warn(
                    `[docs-kit:demo-manifest] stripWrappers: self-closing <${tag}> with marker class is unsupported — leaving in place.`
                )
                warned = true
            }
            continue
        }
        const closeStart = findMatchingClose(source, tag, openEnd)
        if (closeStart === -1) {
            // No balanced close — leave the source untouched rather than
            // produce a half-stripped result.
            continue
        }
        const closeAngle = source.indexOf('>', closeStart)
        if (closeAngle === -1) continue
        const closeEnd = closeAngle + 1
        deletions.push({ start: openStart, end: openEnd })
        deletions.push({ start: closeStart, end: closeEnd })
    }

    // Apply right-to-left.
    deletions.sort((a, b) => b.start - a.start)
    let out = source
    for (const { start, end } of deletions) {
        out = out.slice(0, start) + out.slice(end)
    }
    return out
}

/**
 * Strip rules from `<style>` blocks that target ONLY the given class
 * tokens. Pairs with `unwrapMarkedElements` so the published code
 * doesn't carry an orphan `.humanspeak-demo-shell { … }` rule pointing
 * at an element that no longer exists.
 */
export function stripOrphanCSSRules(source: string, classTokens: string[]): string {
    if (classTokens.length === 0) return source

    const escaped = classTokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
    // Selector that targets ONLY one of our marker tokens (no commas,
    // no descendant combinators). Allows for trailing pseudo-classes
    // or :global() wrapping so `.marker:hover { … }` and
    // `:global(.marker) { … }` both strip.
    const orphanRuleRe = new RegExp(
        `(?:^|\\n)[ \\t]*(?::global\\s*\\(\\s*)?\\.(?:${escaped})\\b[\\w:()\\-]*\\s*\\)?\\s*\\{[^}]*\\}`,
        'g'
    )

    return source.replace(/<style([^>]*)>([\s\S]*?)<\/style>/g, (_full, attrs, body) => {
        const cleaned = body.replace(orphanRuleRe, '').replace(/\n{3,}/g, '\n\n')
        if (cleaned.trim() === '') return ''
        return `<style${attrs}>${cleaned}</style>`
    })
}

/**
 * Strip docs-kit chrome from a demo source so the displayed snippet is
 * copy-pasteable.
 */
export function stripDocsKitChrome(source: string): string {
    // Collect identifiers imported from docs-kit. Handle both default and
    // named imports across one or more lines.
    const names = new Set<string>()
    const namedRe = /import\s+\{([^}]*)\}\s+from\s+['"]@humanspeak\/docs-kit(?:\/[^'"]+)?['"]/g
    const defaultRe = /import\s+(\w+)\s+from\s+['"]@humanspeak\/docs-kit(?:\/[^'"]+)?['"]/g
    let match: RegExpExecArray | null
    while ((match = namedRe.exec(source))) {
        for (const raw of match[1].split(',')) {
            const name = raw
                .trim()
                .split(/\s+as\s+/i)
                .pop()
            if (name) names.add(name)
        }
    }
    while ((match = defaultRe.exec(source))) {
        names.add(match[1].trim())
    }
    if (names.size === 0) {
        return collapseBlanks(source)
    }

    const namePattern = Array.from(names)
        .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|')
    const importLineRe = /from\s+['"]@humanspeak\/docs-kit(?:\/[^'"]+)?['"]/
    const openTagRe = new RegExp(`^\\s*<(?:${namePattern})(?:\\s|>|$)`)
    const selfCloseRe = new RegExp(`^\\s*<(?:${namePattern})\\b[^>]*\\/>\\s*$`)
    const closeTagRe = new RegExp(`^\\s*<\\/(?:${namePattern})>\\s*$`)
    const snippetOpenRe = /^\s*\{#snippet\s+\w+\([^)]*\)\}\s*$/
    const snippetCloseRe = /^\s*\{\/snippet\}\s*$/

    const lines = source.split('\n')
    const out: string[] = []
    let i = 0
    while (i < lines.length) {
        const line = lines[i]

        if (importLineRe.test(line)) {
            i++
            continue
        }

        if (selfCloseRe.test(line)) {
            i++
            continue
        }

        if (openTagRe.test(line)) {
            if (/>\s*$/.test(line) || line.includes('>')) {
                i++
                continue
            }
            i++
            while (i < lines.length && !lines[i].includes('>')) i++
            i++
            continue
        }

        if (closeTagRe.test(line)) {
            i++
            continue
        }

        if (snippetOpenRe.test(line)) {
            i++
            continue
        }
        if (snippetCloseRe.test(line)) {
            i++
            continue
        }

        out.push(line)
        i++
    }

    return collapseBlanks(out.join('\n'))
}
