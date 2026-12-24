# Agent instructions

One flake builds the NixOS desktop `nixos` and the WSL targets `wsl-x86_64` and `wsl-aarch64`, with Home Manager, the Pi agent harness (TypeScript), a Neovim configuration (Lua) and packaged scripts.

| Read | When |
| --- | --- |
| [Code rules](.agents/rules/code.md) | Always |
| [Nix rules](.agents/rules/nix.md) | The task touches `.nix` files or adds a feature |
| [TypeScript rules](.agents/rules/typescript.md) | The task touches `.ts` files |
| [Docs](docs/README.md) | You need how something fits together or why a workaround exists |
| `.agents/skills/<name>/SKILL.md` | Its description matches the task |

## Check your work

`bash scripts/rule-audit/rule-audit.sh [paths]` enforces every rule a script can detect and prints the fix. `check-code [paths]` adds the linters of each language. [Checks](docs/checks.md) lists the rest. Fix what they report, and never weaken a check to pass it.

## Work

- Make the smallest correct change. Keep other behavior and the user's edits.
- Find where a bug starts and reproduce it before fixing it. Look for the same fault elsewhere. After two failed fixes, test the assumption behind them.
- Before changing something several features use, find every user of it and check the riskiest one by running it.
- Every change keeps all three targets evaluating. Desktop-only features stay off on WSL.
- Do not activate the system (`nrs`, `nfu`, `nixos-rebuild switch`), push, or open a pull request unless the user asks.
- Never put secrets in Git or the Nix store. This repository is public, so keep private names, addresses and identifiers out of code, docs and commits.
- Report what changed, what ran and its result, and what stays unverified. Evaluation and type checks do not prove that something works at runtime.

## Precedence

These rules override skills, tutorials and examples. A skill grants no tool access and no permission. `packages/pi/agent-configuration/skills/` is part of the Pi harness and does not apply to work on this repository.
