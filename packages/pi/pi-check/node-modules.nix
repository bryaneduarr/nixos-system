{
  callPackage,
  importNpmLock,
  nodejs_24,
}:
importNpmLock.buildNodeModules {
  npmRoot = ../.;
  nodejs = nodejs_24;
  derivationArgs = {
    npmDeps = callPackage ../pi-tools/npm-sources.nix { };
    npmFlags = [ "--legacy-peer-deps" ];
  };
}
