#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN="$DIR/watchroom-desktop"

if [ ! -x "$BIN" ]; then
  chmod +x "$BIN" 2>/dev/null || true
fi

export WEBKIT_DISABLE_DMABUF_RENDERER="${WEBKIT_DISABLE_DMABUF_RENDERER:-1}"

if command -v ldd >/dev/null 2>&1; then
  MISSING="$(ldd "$BIN" 2>/dev/null | awk '/not found/ { print $1 }' || true)"
  if [ -n "$MISSING" ]; then
    MSG="WatchRoom cannot start because required Linux runtime libraries are missing:\n\n$MISSING\n\nInstall them first:\n  Debian/Ubuntu: sudo apt install libwebkit2gtk-4.1-0 libgtk-3-0 libayatana-appindicator3-1\n  Fedora:        sudo dnf install webkit2gtk4.1 gtk3 libayatana-appindicator-gtk3\n  Arch:          sudo pacman -S webkit2gtk-4.1 gtk3 libayatana-appindicator"
    printf '%b\n' "$MSG" >&2
    if command -v zenity >/dev/null 2>&1; then
      zenity --error --title="WatchRoom — Missing Libraries" --text="$MSG" || true
    elif command -v kdialog >/dev/null 2>&1; then
      kdialog --error "$MSG" || true
    fi
    exit 1
  fi
fi

exec "$BIN" "$@"
