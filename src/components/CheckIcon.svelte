<script lang="ts">
  import { CircleCheck, CircleX, CircleDashed, Eye } from '@lucide/svelte';
  import type { CheckStatus } from '../../shared/types.ts';
  let { status, size = 13 }: { status: CheckStatus; size?: number } = $props();
</script>

{#if status === 'passed'}<CircleCheck {size} strokeWidth={2} />
{:else if status === 'failed'}<CircleX {size} strokeWidth={2} />
{:else if status === 'needs_review'}<Eye {size} strokeWidth={2} />
{:else}<CircleDashed {size} strokeWidth={2} />{/if}
