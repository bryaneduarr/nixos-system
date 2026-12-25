{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.user-account;
in
{
  options.custom.user-account.enable = lib.mkEnableOption "the bryaneduarr login account";

  config = lib.mkIf cfg.enable {
    programs.zsh = {
      enable = true;
      enableGlobalCompInit = false;
    };

    users = {
      users.bryaneduarr = {
        isNormalUser = true;
        description = "Bryan Eduardo";

        extraGroups = [
          "wheel"
          "networkmanager"
        ]
        ++ lib.optional config.virtualisation.docker.enable "docker";

        group = "bryaneduarr";
        home = "/home/bryaneduarr";
        createHome = true;
        shell = pkgs.zsh;
      };

      groups.bryaneduarr = { };
    };

    security.sudo.wheelNeedsPassword = true;
  };
}
