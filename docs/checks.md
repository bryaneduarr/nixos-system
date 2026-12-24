# Checks

| Command | What it checks |
| --- | --- |
| `bash scripts/rule-audit/rule-audit.sh [paths]` | Repository rules in all files, or only in the given paths |
| `check-code [paths]` | The same rules plus the linters of each language, for changed files or the given paths |
| `nix flake check` | Repository rules, the checker's own tests, and the Pi harness |
| `nix eval --impure --json --file <path>.test.nix` | One Nix test file |

To check that a target evaluates without building it:

```sh
nix eval .#nixosConfigurations.nixos.config.system.build.toplevel.drvPath
```

Replace `nixos` with `wsl-x86_64` or `wsl-aarch64` for the others. The same `drvPath` before and after a change means the system is identical.

## rule-audit

It needs only Bun, and gets it through Nix when it is not installed, so it works in a fresh checkout. Each problem prints its file, line and fix. `--summary` prints counts per area and rule, and `--commits main..HEAD` checks commit messages.

[exemptions.ts](../scripts/rule-audit/exemptions.ts) lists the files that may break a rule, each with a reason. An entry that no longer matches anything is reported, so the list stays short.

The rules are in `scripts/rule-audit/rules/`, and the readers that find comments in each language are in `scripts/rule-audit/comments/`. Shell, Lua, CSS and configuration text inside Nix strings is read as its own language.

## Limits

- The aarch64 checks run only on an aarch64 machine. Nothing emulates one.
- HTML has no command-line linter, and C files need a compile database. `check-code` lists such files as unchecked.
- `check-code` runs `tsc` and `knip` only where `bun install` has been run.
- Evaluation shows that the settings are valid, not that a program works after activation.
