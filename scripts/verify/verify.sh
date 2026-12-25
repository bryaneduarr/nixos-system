#!/usr/bin/env bash
set -euo pipefail

readonly usage="Usage: verify.sh [name...]
  Runs every check of the repository, or only those whose name contains one of the given texts.
  A Nix test passes only when it evaluates to true."
readonly time_budget_seconds=60
readonly check_limit_seconds=300
readonly kilobytes_per_check=2000000
readonly failure_lines=40
readonly keep_log_days=7

program="$(readlink -f "${BASH_SOURCE[0]}")"
cd "$(dirname "$program")/../.."

list_checks() {
  printf 'flake\nlinters\n'
  git ls-files -- '*.test.nix'
}

select_checks() {
  local check text
  while IFS= read -r check; do
    for text in "$@"; do
      if [[ "$check" == *"$text"* ]]; then
        printf '%s\n' "$check"
        break
      fi
    done
  done < <(list_checks)
}

check_flake() {
  nix flake check --print-build-logs
}

check_linters() {
  local -a files
  mapfile -t files < <(git ls-files -- ':!*.ts')
  nix run .#check-code -- "${files[@]}"
}

check_nix_test() {
  local result
  result="$(nix eval --impure --json --file "$1")"
  if [[ "$result" != true ]]; then
    printf 'The test must evaluate to true, but it returned:\n%s\n' "$result"
    return 1
  fi
}

run_check() {
  case "$1" in
    flake) check_flake ;;
    linters) check_linters ;;
    *) check_nix_test "$1" ;;
  esac
}

count_parallel_checks() {
  local by_processor by_memory
  by_processor=$(($(nproc) / 2))
  by_memory=$(($(awk '/^MemAvailable:/ { print $2 }' /proc/meminfo) / kilobytes_per_check))
  printf '%s\n' "$by_processor" "$by_memory" | sort -n | head -n 1 | awk '{ print ($1 < 1 ? 1 : $1) }'
}

start_check() {
  local check="$1" log="$log_directory/${1//\//_}"
  timeout "$check_limit_seconds" bash "$program" --one "$check" >"$log" 2>&1 &
  running[$!]="$check"
  started["$check"]="$SECONDS"
}

finish_check() {
  local job status=0 check
  wait -n -p job "${!running[@]}" || status=$?
  check="${running[$job]}"
  unset "running[$job]"
  if ((status == 0)); then
    printf '+ %3ss  %s\n' "$((SECONDS - started["$check"]))" "$check"
    return 0
  fi
  failed+=("$check")
  printf 'x %3ss  %s\n' "$((SECONDS - started["$check"]))" "$check"
  if ((status == 124)); then
    printf 'It was stopped after %s seconds.\n' "$check_limit_seconds"
  fi
  tail -n "$failure_lines" "$log_directory/${check//\//_}" | sed 's/^/    /'
}

if [[ "${1:-}" == --one ]]; then
  run_check "$2"
  exit
fi

untracked="$(git ls-files --others --exclude-standard)"
if [[ -n "$untracked" ]]; then
  printf 'Nix does not see untracked files. Run git add --intent-to-add on them, or remove them:\n%s\n' "$untracked" >&2
  exit 1
fi

mapfile -t checks < <(if (($# > 0)); then select_checks "$@"; else list_checks; fi)
if ((${#checks[@]} == 0)); then
  printf 'No check matches: %s\n%s\n' "$*" "$usage" >&2
  exit 2
fi

logs="${XDG_CACHE_HOME:-$HOME/.cache}/nixos-system/verify"
mkdir -p "$logs"
find "$logs" -mindepth 1 -maxdepth 1 -mtime "+$keep_log_days" -exec rm -rf {} +
log_directory="$(mktemp -d "$logs/XXXXXX")"
declare -A running=() started=()
failed=()
parallel_checks="$(count_parallel_checks)"

for check in "${checks[@]}"; do
  if ((${#running[@]} == parallel_checks)); then
    finish_check
  fi
  start_check "$check"
done
while ((${#running[@]} > 0)); do
  finish_check
done

printf '\n%s of %s checks passed in %s s.\n' "$((${#checks[@]} - ${#failed[@]}))" "${#checks[@]}" "$SECONDS"
if ((SECONDS > time_budget_seconds)); then
  printf 'This took longer than the budget of %s s. Results are cached, so a second run shows the usual time.\n' "$time_budget_seconds"
fi
if ((${#failed[@]} > 0)); then
  printf 'failed: %s\n' "${failed[@]}"
  printf 'Full logs: %s\n' "$log_directory"
  exit 1
fi
rm -rf "$log_directory"
