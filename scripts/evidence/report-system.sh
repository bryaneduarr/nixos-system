#!/usr/bin/env bash
readonly RUN_LOG_LINES=30
readonly SERVICE_LOG_LINES=10
readonly MAX_ERRORS=25
readonly HARMLESS_ERROR="Ignoring duplicate name"

print_section() {
  printf '\n== %s ==\n' "$1"
}

report_last_run() {
  local log="$HOME/.cache/nixos-system/last-run.log"
  if [[ ! -s "$log" ]]; then
    printf 'No nrs or nfu run is recorded.\n'
    return 0
  fi
  printf '%s, %s\n' "$log" "$(date -r "$log" '+%F %T')"
  tail -n "$RUN_LOG_LINES" "$log"
}

report_failed_services() {
  local scope="$1" services service
  if ! services="$(systemctl "$scope" list-units --failed --plain --no-legend --no-pager 2>&1)"; then
    printf 'The %s services cannot be read: %s\n' "${scope#--}" "$services"
    return 0
  fi
  if [[ -z "$services" ]]; then
    printf 'None of the %s services failed.\n' "${scope#--}"
    return 0
  fi
  while read -r service _; do
    printf '%s (%s)\n' "$service" "${scope#--}"
    journalctl "$scope" --unit "$service" --lines "$SERVICE_LOG_LINES" --no-pager --output cat 2>&1 | sed 's/^/    /'
  done <<<"$services"
}

report_errors() {
  journalctl --boot --priority err --no-pager --quiet --no-hostname --output short 2>&1 |
    awk -v harmless="$HARMLESS_ERROR" 'index($0, harmless) == 0' |
    sed -E 's/^[A-Z][a-z]{2} [0-9 ]?[0-9] [0-9:]{8} //; s/\[[0-9]+\]:/:/' |
    sort | uniq -c | sort -rn | awk -v limit="$MAX_ERRORS" 'NR <= limit { print substr($0, 1, 200) }'
}

report_system() {
  print_section "Running system"
  readlink -f /run/current-system || printf 'No NixOS system is active.\n'
  uname -r
  print_section "Last nrs or nfu run"
  report_last_run
  print_section "Failed services"
  report_failed_services --system
  report_failed_services --user
  print_section "Errors since the last start, most frequent first"
  report_errors
}
