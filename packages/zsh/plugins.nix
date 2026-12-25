{
  config,
  lib,
  pkgs,
  ...
}:
let
  zshCompletions = pkgs.zsh-completions.overrideAttrs {
    version = "0.36.0-unstable-2026-12-25";
    src = pkgs.fetchFromGitHub {
      owner = "zsh-users";
      repo = "zsh-completions";
      rev = "bb0a038d1f15020cfe5236e6979cf917bb004791";
      hash = "sha256-UxEafR2tv7MNp9S7A5u59FsG8ma6t0SCX8tAoyUcfKQ=";
    };
  };
  completionCache = "${config.xdg.cacheHome}/zsh/completions";
in
lib.mkIf config.custom.zsh.enable {
  programs.zsh = {
    completionInit = ''
      fpath+=(${zshCompletions}/share/zsh/site-functions)

      () {
        local completion_paths="$ZSH_VERSION ''${(j.:.)fpath:A}"
        autoload -U compinit
        if [[ -r ${completionCache} && -r ${completionCache}.paths && "$(<${completionCache}.paths)" == "$completion_paths" ]]; then
          compinit -C -d ${completionCache}
          return
        fi
        mkdir -p ${builtins.dirOf completionCache}
        rm -f ${completionCache} ${completionCache}.paths
        compinit -d ${completionCache}
        print -r -- "$completion_paths" >| ${completionCache}.paths
      }
    '';

    initContent = lib.mkOrder 580 ''
      source ${pkgs.zsh-autosuggestions}/share/zsh-autosuggestions/zsh-autosuggestions.zsh
      source ${pkgs.zsh-vi-mode}/share/zsh-vi-mode/zsh-vi-mode.plugin.zsh
      source ${pkgs.zsh-fzf-tab}/share/fzf-tab/fzf-tab.plugin.zsh
      source ${pkgs.zsh-syntax-highlighting}/share/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh
    '';
  };
}
