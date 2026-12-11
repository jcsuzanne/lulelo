---
name: publish-review
description: "Publie le travail terminé sur une branche comme paquet de revue lulelo (résultat, captures, contrôles réellement exécutés, incertitudes), ou reprend une revue à partir d'un handoff lulelo et publie la révision suivante. À utiliser quand l'utilisateur tape /publish-review, demande de « publier la revue », « envoyer dans lulelo », colle un texte qui commence par « # Reprise lulelo », ou demande de « reprendre la revue »."
---

# Publier une revue lulelo

lulelo est l'espace local de revue de l'utilisateur. Tu y publies un **paquet** qui décrit honnêtement ce que tu as livré ; l'utilisateur décide (approuver, demander des modifications, refuser) et te renvoie un **handoff**.

- Outil : `__LULELO_DIR__` · commande `lulelo` (sinon `node __LULELO_DIR__/bin/lulelo.ts`)
- Contrat : `__LULELO_DIR__/schema/review-package.v1.json` (exemple complet : `examples/demo/boutique-exemple/blog-template/revisions/2/manifest.json`)
- Revues : `~/.ai-review/<projet>/<branche>/`

## Règles absolues

1. **Honnêteté des preuves.** `passed` ou `failed` seulement pour une commande que tu as réellement lancée dans ce run, avec `ran_at` et sa sortie en artefact. Tout le reste est `not_run` (avec la raison en `summary`) ou `needs_review` (contrôle humain). Jamais de capture, de métrique ou d'exécution inventée.
2. **Rien d'irréversible.** Pas de merge, push, déploiement ni commit supplémentaire pour « faire passer » la revue. Publier un paquet ne modifie pas le projet.
3. **Pas de secrets.** Jamais de contenu `.env`, clés, tokens, variables d'environnement ou fichiers hors du projet dans les artefacts. Relis les sorties de commandes avant de les joindre.
4. **Le paquet vit hors du dépôt** (dossier temporaire), jamais dans le projet.
5. Ne publie que si l'utilisateur le demande (ou si les instructions du projet le prévoient).

## A. Publier une révision

### 1. Identifier la revue

```sh
git rev-parse --abbrev-ref HEAD                                  # branche
basename "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"   # projet = dossier du dépôt principal (même depuis un worktree)
git rev-parse --show-toplevel                                    # dossier de travail (worktree éventuel)
git rev-parse --short HEAD
lulelo status <projet> <branche> --json                          # next_revision, review_id, dernière décision
```

- `project.root_label` = nom du dossier du dépôt principal (ex. `odonata-v2`). `project.name` = nom lisible.
- `review_id` = celui renvoyé par `lulelo status` (ne jamais en inventer un autre pour une revue existante).
- `revision` = `next_revision`.
- `source.worktree` = chemin du worktree relatif au dépôt principal (ex. `../odonata-v2-blog`) s'il y en a un.
- `source.base` = branche de base (souvent `main`) : cible proposée par le bouton « Approuver et merger ».
- Plateforme : `shopify` si `layout/theme.liquid` + `config/settings_schema.json` ; `wordpress-timber-tailwind` si thème Timber (`views/*.twig`) ; sinon un identifiant court explicite.

Branche de base pour le diff : celle d'où part la branche (souvent `main`) ; en cas de doute, demande.

### 2. Préparer le dossier du paquet

```sh
PKG="${TMPDIR:-/tmp}/lulelo-pkg/<projet>-<branche>-rev<n>"
rm -rf "$PKG" && mkdir -p "$PKG/artifacts"
```

### 3. Contrôles automatiques (réels)

Lance seulement les scripts qui existent dans le projet (`package.json`, `shopify theme check`, lint, tests…). Pour chacun :

```sh
<commande> > "$PKG/artifacts/<id>.txt" 2>&1; echo $?     # code de sortie → passed (0) / failed
```

- Tronque les sorties longues (garde la fin, ~300 lignes) et retire tout chemin ou valeur sensible.
- **Serveur de dev en cours** (`pgrep -fl "vite|shopify theme dev"`) : ne lance pas `pnpm build` (il casse le dev sur les thèmes Vite + Shopify) → `not_run`, summary « serveur de dev en cours ».
- Commande absente ou impossible ici → `not_run` avec la raison.

### 4. Captures

Si un aperçu local tourne (Shopify `http://127.0.0.1:9292/...`, domaine LocalWP…) et qu'Orca est disponible (`orca skills get orca-cli --reference browser`) :

```sh
orca tab create --url "<url>" --json                  # garder browserPageId
orca viewport --page <id> --width 390 --height 844 --scale 2 --mobile --json
orca screenshot --page <id> --json                    # copier result.path vers $PKG/artifacts/<nom>-mobile.png
orca viewport --page <id> --width 1440 --height 900 --scale 1 --json
orca screenshot --page <id> --json                    # → <nom>-desktop.png
orca tab close --page <id>
```

