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
      MOUNT = cfg.mountPoint;
      RCLONE = lib.getExe cfg.package;
      REMOTE = cfg.remote;
      CONFIG = configFile;
      VFS_DIR = "${config.home.homeDirectory}/.cache/rclone/vfs";
      CACHE_LIMIT = cfg.vfsCacheMaxSize;
      CACHE_AGE = cfg.vfsCacheMaxAge;
    };
    bashOptions = [ "nounset" ];
    text = builtins.readFile ./onedrive-command.sh;
  };

  mountFlags = [
    "--config=${configFile}"
    "--vfs-cache-mode=full"
    "--vfs-cache-max-size=${cfg.vfsCacheMaxSize}"
    "--vfs-cache-max-age=${cfg.vfsCacheMaxAge}"
    "--dir-cache-time=${cfg.dirCacheTime}"
    "--attr-timeout=${cfg.attrTimeout}"
  ]
  ++ cfg.extraFlags;
in
{
  options.custom.onedrive = {
    enable = lib.mkEnableOption "OneDrive rclone mount (VFS full cache, Files-On-Demand)";

    package = lib.mkOption {
      type = lib.types.package;
      default = pkgs.rclone;
      description = "rclone package used for the mount.";
    };

    remote = lib.mkOption {
      type = lib.types.str;
      default = "onedrive";
      description = "Name of the rclone remote to mount, as configured with `rclone config`.";
    };

    mountPoint = lib.mkOption {
      type = lib.types.path;
      default = "${config.home.homeDirectory}/OneDrive";
      description = "Where OneDrive is exposed. Unmounted, it stays an empty read-only placeholder.";
    };

    cacheDir = lib.mkOption {
      type = lib.types.path;
      default = "${config.home.homeDirectory}/.cache/rclone/onedrive";
      description = "Local VFS full-cache directory (uploads + download cache).";
    };

    extraFlags = lib.mkOption {
      type = lib.types.listOf lib.types.str;
      default = [ ];
      description = "Additional rclone mount flags (appended to the command).";
    };

    vfsCacheMaxSize = lib.mkOption {
      type = lib.types.str;
      default = "20G";
      description = "Max VFS cache size. Oldest data evicts automatically.";
    };

    vfsCacheMaxAge = lib.mkOption {
      type = lib.types.str;
      default = "720h";
      description = "Cached files unused for this long get evicted; `vfsCacheMaxSize` still bounds the total.";
    };

    dirCacheTime = lib.mkOption {
      type = lib.types.str;
      default = "1000h";
      description = "How long directory listings are cached before re-querying OneDrive.";
    };

    attrTimeout = lib.mkOption {
      type = lib.types.str;
      default = "30s";
      description = "How long file/directory attributes (size, mtime) are cached.";
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [
      cfg.package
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
        Environment = [
          "PATH=/run/wrappers/bin:/run/current-system/sw/bin:/nix/var/nix/profiles/default/bin"
        ];
        ExecStartPre = pkgs.writeShellScript "onedrive-mount-pre" ''
          set -eu
          mkdir -p "${cfg.mountPoint}" "${cfg.cacheDir}"
          chmod 0755 "${cfg.mountPoint}"
        '';

        ExecStart = lib.concatStringsSep " " (
          [
            "${cfg.package}/bin/rclone"
            "mount"
            "${cfg.remote}:"
            cfg.mountPoint
          ]
          ++ mountFlags
        );
      };

      Install.WantedBy = [ "default.target" ];
    };
  };
}
