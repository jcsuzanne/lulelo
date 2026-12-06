<script lang="ts">
  import type { Snippet } from 'svelte';
  import { TONE, type Tone } from '../lib/format.ts';
  let { tone = 'idle', dashed = false, children }: { tone?: Tone; dashed?: boolean; children: Snippet } = $props();
</script>

<span
  class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap {TONE[tone]}"
  class:pill-dashed={dashed}
>
  {@render children()}
</span>

<style>
  .pill-dashed { outline: 1px dashed currentColor; outline-offset: -1px; background: transparent; }
</style>
