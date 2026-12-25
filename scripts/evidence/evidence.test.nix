let
  flake = import ../verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  inherit (pkgs) lib;

  installsGrim =
    target:
    let
      inherit (flake.nixosConfigurations.${target}.config.home-manager.users.bryaneduarr) home;
      evidence = lib.findFirst (package: package.name == "evidence") null home.packages;
    in
    lib.hasInfix "-grim-" evidence.text;

  takePicture = ''printf picture >"''${!#}"'';
  stubs = {
    grim = pkgs.writeShellScriptBin "grim" ''
      test ! -e "$HOME/monitor-off" || exit 1
      printf '%s\n' "$WAYLAND_DISPLAY" >"$HOME/display"
      ${takePicture}
    '';
    systemd = pkgs.symlinkJoin {
      name = "stubbed-systemd";
      paths = [
        (pkgs.writeShellScriptBin "systemctl" ''
          case "$1" in
            --system) echo "broken.service loaded failed failed Broken" ;;
            --user) echo "Failed to connect to bus" >&2; exit 1 ;;
          esac
        '')
        (pkgs.writeShellScriptBin "journalctl" ''
          if [[ "$*" == *--unit* ]]; then
            echo "the reason of the failure"
            exit
          fi
          echo "Dec  5 10:00:00 disk[12]: read error"
          echo "Dec 15 10:00:01 disk[13]: read error"
          echo "Dec 15 10:00:01 dbus[1]: Ignoring duplicate name 'example'"
        '')
      ];
    };
    windowsPowerShell = pkgs.writeShellScript "powershell" ''
      printf '%s' "''${!#}" >"$HOME/powershell-command"
      printf picture >"$(sed -n "s/.*Save('\(.*\)').*/\1/p" "$HOME/powershell-command" | tr '\\' /)"
    '';
  };
  desktop = pkgs.callPackage ./evidence-package.nix (stubs // { capturesDesktop = true; });
  headless = pkgs.callPackage ./evidence-package.nix stubs;

  check =
    pkgs.runCommand "evidence-test"
      {
        nativeBuildInputs = [
          pkgs.procps
          pkgs.python3
          (pkgs.writeShellScriptBin "wslpath" ''printf '%s\n' "$2"'')
        ];
      }
      ''
        export HOME="$PWD" XDG_RUNTIME_DIR="$PWD/runtime"
        mkdir runtime
        fail() { echo "$1" >&2; exit 1; }
        expect() { grep --quiet --fixed-strings -- "$2" "$1" || { cat "$1" >&2; fail "missing: $2"; }; }
        refuse() { if "$@" >refused 2>&1; then fail "accepted: $*"; fi; }

        refuse ${desktop}/bin/evidence
        refuse ${desktop}/bin/evidence unknown
        refuse ${desktop}/bin/evidence terminal

        ${desktop}/bin/evidence system >report
        expect report "No nrs or nfu run is recorded."
        expect report "broken.service (system)"
        expect report "the reason of the failure"
        expect report "The user services cannot be read: Failed to connect to bus"
        expect report "2 disk: read error"
        if grep "Ignoring duplicate name" report; then fail "harmless messages are listed"; fi

        refuse ${desktop}/bin/evidence screen
        expect refused "No desktop session is running"
        refuse ${headless}/bin/evidence screen
        expect refused "This host has no desktop session"
        python3 -c 'import socket; socket.socket(socket.AF_UNIX).bind("runtime/wayland-3")'
        touch runtime/wayland-3.lock
        picture="$(WAYLAND_DISPLAY=wayland-ended ${desktop}/bin/evidence screen)"
        test -s "$picture"
        expect display wayland-3
        touch monitor-off
        refuse ${desktop}/bin/evidence screen
        expect refused "Its monitors may be off"

        touch -d "10 days ago" .cache/nixos-system/evidence/old.png
        picture="$(WSL_DISTRO_NAME=NixOS ${headless}/bin/evidence screen)"
        test -s "$picture"
        test ! -e .cache/nixos-system/evidence/old.png
        test "$(stat -c %a .cache/nixos-system/evidence)" = 700

        ${desktop}/bin/evidence terminal bash -c 'printf "\033[31mred text\033[0m\n"; exit 3' >answer
        expect answer "The command ended with status 3."
        expect "$(sed -n 1p answer)" "red text"
        test "$(head -c 4 "$(sed -n 2p answer)" | tail -c 3)" = PNG
        ${desktop}/bin/evidence terminal bash -c 'echo ready; read -r' >answer
        expect answer "The command is still running."
        if pgrep --full "tmux -L evidence"; then fail "a hidden terminal stayed"; fi
        echo passed >"$out"
      '';
in
assert installsGrim "nixos";
assert !(installsGrim "wsl-x86_64");
builtins.readFile check == "passed\n"
