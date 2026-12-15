<!--
  @component
  Brutalist-mono related-docs link strip for example pages (v2).

  Renders a full-width top-bordered strip beneath an interactive demo linking
  to the corresponding documentation page. Renders nothing when `href` is
  missing or when neither `title` nor `label` is provided, so example layouts
  can mount it unconditionally.
-->
<script lang="ts">
    import { MotionA } from '@humanspeak/svelte-motion'

    interface Props {
        /** Target documentation href (e.g. '/docs/use-spring'). */
        href?: string | null
        /** Documentation topic title used to build the default label. */
        title?: string | null
        /** Small uppercase monospace kicker above the link label. */
        kicker?: string
        /** Explicit link label override. Defaults to `Read the ${title} docs ↗`. */
        label?: string
        /** Accessible label for the wrapping `<nav>`. */
        ariaLabel?: string
    }

    const {
        href = null,
        title = null,
        kicker = '// related docs',
        label,
        ariaLabel = 'Related documentation'
    }: Props = $props()

    const resolvedLabel = $derived(label ?? (title ? `Read the ${title} docs ↗` : ''))
    const visible = $derived(Boolean(href && resolvedLabel))
</script>

{#if visible && href}
    <nav class="dk-example-doc-link" aria-label={ariaLabel}>
        <MotionA {href} class="dk-example-doc-link-anchor" whileTap={{ scale: 0.99 }}>
            <span class="dk-example-doc-link-kicker">{kicker}</span>
            <span class="dk-example-doc-link-label">{resolvedLabel}</span>
        </MotionA>
    </nav>
{/if}

<style>
    .dk-example-doc-link {
        border-top: 1px solid var(--brut-rule-2);
        overflow: hidden;
    }

    .dk-example-doc-link :global(.dk-example-doc-link-anchor) {
        display: flex;
        flex-direction: column;
        gap: 0.375rem;
        padding: 1rem 1.25rem;
        text-decoration: none;
        transition: background 0.15s;
    }

    .dk-example-doc-link :global(.dk-example-doc-link-kicker) {
        font-family: 'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace;
        font-size: 0.6875rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--brut-ink-3);
    }

    .dk-example-doc-link :global(.dk-example-doc-link-label) {
        font-family: 'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace;
        font-size: 0.9375rem;
        font-weight: 700;
        color: var(--brut-ink);
    }

    .dk-example-doc-link :global(a.dk-example-doc-link-anchor:hover) {
        background: var(--brut-accent-soft);
    }

    .dk-example-doc-link :global(a.dk-example-doc-link-anchor:hover .dk-example-doc-link-label) {
        color: var(--brut-accent);
    }
</style>
