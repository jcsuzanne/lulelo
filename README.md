# lulelo

Espace local de revue pour le travail d'agents de code. L'agent publie un **paquet de revue** (résultat, captures, preuves, incertitudes) ; tu l'examines, tu décides, et l'agent reprend à partir d'un handoff.

Tout est local : pas de compte, pas de service distant, pas de télémétrie. Le serveur écoute uniquement sur `127.0.0.1`.

> État : **phase 1** — lecture des revues (liste, détail, révisions, preuves, artefacts). La saisie de décision et l'export du handoff arrivent en phase 3.

## Démarrer

Prérequis : Node ≥ 24 (TypeScript exécuté nativement), pnpm.

```sh
pnpm install
pnpm demo     # jeu de démonstration (examples/demo), mode dev, http://127.0.0.1:4747
pnpm dev      # tes vraies revues (~/.ai-review), mode dev
pnpm build && pnpm start   # version construite, sans Vite
```

Options : `--root <dossier>` (ou `LULELO_ROOT`), `--port <n>` (ou `LULELO_PORT`).

## Stockage

```
~/.ai-review/<projet>/<branche>/
  revisions/<n>/manifest.json     paquet publié par l'agent (révision n)
  revisions/<n>/artifacts/        captures, sorties de commandes, diffs
  decisions/<decision-id>.json    décisions du reviewer
  handoff/rev-<n>.md              prompt de reprise (phase 3)
```

`<projet>` et `<branche>` : lettres, chiffres, `.`, `_`, `-` (une branche `feature/x` devient `feature--x`). Une nouvelle révision ne remplace jamais la précédente.

## Contrat

- `schema/review-package.v1.json` — paquet publié par l'agent
- `schema/decision.v1.json` — décision du reviewer

Règles clés : un contrôle non exécuté est `not_run`, jamais `passed` ; les chemins d'artefacts sont relatifs à la révision ; une version majeure inconnue est refusée avec un message explicite. Exemple complet : `examples/demo/boutique-exemple/blog-template/`.

## Sécurité

- Artefacts confinés au dossier de la révision (`..`, chemins absolus et liens symboliques sortants refusés, vérification `realpath`).
- Types servis : png, jpg, webp, gif, txt, log, md, diff, patch, json — 15 Mo max. Aucun HTML ni SVG importé n'est rendu.
- Texte des paquets toujours échappé ; liens externes limités à `http(s)`.
- En-tête `Host` vérifié (anti DNS rebinding), CSP stricte en mode construit.

## Jeu de démonstration

`examples/demo` contient des données **fictives** : « Boutique Exemple » (Shopify, 2 révisions, une décision), « Studio Exemple » (WordPress, capture déclarée mais absente, build non lancé) et « paquet-futur » (version 2.0, refusée). Les captures sont de vraies captures de maquettes (`examples/demo-src`), marquées « maquette de démo ».
