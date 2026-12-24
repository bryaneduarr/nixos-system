def variant:
  { name: ., is_musl: test("-musl(-|$)"), is_baseline: test("-baseline(-|$)"),
    family: gsub("-(musl|gnu|glibc|baseline)(?=-|$)"; "") };

def label_unused:
  map(variant) | group_by(.family)[]
  | sort_by(.is_musl != $needs_musl, .is_baseline != $needs_baseline)
  | to_entries[] | { key: .value.name, value: (.key > 0) };

.packages as $packages
| [$packages[][2].optionalDependencies? // empty | keys
  | map(select($packages[.][2]? | .os == "linux" and .cpu == $cpu)) | label_unused]
| from_entries
