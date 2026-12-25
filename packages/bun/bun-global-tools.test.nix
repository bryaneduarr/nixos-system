let
  flake = import ../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  inherit (pkgs) lib;

  variant = [
    "variant@1.0.0"
    ""
    {
      os = "linux";
      cpu = "x64";
    }
  ];
  packages = {
    first-linux-x64 = variant;
    first-linux-x64-musl = variant;
    first = [
      "first@1.0.0"
      ""
      {
        optionalDependencies = {
          first-linux-x64 = "1.0.0";
          first-linux-x64-musl = "1.0.0";
        };
      }
    ];
  };
  unused = "file:./unused-variant";

  run =
    failingCommand: action:
    lib.importJSON (
      pkgs.runCommand "bun-global-tools-${action}"
        {
          nativeBuildInputs = [
            pkgs.jq
            pkgs.util-linux
          ];
          inherit failingCommand;
          lock = pkgs.writeText "bun.lock" (builtins.toJSON { inherit packages; });
        }
        ''
          export HOME="$PWD/home" commands="$PWD/commands"
          global="$HOME/.bun/install/global"
          for package in @scope/present trusted-present untrusted-present; do
            mkdir -p "$global/node_modules/$package"
            touch "$global/node_modules/$package/package.json"
          done
          echo '{
            "trustedDependencies": ["trusted-present"],
            "overrides": { "users-choice": "1.0.0", "first-linux-x64": "file:./unused-variant", "other": "file:./unused-variant" }
          }' > "$global/package.json"
          mkdir bin
          touch "$commands"
          cat > bin/bun <<'STUB'
          #!${lib.getExe pkgs.bash}
          case "$*" in
            "add --cwd"*) cp "$lock" "$3/bun.lock" ;;
            "install --cwd"*) ;;
            "-p "*) cat "$3" ;;
            *)
              echo "$*" >> "$commands"
              [[ "$*" != "$failingCommand" ]]
              ;;
          esac
          STUB
          printf '#!${lib.getExe pkgs.bash}\necho x86_64\n' > bin/uname
          chmod +x bin/*
          export PATH="$PWD/bin:$PATH"

          status=0
          bash -euo pipefail -c '
            GLOBAL_PACKAGES=(@scope/present@latest first second@latest)
            TRUSTED_GLOBAL_PACKAGES=(trusted@latest trusted-present untrusted-present)
            unused_variants_filter=${./unused-variants.jq}
            source ${./install-global-packages.sh}
            source ${./bun-global-tools.sh} ${action}
          ' > output || status=$?
          jq -n --argjson status "$status" --rawfile output output --rawfile commands "$commands" \
            --slurpfile manifest "$global/package.json" \
            '{ $status, overrides: $manifest[0].overrides, output: ($output | split("\n")[:-1]), commands: ($commands | split("\n")[:-1]) }' > "$out"
        ''
    );

  installCommands = [
    "add --global first"
    "add --global second@latest"
    "add --global --trust trusted@latest"
    "add --global --trust untrusted-present"
  ];
  result = status: commands: {
    inherit status commands;
    output = [ ];
    overrides = {
      users-choice = "1.0.0";
      other = unused;
      first-linux-x64-musl = unused;
    };
  };
in
assert
  removeAttrs (run "" "missing") [ "overrides" ] == {
    status = 0;
    commands = [ ];
    output = [
      "first"
      "second@latest"
      "trusted@latest"
      "untrusted-present"
    ];
  };
assert run "" "install" == result 0 installCommands;
assert run "add --global first" "install" == result 1 installCommands;
true
