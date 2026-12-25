#!/usr/bin/env bash
readonly USAGE="Usage: evidence system | screen | terminal <command> [argument...]
  system    Shows the running system, the last nrs or nfu run, failed services and errors.
  screen    Takes a picture of the desktop, on WSL of the Windows desktop.
  terminal  Starts a command in a hidden terminal and saves its screen as text and as a picture.
Pictures are kept for a week in ~/.cache/nixos-system/evidence. Nothing here needs sudo."
readonly KEEP_DAYS=7

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

new_evidence_path() {
  local directory="${XDG_CACHE_HOME:-$HOME/.cache}/nixos-system/evidence"
  mkdir -p "$directory"
  chmod 700 "$directory"
  find "$directory" -type f -mtime "+$KEEP_DAYS" -delete
  printf '%s/%(%Y-%m-%d-%H%M%S)T-%s-%s' "$directory" -1 "$$" "$1"
}

case "${1:-}" in
  system) report_system ;;
  screen) capture_screen ;;
  terminal)
    shift
    if (($# == 0)); then
      printf '%s\n' "$USAGE" >&2
      exit 2
    fi
    capture_terminal "$@"
    ;;
  -h | --help) printf '%s\n' "$USAGE" ;;
  *)
    printf '%s\n' "$USAGE" >&2
    exit 2
    ;;
esac
