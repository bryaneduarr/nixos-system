{
  biome,
  bun,
  callPackage,
  git,
  lib,
  runCommand,
  stdenvNoCC,
  typescript,
  repository,
}:
let
  dependencies = stdenvNoCC.mkDerivation {
    pname = "rule-audit-dependencies";
    version = "0.2.0";
    src = lib.fileset.toSource {
      root = ./.;
      fileset = lib.fileset.unions [
        ./package.json
        ./bun.lock
      ];
    };
    nativeBuildInputs = [ bun ];
    dontConfigure = true;
    dontFixup = true;

    buildPhase = ''
      runHook preBuild
      export HOME="$TMPDIR"
      export BUN_INSTALL_CACHE_DIR="$TMPDIR/bun-cache"
      bun install --frozen-lockfile --ignore-scripts --no-progress --cpu='*' --os=linux
      runHook postBuild
    '';

    installPhase = ''
      runHook preInstall
      mkdir "$out"
      mv node_modules "$out/node_modules"
      runHook postInstall
    '';

    outputHashMode = "recursive";
    outputHashAlgo = "sha256";
    outputHash = "sha256-VEbWwRdXCXJuKKJqgyb1t8hC1+yg4sIYTuR/30xSXBI=";
  };

  source = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.difference ./. (lib.fileset.maybeMissing ./node_modules);
  };
in
{
  rule-audit =
    runCommand "rule-audit-check"
      {
        nativeBuildInputs = [
          biome
          bun
          git
          typescript
        ];
      }
      ''
        export HOME="$TMPDIR"
        cp -r --no-preserve=mode ${source}/. .
        ln -s ${dependencies}/node_modules node_modules
        tsc --noEmit
        biome ci .
        bun test
        touch "$out"
      '';

  repository-rules =
    runCommand "repository-rules-check"
      {
        nativeBuildInputs = [ (callPackage ./rule-audit-package.nix { }) ];
      }
      ''
        rule-audit --root ${repository}
        touch "$out"
      '';
}
