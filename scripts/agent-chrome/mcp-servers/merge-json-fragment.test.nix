let
  flake = import ../../verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};

  check = pkgs.runCommand "merge-json-fragment-test" { nativeBuildInputs = [ pkgs.jq ]; } ''
    merge() {
      bash -euo pipefail ${./merge-json-fragment.sh} "$@"
    }
    echo '{ "servers": { "chrome": 2 } }' >fragment.json
    echo '{ "servers": { "chrome": 1, "own": 1 }, "theme": "dark" }' >settings.json
    chmod 600 settings.json

    merge settings.json fragment.json
    jq --exit-status '. == { servers: { chrome: 2, own: 1 }, theme: "dark" }' settings.json
    test "$(stat -c %a settings.json)" = 600

    before="$(stat -c %i settings.json)"
    merge settings.json fragment.json
    test "$(stat -c %i settings.json)" = "$before"

    printf '// a comment\n{}\n' | tee commented.json >original.json
    merge commented.json fragment.json
    cmp commented.json original.json

    merge new.json fragment.json
    cmp <(jq -S . new.json) <(jq -S . fragment.json)
    merge missing/settings.json fragment.json
    test ! -e missing
    echo passed >"$out"
  '';
in
builtins.readFile check == "passed\n"
