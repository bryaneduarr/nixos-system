# shellcheck disable=SC2034,SC2154
readonly -a tool_groups=(bun t3code neovim mason tmux)

wait_for_bun_lock() {
  mkdir -p "$HOME/.cache"
  exec {bun_lock}>"$HOME/.cache/bun-maintenance.lock"
  flock "$bun_lock"
}

add_bun_packages() {
  BUN_INSTALL="$HOME/.bun" bun add --global "$@"
}

update_bun() {
  local link target
  local -a packages
  local -A commands=()
  mapfile -t packages < <(newer_packages bun | awk -F '\t' '{ print $2 "@" $4 }')
  wait_for_bun_lock
  for link in "$HOME"/.bun/bin/*; do
    commands["$link"]="$(readlink "$link" || true)"
  done
  update_together add_bun_packages "${packages[@]}"
  for link in "${!commands[@]}"; do
    target="${commands[$link]}"
    if [[ -n "$target" && "$(readlink "$link" || true)" != "$target" && -e "$HOME/.bun/bin/$target" ]]; then
      ln -sfn "$target" "$link"
    fi
  done
}

update_t3code() {
  local name version channel
  while IFS=$'\t' read -r _ name _ version _; do
    channel=stable
    if [[ "$version" =~ -(nightly|preview)\. ]]; then
      channel="${BASH_REMATCH[1]}"
    fi
    case "$name" in
      t3code-app)
        T3CODE_CHANNEL="$channel" T3CODE_VERSION="$version" \
          try_update "$name" bash "$t3code_installer" --update-desktop &
        ;;
      t3code-cli) try_update "$name" "$t3_command" update --channel "$channel" "$version" </dev/null & ;;
    esac
  done < <(newer_packages t3code)
  wait
}

update_neovim() {
  local failures="$run_directory/neovim-failures"
  NFU_PACKAGES="$run_directory/newer-neovim-packages"
  export NFU_PACKAGES
  newer_packages neovim mason >"$NFU_PACKAGES"
  run_neovim_script update "$failures" 1500
  cat "$failures" >>"$run_directory/failures"
}

update_tmux() {
  local name plugin
  while IFS=$'\t' read -r _ name _; do
    for plugin in "$HOME/.config/tmux/plugins/$name" "$HOME/.tmux/plugins/$name"; do
      if [[ -e "$plugin/.git" ]]; then
        try_update "$name" git -C "$plugin" pull --ff-only --recurse-submodules
      fi
    done
  done < <(newer_packages tmux)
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

finish_tool_group() {
  record_updated_packages "$1"
  if [[ "$1" == neovim ]]; then
    record_updated_packages mason
  fi
}

apply_tool_updates() {
  local failures_before
  local -a groups
  failures_before="$(wc -l <"$run_directory/failures")"
  if [[ "$is_full_run" == true ]] && find_tool_installer; then
    report_progress "missing Bun packages"
    "$tool_installer" install || record_failure "Bun packages" "some could not be installed"
  fi
  mapfile -t groups < <(newer_groups "${tool_groups[@]}" | sed 's/^mason$/neovim/' | uniq)
  if ((${#groups[@]} > 0)); then
    report_progress "$(newer_packages "${tool_groups[@]}" | wc -l) updates"
    run_jobs finish_tool_group "${groups[@]}"
  fi
  if [[ "$is_full_run" == true ]]; then
    check_tools_answer
  fi
  finish_progress "$(describe_updates "${tool_groups[@]}")" "all tools answer" "$failures_before"
}

update_tools() {
  if [[ "$is_full_run" == true || -n "$(newer_groups "${tool_groups[@]}")" ]]; then
    run_step Tools "checking tools" apply_tool_updates
    report_crashed_step Tools
  fi
}
