#!/bin/sh
# Installation de lulelo sur cette machine : prérequis, dépendances, interface, commande, skills.
# Relançable sans risque (mise à jour comprise). Ne modifie pas la configuration du shell.
set -e
DIR="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${LULELO_BIN_DIR:-$HOME/.local/bin}"
ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }
die()  { printf '  \033[31m✗\033[0m %s\n' "$1"; exit 1; }

echo "lulelo · installation depuis $DIR"
echo
echo "Prérequis"
command -v git  >/dev/null 2>&1 && ok "git $(git --version | awk '{print $3}')" || die "git introuvable"
command -v node >/dev/null 2>&1 || die "Node.js introuvable : installer Node 24 ou plus (https://nodejs.org, ou nvm / fnm / Homebrew)"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 24 ] && ok "node $(node -v)" || die "node $(node -v) trop ancien : Node 24 ou plus requis"
if command -v pnpm >/dev/null 2>&1; then ok "pnpm $(pnpm -v)"
else die "pnpm introuvable : « corepack enable pnpm » (fourni avec Node) ou « npm i -g pnpm »"; fi
command -v claude >/dev/null 2>&1 && ok "Claude Code $(claude --version 2>/dev/null | head -1)" || warn "Claude Code introuvable : l'interface marche, mais pas /lulelo (https://claude.com/claude-code)"
if command -v orca >/dev/null 2>&1; then ok "Orca (captures d'écran)"
elif [ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ] || command -v google-chrome >/dev/null 2>&1; then ok "Google Chrome (captures en headless, sans Orca)"
else warn "ni Orca ni Google Chrome : les revues n'auront pas de captures d'écran"; fi

echo
echo "Installation"
cd "$DIR"
pnpm install --frozen-lockfile >/dev/null && ok "dépendances"
pnpm -s build >/dev/null && ok "interface construite (dist/)"
mkdir -p "$BIN"
ln -sf "$DIR/bin/lulelo.ts" "$BIN/lulelo"
chmod +x "$DIR/bin/lulelo.ts"
ok "commande : $BIN/lulelo → $DIR/bin/lulelo.ts"
sh "$DIR/scripts/install-skill.sh" | sed 's/^/  /'

echo
case ":$PATH:" in
  *":$BIN:"*) ok "$BIN est dans le PATH" ;;
  *) warn "$BIN n'est pas dans le PATH. Ajouter à ~/.zshrc (ou ~/.bashrc), puis ouvrir un nouveau terminal :"
     echo "      export PATH=\"$BIN:\$PATH\"" ;;
esac
echo
echo "Vérification : lulelo doctor"
