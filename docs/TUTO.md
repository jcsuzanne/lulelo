# Prise en main de lulelo — `/lulelo` sur louis-roque

But : donner une vraie tâche à Claude Code et ne plus taper qu'**une** commande. L'agent crée la branche, travaille, committe, publie la revue, puis attend ta décision dans lulelo et reprend seul.

Rien n'est poussé, mergé ni déployé. Les revues vivent dans `~/.ai-review/`, hors du dépôt.

---

## 0. Une fois (déjà fait)

```sh
cd /Volumes/DEV/APPOS/lulelo && pnpm build && pnpm skill:install
```

Ouvre une **nouvelle session Claude Code** après toute mise à jour des skills.

## 1. Préparer (1 min)

Dans louis-roque :

1. `git status` propre, sur `main`.
2. `pnpm dev` lancé (aperçu `127.0.0.1:9292`) : sans lui, pas de captures.

lulelo n'a plus besoin d'un terminal : l'agent le lance en arrière-plan (`lulelo up`).

## 2. Donner la tâche (1 ligne)

Nouvelle session Claude Code dans louis-roque :

```
/lulelo <la tâche, comme tu la donnerais d'habitude>
```

L'agent enchaîne seul :

1. démarre lulelo s'il ne tourne pas ;
2. crée la branche de tâche (ex. `header-mobile-espacement`) ;
3. fait le travail ;
4. commit local `… (rev 1)` ;
5. contrôles réels (pas de `pnpm build` pendant le dev → « non exécuté »), captures Orca mobile + desktop ;
6. publie et **ouvre la revue dans un onglet Orca** ;
7. se met en attente de ta décision.

Seule question possible : si tu n'es pas sur `main` (« continuer sur cette branche ou partir de main ? »).

## 3. Décider dans lulelo

L'en-tête affiche **Agent en attente de ta décision** (sablier aussi dans la liste).

- Chaque point signalé (incertitude, preuve non réussie, demande précédente) a ses boutons sur place : **OK**, **Demander une modif**, **Répondre** si c'est une question.
- Le panneau de droite compte « À traiter n/N » ; un clic sur un point t'y emmène.
- Le bouton s'adapte : *N points à traiter* → *Envoyer N demandes* ou *Approuver* (case « Merger dans main »).
- 💬+ sur une capture / preuve / fichier, ou « Demande générale » → demande libre. « Refuser la révision… » en bas du panneau.

Le bloc Reprise passe à **Reçu par l'agent** en quelques secondes. Pas de copier-coller.

## 4. La boucle tourne seule

- **Modifications demandées** → l'agent applique chaque `fb-…`, commit `(rev 2)`, republie, attend de nouveau. L'onglet lulelo se met à jour tout seul (rev 2, bandeau « Depuis rev 1 » avec la réponse à chaque demande).
- **Approuvé** → l'agent résume et **propose** `git switch main && git merge --ff-only <branche>`. Il reste à l'écoute : **Demander le merge…** (panneau de droite ou bloc Décision) ajoute le merge à cette approbation, sans réexaminer les points. Même bouton pour redemander un merge refusé.
- **Approuvé et merger** → l'agent vérifie que la branche n'a pas bougé depuis la revue, que l'arbre est propre et que `main` peut avancer sans commit de merge, puis avance `main` localement et, si « puis supprimer <branche> » est coché (par défaut), supprime la branche locale avec `git branch -d`. Le panneau de décision affiche « Mergé dans main · <commit> » et le sort de la branche (statut **Mergée** dans la liste) ou la raison du refus. Rien n'est poussé ni déployé.
- **Refusé** → il s'arrête et te demande la suite.

Tu peux lui parler dans le chat pendant l'attente : il répond, l'attente continue.

## 5. Variantes

- `/lulelo` sans texte sur une branche déjà travaillée : publie la revue, ou reprend la dernière décision.
- Session Claude fermée pendant l'attente : la revue n'affiche plus « Agent en attente ». Rouvre une session sur la branche et tape `/lulelo` : il reprend la décision déjà prise.
- Secours manuel inchangé : **Copier le prompt de reprise**.

## À noter pendant le test

- Les moments où l'agent t'a posé une question inutile, ou aurait dû en poser une.
- La qualité des captures (bonne page ? bon état ?).
- Le temps entre ta décision et « Reçu par l'agent ».
- Le nom de branche, les messages de commit : à ton goût ?
- Ce qui manque encore pour lancer **plusieurs tâches en parallèle**.

## Dépannage

| Symptôme | Cause / solution |
|---|---|
| `/lulelo` inconnu | session ouverte avant l'installation → nouvelle session |
| `lulelo: command not found` | `ln -s /Volumes/DEV/APPOS/lulelo/bin/lulelo.ts ~/.local/bin/lulelo` |
| « Interface non construite » | `cd /Volumes/DEV/APPOS/lulelo && pnpm build` |
| lulelo ne démarre pas | journal `~/.ai-review/.lulelo.log` ; port pris → `LULELO_PORT=4748` |
| L'agent s'arrête au début | arbre de travail non propre : il montre `git status`, à toi de dire quoi faire |
| Pas de captures | `pnpm dev` / 9292 pas lancé → incertitude « rendu non capturé » |
| « Agent en attente » ne s'affiche pas | l'attente a échoué ou la session est fermée → `/lulelo` dans la session |
| Arrêter lulelo | `pkill -f "lulelo.ts"` |
