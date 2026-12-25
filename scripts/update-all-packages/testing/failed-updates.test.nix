let
  flake = import ../../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  inherit (import ./update-test.nix { inherit pkgs; })
    browserFile
    bunFiles
    everythingNewer
    fullLog
    heading
    otherPinFiles
    othersUpdated
    piFiles
    runCases
    skillsFile
    sort
    t3AppFiles
    toolFiles
    unchanged
    unusedVariantFile
    ;
in
runCases {
  failures-stay-separate = {
    env = everythingNewer // {
      TEST_BROKEN = "pi-tools skills t3 browser-lookup";
    };
    expected = {
      status = 1;
      running = "new";
      changedFiles = sort (otherPinFiles ++ t3AppFiles ++ [ unusedVariantFile ]);
    };
  };
  broken-pi-update = {
    names = [
      "pi"
      "skills"
    ];
    env = everythingNewer // {
      TEST_BROKEN = "pi-tools";
    };
    expected = {
      status = 1;
      running = "old";
      changedFiles = [ skillsFile ] ++ bunFiles;
      screen = [
        "Updating pi skills"
        "x Update    failed: pi"
        "+ Tools     skills 2.0.0"
        "error: pi: pi-tools: error: pi does not start"
        fullLog
        othersUpdated
      ];
    };
  };
  one-broken-tool = {
    names = [ "bun" ];
    env = everythingNewer // {
      TEST_BROKEN = "skills";
    };
    expected = {
      status = 1;
      changedFiles = [ browserFile ] ++ bunFiles;
      screen = [
        "Updating bun"
        "x Tools     browser 2.0.0; failed: skills"
        "error: skills: skills@2.0.0 failed to resolve"
        fullLog
        othersUpdated
      ];
    };
  };
  user-edit-is-kept = {
    names = [ "pi" ];
    env = everythingNewer // {
      TEST_FAILURE = "edited";
    };
    expected = {
      status = 1;
      running = "old";
      changedFiles = [ "packages/pi/package.json" ];
    };
  };
  unreadable-package-list = {
    command = [
      "bash"
      "-c"
      "echo broken >flake.lock; bash scripts/update-all-packages/update-all-packages.sh --list"
    ];
    expected = unchanged // {
      status = 5;
      changedFiles = [ "flake.lock" ];
      screen = [
        "error: jq: parse error: Invalid numeric literal at line 2, column 0"
        fullLog
        "Nothing was changed."
      ];
    };
  };
  killed-tool-update = {
    names = [ "skills" ];
    env = everythingNewer // {
      TEST_FAILURE = "killed-tools";
    };
    expected = {
      status = 1;
      running = "old";
    };
  };
  no-internet = {
    env.TEST_FAILURE = "offline";
    expected = unchanged // {
      status = 1;
      screen = [
        heading
        "x Update    no internet connection"
        "Nothing was changed. Try again when you are online."
      ];
    };
  };
  stale-flake-input = {
    env = everythingNewer // {
      TEST_FAILURE = "flake-input";
    };
    names = [ "nixpkgs" ];
    expected = unchanged // {
      status = 1;
    };
  };
  stopped-during-update = {
    env = everythingNewer // {
      TEST_STEP_SECONDS = "2";
    };
    keys = [
      {
        after = "3 of 9 ready";
        send = "\\003";
      }
    ];
    expected = {
      status = 130;
      running = "old";
      cursorIsHidden = false;
    };
  };
  stopped-while-replacing-files = {
    names = [ "skills" ];
    env = everythingNewer // {
      TEST_REPLACE_SECONDS = "1";
    };
    keys = [
      {
        after = ''"add","--global"'';
        send = "\\003";
      }
    ];
    expected = {
      status = 130;
      changedFiles = [ skillsFile ] ++ bunFiles;
    };
  };
  stopped-during-build = {
    env = everythingNewer // {
      TEST_STEP_SECONDS = "0.6";
    };
    keys = [
      {
        after = "1 of 3";
        send = "\\003";
      }
    ];
    expected = {
      status = 130;
      running = "old";
      changedFiles = sort (piFiles ++ otherPinFiles ++ toolFiles);
    };
  };
  first-run-with-old-helpers = {
    env = everythingNewer // {
      TEST_FAILURE = "build";
    };
    expected = {
      status = 1;
      running = "old";
      changedFiles = sort (piFiles ++ otherPinFiles ++ toolFiles);
    };
  };
}
