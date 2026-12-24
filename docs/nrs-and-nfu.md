# nrs and nfu

`nrs` applies the checkout in `~/nixos-system` to this machine. `nfu` first updates everything in it, then does the same.

```mermaid
flowchart LR
  P[Password] --> C[Check]
  P -->|nfu| U[Update] --> C
  C -->|changed| B[Build] --> A[Activate] --> T[Tools]
  C -->|nothing changed| T
```

| Command | What it does | Password |
| --- | --- | --- |
| `nrs` | Builds and activates the checkout | Once, at the start |
| `nrs build` | Builds only, and links the result as `./result` | No |
| `nrs dry-build` | Lists what would be built or downloaded | No |
| `nfu` | Updates, builds, activates, and updates the tools | Once, at the start |

The machine selects its own target, see [targets](targets.md). `NIXOS_REBUILD_TARGET` overrides that. WSL builds use one job and two cores.

Options such as `--show-trace`, `--impure`, `--offline`, `--keep-going`, `--max-jobs` and `--cores` work with every command. With any other option, such as `--rollback`, the command goes to `nixos-rebuild` as it is and shows the full output.

## When something goes wrong

- The raw output of the last run is in `~/.cache/nixos-system/last-run.log`.
- A failed check or build changes nothing on the running system.
- Ctrl+C stops at once, except during Activate. A half finished switch is worse than a late stop, so that step ends first.
- `nfu` works on a copy and writes to the checkout only when every update succeeded. If you edited one of those files meanwhile, it keeps your version and stops.
- When the build fails after a successful update, the updated files stay in the checkout. Discard them with Git to go back.

## What nfu updates

- The flake inputs, the Pi npm packages and the Antigravity CLI release, all at the same time. The Pi package hash follows when a Pi package changed, or when the new nixpkgs changed the program that computes it. That downloads every Pi package for all platforms and takes minutes, so it is skipped otherwise.
- Every package in `~/.bun`, also those installed by hand and also to a new major version. Bun's download cache is emptied afterwards.
- Not T3 Code, which has its own `t3code-update`, and not the Bun dependencies of other projects.

## Bun tools

`custom.bun` lists the tools that Bun installs globally. Starting the computer installs nothing, so it does not wait for the network. `nrs` installs the tools that are missing, which also covers a new machine, and `nfu` updates them.

`bun-global-tools missing|install|update` does the work. It shares the lock `~/.cache/bun-maintenance.lock` with the daily cache cleanup, so the two never run together. Bun skips the install scripts of packages it does not trust. `opencode-ai` needs its script to download its program, so it is installed as trusted.

## Why it works this way

- `nrs` and `nfu` run their scripts from the checkout, because they build and change the working copy. Moving `rebuild.sh` or `update-all-packages.sh` breaks the commands that are already installed.
- `nix path-info --derivation` evaluates the system because Nix remembers its result, so an unchanged checkout is recognized at once. `nix eval` starts over every time.
- The new system activates itself with its own `nixos-rebuild`, so an old machine does not need to know the newest options.
- The password goes through a pipe to `sudo` and nowhere else.
- The Antigravity manifests already contain the SHA-512 that `fetchurl` accepts, so nothing has to be downloaded to compute it.
