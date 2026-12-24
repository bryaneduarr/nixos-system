# Startup

## Open the boot menu

The menu is hidden, and NixOS starts right away. To choose Windows 11 or an older system, hold **Space** from the moment the ASUS logo appears until the menu shows.

- If the menu does not appear, restart and try again, or tap Space repeatedly. The time in which the key counts is short.
- From a running system, `systemctl reboot --boot-loader-menu=30` restarts into the menu without a key.
- F8 at the ASUS logo opens the board's own list of boot devices.

## Go back to the previous system

1. Hold Space at startup and choose the NixOS entry with the lower generation number.
2. That system runs until the next restart. To keep it, run `sudo nixos-rebuild switch --rollback`.

The daily cleanup removes systems that were replaced more than 14 days ago, so a replaced system stays in the menu for two weeks. Deleting generations by hand removes this way back.

## BIOS settings for the ROG STRIX Z690-E

First restart once without BIOS changes and check that Space opens the menu. Then change one setting at a time, and after each one check the menu, the keyboard and Windows.

Press Delete at the ASUS logo, or run `systemctl reboot --firmware-setup`. Press F7 for Advanced Mode and F10 to save. The names come from the ASUS manual of January 2022, so a newer BIOS may place them slightly differently. Write down each old value, because setting it back undoes the change.

| Setting | Value | What it does | Why it is safe |
| --- | --- | --- | --- |
| Boot > Boot Configuration > Post Delay Time | 0 sec | Removes the extra wait at the logo | It is only a wait. Delete must be pressed sooner; the command above still opens the BIOS |
| Ai Tweaker > DRAM Timing Control > MRC Fast Boot | Enabled | Shortens the memory check at each start | It does not touch disks or keys. Use it only if the computer has no memory errors or crashes, and undo it if they appear |
| Advanced > Network Stack Configuration > Network Stack | Disabled | Skips starting from the network | Windows and NixOS start from the internal disk, and both keep their network |
| Boot > Boot Configuration > Fast Boot | Enabled | Prepares only the devices needed to start | Change it last. If the keyboard or Space stops working at startup, set it to Disabled |

With Fast Boot enabled, leave Next Boot after AC Power Loss on Normal Boot: switching the power supply off and on then gives a normal start. Leave CSM, Secure Boot, USB, VMD and storage settings alone. Changing them can stop Windows or the keyboard from working.

## How the desktop starts

```mermaid
flowchart LR
  modules["Kernel modules<br/>NVIDIA before USB audio"] --> home["Home Manager"]
  home --> login["Login screen"]
  login --> target["graphical.target"]
  network["Wi-Fi connected"] --> background["Docker, Crawl4AI, Tailscale"]
  target --> background
```

- **USB audio loads after NVIDIA.** The board's USB audio driver needs about 4 s to start. In the boots where it started first, the NVIDIA driver finished only when it did, and the login screen waited for both. Sound is ready a few seconds after the login screen starts.
- **Docker, Crawl4AI and Tailscale start after `multi-user.target`.** They wait for the network, which takes about 6 s on Wi-Fi. The order keeps the login screen from counting that wait. A Docker command run earlier waits for the daemon through its socket. A service that `multi-user.target` waits for must not need Docker while it starts, or the two wait for each other.
- `systemd-analyze` and `systemd-analyze critical-chain` show the times of the current boot.

## Terminal

- Nix provides the zsh plugins, so a new shell downloads and checks nothing. Their order matters: fzf-tab needs the completion system, and syntax highlighting must come last.
- The completion list is cached in `~/.cache/zsh/completions` and rebuilt when an installed package changes it. The system-wide zsh setup does not build its own, because two lists with different contents would rebuild each other at every start. Delete the file to force a rebuild.
- zsh-completions is pinned to a commit after 0.36.0, which has the completions for `ctest` and `cpack`.
- Powerlevel10k draws the zsh prompt, and Starship draws the fish prompt.
- Matugen writes zsh colors to `~/.config/zsh`, so an empty `.keep` file creates that folder.
- In tmux, the plugin manager TPM must be the last plugin setting.

## Hosts and services

- Steam and Proton need the 32-bit graphics libraries.
- The OneDrive remote name is case-sensitive and must match the section in `rclone.conf`.
- The web research secrets are generated on the machine, so they never enter Git or the Nix store.
