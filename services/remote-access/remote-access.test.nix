let
  flake = import ../../scripts/verify/checkout-flake.nix;
  inherit (flake.inputs.nixpkgs) lib;

  isPrivate =
    target:
    let
      inherit (flake.nixosConfigurations.${target}) config;
      inherit (config.networking) firewall;
      sshSettings = config.services.openssh.settings;
      sudoersRules = lib.concatMap (rule: rule.commands) config.security.sudo.extraRules;
      withoutPassword = lib.filter (command: lib.elem "NOPASSWD" (command.options or [ ])) sudoersRules;
    in
    assert !sshSettings.PasswordAuthentication;
    assert !sshSettings.KbdInteractiveAuthentication;
    assert sshSettings.PermitRootLogin == "no";
    assert !lib.elem 22 firewall.allowedTCPPorts;
    assert lib.elem 22 firewall.interfaces.tailscale0.allowedTCPPorts;
    assert lib.elem "--ssh" config.services.tailscale.extraSetFlags;
    assert config.security.sudo.wheelNeedsPassword;
    assert withoutPassword == [ ];
    true;
in
lib.all isPrivate [
  "nixos"
  "wsl-x86_64"
  "wsl-aarch64"
]
