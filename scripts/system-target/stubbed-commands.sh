#!/usr/bin/env bash
set -euo pipefail

command_name="${0##*/}"
if [[ "$command_name" != readlink && "$command_name" != uname ]]; then
  printf '%s\0' "$command_name" "$@" | jq -cRs 'split("\u0000") | .[:-1]' >>"$COMMAND_LOG"
fi
sudo_ticket="$HOME/sudo-ticket"
new_system="$HOME/new-system"

pause() {
  sleep "${TEST_STEP_SECONDS:-0}"
}

store_path() {
  printf '/nix/store/00000000000000000000000000000000-%s' "$1"
}

run_sudo() {
  local password
  case "$*" in
    "-n true")
      if [[ "${TEST_SUDO:-free}" == refused ]]; then
        echo "sudo: tester is not in the sudoers file." >&2
        return 1
      fi
      if [[ "${TEST_SUDO:-free}" == password && ! -e "$sudo_ticket" ]]; then
        echo "sudo: a password is required" >&2
        return 1
      fi
      ;;
    "-S -p  -v")
      read -r password
      if [[ "$password" != correct-password ]]; then
        echo "sudo: 1 incorrect password attempt" >&2
        return 1
      fi
      touch "$sudo_ticket"
      ;;
    "-n -v") ;;
    "-n "*) "${@:2}" ;;
    *) "$@" ;;
  esac
}

evaluate_system() {
  pause
  if [[ "${TEST_FAILURE:-}" == evaluation ]]; then
    {
      echo "error:"
      echo "       (stack trace)"
      echo "       error: undefined variable 'fish'"
      echo "       at /nix/store/00000000000000000000000000000000-source/scripts/system-target/rebuild.sh:3:5:"
    } >&2
    return 1
  fi
  store_path nixos-system-nixos-27.05.drv
}

build_packages() {
  local package
  if [[ "${TEST_ALREADY_BUILT:-}" == true ]]; then
    return 0
  fi
  {
    echo "these 2 derivations will be built:"
    printf '  %s\n' "$(store_path neovim-0.12.1.drv)" "$(store_path pi-tools.drv)"
    echo "this path will be fetched (1.0 MiB download, 2.0 MiB unpacked):"
    printf '  %s\n' "$(store_path kitty-0.48.0)"
    if [[ "$*" == *--dry-run* ]]; then
      return 0
    fi
    echo "copying path '$(store_path kitty-0.48.0)' from 'https://cache.nixos.org'..."
    pause
    for package in neovim-0.12.1 pi-tools; do
      echo "building '$(store_path "$package.drv")'..."
      pause
    done
    if [[ "${TEST_FAILURE:-}" == build ]]; then
      echo "error: hash mismatch in fixed-output derivation '$(store_path pi-tools.drv)':"
      echo "         specified: sha256-old"
      echo "error: Cannot build '$(store_path nixos-system-nixos-27.05.drv)'."
      echo "       Reason: 1 dependency failed."
      return 1
    fi
  } >&2
}

update_lock() {
  if [[ "${TEST_FAILURE:-}" == offline ]]; then
    sleep 5
  fi
  pause
  if [[ "${TEST_FAILURE:-}" == flake-input ]]; then
    echo "warning: could not get HEAD ref; using expired cached ref 'refs/heads/main'" >&2
  fi
  if [[ "${TEST_CURRENT:-}" != true ]]; then
    sed -i 's/old-revision/new-revision/' "${1#path:}/flake.lock"
  fi
}

run_nix() {
  case "$1 $2" in
    "path-info --derivation") evaluate_system ;;
    "flake update") update_lock "$4" ;;
    "eval --raw") echo /nix/store/prefetch-npm-deps ;;
    "build --no-link")
      if [[ "${TEST_CURRENT:-}" == pi ]]; then
        return 1
      fi
      pause
      echo "            got:    sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" >&2
      return 1
      ;;
    "build --verbose") build_packages "$@" ;;
  esac
}

run_curl() {
  local digest
  if [[ "${TEST_FAILURE:-}" == offline ]]; then
    echo "curl: (6) Could not resolve host: ${*: -1}" >&2
    return 6
  fi
  digest="$(printf '%0128d' 0)"
  jq -n --arg digest "$digest" '{ version: "1.0.0", url: "https://example.com/cli.tar.gz", sha512: $digest }'
}

run_bun() {
  case "$1" in
    add)
      pause
      if [[ "${TEST_FAILURE:-}" == pi-packages ]]; then
        echo "error: No version matching \"latest\" found for specifier \"knip\"" >&2
        return 1
      fi
      if [[ -z "${TEST_CURRENT:-}" ]]; then
        sed -i 's/"1\.0\.0"/"2.0.0"/' "$3/package.json" "$3/package-lock.json"
      fi
      ;;
  esac
}

switch_to_new_system() {
  pause
  if [[ "${TEST_FAILURE:-}" == activation ]]; then
    echo "warning: the following units failed: example.service" >&2
    ln -sfn "$new_system" "$HOME/running-system"
    return 4
  fi
  ln -sfn "$new_system" "$HOME/running-system"
  ln -sfn "$new_system" "$HOME/default-system"
}

run_tool_installer() {
  if [[ "$1" == missing ]]; then
    printf '%s' "${TEST_MISSING_TOOLS:-}"
    return 0
  fi
  pause
  if [[ "${TEST_FAILURE:-}" == tools ]]; then
    echo "error: skills failed to resolve" >&2
    return 7
  fi
}

case "$command_name" in
  sudo) run_sudo "$@" ;;
  nix) run_nix "$@" ;;
  readlink)
    case "$*" in
      "-f /run/current-system") set -- -f "$HOME/running-system" ;;
      "-f /nix/var/nix/profiles/system") set -- -f "$HOME/default-system" ;;
    esac
    PATH="${PATH#*:}" readlink "$@"
    ;;
  nix-store) printf '%s\n' "$new_system" ;;
  uname)
    case "$1" in
      -s) echo "$TEST_HOST" ;;
      -n) echo "$TEST_HOSTNAME" ;;
      -m) echo "$TEST_ARCH" ;;
      -r) echo "$TEST_RELEASE" ;;
    esac
    ;;
  curl) run_curl "$@" ;;
  bun) run_bun "$@" ;;
  bun-global-tools) run_tool_installer "$@" ;;
  nixos-rebuild)
    if [[ "$1 ${2:-}" == "switch --store-path" ]]; then
      switch_to_new_system
    fi
    ;;
esac
