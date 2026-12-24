repo_root="$(git rev-parse --show-toplevel)"
server_env="$repo_root/apps/server/.env"

is_port_block_free() {
  local offset
  for offset in 0 1 2 3; do
    if port_in_use "$(($1 + offset))"; then
      return 1
    fi
  done
}

has_server_env() {
  [[ -f "$1" ]] && grep -q '^SERVER_URL=' "$1" && grep -q '^PORT=' "$1"
}

list_env_candidates() {
  echo "$server_env"
  git worktree list --porcelain | sed -n 's/^worktree \(.*\)/\1\/apps\/server\/.env/p'
}

find_env_source() {
  local candidate
  while IFS= read -r candidate; do
    if has_server_env "$candidate"; then
      echo "$candidate"
      return
    fi
  done < <(list_env_candidates)
}

remove_link() {
  unlink "$1" 2>/dev/null || true
}

next_launcher() {
  echo "$repo_root/apps/$1/node_modules/.bin/next"
}

remove_next_launcher() {
  remove_link "$(next_launcher "$1")"
  remove_link "$(next_launcher "$1").worktree-original"
}

write_next_launcher() {
  local app="$1" port="$2" launcher
  launcher="$(next_launcher "$app")"
  remove_next_launcher "$app"
  printf '#!/bin/sh\nexec "%s" dev --turbopack -p %s\n' "$next_binary" "$port" >"$launcher"
  chmod 755 "$launcher"
}

restore_worktree() {
  local app
  if [[ ! -d "$runtime_dir" ]]; then
    return
  fi
  for app in client web admin; do
    remove_next_launcher "$app"
    ln -s "$next_binary" "$(next_launcher "$app")"
  done

  remove_link "$server_env"
  case "$env_state" in
    link) ln -s "$original_env_target" "$server_env" ;;
    file) mv "$runtime_dir/original.env" "$server_env" ;;
  esac

  remove_link "$runtime_dir/server.env"
  rmdir "$runtime_dir" 2>/dev/null || true
}

base_port=3000
while ! is_port_block_free "$base_port"; do
  base_port=$((base_port + 4))
done
client_port="$base_port"
server_port="$((base_port + 1))"
web_port="$((base_port + 2))"
admin_port="$((base_port + 3))"

next_binary="$(find "$repo_root/node_modules/.bun" -type f -path '*/next/dist/bin/next' -print -quit)"
if [[ -z "$next_binary" ]]; then
  echo "Could not find the Next.js binary. Run bun install first." >&2
  exit 1
fi

env_source="${WORKTREE_ENV_SOURCE:-}"
if [[ -n "$env_source" ]] && ! has_server_env "$env_source"; then
  echo "WORKTREE_ENV_SOURCE does not point to a valid server .env file." >&2
  exit 1
fi
env_source="${env_source:-$(find_env_source)}"
if [[ -z "$env_source" ]]; then
  echo "Could not find a valid server .env file. Set WORKTREE_ENV_SOURCE to one." >&2
  exit 1
fi

runtime_dir="$(mktemp -d "${TMPDIR:-/tmp}/worktree-dev.XXXXXX")"
if [[ -L "$server_env" && -e "$server_env" ]]; then
  env_state="link"
  original_env_target="$(readlink "$server_env")"
elif [[ -f "$server_env" ]]; then
  env_state="file"
  cp "$server_env" "$runtime_dir/original.env"
else
  env_state="missing"
fi

export PORT="$server_port"
export SERVER_URL="http://localhost:$server_port"
export CLIENT_URL="http://localhost:$client_port"
export ADMIN_URL="http://localhost:$admin_port"
export NEXT_PUBLIC_SERVER_URL="$SERVER_URL"
export NEXT_PUBLIC_CLIENT_URL="$CLIENT_URL"

cp -L "$env_source" "$runtime_dir/server.env"
sed -i \
  -e "s#^SERVER_URL=.*#SERVER_URL=$SERVER_URL#" \
  -e "s#^CLIENT_URL=.*#CLIENT_URL=$CLIENT_URL#" \
  -e "s#^ADMIN_URL=.*#ADMIN_URL=$ADMIN_URL#" \
  -e "s#^PORT=.*#PORT=$PORT#" \
  "$runtime_dir/server.env"

trap restore_worktree EXIT INT TERM HUP

remove_link "$server_env"
ln -s "$runtime_dir/server.env" "$server_env"

write_next_launcher client "$client_port"
write_next_launcher web "$web_port"
write_next_launcher admin "$admin_port"

bun run dev
