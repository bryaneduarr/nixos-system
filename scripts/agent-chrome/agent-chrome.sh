list_instances() {
  local name port state kind
  printf '%-22s %-6s %-9s %-10s %s\n' NAME PORT STATE KIND PROFILE
  while read -r name; do
    port="$(recorded_port "$name")"
    state=stopped
    if is_responding "$port"; then
      state=running
    fi
    kind=persistent
    if is_ephemeral_instance "$name"; then
      kind=ephemeral
    fi
    printf '%-22s %-6s %-9s %-10s %s\n' "$name" "$port" "$state" "$kind" "$(profile_directory "$name")"
  done < <(list_instance_names)
}

show_instance_status() {
  local name port
  name="$(resolve_instance_name "${1:-}")"
  if [[ ! -s "$(instance_port_file "$name")" ]]; then
    echo "$name: not created"
    return 1
  fi
  port="$(recorded_port "$name")"
  if ! is_responding "$port"; then
    echo "$name: stopped (port $port reserved)"
    return 1
  fi
  echo "$name: running on 127.0.0.1:$port"
  curl -fsS "http://127.0.0.1:$port/json/version" | jq -r '"  \(.Browser)"'
}

show_instance_url() {
  echo "http://127.0.0.1:$(running_instance_port "${1:-}")"
}

open_instance_window() {
  local name url="${2:-about:blank}"
  name="$(resolve_instance_name "${1:-}")"
  ensure_display_environment
  setsid nohup "$CHROME_BINARY" "--user-data-dir=$(profile_directory "$name")" "$url" >/dev/null 2>&1 </dev/null &
}

usage() {
  cat <<'USAGE'
agent-chrome: real, headed Chrome instances for AI agents.

  agent-chrome start [NAME] [--url URL] [--background] [--clone-from SRC] [--ephemeral [--owner PID]]
  agent-chrome stop [NAME | --all] [--purge]
  agent-chrome list
  agent-chrome status [NAME]
  agent-chrome port [NAME]
  agent-chrome url [NAME]
  agent-chrome show [NAME] [URL]
  agent-chrome gc

NAME defaults to $AGENT_CHROME_INSTANCE, then "default".
--owner closes the ephemeral browser when process PID ends.
USAGE
}

command_name="${1:-help}"
shift || true
case "$command_name" in
  start) start_instance "$@" ;;
  stop) stop_instances "$@" ;;
  list) list_instances ;;
  status) show_instance_status "$@" ;;
  port) running_instance_port "$@" ;;
  url) show_instance_url "$@" ;;
  show) open_instance_window "$@" ;;
  gc) remove_dead_ephemeral_instances ;;
  run-ephemeral) run_ephemeral_instance "$@" ;;
  remove-ephemeral-state) remove_ephemeral_state "$@" ;;
  help | -h | --help) usage ;;
  *) fail "unknown command '$command_name' (try: agent-chrome help)" ;;
esac
