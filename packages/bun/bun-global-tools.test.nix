let
  flake = builtins.getFlake ("path:" + toString ../..);
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  inherit (pkgs) lib;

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
        }
        ''
          export HOME="$PWD/home" commands="$PWD/commands"
          global="$HOME/.bun/install/global"
          for package in @scope/present trusted-present untrusted-present; do
            mkdir -p "$global/node_modules/$package"
            touch "$global/node_modules/$package/package.json"
          done
          echo '{ "trustedDependencies": ["trusted-present"] }' > "$global/package.json"
          mkdir bin
          touch "$commands"
          cat > bin/bun <<'STUB'
          #!${lib.getExe pkgs.bash}
          echo "$*" >> "$commands"
          [[ "$*" != "$failingCommand" ]]
          STUB
          chmod +x bin/bun
          export PATH="$PWD/bin:$PATH"

          status=0
          bash -euo pipefail -c '
            GLOBAL_PACKAGES=(@scope/present@latest first second@latest)
            TRUSTED_GLOBAL_PACKAGES=(trusted@latest trusted-present untrusted-present)
            source ${./bun-global-tools.sh} ${action}
          ' > output || status=$?
          jq -n --argjson status "$status" --rawfile output output --rawfile commands "$commands" \
            '{ $status, output: ($output | split("\n")[:-1]), commands: ($commands | split("\n")[:-1]) }' > "$out"
        ''
    );

  installCommands = [
    "install -g first"
    "install -g second@latest"
    "install -g --trust trusted@latest"
    "install -g --trust untrusted-present"
  ];
  result = status: commands: {
    inherit status commands;
    output = [ ];
  };
in
assert
  run "" "missing" == {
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
assert run "install -g first" "install" == result 1 installCommands;
true
