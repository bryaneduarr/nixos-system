---
name: finish-feature
description: "Finish a feature with ordered commits, one approval, a GitHub pull request, and safe local cleanup back to main. Use only when explicitly asked to run this complete workflow."
disable-model-invocation: true
---

# Finish a feature

Combine [commit-done](../commit-done/SKILL.md) and [pr](../pr/SKILL.md) with a push and local cleanup. The user approves one plan, and that approval covers only what the plan shows.

Never force, rewrite history, bypass hooks, stash, reset hard or run `git clean`. When something is unexpected, stop, keep the work and report it.

## 1. Inspect

- Plan the commits as commit-done describes. Record the branch, HEAD, worktrees and existing commits since `main`.
- Check that `gh` is signed in, fetch the remote, and find an existing pull request for the branch. If one exists, report it and ask.
- Choose the branch: reuse a suitable one, or propose `<type>/<feature-name>` from the current HEAD.

## 2. Ask once

Show the commit plan, the branch, the remote and base `main`, the pull request title, the checks, and the exact cleanup: which checkout stays, which branch and worktree go. Say that `main` does not contain the feature until the merge. Then ask for approval and wait. Ask again if any of this changes.

## 3. Commit and publish

1. Commit the approved plan and run the checks. `git status --porcelain` must be empty.
2. Push only the feature branch: `git push --set-upstream <remote> <branch>`.
3. Write the body to a temporary file, then run `gh pr create --base main --head <branch> --title "<title>" --body-file <file>`.
4. Read the pull request back and compare its base, head commit and state. If creation failed or is unclear, look for it before trying again.

## 4. Clean up

Clean up only after the remote branch holds the final commit and the pull request is open.

- Every affected checkout must be clean. Look at ignored files too, because removing a worktree deletes them. If any matter, keep the worktree and say so.
- In the primary checkout, switch to `main` and run `git merge --ff-only <remote>/main`. If `main` has local commits or is checked out elsewhere, stop.
- For a linked worktree, leave it first, then run `git worktree remove <path>` from the primary checkout. Never remove a locked worktree or one that belongs to another task.
- Delete the local branch with `git branch -d`. If Git refuses, keep it. The remote branch stays.

Finish with the pull request link, the commits, the checks that ran, what remains unverified, and anything that was not cleaned up.
