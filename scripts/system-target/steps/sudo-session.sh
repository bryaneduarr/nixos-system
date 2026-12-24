# shellcheck disable=SC2034,SC2154
readonly sudo_refresh_seconds=60
readonly sudo_refusals='not in the sudoers|may not run sudo|not allowed|no new privileges|must be owned by uid 0'
sudo_ready_at=""

ask_for_sudo() {
  local answer password terminal _
  if answer="$(LC_ALL=C sudo -n true 2>&1)"; then
    sudo_ready_at="$SECONDS"
    return 0
  fi
  stop_if_sudo_refuses "$answer"
  if ! { exec {terminal}<>/dev/tty; } 2>/dev/null; then
    printf 'sudo needs a password and there is no terminal to ask for it. Nothing was changed.\n' >&2
    exit 1
  fi

  for _ in 1 2 3; do
    printf '%sPassword: %s' "$color_dim" "$color_reset" >&"$terminal"
    row_is_open=true
    IFS= read -rs password <&"$terminal" || true
    if answer="$(printf '%s\n' "$password" | LC_ALL=C sudo -S -p '' -v 2>&1)"; then
      unset password
      printf '%s' "$clear_line" >&"$terminal"
      row_is_open=false
      sudo_ready_at="$SECONDS"
      exec {terminal}>&-
      return 0
    fi
    unset password
    printf '%s' "$clear_line" >&"$terminal"
    row_is_open=false
    stop_if_sudo_refuses "$answer"
    printf '%sWrong password, try again.%s\n' "$color_error" "$color_reset" >&"$terminal"
  done
  printf '%sStopped. Nothing was changed.%s\n' "$color_error" "$color_reset" >&"$terminal"
  exit 1
}

stop_if_sudo_refuses() {
  if [[ "$1" =~ $sudo_refusals ]]; then
    printf '%s\nNothing was changed.\n' "${1%%$'\n'*}" >&2
    exit 1
  fi
}

keep_sudo_ready() {
  if [[ -n "$sudo_ready_at" ]] && ((SECONDS - sudo_ready_at >= sudo_refresh_seconds)); then
    sudo -n -v 2>/dev/null || true
    sudo_ready_at="$SECONDS"
  fi
}
