# Checks

```sh
bash scripts/verify/verify.sh
```

This runs every check of the repository, several at a time, and prints the time of each one. It is the last step of every change. Give it part of a name to run fewer: `verify.sh herdr`.

| Command | What it checks | Usual time |
| --- | --- | --- |
| `bash scripts/verify/verify.sh` | Everything below | 10 to 20 s, 60 s at most |
| `bash scripts/rule-audit/rule-audit.sh [paths]` | Repository rules in all files, or only in the given paths | 0.2 s |
| `check-code [paths]` | The same rules plus the linters of each language, for changed files or the given paths | 1 to 15 s |
| `nix flake check` | That all three targets evaluate, repository rules, the types, linters and tests of each TypeScript project, and a [live Pi session](pi.md#check) | 2 to 8 s |
| `bash scripts/verify/boot-check/boot-check.sh nixos` | That the whole system starts in a virtual machine | 20 s |
| `nix eval --impure --json --file <path>.test.nix` | One Nix test file. It must print `true` | 1 s |

`nix run .#check-code` works without an installed system. A fresh clone needs only Nix.

## Time and processor use

- Nix keeps the result of a check until one of its inputs changes. A change to one feature repeats only the checks that read it.
- `verify.sh` starts at most half as many checks as there are processors, and fewer when less than 2 GB of memory is free for each.
- A check is stopped after 5 minutes. When a run takes more than 60 s, `verify.sh` says so. This is normal once after an update of nixpkgs or of the Pi packages. If it happens again, make the slowest check smaller.
- The test with a real browser takes about 57 s in a virtual machine. It repeats only when `agent-chrome` or nixpkgs changes.
- All failures appear in one run, so one fix round covers them all. Each shows its last 40 lines. The full logs stay in `~/.cache/nixos-system/verify` for a week.

## On GitHub

`.github/workflows/checks.yml` runs `verify.sh` on a fresh x86_64 machine for each push to `main` and each pull request. On an aarch64 machine it runs `nix flake check`, because the other tests read the x86_64 desktop.

- The flake checks run first, outside `verify.sh`. A fresh machine compiles Herdr, because no public cache has our patched version, and that takes longer than the 5 minutes `verify.sh` gives a check.
- It costs nothing. GitHub does not count minutes on its standard machines for public repositories. If the repository becomes private, a monthly limit applies.
- It stores nothing: no artifacts, no packages and no cache. The 500 MB limit of GitHub counts only artifacts and packages.
- A new push stops the run of the previous one, so only the latest version is checked.
- Dependabot proposes new versions of the two actions once a month, in one pull request.

## See what happened

Agents can check their work without `sudo`. The `evidence` command writes text to read and PNG files to look at:

| Question | Command |
| --- | --- |
| Did the last `nrs` work, and what fails on this machine? | `evidence system` |
| What does the desktop look like? On WSL, the Windows desktop | `evidence screen` |
| What does a terminal program look like, and how did it end? | `evidence terminal <command> [argument...]` |
| What does a web page look like? | The `chrome-isolated` MCP server, or Playwright on WSL |
| What does Pi look like with this checkout? | `nix build .#checks.x86_64-linux.pi-live-session`, then open `result/` |
| Why did a service fail? | `journalctl --user --unit <name>`, or without `--user` for a system service |

- Reading the system journal needs the `wheel` group, which the account has.
- `evidence terminal` waits until the screen stops changing, 6 seconds at most. It has no input, so drive an interactive program with `tmux`.
- `evidence screen` shows whatever is open. Pictures stay on this machine, in a folder only the user can read, for a week.

## Start the system without `sudo`

`boot-check.sh nixos` builds the system of this checkout, starts it in a virtual machine without network, and prints a report. It fails when a service fails, when Home Manager does not finish, when the account cannot start its tools, or when `sudo` asks for no password. Run it after changing a service, a login, the account or activation, and after updating nixpkgs. It needs the packages of the whole system, so it is not part of `verify.sh`.

It covers no graphics card, monitor, sound, sign-in to Tailscale or data on the real disk. For `wsl-x86_64` it leaves out the Windows part. What is left for the user is `nrs`, and afterwards `evidence system` shows whether it worked.

## Compare a refactor

The same `drvPath` before and after a change means that the system is identical:

```sh
nix eval --raw .#nixosConfigurations.nixos.config.system.build.toplevel.drvPath
```

Replace `nixos` with `wsl-x86_64` or `wsl-aarch64` for the others.

## rule-audit

It needs only Bun, and gets it through Nix when it is not installed, so it works in a fresh checkout. Each problem prints its file, line and fix. `--summary` prints counts per area and rule, and `--commits main..HEAD` checks commit messages.

[exemptions.ts](../scripts/rule-audit/exemptions.ts) lists the files that may break a rule, each with a reason. An entry that no longer matches anything is reported, so the list stays short.

The rules are in `scripts/rule-audit/rules/`, and the readers that find comments in each language are in `scripts/rule-audit/comments/`. Shell, Lua, CSS and configuration text inside Nix strings is read as its own language.

The linters skip files that `.gitattributes` marks as `linguist-generated`.

## Limits

- The aarch64 target is evaluated everywhere, but its checks run only on an aarch64 machine, which GitHub provides. Nothing emulates one.
- The Neovim test checks the types of the configuration and starts it, with every plugin at its locked version. It has no network, so it does not cover language servers, Mason tools or downloaded grammars.
- HTML has no command-line linter, and C files need a compile database. `check-code` lists such files as unchecked.
- Outside `verify.sh`, `check-code` runs `tsc` and `knip` only where `bun install` has been run. Run it again after an update, or they report false errors. It checks Lua types only when the Neovim plugins are installed.
- Evaluation shows that the settings are valid, not that a program works after activation.
