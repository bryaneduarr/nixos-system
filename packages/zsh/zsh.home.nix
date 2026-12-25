{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.zsh;
in
{
  imports = [
    ./history.nix
    ./plugins.nix
    ./environment.nix
    ./functions.nix
    ./fzf.nix
    ./matugen.nix
  ];

  options.custom.zsh.enable = lib.mkEnableOption "zsh with the Powerlevel10k prompt, plugins, and aliases";

  config = lib.mkIf cfg.enable {
    programs.zsh = {
      enable = true;
      shellAliases = import ../command-line-tools/shell-aliases.nix;
    };

    home = {
      packages = [ pkgs.zsh-powerlevel10k ];
      file.".p10k.zsh".source = ./.p10k.zsh;
    };
  };
}
