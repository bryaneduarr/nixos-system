---
name: commit-done
description: "Use when asked to organize project changes into separate Conventional Commits, propose commit messages, or commit completed work in dependency order."
---

# Commit completed work

Turn the requested changes into commits with one purpose each, in dependency order. This skill does not allow source edits, history rewriting or pushing.

## 1. Read the changes

- Read `git status --short`, the staged and unstaged diffs, and untracked files. Existing staging is not the final grouping.
- A request for all changes includes the user's own edits. List what you leave out.
- Stop for conflicts or secrets. Ask when the reason for a change is unclear; never invent one.

## 2. Group and order

- One purpose per commit, not one file or folder. Split separate hunks of one file when they serve different purposes, and keep changes that break without each other together.
- Default order: flake inputs and overlays; `system/`, `services/`, `packages/` and `scripts/` modules; `hosts/`; then code outside Nix. Real dependencies win over this order.
- Every commit evaluates with only its ancestors. Keep a manifest with its lockfile, and docs with the change they describe.

## 3. Write messages

`rule-audit --commit-message <file>` checks the format.

- `feat` adds a capability, `fix` corrects behavior, `refactor` keeps behavior, `perf` makes it faster, `style` changes formatting. Others are `docs`, `test`, `build`, `ci`, `chore` and `revert`.
- The scope is the feature, such as `herdr`, `pi`, `wsl` or `nvim`. The title uses an imperative verb and says something specific.
- The body explains the problem and the reason in the third person: "The handler now validates...". Do not list files.
- Mark a breaking change with `!` and a `BREAKING CHANGE:` footer that says what to do.

```text
fix(herdr): keep tab bar hidden after reload

The config reload reapplies the hidden tab bar setting so
new clients match the state of existing ones.
```

## 4. Show the plan and wait

List the commits in order. For each, give the full message, its files or hunks, and why it comes at that point. Add exclusions and the checks you will run. Wait for approval unless the user already approved committing without a plan, or a task brief tells you to commit.

## 5. Commit

- Check that HEAD and the files are unchanged since the plan. Stage exact paths or hunks, never `git add .`. Do not discard, stash or reset anything.
- Before each commit, read the staged diff and run `git diff --cached --check`.
- Stop on a failed check or hook and report it. Do not bypass it.
- Finish with the hashes and titles, the checks that ran, and what is left uncommitted.
