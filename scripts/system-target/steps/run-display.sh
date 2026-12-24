# shellcheck disable=SC2034,SC2154
readonly color_accent=$'\e[34m' color_ok=$'\e[32m' color_error=$'\e[31m'
readonly color_dim=$'\e[38;5;245m' color_reset=$'\e[0m' clear_line=$'\r\e[K'
readonly spinner_frames="|/-\\"
readonly name_width=10

read_terminal_width() {
  local size
  size="$({ stty size </dev/tty; } 2>/dev/null)" || return 0
  size="${size#* }"
  if ((size > 0)); then
    terminal_width="$size"
  fi
}

print_colored() {
  if [[ "$is_terminal" == true ]]; then
    printf '%s%s%s\n' "$1" "$2" "$color_reset"
  else
    printf '%s\n' "$2"
  fi
}

print_heading() {
  if [[ "$is_terminal" == true ]]; then
    printf '%s%s%s %s\n' "$color_dim" "$1" "$color_reset" "$2"
  else
    printf '%s %s\n' "$1" "$2"
  fi
}

draw_running_row() {
  local frame="$1" seconds="$2" space detail
  space=$((terminal_width - name_width - ${#seconds} - 6))
  detail="${step_detail:0:$((space > 0 ? space : 0))}"
  if ((space > 0)); then
    printf '%s%s%s%s %-*s%s%s  %ss%s' "$clear_line" "$color_accent" "$frame" "$color_reset" \
      "$name_width" "$step_name" "$color_dim" "$detail" "$seconds" "$color_reset"
  else
    printf '%s%s' "$clear_line" "$frame"
  fi
  row_is_open=true
}

print_finished_row() {
  local mark="$1" mark_color="$2" detail="$3"
  if [[ "$is_terminal" == true ]]; then
    printf '%s%s%s%s %-*s%s%s%s\n' "$clear_line" "$mark_color" "$mark" "$color_reset" \
      "$name_width" "$step_name" "$color_dim" "$detail" "$color_reset"
  else
    printf '%s %-*s%s\n' "$mark" "$name_width" "$step_name" "$detail"
  fi
  row_is_open=false
}

finish_run() {
  printf '\n%s\n' "$1"
}

finish_failed_run() {
  local cause="$1" outcome="$2"
  {
    printf '\n'
    print_colored "$color_error" "error: $cause"
    print_colored "$color_dim" "Full log: ~${log_file#"$HOME"}"
    printf '%s\n' "$outcome"
  } >&2
  exit "$step_status"
}
