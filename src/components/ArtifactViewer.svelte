<script lang="ts">
  import { X, ExternalLink } from '@lucide/svelte';
  import { onMount } from 'svelte';

  let { url, title, kind, onclose }: { url: string; title: string; kind: 'image' | 'text'; onclose: () => void } = $props();

  const MAX_CHARS = 400_000;
  let text = $state<string | null>(null);
  let error = $state<string | null>(null);
  let truncated = $state(false);
  let dialog: HTMLDialogElement;

  onMount(() => {
    dialog.showModal();
    if (kind === 'text') {
      fetch(url)
        .then(async (r) => {
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `${r.status}`);
          const t = await r.text();
          truncated = t.length > MAX_CHARS;
          text = truncated ? t.slice(0, MAX_CHARS) : t;
        })
        .catch((e) => (error = (e as Error).message));
    }
  });

  const isDiff = $derived(/\.(diff|patch)$/i.test(title));
  function lineClass(l: string) {
    if (!isDiff) return '';
    if (l.startsWith('+++') || l.startsWith('---')) return 'text-muted';
    if (l.startsWith('+')) return 'bg-ok-soft text-ok';
    if (l.startsWith('-')) return 'bg-ko-soft text-ko';
    if (l.startsWith('@@')) return 'text-accent';
    return '';
  }
</script>

<dialog
  bind:this={dialog}
  onclose={onclose}
  onclick={(e) => { if (e.target === dialog) dialog.close(); }}
  class="m-auto max-h-[90vh] w-[min(1100px,94vw)] overflow-hidden rounded-xl border border-border bg-surface p-0 text-text shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
>
  <div class="flex items-center gap-2 border-b border-border px-4 py-2.5">
    <span class="truncate font-mono text-[12px]">{title}</span>
    <a href={url} target="_blank" rel="noopener noreferrer" class="icon-btn ml-auto" title="Ouvrir dans un onglet">
      <ExternalLink size={14} strokeWidth={1.75} />
    </a>
    <button class="icon-btn" onclick={() => dialog.close()} title="Fermer (Échap)"><X size={15} strokeWidth={1.75} /></button>
  </div>
  <div class="max-h-[calc(90vh-46px)] overflow-auto">
    {#if kind === 'image'}
      <img src={url} alt={title} class="mx-auto block max-w-full" />
    {:else if error}
      <p class="p-4 text-ko">Lecture impossible : {error}</p>
    {:else if text === null}
      <p class="p-4 text-muted">Chargement…</p>
    {:else}
      <pre class="bg-code-bg p-4 font-mono text-[12px] leading-relaxed">{#each text.split('\n') as l}<span class="block px-1 {lineClass(l)}">{l || ' '}</span>{/each}</pre>
      {#if truncated}<p class="px-4 py-2 text-[12px] text-warn">Affichage tronqué (fichier long).</p>{/if}
    {/if}
  </div>
</dialog>
