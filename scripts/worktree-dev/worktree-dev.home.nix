{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.worktree-dev;

  worktreeDev = pkgs.writeShellApplication {
    name = "worktree-dev";
    runtimeInputs = with pkgs; [
      bun
      coreutils
      findutils
      git
      gnugrep
      gnused
      iproute2
    ];
    text = lib.concatMapStringsSep "\n" builtins.readFile [
      ../port-in-use/port-in-use.sh
      ./worktree-dev.sh
    ];
  };
in
{
  options.custom.worktree-dev.enable = lib.mkEnableOption "the worktree-dev command for per-worktree development servers";

  config = lib.mkIf cfg.enable {
    home.file.".local/bin/worktree-dev".source = lib.getExe worktreeDev;
  };
}
