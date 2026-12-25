#!/usr/bin/env bash
set -euo pipefail

if (($# != 1)); then
  printf 'Usage: boot-check.sh <nixos | wsl-x86_64>\n  Starts the whole system of one target in a virtual machine and reports what fails.\n' >&2
  exit 2
fi

report="$(nix build --impure --no-link --print-build-logs --print-out-paths \
  --file "$(dirname "$(readlink -f "$0")")/boot-check.nix" --argstr target "$1")"
cat "$report"
