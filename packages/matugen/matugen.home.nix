{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.custom.matugen;
  tomlFormat = pkgs.formats.toml { };

  matugenConfig = {
    config = {
      reload_apps = false;
    };

    templates = {
      kitty = {
        input_path = "~/.config/matugen/templates/kitty.conf";
        output_path = "~/.config/kitty/matugen.conf";
      };

      zsh = {
        input_path = "~/.config/matugen/templates/zsh-syntax-highlighting.zsh";
        output_path = "~/.config/zsh/matugen-colors.zsh";
      };

      nvim = {
        input_path = "~/.config/matugen/templates/nvim-colors.lua";
        output_path = "~/.config/nvim/lua/matugen_colors.lua";
        post_hook = "pkill -USR1 nvim || true";
      };
    };
  };
in
{
  options.custom.matugen.enable = lib.mkEnableOption "Matugen wallpaper-based color templates";

  config = lib.mkIf cfg.enable {
    home.packages = [ pkgs.matugen ];

    xdg.configFile = {
      "matugen/config.toml".source = tomlFormat.generate "matugen-config.toml" matugenConfig;

      "matugen/templates/kitty.conf".text = ''
        foreground              {{colors.on_surface.default.hex}}
        background              {{colors.surface.default.hex}}
        selection_foreground    {{colors.on_primary_container.default.hex}}
        selection_background    {{colors.primary_container.default.hex}}

        cursor                  {{colors.primary.default.hex}}
        cursor_text_color       {{colors.surface.default.hex}}

        url_color               {{colors.tertiary.default.hex}}

        color0                  {{colors.surface.default.hex}}
        color1                  {{colors.error.default.hex}}
        color2                  {{colors.tertiary.default.hex}}
        color3                  {{colors.secondary.default.hex}}
        color4                  {{colors.primary.default.hex}}
        color5                  {{colors.primary_container.default.hex}}
        color6                  {{colors.tertiary_container.default.hex}}
        color7                  {{colors.on_surface.default.hex}}
        color8                  {{colors.surface_variant.default.hex}}
        color9                  {{colors.error.default.hex}}
        color10                 {{colors.tertiary.default.hex}}
        color11                 {{colors.secondary.default.hex}}
        color12                 {{colors.primary.default.hex}}
        color13                 {{colors.primary_container.default.hex}}
        color14                 {{colors.tertiary_container.default.hex}}
        color15                 {{colors.on_surface.default.hex}}

        active_tab_foreground   {{colors.on_primary.default.hex}}
        active_tab_background   {{colors.primary.default.hex}}
        inactive_tab_foreground {{colors.on_surface_variant.default.hex}}
        inactive_tab_background {{colors.surface_variant.default.hex}}
        tab_bar_background      {{colors.surface.default.hex}}

        active_border_color     {{colors.primary.default.hex}}
        inactive_border_color   {{colors.surface_variant.default.hex}}
      '';

      "matugen/templates/nvim-colors.lua".text = ''
        return {
          colors = {
            primary = "{{colors.primary.default.hex}}",
            on_primary = "{{colors.on_primary.default.hex}}",
            secondary = "{{colors.secondary.default.hex}}",
            on_secondary = "{{colors.on_secondary.default.hex}}",
            tertiary = "{{colors.tertiary.default.hex}}",
            on_tertiary = "{{colors.on_tertiary.default.hex}}",
            surface = "{{colors.surface.default.hex}}",
            on_surface = "{{colors.on_surface.default.hex}}",
            surface_variant = "{{colors.surface_variant.default.hex}}",
            on_surface_variant = "{{colors.on_surface_variant.default.hex}}",
            outline = "{{colors.outline.default.hex}}",
            error = "{{colors.error.default.hex}}",
            background = "{{colors.background.default.hex}}",
            on_background = "{{colors.on_background.default.hex}}",
          },
        }
      '';

      "matugen/templates/zsh-syntax-highlighting.zsh".text = ''

        ZSH_HIGHLIGHT_STYLES[command]='fg={{colors.primary.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[alias]='fg={{colors.primary.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[builtin]='fg={{colors.tertiary.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[function]='fg={{colors.secondary.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[precommand]='fg={{colors.primary.default.hex}},italic'

        ZSH_HIGHLIGHT_STYLES[path]='fg={{colors.on_surface.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[path_prefix]='fg={{colors.on_surface_variant.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[single-quoted-argument]='fg={{colors.tertiary.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[double-quoted-argument]='fg={{colors.tertiary.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[back-quoted-argument]='fg={{colors.secondary.default.hex}}'

        ZSH_HIGHLIGHT_STYLES[single-hyphen-option]='fg={{colors.secondary.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[double-hyphen-option]='fg={{colors.secondary.default.hex}}'

        ZSH_HIGHLIGHT_STYLES[unknown-token]='fg={{colors.error.default.hex}},bold'
        ZSH_HIGHLIGHT_STYLES[reserved-word]='fg={{colors.primary.default.hex}},bold'

        ZSH_HIGHLIGHT_STYLES[comment]='fg={{colors.on_surface_variant.default.hex}},italic'
        ZSH_HIGHLIGHT_STYLES[globbing]='fg={{colors.tertiary_container.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[history-expansion]='fg={{colors.secondary.default.hex}},bold'

        ZSH_HIGHLIGHT_STYLES[commandseparator]='fg={{colors.on_surface_variant.default.hex}}'
        ZSH_HIGHLIGHT_STYLES[redirection]='fg={{colors.secondary.default.hex}}'
      '';
    };
  };
}
