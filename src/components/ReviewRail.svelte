<script lang="ts">
  import { FileDiff, TriangleAlert, Terminal, Files, ListTree, MessageSquarePlus } from '@lucide/svelte';
  import CheckIcon from './CheckIcon.svelte';
  import { CHECK_STATUS, TONE } from '../lib/format.ts';
  import type { NavItem } from '../lib/nav.ts';
  import type { ArtifactInfo, ReviewPackage } from '../../shared/types.ts';

  let { nav, active, pkg, artifacts, onjump, ondiff, onask }: {
    nav: NavItem[];
    active: string | null;
    pkg?: ReviewPackage;
    artifacts?: Record<string, ArtifactInfo>;
    onjump: (id: string) => void;
    ondiff: (ref: string) => void;
    onask?: (path: string) => void;
  } = $props();

  // Commandes : contrôles déclarant une commande, y compris ceux non lancés (affichés comme tels).
  const commands = $derived(pkg?.checks.filter((c) => c.command) ?? []);
  const files = $derived(pkg?.change.files ?? []);
  const MARK = { added: '+', modified: '~', deleted: '−', renamed: '→' } as const;
  const MARK_TONE = { added: 'text-ok', modified: 'text-warn', deleted: 'text-ko', renamed: 'text-accent' } as const;

  function split(p: string) {
    const i = p.lastIndexOf('/');
    return i < 0 ? { dir: '', name: p } : { dir: p.slice(0, i + 1), name: p.slice(i + 1) };
  }
</script>

<div class="flex flex-col gap-6 text-[12.5px]">
  <nav aria-label="Sommaire de la revue">
    <h3 class="label-caps mb-2 flex items-center gap-1.5"><ListTree size={12} strokeWidth={1.75} /> Sommaire</h3>
    <ul class="relative border-l border-border">
      {#each nav as item (item.id)}
        <li>
          <button
            onclick={() => onjump(item.id)}
            class="-ml-px flex w-full items-center gap-2 border-l py-1 pr-1 pl-3 text-left transition-colors
              {active === item.id ? 'border-text font-medium text-text' : 'border-transparent text-muted hover:text-text'}"
          >
            <span class="min-w-0 flex-1 truncate">{item.label}</span>
            {#each item.badges as b}
              <span class="rounded-full px-1.5 text-[10.5px] font-medium tabular-nums {TONE[b.tone]}" title={b.title}>{b.text}</span>
            {/each}
          </button>
        </li>
      {/each}
    </ul>
  </nav>

  {#if commands.length}
    <section>
      <h3 class="label-caps mb-2 flex items-center gap-1.5"><Terminal size={12} strokeWidth={1.75} /> Commandes</h3>
      <ul class="flex flex-col gap-0.5">
        {#each commands as c (c.id)}
          <li>
            <button
              onclick={() => onjump(`chk-${c.id}`)}
              class="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left hover:bg-surface-2"
              title="{CHECK_STATUS[c.status].label} · {c.label}"
            >
              <span class={c.status === 'passed' ? 'text-ok' : c.status === 'failed' ? 'text-ko' : c.status === 'needs_review' ? 'text-warn' : 'text-faint'}>
                <CheckIcon status={c.status} size={12} />
              </span>
              <span class="min-w-0 flex-1 truncate font-mono text-[11.5px] {c.status === 'not_run' ? 'text-faint line-through decoration-faint/60' : ''}">{c.command}</span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if files.length}
    <section>
      <h3 class="label-caps mb-2 flex items-center gap-1.5"><Files size={12} strokeWidth={1.75} /> Fichiers <span class="text-faint">{files.length}</span></h3>
      <ul class="flex flex-col gap-0.5">
        {#each files as f (f.path)}
          {@const p = split(f.path)}
          {@const a = f.diff_ref ? artifacts?.[f.diff_ref] : undefined}
          <li class="group flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-surface-2" title={f.path}>
            <span class="w-2.5 shrink-0 text-center font-mono font-semibold {MARK_TONE[f.status]}">{MARK[f.status]}</span>
            <span class="min-w-0 flex-1 truncate font-mono text-[11.5px]"><span class="text-faint">{p.dir}</span>{p.name}</span>
            {#if onask}
              <button class="shrink-0 text-faint opacity-0 group-hover:opacity-100 hover:text-accent focus:opacity-100" onclick={() => onask(f.path)} title="Demande liée à ce fichier">
                <MessageSquarePlus size={13} strokeWidth={1.75} />
              </button>
            {/if}
            {#if f.diff_ref}
              {#if a?.ok}
                <button class="shrink-0 text-muted hover:text-accent" onclick={() => ondiff(f.diff_ref!)} title="Voir le diff">
                  <FileDiff size={13} strokeWidth={1.75} />
                </button>
              {:else}
                <span class="shrink-0 text-ko" title="Diff {a?.reason ?? 'introuvable'}"><TriangleAlert size={12} strokeWidth={2} /></span>
              {/if}
            {/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>
