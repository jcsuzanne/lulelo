# Prise en main de lulelo — test sur Odonata

Durée : 30 à 45 minutes. But : faire **une boucle complète** sur une vraie petite tâche d'Odonata — l'agent publie, tu examines, tu demandes une correction, l'agent reprend, tu approuves — et noter ce qui gêne.

Rien n'est mergé, poussé ni déployé par lulelo. Les revues vivent dans `~/.ai-review/`, hors du dépôt Odonata.

---

## 0. Vérifier la mise en place (2 min)

Déjà fait le 6 décembre ; à revérifier si quelque chose a bougé.

```sh
lulelo --help                                  # la commande répond
ls ~/.claude/skills/publish-review/SKILL.md    # la skill est installée
ls /Volumes/DEV/APPOS/lulelo/dist/index.html   # l'interface est construite
```

Si l'un manque :

```sh
cd /Volumes/DEV/APPOS/lulelo
pnpm install && pnpm build                     # interface
pnpm skill:install                             # skill (puis nouvelle session Claude)
ln -s /Volumes/DEV/APPOS/lulelo/bin/lulelo.ts ~/.local/bin/lulelo   # commande
```

## 1. Lancer lulelo (1 min)

Dans un terminal dédié (il reste ouvert) :

```sh
lulelo
```

→ `lulelo · http://127.0.0.1:4747`. Ouvre l'adresse dans un onglet Orca, à côté de l'aperçu Odonata. La liste est vide : c'est normal.

> Échauffement facultatif : bouton **Démo** pour explorer des revues fictives, puis **Retirer la démo**.

## 2. Préparer la tâche sur Odonata (5 min)

1. Lance le dev Odonata comme d'habitude (`pnpm dev`, aperçu sur `127.0.0.1:9292`).
2. Choisis une **petite tâche visuelle réelle** (un ajustement de block, un espacement mobile, un état vide…). Petite = la boucle reste lisible.
3. Travaille sur une branche dédiée, par exemple :
   ```sh
   git switch -c test-lulelo
   ```
   (ou un worktree `../odonata-v2-test-lulelo` si tu préfères ton workflow habituel).
4. Ouvre une **nouvelle session Claude Code** dans ce dossier (pour que la skill soit chargée) et donne la tâche normalement.

## 3. Publier la revue (5 min)

Quand l'agent a fini :

```
/publish-review
```

(ou « publie la revue »). Ce que l'agent doit faire, et que tu peux surveiller :

- `lulelo status odonata-v2 test-lulelo` → révision 1 ;
- lancer les contrôles qui existent ; **pas de `pnpm build` pendant que `pnpm dev` tourne** → il doit le marquer « non exécuté » ;
- prendre 1 à 3 captures Orca de la page concernée (mobile 390×844, desktop 1440×900) ;
- écrire le paquet dans un dossier temporaire, puis `lulelo publish` ;
- te donner le lien `http://127.0.0.1:4747/#/r/odonata-v2/test-lulelo?rev=1`.

Il ne doit **jamais** dire que la revue est approuvée.

## 4. Examiner (5–10 min)

Dans lulelo, la revue apparaît dans « À examiner » (la liste se met à jour toute seule).

1. **Résultat** : l'intention et ce qui a été construit sont-ils justes, du point de vue utilisateur ?
2. **Démonstration** : les captures correspondent-elles à ce que tu vois sur 9292 ? Clic = plein écran.
3. **À examiner** : l'agent signale-t-il ses vraies incertitudes ?
4. **Preuves** : clic sur un fichier de preuve pour lire la sortie réelle. Vérifie qu'aucun contrôle non lancé n'est marqué « Réussi ».
5. **Panneau de droite** : sommaire, commandes lancées, fichiers modifiés (icône diff).

## 5. Demander une modification (3 min)

Même si le résultat est bon, demande au moins **une** correction pour tester la reprise :

1. Clique sur l'icône 💬+ d'une capture, d'une preuve ou d'un fichier (panneau de droite, au survol) → une demande liée est créée dans **Décision**.
2. Écris la demande précisément, choisis **Requis** / **Souhaité** / **Question**.
3. Optionnel : un commentaire général.
4. **Demander des modifications**.

→ Le bloc **Reprise** apparaît : « Exporté · prêt à transmettre ». lulelo n'envoie rien tout seul.

## 6. Faire reprendre l'agent (5–10 min)

1. **Copier le prompt de reprise**.
2. Colle-le dans la session Claude Code (même branche / worktree).
3. L'agent doit : appliquer chaque demande `fb-…`, refaire contrôles et captures, publier la **révision 2** avec ce qui a changé et une réponse par demande (résolu / ouvert / décliné).

## 7. Vérifier et décider (3 min)

1. Dans lulelo (recharger si besoin) : la revue repasse « À examiner », en **rev 2**.
2. Bandeau **Depuis rev 1** : changements déclarés + réponse à chaque demande.
3. Bascule **rev 1 / rev 2** en haut à droite pour comparer les captures.
4. Dans l'historique, la décision de rev 1 indique « Repris : l'agent a publié la rev 2 ».
5. **Approuver** (une confirmation s'affiche s'il reste des contrôles non faits).

L'approbation est locale : la branche `test-lulelo` n'est ni mergée ni poussée. À toi de décider de la suite comme d'habitude.

## 8. Ranger (1 min)

- Revue de test : `~/.ai-review/odonata-v2/test-lulelo/` (à supprimer à la main si tu veux).
- Branche : `git switch main && git branch -D test-lulelo` si elle ne sert plus.
- lulelo : `Ctrl+C` dans son terminal.

---

## À noter pendant le test (pour la suite)

- Ce que tu as cherché sans le trouver, ou trouvé trop bas dans la page.
- Les preuves ou captures qui manquaient, ou qui étaient fausses.
- La précision du handoff : l'agent a-t-il tout repris sans question ?
- Le temps passé dans lulelo vs. ce que tu aurais fait sans.
- Ce qui ferait doublon avec Sheprd / Orca.

## Dépannage

| Symptôme | Cause / solution |
|---|---|
| `lulelo: command not found` | `~/.local/bin/lulelo` absent → recréer le lien (étape 0) ou `node /Volumes/DEV/APPOS/lulelo/bin/lulelo.ts` |
| « Port 4747 déjà utilisé » | un lulelo tourne déjà (ou `lulelo --port 4748`) |
| « Interface non construite » | `cd /Volumes/DEV/APPOS/lulelo && pnpm build` |
| `/publish-review` inconnu | session ouverte avant l'installation → nouvelle session Claude Code |
| La revue n'apparaît pas | l'agent a-t-il publié avec succès ? `lulelo status odonata-v2 <branche>` |
| « la révision N existe déjà » | normal : l'agent doit publier la révision suivante (`next_revision`) |
| Captures absentes | Orca ou l'aperçu 9292 n'étaient pas disponibles : l'agent doit le dire en incertitude, pas inventer |
| Theme check / build « non exécuté » | voulu si `pnpm dev` tournait |
