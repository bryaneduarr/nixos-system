# shellcheck disable=SC2034,SC2154
readonly -a tool_groups=(bun t3code neovim mason tmux)

wait_for_bun_lock() {
  mkdir -p "$HOME/.cache"
  exec {bun_lock}>"$HOME/.cache/bun-maintenance.lock"
  flock "$bun_lock"
}

update_bun() {
  local -a packages
  mapfile -t packages < <(newer_packages bun | awk -F '\t' '{ print $2 "@" $4 }')
  wait_for_bun_lock
  update_together install_global_packages "${packages[@]}"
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
  run_neovim_script download "$failures" 900
  cat "$failures" >>"$failures_file"
  finish_even_when_stopped run_neovim_script update "$failures" 900
  cat "$failures" >>"$failures_file"
}

update_tmux_plugin() {
  git -C "$1" fetch --recurse-submodules &&
    finish_even_when_stopped git -C "$1" pull --ff-only --recurse-submodules
}

update_tmux() {
  local name plugin
  while IFS=$'\t' read -r _ name _; do
    for plugin in "$HOME/.config/tmux/plugins/$name" "$HOME/.tmux/plugins/$name"; do
      if [[ -e "$plugin/.git" ]]; then
        try_update "$name" update_tmux_plugin "$plugin"
      fi
    done
  done < <(newer_packages tmux)
}
