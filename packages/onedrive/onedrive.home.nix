{
  config,
  lib,
  osConfig,
  pkgs,
  ...
}:
let
  cfg = config.custom.onedrive;
  configFile = "${config.home.homeDirectory}/.config/rclone/rclone.conf";
  mountPoint = "${config.home.homeDirectory}/OneDrive";
  cacheMaxSize = "20G";
  cacheMaxAge = "720h";

  onedriveCommand = pkgs.writeShellApplication {
    name = "onedrive";
    runtimeInputs = with pkgs; [
      coreutils
      gawk
      gnused
      procps
      util-linux
      osConfig.systemd.package
    ];
    runtimeEnv = {
      SERVICE = "onedrive-mount.service";
      MOUNT = mountPoint;
      FUSERMOUNT = "/run/wrappers/bin/fusermount3";
      RCLONE = lib.getExe pkgs.rclone;
      REMOTE = cfg.remote;
      CONFIG = configFile;
      VFS_DIR = "${config.home.homeDirectory}/.cache/rclone/vfs";
      CACHE_LIMIT = cacheMaxSize;
      CACHE_AGE = cacheMaxAge;
    };
    bashOptions = [ "nounset" ];
    text = builtins.readFile ./onedrive-command.sh;
  };

  mountFlags = [
    "--config=${configFile}"
    "--vfs-cache-mode=full"
    "--vfs-cache-max-size=${cacheMaxSize}"
    "--vfs-cache-max-age=${cacheMaxAge}"
    "--dir-cache-time=1000h"
    "--attr-timeout=30s"
  ];
in
{
  options.custom.onedrive = {
    enable = lib.mkEnableOption "OneDrive rclone mount (VFS full cache, Files-On-Demand)";

    remote = lib.mkOption {
      type = lib.types.str;
      default = "onedrive";
      description = "Name of the rclone remote to mount, as configured with `rclone config`.";
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [
      pkgs.rclone
      onedriveCommand
    ];

    systemd.user.services.onedrive-mount = {
      Unit = {
        Description = "OneDrive mount via rclone (VFS full cache, Files-On-Demand)";
        Documentation = [ "https://rclone.org/commands/rclone_mount/" ];
        ConditionPathExists = configFile;
      };

      Service = {
        Type = "notify";
        NotifyAccess = "main";
        Restart = "on-failure";
        RestartSec = "10";
        TimeoutStartSec = "120";
        TimeoutStopSec = "60";
        SuccessExitStatus = "SIGTERM 143";
        Environment = [
          "PATH=/run/wrappers/bin:/run/current-system/sw/bin:/nix/var/nix/profiles/default/bin"
        ];
        ExecStartPre = pkgs.writeShellScript "onedrive-mount-pre" ''
          set -eu
          mkdir -p "${mountPoint}"
          chmod 0755 "${mountPoint}"
        '';

        ExecStart = lib.concatStringsSep " " (
          [
            "${pkgs.rclone}/bin/rclone"
            "mount"
            "${cfg.remote}:"
            mountPoint
          ]
          ++ mountFlags
        );
      };

      Install.WantedBy = [ "default.target" ];
    };
  };
}
