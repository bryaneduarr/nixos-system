# shellcheck disable=SC2034,SC2154
request_git_references() {
  local source="${1#git+}" answer="$2"
  local -a arguments=("$source" HEAD)
  if [[ "$source" == *"#"* ]]; then
    arguments=(--tags "${source%%#*}")
  fi
  if GIT_TERMINAL_PROMPT=0 timeout 20 git ls-remote "${arguments[@]}" >"$answer.part"; then
    mv "$answer.part" "$answer"
  fi
}

unpack_mason_registry() {
  if [[ -s "$1.zip" ]]; then
    gzip -dc <"$1.zip" | jq 'map({ key: .name, value: .source.id }) | from_entries' >"$1"
  fi
}

request_versions() {
  local answers="$2" index=0 mason_index="" source
  local -a downloads=()
  while IFS= read -r source; do
    case "$source" in
      git+*) request_git_references "$source" "$answers/$index" & ;;
      *.zip)
        mason_index="$index"
        downloads+=("url = \"$source\"" "output = \"$answers/$index.zip\"")
        ;;
      https://*) downloads+=("url = \"$source\"" "output = \"$answers/$index\"") ;;
    esac
    index=$((index + 1))
  done <"$1"
  if ((${#downloads[@]} > 0)); then
    printf '%s\n' "${downloads[@]}" | curl --silent --show-error --fail --location --compressed --retry 2 \
      --max-time 20 --parallel --parallel-max 100 --remove-on-error \
      --header "Accept: application/json" --config - || true
  fi
  wait
  unpack_mason_registry "$answers/$mason_index"
  rm -f "$answers"/*.part "$answers"/*.zip
}

find_newest_versions() {
  local installed="$1" sources="$run_directory/sources" answers="$run_directory/answers" answer
  rm -rf "$answers"
  mkdir "$answers"
  : >"$answers/none"
  cut -f 4 "$installed" | sort -u >"$sources"
  request_versions "$sources" "$answers"
  for answer in "$answers"/*; do
    printf '\n' >>"$answer"
  done
  jq -rRn --rawfile rows "$installed" --rawfile sources "$sources" \
    -f "$script_directory/find-updates/choose-versions.jq" "$answers"/*
}
