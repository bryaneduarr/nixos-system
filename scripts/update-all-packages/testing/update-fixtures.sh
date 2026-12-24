# shellcheck disable=SC2154
old_revision="1111111111111111111111111111111111111111"

write_nix_settings() {
  local file="$1" setting
  shift
  mkdir -p "${file%/*}"
  for setting in "$@"; do
    printf '  %s = "%s";\n' "${setting%%=*}" "${setting#*=}"
  done >"$file"
}

write_npm_project() {
  local directory="$1" name
  shift
  mkdir -p "$directory"
  printf '%s\n' "$@" | jq -Rn '{ dependencies: ([inputs | { key: ., value: "1.0.0" }] | from_entries) }' |
    tee "$directory/package.json" >"$directory/package-lock.json"
  printf 'lock\n' >"$directory/bun.lock"
}

write_pin_files() {
  write_npm_project "$repo/packages/pi" first second
  write_npm_project "$repo/scripts/agents" agents-library
  write_npm_project "$repo/scripts/rule-audit" audit-library
  write_nix_settings "$repo/packages/engram/engram-package.nix" version=1.0.0 hash=old vendorHash=old
  write_nix_settings "$repo/packages/zsh/plugins.nix" version=1.0-unstable-2026-01-01 "rev=$old_revision" hash=old
  write_nix_settings "$repo/scripts/agent-chrome/agent-chrome-packages.nix" version=1.0.0 hash=old
  write_nix_settings "$repo/services/web-research/web-research.system.nix" image=unclecode/crawl4ai:1.0.0@sha256:old
  mkdir -p "$repo/packages/antigravity-cli"
  jq -n '{ version: "1.0.0", sources: {} }' >"$repo/packages/antigravity-cli/release.json"
  jq -n --arg revision "$old_revision" '
    { type: "github", owner: "NixOS", repo: "nixpkgs" } as $source
    | { nodes: { root: { inputs: { nixpkgs: "nixpkgs" } }, nixpkgs: { locked: { rev: $revision }, original: $source } } }
  ' >"$repo/flake.lock"
}

write_installed_tools() {
  local global="$home/.bun/install/global" t3_version="1.0.0-nightly.20260101.1" name
  write_npm_project "$global" skills browser
  for name in skills browser; do
    mkdir -p "$global/node_modules/$name"
    jq -n --arg name "$name" '{ $name, version: "1.0.0", bin: { "\($name)-command": "cli.js" } }' \
      >"$global/node_modules/$name/package.json"
  done
  mkdir -p "$home/.local/share/t3code" "$home/.local/bin" "$home/.t3/runtime/versions/$t3_version"
  print_appimage "$t3_version" >"$home/.local/share/t3code/T3-Code.AppImage"
  printf '#!%s\nexec %s "$@"\n' "$BASH" "$stubs/t3" >"$home/.t3/runtime/versions/$t3_version/t3"
  ln -s "$home/.t3/runtime/versions/$t3_version/t3" "$home/.local/bin/t3"
  chmod +x "$home/.local/share/t3code/T3-Code.AppImage" "$home/.local/bin/t3"
  mkdir -p "$repo/packages/t3code"
  cp -r --no-preserve=mode "$bun_sources" "$repo/packages/bun"
  cp "$t3code_installer" "$repo/packages/t3code/install.sh"
}

print_appimage() {
  printf '#!%s\nmkdir squashfs-root\necho X-AppImage-Version=%s >squashfs-root/t3code.desktop\n' "$BASH" "$1"
}
