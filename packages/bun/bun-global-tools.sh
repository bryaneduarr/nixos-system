# shellcheck disable=SC2154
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
    if [[ ! -f "$bun_global_directory/node_modules/$(package_name "$package")/package.json" ]]; then
      printf '%s\n' "$package"
    fi
  done
}

list_missing_trusted() {
  local package
  list_missing "$@"
  for package in "$@"; do
    if [[ -z "$(list_missing "$package")" ]] &&
      ! jq -e --arg name "$(package_name "$package")" '.trustedDependencies // [] | index($name)' \
        "$bun_global_directory/package.json" >/dev/null 2>&1; then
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
  mapfile -t missing_trusted < <(list_missing_trusted "${TRUSTED_GLOBAL_PACKAGES[@]}")
  for package in "${missing[@]}"; do
    install_global_packages "$package" || status=$?
  done
  for package in "${missing_trusted[@]}"; do
    install_global_packages --trust "$package" || status=$?
  done
  return "$status"
}

case "${1:-}" in
  missing)
    list_missing "${GLOBAL_PACKAGES[@]}"
    list_missing_trusted "${TRUSTED_GLOBAL_PACKAGES[@]}"
    ;;
  install)
    wait_for_maintenance_lock
    install_missing
    ;;
  *)
    printf 'Usage: bun-global-tools missing|install\n' >&2
    exit 2
    ;;
esac
