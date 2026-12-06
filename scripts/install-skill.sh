#!/bin/sh
# Installe (ou met à jour) la skill Claude Code /publish-review dans ~/.claude/skills.
# Copie plutôt que lien : /Volumes/DEV peut ne pas être monté à l'ouverture d'une session.
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)/skill/publish-review"
DEST="${CLAUDE_SKILLS_DIR:-$HOME/.claude/skills}/publish-review"
mkdir -p "$DEST"
cp "$SRC/SKILL.md" "$DEST/SKILL.md"
echo "Skill installée : $DEST/SKILL.md"
echo "Ouvrir une nouvelle session Claude Code pour la voir (/publish-review)."
