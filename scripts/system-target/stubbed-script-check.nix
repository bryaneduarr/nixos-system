{
  pkgs,
  cases,
}:
let
  inherit (pkgs) lib;

  stubbedCommands = [
    "ast-grep"
    "biome"
    "bun"
    "bun-global-tools"
    "curl"
    "knip"
    "nix"
    "nix-store"
    "nixos-rebuild"
    "node"
    "npm"
    "pi"
    "readlink"
    "sudo"
    "tsc"
    "uname"
    "vtsls"
  ];

  runCase =
    name:
    {
      command,
      env ? { },
      keys ? [ ],
      running ? "old",
      default ? "old",
      ...
    }:
    let
      environment = lib.mapAttrsToList (key: value: "${key}=${value}") env;
      sendKeys = lib.concatMapStrings (key: ''
        send_keys ${
          lib.escapeShellArgs [
            key.after
            key.send
          ]
        }
      '') keys;
    in
    ''
      press_keys() {
        :
        ${sendKeys}
      }
      run_case ${name} ${
        if keys == [ ] then "pipe" else "terminal"
      } ${running} ${default} ${lib.escapeShellArg (lib.escapeShellArgs command)} ${lib.escapeShellArgs environment}
    '';

  check =
    pkgs.runCommand "stubbed-script-check"
      {
        nativeBuildInputs = [
          pkgs.diffutils
          pkgs.gawk
          pkgs.gnugrep
          pkgs.gnutar
          pkgs.jq
          pkgs.util-linux
        ];
      }
      ''
        stubs="$PWD/stubs"
        mkdir "$stubs" results
        for name in ${toString stubbedCommands}; do
          cp ${./stubbed-commands.sh} "$stubs/$name"
        done
        chmod +x "$stubs"/*
        patchShebangs "$stubs"
        scripts_source=${../.}
        source ${./run-stubbed-case.sh}

        ${lib.concatStrings (lib.mapAttrsToList runCase cases)}
        jq -s add results/*.json > "$out"
      '';

  results = builtins.fromJSON (builtins.readFile "${check}");
  failures = lib.filterAttrs (
    name: case: lib.intersectAttrs case.expected results.${name} != case.expected
  ) cases;
in
if failures == { } then
  true
else
  throw "Failing cases: ${builtins.toJSON (lib.mapAttrs (name: _: results.${name}) failures)}"
