{
  callPackage,
  coreutils,
  findutils,
  gawk,
  gnused,
  grim,
  lib,
  systemd,
  tmux,
  writeShellApplication,
  capturesDesktop ? false,
  windowsPowerShell ? "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe",
}:
writeShellApplication {
  name = "evidence";
  runtimeInputs = [
    (callPackage ./terminal-picture.nix { })
    coreutils
    findutils
    gawk
    gnused
    systemd
    tmux
  ]
  ++ lib.optional capturesDesktop grim;
  runtimeEnv.WINDOWS_POWERSHELL = windowsPowerShell;
  text = lib.concatMapStringsSep "\n" builtins.readFile [
    ./report-system.sh
    ./capture-screen.sh
    ./capture-terminal.sh
    ./evidence.sh
  ];
}
