let
  flake = import ../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};

  password = {
    after = "Password:";
    send = "correct-password\\r";
  };
  stopAt = after: {
    inherit after;
    send = "\\003";
  };
  rebuild =
    settings:
    {
      command = [
        "bash"
        "scripts/system-target/rebuild.sh"
      ];
      keys = [ password ];
      env = {
        TEST_SUDO = "password";
      }
      // (settings.env or { });
      expected = {
        exposed = false;
        cursorIsHidden = false;
      }
      // settings.expected;
    }
    // removeAttrs settings [
      "env"
      "expected"
    ];

  heading = "Rebuilding nixos";
  checked = "+ Check     configuration is valid";
  built = "+ Build     3 packages";
  wrongPassword = "Wrong password, try again.";
  stopped = "Stopped by you.";
in
import ./stubbed-script-check.nix {
  inherit pkgs;
  cases = builtins.mapAttrs (_: rebuild) {
    password-asked-once.expected = {
      status = 0;
      running = "new";
      screen = [
        heading
        checked
        built
        "+ Activate  new system is running"
        "Done."
      ];
    };
    wrong-password = {
      keys = [
        (password // { send = "\\rwrong\\rwrong again\\r"; })
      ];
      expected = {
        status = 1;
        running = "old";
        screen = [
          wrongPassword
          wrongPassword
          wrongPassword
          "Stopped. Nothing was changed."
        ];
      };
    };
    second-password-is-right = {
      keys = [ (password // { send = "wrong\\rcorrect-password\\r"; }) ];
      running = "new";
      default = "new";
      expected = {
        status = 0;
        screen = [
          wrongPassword
          heading
          checked
          "Already up to date."
        ];
      };
    };
    nothing-changed = {
      running = "new";
      default = "new";
      expected = {
        status = 0;
        screen = [
          heading
          checked
          "Already up to date."
        ];
      };
    };
    running-but-not-default = {
      running = "new";
      env.TEST_ALREADY_BUILT = "true";
      expected = {
        status = 0;
        screen = [
          heading
          checked
          "+ Build     already built"
          "+ Activate  this system now starts by default"
          "Done."
        ];
      };
    };
    missing-tools = {
      running = "new";
      default = "new";
      env.TEST_MISSING_TOOLS = "skills\n";
      expected = {
        status = 0;
        screen = [
          heading
          checked
          "+ Tools     1 Bun package installed"
          "Done."
        ];
      };
    };
    tools-fail = {
      env = {
        TEST_MISSING_TOOLS = "skills\n";
        TEST_FAILURE = "tools";
      };
      expected = {
        status = 1;
        running = "new";
      };
    };
    stopped-at-password = {
      keys = [ (stopAt "Password:") ];
      expected = {
        status = 130;
        running = "old";
        screen = [
          "Password: "
          stopped
        ];
      };
    };
    stopped-during-build = {
      keys = [
        password
        (stopAt "2 of 3")
      ];
      env.TEST_STEP_SECONDS = "1";
      expected = {
        status = 130;
        running = "old";
      };
    };
    stopped-during-activation = {
      keys = [
        password
        (stopAt "switching to")
      ];
      env.TEST_STEP_SECONDS = "0.6";
      expected = {
        status = 130;
        running = "new";
      };
    };
  };
}
