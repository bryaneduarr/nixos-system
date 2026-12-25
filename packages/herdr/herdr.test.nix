let
  flake = import ../../scripts/verify/checkout-flake.nix;
  config = flake.nixosConfigurations.nixos.config.home-manager.users.bryaneduarr;
  herdrConfig = config.home.file.".config/herdr/config.toml";
  settings = fromTOML (builtins.readFile herdrConfig.source);
in
assert settings.ui.sound.agents.pi == "off";
assert settings.ui.tab_bar_start_hidden;
assert builtins.match ".*server reload-config.*" herdrConfig.onChange != null;
true
