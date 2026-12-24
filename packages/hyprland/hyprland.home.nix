{
  config,
  lib,
  osConfig,
  pkgs,
  ...
}:
let
  session = osConfig.custom.desktop-session;
  hyprlandConfigPath = "${config.xdg.configHome}/hypr/hyprland.conf";
in
lib.mkIf (session.enable && session.compositor == "hyprland") {
  xdg.configFile."hypr/hyprland.conf".force = true;

  wayland.windowManager.hyprland = {
    enable = true;
    configType = "hyprlang";

    settings = {
      animations.enabled = true;

      monitor = "DP-3,1920x1080@280,0x0,1";

      windowrule = [ ];

      misc.vrr = 2;

      exec-once = [
        "hyprctl setcursor Bibata-Modern-Classic 24"
        "systemctl --user import-environment WAYLAND_DISPLAY"
        "bash $HOME/.config/wallpapers/awww-matugen-init.sh"
      ];
    }
    // import ./appearance-settings.nix
    // import ./input-settings.nix;
  };

  home.activation.backupUnmanagedHyprlandConfig =
    lib.hm.dag.entryBetween [ "linkGeneration" ] [ "writeBoundary" ]
      ''
        hyprland_config=${lib.escapeShellArg hyprlandConfigPath}

        if [[ -f "$hyprland_config" && ! -L "$hyprland_config" ]]; then
          backup_path="$hyprland_config.unmanaged.$(${pkgs.coreutils}/bin/date +%s%N)"
          run ${pkgs.coreutils}/bin/cp --preserve=mode,timestamps -- "$hyprland_config" "$backup_path"
        fi
      '';
}
