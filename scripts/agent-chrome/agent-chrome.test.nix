let
  flake = import ../../scripts/verify/checkout-flake.nix;
  desktop = flake.nixosConfigurations.nixos.config.home-manager.users.bryaneduarr;
  wsl = flake.nixosConfigurations.wsl-x86_64.config.home-manager.users.bryaneduarr;
  installedPaths = [
    ".local/bin/agent-chrome"
    ".local/bin/agent-chrome-mcp"
    ".agents/skills/agent-chrome/SKILL.md"
    ".claude/skills/agent-chrome/SKILL.md"
  ];
in
assert desktop.custom.agent-chrome.enable;
assert !wsl.custom.agent-chrome.enable;
assert builtins.all (path: desktop.home.file ? ${path}) installedPaths;
assert !(wsl.home.file ? ".local/bin/agent-chrome");
assert desktop.home.activation ? registerAgentChromeMcpServers;
true
