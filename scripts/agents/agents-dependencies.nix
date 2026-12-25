{ callPackage }:
callPackage ../../packages/bun/bun-project-dependencies.nix { } {
  pname = "agents-dependencies";
  version = "0.1.0";
  projectRoot = ./.;
  outputHash = "sha256-4c6hYt+KENWX7tPQWraPg1Ehig1wAxCO2wBVY0HEjws=";
}
