{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.system-target;
in
{
  options.custom.system-target.enable = lib.mkEnableOption "the nrs command that rebuilds the target selected for this machine";

  config = lib.mkIf cfg.enable {
    home.packages = [
      (pkgs.writeShellApplication {
        name = "nrs";
        runtimeInputs = with pkgs; [
          coreutils
          gawk
          gnugrep
          gnused
        ];
        text = ''exec bash "$HOME/nixos-system/scripts/system-target/rebuild.sh" "$@"'';
      })
    ];
  };
}
