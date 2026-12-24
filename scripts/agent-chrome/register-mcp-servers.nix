{
  command,
  homeDirectory,
  lib,
  pkgs,
}:
let
  isolatedEnvironment.AGENT_CHROME_INSTANCE = "ephemeral";

  mergeJsonFragment = pkgs.writeShellApplication {
    name = "merge-json-fragment";
    runtimeInputs = [
      pkgs.coreutils
      pkgs.jq
    ];
    text = builtins.readFile ./merge-json-fragment.sh;
  };

  json = pkgs.formats.json { };
  registerServers = file: harness: servers: ''
    run ${lib.getExe mergeJsonFragment} ${homeDirectory}/${file} ${json.generate "${harness}-chrome-mcp-servers.json" servers}
  '';

  buildClaudeCodeServer = env: {
    type = "stdio";
    inherit command env;
    args = [ ];
  };
  opencodeServer = {
    type = "local";
    command = [ command ];
  };
in
lib.concatStrings [
  (registerServers ".claude.json" "claude-code" {
    mcpServers = {
      chrome = buildClaudeCodeServer { };
      chrome-isolated = buildClaudeCodeServer isolatedEnvironment;
    };
  })
  (registerServers ".config/opencode/opencode.jsonc" "opencode" {
    mcp.servers = {
      chrome = opencodeServer;
      chrome-isolated = opencodeServer // {
        environment = isolatedEnvironment;
      };
    };
  })
  (registerServers ".pi/agent/mcp.json" "pi" {
    mcpServers = {
      chrome = {
        inherit command;
      };
      chrome-isolated = {
        inherit command;
        env = isolatedEnvironment;
      };
    };
  })
]
