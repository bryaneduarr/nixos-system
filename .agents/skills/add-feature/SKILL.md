---
name: add-feature
description: "Add a feature, or change what an existing one does: where the files go, which edge cases to cover by default, how to prove that it works, and what to record. Use for any request that adds or changes behavior."
---

# Add or change a feature

## 1. Understand

- Write one sentence that says what the user sees when it works. If you cannot, use [thinking-distill](../thinking-distill/SKILL.md).
- Search for code that already does part of it, and read [decisions](../../../docs/decisions.md) and [known limits](../../../docs/known-limits.md) for the same topic. Do not repeat a rejected option without new facts.
- List every user of what you are going to change.

## 2. Place

The [Nix rules](../../rules/nix.md) show the layout. Choose the first line that fits:

| The feature | Goes in |
| --- | --- |
| Changes how an existing program behaves | The folder of that program |
| Installs or configures one program | `packages/<name>/` |
| Runs in the background for the whole system | `services/<name>/` |
| Is a command written here | `scripts/<name>/` |
| Is a system setting without a program | `system/<name>/` |

Enable it in each host that needs it. A desktop-only feature stays off on WSL.

## 3. Choose the edge cases

Go through the rows that apply. For each case, write a test or be able to say why it cannot happen.

| When it | Check by default |
| --- | --- |
| Reads input, a file or an answer | Missing, empty, malformed, very large, unknown name, spaces and non-ASCII characters in it |
| Writes a file | The user's own content stays, a second run changes nothing, a failure halfway leaves the old file |
| Starts a process | It fails, hangs, is stopped with Ctrl+C or killed, and leaves no child process behind |
| Uses the network | Offline, slow, an error status, a changed format |
| Can run twice | Two runs at the same time, two agents or worktrees |
| Starts with the system | First start, no network yet, no monitor, restart after a crash |
| Is a Nix module | Enabled, disabled, all three targets, an invalid option value |
| Touches a secret | It stays out of Git, the Nix store, logs and process arguments |
| Shows text on screen | Narrow terminal, no terminal, control characters in foreign text |

## 4. Build and prove

1. For a bug, write the test first and see it fail. For a feature, write the test with the first behavior.
2. Test the decision, not the setting: run the real script with stubbed commands, as `scripts/system-target/stubbed-script-check.nix` does, or evaluate the real target. Start an installed program from its installed layout.
3. Break the code on purpose once and see the test fail. A test that cannot fail is worth nothing.
4. If the feature shows something, look at it: take a picture as [checks](../../../docs/checks.md#see-what-happened) describes, and open it.
5. Keep a test under 5 s. Wait for a condition, never for a fixed time.
6. Run `git add --intent-to-add` on new files, then `bash scripts/verify/verify.sh`. If the feature has a service or runs at activation, also run `bash scripts/verify/boot-check/boot-check.sh nixos`.

## 5. Record

- Update the affected page in `docs/`. Add a row to [decisions](../../../docs/decisions.md) when you rejected an option that someone could try again.
- Report what changed, the checks and their result, and what only the user can confirm after activation, with the exact step.

It is done when `verify.sh` passes, each edge case above has a test or a reason, and the docs describe the new behavior.
