<script lang="ts">
  import { GitBranch, TriangleAlert, Inbox, Hourglass, GitMerge, Check, Ban, PenLine, CircleDot, ChevronRight, Layers, Folder } from '@lucide/svelte';
  import Pill from './Pill.svelte';
  import { route, href } from '../lib/router.svelte.ts';
  import { relTime } from '../lib/format.ts';
  import type { ReviewStatus, ReviewSummary } from '../../shared/types.ts';

  let { reviews, loading, error }: { reviews: ReviewSummary[]; loading: boolean; error: string | null } = $props();

  // En cours : une action est attendue (de toi ou de l'agent). Terminées : décision finale prise.
  const DONE_ORDER: ReviewStatus[] = ['approved', 'merged', 'rejected'];

  // Barre de couleur à gauche des cartes en cours.
  const BAR: Partial<Record<ReviewStatus, string>> = { to_review: 'bg-accent', changes_requested: 'bg-warn' };

  // Projets (= dépôt principal). « * » = tous.
  const PKEY = 'lulelo:list:project';
  let scope = $state(localStorage.getItem(PKEY) ?? '*');
  function setScope(p: string) { scope = p; localStorage.setItem(PKEY, p); }

  const isOpen = (r: ReviewSummary) => !DONE_ORDER.includes(r.status);
  const projects = $derived.by(() => {
    const m = new Map<string, { project: string; name: string; open: number; waiting: number; last: string }>();
    for (const r of reviews) {
      const e = m.get(r.project) ?? { project: r.project, name: r.projectName || r.project, open: 0, waiting: 0, last: '' };
      if (isOpen(r)) e.open++;
      if (r.agentWaiting) e.waiting++;
      const t = r.decidedAt ?? r.createdAt;
      if (t > e.last) e.last = t;
      m.set(r.project, e);
    }
    // Projets avec du travail en cours d'abord, puis par activité récente.
    return [...m.values()].sort((a, b) => (+!!b.open - +!!a.open) || b.last.localeCompare(a.last));
  });

  // Ouvrir une revue d'un autre projet (lien envoyé par l'agent) bascule sur ce projet.
  $effect(() => {
    const p = route.current.project;
    if (p && scope !== '*' && scope !== p && reviews.some((r) => r.project === p)) setScope(p);
  });
  // Projet mémorisé disparu (revues supprimées) : retour à « Tous ».
  $effect(() => { if (scope !== '*' && reviews.length && !projects.some((x) => x.project === scope)) setScope('*'); });

  const scoped = $derived(scope === '*' ? reviews : reviews.filter((r) => r.project === scope));
  const RANK: Partial<Record<ReviewStatus, number>> = { to_review: 0, changes_requested: 1 };
  // En cours, groupées par projet (un seul groupe quand un projet est choisi).
  const openGroups = $derived(
    projects
      .filter((p) => scope === '*' || p.project === scope)
      .map((p) => ({
        ...p,
        items: scoped
          .filter((r) => r.project === p.project && isOpen(r))
          .sort((a, b) => (RANK[a.status]! - RANK[b.status]!) || b.createdAt.localeCompare(a.createdAt)),
      }))
      .filter((g) => g.items.length),
  );

  const done = $derived(
    scoped
      .filter((r) => DONE_ORDER.includes(r.status))
      .sort((a, b) => (b.decidedAt ?? b.createdAt).localeCompare(a.decidedAt ?? a.createdAt)),
  );
  const doneGroups = $derived(
    projects
      .map((p) => ({ ...p, items: done.filter((r) => r.project === p.project) }))
      .filter((g) => g.items.length),
  );
  const openCount = $derived(scoped.filter(isOpen).length);

  const KEY = 'lulelo:list:done-open';
  let showDone = $state(localStorage.getItem(KEY) !== '0');
  function toggleDone() {
    showDone = !showDone;
    localStorage.setItem(KEY, showDone ? '1' : '0');
  }

  const isActive = (r: ReviewSummary) => route.current.project === r.project && route.current.branch === r.branch;
</script>

