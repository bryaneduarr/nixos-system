let
  flake = import ../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};

  derivation = "/nix/store/00000000000000000000000000000000-nixos-system-nixos-27.05.drv";
  script = "scripts/system-target/rebuild.sh";
  words = pkgs.lib.splitString " ";
  evaluate = target: arguments: [
    (
      words "nix path-info --derivation"
      ++ arguments
      ++ [ "path:@run@/checkout#nixosConfigurations.${target}.config.system.build.toplevel" ]
    )
    (words "nix-store --query --outputs ${derivation}")
  ];
  build = arguments: [
    (words "nix build --verbose --print-build-logs" ++ arguments ++ [ "${derivation}^*" ])
  ];
  checkSudo = [ (words "sudo -n true") ];
  activate = [
    (words "sudo -n @home@/new-system/sw/bin/nixos-rebuild switch --store-path @home@/new-system")
    (words "nixos-rebuild switch --store-path @home@/new-system")
  ];
  findMissingTools = [ (words "bun-global-tools missing") ];

  wslLimits = words "--max-jobs 1 --cores 2";
  wslKernel.TEST_RELEASE = "6.6-microsoft";

  rebuild = env: arguments: expected: {
    inherit env expected;
    command = [
      "bash"
      script
    ]
    ++ arguments;
  };
  switches = target: arguments: {
    status = 0;
    running = "new";
    commands =
      checkSudo
      ++ evaluate target arguments
      ++ build (arguments ++ [ "--no-link" ])
      ++ activate
      ++ findMissingTools;
  };
  refused = {
    status = 1;
    commands = [ ];
  };

  checked = "+ Check     configuration is valid";
  unchanged = "Your running system was not changed.";
  fullLog = "Full log: ~/.cache/nixos-system/last-run.log";
in
import ./stubbed-script-check.nix {
  inherit pkgs;
  cases = {
    switch-nixos = rebuild { } [ ] (
      switches "nixos" [ ]
      // {
        screen = [
          "Rebuilding nixos"
          checked
          "+ Build     3 packages"
          "+ Activate  new system is running"
          "Done."
        ];
      }
    );
    switch-wsl-x86_64 = rebuild wslKernel [ "--show-trace" ] (
      switches "wsl-x86_64" (wslLimits ++ [ "--show-trace" ])
    );
    switch-wsl-aarch64 = rebuild (wslKernel // { TEST_ARCH = "aarch64"; }) [ ] (
      switches "wsl-aarch64" wslLimits
    );
    build = rebuild (wslKernel // { TEST_SUDO = "refused"; }) [ "build" "--show-trace" ] {
      status = 0;
      running = "old";
      commands =
        let
          arguments = wslLimits ++ [ "--show-trace" ];
        in
        evaluate "wsl-x86_64" arguments
        ++ build (
          arguments
          ++ [
            "--out-link"
            "result"
          ]
        );
    };
    dry-build = rebuild { TEST_SUDO = "refused"; } [ "dry-build" ] {
      status = 0;
      running = "old";
      commands = evaluate "nixos" [ ] ++ build [ "--dry-run" ];
    };
    other-arguments = rebuild { } [ "--rollback" ] {
      status = 0;
      commands = checkSudo ++ [
        (words "sudo nixos-rebuild switch --flake path:@run@/checkout#nixos --rollback")
        (words "nixos-rebuild switch --flake path:@run@/checkout#nixos --rollback")
      ];
    };
    native-aarch64 = rebuild { TEST_ARCH = "aarch64"; } [ ] refused;
    unknown-architecture = rebuild { TEST_ARCH = "unknown"; } [ ] refused;
    unsupported-host = rebuild { TEST_HOST = "Darwin"; } [ ] refused;
    unknown-native-hostname = rebuild { TEST_HOSTNAME = "unregistered-machine"; } [ ] refused;

    another-run-is-active = {
      command = [
        "bash"
        "-c"
        ''
          mkdir -p ~/.cache/nixos-system
          exec 9>~/.cache/nixos-system/run.lock
          flock 9
          bash ${script} 9>&-
        ''
      ];
      expected = refused // {
        running = "old";
        screen = [ "Another nrs or nfu is running. Nothing was changed." ];
      };
    };
    build-fails = rebuild { TEST_FAILURE = "build"; } [ ] {
      status = 1;
      running = "old";
      screen = [
        "Rebuilding nixos"
        checked
        "x Build     pi-tools failed"
        "error: hash mismatch in pi-tools"
        fullLog
        unchanged
      ];
    };
    evaluation-fails = rebuild { TEST_FAILURE = "evaluation"; } [ ] {
      status = 1;
      running = "old";
      screen = [
        "Rebuilding nixos"
        "x Check     configuration is not valid"
        "error: undefined variable 'fish' (scripts/system-target/rebuild.sh:3)"
        fullLog
        unchanged
      ];
    };
    activation-fails = rebuild { TEST_FAILURE = "activation"; } [ ] {
      status = 1;
      screen = [
        "Rebuilding nixos"
        checked
        "+ Build     3 packages"
        "x Activate  the switch failed"
        "error: example.service did not start"
        fullLog
        "The new system is running, but a part of it did not start."
      ];
    };
    no-terminal-for-password = rebuild { TEST_SUDO = "password"; } [ ] {
      status = 1;
      running = "old";
      commands = checkSudo;
    };
  };
}
