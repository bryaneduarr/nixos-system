#!/usr/bin/env bash
# shellcheck disable=SC2034
set -euo pipefail

script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "$script_directory/../.." && pwd)"
flake_ref="path:$repo_root"

source "$script_directory/../system-target/select-target.sh"
source "$script_directory/../system-target/steps/run-display.sh"
source "$script_directory/../system-target/steps/run-step.sh"
source "$script_directory/../system-target/steps/sudo-session.sh"
source "$script_directory/../system-target/steps/failure-summary.sh"
source "$script_directory/../system-target/steps/system-steps.sh"
source "$script_directory/../system-target/steps/tool-steps.sh"
source "$script_directory/update-pi-packages.sh"
source "$script_directory/update-antigravity-cli.sh"
source "$script_directory/describe-updates.sh"
source "$script_directory/update-sources.sh"
source "$script_directory/update-tools.sh"

select_system_target
prepare_rebuild "$@"
start_run
ask_for_sudo
print_heading Updating "$rebuild_target"
update_checkout
rebuild_system
update_tools
announce_result
