<script lang="ts">
  import { GitBranch, TriangleAlert, Inbox, Hourglass, GitMerge, Check, Ban, PenLine, CircleDot, ChevronRight } from '@lucide/svelte';
  import Pill from './Pill.svelte';
  import { route, href } from '../lib/router.svelte.ts';
  import { relTime } from '../lib/format.ts';
  import type { ReviewStatus, ReviewSummary } from '../../shared/types.ts';

  let { reviews, loading, error }: { reviews: ReviewSummary[]; loading: boolean; error: string | null } = $props();

  // En cours : une action est attendue (de toi ou de l'agent). Terminées : décision finale prise.
  const OPEN: { key: ReviewStatus; label: string }[] = [
    { key: 'to_review', label: 'À examiner' },
    { key: 'changes_requested', label: 'Modifications demandées' },
  ];
  const DONE_ORDER: ReviewStatus[] = ['approved', 'merged', 'rejected'];

  // Barre de couleur à gauche des cartes en cours.
  const BAR: Partial<Record<ReviewStatus, string>> = { to_review: 'bg-accent', changes_requested: 'bg-warn' };

  const done = $derived(
    reviews
      .filter((r) => DONE_ORDER.includes(r.status))
      .sort((a, b) => (b.decidedAt ?? b.createdAt).localeCompare(a.decidedAt ?? a.createdAt)),
  );
  const openCount = $derived(reviews.filter((r) => !DONE_ORDER.includes(r.status)).length);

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
  <!-- En cours -->
  <h2 class="mt-3 mb-1 flex items-baseline gap-1.5 px-2 text-[12.5px] font-semibold">
    En cours <span class="text-[11.5px] font-normal text-faint">{openCount}</span>
  </h2>
  {#if openCount === 0}
    <p class="px-2 pb-1 text-[12px] text-faint">Rien en attente.</p>
  {/if}
  {#each OPEN as g (g.key)}
    {@const items = reviews.filter((r) => r.status === g.key)}
    {#if items.length}
      <h3 class="label-caps mt-2 mb-1 px-2">{g.label} <span class="text-faint">{items.length}</span></h3>
      <ul class="flex flex-col gap-1">
        {#each items as r (r.project + '/' + r.branch)}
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
                <span class="truncate">{r.projectName}</span>
                <span class="text-faint">·</span>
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
    {/if}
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
        <ul class="mt-1 flex flex-col">
          {#each done as r (r.project + '/' + r.branch)}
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
      {/if}
    </div>
  {/if}
{/if}
