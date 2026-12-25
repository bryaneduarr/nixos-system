let
  flake = import ./checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};

  check =
    pkgs.runCommand "verify-test"
      {
        nativeBuildInputs = [
          pkgs.gawk
          pkgs.gitMinimal
        ];
      }
      ''
        export HOME="$PWD"
        mkdir -p bin repository/scripts/verify
        cat >bin/nix <<'STUB'
        #!${pkgs.runtimeShell}
        case "''${*: -1}" in
          wrong.test.nix) echo false ;;
          broken.test.nix) echo "error: broken on purpose" >&2; exit 1 ;;
          *) echo true ;;
        esac
        STUB
        chmod +x bin/nix
        export PATH="$PWD/bin:$PATH"
        cd repository
        cp ${./verify.sh} scripts/verify/verify.sh
        touch right.test.nix
        git init --quiet
        git add .

        expect() {
          local wanted_status="$1" wanted_text="$2" status=0
          shift 2
          bash scripts/verify/verify.sh "$@" >"$TMPDIR/output" 2>&1 || status=$?
          if ((status != wanted_status)) || ! grep --quiet "$wanted_text" "$TMPDIR/output"; then
            echo "expected status $wanted_status and '$wanted_text', got $status:"
            cat "$TMPDIR/output"
            exit 1
          fi
        }

        expect 0 '3 of 3 checks passed'
        expect 0 '1 of 1 checks passed' right
        expect 2 'No check matches: absent' absent

        touch wrong.test.nix broken.test.nix
        expect 1 'Nix does not see untracked files'
        git add --intent-to-add .
        expect 1 'must evaluate to true' wrong
        expect 1 'broken on purpose' broken
        expect 1 '3 of 5 checks passed'
        expect 1 'Full logs: '
        grep --quiet --recursive "broken on purpose" "$(sed -n "s/^Full logs: //p" "$TMPDIR/output")"
        echo passed >"$out"
      '';
in
builtins.readFile check == "passed\n"
