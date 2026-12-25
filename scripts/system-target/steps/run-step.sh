# shellcheck disable=SC2034,SC2154
start_run() {
  log_file="$HOME/.cache/nixos-system/last-run.log"
  mkdir -p "${log_file%/*}"
  exec {run_lock}>"${log_file%/*}/run.lock"
  if ! flock --nonblock "$run_lock"; then
    printf 'Another nrs or nfu is running. Nothing was changed.\n' >&2
    exit 1
  fi
  if [[ -s "$log_file" ]]; then
    mv -f "$log_file" "${log_file%/*}/previous-run.log"
  fi
  : >"$log_file"
  run_directory="$(mktemp -d "${TMPDIR:-/tmp}/nixos-system.XXXXXX")"
  progress_file="$run_directory/progress"
  step_pid=""
  step_group=""
  step_status=0
  step_must_finish=false
  stop_requested=false
  row_is_open=false
  saved_terminal=""
  terminal_width=80
  exec {never_ready}<> <(:)

  is_terminal=false
  if [[ -t 1 && "${TERM:-dumb}" != dumb ]]; then
    is_terminal=true
    trap read_terminal_width WINCH
    read_terminal_width
  fi
  if [[ -t 0 ]]; then
    saved_terminal="$(stty -g)"
  fi
  trap end_run EXIT
  trap 'request_stop 130' INT
  trap 'request_stop 129' HUP
  trap 'request_stop 143' TERM
  if [[ "$is_terminal" == true ]]; then
    printf '\n'
  fi
}

report_progress() {
  printf '%s' "$1" >"$progress_file"
}

read_progress() {
  local progress
  progress="$(<"$progress_file")"
  if [[ -n "$progress" ]]; then
    step_detail="$progress"
  fi
}

run_step() {
  local started tenths frame=0
  step_name="$1"
  step_detail="$2"
  shift 2
  step_status=0
  started="${EPOCHREALTIME//[.,]/}"
  report_progress "$step_detail"
  printf '== %s ==\n' "$step_name" >>"$log_file"
  step_log_start="$(stat -c %s "$log_file")"
  if [[ "$is_terminal" == true ]]; then
    printf '\e[?25l'
    if [[ -n "$saved_terminal" ]]; then
      stty -echo
    fi
  fi

  if [[ "$step_must_finish" == true ]]; then
    "$@" </dev/null >>"$log_file" 2>&1 {run_lock}>&- &
    step_pid=$!
  else
    set -m
    "$@" </dev/null >>"$log_file" 2>&1 {run_lock}>&- &
    step_pid=$!
    set +m
    step_group="$step_pid"
  fi

  while kill -0 "$step_pid" 2>/dev/null; do
    if [[ "$is_terminal" == true ]]; then
      read_progress
      draw_running_row "${spinner_frames:frame++%4:1}" "$(((${EPOCHREALTIME//[.,]/} - started) / 1000000))"
    fi
    keep_sudo_ready
    read -rt 0.1 -u "$never_ready" || true
  done
  wait "$step_pid" || step_status=$?
  step_pid=""
  end_step_group
  read_progress

  if ((step_status == 0)); then
    tenths=$(((${EPOCHREALTIME//[.,]/} - started + 50000) / 100000))
    print_finished_row + "$color_ok" "$step_detail  $((tenths / 10)).$((tenths % 10))s"
  else
    print_finished_row x "$color_error" "$step_detail"
  fi
  if [[ "$stop_requested" == true ]]; then
    printf '\nStopped by you. The switch had already started, so it was finished first.\n'
    exit 130
  fi
}

stop_background_work() {
  :
}

end_step_group() {
  local forced_end
  if [[ -z "$step_group" ]]; then
    return 0
  fi
  kill -TERM -- "-$step_group" 2>/dev/null || true
  if [[ -n "$step_pid" ]]; then
    { sleep 2 && kill -KILL -- "-$step_group"; } >/dev/null 2>&1 &
    forced_end=$!
    wait "$step_pid" 2>/dev/null || true
    kill -KILL "$forced_end" 2>/dev/null || true
    wait "$forced_end" 2>/dev/null || true
  fi
  kill -KILL -- "-$step_group" 2>/dev/null || true
  step_group=""
}

request_stop() {
  if [[ "$step_must_finish" == true && -n "$step_pid" ]]; then
    stop_requested=true
    report_progress "finishing the switch before stopping"
    return 0
  fi
  trap '' INT HUP TERM
  end_step_group
  if [[ "$row_is_open" == true ]]; then
    printf '\n'
  fi
  stop_background_work
  printf '\nStopped by you.\n'
  exit "$1"
}

end_run() {
  trap '' INT HUP TERM
  end_step_group
  stop_background_work
  if [[ "$is_terminal" == true ]]; then
    printf '\e[?25h'
  fi
  if [[ -n "$saved_terminal" ]]; then
    stty "$saved_terminal" 2>/dev/null || true
  fi
  rm -rf "$run_directory"
}
