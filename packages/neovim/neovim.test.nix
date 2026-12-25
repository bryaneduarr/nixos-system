let
  flake = import ../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  installedNeovim = import ./installed-neovim.nix { inherit pkgs; };

  check =
    pkgs.runCommand "neovim-check"
      {
        nativeBuildInputs = [
          pkgs.gitMinimal
          pkgs.lua-language-server
          pkgs.neovim
        ];
      }
      ''
        ${installedNeovim.install}
        VIMRUNTIME=${pkgs.neovim-unwrapped}/share/nvim/runtime lua-language-server \
          --check "$HOME/.config/nvim" --checklevel=Information --logpath "$PWD/logs"
        timeout 60 nvim --headless -c "luafile ${./check-configuration.lua}" </dev/null
      '';
in
builtins.readFile check == "passed\n"
