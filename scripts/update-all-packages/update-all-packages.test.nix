let
  flake = builtins.getFlake ("path:" + toString ../..);
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};

  update =
    settings:
    {
      command = [
        "bash"
        "scripts/update-all-packages/update-all-packages.sh"
      ];
    }
    // settings;

  heading = "Updating nixos";
  updated = "+ Update    nixpkgs, 2 Pi packages";
  current = "+ Update    everything is already current";
  checked = "+ Check     configuration is valid";
  answered = "+ Tools     all tools answer";
  fullLog = "Full log: ~/.cache/nixos-system/last-run.log";
  finished = {
    status = 0;
    checkout = "changed";
    running = "new";
  };
  notUpdated = {
    checkout = "same";
    running = "old";
  };
  refused = {
    status = 1;
    checkout = "same";
    commands = [ ];
  };
in
import ../system-target/stubbed-script-check.nix {
  inherit pkgs;
  cases = builtins.mapAttrs (_: update) {
    nixos.expected = finished // {
      screen = [
        heading
        updated
        checked
        "+ Build     3 packages"
        "+ Activate  new system is running"
        answered
        "Done."
      ];
    };
    wsl-aarch64 = {
      env = {
        TEST_RELEASE = "6.6-microsoft";
        TEST_ARCH = "aarch64";
      };
      expected = finished;
    };
    nothing-changed = {
      env.TEST_CURRENT = "true";
      running = "new";
      default = "new";
      expected = {
        status = 0;
        checkout = "same";
        screen = [
          heading
          current
          checked
          answered
          "Already up to date."
        ];
      };
    };
    pi-is-current = {
      env.TEST_CURRENT = "pi";
      running = "new";
      default = "new";
      expected = {
        status = 0;
        checkout = "changed";
        screen = [
          heading
          "+ Update    nixpkgs"
          checked
          answered
          "Already up to date."
        ];
      };
    };
    no-internet = {
      env.TEST_FAILURE = "offline";
      expected = notUpdated // {
        status = 1;
        screen = [
          heading
          "x Update    no internet connection"
          "Nothing was changed. Try again when you are online."
        ];
      };
    };
    one-download-fails = {
      env = {
        TEST_FAILURE = "pi-packages";
        TEST_STEP_SECONDS = "0.3";
      };
      expected = notUpdated // {
        status = 1;
        screen = [
          heading
          "x Update    Pi packages failed"
          ''error: No version matching "latest" found for specifier "knip"''
          fullLog
          "Nothing was changed."
        ];
      };
    };
    stale-flake-input = {
      env.TEST_FAILURE = "flake-input";
      expected = notUpdated // {
        status = 1;
      };
    };
    stopped-during-update = {
      env.TEST_STEP_SECONDS = "2";
      keys = [
        {
          after = "1 of 3 ready";
          send = "\\003";
        }
      ];
      expected = notUpdated // {
        status = 130;
        cursorIsHidden = false;
      };
    };
    build-fails = {
      env.TEST_FAILURE = "build";
      expected = {
        status = 1;
        running = "old";
      };
    };
    tools-fail = {
      env.TEST_FAILURE = "tools";
      expected = finished // {
        status = 7;
      };
    };
    native-aarch64 = {
      env.TEST_ARCH = "aarch64";
      expected = refused;
    };
    unsupported-host = {
      env.TEST_HOST = "Darwin";
      expected = refused;
    };
    unknown-native-hostname = {
      env.TEST_HOSTNAME = "unregistered-machine";
      expected = refused;
    };
  };
}
