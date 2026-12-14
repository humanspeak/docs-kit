<!--
  @component
  Brutalist-mono examples-gallery pager (v2).

  Thin wrapper over `PagerV2` configured for `/examples/<slug>` detail routes.
  Renders nothing on `/examples` index routes (or when the current route is not
  in `items`), so `/examples/+layout.svelte` can mount it unconditionally.
-->
<script lang="ts">
    import { page } from '$app/state'
    import { normalizeDocPath } from '../types/nav.js'
    import PagerV2 from './PagerV2.svelte'

    interface Props {
        /** Ordered example routes and labels; order defines `№` numbering. */
        items: { href: string; label: string }[]
        /** Accessible label for the `<nav>`. Defaults to `'Example pagination'`. */
        ariaLabel?: string
        /** Center cell caption. Defaults to `'example'`. */
        counterLabel?: string
    }

    const { items, ariaLabel = 'Example pagination', counterLabel = 'example' }: Props = $props()

    const normalizedPath = $derived(normalizeDocPath(page.url.pathname))
    const isDetailRoute = $derived(normalizedPath.startsWith('/examples/'))
    const normalizedItems = $derived(
        items.map((item) => ({
            ...item,
            href: normalizeDocPath(item.href)
        }))
    )
</script>

{#if isDetailRoute && normalizedItems.length > 1}
    <PagerV2 items={normalizedItems} currentHref={normalizedPath} {ariaLabel} {counterLabel} />
{/if}
