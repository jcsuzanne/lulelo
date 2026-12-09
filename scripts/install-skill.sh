#!/bin/sh
# Installe (ou met à jour) les skills Claude Code de lulelo (/lulelo, /publish-review) dans ~/.claude/skills.
# Copie plutôt que lien : /Volumes/DEV peut ne pas être monté à l'ouverture d'une session.
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)/skill"
BASE="${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}"
for d in "$SRC"/*/; do
  name="$(basename "$d")"
  mkdir -p "$BASE/$name"
  cp "$d/SKILL.md" "$BASE/$name/SKILL.md"
  echo "Skill installée : $BASE/$name/SKILL.md"
done
echo "Ouvrir une nouvelle session Claude Code pour les voir (/lulelo, /publish-review)."
