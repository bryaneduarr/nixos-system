let
  flake = import ../../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  inherit (pkgs) lib;

  oldRevision = lib.strings.replicate 40 "1";
  newRevision = lib.strings.replicate 40 "2";
  tags = {
    latest = "1.10.0";
    beta = "2.0.0-beta.3";
    nightly = "2.0.0-nightly.20260202.10";
    preview = "2.0.0-preview.4";
    linux-x64 = "3.0.0-linux-x64";
    "rust-v1" = "1.99.0";
  };
  gitTags = lib.concatMapStrings (tag: "${newRevision}\trefs/tags/${tag}\n") [
    "v1.4.0"
    "v1.12.0"
    "v1.13.0-rc1"
    "v2.0.0"
  ];
  masonPackages = {
    lua-language-server = "pkg:github/LuaLS/lua-language-server@3.9.0";
    stylua = "pkg:github/johnnymorganz/stylua@v2.1.0?asset=linux";
  };

  package = group: installed: answer: result: {
    inherit
      group
      installed
      answer
      result
      ;
    name = "example";
    source = "https://example.com/packages";
  };
  packages = {
    stable-follows-latest = package "bun" "1.9.0" tags "1.10.0 newer";
    beta-stays-beta = package "bun" "2.0.0-beta.1" tags "2.0.0-beta.3 newer";
    nightly-stays-nightly =
      package "t3code" "2.0.0-nightly.20260202.9" tags
        "2.0.0-nightly.20260202.10 newer";
    preview-stays-preview = package "bun" "2.0.0-preview.3" tags "2.0.0-preview.4 newer";
    missing-channel-is-current = package "bun" "1.0.0-canary.1" tags "1.0.0-canary.1 current";
    same-version = package "bun" "1.10.0" tags "1.10.0 current";
    never-downgrades = package "bun" "1.11.0" tags "1.10.0 current";
    nightly-never-downgrades =
      package "t3code" "2.0.0-nightly.20260203.1" tags
        "2.0.0-nightly.20260202.10 current";
    new-revision = package "inputs" oldRevision "<id>Commit/${newRevision}</id>" "${newRevision} newer";
    same-revision = package "tmux" newRevision "${newRevision}\tHEAD" "${newRevision} current";
    range-limits-git-tags = package "neovim" "v1.4.0" gitTags "v1.12.0 newer" // {
      source = "git+https://example.com/plugin#1.*";
    };
    mason-package = package "mason" "3.8.0" masonPackages "3.9.0 newer" // {
      name = "lua-language-server";
    };
    mason-package-with-options = package "mason" "v2.1.0" masonPackages "v2.1.0 current" // {
      name = "stylua";
    };
    engram-minor = package "engram" "2.2.1" { tag_name = "v2.3.0"; } "v2.3.0 newer";
    engram-major-waits = package "engram" "2.2.1" { tag_name = "v3.0.0"; } "v3.0.0 held";
    docker-tags = package "crawl4ai" "0.8.0" {
      results = map (name: { inherit name; }) [
        "latest"
        "0.9.0-rc1"
        "0.8.10"
        "0.8.9"
      ];
    } "0.8.10 newer";
    no-answer = package "bun" "1.0.0" null "? failed";
  };

  choose =
    name:
    {
      group,
      installed,
      source,
      answer,
      ...
    }@case:
    let
      answerText = if builtins.isString answer then answer else builtins.toJSON answer;
    in
    ''
      mkdir ${name}
      touch ${name}/none
      ${lib.optionalString (answer != null) "printf '%s\\n' ${lib.escapeShellArg answerText} > ${name}/0"}
      printf '%s\t' ${group} ${case.name} ${installed} ${lib.escapeShellArg source} > rows
      printf '\n' >> rows
      printf '%s\n' ${lib.escapeShellArg source} > sources
      jq -rRn --rawfile rows rows --rawfile sources sources -f ${./choose-versions.jq} ${name}/* > result
      jq -Rn --arg name ${name} 'input | split("\t") | { ($name): "\(.[3]) \(.[4])" }' result >> results
    '';

  results = lib.importJSON (
    pkgs.runCommand "chosen-versions" { nativeBuildInputs = [ pkgs.jq ]; } ''
      ${lib.concatStrings (lib.mapAttrsToList choose packages)}
      jq -s add results > "$out"
    ''
  );
  failures = lib.filterAttrs (name: result: result != packages.${name}.result) results;
in
if failures == { } then true else throw "Wrong versions: ${builtins.toJSON failures}"
