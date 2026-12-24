#!/usr/bin/env bash
set -euo pipefail

audit_program="$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/rule-audit.ts"

if command -v bun >/dev/null; then
  exec bun "$audit_program" "$@"
fi
exec nix run nixpkgs#bun -- "$audit_program" "$@"
