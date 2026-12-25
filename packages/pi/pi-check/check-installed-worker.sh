#!/usr/bin/env bash
set -euo pipefail

harness="$1"
workspace="$(mktemp -d)"
trap 'rm -rf "$workspace"' EXIT

export HERDR_BIN_PATH="$workspace/herdr"
export HERDR_CALLS="$workspace/calls"

{
  printf '#!%s\n' "$BASH"
  cat <<'HERDR'
printf '%s\n' "$*" >>"$HERDR_CALLS"
cat <<'JSON'
{
  "result": {
    "tab": { "tab_id": "w1:t1", "workspace_id": "w1" },
    "pane": { "pane_id": "w1:p1", "tab_id": "w1:t1", "workspace_id": "w1" },
    "process_info": {
      "pane_id": "w1:p1",
      "shell_pid": 1,
      "foreground_processes": [{ "pid": 1, "name": "bash" }]
    }
  }
}
JSON
HERDR
} >"$HERDR_BIN_PATH"
chmod +x "$HERDR_BIN_PATH"

pid_above_kernel_limit=4194305
session="$(
  cat <<JSON
{
  "owned": true,
  "historyEver": false,
  "cleanupSafe": true,
  "processStart": "ended",
  "pid": $pid_above_kernel_limit,
  "socket": "$workspace/herdr.sock",
  "pane": "w1:p1",
  "tab": "w1:t1",
  "workspace": "w1"
}
JSON
)"

node "$harness/sessions/cleanup/run-cleanup-worker.ts" "$session"

if ! grep -qx "pane close w1:p1" "$HERDR_CALLS"; then
  echo "The installed cleanup worker started but did not close the pane." >&2
  exit 1
fi
