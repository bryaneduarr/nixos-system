readonly EPHEMERAL_STOP_SECONDS=5
readonly REMOVE_ATTEMPTS=20
readonly REMOVE_INTERVAL=0.1
readonly -a EPHEMERAL_ENVIRONMENT=(
  DISPLAY WAYLAND_DISPLAY XAUTHORITY DBUS_SESSION_BUS_ADDRESS XDG_RUNTIME_DIR
  XDG_CONFIG_HOME XDG_DATA_HOME XDG_STATE_HOME
)

ephemeral_unit() {
  echo "agent-chrome-$1.service"
}

is_ephemeral_unit_active() {
  systemctl --user --quiet is-active "$(ephemeral_unit "$1")"
}

stop_ephemeral_unit() {
  systemctl --user stop "$(ephemeral_unit "$1")"
}

start_ephemeral_instance() {
  local name="$1" owner_process_id="$2" clone_source="$3" show_window="$4" url="$5"
  local program unit variable
  local -a environment=()
  program="$(readlink -f "$0")"
  unit="$(ephemeral_unit "$name")"
  ensure_display_environment
  for variable in "${EPHEMERAL_ENVIRONMENT[@]}"; do
    if [[ -v "$variable" ]]; then
      environment+=("--setenv=$variable")
    fi
  done
  systemd-run --user --quiet --collect --service-type=exec --expand-environment=no \
    --unit="$unit" \
    --property="TimeoutStopSec=$EPHEMERAL_STOP_SECONDS" \
    --property="ExecStopPost=$program remove-ephemeral-state $name" \
    "${environment[@]}" \
    "$program" run-ephemeral "$name" "$owner_process_id" "$clone_source" "$show_window" "$url"

  while ((SECONDS < START_LIMIT_SECONDS)) && is_ephemeral_unit_active "$name"; do
    if [[ -s "$(instance_port_file "$name")" ]] && is_responding "$(recorded_port "$name")"; then
      recorded_port "$name"
      return
    fi
    sleep "$START_POLL_INTERVAL"
  done
  stop_ephemeral_unit "$name" 2>/dev/null || true
  fail "Chrome did not open its port, so it was closed. $START_FAILURE_HINT Log: journalctl --user --unit $unit"
}

run_ephemeral_instance() {
  local name="$1" owner_process_id="$2" clone_source="$3" show_window="$4" url="$5" port
  local -a arguments
  if [[ -n "$owner_process_id" ]]; then
    {
      waitpid --exited "$owner_process_id"
      systemctl --user --no-block stop "$(ephemeral_unit "$name")"
    } &
  fi
  mkdir -p "$EPHEMERAL_DIR"
  chmod 700 "$EPHEMERAL_DIR"
  touch "$(instance_marker_file "$name")"
  port="$(available_instance_port "$name")"
  prepare_profile "$name" "$clone_source"
  mapfile -t arguments < <(chrome_arguments "$name" "$port" "$show_window" "$url")
  exec "$CHROME_BINARY" "${arguments[@]}"
}

remove_ephemeral_state() {
  local name="$1" attempt
  rm -f "$STATE_DIR/$name".{port,ephemeral,log}
  for ((attempt = 0; attempt < REMOVE_ATTEMPTS; attempt++)); do
    if rm -rf "${EPHEMERAL_DIR:?}/$name"; then
      return
    fi
    sleep "$REMOVE_INTERVAL"
  done
  fail "could not delete $EPHEMERAL_DIR/$name"
}

remove_dead_ephemeral_instances() {
  local name
  while read -r name; do
    if is_ephemeral_instance "$name" && ! is_ephemeral_unit_active "$name" && ! is_responding "$(recorded_port "$name")"; then
      remove_ephemeral_state "$name"
      notify "removed dead ephemeral '$name'"
    fi
  done < <(list_instance_names)
}
