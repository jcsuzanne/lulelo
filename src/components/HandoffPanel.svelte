<script lang="ts">
  import { Copy, Check, Download, FileJson, FileText, CircleDot, CircleCheck, ChevronDown, GitMerge, CircleX, Hourglass, Trash2, GitBranch } from '@lucide/svelte';
  import { api } from '../lib/api.ts';
  import { relTime, fmtDate } from '../lib/format.ts';
  import type { Decision, MergeReport } from '../../shared/types.ts';

  let { project, branch, decision, laterRevision, delivered, merge }: {
    project: string; branch: string; decision: Decision; laterRevision?: number; delivered?: string; merge?: MergeReport;
  } = $props();

  let data = $state<{ markdown: string; generated: boolean; path: string | null; decisionPath: string } | null>(null);
  let error = $state<string | null>(null);
  let copied = $state<'prompt' | 'path' | null>(null);
  let open = $state(true);

  $effect(() => {
    api.handoff(project, branch, decision.decision_id).then((d) => (data = d)).catch((e) => (error = (e as Error).message));
  });

  async function copy(text: string, what: 'prompt' | 'path') {
    try {
      await navigator.clipboard.writeText(text);
      copied = what;
      setTimeout(() => { if (copied === what) copied = null; }, 1800);
    } catch { error = 'Copie refusée par le navigateur : sélectionner le texte manuellement.'; }
  }

  const needsAgent = $derived(decision.decision !== 'approved');
</script>

<div class="rounded-xl border border-border bg-surface-2/50">
  {#if decision.merge}
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border px-4 py-3">
      {#if merge?.status === 'merged'}
        <span class="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ok" title={fmtDate(merge.reported_at)}>
          <GitMerge size={14} strokeWidth={2} /> Mergé dans <span class="font-mono">{merge.target}</span> · <span class="font-mono">{merge.commit}</span>
        </span>
        <span class="text-[12px] text-muted">Avance rapide locale par {merge.agent ?? "l'agent"} · {relTime(merge.reported_at)}. Rien n'a été poussé ni déployé.</span>
        {#if merge.branch_deleted}
          <span class="inline-flex w-full items-center gap-1.5 text-[12px] text-muted"><Trash2 size={13} strokeWidth={1.75} /> Branche locale supprimée (la branche distante n'est pas touchée).</span>
        {:else if merge.branch_kept_reason}
          <span class="inline-flex w-full items-center gap-1.5 text-[12px] text-warn"><GitBranch size={13} strokeWidth={1.75} /> Branche gardée : {merge.branch_kept_reason}</span>
        {:else if decision.merge.delete_branch}
          <span class="inline-flex w-full items-center gap-1.5 text-[12px] text-faint"><GitBranch size={13} strokeWidth={1.75} /> Suppression de la branche demandée, non rapportée.</span>
        {/if}
      {:else if merge?.status === 'refused'}
        <span class="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ko" title={fmtDate(merge.reported_at)}>
          <CircleX size={14} strokeWidth={2} /> Merge refusé par l'agent
        </span>
        <span class="text-[12px] text-muted">{merge.reason}</span>
      {:else}
        <span class="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-accent">
          <Hourglass size={14} strokeWidth={2} /> Merge demandé dans <span class="font-mono">{decision.merge.target}</span>{decision.merge.delete_branch ? ', puis suppression de la branche' : ''}
        </span>
        <span class="text-[12px] text-muted">{delivered ? "L'agent vérifie les garde-fous et fait l'avance rapide." : "En attente d'un agent : aucun n'a encore reçu la demande."}</span>
      {/if}
    </div>
  {/if}
  <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
    {#if laterRevision}
      <span class="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ok">
        <CircleCheck size={14} strokeWidth={2} /> Repris : l'agent a publié la rev {laterRevision}
      </span>
    {:else if delivered}
      <span class="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ok" title={fmtDate(delivered)}>
        <CircleCheck size={14} strokeWidth={2} /> Reçu par l'agent · {relTime(delivered)}
      </span>
      <span class="text-[12px] text-muted">{needsAgent ? (decision.decision === 'rejected' ? "Il s'arrête et attend tes instructions." : 'Il prépare la révision suivante.') : decision.merge ? 'Le merge est entre ses mains ; rien ne sera poussé ni déployé.' : "Rien n'a été mergé ni déployé."}</span>
    {:else if needsAgent}
      <span class="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-warn">
        <CircleDot size={14} strokeWidth={2} /> Exporté · prêt à transmettre
      </span>
      <span class="text-[12px] text-muted">Aucun agent n'a reçu ce retour automatiquement.</span>
    {:else}
      <span class="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ok">
        <CircleCheck size={14} strokeWidth={2} /> Décision enregistrée
      </span>
      <span class="text-[12px] text-muted">{decision.merge ? 'lulelo ne merge pas lui-même : la demande attend un agent.' : "Rien n'a été mergé ni déployé."}</span>
    {/if}
  </div>

  <div class="flex flex-wrap items-center gap-1.5 border-t border-border px-4 py-2.5">
    <button
      class="inline-flex items-center gap-1.5 rounded-lg bg-text px-3 py-1.5 text-[12.5px] font-medium text-bg disabled:opacity-40"
      disabled={!data}
      onclick={() => data && copy(data.markdown, 'prompt')}
    >
      {#if copied === 'prompt'}<Check size={13} strokeWidth={2} /> Copié{:else}<Copy size={13} strokeWidth={1.75} /> Copier le prompt de reprise{/if}
    </button>
    <a class="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[12.5px] hover:border-border-strong" href={api.downloadUrl(project, branch, 'decisions', decision.decision_id)} download>
      <FileJson size={13} strokeWidth={1.75} /> decision.json
    </a>
    <a class="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[12.5px] hover:border-border-strong" href={api.downloadUrl(project, branch, 'handoff', decision.decision_id)} download>
      <Download size={13} strokeWidth={1.75} /> handoff.md
    </a>
    {#if data?.path}
      <button class="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] text-muted hover:text-text" onclick={() => copy(data!.path!, 'path')} title={data.path}>
        {#if copied === 'path'}<Check size={13} strokeWidth={2} /> Chemin copié{:else}<FileText size={13} strokeWidth={1.75} /> Copier le chemin{/if}
      </button>
    {/if}
    <button class="ml-auto inline-flex items-center gap-1 text-[12px] text-muted hover:text-text" onclick={() => (open = !open)}>
      {open ? 'Masquer' : 'Aperçu'} <span class="transition {open ? 'rotate-180' : ''}"><ChevronDown size={13} /></span>
    </button>
  </div>

  {#if error}<p class="border-t border-border px-4 py-2 text-[12px] text-ko">{error}</p>{/if}
  {#if open && data}
    <pre class="max-h-[420px] overflow-auto border-t border-border bg-code-bg px-4 py-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap">{data.markdown}</pre>
    {#if data.generated}<p class="border-t border-border px-4 py-1.5 text-[11px] text-faint">Handoff reconstitué (aucun fichier enregistré pour cette décision).</p>{/if}
  {/if}
</div>
