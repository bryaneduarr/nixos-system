{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.desktop-session;
  appearance = import ./appearance-constants.nix;
in
{
  options.custom.desktop-session = {
    enable = lib.mkEnableOption "the graphical Wayland desktop session";

    compositor = lib.mkOption {
      type = lib.types.enum [
        "hyprland"
        "niri"
      ];
      description = "Wayland compositor enabled for the system and Home Manager.";
    };
  };

  config = lib.mkIf cfg.enable {
    assertions = [
      {
        assertion =
          config.programs.hyprland.enable == (cfg.compositor == "hyprland")
          && config.programs.niri.enable == (cfg.compositor == "niri");
        message = "Enable only the compositor selected by custom.desktop-session.compositor.";
      }
    ];

    fonts = {
      fontDir.enable = true;

      fontconfig.defaultFonts = {
        sansSerif = [ appearance.fonts.default ];
        serif = [ appearance.fonts.default ];
        monospace = [ appearance.fonts.monospace ];
      };

      packages = with pkgs; [
        figtree
        nerd-fonts.jetbrains-mono
      ];
    };

    hardware.bluetooth.enable = true;

    networking.networkmanager.enable = true;

    services = {
      displayManager.ly = {
        enable = true;

        settings = {
          animation = "matrix";
          hide_borders = true;
        };
      };

      keyd = {
        enable = true;
        keyboards.default = {
          ids = [ "*" ];
          settings.main.rightalt = "macro(C-b)";
        };
      };

      libinput.enable = true;

      pipewire = {
        enable = true;
        pulse.enable = true;
      };
    };

    xdg.portal = {
      extraPortals = [ pkgs.xdg-desktop-portal-gtk ];
      xdgOpenUsePortal = true;
    };
  };
}
