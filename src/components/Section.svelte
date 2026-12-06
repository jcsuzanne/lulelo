<script lang="ts">
  import type { Snippet, Component } from 'svelte';
  let { id, title, icon: Icon, count, children, aside }: {
    id?: string; title: string; icon?: Component<{ size?: number; strokeWidth?: number }>; count?: number; children: Snippet; aside?: Snippet;
  } = $props();
</script>

<section {id} data-nav={id ? "" : undefined} class="card scroll-mt-16 p-5">
  <header class="mb-3.5 flex items-center gap-2">
    {#if Icon}<span class="text-muted"><Icon size={14} strokeWidth={1.75} /></span>{/if}
    <h2 class="label-caps">{title}</h2>
    {#if count !== undefined}<span class="text-[11px] text-faint tabular-nums">{count}</span>{/if}
    {#if aside}<div class="ml-auto">{@render aside()}</div>{/if}
  </header>
  {@render children()}
</section>
