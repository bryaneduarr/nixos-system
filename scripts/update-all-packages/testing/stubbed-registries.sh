# shellcheck disable=SC2154
# shellcheck source=/dev/null
source "$HOME/nixos-system/scripts/update-all-packages/testing/update-fixtures.sh"

published_version() {
  local entry
  for entry in ${TEST_NEWEST:-}; do
    if [[ "${entry%%=*}" == "$1" ]]; then
      printf '%s' "${entry#*=}"
      return 0
    fi
  done
  printf '%s' "$2"
}

is_broken() {
  [[ " ${TEST_BROKEN:-} " == *" $1 "* ]]
}

print_t3code_release() {
  local version="$1" digest
  digest="$(print_appimage "$version" | sha256sum)"
  jq -n --arg version "$version" --arg digest "sha256:${digest%% *}" '
    "T3-Code-\($version)-x86_64.AppImage" as $name
    | { tag_name: "v\($version)", assets: [{ $name, $digest,
        browser_download_url: "https://github.com/pingdotgg/t3code/releases/download/v\($version)/\($name)" }] }
  '
}

answer_request() {
  local url="$1" name
  case "$url" in
    */dist-tags)
      name="${url#*/-/package/}"
      name="${name%/dist-tags}"
      if is_broken "$name-lookup"; then
        return 22
      fi
      jq -n --arg version "$(published_version "$name" 1.0.0)" '
        { latest: "1.0.0" } + { (if $version | test("nightly") then "nightly" else "latest" end): $version }
      '
      ;;
    https://github.com/*/commits/*)
      name="$(cut -d / -f 5 <<<"$url")"
      printf '<id>tag:github.com,2008:Grit::Commit/%s</id>\n' "$(published_version "$name" "$old_revision")"
      ;;
    */engram/releases/latest) jq -n --arg version "v$(published_version engram 1.0.0)" '{ tag_name: $version }' ;;
    */crawl4ai/tags\?*) jq -n --arg name "$(published_version crawl4ai 1.0.0)" '{ results: [{ name: "latest" }, { $name }] }' ;;
    */crawl4ai/tags/*) jq -n --arg digest "$(printf '%064d' 0)" '{ digest: "sha256:\($digest)" }' ;;
    */manifests/*)
      jq -n --arg version "$(published_version antigravity 1.0.0)" --arg digest "$(printf '%0128d' 0)" \
        '{ $version, url: "https://example.com/cli.tar.gz", sha512: $digest }'
      ;;
    */chrome-devtools-mcp/*) echo '{ "dist": { "integrity": "sha512-new" } }' ;;
    */releases/tags/v*) print_t3code_release "${url##*/v}" ;;
    *.AppImage)
      name="${url%/*}"
      print_appimage "${name##*/v}"
      ;;
    *) return 22 ;;
  esac
}

run_curl() {
  local line url="" output=/dev/stdout
  if [[ "${TEST_FAILURE:-}" == offline ]]; then
    echo "curl: (6) Could not resolve host: registry.npmjs.org" >&2
    return 6
  fi
  if [[ "$*" == *"--config -"* ]]; then
    while IFS= read -r line; do
      line="${line%\"}"
      case "$line" in
        url*) url="${line#*\"}" ;;
        output*) answer_request "$url" >"${line#*\"}" || rm "${line#*\"}" ;;
      esac
    done
    return 0
  fi
  while (($# > 0)); do
    case "$1" in
      -o) output="$2" ;;
      https://*) url="$1" ;;
    esac
    shift
  done
  answer_request "$url" >"$output"
}

update_lock() {
  pause
  if [[ "${TEST_FAILURE:-}" == flake-input ]]; then
    echo "warning: could not get HEAD ref; using expired cached ref 'refs/heads/main'" >&2
  fi
  sed -i "s/$old_revision/$(published_version nixpkgs "$old_revision")/" "${1#path:}/flake.lock"
}

prefetch_source() {
  echo '{ "hash": "sha256-new", "locked": { "lastModified": 1790000000 } }'
}

build_from_copy() {
  local copy="${1#*path:}"
  copy="${copy%%\"*}"
  pause
  if [[ "$1" == *pi-tools* ]] && is_broken pi-tools; then
    echo "error: builder for '$(store_path pi-tools.drv)' failed with exit code 1" >&2
    echo "       > error: pi does not start" >&2
    return 1
  fi
  if grep -rqF sha256-AAAAAAAA --include='*.nix' "$copy/packages" "$copy/scripts/agents" "$copy/scripts/rule-audit"; then
    echo "            got:    sha256-BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=" >&2
    return 1
  fi
}

add_global_package() {
  local name="${1%@*}" manifest
  manifest="$HOME/.bun/install/global/node_modules/$name/package.json"
  jq --arg version "${1##*@}" '.version = $version' "$manifest" >"$manifest.new"
  mv "$manifest.new" "$manifest"
}

run_bun() {
  local package
  case "$*" in
    "add --cwd "* | "add --global "*)
      pause
      if [[ "${TEST_FAILURE:-}" == killed-tools ]]; then
        kill -KILL 0
      fi
      for package in "$@"; do
        if is_broken "${package%@*}"; then
          echo "error: $package failed to resolve" >&2
          return 1
        fi
      done
      if [[ "$2" == --cwd ]]; then
        cp "$HOME/nixos-system/scripts/update-all-packages/testing/bun-lock.json" "$3/bun.lock"
        return 0
      fi
      sleep "${TEST_REPLACE_SECONDS:-0}"
      for package in "${@:3}"; do
        add_global_package "$package"
      done
      ;;
    "-p "*) cat "$3" ;;
    "install --cwd "*) echo updated >>"$3/bun.lock" ;;
    install*) echo updated >>bun.lock ;;
  esac
}

run_npm() {
  cp "$2/package.json" "$2/package-lock.json"
  if [[ "${TEST_FAILURE:-}" == edited ]]; then
    echo >>"$HOME/nixos-system/packages/pi/package.json"
  fi
}

run_t3() {
  local versions="$HOME/.t3/runtime/versions"
  if is_broken t3; then
    echo "error: the T3 Code download failed" >&2
    return 1
  fi
  mkdir "$versions/$4"
  cp "$versions/1.0.0-nightly.20260101.1/t3" "$versions/$4/t3"
  ln -sfn "$versions/$4/t3" "$HOME/.local/bin/t3"
}
