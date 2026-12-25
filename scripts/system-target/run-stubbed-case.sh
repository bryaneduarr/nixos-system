#!/usr/bin/env bash
# shellcheck disable=SC2154
set -euo pipefail

write_fixtures() {
  local running="$1" default="$2" tool_directory
  home="$PWD/home"
  repo="$home/nixos-system"
  command_log="$PWD/commands.jsonl"
  screen="$PWD/screen"
  rm -rf "${home:?}" "$command_log" "$screen"
  tool_directory="$home/new-system/etc/profiles/per-user/$(id -un)/bin"
  mkdir -p "$repo" "$home/old-system" "$home/new-system/sw/bin" "$tool_directory"
  touch "$command_log" "$screen"
  ln -s "$home/$running-system" "$home/running-system"
  ln -s "$home/$default-system" "$home/default-system"
  ln -s "$stubs/nixos-rebuild" "$home/new-system/sw/bin/nixos-rebuild"
  ln -s "$stubs/bun-global-tools" "$tool_directory/bun-global-tools"

  cp -r "$scripts_source" "$repo/scripts"
  chmod -R u+w "$repo"
  printf '{ }\n' >"$repo/flake.nix"
  git -C "$repo" init --quiet
  printf 'private.nix\n' | tee "$repo/.gitignore" >"$repo/private.nix"
  source "$repo/scripts/update-all-packages/testing/update-fixtures.sh"
  write_pin_files
  write_installed_tools
}

fingerprint_files() {
  (cd "$home" && find . \( -path ./.cache -o -name .git \) -prune -o -type f -exec sha256sum {} +) | sort
}

list_changed_files() {
  comm -3 "$1" "$2" | awk '{ print $2 }' | sed 's|^\./||; s|^nixos-system/||' | sort -u | jq -Rn '[inputs]'
}

send_keys() {
  local after="$1" keys="$2" _
  for _ in {1..200}; do
    if grep -qF -- "$after" "$screen" "$command_log"; then
      break
    fi
    sleep 0.05
  done
  sleep 0.2
  printf '%b' "$keys"
}

keep_input_open() {
  press_keys
  sleep 20
}

readable_screen() {
  sed -E $'s/\r+$//; s/.*\r//; s/\e\\[[0-9;?]*[A-Za-z]//g; s/  [0-9.]+s$//' "$screen" |
    sed '/^$/d' | jq -Rs 'split("\n") | .[:-1]'
}

password_is_exposed() {
  grep -rqF --exclude-dir=nixos-system correct-password "$command_log" "$screen" "$home"
}

run_case() {
  local name="$1" output="$2" running="$3" default="$4" command="$5" status=0 before changed_files exposed=false
  shift 5
  write_fixtures "$running" "$default"
  before="$PWD/files-before"
  fingerprint_files >"$before"
  local -a environment=(
    PATH="$stubs:$PATH" HOME="$home" COMMAND_LOG="$command_log" TERM=xterm SHELL="$BASH"
    TEST_HOST=Linux TEST_HOSTNAME=nixos TEST_ARCH=x86_64 TEST_RELEASE=6.12.0 "$@"
  )
  if [[ "$output" == terminal ]]; then
    (cd "$repo" && env -i "${environment[@]}" script -qefc "$command" "$screen" >/dev/null) \
      < <(keep_input_open) || status=$?
    sed -i '1d;$d' "$screen"
  else
    (cd "$repo" && env -i "${environment[@]}" setsid -w bash -c "$command") \
      </dev/null >"$screen" 2>&1 || status=$?
  fi
  changed_files="$(fingerprint_files | list_changed_files "$before" -)"
  if password_is_exposed; then
    exposed=true
  fi

  jq -n --arg name "$name" --argjson status "$status" --argjson changedFiles "$changed_files" --argjson exposed "$exposed" \
    --arg running "$(basename "$(readlink "$home/running-system")" -system)" \
    --arg cursor "$(grep -oE $'\e\\[\\?25[hl]' "$screen" | tail -n 1 | tail -c 2)" \
    --slurpfile commands "$command_log" --argjson screen "$(readable_screen)" \
    '{($name): {$status, $screen, $changedFiles, $exposed, $running, cursorIsHidden: ($cursor == "l"), $commands}}' |
    sed "s|$repo|@repo@|g; s|$home|@home@|g; s|/tmp/nixos-system\.[A-Za-z0-9]*|@run@|g" >"results/$name.json"
}
