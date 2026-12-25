# shellcheck disable=SC2034,SC2154
system_was_changed=false
failed_cause=""
failed_outcome=""

prepare_rebuild() {
  shared_nix_arguments=("${build_limit_args[@]}")
  rebuild_arguments=("$@")
  can_split_steps=true
  while (($# > 0)); do
    case "$1" in
      --show-trace | --impure | --offline | --refresh | --fallback | --keep-going | --keep-failed | \
        --print-build-logs | -L | --verbose | -v | --accept-flake-config)
        shared_nix_arguments+=("$1")
        shift
        ;;
      --max-jobs | -j | --cores)
        shared_nix_arguments+=("${1/#-j/--max-jobs}" "${2:-}")
        shift "$(($# > 1 ? 2 : 1))"
        ;;
      *)
        can_split_steps=false
        return 0
        ;;
    esac
  done
}

rebuild_without_steps() {
  local action="$1" status=0
  local -a elevate=()
  if [[ "$action" == switch ]]; then
    elevate=(sudo)
  fi
  copy_checkout_to "$run_directory/checkout"
  "${elevate[@]}" nixos-rebuild "$action" --flake "path:$run_directory/checkout#$rebuild_target" \
    "${build_limit_args[@]}" "${rebuild_arguments[@]}" 2>&1 | tee -a "$log_file" || status=$?
  if ((status != 0)); then
    exit "$status"
  fi
  system_path="$(readlink -f /run/current-system)"
}

record_failed_rebuild() {
  failed_cause="$(explain_failure)"
  failed_outcome="$1"
  failed_status="$step_status"
}

stop_after_failed_rebuild() {
  step_status="$failed_status"
  finish_failed_run "$failed_cause" "$failed_outcome"
}

use_running_system() {
  system_path="$(readlink -f /run/current-system)"
}

list_checkout_files() {
  local file
  git -C "$repo_root" ls-files -z --cached --others --exclude-standard | sort -zu |
    while IFS= read -rd '' file; do
      if [[ -e "$repo_root/$file" || -L "$repo_root/$file" ]]; then
        printf '%s\0' "$file"
      fi
    done
}

copy_checkout_to() {
  mkdir -p "$1"
  list_checkout_files | { tar -C "$repo_root" --null --files-from=- -cf - || (($? == 1)); } | tar -C "$1" -xf -
}

read_configuration() {
  copy_checkout_to "$run_directory/checkout"
  if ! nix path-info --derivation "${shared_nix_arguments[@]}" \
    "path:$run_directory/checkout#nixosConfigurations.$rebuild_target.config.system.build.toplevel" \
    >"$run_directory/derivation"; then
    report_progress "configuration is not valid"
    return 1
  fi
  report_progress "configuration is valid"
}

check_configuration() {
  run_step Check "reading configuration" read_configuration
  if ((step_status != 0)); then
    record_failed_rebuild "Your running system was not changed."
    return 1
  fi
  system_derivation="$(<"$run_directory/derivation")"
  system_path="$(nix-store --query --outputs "$system_derivation")"
}

system_is_active() {
  [[ "$(readlink -f /run/current-system)" == "$system_path" ]]
}

system_starts_by_default() {
  [[ "$(readlink -f /nix/var/nix/profiles/system)" == "$system_path" ]]
}

follow_build() {
  local line store_path total=0 started=0 is_listing=false
  while IFS= read -r line; do
    printf '%s\n' "$line"
    case "$line" in
      *"will be built:" | *"will be fetched"*) is_listing=true ;;
      "  /nix/store/"*)
        if [[ "$is_listing" == true ]]; then
          total=$((total + 1))
        fi
        ;;
      "building '/nix/store/"* | "copying path '/nix/store/"*)
        is_listing=false
        store_path="${line#*\'}"
        started=$((started < total ? started + 1 : total))
        report_progress "$started of $total  $(package_name "${store_path%%\'*}")"
        ;;
      *) is_listing=false ;;
    esac
  done
  case "$total" in
    0) report_progress "already built" ;;
    1) report_progress "1 package" ;;
    *) report_progress "$total packages" ;;
  esac
}

build_derivation() {
  if ! nix build --verbose --print-build-logs "${shared_nix_arguments[@]}" "$@" "$system_derivation^*" 2>&1 |
    follow_build; then
    local derivation
    derivation="$(read_step_log | failed_derivation)"
    report_progress "$(package_name "${derivation:-build}") failed"
    return 1
  fi
}

build_system() {
  run_step Build "preparing" build_derivation "$@"
  if ((step_status != 0)); then
    record_failed_rebuild "Your running system was not changed."
    return 1
  fi
}

switch_system() {
  trap '' INT HUP
  if ! sudo -n "$system_path/sw/bin/nixos-rebuild" switch --store-path "$system_path"; then
    report_progress "the switch failed"
    return 1
  fi
  report_progress "$1"
}

activate_system() {
  local starting="switching to the new system" finished="new system is running" outcome
  if system_is_active; then
    starting="making this system the default at start"
    finished="this system now starts by default"
  fi
  step_must_finish=true
  run_step Activate "$starting" switch_system "$finished"
  step_must_finish=false
  if ((step_status != 0)); then
    outcome="Your running system was not changed."
    if system_is_active; then
      outcome="The new system is running, but a part of it did not start."
    fi
    record_failed_rebuild "$outcome"
    return 1
  fi
}

rebuild_system() {
  if [[ "$can_split_steps" == false ]]; then
    rebuild_without_steps switch
    system_was_changed=true
    return 0
  fi
  check_configuration || return 1
  if system_is_active && system_starts_by_default; then
    return 0
  fi
  build_system --no-link || return 1
  activate_system || return 1
  system_was_changed=true
}

announce_result() {
  if [[ "$system_was_changed" == true ]]; then
    finish_run "Done."
  else
    finish_run "Already up to date."
  fi
}
