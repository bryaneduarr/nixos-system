let
  flake = import ../../verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};

  package = resolved: version: { inherit resolved version; };
  registry = "https://registry.npmjs.org";
  lockfile = pkgs.writeText "package-lock.json" (
    builtins.toJSON {
      packages = {
        "" = {
          name = "root";
        };
        "node_modules/known" = package "${registry}/known/-/known-1.0.0.tgz" "1.0.0" // {
          integrity = "sha512-known";
        };
        "node_modules/plain" = package "${registry}/plain/-/plain-2.0.0.tgz" "2.0.0";
        "node_modules/a/node_modules/plain" = package "${registry}/plain/-/plain-2.0.0.tgz" "2.0.0";
        "node_modules/@scope/name" = package "${registry}/@scope/name/-/name-3.0.0.tgz" "3.0.0";
        "node_modules/from-git" = package "git+ssh://git@example.com/from-git.git#abc" "4.0.0";
      };
    }
  );
  withoutVersion = pkgs.writeText "package-lock.json" (
    builtins.toJSON {
      packages."node_modules/plain".resolved = "${registry}/plain/-/plain-2.0.0.tgz";
    }
  );

  stubbedNpm = pkgs.writeShellScriptBin "npm" ''
    echo "$5" >>requests
    if [[ -e broken-registry ]]; then echo '"not a checksum"'; exit; fi
    echo "\"sha512-$5\""
  '';

  check =
    pkgs.runCommand "restore-npm-integrity-check"
      {
        nativeBuildInputs = [
          pkgs.jq
          pkgs.nodejs
        ];
      }
      ''
        export PATH="${stubbedNpm}/bin:$PATH"
        restore() { node ${./restore-npm-integrity.cjs} "$1"; }
        fail() { echo "$1" >&2; cat package-lock.json >&2; exit 1; }

        cp --no-preserve=mode ${lockfile} package-lock.json
        restore package-lock.json
        jq --compact-output '[.packages[] | .integrity]' package-lock.json >found
        jq --compact-output --null-input \
          '[null, "sha512-@scope/name@3.0.0", "sha512-plain@2.0.0", null, "sha512-known", "sha512-plain@2.0.0"]' >expected
        cmp found expected || fail "wrong checksums: $(cat found)"
        test "$(sort requests | uniq -d)" = "" || fail "a package was requested twice"

        rm requests
        restore package-lock.json
        test ! -e requests || fail "a complete lockfile was requested again"

        cp --no-preserve=mode ${lockfile} package-lock.json
        touch broken-registry
        if restore package-lock.json 2>problem; then fail "an invalid checksum was accepted"; fi
        grep --quiet "No valid registry integrity found" problem
        cmp package-lock.json ${lockfile} || fail "a failed run changed the lockfile"

        cp --no-preserve=mode ${withoutVersion} package-lock.json
        if restore package-lock.json 2>problem; then fail "a package without a version was accepted"; fi
        grep --quiet "Missing version" problem
        echo passed >"$out"
      '';
in
builtins.readFile check == "passed\n"
