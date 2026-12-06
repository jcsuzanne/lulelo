<script lang="ts">
  import { onMount } from 'svelte';
  import { Sun, Moon, Monitor, RefreshCw, Search, FolderOpen, FolderInput, FlaskConical } from '@lucide/svelte';
  import ImportDialog from './components/ImportDialog.svelte';
  import ReviewList from './components/ReviewList.svelte';
  import ReviewView from './components/ReviewView.svelte';
  import { api } from './lib/api.ts';
  import { theme, applyTheme, cycleTheme } from './lib/theme.svelte.ts';
  import { route, href } from './lib/router.svelte.ts';
  import type { ReviewSummary } from '../shared/types.ts';

  let reviews = $state<ReviewSummary[] | null>(null);
  let loadError = $state<string | null>(null);
  let root = $state('');
  let query = $state('');
  let refreshing = $state(false);
  let tick = $state(0); // force le rechargement du détail
  let importing = $state(false);
  let demo = $state(false);
  let demoBusy = $state(false);
  let notice = $state<string | null>(null);

  function flash(msg: string) { notice = msg; setTimeout(() => { if (notice === msg) notice = null; }, 3500); }

  async function toggleDemo() {
    demoBusy = true;
    try {
      if (demo) {
        const r = await api.removeDemo();
        flash(r.removed.length ? `Démo retirée (${r.removed.join(', ')})` : 'Aucun projet de démo à retirer');
        demo = false;
        if (route.current.project && r.removed.includes(route.current.project)) location.hash = '#/';
      } else {
        const r = await api.installDemo();
        flash(r.installed.length ? `Démo installée : ${r.installed.join(', ')}` : `Rien d'installé${r.skipped.length ? ' — ' + r.skipped.join(', ') : ''}`);
        demo = r.installed.length > 0 || demo;
      }
      refresh();
    } catch (e) { flash(`Erreur : ${(e as Error).message}`); }
    finally { demoBusy = false; }
  }

  async function load() {
    refreshing = true;
    try {
      reviews = await api.reviews();
      loadError = null;
    } catch (e) {
      loadError = (e as Error).message;
    } finally {
      refreshing = false;
    }
  }

  function refresh() { load(); tick++; }

  onMount(() => {
    applyTheme();
    api.info().then((i) => { root = i.root; demo = i.demo; }).catch(() => {});
    load();
    // Les agents publient en écrivant des fichiers : on relit la liste régulièrement.
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 5000);
    addEventListener('lulelo:changed', load);
    return () => { clearInterval(t); removeEventListener('lulelo:changed', load); };
  });

  const filtered = $derived(
    (reviews ?? []).filter((r) => {
      const q = query.trim().toLowerCase();
      return !q || [r.title, r.projectName, r.project, r.branch].some((s) => s.toLowerCase().includes(q));
    }),
  );
  const hasSelection = $derived(!!route.current.project);
</script>

<div class="grid h-full md:grid-cols-[300px_1fr]">
  <aside class="flex min-h-0 flex-col border-border bg-surface md:border-r {hasSelection ? 'max-md:hidden' : ''}">
    <div class="flex items-center gap-2 px-4 pt-4 pb-3">
      <a href="#/" class="flex items-center gap-2 font-semibold tracking-tight">
        <img src="/favicon.svg" alt="" class="size-5" />
        lulelo
      </a>
      <div class="ml-auto flex items-center gap-0.5">
        <button class="icon-btn" title="Actualiser" onclick={refresh}>
          <span class:animate-spin={refreshing}><RefreshCw size={14} strokeWidth={1.75} /></span>
        </button>
        <button class="icon-btn" onclick={cycleTheme}
          title="Thème : {theme.pref === 'system' ? 'système' : theme.pref === 'light' ? 'clair' : 'sombre'}">
          {#if theme.pref === 'light'}<Sun size={14} strokeWidth={1.75} />
          {:else if theme.pref === 'dark'}<Moon size={14} strokeWidth={1.75} />
          {:else}<Monitor size={14} strokeWidth={1.75} />{/if}
        </button>
      </div>
    </div>

    <div class="mx-3 mb-2 grid grid-cols-2 gap-1.5">
      <button class="flex items-center justify-center gap-1.5 rounded-lg border border-border px-2 py-1.5 text-[12.5px] hover:border-border-strong hover:bg-surface-2" onclick={() => (importing = true)}>
        <FolderInput size={13} strokeWidth={1.75} /> Importer
      </button>
      <button class="flex items-center justify-center gap-1.5 rounded-lg border border-border px-2 py-1.5 text-[12.5px] hover:border-border-strong hover:bg-surface-2 disabled:opacity-50"
        onclick={toggleDemo} disabled={demoBusy} title={demo ? 'Supprimer les projets de démonstration' : 'Ajouter des revues fictives pour explorer'}>
        <FlaskConical size={13} strokeWidth={1.75} /> {demo ? 'Retirer la démo' : 'Démo'}
      </button>
    </div>

    <label class="mx-3 mb-2 flex items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-1.5 text-muted focus-within:border-border-strong">
      <Search size={13} strokeWidth={1.75} />
      <input bind:value={query} placeholder="Filtrer" class="w-full bg-transparent text-text outline-none placeholder:text-faint" />
    </label>

    <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
      <ReviewList reviews={filtered} loading={reviews === null && !loadError} error={loadError} />
    </div>

    {#if notice}
      <p class="mx-3 mb-2 rounded-lg bg-surface-2 px-3 py-2 text-[12px]">{notice}</p>
    {/if}
    {#if root}
      <div class="flex items-center gap-1.5 border-t border-border px-4 py-2.5 text-[11px] text-faint" title={root}>
        <FolderOpen size={12} strokeWidth={1.75} />
        <span class="truncate font-mono">{root.replace(/^\/Users\/[^/]+/, '~')}</span>
      </div>
    {/if}
  </aside>

  <main class="min-h-0 overflow-y-auto {hasSelection ? '' : 'max-md:hidden'}">
    {#if route.current.project && route.current.branch}
      {#key `${route.current.project}/${route.current.branch}/${tick}`}
        <ReviewView project={route.current.project} branch={route.current.branch} rev={route.current.rev} />
      {/key}
    {:else}
      <div class="grid h-full place-items-center p-8 text-center text-muted">
        <div class="max-w-sm">
          <p class="text-[15px] text-text">Choisis une revue à gauche.</p>
          <p class="mt-1.5">Les agents publient leurs paquets dans le dossier des revues ; la liste se met à jour toute seule.</p>
        </div>
      </div>
    {/if}
  </main>
</div>

{#if importing}
  <ImportDialog
    onclose={() => (importing = false)}
    onimported={(p, b, r) => { flash(`Révision ${r} importée`); refresh(); location.hash = href(p, b, r); }}
  />
{/if}

<style>
  :global(.icon-btn) {
    display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 7px; color: var(--muted);
  }
  :global(.icon-btn:hover) { background: var(--surface-2); color: var(--text); }
</style>
