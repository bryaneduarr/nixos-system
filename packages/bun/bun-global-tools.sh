export BUN_INSTALL="$HOME/.bun"
readonly installed_directory="$BUN_INSTALL/install/global/node_modules"

package_name() {
  local scope=""
  local name="$1"
  if [[ "$name" == @* ]]; then
    scope="@"
    name="${name#@}"
  fi
  printf '%s%s' "$scope" "${name%%@*}"
}

list_missing() {
  local package
  for package in "$@"; do
    if [[ ! -f "$installed_directory/$(package_name "$package")/package.json" ]]; then
      printf '%s\n' "$package"
    fi
  done
}

wait_for_maintenance_lock() {
  install -d -m 700 "$HOME/.cache"
  exec 9>"$HOME/.cache/bun-maintenance.lock"
  flock 9
}

install_missing() {
  local package status=0
  local -a missing missing_trusted
  mapfile -t missing < <(list_missing "${GLOBAL_PACKAGES[@]}")
  mapfile -t missing_trusted < <(list_missing "${TRUSTED_GLOBAL_PACKAGES[@]}")
  for package in "${missing[@]}"; do
    bun install -g "$package" || status=$?
  done
  for package in "${missing_trusted[@]}"; do
    bun install -g --trust "$package" || status=$?
  done
  return "$status"
}

update_all() {
  local install_status=0 update_status=0 cleanup_status=0
  install_missing || install_status=$?
  bun update --global --latest --no-cache || update_status=$?
  bun pm --global cache rm || cleanup_status=$?
  if ((update_status != 0)); then
    return "$update_status"
  fi
  if ((install_status != 0)); then
    return "$install_status"
  fi
  return "$cleanup_status"
}

case "${1:-}" in
  missing) list_missing "${GLOBAL_PACKAGES[@]}" "${TRUSTED_GLOBAL_PACKAGES[@]}" ;;
  install)
    wait_for_maintenance_lock
    install_missing
    ;;
  update)
    wait_for_maintenance_lock
    update_all
    ;;
  *)
    printf 'Usage: bun-global-tools missing|install|update\n' >&2
    exit 2
    ;;
esac
