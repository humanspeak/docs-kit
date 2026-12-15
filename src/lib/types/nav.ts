import type { Component } from 'svelte'

export type NavLink = {
    label: string
    href: string
    external?: boolean
}

export type NavItem = {
    title: string
    href: string
    icon?: Component
    external?: boolean
    /** When true, only exact path matches activate this item (no prefix matching) */
    exact?: boolean
}

export type NavSection = {
    title: string
    icon?: Component
    items: NavItem[]
}

/**
 * Normalize a docs pathname by stripping trailing slashes while preserving `'/'`.
 */
export function normalizeDocPath(pathname: string): string {
    return pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname
}

/**
 * Derive ordered, deduplicated internal `/docs` pager items from sidebar nav sections.
 */
export function deriveDocsPagerItems(sections: NavSection[]): { href: string; label: string }[] {
    const seen = new Set<string>()
    const items: { href: string; label: string }[] = []

    for (const item of sections.flatMap((section) => section.items)) {
        if (item.external) continue
        const href = normalizeDocPath(item.href)
        if (href !== '/docs' && !href.startsWith('/docs/')) continue
        if (seen.has(href)) continue
        seen.add(href)
        items.push({ href, label: item.title })
    }

    return items
}
