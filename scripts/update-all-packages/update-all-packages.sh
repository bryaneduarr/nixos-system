#!/usr/bin/env bash
# shellcheck disable=SC2034
set -euo pipefail

script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "$script_directory/../.." && pwd)"
unused_variants_filter="$repo_root/packages/bun/unused-variants.jq"

source "$script_directory/../system-target/select-target.sh"
source "$script_directory/../system-target/steps/run-display.sh"
source "$script_directory/../system-target/steps/run-step.sh"
source "$script_directory/../system-target/steps/sudo-session.sh"
source "$script_directory/../system-target/steps/failure-summary.sh"
source "$script_directory/../system-target/steps/system-steps.sh"
source "$script_directory/../system-target/steps/tool-steps.sh"
source "$script_directory/find-updates/installed-packages.sh"
source "$script_directory/find-updates/newest-versions.sh"
source "$script_directory/find-updates/find-updates.sh"
source "$script_directory/apply-updates/run-jobs.sh"
source "$script_directory/apply-updates/checkout-copies.sh"
source "$script_directory/apply-updates/update-antigravity.sh"
source "$script_directory/apply-updates/update-pins.sh"
source "$script_directory/apply-updates/update-tools.sh"
source "$script_directory/apply-updates/background-tools.sh"
source "$script_directory/apply-updates/update-checkout.sh"
source "$repo_root/packages/bun/install-global-packages.sh"

read_packages() {
  step_log_start=0
  set +e
  (
    set -e
    if (($# > 0)); then
      select_installed_packages "$@" 3>&2 2>>"$log_file"
    fi
    find_updates 2>>"$log_file"
  )
  step_status=$?
  set -e
  if [[ -e "$run_directory/unknown-names" ]]; then
    exit "$step_status"
  fi
  if ((step_status != 0)); then
    finish_failed_run "$(explain_failure)" "Nothing was changed."
  fi
}

update_everything() {
  ask_for_sudo
  print_heading Updating "$rebuild_target"
  start_tool_updates
  update_checkout
  rebuild_system || use_running_system
  update_tools
}

update_selected() {
  local pins
  read_packages "$@"
  sed -i 's/\theld$/\tnewer/' "$run_directory/packages"
  pins="$(newer_groups "${checkout_groups[@]}")"
  if [[ -n "$pins" ]]; then
    ask_for_sudo
  fi
  print_heading Updating "$*"
  if [[ -n "$(newer_groups "${tool_groups[@]}")" ]]; then
    start_tool_updates
  fi
  if [[ -n "$pins" || -z "$tools_group" ]]; then
    update_checkout
  fi
  if [[ -n "$(describe_updates "${checkout_groups[@]}")" ]]; then
    rebuild_system || use_running_system
  fi
  update_tools
}

select_system_target
names=()
while (($# > 0)) && [[ "$1" != -* ]]; do
  names+=("$1")
  shift
done
is_full_run=false
if [[ "${1:-}" == --list ]]; then
  start_run
  read_packages
  print_packages
  exit
fi
prepare_rebuild "$@"
start_run
failures_file="$run_directory/failures"
touch "$run_directory"/{failures,tool-failures,updated}
if ((${#names[@]} == 0)); then
  is_full_run=true
  update_everything
else
  update_selected "${names[@]}"
fi
announce_updates
