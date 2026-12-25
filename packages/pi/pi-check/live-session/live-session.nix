{
  bash,
  bun,
  callPackage,
  fd,
  git,
  herdr,
  jq,
  lib,
  linkFarm,
  nodejs_24,
  procps,
  ripgrep,
  runCommand,
  tmux,
  homeFiles,
}:
let
  dependencies = callPackage ../node-modules.nix { };
  isAgentFile = name: _: lib.hasPrefix ".pi/agent/" name;
  agentFiles = linkFarm "pi-agent-files" (
    lib.mapAttrs (_: file: file.source) (lib.filterAttrs isAgentFile homeFiles)
  );
in
runCommand "pi-live-session"
  {
    nativeBuildInputs = [
      bun
      (callPackage ../../../../scripts/evidence/terminal-picture.nix { })
      fd
      git
      herdr
      jq
      nodejs_24
      procps
      ripgrep
      tmux
    ];
    env.SHELL = lib.getExe bash;
  }
  ''
    mkdir live-session
    ln -s ${dependencies}/node_modules node_modules
    cp ${./fake-model.ts} live-session/fake-model.ts
    bash ${./live-session.sh} ${agentFiles} "$out"
  ''
