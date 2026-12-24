# shellcheck disable=SC2034,SC2154
check_tools_answer() {
  local executable
  for executable in pi ast-grep knip biome vtsls tsc; do
    if ! command -v "$executable" >/dev/null; then
      printf 'error: %s is missing\n' "$executable"
      return 1
    fi
    if ! timeout 15 "$executable" --version >/dev/null; then
      printf 'error: %s does not answer\n' "$executable"
      return 1
    fi
  done
}

update_and_check_tools() {
  local status=0
  if find_tool_installer; then
    "$tool_installer" update || status=$?
    if ((status != 0)); then
      report_progress "Bun packages could not be updated"
      return "$status"
    fi
  fi
  report_progress "checking versions"
  if ! check_tools_answer; then
    report_progress "a tool does not answer"
    return 1
  fi
  report_progress "all tools answer"
}

fingerprint_bun_tools() {
  cksum "$HOME/.bun/install/global/bun.lock" 2>/dev/null || true
}

update_tools() {
  local previous_tools
  previous_tools="$(fingerprint_bun_tools)"
  run_step Tools "Bun packages" update_and_check_tools
  if ((step_status != 0)); then
    finish_failed_run "$(explain_failure)" "The system itself is up to date. Only the tools failed."
  fi
  if [[ "$(fingerprint_bun_tools)" != "$previous_tools" ]]; then
    system_was_changed=true
  fi
}
