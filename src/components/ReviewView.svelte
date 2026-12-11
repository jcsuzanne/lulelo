<script lang="ts">
  import {
    GitBranch, Bot, Clock, ExternalLink, Sparkles, Image as ImageIcon, ImageOff, TriangleAlert, ListChecks,
    ChevronDown, FileText, FilePlus, FilePen, FileMinus, FileDiff, ArrowLeft, History, MessageSquare, Layers,
    CircleCheck, CircleDashed, CircleX, Hand, MessageSquarePlus, Plus, Hourglass,
  } from '@lucide/svelte';
  import DecisionPanel from './DecisionPanel.svelte';
  import PointActions from './PointActions.svelte';
  import MergeLater from './MergeLater.svelte';
  import DraftItemEditor from './DraftItemEditor.svelte';
  import { reviewPoints } from '../../shared/points.ts';
  import HandoffPanel from './HandoffPanel.svelte';
  import { openScope, addItem, draft } from '../lib/draft.svelte.ts';
  import Pill from './Pill.svelte';
  import Section from './Section.svelte';
  import CheckIcon from './CheckIcon.svelte';
  import ArtifactViewer from './ArtifactViewer.svelte';
  import ReviewRail from './ReviewRail.svelte';
  import { tick } from 'svelte';
  import { buildNav } from '../lib/nav.ts';
  import { api } from '../lib/api.ts';
  import { href } from '../lib/router.svelte.ts';
  import { fmtDate, relTime, fmtBytes, REVIEW_STATUS, CHECK_STATUS, SEVERITY, PLATFORM, TONE } from '../lib/format.ts';
  import type { ReviewDetail, ReviewPackage, FeedbackItem, ArtifactInfo } from '../../shared/types.ts';

  let { project, branch, rev }: { project: string; branch: string; rev?: number } = $props();

  let detail = $state<ReviewDetail | null>(null);
  let error = $state<string | null>(null);
  let viewer = $state<{ url: string; title: string; kind: 'image' | 'text' } | null>(null);

  $effect(() => {
    load();
    // Un agent peut publier ou accuser réception à tout moment : on relit sans re-rendre si rien n'a changé.
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 4000);
    return () => clearInterval(t);
  });

  let lastRaw = '';
  function load() {
    return api.review(project, branch).then((d) => {
      const raw = JSON.stringify(d);
      if (raw !== lastRaw) { lastRaw = raw; detail = d; }
      error = null;
    }).catch((e) => (error = (e as Error).message));
  }

  const entry = $derived(detail ? (detail.revisions.find((r) => r.n === rev) ?? detail.revisions.at(-1)) : undefined);
  const pkg = $derived(entry?.package);
  // En-tête : dernière révision valide si la courante est invalide
  const head = $derived(pkg ?? [...(detail?.revisions ?? [])].reverse().find((r) => r.package)?.package);
  const status = $derived(detail ? REVIEW_STATUS[detail.status] : null);

  // Demandes de feedback connues (toutes décisions), pour relier les réponses de l'agent.
  const feedbackById = $derived(
    new Map<string, FeedbackItem & { revision: number }>(
      (detail?.decisions ?? []).flatMap((d) => d.feedback.map((f) => [f.id, { ...f, revision: d.revision }] as const)),
    ),
  );

  const automatic = $derived(pkg?.checks.filter((c) => c.kind === 'automatic') ?? []);
  const manual = $derived(pkg?.checks.filter((c) => c.kind === 'manual') ?? []);

  function art(ref?: string): ArtifactInfo | undefined { return ref ? entry?.artifacts?.[ref] : undefined; }
  function open(ref: string, kind: 'image' | 'text') {
    if (!entry) return;
    viewer = { url: api.artifactUrl(project, branch, entry.n, ref), title: ref, kind };
  }
  function responseFor(fbId: string, afterRev: number) {
    const later = detail?.revisions.filter((r) => r.n > afterRev && r.package?.feedback_responses) ?? [];
    for (const r of later.reverse()) {
      const resp = r.package!.feedback_responses!.find((x) => x.feedback_id === fbId);
      if (resp) return { ...resp, rev: r.n };
    }
    return undefined;
  }
  const RESP = {
    resolved: { label: 'Résolu', tone: 'ok' as const },
    open: { label: 'Encore ouvert', tone: 'warn' as const },
    declined: { label: 'Décliné', tone: 'idle' as const },
  };
  const FB_SEV = { required: 'Requis', suggested: 'Souhaité', question: 'Question', answer: 'Réponse' } as const;
  const FB_TONE = { required: 'ko', suggested: 'warn', question: 'accent', answer: 'accent' } as const;
  const DECISION_LABEL = { approved: 'Approuvée', changes_requested: 'Modifications demandées', rejected: 'Refusée' } as const;
  const decisionLabel = (d: { decision: keyof typeof DECISION_LABEL; merge?: { target: string; delete_branch?: boolean } }) =>
    d.merge ? `Approuvée + merge → ${d.merge.target}${d.merge.delete_branch ? ' + suppression' : ''}` : DECISION_LABEL[d.decision];
  const DECISION_TONE = { approved: 'ok', changes_requested: 'warn', rejected: 'ko' } as const;

  // Décision : uniquement sur la dernière révision, si elle est valide.
  const latestN = $derived(detail?.revisions.at(-1)?.n);
  const canDecide = $derived(!!pkg && entry?.n === latestN);
  const currentDecision = $derived(detail?.decisions.filter((d) => d.revision === latestN).at(-1));
  // Agent en attente d'une décision : aucune sur cette révision, ou il a déjà reçu la dernière et attend la suivante (wait --after).
  const agentWaiting = $derived(!!detail?.agent.waiting && detail.agent.waiting.revision === latestN
    && (!currentDecision || !!detail.agent.delivered[currentDecision.decision_id]));
  let composing = $state(false);
  // Décision en cours de saisie : boutons sur chaque point, panneau de décision actif.
  const deciding = $derived(canDecide && (!currentDecision || composing));
  const points = $derived(pkg && detail ? reviewPoints(pkg, detail.decisions, (n) => detail!.revisions.find((r) => r.n === n)?.package) : []);
  const fbPoints = $derived(points.filter((p) => p.kind === 'feedback'));
  // Approuvée sans merge (ou merge refusé) : le merge peut être demandé après coup.
  const agentListening = $derived(detail?.agent.waiting?.revision === latestN);
  const mergeLater = $derived(canDecide && !composing && currentDecision?.decision === 'approved'
    && (!currentDecision.merge || detail?.merges[currentDecision.decision_id]?.status === 'refused'));
  const pointOf = (ref: string) => points.find((p) => p.ref === ref);
  // Panneau de décision : colonne de droite en grand écran, bas de page sinon.
  const mq = matchMedia('(min-width: 1280px)');
  let wide = $state(mq.matches);
  $effect(() => { const f = () => (wide = mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); });
  let openHandoff = $state<string | null>(null);

  $effect(() => { if (canDecide && entry) openScope(`${project}/${branch}/${entry.n}`); });

  function laterRevision(rev: number) {
    return detail?.revisions.find((r) => r.n > rev)?.n;
  }
  async function decided() {
    composing = false;
    await load();
    dispatchEvent(new CustomEvent('lulelo:changed'));
    tick().then(() => document.getElementById('sec-decision')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  function ask(link: Parameters<typeof addItem>[0]) {
    if (currentDecision) composing = true;
    addItem(link);
  }

  // Sommaire + suivi de la zone visible
  const nav = $derived(entry?.package ? buildNav(entry) : []);
  let active = $state<string | null>(null);
  let rootEl = $state<HTMLElement>();

  $effect(() => {
    void entry?.n;
    if (!rootEl || !pkg) return;
    const scroller = rootEl.closest('main');
    if (!scroller) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const els = [...rootEl!.querySelectorAll<HTMLElement>('[data-nav]')];
      if (!els.length) return;
      const top = scroller.getBoundingClientRect().top + 120;
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
      let cur = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top <= top) cur = el.id;
      active = atBottom ? els.at(-1)!.id : cur;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    tick().then(update);
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => { scroller.removeEventListener('scroll', onScroll); if (raf) cancelAnimationFrame(raf); };
  });

  function jump(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    const isItem = !id.startsWith('sec-');
    el.scrollIntoView({ behavior: 'smooth', block: isItem ? 'center' : 'start' });
    if (isItem) {
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 1400);
    }
  }

  function fileIcon(s: string) { return s === 'added' ? FilePlus : s === 'deleted' ? FileMinus : FilePen; }
