<script lang="ts">
  import { Check, CheckCheck, PenLine, Reply, RotateCcw, Undo2, RefreshCw } from '@lucide/svelte';
  import DraftItemEditor from './DraftItemEditor.svelte';
  import { draft, askPoint, markOk, unmark, reopen, pointState } from '../lib/draft.svelte.ts';
  import type { ReviewPoint } from '../../shared/points.ts';

  let { point }: { point: ReviewPoint } = $props();

  const state = $derived(pointState(point));
  const items = $derived(draft.items.filter((i) => i.related_point === point.ref));
  const isFb = $derived(point.kind === 'feedback');
</script>

<div class="mt-2 flex flex-col gap-1.5" data-point={point.ref}>
  {#each items as item (item.key)}
    <DraftItemEditor {item} placeholder={isFb && item.severity !== 'answer' ? 'Ce qui ne va toujours pas…' : undefined} />
  {/each}

  {#if point.revisit && state !== 'ok' && state !== 'carried'}
    <p class="flex items-start gap-1.5 text-[12px] text-warn">
      <RefreshCw size={12} strokeWidth={2} class="mt-[3px] shrink-0" />
      <span>À revérifier — validé en rev {point.revisit.revision}, {point.revisit.reason}</span>
    </p>
  {/if}
  {#if state === 'carried'}
    <div class="flex items-center gap-2 text-[12px]">
      <span class="inline-flex items-center gap-1 rounded-md bg-ok-soft/70 px-2 py-0.5 text-ok" title="Inchangé depuis ta validation">
        <CheckCheck size={12} strokeWidth={2} /> Validé en rev {point.carried?.revision}
      </span>
      <button class="text-muted hover:text-text" onclick={() => reopen(point.ref)}>revoir</button>
    </div>
  {:else if state === 'ok'}
    <div class="flex items-center gap-2 text-[12px]">
      <span class="inline-flex items-center gap-1 rounded-md bg-ok-soft px-2 py-0.5 font-medium text-ok">
        <Check size={12} strokeWidth={2.25} /> {isFb ? 'Confirmé' : 'Validé'}
      </span>
      <button class="inline-flex items-center gap-1 text-muted hover:text-text" onclick={() => unmark(point.ref)}><Undo2 size={12} strokeWidth={1.75} /> annuler</button>
    </div>
  {:else if !items.length}
    <div class="flex flex-wrap items-center gap-1.5">
      <button class="pt-btn hover:border-ok/60 hover:bg-ok-soft hover:text-ok" onclick={() => markOk(point.ref)}
        title={isFb ? 'La réponse de l\'agent te convient' : 'Vu, rien à demander'}>
        <Check size={13} strokeWidth={2} /> {isFb ? 'Confirmer' : 'OK'}
      </button>
      <button class="pt-btn hover:border-warn/60 hover:bg-warn-soft hover:text-warn" onclick={() => askPoint(point)}>
        {#if isFb}<RotateCcw size={13} strokeWidth={1.75} /> Rouvrir{:else}<PenLine size={13} strokeWidth={1.75} /> Demander une modif{/if}
      </button>
      {#if point.question}
        <button class="pt-btn hover:border-accent/60 hover:bg-accent-soft hover:text-accent" onclick={() => askPoint(point, 'answer')}>
          <Reply size={13} strokeWidth={1.75} /> Répondre
        </button>
      {/if}
      <span class="text-[11px] text-faint">à traiter</span>
    </div>
  {/if}
</div>

<style>
  :global(.pt-btn) {
    display: inline-flex; align-items: center; gap: 0.35rem; border: 1px solid var(--border); border-radius: 7px;
    padding: 0.2rem 0.55rem; font-size: 12px; color: var(--muted); transition: background-color .12s, color .12s, border-color .12s;
  }
</style>
