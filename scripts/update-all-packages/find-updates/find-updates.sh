# shellcheck disable=SC2034,SC2154
print_matching_packages() {
  awk -F '\t' -v wanted="${1,,}" '
    {
      short_name = tolower($2)
      sub(/^@[^\/]*\//, "", short_name)
      if (tolower($1) == wanted || tolower($2) == wanted) exact[++exact_count] = $0
      else if (short_name == wanted || index(" " $5 " ", " " wanted " ")) similar[++similar_count] = $0
    }
    END {
      for (i = 1; i <= exact_count; i++) print exact[i]
      if (!exact_count) for (i = 1; i <= similar_count; i++) print similar[i]
      exit !(exact_count + similar_count)
    }
  ' "$2"
}

print_unknown_packages() {
  printf 'Unknown package: %s\nChoose a group or a package:\n' "$*"
  awk -F '\t' '
    !($1 in names) { order[++count] = $1; names[$1] = "" }
    $1 != $2 { names[$1] = names[$1] " " $2 }
    END {
      for (i = 1; i <= count; i++) {
        name = order[i]
        print "  " (names[name] == "" ? name : sprintf("%-16s%s", name, names[name]))
      }
    }
  ' "$run_directory/all-installed"
}

select_installed_packages() {
  local all="$run_directory/all-installed" name
  local -a unknown=()
  list_installed_packages >"$all"
  for name in "$@"; do
    print_matching_packages "$name" "$all" || unknown+=("$name")
  done >"$run_directory/selected"
  if ((${#unknown[@]} > 0)); then
    list_neovim_packages >>"$all"
    set -- "${unknown[@]}"
    unknown=()
    for name in "$@"; do
      print_matching_packages "$name" "$all" || unknown+=("$name")
    done >>"$run_directory/selected"
  fi
  if ((${#unknown[@]} > 0)); then
    print_unknown_packages "${unknown[@]}" >&3
    touch "$run_directory/unknown-names"
    exit 2
  fi
  sort -u "$run_directory/selected" >"$run_directory/installed"
}

find_updates() {
  if [[ -e "$run_directory/packages" ]]; then
    return 0
  fi
  if [[ ! -e "$run_directory/installed" ]]; then
    {
      list_installed_packages
      list_neovim_packages
    } >"$run_directory/installed"
  fi
  find_newest_versions "$run_directory/installed" >"$run_directory/packages.part"
  mv "$run_directory/packages.part" "$run_directory/packages"
}

print_packages() {
  local newer_color="" reset=""
  if [[ "$is_terminal" == true ]]; then
    newer_color="$color_accent"
    reset="$color_reset"
  fi
  awk -F '\t' -v newer_color="$newer_color" -v reset="$reset" '
    function shorten(version) { return version ~ /^[0-9a-f]{40}$/ ? substr(version, 1, 7) : version }
    function widen(column, text) { if (length(text) > width[column]) width[column] = length(text) }
    BEGIN { split("Group Package Installed Newest", cells, " "); for (i = 1; i <= 4; i++) { cell[0, i] = cells[i]; widen(i, cells[i]) } }
    {
      for (i = 1; i <= 4; i++) { cell[NR, i] = shorten($i); widen(i, cell[NR, i]) }
      is_newer[NR] = $5 == "newer" || $5 == "held"
      newer += is_newer[NR]
      failed += $5 == "failed"
    }
    END {
      for (row = 0; row <= NR; row++) {
        printf "%-*s  %-*s  %-*s  %s%s%s\n", width[1], cell[row, 1], width[2], cell[row, 2], width[3], cell[row, 3],
          is_newer[row] ? newer_color : "", cell[row, 4], is_newer[row] ? reset : ""
      }
      printf "\n%d of %d can be updated.\n", newer, NR
      if (failed) {
        printf "%d could not be checked. Try again when you are online.\n", failed
        exit 1
      }
    }
  ' "$run_directory/packages"
}

newer_packages() {
  awk -F '\t' -v groups=" $* " '$5 == "newer" && index(groups, " " $1 " ")' "$run_directory/packages"
}

newer_groups() {
  newer_packages "$@" | cut -f 1 | uniq
}
