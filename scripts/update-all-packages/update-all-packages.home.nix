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
          git
          gnugrep
          gnused
          gnutar
          gzip
          jq
          nodejs_latest
          util-linux
        ];
        text = ''exec bash "$HOME/nixos-system/scripts/update-all-packages/update-all-packages.sh" "$@"'';
      })
    ];
  };
}
