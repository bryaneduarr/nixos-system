readonly CHROME_BINARY="${AGENT_CHROME_BIN:?AGENT_CHROME_BIN is not set}"
readonly START_LIMIT_SECONDS=20
readonly START_FAILURE_HINT="Without a connected monitor, Chrome never finishes starting."
readonly START_POLL_INTERVAL=0.15
readonly -a CHROME_BASE_FLAGS=(
  --remote-debugging-address=127.0.0.1
  --no-first-run
  --no-default-browser-check
  --disable-search-engine-choice-screen
  --password-store=basic
  --ozone-platform-hint=auto
)

readonly -a CLONE_EXCLUDES=(
  'Singleton*' 'Cache/' 'Code Cache/' 'GPUCache/' 'GrShaderCache/' 'ShaderCache/'
  'DawnGraphiteCache/' 'DawnWebGPUCache/' 'Crashpad/' 'BrowserMetrics*'
  'Service Worker/CacheStorage/'
)

ensure_display_environment() {
  local wayland_socket
  export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
  if [[ -z "${WAYLAND_DISPLAY:-}" ]]; then
    wayland_socket="$(find "$XDG_RUNTIME_DIR" -maxdepth 1 -name 'wayland-[0-9]*' ! -name '*.lock' ! -name '*.sock' -printf '%f\n' | sort | sed -n 1p)"
    if [[ -n "$wayland_socket" ]]; then
      export WAYLAND_DISPLAY="$wayland_socket"
    fi
  fi
  export DISPLAY="${DISPLAY:-:0}"
  if [[ -z "${DBUS_SESSION_BUS_ADDRESS:-}" && -S "$XDG_RUNTIME_DIR/bus" ]]; then
    export DBUS_SESSION_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
  fi
}

clone_profile() {
  local source_directory="$1" target_directory="$2" pattern
  local -a rsync_arguments=(-a)
  for pattern in "${CLONE_EXCLUDES[@]}"; do
    rsync_arguments+=("--exclude=$pattern")
  done
  mkdir -p "$target_directory"
  rsync "${rsync_arguments[@]}" "$source_directory/" "$target_directory/"
}

available_instance_port() {
  local port
  port="$(instance_port "$1")"
  if port_in_use "$port"; then
    fail "port $port is taken by another program (delete $(instance_port_file "$1") to reallocate)"
  fi
  echo "$port"
}

prepare_profile() {
  local name="$1" clone_source="$2" profile
  profile="$(profile_directory "$name")"
  if [[ -n "$clone_source" && -e "$profile/Default" ]]; then
    notify "profile already exists, not cloning over it"
  elif [[ -n "$clone_source" ]]; then
    notify "cloning profile '$clone_source' into '$name'"
    clone_profile "$(profile_directory "$clone_source")" "$profile"
  fi
  mkdir -p "$profile"
  chmod 700 "$profile"
}

chrome_arguments() {
  local name="$1" port="$2" show_window="$3" url="$4"
  printf '%s\n' \
    "--user-data-dir=$(profile_directory "$name")" \
    "--remote-debugging-port=$port" \
    "--class=agent-chrome-$name" \
    "${CHROME_BASE_FLAGS[@]}"
  if [[ "$show_window" == false ]]; then
    echo --no-startup-window
  fi
  if [[ -n "$url" ]]; then
    echo "$url"
  elif [[ "$show_window" == true ]]; then
    echo about:blank
  fi
}

start_persistent_instance() {
  local name="$1" clone_source="$2" show_window="$3" url="$4" port process_id
  local -a arguments
  port="$(available_instance_port "$name")"
  prepare_profile "$name" "$clone_source"
  mapfile -t arguments < <(chrome_arguments "$name" "$port" "$show_window" "$url")
  ensure_display_environment
  setsid nohup "$CHROME_BINARY" "${arguments[@]}" >"$STATE_DIR/$name.log" 2>&1 </dev/null &
  process_id=$!
  while ((SECONDS < START_LIMIT_SECONDS)); do
    if is_responding "$port"; then
      echo "$port"
      return
    fi
    sleep "$START_POLL_INTERVAL"
  done
  terminate_process "$process_id"
  fail "Chrome did not open port $port, so it was closed. $START_FAILURE_HINT Log: $STATE_DIR/$name.log"
}

start_instance() {
  local name="" url="" show_window=true ephemeral=false clone_source="" owner_process_id=""
  while (($#)); do
    case "$1" in
      --url)
        url="$2"
        shift 2
        ;;
      --background)
        show_window=false
        shift
        ;;
      --ephemeral)
        ephemeral=true
        shift
        ;;
      --owner)
        owner_process_id="$2"
        shift 2
        ;;
      --clone-from)
        clone_source="$2"
        shift 2
        ;;
      -*) fail "unknown option $1" ;;
      *)
        name="$1"
        shift
        ;;
    esac
  done
  name="$(resolve_instance_name "$name")"
  if [[ -n "$owner_process_id" && "$ephemeral" == false ]]; then
    fail "--owner needs --ephemeral"
  fi
  if [[ -n "$clone_source" ]]; then
    validate_instance_name "$clone_source"
    [[ -d "$(profile_directory "$clone_source")" ]] || fail "no profile '$clone_source' to clone"
  fi
  mkdir -p "$STATE_DIR" "$PROFILES_DIR"
  chmod 700 "$STATE_DIR" "$PROFILES_DIR"

  if [[ -s "$(instance_port_file "$name")" ]] && is_responding "$(recorded_port "$name")"; then
    recorded_port "$name"
  elif [[ "$ephemeral" == true ]]; then
    start_ephemeral_instance "$name" "$owner_process_id" "$clone_source" "$show_window" "$url"
  else
    start_persistent_instance "$name" "$clone_source" "$show_window" "$url"
  fi
}
