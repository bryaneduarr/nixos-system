# shellcheck disable=SC2034,SC2154
readonly -a checkout_groups=(inputs pi antigravity engram zsh-completions agent-chrome crawl4ai agents rule-audit)

list_group_files() {
  case "$1" in
    inputs) printf '%s\n' flake.lock ;;
    pi) printf '%s\n' packages/pi/{package.json,bun.lock,package-lock.json} ;;
    antigravity) printf '%s\n' "$antigravity_file" ;;
    engram) printf '%s\n' "$engram_file" ;;
    zsh-completions) printf '%s\n' "$zsh_completions_file" ;;
    agent-chrome) printf '%s\n' "$chrome_mcp_file" ;;
    crawl4ai) printf '%s\n' "$crawl4ai_file" ;;
    agents) printf '%s\n' scripts/agents/{package.json,bun.lock,agents-dependencies.nix} ;;
    rule-audit) printf '%s\n' scripts/rule-audit/{package.json,bun.lock,rule-audit-checks.nix} ;;
  esac
}

copy_checkout() {
  local group
  copy_checkout_to "$run_directory/before"
  mkdir "$run_directory/copies"
  for group in "$@"; do
    cp -a "$run_directory/before" "$run_directory/copies/$group"
  done
}

save_group() {
  local group="$1" copy="$run_directory/copies/$1" file
  local -a files
  mapfile -t files < <(list_group_files "$group")
  for file in "${files[@]}"; do
    if ! cmp -s "$run_directory/before/$file" "$repo_root/$file"; then
      record_failure "$group" "$file was edited during the update, so your version was kept"
      return 0
    fi
  done
  trap '' INT HUP TERM
  for file in "${files[@]}"; do
    if ! cp -p "$copy/$file" "$repo_root/$file.updated"; then
      (cd "${repo_root:?}" && rm -f "${files[@]/%/.updated}")
      record_failure "$group" "the new files could not be written"
      trap - INT HUP TERM
      return 0
    fi
  done
  for file in "${files[@]}"; do
    mv -f "$repo_root/$file.updated" "$repo_root/$file"
  done
  trap - INT HUP TERM
  record_updated_packages "$group"
}

wait_for_new_inputs() {
  if [[ -n "$inputs_job" ]]; then
    tail --pid="$inputs_job" --sleep-interval=0.1 -f /dev/null
  fi
  if [[ -f "$run_directory/new-flake.lock" ]]; then
    cp "$run_directory/new-flake.lock" "$1/flake.lock"
  fi
}

build_from_copy() {
  nix build --no-link --impure "${build_limit_args[@]}" --expr "
    let
      flake = builtins.getFlake \"path:$1\";
      system = \"$rebuild_system_architecture\";
      pkgs = import flake.inputs.nixpkgs { inherit system; config.allowUnfree = true; };
    in
    $2
  "
}

set_nix_setting() {
  sed -i -E "s|^( *$2 = \").*(\";)$|\1$3\2|" "$1"
  if [[ "$(read_nix_setting "$1" "$2")" != "$3" ]]; then
    printf 'error: %s has no %s to update\n' "${1##*/}" "$2"
    return 1
  fi
}

build_with_new_hash() {
  local copy="$1" file="$1/$2" setting="$3" package="$4" output new_hash
  set_nix_setting "$file" "$setting" "sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
  output="$(build_from_copy "$copy" "$package" 2>&1)" || true
  new_hash="$(sed -nE 's/^ *got: *(sha256-[A-Za-z0-9+/]+=*) *$/\1/p' <<<"$output" | tail -n 1)"
  if [[ -z "$new_hash" ]]; then
    printf '%s\n' "$output"
    return 1
  fi
  set_nix_setting "$file" "$setting" "$new_hash"
  build_from_copy "$copy" "$package"
}
