#!/usr/bin/env node
// lulelo — espace de revue local.
//   lulelo [--root <dossier>] [--port 4747] [--dev]      lance l'interface
//   lulelo publish <dossier-paquet> [--root] [--json]     publie un paquet (usage agent)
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
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const HELP = `lulelo — espace local de revue

  lulelo [--root <dossier>] [--port <n>] [--dev]
      Lance l'interface sur http://127.0.0.1:<port>

  lulelo publish <dossier> [--root <dossier>] [--json]
      Valide et publie un paquet (manifest.json + artefacts référencés).
      Code de sortie 0 si publié, 1 sinon. Ne remplace jamais une révision.

  lulelo status <projet> <branche> [--root <dossier>] [--json]
      État d'une revue : prochaine révision, review_id, dernière décision et son handoff.
      Projet et branche sont normalisés comme à la publication (feature/x → feature--x).

  --root   dossier des revues (défaut : $LULELO_ROOT ou ~/.ai-review)
  --port   port local (défaut : 4747)
  --dev    mode développement (Vite + HMR)
  --demo   racine temporaire (${'$'}TMPDIR/lulelo-demo) pré-remplie avec la démo
  --reviewer  nom inscrit dans les décisions (défaut : $LULELO_REVIEWER ou local-user)
  --json   sortie JSON (publish)`;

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
    latest_decision: last ? {
      decision_id: last.decision_id, decision: last.decision, revision: last.revision, created_at: last.created_at,
      file: path.join(dir!, 'decisions', `${last.decision_id}.json`),
      handoff: path.join(dir!, 'handoff', `${last.decision_id}.md`),
      feedback_ids: last.feedback.map((f) => f.id),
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
