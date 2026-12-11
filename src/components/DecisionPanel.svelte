<script lang="ts">
  import { untrack } from 'svelte';
  import {
    Check, PenLine, Reply, Circle, CircleDashed, Ban, LoaderCircle, GitMerge, Plus, MessageSquareText, ArrowRight,
    TriangleAlert, Image as ImageIcon, FileText, ListChecks, CheckCheck, RefreshCw, ChevronRight,
  } from '@lucide/svelte';
  import DraftItemEditor from './DraftItemEditor.svelte';
  import { draft, persist, addItem, clearDraft, pointState, isTreated, type PointState, type DraftItem } from '../lib/draft.svelte.ts';
  import { api } from '../lib/api.ts';
  import type { ReviewPoint } from '../../shared/points.ts';
  import type { Decision, ReviewPackage, ValidationIssue } from '../../shared/types.ts';

  let { project, branch, revision, pkg, points, agentWaiting = false, ondecided, onjump }: {
    project: string; branch: string; revision: number; pkg: ReviewPackage; points: ReviewPoint[];
    agentWaiting?: boolean; ondecided: (d: Decision) => void; onjump: (anchor: string) => void;
  } = $props();

  type Action = 'approved' | 'changes_requested' | 'rejected';
  let sending = $state<Action | null>(null);
  let errors = $state<ValidationIssue[]>([]);
  let approveAnyway = $state(false);
  let refusing = $state(false);
  let showComment = $state(untrack(() => !!draft.comment));

  // Merge à l'approbation : préférence mémorisée, cible = base déclarée par l'agent sinon main.
  const MKEY = 'lulelo.merge-on-approve';
  let merge = $state(localStorage.getItem(MKEY) === '1');
  let mergeTarget = $state(untrack(() => pkg.source.base) ?? 'main');
  let deleteBranch = $state(true);
  $effect(() => { localStorage.setItem(MKEY, merge ? '1' : '0'); });

  const states = $derived(new Map(points.map((p) => [p.ref, pointState(p)] as const)));
  // Déjà validés à une révision précédente et inchangés : hors du décompte, repliés.
  const carried = $derived(points.filter((p) => states.get(p.ref) === 'carried'));
  const active = $derived(points.filter((p) => states.get(p.ref) !== 'carried'));
  const remaining = $derived(active.filter((p) => !isTreated(states.get(p.ref)!)));
  const done = $derived(active.length - remaining.length);
  let showCarried = $state(false);
  const filled = $derived(draft.items.filter((i) => i.text.trim()));
  const demands = $derived(filled.filter((i) => i.severity !== 'answer'));
  const loose = $derived(draft.items.filter((i) => !i.related_point));

  $effect(() => { if (!remaining.length) approveAnyway = false; });

  const ICON: Record<PointState, { icon: typeof Check; cls: string; title: string }> = {
    todo: { icon: Circle, cls: 'text-faint', title: 'à traiter' },
    draft: { icon: CircleDashed, cls: 'text-warn', title: 'demande à écrire' },
    ok: { icon: Check, cls: 'text-ok', title: 'validé' },
    feedback: { icon: PenLine, cls: 'text-warn', title: 'demande' },
    answer: { icon: Reply, cls: 'text-accent', title: 'réponse' },
    carried: { icon: CheckCheck, cls: 'text-ok', title: 'validé à une révision précédente' },
  };

  function where(i: DraftItem): { label: string; anchor?: string; icon: typeof Check } {
    if (i.related_demonstration) {
      const idx = pkg.demonstrations.findIndex((d) => d.path === i.related_demonstration);
      return { label: pkg.demonstrations[idx]?.caption ?? i.related_demonstration, anchor: `demo-${idx}`, icon: ImageIcon };
    }
    if (i.related_check_id) return { label: pkg.checks.find((c) => c.id === i.related_check_id)?.label ?? i.related_check_id, anchor: `chk-${i.related_check_id}`, icon: ListChecks };
    if (i.related_file) return { label: i.related_file, icon: FileText };
    return { label: 'Générale', icon: MessageSquareText };
  }
  // Demandes rattachées à une capture ou une preuve : écrites sur place, résumées ici.
  const inPlace = (i: DraftItem) => !!(i.related_demonstration || i.related_check_id);

  async function submit(action: Action) {
    errors = [];
    if (action === 'rejected' && !draft.comment.trim()) { showComment = true; errors = [{ path: '', message: 'Indiquer la raison du refus.' }]; return; }
    if (action === 'approved' && merge && !mergeTarget.trim()) { errors = [{ path: '', message: 'Indiquer la branche cible du merge.' }]; return; }
    sending = action;
    try {
      const r = await api.decide(project, branch, {
        revision,
        decision: action,
        comment: draft.comment.trim() || undefined,
        feedback: filled.map(({ key: _k, ...f }) => ({ ...f, text: f.text.trim() })),
        points: points.map((p) => {
          const s = states.get(p.ref)!;
          return { ref: p.ref, outcome: s === 'ok' || s === 'carried' ? 'ok' : s === 'feedback' || s === 'answer' ? 'feedback' : 'skipped' };
        }),
        ...(action === 'approved' && merge ? { merge: { target: mergeTarget.trim(), delete_branch: deleteBranch } } : {}),
      });
      if (r.ok && r.decision) { clearDraft(); approveAnyway = false; refusing = false; ondecided(r.decision); }
      else errors = r.errors;
    } catch (e) {
      errors = [{ path: '', message: (e as Error).message }];
    } finally {
      sending = null;
    }
  }

  function firstRemaining() { if (remaining[0]) onjump(remaining[0].anchor); }
