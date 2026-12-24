{
  biome,
  bun,
  callPackage,
  fd,
  importNpmLock,
  lib,
  nodejs_24,
  ripgrep,
  stdenvNoCC,
  typescript,
}:
let
  dependencies = importNpmLock.buildNodeModules {
    npmRoot = ../.;
    nodejs = nodejs_24;
    derivationArgs = {
      npmDeps = callPackage ../pi-tools/npm-sources.nix { };
      npmFlags = [ "--legacy-peer-deps" ];
    };
  };
in
stdenvNoCC.mkDerivation {
  name = "pi-check";
  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../agent-configuration
      ../pi-tools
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
    runHook postBuild
  '';

  installPhase = ''
    runHook preInstall
    touch "$out"
    runHook postInstall
  '';
}
