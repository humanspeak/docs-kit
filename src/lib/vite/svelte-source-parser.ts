/**
 * Pure Svelte/JS lexical source parsing helpers for `exampleMirrorsPlugin`.
 *
 * Extracts Svelte 5 `{#snippet}` blocks, `const` array literals, top-level
 * object/argument slices, string literals, notes HTML fragments, bar cells,
 * and `demoCodeSample(...)` calls without needing a full compiler AST.
 */

export interface DemoCodeSample {
    key: string
    id: string
    label: string
}

export interface BarCell {
    key: string
    value: string
}

const ESCAPE_MAP: Record<string, string> = {
    '\\': '\\',
    n: '\n',
    r: '\r',
    t: '\t',
    "'": "'",
    '"': '"',
    '`': '`'
}

/**
 * Extract top-level `{#snippet name()}...{/snippet}` blocks from a Svelte file.
 * Tracks `{#snippet` / `{/snippet}` nesting depth so nested snippets inside an
 * outer snippet do not prematurely close the outer block.
 */
export function parseSnippets(source: string): Map<string, string> {
    const snippets = new Map<string, string>()
    const snippetPattern = /\{#snippet\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\}/g
    const tagPattern = /\{#snippet\b[^}]*\}|\{\/snippet\s*\}/g
    let match: RegExpExecArray | null

    while ((match = snippetPattern.exec(source))) {
        const name = match[1]
        const contentStart = match.index + match[0].length
        tagPattern.lastIndex = contentStart

        let depth = 1
        let contentEnd = -1
        let closeEnd = -1
        let tagMatch: RegExpExecArray | null

        while ((tagMatch = tagPattern.exec(source))) {
            if (tagMatch[0].startsWith('{#snippet')) {
                depth += 1
            } else {
                depth -= 1
                if (depth === 0) {
                    contentEnd = tagMatch.index
                    closeEnd = tagMatch.index + tagMatch[0].length
                    break
                }
            }
        }

        if (contentEnd === -1) {
            throw new Error(`[docs-kit:example-mirrors] Missing closing {/snippet} for ${name}`)
        }

        snippets.set(name, source.slice(contentStart, contentEnd))
        snippetPattern.lastIndex = closeEnd
    }

    return snippets
}

/**
 * Extract `(key, id, label)` triples from `demoCodeSample(...)` calls. Also
 * matches site-local plural wrappers named `demoCodeSamples(...)`, which
 * share the same leading arguments.
 */
export function parseCodeSamples(source: string): DemoCodeSample[] {
    const samples: DemoCodeSample[] = []
    const callPattern = /\bdemoCodeSamples?\(/g
    let match: RegExpExecArray | null

    while ((match = callPattern.exec(source))) {
        const argsStart = match.index + match[0].length - 1
        const argsSource = readBalanced(source, argsStart, '(', ')')
        const args = splitTopLevelArguments(argsSource)
            .slice(0, 3)
            .map((argument) => decodeStringLiteral(argument.trim()))

        if (args.length === 3) {
            const [key, id, label] = args
            samples.push({ key, id, label })
        }

        callPattern.lastIndex = argsStart + argsSource.length + 2
    }

    return samples
}

export function notesFromSnippet(source: string): string[] {
    const notes: string[] = []
    const itemPattern = /<li\b[^>]*>([\s\S]*?)<\/li>/g
    let match: RegExpExecArray | null

    while ((match = itemPattern.exec(source))) {
        const note = htmlFragmentToMarkdown(match[1])
        if (note) notes.push(note)
    }

    return notes
}

export function htmlFragmentToMarkdown(source: string): string {
    return normalizeInline(
        source
            .replace(/<!--[\s\S]*?-->/g, '')
            .replace(/<\s*[A-Z][A-Za-z0-9]*(?:\s[^>]*)?\/>/g, '')
            .replace(
                /<a\b[^>]*href=(['"])(.*?)\1[^>]*>([\s\S]*?)<\/a>/g,
                (_match, _quote: string, href: string, label: string) =>
                    `[${htmlFragmentToMarkdown(label)}](${href})`
            )
            .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/g, (_match, code: string) => {
                const cleanCode = normalizeInline(cleanSvelteStringExpression(stripTags(code)))
                return cleanCode ? `\`${cleanCode.replaceAll('`', '\\`')}\`` : ''
            })
            .replace(/<br\s*\/?>/g, ' ')
            .replace(/<\/p>|<\/div>|<\/span>/g, ' ')
            .replace(/<[^>]+>/g, ' ')
    )
}

function cleanSvelteStringExpression(source: string): string {
    const trimmed = decodeHtml(source).trim()
    const match = /^\{\s*(['"`])([\s\S]*)\1\s*\}$/.exec(trimmed)
    if (!match) return trimmed

    return decodeStringBody(match[2], match[1])
}

export function parseBarCells(source: string): BarCell[] {
    const cells: BarCell[] = []
    const cellPattern = /\{\s*k:\s*(['"`])([\s\S]*?)\1\s*,\s*v:\s*(['"`])([\s\S]*?)\3\s*\}/g
    let match: RegExpExecArray | null

    while ((match = cellPattern.exec(source))) {
        cells.push({
            key: normalizeInline(decodeStringBody(match[2], match[1])),
            value: normalizeInline(decodeStringBody(match[4], match[3]))
        })
    }

    return cells
}

/**
 * Locate a `const <name> = [ … ]` array literal and return its inner source,
 * or `null` when the file declares no such array (e.g. the index page builds
 * its list dynamically). Callers that require the array use
 * {@link extractConstArray}; callers that can fall back to folder discovery
 * use this nullable form directly.
 */
export function findConstArray(source: string, constName: string): string | null {
    const pattern = new RegExp(`const\\s+${constName}\\b[^=]*=\\s*\\[`)
    const match = pattern.exec(source)
    if (!match) return null

    return readBalanced(source, match.index + match[0].length - 1, '[', ']')
}

export function extractConstArray(source: string, constName: string): string {
    const arraySource = findConstArray(source, constName)
    if (arraySource === null)
        throw new Error(`[docs-kit:example-mirrors] Could not find const ${constName} array`)

    return arraySource
}

export function splitTopLevelObjects(source: string): string[] {
    const objects: string[] = []
    let index = 0

    while (index < source.length) {
        const objectStart = source.indexOf('{', index)
        if (objectStart === -1) break

        const objectSource = readBalanced(source, objectStart, '{', '}')
        objects.push(objectSource)
        index = objectStart + objectSource.length + 2
    }

    return objects
}

export function splitTopLevelArguments(source: string): string[] {
    const args: string[] = []
    let currentStart = 0
    let depth = 0
    let quote = ''
    let escaped = false
    let lineComment = false
    let blockComment = false

    for (let index = 0; index < source.length; index += 1) {
        const char = source[index]
        const next = source[index + 1]

        if (lineComment) {
            if (char === '\n') lineComment = false
            continue
        }

        if (blockComment) {
            if (char === '*' && next === '/') {
                blockComment = false
                index += 1
            }
            continue
        }

        if (quote) {
            if (escaped) {
                escaped = false
            } else if (char === '\\') {
                escaped = true
            } else if (char === quote) {
                quote = ''
            }
            continue
        }

        if (char === '/' && next === '/') {
            lineComment = true
            index += 1
            continue
        }

        if (char === '/' && next === '*') {
            blockComment = true
            index += 1
            continue
        }

        if (char === '"' || char === "'" || char === '`') {
            quote = char
            continue
        }

        if (char === '(' || char === '[' || char === '{') depth += 1
        if (char === ')' || char === ']' || char === '}') depth -= 1

        if (char === ',' && depth === 0) {
            args.push(source.slice(currentStart, index).trim())
            currentStart = index + 1
        }
    }

    const lastArg = source.slice(currentStart).trim()
    if (lastArg) args.push(lastArg)

    return args
}

export function requiredStringField(source: string, field: string): string {
    return normalizeInline(decodeStringLiteral(requiredField(source, field)))
}

export function optionalIdentifierField(source: string, field: string): string | undefined {
    const value = optionalField(source, field)
    if (!value) return undefined

    return /^[A-Za-z_$][\w$]*$/.test(value) ? value : undefined
}

export function requiredObjectField(source: string, field: string): string {
    const value = requiredField(source, field)
    if (!value.startsWith('{'))
        throw new Error(`[docs-kit:example-mirrors] Field ${field} is not an object`)

    return readBalanced(value, 0, '{', '}')
}

export function optionalArrayField(source: string, field: string): string | undefined {
    const value = optionalField(source, field)
    if (!value || !value.startsWith('[')) return undefined

    return readBalanced(value, 0, '[', ']')
}

export function titleFromObject(source: string): string {
    return normalizeInline(
        ['prefix', 'accent', 'suffix', 'end']
            .map((field) => {
                const value = optionalField(source, field)
                return value ? decodeStringLiteral(value) : ''
            })
            .join('')
    )
}

export function requiredSeoString(source: string, field: string): string {
    const value = optionalSeoString(source, field)
    if (!value) throw new Error(`[docs-kit:example-mirrors] Missing seo.${field}`)

    return value
}

export function optionalSeoString(source: string, field: string): string | undefined {
    if (field === 'h1') {
        const h1Match = /seo\.h1\s*=\s*\{/.exec(source)
        if (!h1Match) return undefined

        const objectStart = h1Match.index + h1Match[0].length - 1
        const objectSource = readBalanced(source, objectStart, '{', '}')
        const title = optionalField(objectSource, 'title')
        return title ? normalizeInline(decodeStringLiteral(title)) : undefined
    }

    const match = new RegExp(`seo\\.${field}\\s*=`).exec(source)
    if (!match) return undefined

    const valueStart = skipWhitespace(source, match.index + match[0].length)
    return normalizeInline(decodeStringLiteral(readStringLiteral(source, valueStart)))
}

export function requiredField(source: string, field: string): string {
    const value = optionalField(source, field)
    if (!value) throw new Error(`[docs-kit:example-mirrors] Missing field ${field}`)

    return value
}

export function optionalField(source: string, field: string): string | undefined {
    const pattern = new RegExp(`\\b${field}\\s*:`)
    const match = pattern.exec(source)
    if (!match) return undefined

    const valueStart = skipWhitespace(source, match.index + match[0].length)
    const char = source[valueStart]

    if (char === '"' || char === "'" || char === '`') {
        return readStringLiteral(source, valueStart)
    }

    if (char === '{') {
        const content = readBalanced(source, valueStart, '{', '}')
        return `{${content}}`
    }

    if (char === '[') {
        const content = readBalanced(source, valueStart, '[', ']')
        return `[${content}]`
    }

    const scalarMatch = /^[A-Za-z_$][\w$]*/.exec(source.slice(valueStart))
    if (scalarMatch) return scalarMatch[0]

    return undefined
}

export function readBalanced(
    source: string,
    openIndex: number,
    open: string,
    close: string
): string {
    if (source[openIndex] !== open) {
        throw new Error(`[docs-kit:example-mirrors] Expected ${open} at index ${openIndex}`)
    }

    let depth = 0
    let quote = ''
    let escaped = false
    let lineComment = false
    let blockComment = false

    for (let index = openIndex; index < source.length; index += 1) {
        const char = source[index]
        const next = source[index + 1]

        if (lineComment) {
            if (char === '\n') lineComment = false
            continue
        }

        if (blockComment) {
            if (char === '*' && next === '/') {
                blockComment = false
                index += 1
            }
            continue
        }

        if (quote) {
            if (escaped) {
                escaped = false
            } else if (char === '\\') {
                escaped = true
            } else if (char === quote) {
                quote = ''
            }
            continue
        }

        if (char === '/' && next === '/') {
            lineComment = true
            index += 1
            continue
        }

        if (char === '/' && next === '*') {
            blockComment = true
            index += 1
            continue
        }

        if (char === '"' || char === "'" || char === '`') {
            quote = char
            continue
        }

        if (char === open) depth += 1

        if (char === close) {
            depth -= 1
            if (depth === 0) return source.slice(openIndex + 1, index)
        }
    }

    throw new Error(`[docs-kit:example-mirrors] Missing closing ${close}`)
}

export function readStringLiteral(source: string, start: number): string {
    const quote = source[start]
    let escaped = false

    for (let index = start + 1; index < source.length; index += 1) {
        const char = source[index]

        if (escaped) {
            escaped = false
        } else if (char === '\\') {
            escaped = true
        } else if (char === quote) {
            return source.slice(start, index + 1)
        }
    }

    throw new Error(`[docs-kit:example-mirrors] Missing closing quote for string at index ${start}`)
}

export function decodeStringLiteral(source: string): string {
    const quote = source[0]
    if (quote !== '"' && quote !== "'" && quote !== '`') {
        throw new Error(
            `[docs-kit:example-mirrors] Expected string literal, got ${source.slice(0, 20)}`
        )
    }

    return decodeStringBody(source.slice(1, -1), quote)
}

/**
 * Decode JavaScript string escape sequences in a single pass so `\\n`
 * becomes literal `\n` (two characters) rather than backslash + newline.
 */
export function decodeStringBody(source: string, _quote?: string): string {
    return decodeHtml(
        source.replace(/\\([\\nrt'"`])/g, (_match, char: string) => ESCAPE_MAP[char] ?? char)
    )
}

function stripTags(source: string): string {
    return source.replace(/<[^>]+>/g, ' ')
}

export function decodeHtml(source: string): string {
    return source
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&amp;', '&')
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&apos;', "'")
        .replaceAll('&nbsp;', ' ')
}

export function normalizeInline(source: string): string {
    return decodeHtml(source).replace(/\s+/g, ' ').trim()
}

export function stripTitleSuffix(source: string): string {
    return source.replace(/\s*\|\s*Examples\s*\|.*$/i, '').trim()
}

function skipWhitespace(source: string, start: number): number {
    let index = start
    while (/\s/.test(source[index] ?? '')) index += 1
    return index
}
