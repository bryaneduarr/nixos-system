{ config, lib, ... }:
let
  cfg = config.custom.remote-access;
in
{
  options.custom.remote-access.enable = lib.mkEnableOption "SSH to the machine through the private Tailscale network";

  config = lib.mkIf cfg.enable {
    services = {
      openssh = {
        enable = true;
        openFirewall = false;

        settings = {
          KbdInteractiveAuthentication = false;
          PasswordAuthentication = false;
          PermitRootLogin = "no";
        };
      };

      tailscale = {
        enable = true;
        extraSetFlags = [ "--ssh" ];
      };
    };

    networking.firewall.interfaces.${config.services.tailscale.interfaceName}.allowedTCPPorts =
      config.services.openssh.ports;

    systemd.services.tailscaled.after = [ "multi-user.target" ];
  };
}
