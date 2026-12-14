import type { NavItem } from '../types/nav.js'

type OtherProject = {
    url: string
    slug: string
    shortDescription: string
}

export interface FetchOtherProjectsOptions {
    /** Cache TTL in milliseconds. Defaults to 1 hour. */
    ttlMs?: number
    /** When true, bypasses the in-memory cache and fetches fresh data. */
    bypassCache?: boolean
}

interface OtherProjectsCacheEntry {
    fetchedAt: number
    projects: OtherProject[]
}

const DEFAULT_TTL_MS = 60 * 60 * 1000
const FETCH_TIMEOUT_MS = 5000
const OTHERS_URL = 'https://svelte.page/api/v1/others'

let cache: OtherProjectsCacheEntry | null = null
let inFlight: Promise<OtherProject[] | null> | null = null

/**
 * Clears the in-memory cache and in-flight state for `fetchOtherProjects`.
 * Primarily intended for deterministic unit tests.
 */
export function resetOtherProjectsCache(): void {
    cache = null
    inFlight = null
}

function toNavItems(projects: OtherProject[], slug: string): NavItem[] {
    return projects
        .filter((project) => project.slug !== slug)
        .map((project) => ({
            title: project.slug.toLowerCase(),
            href: project.url,
            external: true
        }))
}

async function fetchRawOtherProjects(): Promise<OtherProject[] | null> {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

    try {
        const response = await fetch(OTHERS_URL, {
            signal: controller.signal
        })

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`)
        }

        const projects = (await response.json()) as OtherProject[]

        if (!Array.isArray(projects)) {
            throw new Error('Invalid response: expected array')
        }

        return projects.filter(
            (p): p is OtherProject =>
                p != null &&
                typeof p.slug === 'string' &&
                typeof p.url === 'string' &&
                typeof p.shortDescription === 'string'
        )
    } catch (error) {
        console.error('Failed to fetch other projects:', error)
        return null
    } finally {
        clearTimeout(timeoutId)
    }
}

/**
 * Server-side helper to fetch "Other Projects" from the Humanspeak registry.
 * Filters out the current project by slug and returns NavItem[] for direct use in Sidebar.
 *
 * Caches successful responses in memory (default 1 hour) and coalesces concurrent
 * cache misses into a single upstream request. Failures are not cached.
 *
 * @param slug - The current project's slug to filter out (e.g., 'markdown', 'motion')
 * @param options - Optional cache TTL / bypass controls
 * @returns NavItem[] of other Humanspeak projects
 */
export async function fetchOtherProjects(
    slug: string,
    options: FetchOtherProjectsOptions = {}
): Promise<NavItem[]> {
    const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
    const bypassCache = options.bypassCache ?? false

    if (!bypassCache && cache && Date.now() - cache.fetchedAt < ttlMs) {
        return toNavItems(cache.projects, slug)
    }

    let projects: OtherProject[] | null
    if (bypassCache) {
        projects = await fetchRawOtherProjects()
    } else {
        if (!inFlight) {
            inFlight = fetchRawOtherProjects().finally(() => {
                inFlight = null
            })
        }
        projects = await inFlight
        if (projects !== null) {
            cache = { fetchedAt: Date.now(), projects }
        }
    }

    return projects ? toNavItems(projects, slug) : []
}
