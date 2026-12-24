{
  config,
  lib,
  ...
}:
lib.mkIf config.custom.pi.enable {
  home.sessionVariables = {
    PI_FFF_MODE = "override";
    FFF_ENABLE_ROOT_SCAN = "0";
    FFF_ENABLE_HOME_SCAN = "0";
    POWERLINE_NERD_FONTS = "0";
  };
}
