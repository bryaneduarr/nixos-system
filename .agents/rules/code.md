# Code rules

These apply to every language. A rule marked "checked" is enforced by `rule-audit`, which prints the fix.

## Simplicity

- Build only what the task needs: no speculative options, layers or unused settings. Keep validation and error handling.
- Prefer Nix over scripts, Bash for short glue, and TypeScript run by Bun for parsing, state or branching. No new Python (checked).
- Keep the main flow readable from top to bottom. Extract a function when its name explains something, not to forward a call.
- Declare values once and keep them immutable. Leave nothing unused. A script or module that no other file names is reported (checked).

## Files and folders

- At most 200 lines per file and 10 files directly in a folder (checked). Aim for cohesive files of 80 to 200 lines, not many tiny ones.
- Split by responsibility and put a file with the feature that owns it. Add a folder only when several files form a distinct part.
- When a move gives files a better owner, update every import, path, test and document in the same change.
- Tests sit next to what they test, as `<subject>.test.<extension>`.

## Names

- A name says what a file, function or value does or holds, in kebab-case for files. A reader understands the code from names alone.
- Blocked (checked): `shared`, `common`, `utils`, `helpers`, `misc`, `main.*`, `index.*`, `default.nix` and `tests/` folders.
- Give each part of a long condition its own named boolean.

## Reuse

- Search before writing. Code, constants and types used in more than one place live once, under a name that says what they do (repeated TypeScript constants and functions are checked).
- Name a literal that appears more than once. Text that mentions a value interpolates it.

## Comments and characters

- No comments in any language, Nix strings and configuration files included (checked). Only lines a tool reads stay, such as shebangs and linter directives.
- Make unclear code clear. A fact the code cannot show, such as why a workaround exists, goes in `docs/`.
- Use only characters a US International keyboard types (checked). Write icons and lines on screen as escapes, such as `\u2500`, or in Nix `builtins.fromJSON "\"\\uf013\""`.

## Docs and text

- Docs live in `docs/`, short, with a diagram where it helps. Update the affected page in the same change, and write about the present, not about what was removed. A rejected option goes in [decisions](../../docs/decisions.md).
- Text for people follows the [writing skill](../skills/writing/SKILL.md).
- Examples use neutral values such as `example@example.com`.

## Shell

- Package commands with `writeShellApplication` and list what they need in `runtimeInputs`. Scripts run directly start with `#!/usr/bin/env bash` and `set -euo pipefail`.
- Quote expansions, use arrays for arguments and `local` in functions. Print errors to standard error and exit nonzero. Never hide a failure.

## Tests

- Test behavior that can break: decisions, data changes, process control and fixed bugs. Skip constants and plain settings.
- Tests never activate the system or touch real user state.
- See each new test fail once, by breaking the code. A test takes at most 5 s and waits for a condition, not for a fixed time. A virtual machine is only for what stubs cannot show.
- The [add-feature skill](../skills/add-feature/SKILL.md) lists the edge cases to cover by default.

## Neovim

- `nvim/` stays plain Lua with lazy.nvim and Mason. Settings go in `lua/config/`, plugin specs with their keymaps in `lua/plugins/`.
- Every mapping has a `desc`, every autocommand a named group. Never edit `lazy-lock.json` by hand.
- lua-language-server reports nothing. Fix a diagnostic instead of disabling it (checked).

## Dependencies

- Add external sources as flake inputs or fetchers with a hash. Add a package in the module of the feature that uses it.
- Never edit a lockfile by hand, and do not update unrelated versions.

## Commits and pull requests

- Conventional Commits, one purpose each, ordered so that every commit evaluates. The title has at most 50 characters, body lines 72, and the body says why. No AI attribution (all checked).
- Use the [commit](../skills/commit-done/SKILL.md) and [pull request](../skills/pr/SKILL.md) skills.
