# shellcheck disable=SC2034,SC2154
record_failure() {
  printf '%s\t%s\n' "$1" "$2" >>"$run_directory/failures"
}

has_failures() {
  [[ -s "$run_directory/failures" ]]
}

record_unanswered_packages() {
  local unanswered
  unanswered="$(awk -F '\t' '$5 == "failed" { printf "%s%s", separator, $2; separator = ", " }' "$run_directory/packages")"
  if [[ -n "$unanswered" ]]; then
    record_failure "$unanswered" "the newest version could not be read"
  fi
}

record_updated_packages() {
  touch "$run_directory/failures"
  newer_packages "$1" | awk -F '\t' 'FILENAME != "-" { failed[$1]; next } !($2 in failed)' \
    "$run_directory/failures" - >>"$run_directory/updated"
}

try_update() {
  local name="$1" log="$run_directory/${1//\//-}.log"
  shift
  "$@" >"$log" 2>&1 || record_failure "$name" "$(failed_log="$log" explain_failure)"
  cat "$log"
}

update_together() {
  local command="$1" name
  shift
  if "$command" "$@"; then
    return 0
  fi
  if (($# == 1)); then
    return 1
  fi
  printf 'Trying each package on its own.\n'
  for name in "$@"; do
    try_update "${name%@[0-9]*}" "$command" "$name"
  done
}

run_jobs() {
  local finish_job="$1" group job log status finished=0 inputs_job=""
  local -A groups=()
  shift
  for group in "$@"; do
    "update_${group//-/_}" >"$run_directory/$group.log" 2>&1 &
    groups[$!]="$group"
    if [[ "$group" == inputs ]]; then
      inputs_job="$!"
    fi
  done
  while ((finished < $#)); do
    status=0
    wait -n -p job "${!groups[@]}" || status=$?
    group="${groups[$job]}"
    log="$run_directory/$group.log"
    cat "$log"
    if ((status != 0)); then
      record_failure "$group" "$(failed_log="$log" explain_failure)"
    else
      "$finish_job" "$group"
    fi
    unset "groups[$job]"
    finished=$((finished + 1))
    report_progress "$finished of $# ready"
  done
}

describe_updates() {
  awk -F '\t' -v groups="$*" '
    BEGIN {
      names["antigravity"] = "Antigravity"; names["engram"] = "Engram"; names["crawl4ai"] = "Crawl4AI"
      names["agent-chrome"] = "chrome-devtools-mcp"; names["t3code"] = "T3 Code"
      kinds["pi"] = "Pi package"; kinds["bun"] = "Bun package"; kinds["neovim"] = "Neovim plugin"
      kinds["mason"] = "Mason package"; kinds["tmux"] = "tmux plugin"
      group_count = split(groups, order, " ")
    }
    !index(" " groups " ", " " $1 " ") { next }
    {
      total++
      count[$1]++
      only = $4 ~ /^[0-9a-f]{40}$/ ? $2 : $2 " " $4
      if ($1 == "inputs") inputs = inputs (inputs == "" ? "" : ", ") $2
    }
    END {
      if (total == 1) { printf "%s", only; exit }
      for (i = 1; i <= group_count; i++) {
        group = order[i]
        if (!count[group]) continue
        text = group in names ? names[group] : group
        if (group == "inputs") text = inputs
        if (group in kinds) text = count[group] " " kinds[group] (count[group] == 1 ? "" : "s")
        printf "%s%s", separator, text
        separator = ", "
      }
    }
  ' "$run_directory/updated"
}
