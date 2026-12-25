{
  biome,
  bun,
  git,
  lib,
  nodejs,
  runCommand,
  typescript,
}:
{
  name,
  projectRoot,
  dependencies,
}:
let
  source = lib.fileset.toSource {
    root = projectRoot;
    fileset = lib.fileset.difference projectRoot (
      lib.fileset.maybeMissing (projectRoot + "/node_modules")
    );
  };
in
runCommand "${name}-check"
  {
    nativeBuildInputs = [
      biome
      bun
      git
      nodejs
      typescript
    ];
  }
  ''
    export HOME="$TMPDIR"
    cp -r --no-preserve=mode ${source}/. .
    ln -s ${dependencies}/node_modules node_modules
    tsc --noEmit
    biome ci .
    ${lib.optionalString (builtins.pathExists (
      projectRoot + "/knip.json"
    )) "node node_modules/.bin/knip"}
    bun test
    touch "$out"
  ''
