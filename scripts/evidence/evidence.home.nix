{
  config,
  lib,
  osConfig,
  pkgs,
  ...
}:
let
  cfg = config.custom.evidence;
in
{
  options.custom.evidence.enable = lib.mkEnableOption "the evidence command that shows logs and takes pictures without administrator rights";

  config = lib.mkIf cfg.enable {
    home.packages = [
      (pkgs.callPackage ./evidence-package.nix {
        capturesDesktop = osConfig.custom.desktop-session.enable;
      })
    ];
  };
}
