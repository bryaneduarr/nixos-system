{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.agent-chrome;
  inherit (config.home) homeDirectory;
  mcpCommandPath = ".local/bin/agent-chrome-mcp";

  inherit (pkgs.callPackage ./agent-chrome-packages.nix { }) agentChrome agentChromeMcp;

  installedFiles = {
    ".local/bin/agent-chrome" = lib.getExe agentChrome;
    ${mcpCommandPath} = lib.getExe agentChromeMcp;
    ".agents/skills/agent-chrome/SKILL.md" = ./skill/SKILL.md;
    ".claude/skills/agent-chrome/SKILL.md" = ./skill/SKILL.md;
  };
in
{
  options.custom.agent-chrome.enable = lib.mkEnableOption "real headed Chrome instances and their MCP servers for AI agents";

  config = lib.mkIf cfg.enable {
    home = {
      file = lib.mapAttrs (_: source: {
        inherit source;
        force = true;
      }) installedFiles;

      activation.registerAgentChromeMcpServers = lib.hm.dag.entryAfter [ "writeBoundary" ] (
        import ./mcp-servers/register-mcp-servers.nix {
          command = "${homeDirectory}/${mcpCommandPath}";
          inherit homeDirectory lib pkgs;
        }
      );
    };
  };
}
