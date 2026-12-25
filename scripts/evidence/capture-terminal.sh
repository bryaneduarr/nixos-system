#!/usr/bin/env bash
readonly TERMINAL_COLUMNS=120
readonly TERMINAL_ROWS=36
readonly SETTLED_READS=4
readonly MAX_READS=24
readonly READ_INTERVAL_SECONDS=0.25

hidden_tmux() {
  env -u TMUX COLORTERM=truecolor tmux -L "evidence-$$" -f "$tmux_settings" "$@"
}

stop_hidden_terminal() {
  hidden_tmux kill-server 2>/dev/null || true
  rm -f "$tmux_settings"
}

wait_for_settled_screen() {
  local previous="" current="" same_reads=0 read
  for ((read = 0; read < MAX_READS; read++)); do
    current="$(hidden_tmux capture-pane -p)"
    if [[ "$(hidden_tmux display-message -p '#{pane_dead}')" == 1 ]]; then
      return 0
    fi
    if [[ "$current" == "$previous" && "$current" == *[![:space:]]* ]]; then
      same_reads=$((same_reads + 1))
    else
      same_reads=0
    fi
    if ((same_reads == SETTLED_READS)); then
      return 0
    fi
    previous="$current"
    sleep "$READ_INTERVAL_SECONDS"
  done
}

capture_terminal() {
  local base status
  base="$(new_evidence_path terminal)"
  tmux_settings="$(mktemp)"
  trap stop_hidden_terminal EXIT
  printf '%s\n' \
    'set -g default-terminal tmux-256color' \
    'set -wg remain-on-exit on' \
    'set -wg remain-on-exit-format ""' >"$tmux_settings"
  hidden_tmux new-session -d -x "$TERMINAL_COLUMNS" -y "$TERMINAL_ROWS" -- "$@"
  wait_for_settled_screen
  status="$(hidden_tmux display-message -p '#{?pane_dead,ended with status #{pane_dead_status},is still running}')"
  hidden_tmux capture-pane -p >"$base.txt"
  hidden_tmux capture-pane -ep | terminal-picture "$base.png"
  printf '%s\n%s\nThe command %s.\n' "$base.txt" "$base.png" "$status"
}
