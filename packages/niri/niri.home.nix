{
  lib,
  osConfig,
  pkgs,
  ...
}:
let
  session = osConfig.custom.desktop-session;
  appearance = import ../../system/desktop-session/appearance-constants.nix;
  windowGap = appearance.gaps.inner * 2;
  outerStrut = appearance.gaps.outer - windowGap;

  substitutions = {
    "@windowGap@" = toString windowGap;
    "@outerStrut@" = toString outerStrut;
    "@blurPasses@" = toString appearance.blur.passes;
    "@blurOffset@" = toString appearance.blur.size;
    "@rounding@" = toString appearance.rounding;
  };

  configText =
    builtins.replaceStrings (builtins.attrNames substitutions) (builtins.attrValues substitutions)
      (
        lib.concatMapStringsSep "\n" builtins.readFile [
          ./settings.kdl
          ./keybindings.kdl
        ]
      );

  configFile = pkgs.writeText "niri-config.kdl" configText;
in
lib.mkIf (session.enable && session.compositor == "niri") {
  xdg.configFile."niri/config.kdl".source =
    pkgs.runCommand "niri-config.kdl"
      {
        nativeBuildInputs = [ osConfig.programs.niri.package ];
        passthru = {
          inherit configText;
        };
      }
      ''
        niri validate --config ${configFile}
        cp ${configFile} $out
      '';
}
