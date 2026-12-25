let
  flake = import ../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  inherit (pkgs) lib;

  package = name: details: [
    "${name}@1.0.0"
    ""
    details
    "sha512-hash"
  ];
  variantsOf =
    parent: cpu: names:
    {
      ${parent} = package parent { optionalDependencies = lib.genAttrs names (_: "1.0.0"); };
    }
    // lib.genAttrs names (
      name:
      package name {
        os = "linux";
        inherit cpu;
      }
    );
  lock = builtins.toJSON {
    packages =
      variantsOf "agent" "x64" [
        "agent-linux-x64"
        "agent-linux-x64-musl"
        "agent-linux-x64-baseline"
        "agent-linux-x64-baseline-musl"
      ]
      // variantsOf "@scope/tool" "x64" [
        "@scope/tool-linux-x64-gnu"
        "@scope/tool-linux-x64-musl"
      ]
      // variantsOf "arm-tool" "arm64" [
        "arm-tool-linux-arm64"
        "arm-tool-linux-arm64-musl"
      ]
      // variantsOf "static-tool" "x64" [ "static-tool-linux-x64-musl" ]
      // {
        plain = package "plain" { };
      };
  };

  neededOn =
    cpu: musl: baseline:
    lib.importJSON (
      pkgs.runCommand "needed-variants"
        {
          nativeBuildInputs = [ pkgs.jq ];
          inherit lock;
        }
        ''
          jq --arg cpu ${cpu} --argjson needs_musl ${lib.boolToString musl} \
            --argjson needs_baseline ${lib.boolToString baseline} -f ${./unused-variants.jq} <<< "$lock" |
            jq 'with_entries(select(.value | not)) | keys' > "$out"
        ''
    );
in
assert
  neededOn "x64" false false == [
    "@scope/tool-linux-x64-gnu"
    "agent-linux-x64"
    "static-tool-linux-x64-musl"
  ];
assert
  neededOn "x64" false true == [
    "@scope/tool-linux-x64-gnu"
    "agent-linux-x64-baseline"
    "static-tool-linux-x64-musl"
  ];
assert
  neededOn "x64" true false == [
    "@scope/tool-linux-x64-musl"
    "agent-linux-x64-musl"
    "static-tool-linux-x64-musl"
  ];
assert neededOn "arm64" false false == [ "arm-tool-linux-arm64" ];
true
