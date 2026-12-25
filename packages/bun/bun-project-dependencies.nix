{
  bun,
  lib,
  stdenvNoCC,
}:
{
  pname,
  version,
  projectRoot,
  outputHash,
}:
stdenvNoCC.mkDerivation {
  inherit pname version outputHash;
  src = lib.fileset.toSource {
    root = projectRoot;
    fileset = lib.fileset.unions [
      (projectRoot + "/package.json")
      (projectRoot + "/bun.lock")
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
}
