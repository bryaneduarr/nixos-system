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
2. Run `git add` on it. The flake ignores files that Git does not track.
3. Enable it in the hosts that need it, then evaluate all three targets.
