<script lang="ts">
  // Merge demandé après coup : nouvelle approbation de la même révision, avec merge.
  // Les points gardent le sort de l'approbation précédente (rien n'est réexaminé).
  import { untrack } from 'svelte';
  import { GitMerge, LoaderCircle } from '@lucide/svelte';
  import { api } from '../lib/api.ts';
  import type { Decision, ReviewPackage, ValidationIssue } from '../../shared/types.ts';

  let { project, branch, pkg, previous, retry = false, agentListening = false, ondecided }: {
    project: string; branch: string; pkg: ReviewPackage; previous: Decision;
    retry?: boolean; agentListening?: boolean; ondecided: (d: Decision) => void;
  } = $props();

  let open = $state(false);
  let target = $state(untrack(() => previous.merge?.target ?? pkg.source.base ?? 'main'));
  let deleteBranch = $state(untrack(() => previous.merge?.delete_branch ?? true));
  let sending = $state(false);
  let errors = $state<ValidationIssue[]>([]);

  async function send() {
    errors = [];
    if (!target.trim()) { errors = [{ path: '', message: 'Indiquer la branche cible.' }]; return; }
    sending = true;
    try {
      const r = await api.decide(project, branch, {
        revision: previous.revision,
        decision: 'approved',
        comment: retry ? `Nouvelle demande de merge (la précédente, ${previous.decision_id}, n'a pas abouti).` : `Merge demandé après l'approbation ${previous.decision_id}.`,
        feedback: [],
        points: previous.points?.map((p) => ({ ref: p.ref, outcome: p.outcome })),
        merge: { target: target.trim(), delete_branch: deleteBranch },
      });
      if (r.ok && r.decision) { open = false; ondecided(r.decision); } else errors = r.errors;
    } catch (e) { errors = [{ path: '', message: (e as Error).message }]; }
    finally { sending = false; }
  }
</script>

{#if !open}
  <button class="inline-flex items-center gap-1.5 rounded-lg border border-ok/50 px-2.5 py-1.5 text-[12.5px] font-medium text-ok hover:bg-ok-soft"
    onclick={() => (open = true)}>
    <GitMerge size={13} strokeWidth={2} /> {retry ? 'Redemander le merge…' : 'Demander le merge…'}
  </button>
{:else}
  <div class="flex flex-col gap-2 rounded-lg border border-ok/40 bg-ok-soft/40 p-2.5 text-[12.5px]">
    <label class="flex flex-wrap items-center gap-1.5 text-muted">
      Merger <span class="font-mono text-text">{pkg.source.branch}</span> dans
      <input bind:value={target} spellcheck="false" aria-label="Branche cible du merge"
        class="w-[84px] rounded border border-border bg-bg px-1.5 py-0.5 font-mono text-[11.5px] text-text outline-none" />
    </label>
    <label class="flex items-center gap-1.5 text-[12px] text-muted" title="Après un merge réussi : git branch -d (jamais -D). Branche distante non touchée.">
      <input type="checkbox" bind:checked={deleteBranch} class="accent-[var(--ok)]" /> puis supprimer la branche
    </label>
    {#if errors.length}<ul class="text-[12px] text-ko">{#each errors as e}<li>{e.path ? `${e.path} — ` : ''}{e.message}</li>{/each}</ul>{/if}
    <div class="flex items-center gap-2">
      <button class="inline-flex items-center gap-1.5 rounded-lg bg-ok px-3 py-1.5 font-medium text-white hover:brightness-110 disabled:opacity-50" disabled={sending} onclick={send}>
        {#if sending}<LoaderCircle size={13} class="animate-spin" />{:else}<GitMerge size={13} strokeWidth={2} />{/if} Demander le merge
      </button>
      <button class="text-muted hover:text-text" onclick={() => (open = false)}>Annuler</button>
    </div>
    <p class="text-[11px] leading-snug text-faint">
      Approbation inchangée, merge ajouté. Fait par l'agent, en local, sans push.
      {agentListening ? "Un agent écoute : il s'en charge maintenant." : "Aucun agent n'écoute : le merge se fera à sa reprise (/lulelo dans la session)."}
    </p>
  </div>
{/if}
