{
  emptyDirectory,
  importNpmLock,
  lib,
  stdenv,
}:
let
  npmRoot = ../.;
  inherit (stdenv.hostPlatform) node;

  accepts =
    value: accepted: builtins.elem value accepted || builtins.any (lib.hasPrefix "!") accepted;

  runsHere =
    module:
    accepts node.platform (module.os or [ node.platform ])
    && accepts node.arch (module.cpu or [ node.arch ])
    && accepts "glibc" (module.libc or [ "glibc" ]);
in
importNpmLock {
  inherit npmRoot;
  packageSourceOverrides = lib.mapAttrs (_: _: emptyDirectory) (
    lib.filterAttrs (_: module: !runsHere module)
      (lib.importJSON (npmRoot + "/package-lock.json")).packages
  );
}
