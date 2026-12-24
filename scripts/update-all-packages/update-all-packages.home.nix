{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.update-all-packages;
in
{
  options.custom.update-all-packages.enable = lib.mkEnableOption "the nfu command that updates flake inputs and package pins";

  config = lib.mkIf cfg.enable {
    home.packages = [
      (pkgs.writeShellApplication {
        name = "nfu";
        runtimeInputs = with pkgs; [
          bun
          coreutils
          curl
          diffutils
          gawk
          gnugrep
          gnused
          gnutar
          jq
          nodejs_latest
        ];
        text = ''exec bash "$HOME/nixos-system/scripts/update-all-packages/update-all-packages.sh" "$@"'';
      })
    ];
  };
}
