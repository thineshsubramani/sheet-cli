#!/usr/bin/env bash
# Run in a private bus and disposable headless Shell, never the desktop session.
set -euo pipefail
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
export XDG_DATA_HOME="$work/data" XDG_CONFIG_HOME="$work/config" XDG_CACHE_HOME="$work/cache"
export XDG_RUNTIME_DIR="$work/run" GSETTINGS_BACKEND=keyfile
mkdir -m 700 "$XDG_RUNTIME_DIR"
go build -o "$work/sheet-overlay" ./cmd/sheet-overlay
"$work/sheet-overlay" -backend "${1:-catalog}" install
"$work/sheet-overlay" snapshot | node tests/overlay.mjs
ext="$XDG_DATA_HOME/gnome-shell/extensions/sheet@thineshsubramani"
mv "$ext/extension.js" "$ext/sheet.js"
cp tests/gnome-smoke.js "$ext/extension.js"
export SHEET_TEST_DIR="$work"
gsettings set org.gnome.shell enabled-extensions "['sheet@thineshsubramani']"
dbus-run-session -- bash -eu -c '
  gnome-shell --wayland --headless --virtual-monitor 1280x800 >"$SHEET_TEST_DIR/log" 2>&1 &
  pid=$!
  trap "kill $pid 2>/dev/null || true; cat \"$SHEET_TEST_DIR/log\"" EXIT
  for i in {1..60}; do
    kill -0 "$pid"
    if test -e "$SHEET_TEST_DIR/reload"; then
      rm "$SHEET_TEST_DIR/reload"
      "$SHEET_TEST_DIR/sheet-overlay" -backend "$1" sync
    fi
    if test -e "$SHEET_TEST_DIR/failed"; then exit 1; fi
    if test -e "$SHEET_TEST_DIR/passed"; then exit 0; fi
    sleep 1
  done
  exit 1
' smoke "${1:-catalog}"
