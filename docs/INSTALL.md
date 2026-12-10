# Installer lulelo sur ta machine

lulelo est un espace de revue **local** pour le travail d'un agent de code (Claude Code). Tu donnes une tâche à l'agent avec `/lulelo <tâche>`. Il travaille sur une branche, publie une revue (résultat, captures, contrôles lancés, doutes), puis attend ta décision dans lulelo et reprend seul jusqu'à ce que tu approuves.

Tout reste sur ta machine : pas de compte, pas de serveur distant, pas de télémétrie. L'interface n'écoute que sur `127.0.0.1`.

Durée : 10 minutes d'installation, puis 20 minutes pour une première tâche.

---

## 1. Prérequis

À vérifier **avant** de commencer. Les commandes entre parenthèses affichent la version installée.

| | Requis | Vérifier | Installer |
|---|---|---|---|
| Système | **macOS** (testé). Linux devrait marcher. Windows : non testé, passer par WSL. | | |
| Node.js | **24 ou plus** | `node -v` | [nodejs.org](https://nodejs.org) (version LTS), `brew install node`, ou `nvm install 24` |
| pnpm | 9 ou plus | `pnpm -v` | `corepack enable pnpm` (fourni avec Node), sinon `npm i -g pnpm` |
| git | toute version récente | `git --version` | Xcode Command Line Tools : `xcode-select --install` |
| Claude Code | installé **et connecté** à ton compte | `claude --version` | [claude.com/claude-code](https://claude.com/claude-code), puis lancer `claude` une fois pour se connecter |
| Accès au dépôt | invitation au dépôt GitHub privé `jcsuzanne/lulelo` (accepter l'e-mail de GitHub) | `git ls-remote https://github.com/jcsuzanne/lulelo` | `gh auth login`, ou une clé SSH ajoutée à GitHub |
| Port | `4747` libre en local | | sinon choisir un autre port (voir Dépannage) |

**Pour les captures d'écran** (fortement conseillé, sinon les revues n'ont pas d'images) :

- **Google Chrome** installé suffit. L'agent lance Chrome en arrière-plan, sans fenêtre, pour photographier la page.
- **Orca**, si tu l'utilises, donne de meilleures captures, notamment l'émulation mobile.

**Pour tes projets** :

- Un projet versionné avec git, l'arbre de travail propre (`git status` vide) quand tu lances une tâche.
- L'aperçu local du projet lancé (par exemple `pnpm dev`, aperçu Shopify sur `127.0.0.1:9292`, site LocalWP…) : l'agent photographie ce qui est servi.

## 2. Récupérer lulelo

Choisis un dossier où le garder : il doit rester en place, la commande `lulelo` pointe dessus.

```sh
cd ~/Developer            # ou tout autre dossier
git clone https://github.com/jcsuzanne/lulelo.git
cd lulelo
```

## 3. Installer

```sh
./scripts/install.sh
```

Le script :

1. vérifie les prérequis et s'arrête avec un message clair s'il en manque un ;
2. installe les dépendances et construit l'interface ;
3. crée la commande `lulelo` (lien dans `~/.local/bin`) ;
4. installe les skills Claude Code `/lulelo` et `/publish-review` dans `~/.claude/skills`.

Il ne modifie **pas** ta configuration de shell. S'il affiche « `~/.local/bin` n'est pas dans le PATH », ajoute la ligne qu'il indique à `~/.zshrc`, puis ouvre un nouveau terminal :

```sh
export PATH="$HOME/.local/bin:$PATH"
```

## 4. Vérifier

```sh
lulelo doctor
```

Chaque ligne est ✓ (bon), ! (facultatif ou normal) ou ✗ (à corriger), avec la commande qui corrige. « Serveur arrêté » est normal à ce stade.

## 5. Découvrir avec la démo (5 min)

```sh
lulelo up
```

Ouvre <http://127.0.0.1:4747>. Clique sur **Démo** : trois revues fictives apparaissent. Promène-toi :

- la liste à gauche, rangée par projet ;
- une revue : résultat, captures, points « À examiner », preuves ;
- le panneau de droite : **À traiter n/N**. Chaque point a ses boutons sur place (**OK**, **Demander une modif**, **Répondre**). Le bouton principal s'adapte à tes réponses.

Puis **Retirer la démo**. Rien de tout ça ne touche tes projets.

## 6. Première vraie tâche (20 min)

1. Dans ton projet : `git status` propre, aperçu local lancé.
2. Ouvre une **nouvelle** session Claude Code dans le dossier du projet (les skills sont chargées à l'ouverture) :
   ```sh
   cd ~/chemin/vers/mon-projet
   claude
   ```
3. Donne une petite tâche réelle :
   ```
   /lulelo réduire l'espacement entre les cartes produit sur mobile
   ```
4. L'agent enchaîne seul :
   1. démarre lulelo ;
   2. crée une branche ;
   3. fait le travail ;
   4. fait **un commit local** ;
   5. lance les contrôles ;
   6. prend les captures ;
   7. publie la revue ;
   8. l'ouvre dans ton navigateur ;
   9. attend ta décision.
5. Dans lulelo, traite chaque point, puis :
   - **Envoyer les demandes** : l'agent corrige, publie la révision suivante et attend de nouveau. La page se met à jour toute seule.
   - **Approuver** : c'est fini. Coche « Merger dans main » si tu veux que l'agent avance `main` en local. Tu peux aussi le demander après coup avec **Demander le merge…**.
   - **Refuser la révision** : l'agent s'arrête et te demande la suite.

**Ce que l'agent ne fait jamais** :
- pousser (`push`) ;
- déployer ;
- réécrire l'historique ;
- merger sans ta demande dans lulelo.

Le merge demandé est une avance rapide locale, avec garde-fous.

`/lulelo` sans texte, sur une branche déjà travaillée : publie la revue, ou reprend la dernière décision (par exemple après avoir fermé la session).

## 7. Tes retours

Note au fil de l'eau, puis envoie :

- les moments où tu ne savais pas quoi faire, ou où l'interface t'a surpris ;
- les questions inutiles de l'agent, ou celles qu'il aurait dû poser ;
- les captures fausses ou manquantes ;
- ce qui t'a fait gagner du temps, et ce qui t'en a fait perdre ;
- le résultat de `lulelo doctor` si quelque chose coince.

## Mettre à jour

```sh
cd <dossier lulelo>
git pull
./scripts/install.sh
```

Puis ouvre une nouvelle session Claude Code (pour recharger les skills). Si lulelo tournait : `lulelo down` (l'agent le relancera, ou `lulelo up`).

## Désinstaller

```sh
lulelo down                                                # arrêter le serveur
rm ~/.local/bin/lulelo
rm -r ~/.claude/skills/lulelo ~/.claude/skills/publish-review
rm -r <dossier lulelo>
rm -r ~/.ai-review                                         # tes revues : seulement si tu n'en veux plus
```

Tes projets ne sont pas touchés. Seules restent les branches de tâche créées par l'agent : `git branch` pour les voir.

## Dépannage

| Symptôme | Solution |
|---|---|
| `lulelo: command not found` | `~/.local/bin` absent du PATH : voir l'étape 3, puis nouveau terminal |
| `/lulelo` inconnu dans Claude Code | session ouverte avant l'installation : en ouvrir une nouvelle. Sinon `lulelo doctor` |
| `node` trop ancien | installer Node 24+ ; avec nvm : `nvm install 24 && nvm alias default 24` |
| « Port 4747 déjà utilisé » | un lulelo tourne déjà (ouvre simplement l'adresse) ; ou autre port : `export LULELO_PORT=4848` dans `~/.zshrc` |
| L'interface ne s'ouvre pas | `lulelo up` affiche l'erreur ; journal : `~/.ai-review/.lulelo.log` |
| L'agent s'arrête au début | arbre de travail non propre : il montre `git status` et attend ta consigne |
| Pas de captures dans la revue | aperçu local pas lancé, ou ni Chrome ni Orca : l'agent le signale en point « à examiner » |
| « Agent en attente » n'apparaît pas | la session Claude Code a été fermée : tape `/lulelo` dans une nouvelle session sur la branche |
| Autre chose | `lulelo doctor`, et envoie sa sortie |

## Où sont les données

```
~/.ai-review/<projet>/<branche>/    revisions, décisions, handoffs (un dossier par tâche)
~/.claude/skills/lulelo/            skill /lulelo
~/.local/bin/lulelo                 commande (lien vers le dossier lulelo)
```

Les paquets de revue ne contiennent que ce que l'agent y met : captures, sorties de commandes, extraits de diff. La skill lui interdit d'y mettre secrets, fichiers `.env` ou fichiers hors du projet. Ces données restent sur ton disque.
