let
  flake = import ../../scripts/verify/checkout-flake.nix;
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};

  check = pkgs.runCommand "onedrive-command-test" { } ''
    mkdir bin
    cat >bin/findmnt <<'STUB'
    #!${pkgs.runtimeShell}
    test -e "$TMPDIR/mounted"
    STUB
    cat >bin/systemctl <<'STUB'
    #!${pkgs.runtimeShell}
    case "$2" in
      is-active) exit 1 ;;
      start) touch "$TMPDIR/mounted" ;;
    esac
    STUB
    cat >bin/fusermount3 <<'STUB'
    #!${pkgs.runtimeShell}
    test ! -e "$TMPDIR/busy" && rm "$TMPDIR/mounted"
    STUB
    chmod +x bin/*
    export PATH="$PWD/bin:$PATH" SERVICE=mount.service MOUNT=/mount FUSERMOUNT="$PWD/bin/fusermount3"

    onedrive() {
      bash -u ${./onedrive-command.sh} "$@"
    }

    onedrive start
    test -e mounted
    onedrive stop
    test ! -e mounted

    touch mounted busy
    if onedrive stop; then
      echo "a mount that stayed was reported as stopped" >&2
      exit 1
    fi
    if onedrive restart | grep --quiet "already connected"; then
      echo "restart went on after a failed stop" >&2
      exit 1
    fi
    echo passed >"$out"
  '';
in
builtins.readFile check == "passed\n"
