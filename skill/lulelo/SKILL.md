---
name: lulelo
description: "Prend une tâche de dev et la mène en boucle de revue lulelo sans commande manuelle : crée la branche, fait le travail, committe, publie la revue (captures + contrôles réels), attend la décision prise dans lulelo et reprend seul jusqu'à l'approbation. À utiliser quand l'utilisateur tape /lulelo <tâche>, ou /lulelo seul pour publier/reprendre la revue de la branche courante."
argument-hint: "<tâche à réaliser>  (vide = publier ou reprendre la branche courante)"
---

# /lulelo — tâche en boucle de revue

Tâche demandée : **$ARGUMENTS**

L'utilisateur ne veut taper aucune commande : tu enchaînes tout. Il intervient seulement dans lulelo (décision) ou pour répondre à une vraie question.

Références :
- Paquet, contrôles, captures, manifeste : skill `publish-review` (`~/.claude/skills/publish-review/SKILL.md`), section A. Ses **règles absolues** s'appliquent ici.
- Outil : commande `lulelo` (sinon `node __LULELO_DIR__/bin/lulelo.ts`).

Règles propres à /lulelo :
- Une branche par tâche, **dans le dossier courant** (pas de worktree, sauf si la tâche le demande explicitement : l'aperçu local sert le dossier courant, les captures seraient fausses ailleurs).
- **Un commit local par révision** sur la branche de tâche. Jamais de push, merge, rebase de main, ni suppression de branche.
- Commits : messages normaux, aucune mention de Claude ni trailer `Co-Authored-By`.
- `git add` seulement les fichiers que tu as modifiés pour la tâche (jamais `git add -A`, jamais `.env` ni secrets).

## 0. Démarrage (sans demander)

```sh
lulelo up                                    # lance le serveur s'il ne tourne pas
git status --porcelain                       # doit être vide
git rev-parse --abbrev-ref HEAD
basename "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"   # projet
pgrep -fl "vite|shopify theme dev" ; curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:9292/   # aperçu ?
```

- `lulelo up` échoue (« Interface non construite ») → `cd __LULELO_DIR__ && pnpm build`, puis relancer.
- Arbre de travail **non propre** → t'arrêter, montrer `git status --short`, demander quoi faire (ne rien stasher ni committer d'autorité).
- Pas d'aperçu local → le dire en **une ligne** à l'utilisateur (« lance `pnpm dev` pour que j'aie des captures ») et continuer ; recontrôler au moment des captures.

## 1. Choisir le mode

- **`$ARGUMENTS` non vide** → nouvelle tâche :
  - Sur la branche par défaut (`main`, `master`, `develop`) : `BASE=<cette branche>`, créer `git switch -c <slug>` ; slug court en kebab-case tiré de la tâche (ex. `header-mobile-espacement`), suffixe `-2` s'il existe déjà.
  - Sur une autre branche : demander en une question « continuer sur `<branche>` ou partir de main ? » (seule question autorisée ici).
- **`$ARGUMENTS` vide** → branche courante : `lulelo status <projet> <branche> --json`.
  - Décision en attente de traitement (`latest_decision` sur `latest_revision`, `changes_requested`) → étape 5 (reprise).
  - `latest_decision` `approved` avec `merge` et sans `merge_report` (merge demandé dans lulelo, y compris après coup) → étape 5b, avec la branche et le commit approuvé indiqués dans le handoff (`latest_decision.handoff`).
  - Pas de revue, travail présent (commits vs main ou modifs) → étapes 3–4 (publier).
  - Revue publiée sans décision → étape 4b (attendre).
  - Sinon → demander la tâche.

Note `BASE` et le commit de départ (`git rev-parse --short HEAD`) : ils servent aux diffs.

## 2. Faire la tâche

Travaille comme d'habitude (CLAUDE.md du projet, conventions, vérifications visuelles). Si un choix bloquant n'est pas tranchable, pose la question **avant** de publier ; sinon fais le choix raisonnable et inscris-le en `uncertainties`.

## 3. Committer la révision

```sh
git add <fichiers de la tâche>
git commit -m "<titre court de la tâche> (rev <n>)"
```

Rien à committer (tâche sans changement) → ne pas publier, expliquer.

## 4. Publier

Suivre `publish-review` A (status → paquet en `$TMPDIR/lulelo-pkg/…` → contrôles réels → captures (Orca, sinon Chrome headless) → diffs `git diff $BASE...HEAD` → manifest → `lulelo publish --json`).
- `source.commit` = commit de la révision. `source.base` = `BASE` (cible proposée par « Approuver et merger »).
- Révision > 1 : `changes_since_previous` (diff du commit de la rev précédente à HEAD) + `feedback_responses` (une par `fb-…`).

Après succès, **rev 1 seulement** : ouvrir la revue : dans Orca si `orca` existe (`orca tab create --url "http://127.0.0.1:4747/#/r/<projet>/<branche>" --json`), sinon `open "http://127.0.0.1:4747/#/r/<projet>/<branche>"` (navigateur par défaut) ; les révisions suivantes s'affichent d'elles-mêmes dans l'onglet ouvert.

### 4b. Attendre la décision (automatique)

Lancer en **tâche de fond** (Bash `run_in_background: true`) :

```sh
lulelo wait <projet> <branche> --revision <n> --agent "Claude Code" --json
```

Puis rendre la main avec un message court :
> Rev <n> publiée dans lulelo (lien). Prouvé : … / Non vérifié : … — Décide dans lulelo, je reprends automatiquement.

Ne jamais dire que la revue est approuvée. Ne pas sonder l'attente : la fin de la tâche de fond te réveille.
Si l'utilisateur écrit dans le chat avant de décider, réponds-lui ; l'attente continue.

## 5. Reprendre quand la décision arrive

Lire la sortie JSON de `lulelo wait` (`decision`, `decision_id`, `feedback_ids`, `merge`, `handoff_markdown`, `next_revision`) :

- `changes_requested` → appliquer chaque `fb-…` du handoff (et les demandes encore ouvertes), puis étapes 3 → 4 → 4b avec `revision = next_revision`. Une demande que tu refuses ou ne peux pas faire : `declined` / `open` argumenté, pas de silence. Points validés par le reviewer : ne pas les redemander ; `reverify` seulement si tes corrections les touchent (voir `publish-review` B).
- `approved` **sans** `merge` → résumer, proposer (sans l'exécuter) `git switch <BASE> && git merge --ff-only <branche>`, puis relancer l'attente en tâche de fond pour un éventuel « Approuver et merger » sur la même révision : `lulelo wait <projet> <branche> --revision <n> --after <decision_id> --agent "Claude Code" --json`.
- `approved` **avec** `merge: { target, branch, commit, delete_branch }` → l'utilisateur t'autorise ce merge-là (et la suppression de la branche locale si `delete_branch`), rien d'autre (5b).
- `rejected` → arrêter, ne rien annuler, résumer le commentaire, demander la suite.

### 5b. Merge demandé dans lulelo

Avance rapide **locale** de `target` jusqu'à `branch`, dans le dossier du dépôt. Jamais de push, de déploiement, de commit de merge, de rebase ni de résolution de conflit. Garde-fous dans l'ordre, le premier qui échoue arrête tout :

```sh
git rev-parse <branch>                      # doit commencer par merge.commit (commit approuvé) ; sinon : commit non relu
git status --porcelain                      # doit être vide
git merge-base --is-ancestor <target> <branch>   # sinon : <target> a avancé, pas d'avance rapide possible
```

Merge :
- branche courante = `target` → `git merge --ff-only <branch>` ;
- sinon → `git fetch . <branch>:<target>` (avance `target` sans changer de branche : un serveur de dev en cours sert toujours les mêmes fichiers). Si `target` est extraite dans un autre worktree, y lancer `git merge --ff-only <branch>`.

Si `delete_branch` et **seulement si le merge a réussi** : supprimer la branche locale.
- Branche courante = `branch` → `git switch <target>` d'abord (même commit après l'avance rapide : aucun fichier ne change).
- `git branch -d <branch>` — jamais `-D` : git refuse si elle n'est pas intégrée. Branche distante non touchée.
- Extraite dans un autre worktree, ou refus de git → la garder et donner la raison dans le compte rendu.

Puis toujours un compte rendu, affiché dans lulelo :

```sh
lulelo merge-report <projet> <branche> --decision <decision_id> --status merged --commit "$(git rev-parse --short <target>)" [--branch-deleted | --branch-kept "<raison>"] --agent "Claude Code" --json
lulelo merge-report <projet> <branche> --decision <decision_id> --status refused --reason "<garde-fou non respecté, en clair>" --agent "Claude Code" --json
```

Ensuite : résumer (cible, commit, branche supprimée ou non, rien de poussé). Proposer `git push` et le déploiement sans les lancer. Refus → dire lequel des garde-fous a échoué et comment le lever.

Codes de sortie de `lulelo wait` : 2 délai dépassé · 3 révision plus récente publiée · 4 session parente terminée → le signaler et relancer l'attente sur la bonne révision si pertinent (jamais en boucle aveugle).
