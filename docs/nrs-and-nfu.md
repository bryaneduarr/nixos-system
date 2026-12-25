# nrs and nfu

`nrs` applies the checkout in `~/nixos-system` to this machine. `nfu` first updates everything in it, then does the same.

```mermaid
flowchart LR
  P[Password] --> C[Check]
  P -->|nfu| U[Update] --> C
  P -->|nfu| O[Tool updates in the background] --> T
  C -->|changed| B[Build] --> A[Activate] --> T[Tools]
  C -->|nothing changed| T
```

| Command | What it does | Password |
| --- | --- | --- |
| `nrs` | Builds and activates the checkout | Once, at the start |
| `nrs build` | Builds only, and links the result as `./result` | No |
| `nrs dry-build` | Lists what would be built or downloaded | No |
| `nfu` | Updates everything, builds and activates | Once, at the start |
| `nfu <name>...` | Updates only these packages or groups | Only when the system must be rebuilt |
| `nfu --list` | Lists every package with its installed and newest version, and changes nothing | No |

The machine selects its own target, see [targets](targets.md). `NIXOS_REBUILD_TARGET` overrides that. WSL builds use one job and two cores.

Options such as `--show-trace`, `--impure`, `--offline`, `--keep-going`, `--max-jobs` and `--cores` work with every command. With any other option, such as `--rollback`, the command goes to `nixos-rebuild` as it is and shows the full output.

## When something goes wrong

- The raw output of the last run is in `~/.cache/nixos-system/last-run.log`, and that of the run before in `previous-run.log`.
- A failed check or build changes nothing on the running system.
- Only one `nrs` or `nfu` runs at a time. A second one stops at once and changes nothing.
- Ctrl+C stops at once, except during Activate. A half finished switch is worse than a late stop, so that step ends first. A tool whose files are being replaced at that moment is finished too.
- Every package updates on its own. When one fails, `nfu` still updates the others, names the failed one with the reason, and ends with an error.
- `nfu` works on copies and writes the files of a group to the checkout only when that group was updated and built. If you edited one of those files meanwhile, it keeps your version.
- A Pi update that does not build leaves the old Pi versions in place.
- When the system build fails after the updates, the updated files stay in the checkout. Discard them with Git to go back. The tools outside the system are updated anyway.

## What nfu updates

`nfu` first asks for the newest version of every package, all at the same time, and then updates only those that are behind. A package stays on its channel: a stable version moves to the newest stable one, a nightly to the newest nightly, and the same for a beta or a preview. It never goes back to an older version.

| Group | Packages |
| --- | --- |
| `inputs` | The flake inputs |
| `pi` | The npm packages in `packages/pi`, read from its `package.json` |
| `antigravity`, `engram`, `zsh-completions`, `agent-chrome`, `crawl4ai` | One pinned version each |
| `agents`, `rule-audit` | The Bun projects in `scripts` |
| `bun` | Every package in `~/.bun`, also those installed by hand |
| `t3code` | The T3 Code desktop app and its command-line program |
| `neovim`, `mason`, `tmux` | Neovim plugins and syntax parsers, Mason packages, tmux plugins |

Only the first groups are part of the system. `bun`, `t3code`, `neovim`, `mason` and `tmux` update in the background from the start of the run, and the Tools step at the end waits for what is left. They run with the programs of the running system, because the build cannot change what they download.

`nfu` accepts a group, a package or the command it installs, such as `nfu bun`, `nfu knip` or `nfu claude`. With an unknown name it lists the valid ones.

T3 Code can stay open during its update. The app uses the new version after you reopen it. Its background service moves with `t3 service restart`, so do that when no thread is working.

These need a manual step:

- **A new major version of Engram** can change its database, so a full `nfu` only mentions it. Back up `~/.engram`, then run `nfu engram`.
- **The hash workaround for `typescript-language-server`** and the Vim spell files have no version to compare.
- **Neovim plugins with a fixed tag or commit** stay there.
- **Old Crawl4AI images** stay on disk. Remove them with `docker image rm`.

## Bun tools

`custom.bun` lists the tools that Bun installs globally. Starting the computer installs nothing, so it does not wait for the network. `nrs` and `nfu` install the tools that are missing, which also covers a new machine.

`bun-global-tools missing|install` does that. It shares the lock `~/.cache/bun-maintenance.lock` with `nfu` and the daily cache cleanup, so they never run together. Bun skips the install scripts of packages it does not trust. `opencode-ai` and `tree-sitter-cli` need theirs to download their program, so they are installed as trusted.

Some packages offer one program per processor and system library and let Bun choose. Bun recognizes only part of them: it downloads the builds for processors without AVX2, and those for the musl library when the package does not declare it. Before an install, `install-global-packages.sh` lets Bun resolve the packages without downloading them, finds the builds this computer cannot use, and points them to an empty local package through `overrides` in `~/.bun/install/global/package.json`. Your own overrides in that file stay.

## Why it works this way

- `nrs` and `nfu` run their scripts from the checkout, because they build and change the working copy. Moving `rebuild.sh` or `update-all-packages.sh` breaks the commands that are already installed.
- `nix path-info --derivation` evaluates the system because Nix remembers its result, so an unchanged checkout is recognized at once. `nix eval` starts over every time. The check reads a copy without the files Git ignores: `node_modules` would be read and hashed at every run, and private files would reach the Nix store, which every user can read.
- GitHub limits how often its API answers. `nfu` reads the commit feeds and release pages instead, which have no such limit.
- `nfu` keeps the packages Bun downloaded. The daily cleanup empties that cache.
- The new system activates itself with its own `nixos-rebuild`, so an old machine does not need to know the newest options.
- The password goes through a pipe to `sudo` and nowhere else.
- The Antigravity manifests already contain the SHA-512 that `fetchurl` accepts, so nothing has to be downloaded to compute it.
