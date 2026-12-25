readonly BOLD=$'\033[1m' DIM=$'\033[2m' RESET=$'\033[0m'
readonly GREEN=$'\033[32m' YELLOW=$'\033[33m' RED=$'\033[31m' CYAN=$'\033[36m'
readonly HEADING_RULE='\xe2\x95\x90\xe2\x95\x90\xe2\x95\x90\xe2\x95\x90'
readonly LONG_DASH='\xe2\x80\x94'
readonly USAGE='usage: onedrive {status|start|stop|restart}'
readonly MOUNT_WAIT_SECONDS=120

print_styled() { printf '%b' "$1"; }
print_field() { printf '    %-10s' "$1"; }

is_service_active() { systemctl --user is-active "$SERVICE" >/dev/null 2>&1; }
is_mounted() { findmnt -n "$MOUNT" >/dev/null 2>&1; }

print_service_state() {
  local state
  state=$(systemctl --user is-active "$SERVICE" 2>/dev/null)
  case "$state" in
    active) print_styled "${GREEN}active${RESET}" ;;
    activating | inactive) print_styled "${YELLOW}${state}${RESET}" ;;
    failed) print_styled "${RED}failed${RESET}" ;;
    *) print_styled "${DIM}${state}${RESET}" ;;
  esac
}

show_status() {
  local filesystem remote_usage cache_size mount_processes
  echo
  print_styled "${BOLD}${CYAN}${HEADING_RULE} OneDrive ${REMOTE} ${HEADING_RULE}${RESET}\n"

  print_styled "${BOLD}  Service ${DIM}${SERVICE}${RESET}\n"
  print_field 'state:'
  print_service_state
  echo

  print_styled "${BOLD}  Mount ${DIM}$MOUNT${RESET}\n"
  print_field 'mounted:'
  if is_mounted; then
    filesystem=$(findmnt -n -o FSTYPE "$MOUNT" 2>/dev/null)
    print_styled "${GREEN}yes${RESET} ($filesystem)"
  else
    print_styled "${YELLOW}no${RESET} (not mounted)"
  fi
  echo

  print_styled "${BOLD}  Remote ${RESET}\n"
  print_field 'reach:'
  remote_usage=$(timeout 20 "$RCLONE" about "$REMOTE:" --config="$CONFIG" 2>/dev/null)
  if [ -n "$remote_usage" ]; then
    print_styled "${GREEN}online${RESET}\n"
    printf '%s\n' "$remote_usage" | sed 's/^/      /'
  else
    print_styled "${RED}unreachable${RESET} (is network up / token valid?)\n"
  fi

  print_styled "${BOLD}  Cache ${DIM}${VFS_DIR}${RESET}\n"
  print_field 'usage:'
  cache_size=$(du -sh "$VFS_DIR" 2>/dev/null | awk '{print $1}')
  print_styled "${CYAN}${cache_size:-0B}${RESET} used  (limit ${CACHE_LIMIT}, max-age ${CACHE_AGE})"
  echo

  print_styled "${BOLD}  Processes${RESET}\n"
  print_field 'mount:'
  mount_processes=$(pgrep -fc 'rclone mount')
  print_styled "${DIM}$mount_processes rclone mount process(es)${RESET}\n"
  echo
}

stop_mount() {
  if ! is_service_active && ! is_mounted; then
    print_styled "${YELLOW}OneDrive is already stopped / not connected.${RESET}\n"
    return 0
  fi
  systemctl --user stop "$SERVICE" >/dev/null 2>&1
  if is_mounted; then
    "$FUSERMOUNT" -u "$MOUNT"
  fi
  if is_mounted; then
    print_styled "${RED}OneDrive is still mounted${RESET} ${LONG_DASH} close the programs that use $MOUNT\n"
    return 1
  fi
  print_styled "${GREEN}OneDrive unmounted and disconnected.${RESET}\n"
}

wait_until_mounted() {
  local attempt
  for ((attempt = 0; attempt < MOUNT_WAIT_SECONDS; attempt++)); do
    if is_mounted; then
      return
    fi
    sleep 1
  done
  is_mounted
}

start_mount() {
  local action=start
  if is_mounted; then
    print_styled "${YELLOW}OneDrive is already connected (mounted) ${LONG_DASH} doing nothing.${RESET}\n"
    return 0
  fi
  if is_service_active; then
    action=restart
  fi
  systemctl --user "$action" "$SERVICE" >/dev/null 2>&1
  if wait_until_mounted; then
    print_styled "${GREEN}Connected.${RESET} $MOUNT is live.\n"
  else
    print_styled "${RED}Failed to mount${RESET} ${LONG_DASH} check: systemctl --user status $SERVICE\n"
    return 1
  fi
}

command_name="${1:-}"
case "$command_name" in
  status) show_status ;;
  start) start_mount ;;
  stop) stop_mount ;;
  restart)
    stop_mount && start_mount
    ;;
  help | -h | --help) echo "$USAGE" ;;
  *)
    echo "onedrive: unknown subcommand '$command_name'" >&2
    echo "$USAGE" >&2
    exit 1
    ;;
esac
