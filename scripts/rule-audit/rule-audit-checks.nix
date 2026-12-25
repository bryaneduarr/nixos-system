{
  callPackage,
  runCommand,
  repository,
}:
{
  rule-audit = callPackage ../../packages/bun/bun-project-check.nix { } {
    name = "rule-audit";
    projectRoot = ./.;
    dependencies = callPackage ../../packages/bun/bun-project-dependencies.nix { } {
      pname = "rule-audit-dependencies";
      version = "0.2.0";
      projectRoot = ./.;
      outputHash = "sha256-RO5hYCI2yjjrKDrp/IBMb9mHGcNruS0PyaIrGY87o+4=";
    };
  };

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
