# shellcheck disable=SC2034,SC2154
find_tool_installer() {
  tool_installer="$system_path/etc/profiles/per-user/$(id -un)/bin/bun-global-tools"
  [[ -x "$tool_installer" ]]
}

install_tools() {
  local count
  count="$("$tool_installer" missing | wc -l)"
  if ! "$tool_installer" install; then
    report_progress "some Bun packages could not be installed"
    return 1
  fi
  if ((count == 1)); then
    report_progress "1 Bun package installed"
  else
    report_progress "$count Bun packages installed"
  fi
}

install_missing_tools() {
  local missing
  if ! find_tool_installer; then
    return 0
  fi
  missing="$("$tool_installer" missing)"
  if [[ -z "$missing" ]]; then
    return 0
  fi
  run_step Tools "Bun packages" install_tools
  if ((step_status != 0)); then
    finish_failed_run "$(explain_failure)" "The system itself is up to date. The next nrs tries these tools again."
  fi
  system_was_changed=true
}
