# shellcheck disable=SC2034,SC2154
readonly offline_detail="no internet connection"

finish_progress() {
  local updated="$1" nothing_updated="$2" failures_before="$3" failed
  failed="$(tail -n "+$((failures_before + 1))" "$run_directory/failures" | cut -f 1 | paste -sd ,)"
  if [[ -z "$failed" ]]; then
    report_progress "${updated:-$nothing_updated}"
    return 0
  fi
  report_progress "${updated:+$updated; }failed: ${failed//,/, }"
  return 1
}

report_crashed_step() {
  if ((step_status != 0)) && ! has_failures; then
    record_failure "$1" "$(explain_failure)"
  fi
}

apply_checkout_updates() {
  local nothing_updated="everything is already current"
  local -a groups
  find_updates
  record_unanswered_packages
  if has_failures && is_offline; then
    report_progress "$offline_detail"
    return 1
  fi
  mapfile -t groups < <(newer_groups "${checkout_groups[@]}")
  if ((${#groups[@]} > 0)); then
    report_progress "$(newer_packages "${checkout_groups[@]}" | wc -l) updates"
    copy_checkout "${groups[@]}"
    run_jobs save_group "${groups[@]}"
  fi
  if [[ -n "$(newer_packages "${tool_groups[@]}")" ]]; then
    nothing_updated="nothing new for the system"
  fi
  finish_progress "$(describe_updates "${checkout_groups[@]}")" "$nothing_updated" 0
}

update_checkout() {
  run_step Update "checking versions" apply_checkout_updates
  if [[ "$step_detail" == "$offline_detail" ]]; then
    finish_run "Nothing was changed. Try again when you are online."
    exit "$step_status"
  fi
  report_crashed_step Update
}

announce_updates() {
  local -a causes
  if [[ -n "$(describe_updates t3code)" ]]; then
    printf '\nT3 Code runs the new version after you reopen it, or after t3 service restart.\n'
  fi
  if grep -q $'\theld$' "$run_directory/packages"; then
    printf '\nEngram has a new major version that can change its database. Back up ~/.engram, then run nfu engram.\n'
  fi
  if [[ -s "$run_directory/updated" ]]; then
    system_was_changed=true
  fi
  mapfile -t causes < <(
    if [[ -n "$failed_cause" ]]; then
      printf '%s\n' "$failed_cause"
    fi
    sed 's/\t/: /' "$run_directory/failures"
  )
  if ((${#causes[@]} == 0)); then
    announce_result
    return 0
  fi
  step_status=1
  printf -v causes[0] '%s\nerror: ' "${causes[@]}"
  finish_failed_run "${causes[0]%$'\n'error: }" "${failed_outcome:-Everything else is up to date.}"
}
