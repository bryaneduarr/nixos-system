# Targets

```mermaid
flowchart LR
  features["Feature modules<br/>system, services, packages, scripts"] --> flake["flake.nix"]
  desktop["hosts/desktop"] --> flake
  wsl["hosts/wsl"] --> flake
  flake --> nixos["nixos<br/>x86_64 desktop"]
  flake --> wslx["wsl-x86_64"]
  flake --> wsla["wsl-aarch64"]
```

`flake.nix` imports every `<name>.system.nix` and `<name>.home.nix` it finds in the feature folders into all three targets. A feature stays off until a host sets `custom.<feature>.enable`.

- `<host>.nix` sets NixOS options and `<host>.home.nix` sets Home Manager options.
- Both WSL targets use the same host files. They build one job at a time with two cores.
- `nrs` picks the target from the architecture, the host name and WSL's own markers. Set `NIXOS_REBUILD_TARGET` to choose one yourself.

## Add a feature

1. Create `packages/<name>/<name>.home.nix`, or `.system.nix` for system settings, with a `custom.<name>.enable` option.
2. Run `git add` on it. The checks do not see files that Git does not track. `nrs` copies them too, but never files that Git ignores.
3. Enable it in the hosts that need it, then run `bash scripts/verify/verify.sh`.

The [add-feature skill](../.agents/skills/add-feature/SKILL.md) lists the edge cases to cover.

## After a long break

`flake.lock` and the other lockfiles fix every version, so an old checkout still means the same system. In December 2026, the commit of December 2025 still evaluated, and 1444 of its packages were still in the public cache. That cache promises no fixed period, so update from time to time.

1. Run `bash scripts/verify/verify.sh`. It shows whether the checkout still works before anything changes.
2. Commit or discard what is left in the checkout.
3. Run `nfu inputs` first. It moves nixpkgs, Home Manager and NixOS-WSL together. Read the warnings: renamed options say their new name.
4. Run `verify.sh` and `bash scripts/verify/boot-check/boot-check.sh nixos`, then `nfu` for the rest.
5. Run `evidence system`. If something broke, start the previous system from the boot menu, or see [startup](startup.md).

Never raise `stateVersion` as part of an update. It describes the data on the disk, not the version of the system.

## What ages

| Part | What happens | What to do |
| --- | --- | --- |
| nixpkgs, on `nixos-unstable` | There are no security fixes without an update | `nfu inputs`, about once a month |
| PostgreSQL 18 | Its support ends in November 2030, and nixpkgs removes it later | Move the data with `pg_upgrade`, then change the version |
| Pi patches | A new Pi may change the patched text | The build stops and names the patch. The old Pi stays installed |
| Herdr and Pi together | One may change what the other expects | The live Pi check fails |
| Bun tools and Mason packages | They install the newest version, so an old checkout gets new tools | Nothing. They are outside the system |
| Web addresses of sources | A file can disappear | Update that one package |
| Disk | Old systems and caches fill it | `storeMaintenance` cleans on the desktop. Check with `df -h /` |

## A new machine

- SSH works only through Tailscale. Sign in at the machine once with `sudo tailscale up`, otherwise nobody can connect from outside. The access rules of the Tailscale account must allow SSH.
- On the desktop, replace `hosts/desktop/hardware-configuration.nix`.
- `nrs` chooses the target and installs the missing tools.

## WSL

Both WSL targets use the same modules as the desktop, without the graphical session. In a virtual machine, `wsl-x86_64` starts with all its services and tools, without the Windows part and with the packages of the public cache instead of its own DuckDB build. These parts were written without a WSL machine to try them:

- `evidence screen` asks Windows PowerShell for the picture, because the Linux windows of WSL cannot be captured from inside. It needs Windows interoperability, which is on by default.
- Tailscale inside WSL makes it a machine of its own. Do not run Tailscale on Windows and in WSL at the same time: Tailscale says that WSL traffic through Windows then fails.
- The account needs a password for `nrs`. If it has none, set it from Windows with `wsl -u root passwd bryaneduarr`.

After the first `nrs` there, run `evidence system`, `evidence terminal btop` and `evidence screen`.
