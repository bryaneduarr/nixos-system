let
  flake = import ../../scripts/verify/checkout-flake.nix;
  home = flake.nixosConfigurations.nixos.config.home-manager.users.bryaneduarr;
  scheme = "x-scheme-handler/t3code";
  launcher = "${home.home.homeDirectory}/.local/bin/t3code";
  entry = home.xdg.desktopEntries.t3code-local;
in
assert !(builtins.elem scheme (if entry.mimeType == null then [ ] else entry.mimeType));
assert !(builtins.hasAttr scheme home.xdg.mimeApps.defaultApplications);
assert
  builtins.match ".*T3CODE_DESKTOP_LAUNCHER_PATH=${launcher}\n.*"
    home.home.file.".local/bin/t3code".text != null;
true
