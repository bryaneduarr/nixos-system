# shellcheck disable=SC2034,SC2154
readonly npm_registry="https://registry.npmjs.org/-/package"
readonly antigravity_manifests="https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests"
readonly engram_file="packages/engram/engram-package.nix"
readonly zsh_completions_file="packages/zsh/plugins.nix"
readonly chrome_mcp_file="scripts/agent-chrome/agent-chrome-packages.nix"
readonly crawl4ai_file="services/web-research/web-research.system.nix"
readonly antigravity_file="packages/antigravity-cli/release.json"
readonly global_bun_directory="$HOME/.bun/install/global"
readonly t3code_appimage="${XDG_DATA_HOME:-$HOME/.local/share}/t3code/T3-Code.AppImage"
readonly t3code_installer="$repo_root/packages/t3code/install.sh"
readonly t3_command="$HOME/.local/bin/t3"
readonly neovim_data="${XDG_DATA_HOME:-$HOME/.local/share}/nvim"

print_row() {
  local IFS=$'\t'
  printf '%s\n' "$*"
}

read_nix_setting() {
  sed -nE "s/^ *$2 = \"(.*)\";$/\1/p" "$1" | head -n 1
}

list_flake_inputs() {
  jq -r '
    .nodes as $nodes | $nodes.root.inputs | to_entries[] | select(.value | type == "string")
    | $nodes[.value] as $input | $input.original as $source
    | ["inputs", .key, $input.locked.rev,
        if $source.type == "github" then
          "https://github.com/\($source.owner)/\($source.repo)/commits/\($source.rev // $source.ref // "HEAD").atom"
        else "git+\($source.url)" end, ""]
    | @tsv
  ' "$repo_root/flake.lock"
}

list_npm_project() {
  jq -r --arg group "$1" --arg registry "$npm_registry" '
    .dependencies + .devDependencies | to_entries[]
    | [$group, .key, .value, "\($registry)/\(.key)/dist-tags", ""] | @tsv
  ' "$repo_root/$2/package.json"
}

list_pinned_packages() {
  local image
  print_row antigravity antigravity "$(jq -r .version "$repo_root/$antigravity_file")" "$antigravity_manifests/linux_amd64.json" agy
  print_row engram engram "$(read_nix_setting "$repo_root/$engram_file" version)" \
    https://github.com/Gentleman-Programming/engram/releases/latest
  print_row zsh-completions zsh-completions "$(read_nix_setting "$repo_root/$zsh_completions_file" rev)" \
    https://github.com/zsh-users/zsh-completions/commits/HEAD.atom
  print_row agent-chrome chrome-devtools-mcp "$(read_nix_setting "$repo_root/$chrome_mcp_file" version)" \
    "$npm_registry/chrome-devtools-mcp/dist-tags"
  image="$(read_nix_setting "$repo_root/$crawl4ai_file" image)"
  image="${image%@*}"
  print_row crawl4ai crawl4ai "${image##*:}" "https://hub.docker.com/v2/repositories/unclecode/crawl4ai/tags?page_size=100"
}

list_bun_packages() {
  local manifest="$global_bun_directory/package.json" name
  local -a files=()
  if [[ ! -f "$manifest" ]]; then
    return 0
  fi
  while IFS= read -r name; do
    if [[ -f "$global_bun_directory/node_modules/$name/package.json" ]]; then
      files+=("$global_bun_directory/node_modules/$name/package.json")
    fi
  done < <(jq -r '.dependencies // {} | to_entries[] | select(.value | test("[:/]") | not) | .key' "$manifest")
  if ((${#files[@]} == 0)); then
    return 0
  fi
  jq -r --arg registry "$npm_registry" '
    (if (.bin | type) == "object" then .bin | keys else [] end) as $commands
    | ["bun", .name, .version, "\($registry)/\(.name)/dist-tags", ($commands | join(" "))] | @tsv
  ' "${files[@]}"
}

read_appimage_version() {
  local directory="$run_directory/appimage"
  mkdir -p "$directory"
  (cd "$directory" && "$t3code_appimage" --appimage-extract '*.desktop' >/dev/null)
  sed -n 's/^X-AppImage-Version=//p' "$directory"/squashfs-root/*.desktop | head -n 1
}

list_t3code() {
  local cli_path
  if [[ -s "$t3code_appimage" ]]; then
    print_row t3code t3code-app "$(read_appimage_version)" "$npm_registry/t3/dist-tags"
  fi
  if [[ -x "$t3_command" ]]; then
    cli_path="$(readlink "$t3_command" || grep -m 1 -aoE "/runtime/versions/[^/']+/t3" "$t3_command" || true)"
    if [[ "$cli_path" == */runtime/versions/*/t3 ]]; then
      cli_path="${cli_path%/t3}"
      print_row t3code t3code-cli "${cli_path##*/}" "$npm_registry/t3/dist-tags" t3
    fi
  fi
}

list_tmux_plugins() {
  local git_directory plugin url
  for git_directory in "$HOME"/.config/tmux/plugins/*/.git "$HOME"/.tmux/plugins/*/.git; do
    if [[ -e "$git_directory" ]]; then
      plugin="${git_directory%/.git}"
      url="$(git -C "$plugin" remote get-url origin)"
      print_row tmux "${plugin##*/}" "$(git -C "$plugin" rev-parse HEAD)" "git+$url"
    fi
  done
}

run_neovim_script() {
  NFU_ACTION="$1" NFU_OUTPUT="$2" timeout "$3" nvim --headless -c "luafile $script_directory/find-updates/neovim-packages.lua" </dev/null
}

list_neovim_packages() {
  local rows="$run_directory/neovim-rows"
  if [[ ! -d "$neovim_data/lazy/lazy.nvim" ]] || ! command -v nvim >/dev/null; then
    return 0
  fi
  if ! run_neovim_script list "$rows" 20 >&2; then
    print_row neovim neovim unknown ""
    return 0
  fi
  cat "$rows"
}

list_installed_packages() {
  list_flake_inputs
  list_npm_project pi packages/pi
  list_pinned_packages
  list_npm_project agents scripts/agents
  list_npm_project rule-audit scripts/rule-audit
  list_bun_packages
  list_t3code
  list_tmux_plugins
}
