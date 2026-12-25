#!/usr/bin/env bash
readonly SCREEN_LIMIT_SECONDS=15

is_wsl() {
  [[ -n "${WSL_DISTRO_NAME:-}" || "$(uname -r)" == *[Mm]icrosoft* ]]
}

find_wayland_display() {
  local runtime_directory="$1" socket
  if [[ -n "${WAYLAND_DISPLAY:-}" && -S "$runtime_directory/$WAYLAND_DISPLAY" ]]; then
    printf '%s' "$WAYLAND_DISPLAY"
    return 0
  fi
  for socket in "$runtime_directory"/wayland-*; do
    if [[ -S "$socket" && "${socket##*/}" =~ ^wayland-[0-9]+$ ]]; then
      printf '%s' "${socket##*/}"
      return 0
    fi
  done
  return 1
}

capture_wayland_screen() {
  local runtime_directory="${XDG_RUNTIME_DIR:-/run/user/$UID}" display
  command -v grim >/dev/null || fail "This host has no desktop session to take a picture of."
  display="$(find_wayland_display "$runtime_directory")" || fail "No desktop session is running. Someone must log in first."
  XDG_RUNTIME_DIR="$runtime_directory" WAYLAND_DISPLAY="$display" \
    timeout "$SCREEN_LIMIT_SECONDS" grim "$1" || fail "The desktop did not give a picture. Its monitors may be off."
}

capture_windows_screen() {
  local windows_path
  [[ -x "$WINDOWS_POWERSHELL" ]] || fail "Windows programs cannot be started from here. Check wsl.interop and the C: mount."
  windows_path="$(wslpath -w "${1%/*}")\\${1##*/}"
  timeout "$SCREEN_LIMIT_SECONDS" "$WINDOWS_POWERSHELL" -NoProfile -NonInteractive -Command "
    \$ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    \$screen = [System.Windows.Forms.SystemInformation]::VirtualScreen
    \$picture = New-Object System.Drawing.Bitmap \$screen.Width, \$screen.Height
    [System.Drawing.Graphics]::FromImage(\$picture).CopyFromScreen(\$screen.Location, [System.Drawing.Point]::Empty, \$screen.Size)
    \$picture.Save('${windows_path//\'/\'\'}')
  " </dev/null >&2 || fail "Windows did not give a picture. The session may be locked."
}

capture_screen() {
  local picture
  picture="$(new_evidence_path screen).png"
  if is_wsl; then
    capture_windows_screen "$picture"
  else
    capture_wayland_screen "$picture"
  fi
  [[ -s "$picture" ]] || fail "The picture is empty."
  printf '%s\n' "$picture"
}
