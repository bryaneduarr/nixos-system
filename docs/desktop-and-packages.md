# Desktop and packages

```mermaid
flowchart LR
  option["custom.desktop-session.compositor"] --> niri
  option --> hyprland[Hyprland and Waybar]
  constants[appearance-constants.nix] --> niri
  constants --> hyprland
  constants --> fonts[GTK, Qt, Rofi and Kitty]
  wallpaper[Wallpaper] --> theme[desktop-theme]
  theme --> matugen[Matugen colors] --> kitty[Kitty and new Zsh sessions]
  theme --> gtk[GTK theme and color preference]
```

## Switch the compositor

1. Set `custom.desktop-session.compositor` in `hosts/desktop/desktop.nix` to `"niri"` or `"hyprland"`.
2. Run `nrs`, log out, and log in through Ly. A running compositor is never replaced.

Only the selected compositor is installed. Waybar runs only with Hyprland.

When Hyprland is selected, activation copies an unmanaged `~/.config/hypr/hyprland.conf` to `hyprland.conf.unmanaged.<timestamp>` before it links the managed one. Hyprland writes such a file itself when it starts without a configuration, and that file would otherwise block activation.

## Appearance

`system/desktop-session/appearance-constants.nix` holds the fonts, gaps, corner radius and blur strength for both compositors.

- Hyprland applies `gaps_in` to each of two neighboring windows, so niri uses twice that value and corrects the outer edge with [struts](https://niri-wm.github.io/niri/Configuration:-Layout.html#struts).
- Niri stops programs from opening maximized to the edges, because that state ignores gaps. `Super+F` gives a full-width column that keeps them.
- Niri's blur is experimental. It can disappear while a window opens, closes or is dragged. See [its limits](https://niri-wm.github.io/niri/Window-Effects.html#non-xray-effects-experimental).
- `vrr = 2` in the Hyprland settings turns on adaptive sync only for full-screen programs.

## Niri bindings

`settings.kdl` and `keybindings.kdl` in `packages/niri` are joined into one file, which `niri validate` checks during the build. The bindings follow niri's own defaults, and `keybindings.test.nix` reports any default that is missing or changed after an update.

## Wallpapers and theme

- `Super+Shift+W` picks a random image from `~/wallpapers` and updates the colors. Login restores the last one.
- `Super+Shift+D` switches between light and dark. `desktop-theme light` and `desktop-theme dark` select one. The choice stays in `~/.local/state/desktop-theme/mode`.
- The login script tries to set the wallpaper every 50 ms. The daemon restarts at once until Wayland is up, and a failed try returns immediately, so the image appears as soon as it can.
- Programs with their own appearance setting can ignore the system theme.

The right Alt key sends `Ctrl+B`, the prefix of Herdr and tmux. `keyd` does this below the compositor.

## Neovim

`~/.config/nvim` links to the checkout instead of the Nix store, because lazy.nvim writes `lazy-lock.json` there. Edits apply without a rebuild.

- Leader keys are set before lazy.nvim loads, or plugin mappings would use the old leader.
- `packages/neovim` installs the Spanish dictionary. Without that file, spelling uses English only.
- Mason has `clangd` and `clang-format` only for x86_64. On aarch64 they come from the `clang-tools` package.
- The left side of a diff is the Git index, so it is read-only.
- The statusline repeats the last diagnostic counts in insert mode, so they do not flicker while you type.
- nvim-tree's own Git marks list every status inside a folder. A custom decorator shows one mark, and it is built after the plugin loads because it extends one of its classes.
- yazi.nvim [needs netrw turned off](https://github.com/mikavilpas/yazi.nvim/issues/802).
- Icons are written as codes, such as `\u{276f}`.

The last-location command, the centered scrolling keys, the snippet escape key and the LSP progress text are adapted from [MariaSolOs/dotfiles](https://github.com/MariaSolOs/dotfiles).

## Programs

- **Herdr** comes from nixpkgs with a patch that upstream does not have. `Ctrl+B`, then `T`, hides or shows the tab bar, and `tab_bar_start_hidden` starts it hidden. After an update, detach with `Ctrl+B`, then `Q`, and run `herdr` again to use the new client.
- **typescript-language-server** has a wrong dependency hash in nixpkgs. `development-tools` replaces that hash only while it is still the wrong one.
- **Playwright** looks for Debian or Ubuntu packages and rejects NixOS, so that check is turned off.

### When the Herdr patch no longer applies

1. If upstream added a tab bar toggle, delete `packages/herdr/overlay.nix`, the `patches` folder and `herdrOverlay` in `flake.nix`, and use the upstream setting.
2. Otherwise apply the patch to the new source with `git apply --3way`, resolve the conflicts, and write it back with `git diff`.
3. Run `nrs build` before `nrs`.
