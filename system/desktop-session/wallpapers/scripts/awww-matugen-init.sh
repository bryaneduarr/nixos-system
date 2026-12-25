#!/usr/bin/env bash
set -uo pipefail

# shellcheck source=system/desktop-session/wallpapers/scripts/wallpaper-files.sh
source "$(dirname "${BASH_SOURCE[0]}")/wallpaper-files.sh"

LOG_FILE="$HOME/.cache/matugen/init.log"
STATE_FILE="$HOME/.cache/matugen/init-state"

log "=== awww-matugen-init start ==="
log "WAYLAND_DISPLAY=$WAYLAND_DISPLAY"

WALLPAPER=""
if [ -f "$CACHE_FILE" ]; then
  WALLPAPER=$(cat "$CACHE_FILE")
fi

if [ ! -f "${WALLPAPER:-}" ]; then
  mkdir -p "$WALLPAPER_DIR"
  WALLPAPER=$(find_wallpapers | shuf -n 1)
fi

if [ -z "${WALLPAPER:-}" ] || [ ! -f "${WALLPAPER:-}" ]; then
  log "No wallpaper, applying theme without an image"
  desktop-theme apply >>"$LOG_FILE" 2>&1 &
  exit 0
fi

log "Pinging awww daemon..."
WALLPAPER_STATE="not set, the daemon did not answer"
for i in $(seq 1 200); do
  if timeout 2 awww img "$WALLPAPER" 2>/dev/null; then
    WALLPAPER_STATE="set after ~$((i * 50))ms"
    break
  fi
  sleep 0.05
done
log "Wallpaper $WALLPAPER_STATE: $WALLPAPER"

remember_wallpaper "$WALLPAPER"

desktop-theme apply "$WALLPAPER" >>"$LOG_FILE" 2>&1 &

echo "init_done=yes" >"$STATE_FILE"
echo "last_wallpaper=$WALLPAPER" >>"$STATE_FILE"
date +%s >"$HOME/.cache/matugen/init-timestamp"
log "=== awww-matugen-init complete ==="
