let
  flake = import ../verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  checkCode = pkgs.callPackage ./check-code-package.nix { };

  check =
    pkgs.runCommand "check-code-test"
      {
        nativeBuildInputs = [
          checkCode
          pkgs.gitMinimal
        ];
      }
      ''
        export HOME="$TMPDIR"
        mkdir repository
        cd repository
        git init --quiet
        printf 'generated.nix linguist-generated\n' >.gitattributes
        echo 'Uses formatted.nix, unformatted.nix, generated.nix and sample.lua.' >notes.md
        printf '{ }\n' >formatted.nix
        printf '{   }\n' | tee generated.nix >unformatted.nix

        check-code formatted.nix
        check-code generated.nix
        if check-code unformatted.nix; then
          echo "an unformatted file passed" >&2
          exit 1
        fi
        if check-code missing.nix; then
          echo "a path that does not exist passed" >&2
          exit 1
        fi

        echo '{ }' >.luarc.json
        echo 'undefined_function()' >sample.lua
        check-code sample.lua >report || { cat report; exit 1; }
        grep --quiet "unchecked: lua-language-server for sample.lua" report
        mkdir -p "$HOME/.local/share/nvim/lazy"
        if check-code sample.lua; then
          echo "a problem in a Lua file passed" >&2
          exit 1
        fi
        echo passed >"$out"
      '';
in
builtins.readFile check == "passed\n"
