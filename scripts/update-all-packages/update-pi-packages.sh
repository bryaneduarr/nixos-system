# shellcheck disable=SC2034,SC2154
update_pi_packages() {
  local pi_directory="$1/packages/pi"
  bun add \
    --cwd "$pi_directory" \
    --lockfile-only \
    --ignore-scripts \
    --exact \
    '@earendil-works/pi-coding-agent@latest' \
    '@earendil-works/pi-agent-core@latest' \
    '@earendil-works/pi-ai@latest' \
    '@earendil-works/pi-client@latest' \
    '@earendil-works/pi-protocol@latest' \
    '@earendil-works/pi-telemetry@latest' \
    '@earendil-works/pi-tui@latest' \
    '@ff-labs/pi-fff@latest' \
    'pi-lsp-adapter@latest' \
    '@juvio15/pi-ast-grep@latest' \
    'pi-tree-sitter@latest' \
    'pi-mcp-adapter@latest' \
    'pi-powerline-footer@latest' \
    'pi-web-access@latest' \
    'knip@latest'

  npm --prefix "$pi_directory" install \
    --package-lock-only \
    --legacy-peer-deps \
    --ignore-scripts \
    --save-exact

  node "$script_directory/restore-npm-integrity.cjs" "$pi_directory/package-lock.json"
}

read_npm_fetcher() {
  nix eval --raw --impure --expr "\"\${builtins.path {
    path = (builtins.getFlake \"path:$1\").inputs.nixpkgs + \"/pkgs/build-support/node/prefetch-npm-deps\";
  }}\""
}

pi_npm_hash_is_current() {
  local previous_fetcher updated_fetcher
  if ! files_match "$1" "$2" packages/pi/package-lock.json; then
    return 1
  fi
  if files_match "$1" "$2" flake.lock; then
    return 0
  fi
  previous_fetcher="$(read_npm_fetcher "$1")" || return 1
  updated_fetcher="$(read_npm_fetcher "$2")" || return 1
  [[ "$previous_fetcher" == "$updated_fetcher" ]]
}

write_pi_npm_hash() {
  local pi_definition="$1/$pi_definition_file" build_output new_hash
  sed -i -E 's|^([[:space:]]*)npmDepsHash = ".*";|\1npmDepsHash = lib.fakeHash;|' "$pi_definition"
  build_output="$(nix build --no-link --impure "path:$1#packages.$rebuild_system_architecture.pi-tools" "${build_limit_args[@]}" 2>&1)" || true
  printf '%s\n' "$build_output"
  new_hash="$(sed -nE 's/^ *got: *(sha256-[A-Za-z0-9+/]+=*) *$/\1/p' <<<"$build_output" | tail -n 1)"
  if [[ -z "$new_hash" ]]; then
    report_progress "Pi package hash failed"
    return 1
  fi
  sed -i -E "s|^([[:space:]]*)npmDepsHash = lib\.fakeHash;|\1npmDepsHash = \"$new_hash\";|" "$pi_definition"
}
