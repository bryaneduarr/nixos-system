# shellcheck disable=SC2154
export BUN_INSTALL="$HOME/.bun"
readonly bun_global_directory="$BUN_INSTALL/install/global"
readonly bun_download_directory="$BUN_INSTALL/install/downloads"
readonly unused_variant="file:./unused-variant"

finish_even_when_stopped() {
  (
    trap '' INT HUP TERM
    set -m
    "$@" &
    wait "$!"
  )
}

label_unused_variants() {
  local cpu=x64 needs_musl=false needs_baseline=false
  if [[ "$(uname -m)" == aarch64 ]]; then
    cpu=arm64
  elif ! grep -qw avx2 /proc/cpuinfo; then
    needs_baseline=true
  fi
  if compgen -G "/lib/ld-musl-*" >/dev/null; then
    needs_musl=true
  fi
  bun -p 'JSON.stringify(require(process.argv[1]))' "$bun_download_directory/bun.lock" |
    jq -c --arg cpu "$cpu" --argjson needs_musl "$needs_musl" --argjson needs_baseline "$needs_baseline" \
      -f "$unused_variants_filter"
}

override_variants() {
  jq --arg unused "$unused_variant" --argjson labels "$1" '
    .overrides = (.overrides // {}
      | with_entries(select(.value != $unused or $labels[.key] != false))
      | ($labels | with_entries(select(.value) | .value = $unused)) + .)
    | if .overrides == {} then del(.overrides) else . end
  ' "$2" >"$2.new"
  mv "$2.new" "$2"
}

write_unused_variant() {
  mkdir -p "$1/unused-variant"
  printf '{ "name": "unused-variant", "version": "1.0.0" }\n' >"$1/unused-variant/package.json"
}

download_packages() {
  rm -rf "$bun_download_directory"
  write_unused_variant "$bun_download_directory"
  jq --arg unused "$unused_variant" '{ overrides: (.overrides // {} | with_entries(select(.value != $unused))) }' \
    "$bun_global_directory/package.json" >"$bun_download_directory/package.json" &&
    bun add --cwd "$bun_download_directory" --lockfile-only "$@" &&
    variant_labels="$(label_unused_variants)" &&
    override_variants "$variant_labels" "$bun_download_directory/package.json" &&
    bun install --cwd "$bun_download_directory" --ignore-scripts
}

replace_packages() {
  local link target status=0
  local -A commands=()
  for link in "$BUN_INSTALL"/bin/*; do
    commands["$link"]="$(readlink "$link" || true)"
  done
  override_variants "$variant_labels" "$bun_global_directory/package.json"
  bun add --global "$@" || status=$?
  for link in "${!commands[@]}"; do
    target="${commands[$link]}"
    if [[ -n "$target" && "$(readlink "$link" || true)" != "$target" && -e "$BUN_INSTALL/bin/$target" ]]; then
      ln -sfn "$target" "$link"
    fi
  done
  return "$status"
}

install_global_packages() (
  variant_labels=""
  packages=("$@")
  if [[ "$1" == --trust ]]; then
    packages=("${@:2}")
  fi
  trap 'rm -rf "$bun_download_directory"' EXIT
  write_unused_variant "$bun_global_directory"
  if [[ ! -s "$bun_global_directory/package.json" ]]; then
    printf '{}\n' >"$bun_global_directory/package.json"
  fi
  download_packages "${packages[@]}" && finish_even_when_stopped replace_packages "$@"
)
