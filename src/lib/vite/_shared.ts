import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve as resolvePath, sep } from 'node:path'

const warnedMissingInserts = new Set<string>()

/** Normalize an OS-native path to posix forward slashes. */
export function toPosix(filePath: string): string {
    return sep === '/' ? filePath : filePath.split(sep).join('/')
}

/** Return true when running inside Vitest (`process.env.VITEST === 'true'`). */
export function isVitest(): boolean {
    return process.env.VITEST === 'true'
}

/** Write `next` to `outPath` unless the file on disk already holds identical content. */
export async function writeIfChanged(outPath: string, next: string): Promise<boolean> {
    if (existsSync(outPath)) {
        try {
            if ((await readFile(outPath, 'utf8')) === next) return false
        } catch {
            /* fall through and write */
        }
    }
    await mkdir(dirname(outPath), { recursive: true })
    await writeFile(outPath, next, 'utf8')
    return true
}

/** Every `.md` file under `dir`, as posix paths relative to `dir`, sorted. */
export async function findMarkdown(dir: string, prefix = ''): Promise<string[]> {
    let entries
    try {
        entries = await readdir(dir, { withFileTypes: true })
    } catch {
        return []
    }
    const found = await Promise.all(
        entries.map(async (entry) => {
            const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
            if (entry.isDirectory()) return findMarkdown(join(dir, entry.name), rel)
            return entry.name.endsWith('.md') ? [rel] : []
        })
    )
    return found.flat().sort()
}

/**
 * Read a curated insert (`prepend` / `append`) from disk. Returns `''` when
 * the option is unset; returns `''` and warns once per `(pluginTag, absPath)`
 * when the option is set but the file is missing.
 */
export async function readInsert(
    rel: string,
    root: string,
    label: 'prepend' | 'append',
    pluginTag: string
): Promise<string> {
    if (!rel) return ''
    const abs = resolvePath(root, rel)
    if (!existsSync(abs)) {
        const warnKey = `${pluginTag}:${abs}`
        if (!warnedMissingInserts.has(warnKey)) {
            warnedMissingInserts.add(warnKey)
            console.warn(
                `[${pluginTag}] \`${label}\` set to "${rel}" but file does not exist; skipping.`
            )
        }
        return ''
    }
    try {
        const raw = await readFile(abs, 'utf8')
        return raw.replace(/\s+$/, '')
    } catch {
        return ''
    }
}

async function pruneStaleMarkdownRecursive(
    dir: string,
    outputAbs: string,
    expectedRelPaths: Set<string>
): Promise<boolean> {
    let entries
    try {
        entries = await readdir(dir, { withFileTypes: true })
    } catch {
        return false
    }

    let prunedAny = false
    for (const entry of entries) {
        const full = resolvePath(dir, entry.name)
        if (entry.isDirectory()) {
            const childPruned = await pruneStaleMarkdownRecursive(full, outputAbs, expectedRelPaths)
            if (childPruned) {
                prunedAny = true
                try {
                    const remaining = await readdir(full)
                    if (remaining.length === 0) {
                        await rm(full, { recursive: true, force: true })
                    }
                } catch {
                    /* ignore concurrent removal */
                }
            }
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
            const rel = toPosix(relative(outputAbs, full))
            if (!expectedRelPaths.has(rel)) {
                await rm(full, { force: true })
                prunedAny = true
            }
        }
    }
    return prunedAny
}

/**
 * Recursively remove `.md` files under `outputAbs` whose posix path relative to
 * `outputAbs` is not in `expectedRelPaths`, leaving unrelated files and folders
 * intact. Removes a subdirectory only when pruning stale `.md` files emptied it.
 */
export async function pruneStaleMarkdown(
    outputAbs: string,
    expectedRelPaths: Set<string>
): Promise<void> {
    if (!existsSync(outputAbs)) return
    const normalized = new Set([...expectedRelPaths].map((p) => toPosix(p).replace(/^\/+/, '')))
    await pruneStaleMarkdownRecursive(outputAbs, outputAbs, normalized)
}
