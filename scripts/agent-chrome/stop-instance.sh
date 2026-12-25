readonly STOP_POLL_ATTEMPTS=50
readonly STOP_POLL_INTERVAL=0.1

terminate_process() {
  local process_id="$1" attempt
  kill -TERM "$process_id" 2>/dev/null || return 0
  for ((attempt = 0; attempt < STOP_POLL_ATTEMPTS; attempt++)); do
    if ! kill -0 "$process_id" 2>/dev/null; then
      return
    fi
    sleep "$STOP_POLL_INTERVAL"
  done
  kill -KILL "$process_id"
}

stop_one_instance() {
  local name="$1" purge="$2" port process_id
  if is_ephemeral_unit_active "$name"; then
    stop_ephemeral_unit "$name"
    notify "stopped '$name'"
    return
  fi
  [[ -s "$(instance_port_file "$name")" ]] || return 0
  port="$(recorded_port "$name")"
  process_id="$(browser_process_id "$name" "$port")"
  if [[ -n "$process_id" ]]; then
    terminate_process "$process_id"
    notify "stopped '$name' (port $port)"
  fi
  if is_ephemeral_instance "$name"; then
    remove_ephemeral_state "$name"
  elif [[ "$purge" == true ]]; then
    rm -rf "${PROFILES_DIR:?}/$name" "$STATE_DIR/$name".{port,log}
    notify "deleted profile '$name'"
  fi
}

stop_instances() {
  local purge=false stop_all=false name="" target
  local -a targets=()
  while (($#)); do
    case "$1" in
      --purge) purge=true ;;
      --all) stop_all=true ;;
      *) name="$1" ;;
    esac
    shift
  done
  if [[ "$stop_all" == true ]]; then
    mapfile -t targets < <(list_instance_names)
  else
    targets=("$(resolve_instance_name "$name")")
  fi
  for target in "${targets[@]}"; do
    stop_one_instance "$target" "$purge"
  done
}
