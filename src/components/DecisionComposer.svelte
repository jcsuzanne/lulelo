<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { Plus, X, Check, PenLine, Ban, TriangleAlert, LoaderCircle, GitMerge } from '@lucide/svelte';
  import { draft, persist, addItem, removeItem, clearDraft } from '../lib/draft.svelte.ts';
  import { api } from '../lib/api.ts';
  import type { DecisionValue, ReviewPackage, ValidationIssue, Decision } from '../../shared/types.ts';

  let { project, branch, revision, pkg, agentWaiting = false, ondecided }: {
    project: string; branch: string; revision: number; pkg: ReviewPackage; agentWaiting?: boolean; ondecided: (d: Decision) => void;
  } = $props();

  type Action = DecisionValue | 'merge';
  let sending = $state<Action | null>(null);
  let confirmApprove = $state<'approved' | 'merge' | null>(null);
  // Cible du merge, modifiable : base déclarée par l'agent, sinon main (valeur initiale seulement).
  let mergeTarget = $state(untrack(() => pkg.source.base) ?? 'main');
  // Suppression de la branche locale après un merge réussi : par défaut (git branch -d, jamais -D).
  let deleteBranch = $state(true);
  let errors = $state<ValidationIssue[]>([]);

  const SEVS = [
    { v: 'required', label: 'Requis', cls: 'bg-ko-soft text-ko' },
    { v: 'suggested', label: 'Souhaité', cls: 'bg-warn-soft text-warn' },
    { v: 'question', label: 'Question', cls: 'bg-accent-soft text-accent' },
  ] as const;

  const filled = $derived(draft.items.filter((i) => i.text.trim()));
  const failed = $derived(pkg.checks.filter((c) => c.status === 'failed').length);
  const notRun = $derived(pkg.checks.filter((c) => c.status === 'not_run' || c.status === 'needs_review').length);

  // Focus sur la demande ajoutée depuis une preuve, une capture ou un fichier.
  $effect(() => {
    const k = draft.focusKey;
    if (!k) return;
    tick().then(() => {
      const el = document.querySelector<HTMLTextAreaElement>(`[data-draft="${k}"]`);
      if (el) { el.focus({ preventScroll: true }); draft.focusKey = null; }
    });
  });

  function linkValue(i: (typeof draft.items)[number]) {
    return i.related_check_id ? `check:${i.related_check_id}` : i.related_demonstration ? `demo:${i.related_demonstration}` : i.related_file ? `file:${i.related_file}` : '';
  }
  function setLink(i: (typeof draft.items)[number], v: string) {
    delete i.related_check_id; delete i.related_demonstration; delete i.related_file;
    const [kind, ...rest] = v.split(':'); const val = rest.join(':');
    if (kind === 'check') i.related_check_id = val;
    if (kind === 'demo') i.related_demonstration = val;
    if (kind === 'file') i.related_file = val;
    persist();
  }

  function blocker(d: DecisionValue): string | null {
    if (d === 'changes_requested' && !filled.length) return 'Ajouter au moins une demande précise.';
    if (d === 'rejected' && !draft.comment.trim()) return 'Indiquer la raison du refus en commentaire.';
    return null;
  }

  async function submit(action: Action) {
    errors = [];
    const d: DecisionValue = action === 'merge' ? 'approved' : action;
    const b = blocker(d);
    if (b) { errors = [{ path: '', message: b }]; return; }
    if (action === 'merge' && !mergeTarget.trim()) { errors = [{ path: '', message: 'Indiquer la branche cible du merge.' }]; return; }
    if ((action === 'approved' || action === 'merge') && (failed || notRun) && confirmApprove !== action) { confirmApprove = action; return; }
    sending = action;
    try {
      const r = await api.decide(project, branch, {
        revision,
        decision: d,
        comment: draft.comment.trim() || undefined,
        feedback: filled.map(({ key: _k, ...f }) => ({ ...f, text: f.text.trim() })),
        ...(action === 'merge' ? { merge: { target: mergeTarget.trim(), delete_branch: deleteBranch } } : {}),
      });
      if (r.ok && r.decision) { clearDraft(); confirmApprove = null; ondecided(r.decision); }
      else errors = r.errors;
    } catch (e) {
      errors = [{ path: '', message: (e as Error).message }];
    } finally {
      sending = null;
    }
  }

  function autosize(el: HTMLTextAreaElement) {
    const fit = () => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; };
    fit();
    el.addEventListener('input', fit);
    return { destroy: () => el.removeEventListener('input', fit) };
  }
