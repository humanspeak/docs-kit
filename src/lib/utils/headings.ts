import GithubSlugger, { slug as baseSlug } from 'github-slugger'

export type TocHeading = {
    id: string
    text: string
    level: number
    element: HTMLElement
}

/**
 * Generate a unique heading ID using `github-slugger`, skipping any IDs
 * already present in `usedIds` and falling back to `heading-<fallbackIndex>`
 * when the text is empty or produces an empty slug.
 */
export function slugifyHeading(
    text: string,
    slugger: GithubSlugger,
    fallbackIndex: number,
    usedIds?: Set<string>
): string {
    const trimmed = text.trim()
    const source = trimmed && baseSlug(trimmed) ? trimmed : `heading-${fallbackIndex}`
    let id = slugger.slug(source)

    while (usedIds?.has(id)) {
        id = slugger.slug(source)
    }

    usedIds?.add(id)
    return id
}

/**
 * Extract headings from a container element for table of contents.
 * Generates descriptive, slugified IDs for better URL anchors using github-slugger.
 */
export function extractHeadings(container: HTMLElement): TocHeading[] {
    const headingElements = Array.from(container.querySelectorAll('h1, h2, h3, h4, h5, h6'))
    const slugger = new GithubSlugger()
    const usedIds = new Set<string>()

    for (const el of headingElements) {
        if (el.id) {
            usedIds.add(el.id)
        }
    }

    return headingElements.map((el, index) => {
        const text = el.textContent?.trim() || ''
        const level = parseInt(el.tagName.charAt(1))

        // Use existing ID if present, otherwise generate a unique slug
        let id = el.id
        if (!id) {
            id = slugifyHeading(text, slugger, index, usedIds)
            el.id = id
        }

        return {
            id,
            text,
            level,
            element: el as HTMLElement
        }
    })
}
