{ pkgs }:
let
  newest = import ./newest-versions.nix;
  newer = versions: { TEST_NEWEST = newest.environment versions; };
  everythingNewer = newer (newest.pins // newest.tools);

  update =
    {
      names ? [ ],
      ...
    }@settings:
    {
      command = [
        "bash"
        "scripts/update-all-packages/update-all-packages.sh"
      ]
      ++ names;
    }
    // removeAttrs settings [ "names" ];

  heading = "Updating nixos";
  checked = "+ Check     configuration is valid";
  built = "+ Build     3 packages";
  activated = "+ Activate  new system is running";
  answered = "+ Tools     all tools answer";
  allPins = "nixpkgs, 2 Pi packages, Antigravity, Engram, zsh-completions, chrome-devtools-mcp, Crawl4AI, agents, rule-audit";
  t3Line = "T3 Code runs the new version after you reopen it, or after t3 service restart.";
  fullLog = "Full log: ~/.cache/nixos-system/last-run.log";
  othersUpdated = "Everything else is up to date.";

  piFiles = [
    "packages/pi/bun.lock"
    "packages/pi/package-lock.json"
    "packages/pi/package.json"
  ];
  otherPinFiles = [
    "flake.lock"
    "packages/antigravity-cli/release.json"
    "packages/engram/engram-package.nix"
    "packages/zsh/plugins.nix"
    "scripts/agent-chrome/agent-chrome-packages.nix"
    "scripts/agents/agents-dependencies.nix"
    "scripts/agents/bun.lock"
    "scripts/agents/package.json"
    "scripts/rule-audit/bun.lock"
    "scripts/rule-audit/package.json"
    "scripts/rule-audit/rule-audit-checks.nix"
    "services/web-research/web-research.system.nix"
  ];
  bunFiles = [
    ".bun/install/global/package.json"
    unusedVariantFile
  ];
  unusedVariantFile = ".bun/install/global/unused-variant/package.json";
  browserFile = ".bun/install/global/node_modules/browser/package.json";
  skillsFile = ".bun/install/global/node_modules/skills/package.json";
  t3AppFiles = [
    ".local/share/t3code/.install.lock"
    ".local/share/t3code/T3-Code.AppImage"
  ];
  t3CommandFiles = [ ".t3/runtime/versions/1.0.0-nightly.20260202.2/t3" ];
  toolFiles = [
    browserFile
    skillsFile
  ]
  ++ bunFiles
  ++ t3AppFiles
  ++ t3CommandFiles;
  sort = builtins.sort builtins.lessThan;

  unchanged = {
    changedFiles = [ ];
    running = "old";
  };
  refused = unchanged // {
    status = 1;
    commands = [ ];
  };

  runCases =
    cases:
    import ../../system-target/stubbed-script-check.nix {
      inherit pkgs;
      cases = builtins.mapAttrs (_: update) cases;
    };
in
{
  inherit
    activated
    allPins
    answered
    browserFile
    bunFiles
    built
    checked
    everythingNewer
    fullLog
    heading
    newer
    newest
    otherPinFiles
    othersUpdated
    piFiles
    refused
    runCases
    skillsFile
    sort
    t3AppFiles
    t3CommandFiles
    t3Line
    toolFiles
    unchanged
    unusedVariantFile
    ;
}
