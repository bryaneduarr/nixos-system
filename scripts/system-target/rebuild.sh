#!/usr/bin/env bash
# shellcheck disable=SC2034
set -euo pipefail

script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "$script_directory/../.." && pwd)"
flake_ref="path:$repo_root"

source "$script_directory/select-target.sh"
source "$script_directory/steps/run-display.sh"
source "$script_directory/steps/run-step.sh"
source "$script_directory/steps/sudo-session.sh"
source "$script_directory/steps/failure-summary.sh"
source "$script_directory/steps/system-steps.sh"
source "$script_directory/steps/tool-steps.sh"

build_only() {
  print_heading Building "$rebuild_target"
  if [[ "$can_split_steps" == false ]]; then
    rebuild_without_steps build
    return 0
  fi
  check_configuration || stop_after_failed_rebuild
  build_system --out-link result || stop_after_failed_rebuild
  finish_run "Done. The new system is in ./result and was not activated."
}

show_what_would_be_built() {
  print_heading Checking "$rebuild_target"
  if [[ "$can_split_steps" == false ]]; then
    rebuild_without_steps dry-build
    return 0
  fi
  check_configuration || stop_after_failed_rebuild
  build_system --dry-run || stop_after_failed_rebuild
  printf '\n'
  tail -c "+$((step_log_start + 1))" "$log_file" | grep -E '^(  /nix/store/|this |these )' || true
  finish_run "Nothing was built or activated."
}

switch_to_checkout() {
  ask_for_sudo
  print_heading Rebuilding "$rebuild_target"
  rebuild_system || stop_after_failed_rebuild
  install_missing_tools
  announce_result
}

select_system_target
rebuild_action="${1:-switch}"
case "$rebuild_action" in
  build | dry-build) shift ;;
  *) rebuild_action=switch ;;
esac
prepare_rebuild "$@"
start_run

case "$rebuild_action" in
  build) build_only ;;
  dry-build) show_what_would_be_built ;;
  switch) switch_to_checkout ;;
esac
