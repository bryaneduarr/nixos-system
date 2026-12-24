def numbers_and_words: [scan("[0-9]+|[A-Za-z]+") | . as $part | (tonumber? // $part)];

def version_order:
  sub("^v"; "") | sub("\\+.*$"; "") | capture("^(?<release>[^-]*)(-(?<suffix>.*))?$")
  | [(.release | numbers_and_words), (if .suffix then 0 else 1 end), (.suffix // "" | numbers_and_words)];

def release_line: version_order[0][0];

def channel: (capture("^v?[0-9.]+-(?<name>[A-Za-z]*)") // { name: "stable" }).name;

def tagged_versions($channel):
  if $channel == "stable" then .latest
  else .[$channel], (.[] | select(test("^[0-9.]+-\($channel)[-.0-9]*$")))
  end;

def published_versions($package):
  . as $answer
  | (fromjson? // null) as $json
  | if $json == null then scan("refs/tags/([^\\s^]+)")[0]
      | select(sub("^v"; "") | startswith($package.source | sub("^[^#]*#"; "") | rtrimstr("*")))
    elif $package.group == "mason" then $json[$package.name] | sub("[?#].*$"; "") | sub("^.*@"; "") | @urid
    elif $json | has("tag_name") then $json.tag_name
    elif $json | has("results") then $json.results[].name | select(test("^[0-9]+\\.[0-9]+\\.[0-9]+$"))
    elif $json | has("sha512") then $json.version
    else $json | tagged_versions($package.installed | channel)
    end
  | strings;

def newest_version($package):
  if $package.installed | test("^[0-9a-f]{40}$") then first(scan("[0-9a-f]{40}"))
  else [published_versions($package) | select(channel == ($package.installed | channel))] | max_by(version_order)
  end;

def is_newer($installed):
  if test("^[0-9a-f]{40}$") then . != $installed else version_order > ($installed | version_order) end;

(reduce inputs as $line ({}; .[input_filename | sub(".*/"; "")] += $line + "\n")) as $answers
| ($sources | split("\n") | to_entries | map({ key: .value, value: "\(.key)" }) | from_entries) as $files
| $rows | rtrimstr("\n") | split("\n")[] | split("\t")
| { group: .[0], name: .[1], installed: .[2], source: .[3] } as $package
| $answers[$files[$package.source] // ""] as $answer
| (if $answer then $answer | newest_version($package) else null end) as $newest
| (if $answer == null then "failed" elif $newest == null then "current"
   elif $newest | is_newer($package.installed) | not then "current"
   elif $package.group == "engram" and ($newest | release_line) != ($package.installed | release_line) then "held"
   else "newer" end) as $state
| [$package.group, $package.name, $package.installed, $newest // (if $answer then $package.installed else "?" end), $state]
| @tsv