</script>

<div>
  <div class="flex items-baseline justify-between gap-2">
    <h3 class="label-caps">Demandes à l'agent <span class="text-faint">{filled.length || ''}</span></h3>
    <span class="text-[11px] text-faint">Brouillon conservé jusqu'à l'envoi</span>
  </div>

  {#if draft.items.length}
    <ul class="mt-2 flex flex-col gap-2">
      {#each draft.items as item (item.key)}
        <li class="rounded-lg border border-border bg-bg/40 p-2.5 focus-within:border-border-strong">
          <div class="flex items-start gap-2">
            <textarea
              data-draft={item.key}
              bind:value={item.text}
              oninput={persist}
              use:autosize
              rows="1"
              placeholder="Ce qui doit changer, précisément…"
              class="min-h-[28px] flex-1 resize-none bg-transparent px-1 py-0.5 leading-snug outline-none placeholder:text-faint"
            ></textarea>
            <button class="icon-btn -mt-0.5" title="Retirer" onclick={() => removeItem(item.key)}><X size={14} strokeWidth={1.75} /></button>
          </div>
          <div class="mt-2 flex flex-wrap items-center gap-2">
            <div class="flex rounded-md border border-border p-0.5">
              {#each SEVS as s}
                <button
                  class="rounded px-2 py-0.5 text-[11.5px] font-medium transition-colors {item.severity === s.v ? s.cls : 'text-muted hover:text-text'}"
                  onclick={() => { item.severity = s.v; persist(); }}
                >{s.label}</button>
              {/each}
            </div>
            <select
              class="max-w-full min-w-0 flex-1 truncate rounded-md border border-border bg-surface px-2 py-1 text-[12px] text-muted sm:max-w-[320px]"
              value={linkValue(item)}
              onchange={(e) => setLink(item, e.currentTarget.value)}
            >
              <option value="">Sans lien</option>
              {#if pkg.checks.length}
                <optgroup label="Preuves">{#each pkg.checks as c}<option value="check:{c.id}">{c.label}</option>{/each}</optgroup>
              {/if}
              {#if pkg.demonstrations.length}
                <optgroup label="Captures">{#each pkg.demonstrations as d}<option value="demo:{d.path}">{d.caption}</option>{/each}</optgroup>
              {/if}
              {#if pkg.change.files.length}
                <optgroup label="Fichiers">{#each pkg.change.files as f}<option value="file:{f.path}">{f.path}</option>{/each}</optgroup>
              {/if}
            </select>
          </div>
        </li>
      {/each}
    </ul>
  {/if}

  <button class="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] text-muted hover:bg-surface-2 hover:text-text" onclick={() => addItem()}>
    <Plus size={14} strokeWidth={1.75} /> Ajouter une demande
  </button>

  <textarea
    bind:value={draft.comment}
    oninput={persist}
    use:autosize
    rows="2"
    placeholder="Commentaire général (obligatoire pour refuser)"
    class="mt-3 w-full resize-none rounded-lg border border-border bg-bg/40 px-3 py-2 outline-none placeholder:text-faint focus:border-border-strong"
  ></textarea>

  {#if errors.length}
    <ul class="mt-2 space-y-0.5 text-[12px] text-ko">
      {#each errors as e}<li>{e.path ? `${e.path} — ` : ''}{e.message}</li>{/each}
    </ul>
  {/if}

  {#if confirmApprove}
    <div class="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[12.5px] text-warn">
      <TriangleAlert size={14} strokeWidth={2} />
      <span class="flex-1">
        {#if failed}{failed} preuve{failed > 1 ? 's' : ''} en échec{/if}{#if failed && notRun}, {/if}{#if notRun}{notRun} contrôle{notRun > 1 ? 's' : ''} non fait{notRun > 1 ? 's' : ''} ou à vérifier{/if}. {confirmApprove === 'merge' ? 'Approuver et merger' : 'Approuver'} quand même ?
      </span>
      <button class="rounded-md px-2 py-1 text-muted hover:text-text" onclick={() => (confirmApprove = null)}>Annuler</button>
      <button class="rounded-md bg-ok px-2.5 py-1 font-medium text-white" onclick={() => submit(confirmApprove!)}>{confirmApprove === 'merge' ? 'Approuver et merger quand même' : 'Approuver quand même'}</button>
    </div>
  {/if}

  <div class="mt-3 flex flex-wrap items-center gap-2">
    <button class="inline-flex items-center gap-1.5 rounded-lg bg-ok px-3 py-1.5 text-[13px] font-medium text-white transition hover:brightness-110 disabled:opacity-50"
      disabled={!!sending} onclick={() => submit('approved')}>
      {#if sending === 'approved'}<LoaderCircle size={14} class="animate-spin" />{:else}<Check size={14} strokeWidth={2} />{/if} Approuver
    </button>
    <span class="inline-flex items-stretch overflow-hidden rounded-lg border border-ok/60">
      <button class="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-ok transition hover:bg-ok-soft disabled:opacity-50"
        disabled={!!sending} title="Approuver et demander à l'agent une avance rapide locale de {mergeTarget || '…'} (sans push)" onclick={() => submit('merge')}>
        {#if sending === 'merge'}<LoaderCircle size={14} class="animate-spin" />{:else}<GitMerge size={14} strokeWidth={2} />{/if} Approuver et merger dans
      </button>
      <input
        bind:value={mergeTarget}
        aria-label="Branche cible du merge"
        spellcheck="false"
        class="w-[96px] border-l border-ok/40 bg-transparent px-2 font-mono text-[12px] text-ok outline-none focus:bg-ok-soft"
      />
    </span>
    <label class="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-muted" title="Après un merge réussi : git branch -d {pkg.source.branch} (refusé par git si la branche n'est pas intégrée). Branche distante non touchée.">
      <input type="checkbox" bind:checked={deleteBranch} class="accent-[var(--ok)]" />
      puis supprimer <span class="font-mono">{pkg.source.branch}</span>
    </label>
    <button class="inline-flex items-center gap-1.5 rounded-lg bg-warn px-3 py-1.5 text-[13px] font-medium text-white transition hover:brightness-110 disabled:opacity-50"
      disabled={!!sending} title={blocker('changes_requested') ?? ''} onclick={() => submit('changes_requested')}>
      {#if sending === 'changes_requested'}<LoaderCircle size={14} class="animate-spin" />{:else}<PenLine size={14} strokeWidth={2} />{/if} Demander des modifications
    </button>
    <button class="inline-flex items-center gap-1.5 rounded-lg border border-ko/60 px-3 py-1.5 text-[13px] font-medium text-ko transition hover:bg-ko-soft disabled:opacity-50"
      disabled={!!sending} title={blocker('rejected') ?? ''} onclick={() => submit('rejected')}>
      {#if sending === 'rejected'}<LoaderCircle size={14} class="animate-spin" />{:else}<Ban size={14} strokeWidth={2} />{/if} Refuser
    </button>
  </div>
  <p class="mt-2 text-[11.5px] text-faint">
    Décision locale sur la rev {revision} : lulelo ne touche pas au dépôt. « Approuver et merger » confie à l'agent une avance rapide locale de la branche cible (garde-fous, sans push ni déploiement){agentWaiting ? '.' : ' : aucun agent n\'attend, le merge se fera à sa reprise.'}
  </p>
</div>
