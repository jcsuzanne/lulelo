#!/usr/bin/env node
// lulelo — lance l'espace de revue local.
//   lulelo [--root <dossier>] [--port 4747] [--dev]
// Racine par défaut : ~/.ai-review (ou LULELO_ROOT).

import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { startServer } from '../server/http.ts';

const { values } = parseArgs({
  options: {
    root: { type: 'string' },
    port: { type: 'string', default: process.env.LULELO_PORT ?? '4747' },
    dev: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help) {
  console.log(`lulelo — espace local de revue

  lulelo [--root <dossier>] [--port <n>] [--dev]

  --root   dossier des revues (défaut : $LULELO_ROOT ou ~/.ai-review)
  --port   port local (défaut : 4747)
  --dev    mode développement (Vite + HMR)`);
  process.exit(0);
}

const root = path.resolve(values.root ?? process.env.LULELO_ROOT ?? path.join(os.homedir(), '.ai-review'));
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('Port invalide'); process.exit(1); }

try {
  await startServer({ root, port, dev: values.dev });
  console.log(`lulelo · http://127.0.0.1:${port}\n  revues : ${root}${values.dev ? '\n  mode dev (HMR)' : ''}`);
} catch (e) {
  const err = e as NodeJS.ErrnoException;
  if (err.code === 'EADDRINUSE') console.error(`Port ${port} déjà utilisé. Essayer --port <autre>.`);
  else console.error(err);
  process.exit(1);
}
