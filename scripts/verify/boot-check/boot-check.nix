{ target }:
let
  flake = import ../checkout-flake.nix;
  inherit (flake.inputs) nixpkgs;
  inherit (nixpkgs) lib;

  machine =
    {
      config,
      lib,
      pkgs,
      ...
    }:
    {
      virtualisation = {
        cores = 4;
        diskSize = 6000;
        graphics = false;
        memorySize = 4096;
        restrictNetwork = true;
      };

      systemd.services.boot-report = {
        wantedBy = [ "multi-user.target" ];
        after = [ "multi-user.target" ];
        path = [
          config.security.wrapperDir
          config.systemd.package
          pkgs.su
        ];
        environment.EXPECTED_UNITS = toString (
          [ "home-manager-bryaneduarr" ]
          ++ lib.optional config.services.openssh.enable "sshd"
          ++ lib.optional config.services.tailscale.enable "tailscaled"
          ++ lib.optional config.services.postgresql.enable "postgresql"
          ++ lib.optional config.virtualisation.docker.enable "docker"
        );
        serviceConfig = {
          Type = "oneshot";
          StandardOutput = "file:/tmp/shared/report";
          StandardError = "inherit";
          ExecStopPost = "${lib.getExe' config.systemd.package "systemctl"} poweroff --force";
        };
        script = builtins.readFile ./report-boot.sh;
      };
    };

  withoutWindows = {
    wsl.enable = lib.mkForce false;
    boot.loader.grub.device = "nodev";
  };

  system = flake.nixosConfigurations.${target}.extendModules {
    modules = [
      "${nixpkgs}/nixos/modules/virtualisation/qemu-vm.nix"
      machine
    ]
    ++ lib.optional (lib.hasPrefix "wsl-" target) withoutWindows;
  };
in
system.pkgs.runCommand "boot-check-${target}" { requiredSystemFeatures = [ "kvm" ]; } ''
  mkdir shared xchg
  export TMPDIR="$PWD" SHARED_DIR="$PWD/shared" NIX_DISK_IMAGE="$PWD/disk.qcow2"
  timeout 180 ${system.config.system.build.vm}/bin/run-nixos-vm </dev/null >console || {
    tail -n 60 console
    exit 1
  }
  cat shared/report
  grep --quiet --line-regexp "The system works." shared/report
  cp shared/report "$out"
''
