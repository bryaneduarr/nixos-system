{
  bun,
  lib,
  makeWrapper,
  stdenvNoCC,
}:
stdenvNoCC.mkDerivation {
  pname = "rule-audit";
  version = "0.2.0";
  src = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.difference (lib.fileset.fileFilter (
      file: file.hasExt "ts" && !lib.hasSuffix ".test.ts" file.name
    ) ./.) (lib.fileset.maybeMissing ./node_modules);
  };
  nativeBuildInputs = [ makeWrapper ];
  dontConfigure = true;
  dontBuild = true;

  installPhase = ''
    runHook preInstall
    mkdir -p "$out/lib/rule-audit" "$out/bin"
    cp -r . "$out/lib/rule-audit"
    makeWrapper ${lib.getExe bun} "$out/bin/rule-audit" --add-flags "$out/lib/rule-audit/rule-audit.ts"
    runHook postInstall
  '';

  meta.mainProgram = "rule-audit";
}