</script>

{#snippet pkgMissing(a: ArtifactInfo | undefined)}
  {#if a && !a.ok}
    <span class="inline-flex items-center gap-1 text-[12px] text-ko"><TriangleAlert size={12} strokeWidth={2} /> {a.reason}</span>
  {/if}
{/snippet}

{#snippet checkRow(c: ReviewPackage['checks'][number])}
  {@const a = art(c.evidence_ref)}
  <li id="chk-{c.id}" class="grid scroll-mt-20 grid-cols-[112px_1fr] gap-x-4 gap-y-1 rounded-lg py-3 transition-colors first:pt-0 last:pb-0 max-sm:grid-cols-1">
    <div>
      <Pill tone={CHECK_STATUS[c.status].tone} dashed={c.status === 'not_run'}>
        <CheckIcon status={c.status} size={12} /> {CHECK_STATUS[c.status].label}
      </Pill>
    </div>
    <div class="min-w-0">
      <div class="flex flex-wrap items-baseline gap-x-2">
        <span class="font-medium">{c.label}</span>
        {#if c.ran_at}<span class="text-[11px] text-faint" title={fmtDate(c.ran_at)}>{relTime(c.ran_at)}</span>{/if}
        {#if canDecide && c.status === 'passed'}
          <button class="ask-btn ml-auto" title="Demande liée à cette preuve" onclick={() => ask({ related_check_id: c.id })}>
            <MessageSquarePlus size={13} strokeWidth={1.75} />
          </button>
        {/if}
      </div>
      {#if c.command}<div class="mt-0.5"><code>{c.command}</code></div>{/if}
      {#if c.method}<div class="mt-0.5 text-[12px] text-muted">{c.method}</div>{/if}
      {#if c.summary}<div class="mt-1">{c.summary}</div>{/if}
      {#if c.evidence_ref}
        <div class="mt-1">
          {#if a?.ok}
            <button class="inline-flex items-center gap-1 text-[12px] text-accent hover:underline" onclick={() => open(c.evidence_ref!, a.kind ?? 'text')}>
              <FileText size={12} strokeWidth={1.75} /> {c.evidence_ref} <span class="text-faint">{fmtBytes(a.bytes)}</span>
            </button>
          {:else}
            <span class="font-mono text-[11px] text-muted">{c.evidence_ref}</span> {@render pkgMissing(a)}
          {/if}
        </div>
      {/if}
      {#if deciding && c.status !== 'passed' && pointOf(`chk:${c.id}`)}
        <PointActions point={pointOf(`chk:${c.id}`)!} />
      {:else if deciding}
        {@render inlineItems((i) => i.related_check_id === c.id && !i.related_point)}
      {/if}
    </div>
  </li>
{/snippet}

{#snippet inlineItems(match: (i: (typeof draft.items)[number]) => boolean)}
  {@const items = draft.items.filter(match)}
  {#if items.length}
    <div class="mt-2 flex flex-col gap-1.5">{#each items as item (item.key)}<DraftItemEditor {item} />{/each}</div>
  {/if}
{/snippet}

<div bind:this={rootEl} class="mx-auto grid max-w-[1320px] gap-10 px-5 pt-5 pb-16 md:px-8 md:pt-7 xl:grid-cols-[minmax(0,1fr)_300px]">
<div class="min-w-0">
  <a href="#/" class="mb-4 inline-flex items-center gap-1 text-muted md:hidden"><ArrowLeft size={14} /> Revues</a>

  {#if error}
    <div class="card p-6">
      <p class="font-medium">Revue introuvable</p>
      <p class="mt-1 text-muted">{error} · <span class="font-mono">{project}/{branch}</span></p>
    </div>
  {:else if !detail}
    <p class="text-muted">Chargement…</p>
  {:else}
    <!-- En-tête -->
    <header class="flex flex-wrap items-start gap-x-6 gap-y-3">
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted">
          <span class="font-medium text-text">{head?.project.name ?? project}</span>
          {#if head}<span>{PLATFORM[head.project.platform] ?? head.project.platform}</span>{/if}
          <span class="text-faint">·</span>
          <span class="inline-flex items-center gap-1"><GitBranch size={12} strokeWidth={1.75} /><span class="font-mono">{head?.source.branch ?? branch}</span></span>
          {#if head?.source.commit}<span class="font-mono text-faint">{head.source.commit}</span>{/if}
          {#if head?.source.worktree}<span class="font-mono text-faint" title="worktree">{head.source.worktree}</span>{/if}
        </div>
        <h1 class="mt-1.5 text-[22px] leading-tight font-semibold tracking-tight">{head?.change.title ?? `${project} / ${branch}`}</h1>
        <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
          {#if status}<Pill tone={status.tone}>{status.label}</Pill>{/if}
          {#if agentWaiting}<Pill tone="accent"><Hourglass size={11} strokeWidth={2} /> Agent en attente de ta décision</Pill>{/if}
          {#if pkg}
            <span class="inline-flex items-center gap-1"><Bot size={12} strokeWidth={1.75} /> {pkg.agent.name}{#if pkg.agent.run_id}<span class="font-mono text-faint">&nbsp;{pkg.agent.run_id}</span>{/if}</span>
            <span class="inline-flex items-center gap-1" title={fmtDate(pkg.created_at)}><Clock size={12} strokeWidth={1.75} /> {relTime(pkg.created_at)}</span>
          {/if}
        </div>
      </div>
      {#if detail.revisions.length}
        <nav class="flex items-center gap-1 rounded-lg border border-border bg-surface p-0.5" aria-label="Révisions">
          <span class="px-1.5 text-muted"><Layers size={13} strokeWidth={1.75} /></span>
          {#each detail.revisions as r (r.n)}
            <a
              href={href(project, branch, r.n)}
              class="rounded-md px-2.5 py-1 text-[12px] tabular-nums transition-colors {r.n === entry?.n ? 'bg-text text-bg' : 'text-muted hover:text-text'}"
              title={r.package ? fmtDate(r.package.created_at) : 'invalide'}
            >rev {r.n}{#if !r.package} ⚠{/if}</a>
          {/each}
        </nav>
      {/if}
    </header>

    {#if pkg && entry && nav.length}
      <nav class="sticky top-0 z-10 -mx-5 mt-4 flex gap-1 overflow-x-auto border-b border-border bg-bg/85 px-5 py-2 backdrop-blur md:-mx-8 md:px-8 xl:hidden" aria-label="Sommaire">
        {#each nav as item (item.id)}
          <button onclick={() => jump(item.id)}
            class="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] transition-colors {active === item.id ? 'bg-text text-bg' : 'text-muted hover:bg-surface-2 hover:text-text'}">
            {item.label}
            {#each item.badges as b}<span class="rounded-full px-1 text-[10px] font-medium {TONE[b.tone]}">{b.text}</span>{/each}
          </button>
        {/each}
      </nav>
    {/if}

    {#if entry && !pkg}
      <!-- Révision invalide -->
      <section class="mt-6 rounded-xl border border-ko/30 bg-ko-soft p-5">
        <div class="flex items-center gap-2 font-medium text-ko"><TriangleAlert size={16} strokeWidth={2} /> Révision {entry.n} illisible</div>
        <p class="mt-1 text-[12.5px] text-text/80">Le paquet ne respecte pas le contrat lulelo. Rien n'en est affiché pour ne pas présenter de données douteuses.</p>
        <ul class="mt-3 space-y-1 font-mono text-[12px]">
          {#each entry.errors ?? [] as e}<li><span class="text-ko">{e.path}</span> — {e.message}</li>{/each}
        </ul>
        <p class="mt-3 text-[12px] text-muted">Fichier : <span class="font-mono">{project}/{branch}/revisions/{entry.n}/manifest.json</span></p>
      </section>
    {:else if pkg && entry}
      <!-- Changements depuis la révision précédente -->
      {#if entry.n > 1}
        <section id="sec-delta" data-nav class="mt-6 scroll-mt-16 rounded-xl border border-accent/25 bg-accent-soft/60 p-4">
          <div class="flex items-center gap-2 text-[12px] font-medium text-accent"><History size={13} strokeWidth={1.75} /> Depuis rev {entry.n - 1} <span class="font-normal text-muted">· déclaré par l'agent</span></div>
          {#if pkg.changes_since_previous}
            <p class="mt-1.5">{pkg.changes_since_previous.summary}</p>
            {#if pkg.changes_since_previous.items.length}
              <ul class="mt-1.5 list-disc space-y-0.5 pl-5 text-[13px]">
                {#each pkg.changes_since_previous.items as it}<li>{it}</li>{/each}
              </ul>
            {/if}
          {:else}
            <p class="mt-1.5 text-warn">L'agent n'a pas déclaré ce qui a changé.</p>
          {/if}
          {#if fbPoints.length}
            <h3 class="label-caps mt-3 border-t border-accent/15 pt-3">Tes demandes précédentes</h3>
            <ul class="mt-1.5 space-y-1">
              {#each fbPoints as fp (fp.ref)}
                <li id={fp.anchor} class="scroll-mt-20 rounded-lg px-2 py-1.5 transition-colors -mx-2">
                  <div class="flex flex-wrap items-start gap-2">
                    {#if fp.response}<Pill tone={RESP[fp.response.status].tone}>{RESP[fp.response.status].label}</Pill>
                    {:else}<Pill tone="warn" dashed>Sans réponse</Pill>{/if}
                    <span class="min-w-0 flex-1">
                      {fp.label}
                      {#if fp.response?.note}<span class="block text-muted">Agent : {fp.response.note}</span>{/if}
                    </span>
                  </div>
                  {#if deciding}<PointActions point={fp} />{/if}
                </li>
              {/each}
            </ul>
          {/if}
          {#each (pkg.feedback_responses ?? []).filter((fr) => !feedbackById.has(fr.feedback_id)) as fr}
            <p class="mt-1 text-[12px] text-warn">Réponse à une demande inconnue : {fr.feedback_id}</p>
          {/each}
        </section>
      {/if}

      <div class="mt-4 flex flex-col gap-4">
        <!-- Résultat -->
        <Section id="sec-result" title="Résultat" icon={Sparkles}>
          <div class="grid gap-6 md:grid-cols-[1.2fr_1fr]">
            <div>
              <p class="text-[15px] leading-relaxed">{pkg.change.intent}</p>
              <p class="mt-2 text-muted">{pkg.change.summary}</p>
            </div>
            <div>
              <h3 class="label-caps mb-1.5">Construit</h3>
              <ul class="space-y-1">
                {#each pkg.change.built as b}
                  <li class="flex gap-2"><span class="mt-[7px] size-1 shrink-0 rounded-full bg-faint"></span>{b}</li>
                {/each}
              </ul>
              {#if pkg.preview_url}
                <a href={pkg.preview_url} target="_blank" rel="noopener noreferrer" class="mt-3 inline-flex items-center gap-1.5 text-accent hover:underline">
                  <ExternalLink size={13} strokeWidth={1.75} /> <span class="font-mono text-[12px]">{pkg.preview_url.replace(/^https?:\/\//, '')}</span>
                </a>
              {/if}
            </div>
          </div>
        </Section>

        <!-- Démonstration -->
        <Section id="sec-demo" title="Démonstration" icon={ImageIcon} count={pkg.demonstrations.length}>
          {#if pkg.demonstrations.length === 0}
            <p class="text-muted">Aucune capture fournie par l'agent pour cette révision.</p>
          {:else}
            <div class="flex flex-wrap items-start gap-4">
              {#each pkg.demonstrations as d, di}
                {@const a = art(d.path)}
                {@const portrait = d.viewport ? d.viewport.height > d.viewport.width : false}
                <div id="demo-{di}" class="scroll-mt-20 rounded-lg transition-colors {portrait ? 'w-[150px]' : 'w-[300px] max-sm:w-full'}">
                <figure>
                  {#if a?.ok}
                    <button class="block w-full overflow-hidden rounded-lg border border-border bg-surface-2 transition hover:border-border-strong" onclick={() => open(d.path, 'image')}>
                      <img src={api.artifactUrl(project, branch, entry.n, d.path)} alt={d.caption} loading="lazy"
                        class="block w-full object-cover object-top {portrait ? 'aspect-[390/700]' : 'aspect-[16/10]'}" />
                    </button>
                  {:else}
                    <div class="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-ko/50 p-3 text-center text-[12px] text-ko {portrait ? 'aspect-[390/700]' : 'aspect-[16/10]'}">
                      <ImageOff size={18} strokeWidth={1.5} />
                      <span>Capture déclarée mais {a?.reason ?? 'introuvable'}</span>
                      <span class="font-mono text-[10.5px] break-all opacity-80">{d.path}</span>
                    </div>
                  {/if}
                  <figcaption class="mt-1.5 flex items-start gap-1 text-[12px]">
                    <span class="min-w-0 flex-1">{d.caption}
                    <span class="block text-[11px] text-faint">
                      {#if d.viewport}{d.viewport.width}×{d.viewport.height}&nbsp;·&nbsp;{/if}rev {entry.n}
                    </span></span>
                    {#if canDecide}
                      <button class="ask-btn" title="Demande liée à cette capture" onclick={() => ask({ related_demonstration: d.path })}>
                        <MessageSquarePlus size={13} strokeWidth={1.75} />
                      </button>
                    {/if}
                  </figcaption>
                  </figure>
                {#if deciding}{@render inlineItems((i) => i.related_demonstration === d.path)}{/if}
                </div>
              {/each}
            </div>
          {/if}
        </Section>

        <!-- À examiner -->
        <Section id="sec-review" title="À examiner" icon={Hand} count={pkg.uncertainties.length + pkg.known_limits.length}>
          {#if pkg.uncertainties.length === 0 && pkg.known_limits.length === 0}
            <p class="text-muted">L'agent ne signale ni incertitude ni limite.</p>
          {:else}
            <ul class="space-y-2.5">
              {#each pkg.uncertainties as u, ui}
                {@const pt = pointOf(`unc:${ui}`)}
                <li id="unc-{ui}" class="-mx-2 flex scroll-mt-20 gap-3 rounded-lg px-2 py-1 transition-colors">
                  <span class="mt-0.5 w-[72px] shrink-0"><Pill tone={SEVERITY[u.severity].tone}>{SEVERITY[u.severity].label}</Pill></span>
                  <div class="min-w-0 flex-1">
                    <div class="font-medium">{u.title}</div>{#if u.description}<div class="text-muted">{u.description}</div>{/if}
                    {#if deciding && pt}<PointActions point={pt} />{/if}
                  </div>
                </li>
              {/each}
              {#each pkg.known_limits as l}
                <li class="flex gap-3">
                  <span class="mt-0.5 w-[72px] shrink-0"><Pill tone="idle">Limite</Pill></span>
                  <div class="text-muted">{l}</div>
                </li>
              {/each}
            </ul>
          {/if}
        </Section>

        <!-- Preuves -->
        <Section id="sec-checks" title="Preuves" icon={ListChecks} count={pkg.checks.length}>
          {#snippet aside()}
            <div class="flex items-center gap-3 text-[11px] text-muted">
              <span class="inline-flex items-center gap-1 text-ok"><CircleCheck size={11} /> {pkg.checks.filter((c) => c.status === 'passed').length}</span>
              <span class="inline-flex items-center gap-1 text-ko"><CircleX size={11} /> {pkg.checks.filter((c) => c.status === 'failed').length}</span>
              <span class="inline-flex items-center gap-1"><CircleDashed size={11} /> {pkg.checks.filter((c) => c.status === 'not_run').length}</span>
            </div>
          {/snippet}
          {#if pkg.checks.length === 0}
            <p class="text-warn">Aucune vérification déclarée : rien n'a été prouvé.</p>
          {:else}
            {#if automatic.length}
              <h3 class="label-caps mb-2">Automatiques</h3>
              <ul class="divide-y divide-border">{#each automatic as c}{@render checkRow(c)}{/each}</ul>
            {/if}
            {#if manual.length}
              <h3 class="label-caps mt-5 mb-2">Validations humaines</h3>
              <ul class="divide-y divide-border">{#each manual as c}{@render checkRow(c)}{/each}</ul>
            {/if}
          {/if}
        </Section>

        <!-- Détails techniques -->
        <details id="sec-tech" data-nav class="card group scroll-mt-16">
          <summary class="flex cursor-pointer list-none items-center gap-2 p-5 select-none">
            <span class="text-muted"><FileDiff size={14} strokeWidth={1.75} /></span>
            <span class="label-caps">Notes & détails techniques</span>
            <span class="text-[11px] text-faint">{pkg.change.files.length} fichier{pkg.change.files.length > 1 ? 's' : ''}</span>
            <span class="ml-auto text-muted transition group-open:rotate-180"><ChevronDown size={15} strokeWidth={1.75} /></span>
          </summary>
          <div class="border-t border-border px-5 pt-3 pb-5">
            <p class="hidden text-[12px] text-faint xl:block">Fichiers modifiés et commandes : panneau de droite.</p>
            <ul class="divide-y divide-border xl:hidden">
              {#each pkg.change.files as f}
                {@const Icon = fileIcon(f.status)}
                {@const a = art(f.diff_ref)}
                <li class="flex flex-wrap items-center gap-2 py-2">
                  <span class="text-muted"><Icon size={13} strokeWidth={1.75} /></span>
                  <span class="font-mono text-[12px]">{f.path}</span>
                  <span class="text-[11px] text-faint">{f.status}</span>
                  {#if f.diff_ref}
                    {#if a?.ok}
                      <button class="ml-auto text-[12px] text-accent hover:underline" onclick={() => open(f.diff_ref!, 'text')}>diff</button>
                    {:else}<span class="ml-auto">{@render pkgMissing(a)}</span>{/if}
                  {/if}
                </li>
              {/each}
            </ul>
            {#if pkg.agent_notes}
              <h3 class="label-caps mt-4 mb-1.5">Notes de l'agent</h3>
              <p class="rounded-lg bg-surface-2 p-3 whitespace-pre-wrap">{pkg.agent_notes}</p>
            {/if}
            {#if entry.warnings?.length}
              <h3 class="label-caps mt-4 mb-1.5">Avertissements du paquet</h3>
              <ul class="space-y-0.5 font-mono text-[11.5px] text-warn">
                {#each entry.warnings as w}<li>{w.path} — {w.message}</li>{/each}
              </ul>
            {/if}
          </div>
        </details>
      </div>
    {/if}

    <!-- Décision -->
    <div class="mt-4">
      <Section id="sec-decision" title="Décision" icon={MessageSquare}>
        {#if canDecide && pkg && entry && currentDecision && !composing}
          <div class="mb-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
            <Pill tone={DECISION_TONE[currentDecision.decision]}>{decisionLabel(currentDecision)}</Pill>
            <span>rev {currentDecision.revision} · {relTime(currentDecision.created_at)} · <span class="font-mono">{currentDecision.decision_id}</span></span>
          </div>
          {#key currentDecision.decision_id}
            <HandoffPanel {project} {branch} decision={currentDecision} delivered={detail.agent.delivered[currentDecision.decision_id]} merge={detail.merges[currentDecision.decision_id]} />
          {/key}
          {#if mergeLater && !wide && pkg}
            <div class="mt-3"><MergeLater {project} {branch} {pkg} previous={currentDecision} retry={!!currentDecision.merge} {agentListening} ondecided={decided} /></div>
          {/if}
          <button class="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] text-muted hover:bg-surface-2 hover:text-text" onclick={() => (composing = true)}>
            <Plus size={14} strokeWidth={1.75} /> Nouvelle décision sur la rev {entry.n}
          </button>
        {:else if canDecide && pkg && entry}
          {#if composing}
            <div class="mb-3 flex items-center justify-between text-[12px] text-muted">
              <span>Remplace la décision précédente sur la rev {entry.n} (elle reste dans l'historique).</span>
              <button class="hover:text-text" onclick={() => (composing = false)}>Annuler</button>
            </div>
          {/if}
          {#if agentWaiting}
            <p class="mb-3 flex items-center gap-1.5 text-[12.5px] text-accent">
              <Hourglass size={13} strokeWidth={1.75} /> Un agent attend : ta décision lui sera transmise dès l'enregistrement.
            </p>
          {/if}
          {#if wide}
            <p class="text-muted">Traite les points sur place, puis décide dans le panneau de droite.</p>
          {:else}
            <DecisionPanel {project} {branch} revision={entry.n} {pkg} {points} {agentWaiting} ondecided={decided} onjump={jump} />
          {/if}
        {:else if latestN !== undefined}
          <p class="text-muted">
            Les décisions portent sur la dernière révision.
            {#if entry?.n !== latestN}<a class="text-accent hover:underline" href={href(project, branch, latestN)}>Aller à la rev {latestN}</a>{:else}Cette révision est illisible : l'agent doit republier un paquet valide.{/if}
          </p>
        {/if}

        {#if detail.decisions.length || detail.decisionErrors.length}
          <h3 class="label-caps mt-5 mb-2">Historique</h3>
          <ol class="space-y-4">
            {#each [...detail.decisions].reverse() as d (d.decision_id)}
              <li class="border-l-2 border-border pl-3.5">
                <div class="flex flex-wrap items-center gap-2 text-[12px] text-muted">
                  <Pill tone={DECISION_TONE[d.decision]}>{decisionLabel(d)}</Pill>
                  <span>rev {d.revision}</span><span class="text-faint">·</span>
                  <span title={fmtDate(d.created_at)}>{relTime(d.created_at)}</span><span class="text-faint">·</span>
                  <span>{d.reviewer}</span>
                </div>
                {#if d.comment}<p class="mt-1.5 whitespace-pre-wrap">{d.comment}</p>{/if}
                {#if d.feedback.length}
                  <ul class="mt-2 space-y-1.5">
                    {#each d.feedback as f (f.id)}
                      {@const resp = responseFor(f.id, d.revision)}
                      <li class="flex flex-wrap items-start gap-2 rounded-lg border border-border px-3 py-2">
                        <Pill tone={FB_TONE[f.severity]}>{FB_SEV[f.severity]}</Pill>
                        <span class="min-w-0 flex-1">{f.text}
                          {#if f.related_check_id || f.related_demonstration || f.related_file}
                            <span class="block text-[11px] text-faint">↳ {f.related_check_id ? `preuve ${f.related_check_id}` : f.related_demonstration ? `capture ${f.related_demonstration}` : `fichier ${f.related_file}`}</span>
                          {/if}
                        </span>
                        {#if resp}<Pill tone={RESP[resp.status].tone}>{RESP[resp.status].label} · rev {resp.rev}</Pill>
                        {:else}<span class="text-[11px] text-faint">sans réponse</span>{/if}
                      </li>
                    {/each}
                  </ul>
                {/if}
                {#if !(canDecide && d.decision_id === currentDecision?.decision_id && !composing)}
                  <button class="mt-2 text-[12px] text-muted hover:text-text" onclick={() => (openHandoff = openHandoff === d.decision_id ? null : d.decision_id)}>
                    {openHandoff === d.decision_id ? 'Masquer le handoff' : 'Voir le handoff'}
                  </button>
                  {#if openHandoff === d.decision_id}
                    <div class="mt-2"><HandoffPanel {project} {branch} decision={d} laterRevision={laterRevision(d.revision)} delivered={detail.agent.delivered[d.decision_id]} merge={detail.merges[d.decision_id]} /></div>
                  {/if}
                {/if}
              </li>
            {/each}
          </ol>
          {#each detail.decisionErrors as de}
            <p class="mt-2 text-[12px] text-ko">Décision illisible <span class="font-mono">{de.file}</span> : {de.message}</p>
          {/each}
        {:else}
          <p class="mt-4 text-[12px] text-faint">Aucune décision pour l'instant.</p>
        {/if}
      </Section>
    </div>
  {/if}
</div>
{#if pkg && entry}
  <aside class="max-xl:hidden">
    <div class="sticky top-7 flex max-h-[calc(100vh-56px)] flex-col gap-6 overflow-y-auto pb-6">
      {#if wide && deciding && entry}
        <section class="rounded-xl border border-border bg-surface p-3.5" aria-label="Décision">
          <div class="mb-3 flex items-center gap-2">
            <h2 class="text-[13px] font-semibold">Décision <span class="font-normal text-faint">rev {entry.n}</span></h2>
            {#if composing}<button class="ml-auto text-[12px] text-muted hover:text-text" onclick={() => (composing = false)}>Annuler</button>{/if}
          </div>
          {#if composing}<p class="mb-3 text-[11.5px] text-muted">Remplace la décision précédente (gardée dans l'historique).</p>{/if}
          <DecisionPanel {project} {branch} revision={entry.n} {pkg} {points} {agentWaiting} ondecided={decided} onjump={jump} />
        </section>
      {:else if wide && canDecide && currentDecision}
        <section class="rounded-xl border border-border bg-surface p-3.5 text-[12.5px]" aria-label="Décision">
          <Pill tone={DECISION_TONE[currentDecision.decision]}>{decisionLabel(currentDecision)}</Pill>
          <p class="mt-1.5 text-muted">rev {currentDecision.revision} · {relTime(currentDecision.created_at)}</p>
          {#if mergeLater && pkg}
            <div class="mt-3"><MergeLater {project} {branch} {pkg} previous={currentDecision} retry={!!currentDecision.merge} {agentListening} ondecided={decided} /></div>
          {/if}
          <div class="mt-2.5 flex flex-col items-start gap-1">
            <button class="text-accent hover:underline" onclick={() => jump('sec-decision')}>Voir la reprise ↓</button>
            <button class="text-muted hover:text-text" onclick={() => (composing = true)}>Nouvelle décision…</button>
          </div>
        </section>
      {/if}
      <ReviewRail {nav} {active} {pkg} artifacts={entry.artifacts} onjump={jump} ondiff={(ref) => open(ref, 'text')} onask={canDecide ? (path) => ask({ related_file: path }) : undefined} />
    </div>
  </aside>
{/if}
</div>

{#if viewer}
  <ArtifactViewer {...viewer} onclose={() => (viewer = null)} />
{/if}

<style>
  :global(.ask-btn) { display: inline-grid; place-items: center; width: 24px; height: 24px; border-radius: 6px; color: var(--faint); flex-shrink: 0; }
  :global(.ask-btn:hover) { color: var(--accent); background: var(--accent-soft); }
  :global(.flash) { background: var(--accent-soft); box-shadow: 0 0 0 6px var(--accent-soft); }
</style>
