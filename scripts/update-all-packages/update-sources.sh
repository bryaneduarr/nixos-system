# shellcheck disable=SC2034,SC2154
readonly offline_detail="no internet connection"
readonly stale_input_messages='using (expired )?cached|continuing with the most recent version'
readonly pi_definition_file="packages/pi/pi-tools/pi-tools.nix"
readonly antigravity_release_file="packages/antigravity-cli/release.json"
readonly -a updated_files=(
  flake.lock
  packages/pi/package.json
  packages/pi/bun.lock
  packages/pi/package-lock.json
  "$pi_definition_file"
  "$antigravity_release_file"
)

copy_checkout() {
  local before="$1" updated="$2"
  mkdir "$before" "$updated"
  tar -C "$repo_root" --exclude=./.git --exclude=node_modules -cf - . | tar -C "$updated" -xf -
  (cd "$updated" && cp --parents flake.nix "${updated_files[@]}" "$before")
}

update_flake_inputs() {
  local flake_directory="$run_directory/flake" output="$run_directory/flake-update.txt"
  mkdir "$flake_directory"
  cp "$1/flake.nix" "$1/flake.lock" "$flake_directory"
  nix flake update --flake "path:$flake_directory" 2>&1 | tee "$output"
  if grep -qE "$stale_input_messages" "$output"; then
    printf 'error: a flake input could not be downloaded\n'
    return 1
  fi
  cp "$flake_directory/flake.lock" "$1/flake.lock"
}

run_update_jobs() {
  local updated="$1" job name status ready=0
  local -A names=()

  update_flake_inputs "$updated" >"$run_directory/flake inputs.log" 2>&1 &
  names[$!]="flake inputs"
  update_pi_packages "$updated" >"$run_directory/Pi packages.log" 2>&1 &
  names[$!]="Pi packages"
  update_antigravity_cli "$updated" >"$run_directory/Antigravity.log" 2>&1 &
  names[$!]="Antigravity"
  local -r total="${#names[@]}"

  while ((ready < total)); do
    status=0
    wait -n -p job "${!names[@]}" || status=$?
    name="${names[$job]}"
    if ((status != 0)); then
      cat "$run_directory/"*.log
      mv "$run_directory/$name.log" "$run_directory/failed-job.log"
      report_progress "$name failed"
      if is_offline; then
        report_progress "$offline_detail"
      fi
      return 1
    fi
    unset "names[$job]"
    ready=$((ready + 1))
    report_progress "$ready of $total ready"
  done
  cat "$run_directory/"*.log
}

files_match() {
  local file
  for file in "${@:3}"; do
    if ! cmp -s "$1/$file" "$2/$file"; then
      return 1
    fi
  done
}

save_updates() {
  local before="$1" updated="$2" file
  if ! files_match "$before" "$repo_root" "${updated_files[@]}"; then
    report_progress "the checkout was edited meanwhile"
    printf 'error: the checkout was edited during the update, so the update was not saved\n'
    return 1
  fi
  trap '' INT HUP TERM
  for file in "${updated_files[@]}"; do
    if ! cp -p "$updated/$file" "$repo_root/$file.updated"; then
      (cd "${repo_root:?}" && rm -f "${updated_files[@]/%/.updated}")
      return 1
    fi
  done
  for file in "${updated_files[@]}"; do
    mv -f "$repo_root/$file.updated" "$repo_root/$file"
  done
}

update_sources() {
  local before="$run_directory/before" updated="$run_directory/updated"
  copy_checkout "$before" "$updated"
  run_update_jobs "$updated"
  report_progress "Pi package hash"
  if ! pi_npm_hash_is_current "$before" "$updated"; then
    write_pi_npm_hash "$updated"
  fi
  if files_match "$before" "$updated" "${updated_files[@]}"; then
    report_progress "everything is already current"
    return 0
  fi
  save_updates "$before" "$updated"
  report_progress "$(describe_updates "$before" "$updated")"
}

update_checkout() {
  run_step Update "flake inputs, Pi, Antigravity" update_sources
  if ((step_status == 0)); then
    return 0
  fi
  if [[ "$step_detail" == "$offline_detail" ]]; then
    finish_run "Nothing was changed. Try again when you are online."
    exit "$step_status"
  fi
  finish_failed_run "$(explain_failure)" "Nothing was changed."
}
