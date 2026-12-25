let
  flake = import ../../scripts/verify/checkout-flake.nix;
  target = flake.nixosConfigurations.nixos;
  inherit (target) pkgs;
  home = target.config.home-manager.users.bryaneduarr;

  check =
    pkgs.runCommand "worktree-dev-test"
      {
        nativeBuildInputs = [ pkgs.git ];
        worktreeDev = home.home.file.".local/bin/worktree-dev".source;
      }
      ''
        bun() {
          cp -L apps/server/.env seen.env
          kill -TERM "$$"
          return 1
        }
        export -f bun

        git init --quiet repository
        cd repository
        mkdir -p apps/{client,web,admin}/node_modules/.bin apps/server node_modules/.bun/next/dist/bin
        touch node_modules/.bun/next/dist/bin/next
        printf 'SERVER_URL=original\nPORT=1\nSECRET=kept\n' | tee original.env >apps/server/.env

        if "$worktreeDev"; then
          echo "the interrupted command reported success" >&2
          exit 1
        fi
        grep --quiet '^SERVER_URL=http://localhost:' seen.env
        cmp original.env apps/server/.env
        test -L apps/client/node_modules/.bin/next

        kill_the_command() {
          kill -KILL "$$"
        }
        eval "original_$(declare -f bun)"
        bun() { kill_the_command; }
        export -f bun kill_the_command
        "$worktreeDev" || true
        test -L apps/server/.env
        rm -r "$TMPDIR"/worktree-dev.*
        eval "$(declare -f original_bun | sed '1s/original_//')"
        export -f bun
        "$worktreeDev" || true
        cmp original.env apps/server/.env
        test ! -e apps/server/.env.worktree-original

        mv apps/server/.env shared.env
        ln -s ../../shared.env apps/server/.env
        "$worktreeDev" || true
        test "$(readlink apps/server/.env)" = ../../shared.env
        cmp original.env shared.env

        echo passed >"$out"
      '';
in
assert builtins.readFile check == "passed\n";
true
