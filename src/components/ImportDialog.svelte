<script lang="ts">
  import { onMount } from 'svelte';
  import { X, FolderOpen, FileJson, TriangleAlert, CircleCheck, CircleX, ArrowRight, LoaderCircle } from '@lucide/svelte';
  import { validatePackage } from '../../shared/validate.ts';
  import { placement, referencedFiles, ARTIFACT_EXTENSIONS, MAX_ARTIFACT, MAX_TOTAL } from '../../shared/package.ts';
  import type { ReviewPackage, ValidationIssue } from '../../shared/types.ts';
  import { api, type PublishResult } from '../lib/api.ts';
  import { fmtBytes } from '../lib/format.ts';

  let { onclose, onimported }: { onclose: () => void; onimported: (project: string, branch: string, rev: number) => void } = $props();

  let dialog: HTMLDialogElement;
  let dirInput: HTMLInputElement;
  let fileInput: HTMLInputElement;

  type Ref = { ref: string; file?: File; problem?: string };
  let source = $state('');
  let readError = $state<string | null>(null);
  let manifest = $state<unknown>(null);
  let errors = $state<ValidationIssue[]>([]);
  let warnings = $state<ValidationIssue[]>([]);
  let pkg = $state<ReviewPackage | null>(null);
  let refs = $state<Ref[]>([]);
  let sending = $state(false);
  let result = $state<PublishResult | null>(null);

  onMount(() => dialog.showModal());

  function reset() {
    readError = null; manifest = null; errors = []; warnings = []; pkg = null; refs = []; result = null;
  }

  async function onFiles(list: FileList | null) {
    reset();
    if (!list || !list.length) return;
    const files = [...list];
    // Dossier : manifest.json le moins profond ; fichier seul : lui-même.
    const rel = (f: File) => f.webkitRelativePath || f.name;
    const candidates = files.filter((f) => rel(f).split('/').at(-1) === 'manifest.json' || files.length === 1)
      .sort((a, b) => rel(a).split('/').length - rel(b).split('/').length);
    const mf = candidates[0];
    if (!mf) { readError = 'Aucun manifest.json dans ce dossier.'; return; }
    const base = rel(mf).split('/').slice(0, -1).join('/');
    source = base || mf.name;
    if (mf.size > 2 * 1024 * 1024) { readError = 'manifest.json trop volumineux (max 2 Mo).'; return; }

    try { manifest = JSON.parse(await mf.text()); }
    catch (e) { readError = `JSON illisible : ${(e as Error).message}`; return; }

    const v = validatePackage(manifest);
    errors = v.errors; warnings = v.warnings;
    if (!v.ok || !v.value) return;
    pkg = v.value;

    const byPath = new Map(files.map((f) => [base ? rel(f).slice(base.length + 1) : rel(f), f]));
    refs = referencedFiles(v.value).map((ref) => {
      const ext = ref.slice(ref.lastIndexOf('.')).toLowerCase();
      if (!ARTIFACT_EXTENSIONS.includes(ext)) return { ref, problem: 'type non admis' };
      const file = byPath.get(ref);
      if (!file) return { ref, problem: files.length === 1 ? 'non fourni (manifest seul)' : 'introuvable dans le dossier' };
      if (file.size > MAX_ARTIFACT) return { ref, file, problem: 'trop volumineux (max 15 Mo)' };
      return { ref, file };
    });
  }

  const target = $derived(pkg ? placement(pkg) : null);
  const total = $derived(refs.reduce((n, r) => n + (r.file && !r.problem ? r.file.size : 0), 0));
  const tooBig = $derived(total > MAX_TOTAL);
  const canImport = $derived(!!pkg && !!target?.project && !!target?.branch && !tooBig && !sending);

  function toBase64(buf: ArrayBuffer): string {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  async function submit() {
    if (!canImport) return;
    sending = true;
    try {
      const files: Record<string, string> = {};
      for (const r of refs) if (r.file && !r.problem) files[r.ref] = toBase64(await r.file.arrayBuffer());
      result = await api.importPackage(manifest, files);
      if (result.ok) {
        onimported(result.project!, result.branch!, result.revision!);
        dialog.close();
      }
    } catch (e) {
      result = { ok: false, errors: [{ path: 'serveur', message: (e as Error).message }], warnings: [], copied: [], missing: [] };
    } finally {
      sending = false;
    }
  }
</script>

<dialog
  bind:this={dialog}
  {onclose}
  onclick={(e) => { if (e.target === dialog) dialog.close(); }}
  class="m-auto max-h-[88vh] w-[min(640px,94vw)] overflow-hidden rounded-xl border border-border bg-surface p-0 text-text shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
>
  <div class="flex items-center gap-2 border-b border-border px-5 py-3">
    <h2 class="font-medium">Importer un paquet</h2>
    <button class="icon-btn ml-auto" onclick={() => dialog.close()} title="Fermer (Échap)"><X size={15} strokeWidth={1.75} /></button>
  </div>

  <div class="max-h-[calc(88vh-110px)] overflow-y-auto px-5 py-4">
    <p class="text-muted">Un paquet = un dossier avec <code>manifest.json</code> et ses artefacts. Il est validé ici, puis copié dans le dossier des revues. Une révision existante n'est jamais remplacée.</p>

    <div class="mt-4 grid gap-2 sm:grid-cols-2">
      <button class="flex items-center gap-2.5 rounded-lg border border-border px-3.5 py-3 text-left hover:border-border-strong hover:bg-surface-2" onclick={() => dirInput.click()}>
        <FolderOpen size={16} strokeWidth={1.75} class="text-muted" />
        <span><span class="block font-medium">Dossier du paquet</span><span class="text-[12px] text-muted">manifest + artefacts</span></span>
      </button>
      <button class="flex items-center gap-2.5 rounded-lg border border-border px-3.5 py-3 text-left hover:border-border-strong hover:bg-surface-2" onclick={() => fileInput.click()}>
        <FileJson size={16} strokeWidth={1.75} class="text-muted" />
        <span><span class="block font-medium">manifest.json seul</span><span class="text-[12px] text-muted">artefacts marqués absents</span></span>
      </button>
    </div>
    <input bind:this={dirInput} type="file" webkitdirectory class="hidden" onchange={(e) => onFiles(e.currentTarget.files)} />
    <input bind:this={fileInput} type="file" accept=".json,application/json" class="hidden" onchange={(e) => onFiles(e.currentTarget.files)} />

    {#if readError}
      <div class="mt-4 flex gap-2 rounded-lg bg-ko-soft p-3 text-ko"><TriangleAlert size={15} strokeWidth={2} class="mt-0.5 shrink-0" />{readError}</div>
    {/if}

    {#if errors.length}
      <div class="mt-4 rounded-lg border border-ko/30 bg-ko-soft p-3.5">
        <p class="flex items-center gap-2 font-medium text-ko"><CircleX size={15} strokeWidth={2} /> Paquet non conforme — {errors.length} erreur{errors.length > 1 ? 's' : ''}</p>
        <ul class="mt-2 space-y-1 font-mono text-[11.5px]">
          {#each errors as e}<li><span class="text-ko">{e.path}</span> — {e.message}</li>{/each}
        </ul>
        <p class="mt-2 text-[12px] text-muted">Contrat : <span class="font-mono">schema/review-package.v1.json</span></p>
      </div>
    {/if}

    {#if pkg && target}
      <div class="mt-4 rounded-lg border border-border p-3.5">
        <p class="flex items-center gap-2 font-medium"><CircleCheck size={15} strokeWidth={2} class="text-ok" /> {pkg.change.title}</p>
        <p class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
          <span class="font-mono">{source}</span><ArrowRight size={12} />
          <span class="font-mono text-text">{target.project || '?'}/{target.branch || '?'}/revisions/{pkg.revision}</span>
        </p>
        {#if refs.length}
          <ul class="mt-3 space-y-1 border-t border-border pt-3">
            {#each refs as r}
              <li class="flex items-center gap-2 text-[12px]">
                <span class={r.problem ? 'text-warn' : 'text-ok'}>{#if r.problem}<TriangleAlert size={12} strokeWidth={2} />{:else}<CircleCheck size={12} strokeWidth={2} />{/if}</span>
                <span class="min-w-0 flex-1 truncate font-mono">{r.ref}</span>
                <span class="shrink-0 text-faint">{r.problem ?? fmtBytes(r.file?.size)}</span>
              </li>
            {/each}
          </ul>
          <p class="mt-2 text-[11px] text-faint">{fmtBytes(total)} au total · seuls les fichiers référencés sont copiés.</p>
        {/if}
        {#if tooBig}<p class="mt-2 text-[12px] text-ko">Trop volumineux : 60 Mo maximum.</p>{/if}
      </div>
    {/if}

    {#if warnings.length}
      <ul class="mt-3 space-y-0.5 font-mono text-[11.5px] text-warn">
        {#each warnings as w}<li>! {w.path} — {w.message}</li>{/each}
      </ul>
    {/if}

    {#if result && !result.ok}
      <div class="mt-4 rounded-lg border border-ko/30 bg-ko-soft p-3.5">
        <p class="font-medium text-ko">Import refusé</p>
        <ul class="mt-1.5 space-y-1 text-[12px]">
          {#each result.errors as e}<li><span class="font-mono text-ko">{e.path}</span> — {e.message}</li>{/each}
        </ul>
      </div>
    {/if}
  </div>

  <div class="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
    <button class="rounded-lg px-3 py-1.5 text-muted hover:text-text" onclick={() => dialog.close()}>Annuler</button>
    <button
      class="inline-flex items-center gap-1.5 rounded-lg bg-text px-3.5 py-1.5 font-medium text-bg disabled:opacity-30"
      disabled={!canImport}
      onclick={submit}
    >
      {#if sending}<LoaderCircle size={14} class="animate-spin" />{/if} Importer
    </button>
  </div>
</dialog>
