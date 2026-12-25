# Nix rules

## Layout

```text
flake.nix            Inputs, targets, checks. Finds feature modules by name.
hosts/<target>/      Options and hardware for one target. No feature behavior.
system/<area>/       Operating-system settings that belong to no single program.
services/<service>/  Background services.
packages/<program>/  Everything one program needs: modules, settings, scripts, tests.
scripts/<tool>/      Standalone commands packaged by Nix.
nvim/                Neovim Lua, linked by packages/neovim.
```

- A feature's modules are `<name>/<name>.system.nix` and `<name>/<name>.home.nix`. The flake imports both into every target, so each does nothing until enabled. Other files must not use those suffixes, because the flake would never load them (checked).
- When a feature has both, the system module declares the options and the home module reads them through `osConfig`.
- Import files by their full path. Never import `.agents/` into a module.

## Options

- Hosts configure features only through `custom.<feature>`. Every module has `enable = lib.mkEnableOption "..."` and wraps its settings in `lib.mkIf cfg.enable`.
- Other options use `lib.mkOption` with the narrowest type and a one-sentence `description`. `types.anything`, `types.unspecified` and `types.attrs` are blocked (checked).
- Add a `default` only when a sensible one exists. Express rules between options with `assertions`.
- A difference between desktop and WSL is an option the host sets, never a copied module or a `specialArgs` flag.
- Modules of one feature pass values through a `readOnly` option.

## Expressions

- Group attributes that share a prefix: `home = { packages = [ ]; sessionPath = [ ]; };`.
- Use `inherit`, `let` instead of `rec`, and `with` only as `with pkgs; [ ... ]` (checked). A module without arguments starts with `_:`.
- Refer to programs with `lib.getExe` or `lib.getExe'`.
- Use `mkForce` and `mkDefault` only against a real conflict.
- Keep evaluation pure. `builtins.getEnv` and `builtins.currentSystem` are allowed only in `*.test.nix` (checked).
- Generate settings with `pkgs.formats` or the program's module instead of text templates. Place files with `home.file`, `xdg.configFile` or `environment.etc` instead of activation scripts.
- Move a script of more than a few lines to its own `.sh` file.

## Before finishing

- `verify.sh` evaluates every target, runs `nixfmt`, `statix`, `deadnix` and `nil`, and runs each `*.test.nix` file. A Nix test loads the flake through `scripts/verify/checkout-flake.nix` and evaluates to `true`.
- For a refactor, compare the `drvPath` of each target before and after, and explain any difference.
- The flake sees only files Git tracks. Run `git add --intent-to-add` on new files first.
