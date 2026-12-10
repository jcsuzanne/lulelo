#!/bin/sh
# Installe (ou met à jour) les skills Claude Code de lulelo (/lulelo, /publish-review) dans ~/.claude/skills.
# Copie plutôt que lien (le dossier de lulelo peut être sur un disque non monté à l'ouverture d'une session),
# en remplaçant __LULELO_DIR__ par l'emplacement réel de ce dépôt.
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
BASE="${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}"
for d in "$DIR"/skill/*/; do
  name="$(basename "$d")"
  mkdir -p "$BASE/$name"
  sed "s|__LULELO_DIR__|$DIR|g" "$d/SKILL.md" > "$BASE/$name/SKILL.md"
  echo "Skill installée : $BASE/$name/SKILL.md"
done
echo "Ouvrir une nouvelle session Claude Code pour les voir (/lulelo, /publish-review)."
