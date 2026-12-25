let
  flake = import ../../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  inherit (import ./update-test.nix { inherit pkgs; })
    activated
    built
    checked
    bunFiles
    everythingNewer
    newer
    piFiles
    runCases
    skillsFile
    t3CommandFiles
    unchanged
    ;
in
runCases {
  one-tool = {
    names = [ "skills" ];
    env = everythingNewer // {
      TEST_SUDO = "refused";
    };
    expected = {
      status = 0;
      running = "old";
      changedFiles = [ skillsFile ] ++ bunFiles;
      screen = [
        "Updating skills"
        "+ Tools     skills 2.0.0"
        "Done."
      ];
    };
  };
  t3code-by-command-name = {
    names = [ "t3" ];
    env = everythingNewer;
    expected = {
      status = 0;
      changedFiles = t3CommandFiles;
    };
  };
  one-pin = {
    names = [ "first" ];
    env = everythingNewer;
    expected = {
      status = 0;
      running = "new";
      changedFiles = piFiles;
      screen = [
        "Updating first"
        "+ Update    first 2.0.0"
        checked
        built
        activated
        "Done."
      ];
    };
  };
  current-package = {
    names = [ "skills" ];
    env.TEST_SUDO = "refused";
    expected = unchanged // {
      status = 0;
      screen = [
        "Updating skills"
        "+ Update    everything is already current"
        "Already up to date."
      ];
    };
  };
  unknown-name = {
    names = [
      "skills"
      "unknown-package"
    ];
    env = everythingNewer;
    expected = unchanged // {
      status = 2;
      screen = [
        "Unknown package: unknown-package"
        "Choose a group or a package:"
        "  inputs           nixpkgs"
        "  pi               first second"
        "  antigravity"
        "  engram"
        "  zsh-completions"
        "  agent-chrome     chrome-devtools-mcp"
        "  crawl4ai"
        "  agents           agents-library"
        "  rule-audit       audit-library"
        "  bun              skills browser"
        "  t3code           t3code-app t3code-cli"
      ];
    };
  };
  list-changes-nothing = {
    names = [ "--list" ];
    env = everythingNewer // {
      TEST_SUDO = "refused";
    };
    expected = unchanged // {
      status = 0;
    };
  };
  major-engram-by-name = {
    names = [ "engram" ];
    env = newer { engram = "2.0.0"; };
    expected = {
      status = 0;
      changedFiles = [ "packages/engram/engram-package.nix" ];
    };
  };
}
