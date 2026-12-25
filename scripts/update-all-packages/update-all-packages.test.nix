let
  flake = import ../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  inherit (import ./testing/update-test.nix { inherit pkgs; })
    activated
    allPins
    answered
    built
    checked
    everythingNewer
    heading
    newer
    newest
    otherPinFiles
    piFiles
    refused
    runCases
    sort
    t3Line
    toolFiles
    ;
in
runCases {
  everything = {
    env = everythingNewer;
    expected = {
      status = 0;
      running = "new";
      changedFiles = sort (piFiles ++ otherPinFiles ++ toolFiles);
      screen = [
        heading
        "+ Update    ${allPins}"
        checked
        built
        activated
        "+ Tools     2 Bun packages, T3 Code"
        t3Line
        "Done."
      ];
    };
  };
  wsl-aarch64 = {
    env = newer newest.pins // {
      TEST_RELEASE = "6.6-microsoft";
      TEST_ARCH = "aarch64";
    };
    expected = {
      status = 0;
      running = "new";
      changedFiles = sort (piFiles ++ otherPinFiles);
    };
  };
  nothing-newer = {
    running = "new";
    default = "new";
    expected = {
      status = 0;
      changedFiles = [ ];
      screen = [
        heading
        "+ Update    everything is already current"
        checked
        answered
        "Already up to date."
      ];
    };
  };
  never-downgrades = {
    env = newer {
      first = "0.9.0";
      engram = "0.9.0";
      crawl4ai = "0.9.0";
      skills = "0.9.0";
      t3 = "1.0.0-nightly.20251231.1";
    };
    running = "new";
    default = "new";
    expected = {
      status = 0;
      changedFiles = [ ];
    };
  };
  major-engram-waits = {
    env = newer { engram = "2.0.0"; };
    running = "new";
    default = "new";
    expected = {
      status = 0;
      changedFiles = [ ];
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
}
