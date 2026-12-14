import { getContext, setContext } from 'svelte'

export type SeoContext = {
    title?: string
    description?: string
    h1?: {
        title: string
        id?: string
        mode?: 'sr-only' | 'visible' | 'none'
    }
    ogTitle?: string
    ogTagline?: string
    ogFeatures?: string[]
    ogSlug?: string
    ogType?: 'website' | 'article'
    /** Site-relative `.md` mirror URL for `<link rel="alternate" type="text/markdown">`. */
    markdownHref?: string
}

const SeoContextSymbol = Symbol('seo')

export const getSeoContext = (): SeoContext | undefined => {
    return getContext(SeoContextSymbol)
}

export const setSeoContext = (context: SeoContext): void => {
    setContext(SeoContextSymbol, context)
}
