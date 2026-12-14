<!--
  @component
  Admonition callout box for docs: info, note, warning, error, success variants.
-->
<script lang="ts">
    import CircleCheck from '@lucide/svelte/icons/circle-check'
    import CircleX from '@lucide/svelte/icons/circle-x'
    import Info from '@lucide/svelte/icons/info'
    import StickyNote from '@lucide/svelte/icons/sticky-note'
    import TriangleAlert from '@lucide/svelte/icons/triangle-alert'
    import type { Snippet } from 'svelte'

    type Props = {
        type?: 'info' | 'note' | 'warning' | 'error' | 'success'
        title?: string
        children?: Snippet
    }

    const { type = 'info', title = '', children }: Props = $props()

    const ariaRole: string = $derived(
        type === 'error' ? 'alert' : type === 'info' || type === 'note' ? 'note' : 'status'
    )

    const typeLabel: string = $derived(
        type === 'error'
            ? 'Error'
            : type === 'warning'
              ? 'Warning'
              : type === 'success'
                ? 'Success'
                : type === 'note'
                  ? 'Note'
                  : 'Information'
    )
</script>

<div class="admonition" data-type={type} role={ariaRole}>
    <span class="sr-only">{typeLabel}:</span>
    <div class="row">
        <div class="icon" aria-hidden="true">
            {#if type === 'error'}
                <CircleX class="size-4" />
            {:else if type === 'warning'}
                <TriangleAlert class="size-4" />
            {:else if type === 'success'}
                <CircleCheck class="size-4" />
            {:else if type === 'note'}
                <StickyNote class="size-4" />
            {:else}
                <Info class="size-4" />
            {/if}
        </div>
        <div class="body">
            {#if title}
                <div class="title">{title}</div>
            {/if}
            <div class="content">
                {@render children?.()}
            </div>
        </div>
    </div>
</div>

<style>
    .admonition {
        border: 1px solid var(--border);
        border-left-width: 4px;
        border-radius: 0.5rem;
        padding: 0.75rem 1rem;
        margin: 1rem 0;
        background: var(--card);
    }
    .admonition .row {
        display: flex;
        align-items: flex-start;
        gap: 0.5rem;
    }
    .admonition .icon {
        flex: none;
        width: 1rem;
        height: 1rem;
        margin-top: 0.125rem;
        font-size: 1rem;
        line-height: 1;
    }
    .admonition[data-type='info'] .icon {
        color: var(--brand-500);
    }
    .admonition[data-type='note'] .icon {
        color: var(--muted-foreground);
    }
    .admonition[data-type='warning'] .icon {
        color: var(--admonition-warning, #f59e0b);
    }
    .admonition[data-type='error'] .icon {
        color: var(--admonition-error, #ef4444);
    }
    .admonition[data-type='success'] .icon {
        color: var(--admonition-success, #22c55e);
    }
    .admonition .title {
        font-weight: 600;
        margin-bottom: 0.25rem;
    }
    .admonition[data-type='info'] {
        border-left-color: var(--brand-500);
    }
    .admonition[data-type='note'] {
        border-left-color: var(--muted-foreground);
    }
    .admonition[data-type='warning'] {
        border-left-color: var(--admonition-warning, #f59e0b);
    }
    .admonition[data-type='error'] {
        border-left-color: var(--admonition-error, #ef4444);
    }
    .admonition[data-type='success'] {
        border-left-color: var(--admonition-success, #22c55e);
    }
</style>
