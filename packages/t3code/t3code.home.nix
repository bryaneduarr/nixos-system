{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.t3code;
  launcherPath = "${config.home.homeDirectory}/.local/bin/t3code";
  installer = pkgs.writeShellApplication {
    name = "t3code-install";
    runtimeInputs = [
      pkgs.bash
      pkgs.coreutils
      pkgs.curl
      pkgs.gnugrep
      pkgs.gnused
      pkgs.gnutar
      pkgs.gzip
      pkgs.jq
      pkgs.util-linux
    ];
    text = builtins.readFile ./install.sh;
  };

  desktopUpdater = pkgs.writeShellApplication {
    name = "t3code-update";
    text = ''
      exec ${installer}/bin/t3code-install --update-desktop "$@"
    '';
  };
in
{
  options.custom.t3code.enable = lib.mkEnableOption "T3 Code installed as a local AppImage";

  config = lib.mkIf cfg.enable {
    home = {
      packages = [
        installer
        desktopUpdater
      ];

      sessionPath = lib.mkBefore [ "${config.home.homeDirectory}/.local/bin" ];

      file.".local/bin/t3code" = {
        executable = true;
        text = ''
          #!${pkgs.bash}/bin/bash
          set -euo pipefail

          appimage="''${XDG_DATA_HOME:-$HOME/.local/share}/t3code/T3-Code.AppImage"
          if [ ! -s "$appimage" ]; then
            printf 'T3 Code is not installed. Run t3code-install first.\n' >&2
            exit 1
          fi

          export T3CODE_DISABLE_AUTO_UPDATE=1
          export T3CODE_DESKTOP_LAUNCHER_PATH=${lib.escapeShellArg launcherPath}
          exec ${pkgs.appimage-run}/bin/appimage-run "$appimage" "$@"
        '';
      };

      activation.installT3Code = lib.hm.dag.entryAfter [ "linkGeneration" ] ''
        if ! run ${installer}/bin/t3code-install; then
          printf 'T3 Code bootstrap failed. Run t3code-install to retry.\n' >&2
        fi
      '';
    };

    # T3 Code registers its own t3code:// handler. A second one makes the desktop portal
    # ask which app to use, which stalls browser sign-in.
    xdg.desktopEntries.t3code-local = {
      name = "T3 Code";
      exec = "${launcherPath} %U";
      terminal = false;
      categories = [ "Development" ];
      settings.StartupWMClass = "com.t3tools.T3Code";
    };
  };
}
