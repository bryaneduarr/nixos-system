let
  flake = import ../../../scripts/verify/checkout-flake.nix;
  inherit (flake.nixosConfigurations.nixos) pkgs;
  inherit (pkgs) lib;
  inherit (pkgs.callPackage ../agent-chrome-packages.nix { }) agentChrome agentChromeMcp;

  user = "agent";
  buildCompositor = socket: extraArguments: {
    wantedBy = [ "default.target" ];
    serviceConfig.ExecStart = "${lib.getExe' pkgs.weston "weston"} --backend=headless --no-config --idle-time=0 --socket=${socket} ${extraArguments}";
  };

  leftoverBrowsersTest = pkgs.writeShellApplication {
    name = "leftover-browsers-test";
    runtimeInputs = [
      agentChrome
      agentChromeMcp
      pkgs.coreutils
      pkgs.gnugrep
      pkgs.procps
      pkgs.systemd
    ];
    text = builtins.readFile ./leftover-browsers.test.sh;
  };

  check = pkgs.testers.runNixOSTest {
    name = "agent-chrome-leftover-browsers";
    nodes.machine = {
      virtualisation = {
        cores = 4;
        memorySize = 4096;
      };
      hardware.graphics.enable = true;
      users.users.${user} = {
        isNormalUser = true;
        linger = true;
      };
      systemd.user.services = {
        with-monitor = buildCompositor "with-monitor" "";
        without-monitor = buildCompositor "without-monitor" "--no-outputs";
      };
    };
    testScript = ''
      machine.wait_for_unit("multi-user.target")
      print(machine.succeed("systemd-run --machine=${user}@ --user --quiet --pipe --wait ${lib.getExe leftoverBrowsersTest} 2>&1", timeout=300))
    '';
  };
in
builtins.pathExists check
