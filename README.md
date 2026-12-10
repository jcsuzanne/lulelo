# lulelo

Espace local de revue pour le travail d'agents de code. L'agent publie un **paquet de revue** (résultat, captures, preuves, incertitudes) ; tu l'examines, tu décides, et l'agent reprend à partir d'un handoff.

Tout est local : pas de compte, pas de service distant, pas de télémétrie. Le serveur écoute uniquement sur `127.0.0.1`.

> État : **MVP (phases 1–4) + boucle automatique** — revue, import/publication, décisions, handoff, skills Claude Code `/lulelo` et `/publish-review`. Prise en main : [`docs/TUTO.md`](docs/TUTO.md).

## Installation

**Guide complet, prérequis compris : [`docs/INSTALL.md`](docs/INSTALL.md)** (à donner à toute nouvelle personne).

Prérequis : macOS (Linux probable), Node ≥ 24, pnpm, git, Claude Code. Pour les captures : Orca ou Google Chrome.

```sh
git clone https://github.com/jcsuzanne/lulelo.git && cd lulelo
./scripts/install.sh      # prérequis, dépendances, interface, commande ~/.local/bin/lulelo, skills Claude Code
lulelo doctor             # vérifie tout et dit quoi corriger
```

Mise à jour : `git pull && ./scripts/install.sh`, puis nouvelle session Claude Code. Serveur : `lulelo up` / `lulelo down`.

## Usage courant : `/lulelo <tâche>`

Dans une session Claude Code ouverte sur le projet (arbre propre, `pnpm dev` lancé pour les captures) :

```
/lulelo réduire l'espacement du header sur mobile
```

L'agent enchaîne seul : `lulelo up` (serveur en arrière-plan) → branche de tâche → travail → commit local `(rev 1)` → contrôles réels + captures Orca → publication → onglet lulelo ouvert dans Orca → **attente de ta décision** (`lulelo wait` en tâche de fond). Tu décides dans lulelo ; l'agent est réveillé, applique les demandes, committe `(rev 2)`, republie et attend de nouveau. À l'approbation, il propose le merge sans l'exécuter ; avec **Approuver et merger**, il fait lui-même l'avance rapide locale de la branche cible (garde-fous, compte rendu affiché dans lulelo). Rien n'est jamais poussé.

`/lulelo` sans argument : publie ou reprend la revue de la branche courante.

## Démarrer

```sh
pnpm install
pnpm demo     # démo dans un dossier temporaire, mode dev, http://127.0.0.1:4747
pnpm dev      # tes vraies revues (~/.ai-review), mode dev
pnpm build && pnpm start   # version construite, sans Vite
pnpm test     # tests ciblés : contrat, sécurité des chemins, publication
```

Options : `--root <dossier>` (ou `LULELO_ROOT`), `--port <n>` (ou `LULELO_PORT`), `--reviewer <nom>` (ou `LULELO_REVIEWER`, défaut `local-user`), `--demo`.

Dans l'interface : **Importer** (dossier de paquet ou `manifest.json` seul) et **Démo** (ajoute des revues fictives dans la racine courante, retirables en un clic : seuls les projets marqués `.lulelo-demo` sont supprimés).

## Publier un paquet (agents)

```sh
lulelo status <projet> <branche> --json   # prochaine révision, review_id, dernière décision + handoff
lulelo publish <dossier>                  # dossier contenant manifest.json + artifacts/
lulelo publish <dossier> --json           # résultat structuré, code de sortie 0/1
lulelo wait <projet> <branche> --json     # bloque jusqu'à la décision sur la dernière révision, renvoie le handoff
lulelo up                                 # serveur en arrière-plan s'il ne tourne pas (journal : <racine>/.lulelo.log)
```

Avec Claude Code, la skill `/publish-review` (`skill/publish-review/SKILL.md`) fait tout le parcours : contrôles réellement lancés, captures Orca, paquet hors du dépôt, publication, puis reprise depuis un handoff. Tout autre agent peut produire le même paquet : le contrat JSON est l'interface.

Le paquet est validé, placé dans `<racine>/<projet>/<branche>/revisions/<n>/` (projet = `project.root_label` ou `project.name`, branche = `source.branch`, en minuscules, `/` → `--`), et seuls les artefacts référencés et de type admis sont copiés. Une révision existante n'est jamais remplacée : le message indique le numéro suivant.

