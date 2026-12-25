port_in_use() {
  [[ -n "$(ss -H -ltn "sport = :$1")" ]]
}
