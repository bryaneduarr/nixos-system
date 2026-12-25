{
  biome,
  bun,
  callPackage,
  fd,
  lib,
  nodejs_24,
  ripgrep,
  stdenvNoCC,
  typescript,
}:
let
  dependencies = callPackage ./node-modules.nix { };
  installedHarness = import ../home-manager/installed-source.nix {
    inherit lib;
  } ../agent-configuration/harness;
in
stdenvNoCC.mkDerivation {
  name = "pi-check";
  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../agent-configuration
      ../pi-tools
      ./live-session
      ../package.json
      ../tsconfig.json
      ../biome.json
      ../knip.json
    ];
  };
  nativeBuildInputs = [
    biome
    bun
    fd
    nodejs_24
    ripgrep
    typescript
  ];
  dontConfigure = true;

  buildPhase = ''
    runHook preBuild
    export HOME="$TMPDIR"
    export COLORTERM=truecolor
    ln -s ${dependencies}/node_modules node_modules
    tsc --noEmit
    biome ci .
    node node_modules/.bin/knip
    bun test
    bash ${./check-installed-worker.sh} ${installedHarness}
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    touch "$out"
    runHook postInstall
  '';
}
