let
  flake = import ../../scripts/verify/checkout-flake.nix;
  inherit (flake.inputs.nixpkgs) lib;
  inherit (flake.nixosConfigurations.nixos) config;
  home = config.home-manager.users.bryaneduarr;
  mountedDevices = map (path: config.fileSystems.${path}.device) [
    "/"
    "/boot"
  ];
in
assert config.networking.hostName == "nixos";
assert config.boot.loader.systemd-boot.enable;
assert lib.all (lib.hasPrefix "/dev/disk/by-uuid/") mountedDevices;
assert builtins.elem "nvidia" config.services.xserver.videoDrivers;
assert config.hardware.graphics.enable32Bit;
assert config.services.displayManager.enable;
assert lib.all (name: config.services.${name}.enable) [
  "openssh"
  "pipewire"
  "postgresql"
  "tailscale"
];
assert config.virtualisation.docker.enable;
assert !config.custom.playwright.enable;
assert home.custom.agent-chrome.enable;
assert home.custom.onedrive.remote == "OneDrive";
assert lib.versions.major config.services.postgresql.package.version == "18";
true
