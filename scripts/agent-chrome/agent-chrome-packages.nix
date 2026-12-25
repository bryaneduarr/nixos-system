{
  coreutils,
  curl,
  fetchurl,
  findutils,
  google-chrome,
  iproute2,
  jq,
  lib,
  nodejs,
  procps,
  rsync,
  stdenvNoCC,
  systemd,
  util-linux,
  writeShellApplication,
}:
let
  commandFiles = [
    ../port-in-use/port-in-use.sh
    ./instance-registry.sh
    ./start-instance.sh
    ./stop-instance.sh
    ./ephemeral/ephemeral-instance.sh
    ./agent-chrome.sh
  ];

  chromeDevtoolsMcp = stdenvNoCC.mkDerivation (finalAttrs: {
    pname = "chrome-devtools-mcp";
    version = "1.17.0";

    src = fetchurl {
      url = "https://registry.npmjs.org/chrome-devtools-mcp/-/chrome-devtools-mcp-${finalAttrs.version}.tgz";
      hash = "sha512-ak40ip3Q5hp9U45Dta4nKM1rmG1PhKO66JoQvR1jCdfqK8m/HWPxEhXC9LZT4VVenAUkNjkfnYCjrisX53rHPg==";
    };

    nativeBuildInputs = [
      jq
      nodejs
    ];

    installPhase = ''
      runHook preInstall
      mkdir -p $out/lib/chrome-devtools-mcp
      cp -r . $out/lib/chrome-devtools-mcp
      entry="$out/lib/chrome-devtools-mcp/$(jq -er '.bin["chrome-devtools-mcp"]' package.json)"
      node "$entry" --version
      ln -s "$entry" $out/lib/chrome-devtools-mcp.js
      runHook postInstall
    '';
  });

  agentChrome = writeShellApplication {
    name = "agent-chrome";
    runtimeInputs = [
      coreutils
      curl
      findutils
      iproute2
      jq
      procps
      rsync
      systemd
      util-linux
    ];
    runtimeEnv.AGENT_CHROME_BIN = lib.getExe google-chrome;
    text = lib.concatMapStringsSep "\n" builtins.readFile commandFiles;
  };
in
{
  inherit agentChrome;

  agentChromeMcp = writeShellApplication {
    name = "agent-chrome-mcp";
    runtimeInputs = [
      agentChrome
      coreutils
      nodejs
    ];
    runtimeEnv.AGENT_CHROME_MCP_ENTRY = "${chromeDevtoolsMcp}/lib/chrome-devtools-mcp.js";
    text = builtins.readFile ./mcp-servers/agent-chrome-mcp.sh;
  };
}
