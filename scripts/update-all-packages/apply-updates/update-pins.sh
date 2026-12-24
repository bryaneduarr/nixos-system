# shellcheck disable=SC2034,SC2154
readonly stale_input_messages='using (expired )?cached|continuing with the most recent version'

newest_version_of() {
  awk -F '\t' -v group="$1" '$1 == group { print $4; exit }' "$run_directory/packages"
}

lock_new_inputs() {
  local output="$run_directory/flake-update.txt"
  nix flake update --flake "path:$run_directory/flake" "$@" 2>&1 | tee "$output" || return 1
  if grep -qE "$stale_input_messages" "$output"; then
    printf 'error: a flake input could not be downloaded\n'
    return 1
  fi
  cp "$run_directory/flake/flake.lock" "$run_directory/new-flake.lock"
}

update_inputs() {
  local copy="$run_directory/copies/inputs"
  local -a names
  mapfile -t names < <(newer_packages inputs | cut -f 2)
  mkdir "$run_directory/flake"
  cp "$copy/flake.nix" "$copy/flake.lock" "$run_directory/flake"
  update_together lock_new_inputs "${names[@]}"
  cp "$run_directory/flake/flake.lock" "$copy/flake.lock"
}

set_npm_versions() {
  local manifest="$1/package.json" versions
  versions="$(newer_packages "$2" | jq -Rn '[inputs | split("\t") | { key: .[1], value: .[3] }] | from_entries')"
  jq --argjson versions "$versions" '
    with_entries(if .key | IN("dependencies", "devDependencies") then
      .value |= with_entries(.value = ($versions[.key] // .value))
    else . end)
  ' "$manifest" >"$manifest.new"
  mv "$manifest.new" "$manifest"
}

update_pi() {
  local copy="$run_directory/copies/pi" project="$run_directory/copies/pi/packages/pi"
  set_npm_versions "$project" pi
  bun install --cwd "$project" --lockfile-only --ignore-scripts
  npm --prefix "$project" install --package-lock-only --legacy-peer-deps --ignore-scripts --no-audit --no-fund
  node "$script_directory/apply-updates/restore-npm-integrity.cjs" "$project/package-lock.json"
  wait_for_new_inputs "$copy"
  build_from_copy "$copy" "flake.packages.\${system}.pi-tools"
}

update_bun_project() {
  local group="$1" hash_file="$2" package="$3" copy="$run_directory/copies/$1"
  local project="$copy/scripts/$group"
  set_npm_versions "$project" "$group"
  (cd "$project" && bun install --ignore-scripts && bun test)
  rm -rf "$project/node_modules"
  wait_for_new_inputs "$copy"
  build_with_new_hash "$copy" "$hash_file" outputHash "$package"
}

update_agents() {
  update_bun_project agents scripts/agents/agents-dependencies.nix "pkgs.callPackage (flake + \"/scripts/agents/agents-package.nix\") { }"
}

update_rule_audit() {
  update_bun_project rule-audit scripts/rule-audit/rule-audit-checks.nix "flake.checks.\${system}.rule-audit"
}

update_engram() {
  local copy="$run_directory/copies/engram" version hash
  version="$(newest_version_of engram)"
  version="${version#v}"
  hash="$(nix flake prefetch --json "github:Gentleman-Programming/engram/v$version" | jq -er .hash)"
  set_nix_setting "$copy/$engram_file" version "$version"
  set_nix_setting "$copy/$engram_file" hash "$hash"
  wait_for_new_inputs "$copy"
  build_with_new_hash "$copy" "$engram_file" vendorHash "pkgs.callPackage (flake + \"/$engram_file\") { }"
}

update_zsh_completions() {
  local file="$run_directory/copies/zsh-completions/$zsh_completions_file" commit source version
  commit="$(newest_version_of zsh-completions)"
  source="$(nix flake prefetch --json "github:zsh-users/zsh-completions/$commit")"
  version="$(read_nix_setting "$file" version)"
  version="${version%-unstable-*}-unstable-$(jq -er '.locked.lastModified | strftime("%Y-%m-%d")' <<<"$source")"
  set_nix_setting "$file" version "$version"
  set_nix_setting "$file" rev "$commit"
  set_nix_setting "$file" hash "$(jq -er .hash <<<"$source")"
}

update_agent_chrome() {
  local copy="$run_directory/copies/agent-chrome" version integrity
  version="$(newest_version_of agent-chrome)"
  integrity="$(curl -fsSL "https://registry.npmjs.org/chrome-devtools-mcp/$version" | jq -er .dist.integrity)"
  set_nix_setting "$copy/$chrome_mcp_file" version "$version"
  set_nix_setting "$copy/$chrome_mcp_file" hash "$integrity"
  wait_for_new_inputs "$copy"
  build_from_copy "$copy" "(pkgs.callPackage (flake + \"/$chrome_mcp_file\") { }).agentChromeMcp"
}

update_crawl4ai() {
  local file="$run_directory/copies/crawl4ai/$crawl4ai_file" version digest previous image
  version="$(newest_version_of crawl4ai)"
  digest="$(curl -fsSL "https://hub.docker.com/v2/repositories/unclecode/crawl4ai/tags/$version" |
    jq -er '.digest | select(test("^sha256:[0-9a-f]{64}$"))')"
  previous="$(read_nix_setting "$file" image)"
  image="${previous%%:*}:$version@$digest"
  if docker image inspect "$previous" >/dev/null 2>&1; then
    docker pull --quiet "$image"
  fi
  set_nix_setting "$file" image "$image"
}
