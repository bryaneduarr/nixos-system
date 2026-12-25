let
  flake = import ../../scripts/verify/checkout-flake.nix;
  inherit (flake.inputs.nixpkgs) lib;

  scripts = {
    nrs = "scripts/system-target/rebuild.sh";
    nfu = "scripts/update-all-packages/update-all-packages.sh";
  };

  checkCommand =
    target: name: script:
    let
      home = flake.nixosConfigurations.${target}.config.home-manager.users.bryaneduarr;
      commands = builtins.filter (package: (package.name or "") == name) home.home.packages;
      shellDefinitions = [
        home.programs.zsh.initContent
        home.programs.fish.shellInit
        home.programs.fish.interactiveShellInit
      ];
    in
    assert lib.assertMsg (builtins.length commands == 1) "${target} must install one ${name} command";
    assert lib.assertMsg
      (lib.hasInfix ''exec bash "$HOME/nixos-system/${script}" "$@"'' (builtins.head commands).text)
      "${target} ${name} must run the checkout's ${script}";
    assert lib.assertMsg (
      !(home.programs.fish.functions ? ${name})
      && !(home.programs.fish.shellAliases ? ${name})
      && !(home.programs.zsh.shellAliases ? ${name})
      && builtins.all (
        text: builtins.match ".*(${name}[[:space:]]*\\(\\)|function[[:space:]]+${name}).*" text == null
      ) shellDefinitions
    ) "${target} shells must not define ${name}";
    true;
in
lib.all (target: lib.all (name: checkCommand target name scripts.${name}) (lib.attrNames scripts)) (
  lib.attrNames flake.nixosConfigurations
)