## Stockage

```
~/.ai-review/<projet>/<branche>/
  revisions/<n>/manifest.json     paquet publié par l'agent (révision n)
  revisions/<n>/artifacts/        captures, sorties de commandes, diffs
  decisions/<decision-id>.json    décisions du reviewer
  handoff/<decision-id>.md        prompt de reprise pour l'agent
  agent/waiting.json              agent en attente (pid vérifié vivant, sinon ignoré)
  agent/delivered/<decision-id>.json  accusé de réception écrit par `lulelo wait`
```

`<projet>` et `<branche>` : lettres, chiffres, `.`, `_`, `-` (une branche `feature/x` devient `feature--x`). Une nouvelle révision ne remplace jamais la précédente.

## Boucle de reprise

1. L'agent publie la révision *n* (`lulelo publish`).
2. Dans lulelo, chaque **point signalé** (incertitude de l'agent, preuve non réussie, demande précédente en rev 2+) porte ses boutons sur place : **OK** / **Confirmer**, **Demander une modif** / **Rouvrir**, **Répondre** (question de l'agent). Le panneau de droite (bas de page sur écran étroit) montre la progression « À traiter n/N » et le bouton qui en découle : *N points à traiter* (va au premier), *Envoyer N demandes* ou *Approuver* (option merger dans `<cible>`). « Approuver quand même » liste les points ignorés, inscrits dans la décision. Demandes libres : 💬+ sur une capture, une preuve ou un fichier, ou « Demande générale ». **Refuser** exige une raison. Le brouillon survit au rechargement.
3. lulelo écrit `decisions/decision-NNN.json` (demandes `fb-NNN`, numérotées sur toute la revue) et `handoff/decision-NNN.md`.
4. Transmission :
   - **Agent en attente** (`lulelo wait`, badge « Agent en attente de ta décision ») : il reçoit la décision dès l'enregistrement et écrit un accusé → « Reçu par l'agent ».
   - Sinon : **Copier le prompt de reprise** et le coller à l'agent. L'état reste « prêt à transmettre » jusqu'à un accusé ou une révision suivante (« Repris »). lulelo n'affiche jamais « reçu » par supposition.
5. L'agent publie la révision *n+1* avec `changes_since_previous` et `feedback_responses` ; lulelo affiche ce qui est résolu, ouvert ou décliné.

Une décision ne porte que sur la dernière révision valide. lulelo ne touche jamais au dépôt : « Approuver et merger » est une demande faite à l'agent, qui vérifie les garde-fous (commit approuvé = tête de branche, arbre propre, avance rapide possible), fait l'avance rapide locale, supprime la branche locale si la case est cochée (par défaut, `git branch -d`, seulement après un merge réussi) et rapporte le résultat (`lulelo merge-report`) : la revue passe en **Mergée** ou affiche la raison du refus. Jamais de push ni de déploiement.

## Contrat

- `schema/review-package.v1.json` — paquet publié par l'agent
- `schema/decision.v1.json` — décision du reviewer

Règles clés : un contrôle non exécuté est `not_run`, jamais `passed` ; les chemins d'artefacts sont relatifs à la révision ; une version majeure inconnue est refusée avec un message explicite. Exemple complet : `examples/demo/boutique-exemple/blog-template/`.

## Sécurité

- Artefacts confinés au dossier de la révision (`..`, chemins absolus et liens symboliques sortants refusés, vérification `realpath`).
- Types servis : png, jpg, webp, gif, txt, log, md, diff, patch, json — 15 Mo max. Aucun HTML ni SVG importé n'est rendu.
- Texte des paquets toujours échappé ; liens externes limités à `http(s)`.
- En-tête `Host` vérifié (anti DNS rebinding), CSP stricte en mode construit.
- Écritures (`POST`) : `Origin` de lulelo et `content-type: application/json` obligatoires.

## Jeu de démonstration

`examples/demo` contient des données **fictives** : « Boutique Exemple » (Shopify, 2 révisions, une décision), « Studio Exemple » (WordPress, capture déclarée mais absente, build non lancé) et « paquet-futur » (version 2.0, refusée). Les captures sont de vraies captures de maquettes (`examples/demo-src`), marquées « maquette de démo ».
