#!/usr/bin/env bash

WALLPAPER_DIR="$HOME/wallpapers"
CACHE_FILE="$HOME/.cache/matugen/last-wallpaper"

log() {
  mkdir -p "$HOME/.cache/matugen"
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >>"$LOG_FILE"
}

find_wallpapers() {
  find "$WALLPAPER_DIR" -maxdepth 1 -type f \( -iname "*.jpg" -o -iname "*.jpeg" -o -iname "*.png" -o -iname "*.gif" -o -iname "*.webp" \) 2>/dev/null
}

remember_wallpaper() {
  mkdir -p "$(dirname "$CACHE_FILE")"
  echo "$1" >"$CACHE_FILE"
}
