{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.bun;

  bunGlobalTools = pkgs.writeShellApplication {
    name = "bun-global-tools";
    runtimeInputs = [
      pkgs.bun
      pkgs.nodejs_latest
      pkgs.coreutils
      pkgs.bash
      pkgs.git
      pkgs.gnugrep
      pkgs.jq
      pkgs.util-linux
    ];
    runtimeEnv = {
      GLOBAL_PACKAGES = [
        "@openai/codex@latest"
        "@anthropic-ai/claude-code"
        "npm-check-updates"
        "skills"
      ]
      ++ cfg.extraGlobalPackages;
      TRUSTED_GLOBAL_PACKAGES = [
        "opencode-ai@latest"
        "tree-sitter-cli"
      ];
    };
    text = ''
      unused_variants_filter=${./unused-variants.jq}
      ${builtins.readFile ./install-global-packages.sh}
      ${builtins.readFile ./bun-global-tools.sh}
    '';
  };
in
{
  options.custom.bun = {
    enable = lib.mkEnableOption "Bun with global agent CLIs and a daily cache cleanup";

    extraGlobalPackages = lib.mkOption {
      type = lib.types.listOf lib.types.str;
      default = [ ];
      example = [ "agent-browser" ];
      description = "Additional npm packages that nrs installs globally with Bun and nfu updates.";
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [
      pkgs.bun
      bunGlobalTools
    ];

    systemd.user = {
      services.bun-cache-cleanup = {
        Unit.Description = "Prune Bun's download cache";

        Service = {
          Type = "oneshot";
          ExecStart = pkgs.writeShellScript "bun-cache-cleanup" ''
            set -euo pipefail
            install -d -m 700 "$HOME/.cache"
            exec 9>"$HOME/.cache/bun-maintenance.lock"
            ${lib.getExe' pkgs.util-linux "flock"} 9
            export BUN_INSTALL="$HOME/.bun"
            ${lib.getExe pkgs.bun} pm --global cache rm
          '';
        };
      };

      timers.bun-cache-cleanup = {
        Unit.Description = "Daily Bun cache cleanup";

        Timer = {
          OnCalendar = "daily";
          Persistent = true;
          RandomizedDelaySec = "1h";
        };

        Install.WantedBy = [ "timers.target" ];
      };
    };
  };
}
