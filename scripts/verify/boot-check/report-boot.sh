problems=0

report_problem() {
  problems=$((problems + 1))
  printf 'problem: %s\n' "$1"
}

is_starting() {
  systemctl list-jobs --no-legend | grep --invert-match --quiet -E 'boot-report|multi-user|graphical'
}

for _ in {1..60}; do
  if ! is_starting; then
    break
  fi
  sleep 0.5
done

for unit in $EXPECTED_UNITS; do
  if systemctl --quiet is-active "$unit"; then
    printf 'active: %s\n' "$unit"
  else
    report_problem "$unit does not run"
  fi
done

while read -r unit _; do
  report_problem "$unit failed"
  journalctl --boot --unit "$unit" --no-pager --lines 20 --output cat
done < <(systemctl list-units --failed --no-legend --plain)

for command in nvim herdr pi evidence nrs; do
  if path="$(timeout 20 su - bryaneduarr --command "zsh -ic 'command -v $command'" 2>/dev/null)"; then
    printf 'installed: %s\n' "$path"
  else
    report_problem "the account cannot start $command"
  fi
done

if su - bryaneduarr --command 'sudo --non-interactive true' >/dev/null 2>&1; then
  report_problem "sudo asks for no password"
fi

if ((problems == 0)); then
  echo "The system works."
fi
