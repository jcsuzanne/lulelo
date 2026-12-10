#!/usr/bin/env node
// lulelo — espace de revue local.
//   lulelo [--root <dossier>] [--port 4747] [--dev]      lance l'interface
//   lulelo up [--port]                                    lance le serveur en arrière-plan s'il ne tourne pas
//   lulelo publish <dossier-paquet> [--root] [--json]     publie un paquet (usage agent)
//   lulelo status <projet> <branche> [--json]             état d'une revue
//   lulelo wait <projet> <branche> [--revision n] [--after id] [--json]  attend la décision (usage agent)
//   lulelo merge-report <projet> <branche> --decision id --status merged|refused …  compte rendu de merge (usage agent)
// Racine par défaut : ~/.ai-review (ou LULELO_ROOT).

import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    root: { type: 'string' },
    port: { type: 'string', default: process.env.LULELO_PORT ?? '4747' },
    dev: { type: 'boolean', default: false },
    demo: { type: 'boolean', default: false },
    reviewer: { type: 'string' },
    json: { type: 'boolean', default: false },
    revision: { type: 'string' },
    timeout: { type: 'string', default: '480' },
    agent: { type: 'string' },
    after: { type: 'string' },
    decision: { type: 'string' },
    status: { type: 'string' },
    target: { type: 'string' },
    commit: { type: 'string' },
    reason: { type: 'string' },
    'branch-deleted': { type: 'boolean', default: false },
    'branch-kept': { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const HELP = `lulelo — espace local de revue

  lulelo [--root <dossier>] [--port <n>] [--dev]
      Lance l'interface sur http://127.0.0.1:<port>

  lulelo doctor
      Vérifie l'installation (Node, interface, commande, skills, serveur, captures) et dit quoi corriger.

  lulelo down [--port <n>]
      Arrête le serveur lancé en arrière-plan (ou dans un terminal).

  lulelo up [--port <n>]
      Démarre le serveur en arrière-plan s'il ne répond pas déjà, puis affiche l'adresse.
      Journal : <racine>/.lulelo.log

  lulelo publish <dossier> [--root <dossier>] [--json]
      Valide et publie un paquet (manifest.json + artefacts référencés).
      Code de sortie 0 si publié, 1 sinon. Ne remplace jamais une révision.

  lulelo status <projet> <branche> [--root <dossier>] [--json]
      État d'une revue : prochaine révision, review_id, dernière décision et son handoff.
      Projet et branche sont normalisés comme à la publication (feature/x → feature--x).

  lulelo wait <projet> <branche> [--revision <n>] [--after <decision-id>] [--timeout <min>] [--agent <nom>] [--json]
      Attend une décision sur la révision (défaut : la dernière), puis affiche le handoff.
      --after ignore les décisions déjà traitées (jusqu'à celle-ci incluse) : pour attendre une
      nouvelle décision sur une révision déjà décidée (ex. « Approuver et merger » après « Approuver »).
      Sortie JSON : merge = { target, branch, commit, delete_branch } si le reviewer demande un merge.
      lulelo indique « agent en attente », puis « reçu par l'agent » (accusé écrit ici).
      Sortie : 0 décision reçue · 2 délai dépassé (défaut 480 min) · 3 révision plus récente publiée
               · 4 session parente terminée · 1 erreur.

  lulelo merge-report <projet> <branche> --decision <id> --status merged|refused
                      [--commit <sha>] [--reason <texte>] [--branch-deleted | --branch-kept <raison>]
                      [--target <branche>] [--agent <nom>] [--json]
      Compte rendu d'un merge demandé dans lulelo, fait par l'agent (lulelo ne touche jamais à git).
      merged exige --commit (commit de la cible après merge) ; refused exige --reason.
      Si la décision demande de supprimer la branche : --branch-deleted, ou --branch-kept "<pourquoi>".

  --root   dossier des revues (défaut : $LULELO_ROOT ou ~/.ai-review)
  --port   port local (défaut : 4747)
  --dev    mode développement (Vite + HMR)
  --demo   racine temporaire (${'$'}TMPDIR/lulelo-demo) pré-remplie avec la démo
  --reviewer  nom inscrit dans les décisions (défaut : $LULELO_REVIEWER ou local-user)
  --json   sortie JSON (publish, status, wait)`;

if (values.help) { console.log(HELP); process.exit(0); }

const root = path.resolve(values.root ?? (values.demo ? path.join(os.tmpdir(), 'lulelo-demo') : undefined)
  ?? process.env.LULELO_ROOT ?? path.join(os.homedir(), '.ai-review'));
const [cmd, arg] = positionals;

if (cmd === 'publish') {
  if (!arg) { console.error('Usage : lulelo publish <dossier-paquet>'); process.exit(1); }
  const { Store } = await import('../server/store.ts');
  const { publish, readPackageDir } = await import('../server/publish.ts');
  const { promises: fs } = await import('node:fs');
  await fs.mkdir(root, { recursive: true });
  const { input, error } = await readPackageDir(arg);
  if (!input) {
    if (values.json) console.log(JSON.stringify({ ok: false, errors: [{ path: arg, message: error }] }));
    else console.error(`✗ ${error}`);
    process.exit(1);
  }
  const r = await publish(new Store(root), input);
  if (values.json) {
    console.log(JSON.stringify(r, null, 2));
  } else if (r.ok) {
    console.log(`✓ Publié : ${r.project}/${r.branch} · révision ${r.revision}`);
    console.log(`  ${path.join(root, r.project!, r.branch!, 'revisions', String(r.revision))}`);
    if (r.copied.length) console.log(`  ${r.copied.length} artefact(s) copié(s)`);
    for (const w of r.warnings) console.log(`  ! ${w.path} — ${w.message}`);
  } else {
    console.error('✗ Paquet refusé');
    for (const e of r.errors) console.error(`  ${e.path} — ${e.message}`);
    for (const w of r.warnings) console.error(`  ! ${w.path} — ${w.message}`);
  }
  process.exit(r.ok ? 0 : 1);
}

if (cmd === 'status') {
  const [, projectArg, branchArg] = positionals;
  if (!projectArg || !branchArg) { console.error('Usage : lulelo status <projet> <branche>'); process.exit(1); }
  const { Store } = await import('../server/store.ts');
  const { slugify } = await import('../shared/package.ts');
  const project = slugify(projectArg), branch = slugify(branchArg);
  const store = new Store(root);
  const d = project && branch ? await store.getReview(project, branch) : null;
  const dir = project && branch ? path.join(root, project, branch) : null;
  const last = d?.decisions.at(-1);
  const latest = d?.revisions.at(-1);
  const out = {
    exists: !!d,
    root, project, branch, dir,
    review_id: [...(d?.revisions ?? [])].reverse().find((r) => r.package)?.package?.review_id ?? `${project}/${branch}`,
    latest_revision: latest?.n ?? 0,
    latest_revision_valid: latest ? !!latest.package : null,
    next_revision: (latest?.n ?? 0) + 1,
    status: d?.status ?? null,
    agent_waiting: d?.agent.waiting ?? null,
    latest_decision: last ? {
      decision_id: last.decision_id, decision: last.decision, revision: last.revision, created_at: last.created_at,
      file: path.join(dir!, 'decisions', `${last.decision_id}.json`),
      handoff: path.join(dir!, 'handoff', `${last.decision_id}.md`),
      feedback_ids: last.feedback.map((f) => f.id),
      merge: last.merge ?? null,
      merge_report: d!.merges[last.decision_id] ?? null,
    } : null,
    url: `http://127.0.0.1:${values.port}/#/r/${project}/${branch}`,
  };
  if (values.json) console.log(JSON.stringify(out, null, 2));
  else if (!d) console.log(`Aucune revue pour ${project}/${branch}. Première publication : révision 1, review_id « ${out.review_id} ».`);
  else {
    console.log(`${project}/${branch} · rev ${out.latest_revision}${out.latest_revision_valid ? '' : ' (invalide)'} · statut ${out.status} · prochaine révision : ${out.next_revision}`);
    if (out.latest_decision) console.log(`Dernière décision : ${last!.decision} sur rev ${last!.revision} (${last!.decision_id})\n  handoff : ${out.latest_decision.handoff}`);
  }
  process.exit(0);
}

if (cmd === 'doctor') {
  const { existsSync, readFileSync, accessSync, constants, mkdirSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  let failed = 0;
  const c = (code: string, s: string) => process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s;
  const ok = (m: string) => console.log(`  ${c('32', '✓')} ${m}`);
  const warn = (m: string, fix?: string) => console.log(`  ${c('33', '!')} ${m}${fix ? `\n      → ${fix}` : ''}`);
  const ko = (m: string, fix: string) => { failed++; console.log(`  ${c('31', '✗')} ${m}\n      → ${fix}`); };
  const which = (bin: string) => { try { return execFileSync('/bin/sh', ['-c', `command -v ${bin}`], { encoding: 'utf8' }).trim(); } catch { return ''; } };

  console.log(`lulelo doctor · ${dir}\n`);
  const major = Number(process.versions.node.split('.')[0]);
  if (major >= 24) ok(`Node ${process.version}`); else ko(`Node ${process.version} trop ancien`, 'installer Node 24 ou plus');
  if (existsSync(path.join(dir, 'node_modules'))) ok('dépendances installées'); else ko('dépendances absentes', `cd ${dir} && pnpm install`);
  if (existsSync(path.join(dir, 'dist', 'index.html'))) ok('interface construite'); else ko('interface non construite', `cd ${dir} && pnpm build`);

  const onPath = which('lulelo');
  if (onPath) ok(`commande lulelo : ${onPath}`);
  else ko('commande lulelo introuvable dans le PATH', `relancer ${dir}/scripts/install.sh, puis ajouter ~/.local/bin au PATH si demandé`);

  const skills = process.env.CLAUDE_SKILLS_DIR ?? path.join(os.homedir(), '.claude', 'skills');
  for (const name of ['lulelo', 'publish-review']) {
    const f = path.join(skills, name, 'SKILL.md');
    if (!existsSync(f)) { ko(`skill /${name} non installée`, `cd ${dir} && pnpm skill:install`); continue; }
    const txt = readFileSync(f, 'utf8');
    const src = readFileSync(path.join(dir, 'skill', name, 'SKILL.md'), 'utf8').replaceAll('__LULELO_DIR__', dir);
    if (txt.includes('__LULELO_DIR__') || !txt.includes(dir)) ko(`skill /${name} installée pour un autre emplacement`, `cd ${dir} && pnpm skill:install`);
    else if (txt !== src) warn(`skill /${name} pas à jour`, `cd ${dir} && pnpm skill:install (puis nouvelle session Claude Code)`);
    else ok(`skill /${name}`);
  }
  if (which('claude')) ok('Claude Code'); else warn('Claude Code introuvable : /lulelo indisponible', 'https://claude.com/claude-code');

  try { mkdirSync(root, { recursive: true }); accessSync(root, constants.W_OK); ok(`revues : ${root}`); }
  catch { ko(`dossier des revues non accessible en écriture : ${root}`, 'vérifier les droits, ou --root / LULELO_ROOT'); }

  const port = Number(values.port);
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/info`, { signal: AbortSignal.timeout(800) });
    const info = r.ok ? await r.json() as { root: string } : null;
    if (info) ok(`serveur actif · http://127.0.0.1:${port}${path.resolve(info.root) !== root ? ` (racine ${info.root})` : ''}`);
    else warn(`port ${port} occupé par autre chose`, 'LULELO_PORT=<autre port>');
  } catch { warn('serveur arrêté (normal : /lulelo le démarre)', 'lulelo up'); }

  const chrome = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : which('google-chrome');
  if (which('orca')) ok('captures : Orca');
  else if (chrome && existsSync(chrome)) ok('captures : Google Chrome headless (Orca absent)');
  else warn('ni Orca ni Google Chrome : pas de captures d\'écran dans les revues', 'installer Google Chrome suffit');

  console.log(failed ? `\n${failed} problème(s) à corriger.` : '\nTout est prêt. Dans un projet : nouvelle session Claude Code, puis /lulelo <tâche>.');
  process.exit(failed ? 1 : 0);
}

if (cmd === 'down') {
  const port = Number(values.port);
  let pid = 0;
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/info`, { signal: AbortSignal.timeout(800) });
    pid = r.ok ? Number(((await r.json()) as { pid?: number }).pid) : 0;
  } catch { console.log(`lulelo ne tourne pas sur le port ${port}.`); process.exit(0); }
  if (!Number.isInteger(pid) || pid <= 0) { console.error(`Le port ${port} ne répond pas comme un serveur lulelo à jour : arrêter son terminal (Ctrl+C).`); process.exit(1); }
  process.kill(pid, 'SIGTERM');
  console.log(`lulelo arrêté (port ${port}).`);
  process.exit(0);
}

if (cmd === 'up') {
  const port = Number(values.port);
  const url = `http://127.0.0.1:${port}`;
  const alive = async () => {
    try {
      const r = await fetch(`${url}/api/info`, { signal: AbortSignal.timeout(800) });
      return r.ok ? (await r.json()) as { root: string } : null;
    } catch { return null; }
  };
  let info = await alive();
  if (info) {
    console.log(`lulelo tourne déjà · ${url}${path.resolve(info.root) !== root ? `\n  ! racine du serveur : ${info.root}` : ''}`);
    process.exit(0);
  }
  const { spawn } = await import('node:child_process');
  const { openSync, mkdirSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  mkdirSync(root, { recursive: true });
  const log = path.join(root, '.lulelo.log');
  const fd = openSync(log, 'a');
  const args = [fileURLToPath(import.meta.url), '--port', String(port), '--root', root];
  if (values.reviewer) args.push('--reviewer', values.reviewer);
  const child = spawn(process.execPath, args, { detached: true, stdio: ['ignore', fd, fd] });
  child.unref();
  for (let i = 0; i < 40 && !info; i++) {
    await new Promise((r) => setTimeout(r, 150));
    info = await alive();
  }
  if (!info) { console.error(`✗ lulelo n'a pas démarré. Voir ${log}`); process.exit(1); }
  console.log(`lulelo démarré · ${url}\n  revues : ${root}\n  journal : ${log}`);
  process.exit(0);
}

if (cmd === 'wait') {
  const [, projectArg, branchArg] = positionals;
  if (!projectArg || !branchArg) { console.error('Usage : lulelo wait <projet> <branche> [--revision n]'); process.exit(1); }
  const { Store } = await import('../server/store.ts');
  const { slugify } = await import('../shared/package.ts');
  const { readHandoff, buildHandoff } = await import('../server/decide.ts');
  const { markWaiting, clearWaiting, markDelivered } = await import('../server/agent.ts');
  const project = slugify(projectArg), branch = slugify(branchArg);
  const store = new Store(root);
  const dir = project && branch ? store.reviewDir(project, branch) : null;
  const first = project && branch ? await store.getReview(project, branch) : null;
  const fail = (code: number, reason: string, message: string): never => {
    if (values.json) console.log(JSON.stringify({ ok: false, reason, message }));
    else console.error(`✗ ${message}`);
    process.exit(code);
  };
  if (!dir || !first || !first.revisions.length) fail(1, 'not_found', `Aucune revue publiée pour ${project}/${branch}.`);
  const latestN = first!.revisions.at(-1)!.n;
  const rev = values.revision ? Number(values.revision) : latestN;
  if (!Number.isInteger(rev) || !first!.revisions.some((r) => r.n === rev)) fail(1, 'bad_revision', `Révision ${values.revision} introuvable.`);
  const afterN = values.after ? Number(/^decision-(\d{1,6})$/.exec(values.after)?.[1]) : 0;
  if (values.after && !afterN) fail(1, 'bad_after', `--after attend un identifiant decision-NNN (reçu « ${values.after} »).`);
  const decN = (id: string) => Number(/^decision-(\d+)$/.exec(id)?.[1] ?? 0);
  const timeoutMs = Math.max(0, Number(values.timeout) || 0) * 60_000;
  const started = Date.now();
  const initialPpid = process.ppid;

  await markWaiting(dir!, rev, values.agent?.slice(0, 100));
  const stop = async (code: number) => { await clearWaiting(dir!); process.exit(code); };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(sig, () => { void stop(130); });
  if (!values.json) console.error(`En attente d'une décision sur ${project}/${branch} rev ${rev}…`);

  for (;;) {
    const d = await store.getReview(project!, branch!);
    const dec = d?.decisions.filter((x) => x.revision === rev && decN(x.decision_id) > afterN).at(-1);
    if (d && dec) {
      await markDelivered(dir!, dec.decision_id);
      await clearWaiting(dir!);
      const md = (await readHandoff(store, project!, branch!, dec.decision_id)) ?? buildHandoff(d, dec, {
        decisionFile: path.join(dir!, 'decisions', `${dec.decision_id}.json`), revisionDir: path.join(dir!, 'revisions', String(rev)), root: store.root,
      });
      const out = {
        ok: true, decision_id: dec.decision_id, decision: dec.decision, revision: rev, next_revision: d.revisions.at(-1)!.n + 1,
        file: path.join(dir!, 'decisions', `${dec.decision_id}.json`), handoff: path.join(dir!, 'handoff', `${dec.decision_id}.md`),
        feedback_ids: dec.feedback.map((f) => f.id),
        merge: dec.merge ? (() => {
          const pkg = d.revisions.find((r) => r.n === rev)?.package;
          return { target: dec.merge.target, branch: pkg?.source.branch ?? null, commit: pkg?.source.commit ?? null, delete_branch: !!dec.merge.delete_branch };
        })() : null,
        handoff_markdown: md,
      };
      if (values.json) console.log(JSON.stringify(out, null, 2));
      else console.log(`Décision : ${dec.decision} sur rev ${rev} (${dec.decision_id})\n\n${md}`);
      process.exit(0);
    }
    if (d && d.revisions.at(-1)!.n > rev) { await clearWaiting(dir!); fail(3, 'newer_revision', `La révision ${d.revisions.at(-1)!.n} a été publiée entre-temps : attendre sur celle-ci.`); }
    if (process.ppid !== initialPpid || process.ppid === 1) { await clearWaiting(dir!); fail(4, 'orphaned', 'Session parente terminée : attente abandonnée.'); }
    if (timeoutMs && Date.now() - started > timeoutMs) { await clearWaiting(dir!); fail(2, 'timeout', `Aucune décision après ${values.timeout} min.`); }
    await new Promise((r) => setTimeout(r, 1500));
  }
}

if (cmd === 'merge-report') {
  const [, projectArg, branchArg] = positionals;
  const usage = 'Usage : lulelo merge-report <projet> <branche> --decision <id> --status merged|refused [--commit <sha>] [--reason <texte>]';
  if (!projectArg || !branchArg || !values.decision || !values.status) { console.error(usage); process.exit(1); }
  if (values.status !== 'merged' && values.status !== 'refused') { console.error(`--status : merged ou refused attendu\n${usage}`); process.exit(1); }
  const { Store } = await import('../server/store.ts');
  const { slugify } = await import('../shared/package.ts');
  const { saveMergeReport } = await import('../server/merge.ts');
  const project = slugify(projectArg), branch = slugify(branchArg);
  const r = project && branch
    ? await saveMergeReport(new Store(root), project, branch, {
      decision_id: values.decision, status: values.status, target: values.target, commit: values.commit, reason: values.reason, agent: values.agent,
      branch_deleted: values['branch-deleted'] || undefined, branch_kept_reason: values['branch-kept'],
    })
    : { ok: false, errors: [{ path: '$', message: 'projet ou branche invalide' }] };
  if (values.json) console.log(JSON.stringify(r, null, 2));
  else if (r.ok) console.log(`✓ Compte rendu enregistré : ${values.status} (${values.decision})`);
  else { console.error('✗ Compte rendu refusé'); for (const e of r.errors) console.error(`  ${e.path} — ${e.message}`); }
  process.exit(r.ok ? 0 : 1);
}

if (cmd) { console.error(`Commande inconnue : ${cmd}\n\n${HELP}`); process.exit(1); }

const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('Port invalide'); process.exit(1); }

const { startServer } = await import('../server/http.ts');
try {
  const reviewer = (values.reviewer ?? process.env.LULELO_REVIEWER ?? 'local-user').slice(0, 100);
  await startServer({ root, port, dev: values.dev, reviewer });
  if (values.demo) {
    const { installDemo } = await import('../server/demo.ts');
    const { Store } = await import('../server/store.ts');
    await installDemo(new Store(root));
  }
  console.log(`lulelo · http://127.0.0.1:${port}\n  revues : ${root}${values.dev ? '\n  mode dev (HMR)' : ''}`);
} catch (e) {
  const err = e as NodeJS.ErrnoException;
  if (err.code === 'EADDRINUSE') console.error(`Port ${port} déjà utilisé. Essayer --port <autre>.`);
  else console.error(err);
  process.exit(1);
}
