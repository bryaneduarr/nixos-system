{ config, ... }:
{
  hardware = {
    graphics = {
      enable = true;
      enable32Bit = true;
    };

    nvidia = {
      modesetting.enable = true;

      powerManagement = {
        enable = false;
        finegrained = false;
      };

      open = true;
      nvidiaSettings = true;
      package = config.boot.kernelPackages.nvidiaPackages.stable;
    };
  };

  boot.extraModprobeConfig = ''
    softdep snd_usb_audio pre: nvidia nvidia_modeset nvidia_drm nvidia_uvm
  '';

  services.xserver.videoDrivers = [ "nvidia" ];
}
