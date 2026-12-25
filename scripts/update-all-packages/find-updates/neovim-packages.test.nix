let
  flake = import ../../verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  installedNeovim = import ../../../packages/neovim/installed-neovim.nix { inherit pkgs; };
  inherit (installedNeovim) lockedPlugins;

  check =
    pkgs.runCommand "neovim-packages-check"
      {
        nativeBuildInputs = [
          pkgs.gitMinimal
          pkgs.neovim
        ];
      }
      ''
        ${installedNeovim.install}
        fail() { echo "$1" >&2; cat "$2" >&2; exit 1; }
        run_action() {
          NFU_ACTION="$1" NFU_PACKAGES="$PWD/newer" NFU_OUTPUT="$PWD/output" \
            timeout 60 nvim --headless -c "luafile ${./neovim-packages.lua}" </dev/null >nvim.log 2>&1 ||
            fail "$1 failed" nvim.log
        }
        expect_row() {
          printf '%b\n' "$1" | grep --quiet --line-regexp --fixed-strings --file=- output || fail "missing row: $1" output
        }

        run_action list
        expect_row 'neovim\tmini.icons\t${
          lockedPlugins."mini.icons".commit
        }\thttps://github.com/nvim-mini/mini.icons/commits/main.atom\t'
        expect_row 'neovim\tblink.cmp\t${
          lockedPlugins."blink.cmp".commit
        }\tgit+https://github.com/saghen/blink.cmp#1.*\t'

        git config --global user.name test
        git config --global user.email test@example.com
        git config --global init.defaultBranch main
        git config --global protocol.file.allow always
        git config --global "url.file://$PWD/origin.insteadOf" https://github.com/folke/flash.nvim.git

        plugin="$plugins/flash.nvim"
        rm -r "$plugin/.git"
        git -C "$plugin" init --quiet
        git -C "$plugin" add --all
        git -C "$plugin" commit --quiet --message old
        git clone --quiet "$plugin" origin
        rm -r "$plugin"
        git clone --quiet https://github.com/folke/flash.nvim.git "$plugin"
        old="$(git -C "$plugin" rev-parse HEAD)"

        run_action list
        expect_row "neovim\tflash.nvim\t$old\thttps://github.com/folke/flash.nvim/commits/main.atom\t"

        printf 'neovim\tflash.nvim\t%s\tnewer\n' "$old" >newer
        run_action update
        expect_row 'flash.nvim\tthe new version was not installed'

        git -C origin commit --quiet --allow-empty --message new
        new="$(git -C origin rev-parse HEAD)"
        run_action download
        test ! -s output || fail "the download reports a problem" output
        test "$(git -C "$plugin" rev-parse HEAD)" = "$old" || fail "the download already installed it" nvim.log
        run_action update
        test ! -s output || fail "the update reports a problem" output
        test "$(git -C "$plugin" rev-parse HEAD)" = "$new" || fail "the new version is not installed" nvim.log
        echo passed >"$out"
      '';
in
builtins.readFile check == "passed\n"
