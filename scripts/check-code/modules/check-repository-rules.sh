readonly DEFAULT_BRANCH="main"

check_repository_rules() {
  run_check "rule-audit" rule-audit "$@"
  if git rev-parse --verify --quiet "refs/heads/$DEFAULT_BRANCH" >/dev/null; then
    run_check "commit messages since $DEFAULT_BRANCH" rule-audit --commits "$DEFAULT_BRANCH..HEAD"
  fi
}