{#if error}
  <div class="m-2 rounded-lg border border-ko/30 bg-ko-soft p-3 text-ko">
    <p class="font-medium">Liste indisponible</p>
    <p class="mt-0.5 text-[12px] opacity-80">{error}. Le serveur lulelo tourne-t-il ?</p>
  </div>
{:else if loading}
  <p class="p-3 text-muted">Chargement…</p>
{:else if reviews.length === 0}
  <div class="mt-10 flex flex-col items-center gap-2 px-4 text-center text-muted">
    <Inbox size={22} strokeWidth={1.5} />
    <p>Aucune revue.</p>
    <p class="text-[12px] text-faint">Un agent publie avec <code>lulelo publish</code>. Pour explorer : bouton <strong>Démo</strong>.</p>
  </div>
{:else}
  <!-- Projets -->
  <h2 class="label-caps mt-2 mb-1 px-2">Projets</h2>
  <ul class="flex flex-col gap-px" aria-label="Projets">
    {#each [{ project: '*', name: 'Tous les projets', open: reviews.filter(isOpen).length, waiting: reviews.filter((r) => r.agentWaiting).length }, ...projects] as p (p.project)}
      <li>
        <button
          class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors hover:bg-surface-2 {scope === p.project ? 'bg-surface-2 font-medium text-text' : 'text-muted'}"
          onclick={() => setScope(p.project)}
          aria-current={scope === p.project}
        >
          <span class="shrink-0 text-faint">{#if p.project === '*'}<Layers size={13} strokeWidth={1.75} />{:else}<Folder size={13} strokeWidth={1.75} />{/if}</span>
          <span class="min-w-0 flex-1 truncate">{p.name}</span>
          {#if p.waiting}<span class="shrink-0 text-accent" title="Agent en attente de ta décision"><Hourglass size={11} strokeWidth={2} /></span>{/if}
          {#if p.open}<span class="shrink-0 rounded-full bg-accent-soft px-1.5 text-[10.5px] font-medium text-accent tabular-nums">{p.open}</span>{/if}
        </button>
      </li>
    {/each}
  </ul>

  <!-- En cours -->
  <h2 class="mt-4 mb-1 flex items-baseline gap-1.5 border-t border-border px-2 pt-3 text-[12.5px] font-semibold">
    En cours <span class="text-[11.5px] font-normal text-faint">{openCount}</span>
  </h2>
  {#if openCount === 0}
    <p class="px-2 pb-1 text-[12px] text-faint">Rien en attente.</p>
  {/if}
  {#each openGroups as g (g.project)}
    {#if scope === '*'}
      <h3 class="label-caps mt-2.5 mb-1 flex items-center gap-1.5 px-2"><Folder size={11} strokeWidth={2} /> {g.name} <span class="text-faint">{g.items.length}</span></h3>
    {/if}
    <ul class="mt-1 flex flex-col gap-1">
      {#each g.items as r (r.project + '/' + r.branch)}
        <li>
          <a
            href={href(r.project, r.branch)}
            class="group relative block overflow-hidden rounded-lg border border-border bg-surface-2/40 py-2 pr-2.5 pl-3.5 transition-colors hover:border-border-strong hover:bg-surface-2 {isActive(r) ? 'border-border-strong bg-surface-2' : ''}"
          >
            <span class="absolute inset-y-0 left-0 w-[3px] {BAR[r.status]}" aria-hidden="true"></span>
            <div class="flex items-start gap-2">
              <span class="min-w-0 flex-1 truncate font-medium">{r.title}</span>
              {#if r.agentWaiting}<span class="mt-0.5 shrink-0 text-accent" title="Un agent attend ta décision"><Hourglass size={12} strokeWidth={2} /></span>{/if}
              <span class="shrink-0 text-[11px] text-faint tabular-nums">rev {r.latestRevision}</span>
            </div>
            <div class="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted">
              <GitBranch size={11} strokeWidth={1.75} />
              <span class="truncate font-mono text-[11px]">{r.branch}</span>
            </div>
            <div class="mt-1.5 flex flex-wrap items-center gap-1">
              {#if r.status === 'changes_requested'}
                <Pill tone="warn"><PenLine size={11} strokeWidth={2} /> Chez l'agent</Pill>
              {:else}
                <Pill tone="accent"><CircleDot size={11} strokeWidth={2} /> À toi</Pill>
              {/if}
              {#if r.invalid}
                <Pill tone="ko"><TriangleAlert size={11} strokeWidth={2} /> Paquet invalide</Pill>
              {:else}
                {#if r.counts.failed}<Pill tone="ko">{r.counts.failed} échec{r.counts.failed > 1 ? 's' : ''}</Pill>{/if}
                {#if r.counts.needs_review}<Pill tone="warn">{r.counts.needs_review} à vérifier</Pill>{/if}
                {#if r.counts.not_run}<Pill tone="idle" dashed>{r.counts.not_run} non fait{r.counts.not_run > 1 ? 's' : ''}</Pill>{/if}
              {/if}
              <span class="ml-auto text-[11px] text-faint">{relTime(r.createdAt)}</span>
            </div>
          </a>
        </li>
      {/each}
    </ul>
  {/each}

  <!-- Terminées : compactes et atténuées, repliables -->
  {#if done.length}
    <div class="mt-5 border-t border-border pt-2">
      <button
        class="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[12.5px] font-semibold text-muted hover:text-text"
        onclick={toggleDone}
        aria-expanded={showDone}
      >
        <span class="transition {showDone ? 'rotate-90' : ''}"><ChevronRight size={13} strokeWidth={2} /></span>
        Terminées <span class="text-[11.5px] font-normal text-faint">{done.length}</span>
      </button>
      {#if showDone}
        {#each doneGroups as g (g.project)}
        {#if scope === '*'}
          <h3 class="label-caps mt-2.5 mb-0.5 flex items-center gap-1.5 px-2"><Folder size={11} strokeWidth={2} /> {g.name} <span class="text-faint">{g.items.length}</span></h3>
        {/if}
        <ul class="mt-1 flex flex-col">
          {#each g.items as r (r.project + '/' + r.branch)}
            <li>
              <a
                href={href(r.project, r.branch)}
                class="flex items-center gap-2 rounded-md px-2 py-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-text {isActive(r) ? 'bg-surface-2 text-text' : ''}"
                title="{r.title} · {r.branch}"
              >
                <span class="shrink-0 {r.status === 'rejected' ? 'text-ko' : 'text-ok'}">
                  {#if r.status === 'merged'}<GitMerge size={13} strokeWidth={2} />{:else if r.status === 'approved'}<Check size={13} strokeWidth={2} />{:else}<Ban size={13} strokeWidth={2} />{/if}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[12.5px]">{r.title}</span>
                  <span class="block truncate text-[11px] text-faint">
                    {#if r.status === 'merged'}Mergée → <span class="font-mono">{r.mergedInto}</span>{:else if r.status === 'approved'}Approuvée, non mergée{:else}Refusée{/if}
                    · <span class="font-mono">{r.branch}</span>
                  </span>
                </span>
                <span class="shrink-0 text-[10.5px] text-faint">{relTime(r.decidedAt ?? r.createdAt)}</span>
              </a>
            </li>
          {/each}
        </ul>
        {/each}
      {/if}
    </div>
  {/if}
{/if}
