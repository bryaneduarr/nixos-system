readonly CLOSE_LIMIT_SECONDS=10
readonly CLIENT_LIMIT_SECONDS=30
readonly LIST_PAGES_REQUESTS='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_pages","arguments":{}}}'

export AGENT_CHROME_INSTANCE=ephemeral
export XDG_STATE_HOME="$HOME/.local/state"
work_directory="$(mktemp -d)"

report_failure() {
  echo "FAILED: $*" >&2
  journalctl --user --no-pager --lines=60 >&2
  exit 1
}

wait_until() {
  local limit="$1" deadline
  shift
  deadline=$((SECONDS + limit))
  until "$@"; do
    ((SECONDS < deadline)) || return 1
    sleep 0.1
  done
}

browser_is_running() {
  pgrep --full "user-data-dir=$XDG_RUNTIME_DIR/agent-chrome/tmp-" >/dev/null
}

nothing_is_left() {
  local -a files
  shopt -s nullglob
  files=("$XDG_RUNTIME_DIR"/agent-chrome/tmp-* "$XDG_STATE_HOME"/agent-chrome/tmp-*)
  shopt -u nullglob
  ((${#files[@]} == 0)) && ! browser_is_running
}

start_agent() {
  local name="$1" display="$2"
  mkfifo "$work_directory/$name.input"
  WAYLAND_DISPLAY="$display" systemd-run --user --scope --quiet --collect --unit="$name" \
    agent-chrome-mcp <>"$work_directory/$name.input" >"$work_directory/$name.output" 2>"$work_directory/$name.errors" &
  agent_process_id=$!
}

browser_answered() {
  grep --quiet '"id":2' "$work_directory/$1.output"
}

end_agent() {
  case "$1" in
    terminated) kill -TERM "$agent_process_id" ;;
    killed) kill -KILL "$agent_process_id" ;;
    everything-killed) systemctl --user kill --signal=KILL "$2.scope" ;;
    *) report_failure "unknown way to end an agent: $1" ;;
  esac
}

check_agent_end() {
  local moment="$1" ending="$2" name="$1-$2" started_at
  start_agent "$name" with-monitor
  if [[ "$moment" == during-start ]]; then
    wait_until "$CLIENT_LIMIT_SECONDS" browser_is_running || report_failure "$name: no browser appeared"
  else
    printf '%s\n' "$LIST_PAGES_REQUESTS" >"$work_directory/$name.input"
    wait_until "$CLIENT_LIMIT_SECONDS" browser_answered "$name" || report_failure "$name: the browser did not answer"
  fi
  started_at="$SECONDS"
  end_agent "$ending" "$name"
  wait "$agent_process_id" 2>/dev/null || true
  wait_until "$CLOSE_LIMIT_SECONDS" nothing_is_left || report_failure "$name: something was left behind"
  echo "passed: $name, clean after $((SECONDS - started_at)) s"
}

check_start_without_monitor() {
  local name=without-monitor started_at="$SECONDS"
  start_agent "$name" without-monitor
  if wait "$agent_process_id"; then
    report_failure "$name: the start did not fail"
  fi
  ((SECONDS - started_at < CLIENT_LIMIT_SECONDS)) || report_failure "$name: failed too late"
  grep --quiet 'did not open its port' "$work_directory/$name.errors" || report_failure "$name: no clear error"
  wait_until "$CLOSE_LIMIT_SECONDS" nothing_is_left || report_failure "$name: something was left behind"
  echo "passed: $name, reported after $((SECONDS - started_at)) s"
}

systemctl --user set-environment NIXOS_OZONE_WL=1 XDG_SESSION_TYPE=wayland
wait_until "$CLIENT_LIMIT_SECONDS" test -S "$XDG_RUNTIME_DIR/with-monitor" || report_failure "no compositor"
wait_until "$CLIENT_LIMIT_SECONDS" test -S "$XDG_RUNTIME_DIR/without-monitor" || report_failure "no compositor"
for moment in during-start after-start; do
  for ending in terminated killed everything-killed; do
    check_agent_end "$moment" "$ending"
  done
done
check_start_without_monitor
