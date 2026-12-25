#!/usr/bin/env bash
set -euo pipefail

readonly agent_files="$1"
readonly output="$2"
readonly columns=130
readonly rows=36
readonly wait_steps=150
readonly pi_status_line="think:off"
readonly shell_prompt="bash-"

workspace="$(mktemp -d /tmp/pi-live.XXXXXX)"
export HOME="$workspace/home"
export XDG_RUNTIME_DIR="$workspace/runtime"
export PATH="$agent_files/.pi/agent/npm/node_modules/.bin:$PATH"
export PI_OFFLINE=1 COLORTERM=truecolor TERM=xterm-256color
project="$workspace/project"

hidden_tmux() {
  tmux -L pi-live -f /dev/null "$@"
}

stop_everything() {
  herdr server stop >/dev/null 2>&1 || true
  hidden_tmux kill-server 2>/dev/null || true
  if [[ -n "${model_pid:-}" ]]; then
    kill "$model_pid" 2>/dev/null || true
  fi
  rm -rf "$workspace"
}
trap stop_everything EXIT

save_screen() {
  hidden_tmux capture-pane -p >"$output/$1.txt"
  hidden_tmux capture-pane -ep | terminal-picture "$output/$1.png"
}

fail() {
  printf '%s\nThe screen shows:\n' "$1" >&2
  hidden_tmux capture-pane -p >&2 || true
  printf 'The model received:\n' >&2
  tail -n 5 "$output/requests.jsonl" >&2 || true
  exit 1
}

wait_until() {
  local description="$1" step
  shift
  for ((step = 0; step < wait_steps; step++)); do
    if "$@"; then
      return 0
    fi
    sleep 0.1
  done
  fail "This never happened: $description"
}

screen_shows() {
  hidden_tmux capture-pane -p | grep --quiet --fixed-strings -- "$1"
}

screen_lost() {
  ! screen_shows "$1"
}

wait_for_text() {
  wait_until "the screen shows '$1'" screen_shows "$1"
}

model_received() {
  jq --exit-status --slurp --arg text "$1" 'any(.[]; .role == "tool" and (.text | contains($text)))' \
    "$output/requests.jsonl" >/dev/null
}

type_line() {
  hidden_tmux send-keys -l -- "$1"
  wait_for_text "${2:-$1}"
  hidden_tmux send-keys Enter
}

read_pane() {
  herdr pane list | jq --raw-output "$1"
}

pane_count_is() {
  [[ "$(read_pane '.result.panes | length')" == "$1" ]]
}

pi_is_registered() {
  [[ "$(read_pane '.result.panes[0] | "\(.agent) \(.agent_status)"')" == "pi idle" ]]
}

mkdir -p "$output" "$project" "$HOME/.pi/agent" "$HOME/.config/herdr"
mkdir -m 700 "$XDG_RUNTIME_DIR"
cp -rs --no-preserve=mode "$agent_files/.pi/agent/." "$HOME/.pi/agent/"
printf 'onboarding = false\n' >"$HOME/.config/herdr/config.toml"
printf 'seven apples\n' >"$project/note.txt"
printf 'nine pears\n' >"$project/basket.txt"

touch "$output/requests.jsonl"
bun live-session/fake-model.ts "$output/requests.jsonl" >"$workspace/port" &
model_pid=$!
wait_until "the fake model starts" test -s "$workspace/port"
jq --null-input --arg port "$(<"$workspace/port")" '{ providers: { fake: {
  baseUrl: "http://127.0.0.1:\($port)/v1", api: "openai-completions", apiKey: "none", models: [{ id: "fake" }]
} } }' >"$HOME/.pi/agent/models.json"

hidden_tmux new-session -d -x "$columns" -y "$rows" -c "$project" "env -u TMUX herdr"
wait_until "Herdr opens a pane" pane_count_is 1
herdr tab create --no-focus >/dev/null
wait_until "Herdr opens a second tab" pane_count_is 2

wait_for_text "$shell_prompt"
type_line "pi --model fake/fake"
wait_for_text "$pi_status_line"
wait_until "Pi reports itself to Herdr" pi_is_registered
save_screen 1-started

type_line "Read the note"
wait_until "the model gets the file that the read tool opened" model_received "seven apples"
type_line "Run the command"
wait_until "the model gets the output of the run tool" model_received "answer 42"
wait_for_text "answer 42"
wait_for_text "1 action"
save_screen 2-answered

type_line "Ask a helper"
wait_until "the model gets the file that the subagent read" model_received "nine pears"
wait_until "the model gets the report of the subagent" model_received "Count the fruit"
wait_for_text "nine"
save_screen 3-subagent

hidden_tmux send-keys C-z
wait_for_text "Stopped"
type_line "fg"
wait_until "Pi draws its screen again" screen_lost "Stopped"
type_line "Still there"
wait_for_text "Still there\"}]"

hidden_tmux send-keys M-i
wait_for_text "Tool calls"
wait_for_text "SUCCESS"
save_screen 4-inspector
hidden_tmux send-keys Escape
wait_until "the inspector closes" screen_lost "Tool calls"

jq --exit-status --slurp 'first.tools | contains(["search", "read", "edit", "run", "task"])' \
  "$output/requests.jsonl" >/dev/null || fail "A harness tool is missing"

type_line "/exit" "Exit Pi and safely close"
wait_until "Pi closes its own pane and only that one" pane_count_is 1
save_screen 5-exited