Une capture par écran utile, liée à cette révision, avec `viewport` et `url`. Pas d'aperçu disponible → pas de capture, et une incertitude `high` « rendu non capturé ». Le viewport se réinitialise à chaque navigation : le refixer après `goto`.

**Sans Orca** (`command -v orca` vide) : Chrome headless, si Google Chrome est installé — vraie capture de la page servie :

```sh
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"   # Linux : google-chrome
"$CHROME" --headless=new --hide-scrollbars --window-size=390,844 --screenshot="$PKG/artifacts/<nom>-mobile.png" "<url>"
"$CHROME" --headless=new --hide-scrollbars --window-size=1440,900 --screenshot="$PKG/artifacts/<nom>-desktop.png" "<url>"
```

Largeur de fenêtre seulement (pas d'émulation tactile ni de densité 2×) : le préciser dans la légende. Sous ~500 px, Chrome headless peut garder une page plus large et rogner l'image à droite. Regarder chaque image produite (page attendue, pas rognée) avant de la déclarer ; si la capture mobile est rognée, ne pas la joindre et ajouter une incertitude « rendu mobile non capturé ».

### 5. Diffs et fichiers

```sh
git diff --name-status <base>...HEAD        # + changements non commités éventuels (git status --porcelain)
git diff <base>...HEAD -- <fichier> > "$PKG/artifacts/diffs/<nom>.diff"
```

`change.files` liste tous les fichiers (`added` / `modified` / `deleted` / `renamed`). Diff joint (`diff_ref`) seulement pour les fichiers clés, max ~10, chacun < 200 Ko.

### 6. Écrire `manifest.json`

- `change.intent` : pour qui et pourquoi, du point de vue utilisateur, en français.
- `change.summary` : ce qui a été construit, 2–3 phrases. `change.built` : éléments d'expérience livrés.
- `checks` : automatiques (`kind: automatic`) + validations humaines pertinentes (`kind: manual`, `needs_review` ou `not_run`) : rendu vs maquette Figma, clavier, Safari iOS, éditeur de thème…
- `uncertainties` : écarts au brief, choix discutables, ce que tu n'as pas pu vérifier. `known_limits` : limites assumées.
- `preview_url` si un aperçu local existe. `agent_notes` : notes techniques utiles au reviewer.
- Révision > 1 : `changes_since_previous` + `feedback_responses` (voir B).

### 7. Publier

```sh
lulelo publish "$PKG" --json
```

- Refus : lire `errors`, corriger le manifeste, republier. Ne jamais contourner un conflit de `review_id` en changeant de branche ou de projet.
- Succès : donner à l'utilisateur le lien `http://127.0.0.1:4747/#/r/<projet>/<branche>?rev=<n>` (lulelo doit tourner : `lulelo`), et résumer en 3 lignes ce qui est prouvé, ce qui ne l'est pas. Ne jamais dire que la revue est approuvée.

## B. Reprendre après une décision

Déclencheur : l'utilisateur colle un handoff (`# Reprise lulelo — …`) ou demande de reprendre la revue.

1. `lulelo status <projet> <branche> --json` → lire `latest_decision.file` et `latest_decision.handoff`.
2. Selon la décision :
   - `approved` : rien à faire. Le signaler ; ne pas merger.
   - `rejected` : arrêter cette approche, demander à l'utilisateur la suite.
   - `changes_requested` : appliquer chaque demande `fb-…` (et les « demandes précédentes encore ouvertes »).
3. Republier (section A) avec `revision` = `next_revision` et :
   - `changes_since_previous` : `{ "summary": "…", "items": ["…"] }` ;
   - `reverify` : sur une incertitude ou une preuve que le reviewer avait validée (liste « Validés » du handoff) et que tes changements touchent, `"reverify": "<raison courte>"`. Sinon, ne rien mettre : un point inchangé reste validé et ne lui est pas redemandé. Garder le même titre d'incertitude et le même `id` de preuve d'une révision à l'autre (c'est ce qui les relie).
   - `feedback_responses` : une entrée **par** `feedback_id` du handoff : `resolved` (fait et vérifié), `open` (pas fait ou partiel, dire pourquoi), `declined` (refus argumenté). Une question (`question`) reçoit une réponse dans `note`.
4. Refaire les contrôles et les captures concernés : une nouvelle révision a ses propres preuves.

Pour enchaîner sans copier-coller : après publication, `lulelo wait <projet> <branche> --revision <n> --json` en tâche de fond renvoie la décision dès qu'elle est prise (c'est ce que fait `/lulelo`).
