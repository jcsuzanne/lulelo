<script lang="ts">
  import { X } from '@lucide/svelte';
  import { draft, persist, removeItem, type DraftItem } from '../lib/draft.svelte.ts';

  let { item, placeholder }: { item: DraftItem; placeholder?: string } = $props();
  let el = $state<HTMLTextAreaElement>();

  const SEVS = [
    { v: 'required', label: 'Requis', cls: 'bg-ko-soft text-ko' },
    { v: 'suggested', label: 'Souhaité', cls: 'bg-warn-soft text-warn' },
    { v: 'question', label: 'Question', cls: 'bg-accent-soft text-accent' },
  ] as const;

  // Demande tout juste créée : on l'amène à l'écran et on y place le curseur.
  $effect(() => {
    if (draft.focusKey !== item.key || !el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
    draft.focusKey = null;
  });

  function autosize(node: HTMLTextAreaElement) {
    const fit = () => { node.style.height = 'auto'; node.style.height = `${node.scrollHeight}px`; };
    fit();
    node.addEventListener('input', fit);
    return { destroy: () => node.removeEventListener('input', fit) };
  }

  const answer = $derived(item.severity === 'answer');
</script>

<div class="rounded-lg border bg-bg/60 p-2 focus-within:border-border-strong {answer ? 'border-accent/40' : 'border-border'}">
  <div class="flex items-start gap-1.5">
    <textarea
      bind:this={el}
      data-draft={item.key}
      bind:value={item.text}
      oninput={persist}
      use:autosize
      rows="1"
      placeholder={placeholder ?? (answer ? 'Ta réponse à l\'agent…' : 'Ce qui doit changer, précisément…')}
      class="min-h-[26px] flex-1 resize-none bg-transparent px-1 py-0.5 text-[13px] leading-snug outline-none placeholder:text-faint"
    ></textarea>
    <button class="icon-btn -mt-0.5 size-6!" title="Retirer" onclick={() => removeItem(item.key)}><X size={13} strokeWidth={1.75} /></button>
  </div>
  {#if !answer}
    <div class="mt-1.5 flex rounded-md border border-border p-0.5 text-[11px]" style="width: fit-content">
      {#each SEVS as s}
        <button
          class="rounded px-1.5 py-0.5 font-medium transition-colors {item.severity === s.v ? s.cls : 'text-muted hover:text-text'}"
          onclick={() => { item.severity = s.v; persist(); }}
        >{s.label}</button>
      {/each}
    </div>
  {:else}
    <p class="mt-1 px-1 text-[11px] text-accent">Réponse à la question de l'agent</p>
  {/if}
</div>
