# shellcheck disable=SC2034,SC2154
readonly offline_messages="Could not resolve host|Could not connect to server|Couldn't connect to server|don't have Internet access|DNSResolveFailed|ConnectionRefused|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|Network is unreachable|Temporary failure in name resolution"

read_step_log() {
  if [[ -f "$run_directory/failed-job.log" ]]; then
    cat "$run_directory/failed-job.log"
  else
    tail -c "+$((step_log_start + 1))" "$log_file"
  fi | sed -E $'s/\e\\[[0-9;]*[A-Za-z]//g; s/\r/\\n/g'
}

package_name() {
  local name="${1##*/}"
  name="${name%.drv}"
  if [[ "$name" =~ ^[0-9a-z]{32}-(.+)$ ]]; then
    name="${BASH_REMATCH[1]}"
  fi
  if [[ "$name" =~ ^(.+)-[0-9][0-9A-Za-z.+_]*(-.*)?$ ]]; then
    name="${BASH_REMATCH[1]}${BASH_REMATCH[2]}"
  fi
  printf '%s' "$name"
}

failed_derivation() {
  awk -F "'" '
    found { next }
    /error: hash mismatch in fixed-output derivation|error: builder for/ { print $2; found = 1 }
    /error: Cannot build/ { derivation = $2 }
    /^ *Reason: builder/ { print derivation; found = 1 }
  '
}

explain_builder_failure() {
  local builder_output cause
  builder_output="$(sed -nE 's/^ +> ?//p')"
  cause="$(grep -iE -m 1 'error|fatal|not found|cannot|failed' <<<"$builder_output" || true)"
  if [[ -z "$cause" ]]; then
    cause="$(sed '/^ *$/d' <<<"$builder_output" | tail -n 1)"
  fi
  printf '%s' "${cause:-the build failed}"
}

explain_evaluation_failure() {
  awk -v checkout="$repo_root" '
    /^ *- / && in_assertions && !found { sub(/^ *- /, ""); message = $0; found = 1 }
    /^ *(error: *)?Failed assertions:$/ { in_assertions = 1 }
    /^ *error: ./ && !found { sub(/^ *error: /, ""); sub(/ Definition values:$/, ""); message = $0; place = "" }
    match($0, /-source\/[^:]+:[0-9]+/) && message != "" && place == "" && !found {
      candidate = substr($0, RSTART + 8, RLENGTH - 8)
      path = candidate
      sub(/:[0-9]+$/, "", path)
      if ((getline line < (checkout "/" path)) >= 0) place = " (" candidate ")"
      close(checkout "/" path)
    }
    END { print message place }
  '
}

explain_failure() {
  local output derivation cause
  output="$(read_step_log)"
  derivation="$(failed_derivation <<<"$output")"
  if grep -qE '^error: hash mismatch' <<<"$output"; then
    cause="hash mismatch in $(package_name "$derivation")"
  elif [[ -n "$derivation" ]]; then
    cause="$(package_name "$derivation"): $(explain_builder_failure <<<"$output")"
  elif grep -qE '^ *(error:|- )' <<<"$output" && grep -qE '^error:' <<<"$output"; then
    cause="$(explain_evaluation_failure <<<"$output")"
  fi
  if [[ -z "${cause:-}" ]]; then
    cause="$(sed -nE 's/^.*following units failed: (.+)$/\1 did not start/p' <<<"$output" | head -n 1)"
  fi
  if [[ -z "$cause" ]]; then
    cause="$(grep -iE -m 1 'error|fatal|failed|cannot|missing' <<<"$output" || sed '/^ *$/d' <<<"$output" | tail -n 1)"
  fi
  cause="${cause#error: }"
  printf '%s' "${cause:-the step stopped without a message}"
}

is_offline() {
  local address
  if ! read_step_log | grep -E "$offline_messages" >/dev/null; then
    return 1
  fi
  for address in https://cache.nixos.org https://registry.npmjs.org; do
    if curl -sS --head --max-time 3 --output /dev/null "$address" 2>/dev/null; then
      return 1
    fi
  done
}
