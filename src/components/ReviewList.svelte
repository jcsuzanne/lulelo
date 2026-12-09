<script lang="ts">
  import { GitBranch, TriangleAlert, Inbox, Hourglass } from '@lucide/svelte';
  import Pill from './Pill.svelte';
  import { route, href } from '../lib/router.svelte.ts';
  import { relTime } from '../lib/format.ts';
  import type { ReviewStatus, ReviewSummary } from '../../shared/types.ts';

  let { reviews, loading, error }: { reviews: ReviewSummary[]; loading: boolean; error: string | null } = $props();

  const GROUPS: { key: ReviewStatus; label: string }[] = [
    { key: 'to_review', label: 'À examiner' },
    { key: 'changes_requested', label: 'Modifications demandées' },
    { key: 'approved', label: 'Approuvées' },
    { key: 'merged', label: 'Mergées' },
    { key: 'rejected', label: 'Refusées' },
  ];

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
  {#each GROUPS as g (g.key)}
    {@const items = reviews.filter((r) => r.status === g.key)}
    {#if items.length}
      <h3 class="label-caps mt-3 mb-1.5 px-2">{g.label} <span class="text-faint">{items.length}</span></h3>
      <ul class="flex flex-col gap-0.5">
        {#each items as r (r.project + '/' + r.branch)}
          <li>
            <a
              href={href(r.project, r.branch)}
              class="group block rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-2 {isActive(r) ? 'bg-surface-2 ring-1 ring-border-strong' : ''}"
            >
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
{/if}
