{
  buildNpmPackage,
  callPackage,
  importNpmLock,
  lib,
  nodejs_24,
}:
buildNpmPackage {
  pname = "declarative-pi-packages";
  version = "0.1.0";

  src = ../.;

  nodejs = nodejs_24;
  npmDeps = callPackage ./npm-sources.nix { };
  inherit (importNpmLock) npmConfigHook;
  npmFlags = [ "--legacy-peer-deps" ];
  dontNpmBuild = true;

  installPhase = builtins.readFile ./install-pinned-npm-packages.sh;

  meta = {
    description = "Pinned npm packages used by the Pi Coding Agent";
    platforms = lib.platforms.unix;
  };
}
