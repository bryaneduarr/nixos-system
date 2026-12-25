# shellcheck disable=SC2034,SC2154
tools_group=""

finish_tool_group() {
  record_updated_packages "$1"
  if [[ "$1" == neovim ]]; then
    record_updated_packages mason
  fi
}

apply_tool_updates() {
  local -a groups
  failures_file="$run_directory/tool-failures"
  progress_file="$run_directory/tool-progress"
  trap 'printf "%s" "$?" >"$run_directory/tools-status"' EXIT
  until [[ -e "$run_directory/packages" ]]; do
    sleep 0.1
  done
  mapfile -t groups < <(newer_groups "${tool_groups[@]}" | sed 's/^mason$/neovim/' | uniq)
  if ((${#groups[@]} > 0)); then
    report_progress "$(newer_packages "${tool_groups[@]}" | wc -l) to update"
    run_jobs finish_tool_group "${groups[@]}"
  fi
}

start_tool_updates() {
  report_progress "checking tools"
  cp "$progress_file" "$run_directory/tool-progress"
  set -m
  apply_tool_updates </dev/null >"$run_directory/tools.log" 2>&1 {run_lock}>&- &
  tools_group=$!
  set +m
}

stop_background_work() {
  local group="$tools_group" attempts=0
  if [[ -z "$group" ]]; then
    return 0
  fi
  tools_group=""
  kill -TERM -- "-$group" 2>/dev/null || return 0
  wait "$group" 2>/dev/null || true
  while kill -0 -- "-$group" 2>/dev/null; do
    if ((++attempts == 5)); then
      printf '\nFinishing the files that are being replaced.\n'
    fi
    sleep 0.1
  done
}

wait_for_tool_updates() {
  local status
  until [[ -e "$run_directory/tools-status" ]]; do
    if ! kill -0 "$tools_group" 2>/dev/null && [[ ! -e "$run_directory/tools-status" ]]; then
      record_failure Tools "the update was killed before it finished"
      cat "$run_directory/tools.log"
      return 0
    fi
    cp "$run_directory/tool-progress" "$progress_file"
    sleep 0.1
  done
  cat "$run_directory/tools.log"
  status="$(<"$run_directory/tools-status")"
  if ((status != 0)); then
    record_failure Tools "$(failed_log="$run_directory/tools.log" explain_failure)"
  fi
}

check_tools_answer() {
  local executable job
  local -A checks=()
  for executable in pi ast-grep knip biome vtsls tsc; do
    timeout 15 "$executable" --version >/dev/null &
    checks[$!]="$executable"
  done
  for job in "${!checks[@]}"; do
    wait "$job" || record_failure "${checks[$job]}" "it does not answer"
  done
}

finish_tools() {
  wait_for_tool_updates
  if [[ "$is_full_run" == true ]]; then
    if find_tool_installer; then
      report_progress "missing Bun packages"
      "$tool_installer" install || record_failure "Bun packages" "some could not be installed"
    fi
    check_tools_answer
  fi
  finish_progress "$(describe_updates "${tool_groups[@]}")" "all tools answer"
}

update_tools() {
  if [[ -n "$tools_group" ]]; then
    failures_file="$run_directory/tool-failures"
    run_step Tools "checking tools" finish_tools
    tools_group=""
    report_crashed_step Tools
  fi
}