</script>

<div class="flex flex-col gap-4 text-[12.5px]">
  <!-- Progression -->
  <div>
    <div class="flex items-baseline justify-between gap-2">
      <h3 class="label-caps">À traiter</h3>
      <span class="tabular-nums {remaining.length ? 'text-muted' : 'text-ok'}">{done}/{active.length}</span>
    </div>
    {#if active.length}
      <div class="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-2">
        <div class="h-full rounded-full transition-all {remaining.length ? 'bg-accent' : 'bg-ok'}" style="width: {(done / active.length) * 100}%"></div>
      </div>
      <ul class="mt-2 flex flex-col">
        {#each active as p (p.ref)}
          {@const s = ICON[states.get(p.ref)!]}
          <li>
            <button class="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left hover:bg-surface-2" onclick={() => onjump(p.anchor)} title="{p.label} · {s.title}">
              <span class="mt-[2px] shrink-0 {s.cls}"><s.icon size={12} strokeWidth={2.25} /></span>
              <span class="min-w-0 flex-1 truncate {states.get(p.ref) === 'todo' ? 'text-text' : 'text-muted'}">
                {#if p.kind === 'feedback'}<span class="text-faint">Demande · </span>{:else if p.kind === 'check'}<span class="text-faint">Preuve · </span>{:else if p.question}<span class="text-faint">Question · </span>{/if}{p.label}
              </span>
              {#if p.revisit && states.get(p.ref) === 'todo'}<span class="mt-[2px] shrink-0 text-warn" title="À revérifier : {p.revisit.reason}"><RefreshCw size={11} strokeWidth={2} /></span>{/if}
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="mt-1 text-faint">{carried.length ? 'Rien de nouveau à traiter.' : 'Aucun point signalé par l\'agent.'}</p>
    {/if}
    {#if carried.length}
      <button class="mt-1.5 flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[12px] text-muted hover:bg-surface-2 hover:text-text" onclick={() => (showCarried = !showCarried)} aria-expanded={showCarried}>
        <span class="transition {showCarried ? 'rotate-90' : ''}"><ChevronRight size={12} strokeWidth={2} /></span>
        <CheckCheck size={12} strokeWidth={2} class="text-ok" /> Déjà validés, inchangés <span class="text-faint">{carried.length}</span>
      </button>
      {#if showCarried}
        <ul class="flex flex-col pl-4">
          {#each carried as p (p.ref)}
            <li><button class="w-full truncate rounded-md px-1.5 py-0.5 text-left text-[12px] text-faint hover:bg-surface-2 hover:text-text" onclick={() => onjump(p.anchor)} title="{p.label} · validé en rev {p.carried?.revision}">{p.label}</button></li>
          {/each}
        </ul>
      {/if}
    {/if}
  </div>

  <!-- Demandes hors points -->
  <div>
    <h3 class="label-caps">Autres demandes {#if loose.length}<span class="text-faint">{loose.length}</span>{/if}</h3>
    {#if loose.length}
      <ul class="mt-1.5 flex flex-col gap-1.5">
        {#each loose as i (i.key)}
          {@const w = where(i)}
          <li>
            {#if inPlace(i)}
              <button class="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left hover:bg-surface-2" onclick={() => w.anchor && onjump(w.anchor)}>
                <span class="mt-[2px] shrink-0 text-faint"><w.icon size={12} strokeWidth={1.75} /></span>
                <span class="min-w-0 flex-1"><span class="block truncate text-faint">{w.label}</span><span class="line-clamp-2">{i.text || '…'}</span></span>
              </button>
            {:else}
              <p class="mb-1 flex items-center gap-1 truncate text-[11px] text-faint"><w.icon size={11} strokeWidth={1.75} /> <span class="truncate {i.related_file ? 'font-mono' : ''}">{w.label}</span></p>
              <DraftItemEditor item={i} />
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    <button class="mt-1 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-muted hover:bg-surface-2 hover:text-text" onclick={() => addItem()}>
      <Plus size={13} strokeWidth={1.75} /> Demande générale
    </button>
  </div>

  <!-- Commentaire -->
  {#if showComment || refusing}
    <textarea
      bind:value={draft.comment}
      oninput={persist}
      rows="3"
      placeholder={refusing ? 'Raison du refus (obligatoire)' : 'Commentaire général'}
      class="w-full resize-y rounded-lg border bg-bg/60 px-2.5 py-2 outline-none placeholder:text-faint focus:border-border-strong {refusing ? 'border-ko/50' : 'border-border'}"
    ></textarea>
  {:else}
    <button class="-mt-2 inline-flex items-center gap-1.5 self-start rounded-md px-1.5 py-1 text-muted hover:bg-surface-2 hover:text-text" onclick={() => (showComment = true)}>
      <MessageSquareText size={13} strokeWidth={1.75} /> Commentaire
    </button>
  {/if}

  {#if errors.length}
    <ul class="space-y-0.5 text-[12px] text-ko">
      {#each errors as e}<li>{e.path ? `${e.path} — ` : ''}{e.message}</li>{/each}
    </ul>
  {/if}

  <!-- Action -->
  <div class="flex flex-col gap-2 border-t border-border pt-3">
    {#if refusing}
      <button class="act bg-ko text-white" disabled={!!sending} onclick={() => submit('rejected')}>
        {#if sending}<LoaderCircle size={14} class="animate-spin" />{:else}<Ban size={14} strokeWidth={2} />{/if} Refuser la révision
      </button>
      <button class="text-muted hover:text-text" onclick={() => (refusing = false)}>Annuler</button>
    {:else if demands.length}
      <button class="act bg-warn text-white" disabled={!!sending} onclick={() => submit('changes_requested')}>
        {#if sending}<LoaderCircle size={14} class="animate-spin" />{:else}<PenLine size={14} strokeWidth={2} />{/if}
        Envoyer {demands.length} demande{demands.length > 1 ? 's' : ''}
      </button>
      {#if remaining.length}
        <p class="text-[11.5px] text-muted">{remaining.length} point{remaining.length > 1 ? 's' : ''} non traité{remaining.length > 1 ? 's' : ''} : l'agent saura que tu ne les as pas examinés.</p>
      {/if}
    {:else}
      {#if remaining.length && !approveAnyway}
        <button class="act border border-accent/50 bg-accent-soft text-accent" onclick={firstRemaining}>
          {remaining.length} point{remaining.length > 1 ? 's' : ''} à traiter <ArrowRight size={14} strokeWidth={2} />
        </button>
        <button class="text-[12px] text-muted hover:text-text" onclick={() => (approveAnyway = true)}>Approuver quand même…</button>
      {:else}
        {#if approveAnyway}
          <div class="rounded-lg bg-warn-soft px-2.5 py-2 text-[12px] text-warn">
            <p class="flex items-center gap-1.5 font-medium"><TriangleAlert size={13} strokeWidth={2} /> Non examinés, notés dans la décision :</p>
            <ul class="mt-1 list-disc space-y-0.5 pl-5">{#each remaining as p}<li class="truncate">{p.label}</li>{/each}</ul>
          </div>
        {/if}
        <label class="flex flex-wrap items-center gap-1.5 text-muted">
          <input type="checkbox" bind:checked={merge} class="accent-[var(--ok)]" />
          Merger dans
          <input bind:value={mergeTarget} spellcheck="false" aria-label="Branche cible du merge" disabled={!merge}
            class="w-[84px] rounded border border-border bg-transparent px-1.5 py-0.5 font-mono text-[11.5px] text-text outline-none disabled:opacity-50" />
        </label>
        {#if merge}
          <label class="-mt-1 flex items-center gap-1.5 pl-5 text-[12px] text-muted" title="Après un merge réussi : git branch -d (jamais -D). Branche distante non touchée.">
            <input type="checkbox" bind:checked={deleteBranch} class="accent-[var(--ok)]" />
            puis supprimer <span class="truncate font-mono">{pkg.source.branch}</span>
          </label>
        {/if}
        <button class="act bg-ok text-white" disabled={!!sending} onclick={() => submit('approved')}>
          {#if sending}<LoaderCircle size={14} class="animate-spin" />{:else if merge}<GitMerge size={14} strokeWidth={2} />{:else}<Check size={14} strokeWidth={2} />{/if}
          {merge ? 'Approuver et merger' : 'Approuver'}{approveAnyway ? ' quand même' : ''}
        </button>
        {#if approveAnyway}<button class="text-[12px] text-muted hover:text-text" onclick={() => (approveAnyway = false)}>Annuler</button>{/if}
      {/if}
    {/if}
    {#if !refusing}
      <button class="self-start text-[12px] text-faint hover:text-ko" onclick={() => { refusing = true; showComment = true; }}>Refuser la révision…</button>
    {/if}
    <p class="text-[11px] leading-snug text-faint">
      Décision sur la rev {revision}. lulelo ne touche pas au dépôt{merge && !demands.length ? ' : le merge est fait par l\'agent, en local, sans push' : ''}.{agentWaiting ? ' Un agent attend : transmis dès l\'envoi.' : ''}
    </p>
  </div>
</div>

<style>
  .act {
    display: inline-flex; width: 100%; align-items: center; justify-content: center; gap: 0.4rem; border-radius: 8px;
    padding: 0.45rem 0.75rem; font-size: 13px; font-weight: 500; transition: filter .12s;
  }
  .act:hover { filter: brightness(1.08); }
  .act:disabled { opacity: .5; }
</style>
