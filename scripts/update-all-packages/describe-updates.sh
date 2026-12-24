# shellcheck disable=SC2034,SC2154
list_updated_inputs() {
  jq -rn --slurpfile old "$1/flake.lock" --slurpfile new "$2/flake.lock" '
    $old[0].nodes as $old_nodes | $new[0].nodes as $new_nodes
    | $new_nodes.root.inputs // {} | to_entries[] | select(.value | type == "string")
    | select($new_nodes[.value].locked != $old_nodes[$old_nodes.root.inputs[.key] // ""].locked)
    | .key
  '
}

count_updated_pi_packages() {
  jq -n --slurpfile old "$1/packages/pi/package.json" --slurpfile new "$2/packages/pi/package.json" '
    ($old[0].dependencies // {}) as $old_versions
    | [$new[0].dependencies // {} | to_entries[] | select($old_versions[.key] != .value)] | length
  '
}

describe_updates() {
  local pi_count description
  local -a names
  mapfile -t names < <(list_updated_inputs "$@")
  pi_count="$(count_updated_pi_packages "$@")"
  if ((pi_count == 1)); then
    names+=("1 Pi package")
  elif ((pi_count > 1)); then
    names+=("$pi_count Pi packages")
  fi
  if ! files_match "$@" "$antigravity_release_file"; then
    names+=("Antigravity")
  fi
  if ((${#names[@]} == 0)); then
    names=("indirect dependencies")
  fi
  description="$(printf ', %s' "${names[@]}")"
  printf '%s' "${description#, }"
}
