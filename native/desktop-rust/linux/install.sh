#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
APP_DIR="${HOME}/.local/share/applications"
ICON_DIR="${HOME}/.local/share/icons/hicolor/256x256/apps"

mkdir -p "$BIN_DIR" "$APP_DIR" "$ICON_DIR"
install -m 755 "$DIR/watchroom-desktop" "$BIN_DIR/watchroom-desktop"
install -m 644 "$DIR/watchroom.png" "$ICON_DIR/watchroom.png"
sed "s|^Exec=.*|Exec=$BIN_DIR/watchroom-desktop|g" "$DIR/WatchRoom.desktop" > "$APP_DIR/WatchRoom.desktop"
chmod 644 "$APP_DIR/WatchRoom.desktop"

command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APP_DIR" || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "${HOME}/.local/share/icons/hicolor" || true

echo "WatchRoom installed! Launch it from your application menu or run: $BIN_DIR/watchroom-desktop"
