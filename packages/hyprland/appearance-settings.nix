let
  appearance = import ../../system/desktop-session/appearance-constants.nix;
in
{
  animation = {
    bezier = [
      "expressiveFastSpatial, 0.42, 1.67, 0.21, 0.90"
      "expressiveSlowSpatial, 0.39, 1.29, 0.35, 0.98"
      "expressiveDefaultSpatial, 0.38, 1.21, 0.22, 1.00"
      "emphasizedDecel, 0.05, 0.7, 0.1, 1"
      "emphasizedAccel, 0.3, 0, 0.8, 0.15"
      "standardDecel, 0, 0, 0, 1"
      "menu_decel, 0.1, 1, 0, 1"
      "menu_accel, 0.52, 0.03, 0.72, 0.08"
      "stall, 1, -0.1, 0.7, 0.85"
    ];

    animation = [
      "windowsIn, 1, 3, emphasizedDecel, popin 80%"
      "fadeIn, 1, 3, emphasizedDecel"
      "windowsOut, 1, 2, emphasizedDecel, popin 90%"
      "fadeOut, 1, 2, emphasizedDecel"
      "windowsMove, 1, 3, emphasizedDecel, slide"
      "border, 1, 10, emphasizedDecel"

      "layersIn, 1, 2.7, emphasizedDecel, popin 93%"
      "layersOut, 1, 2.4, menu_accel, popin 94%"

      "fadeLayersIn, 1, 0.5, menu_decel"
      "fadeLayersOut, 1, 2.7, stall"

      "workspaces, 1, 7, menu_decel, slide"

      "specialWorkspaceIn, 1, 2.8, emphasizedDecel, slidevert"
      "specialWorkspaceOut, 1, 1.2, emphasizedAccel, slidevert"

      "zoomFactor, 1, 3, standardDecel"
    ];
  };

  cursor = {
    zoom_factor = 1;
    zoom_rigid = false;
    zoom_disable_aa = true;
    hotspot_padding = 1;
  };

  decoration = {
    inherit (appearance) rounding;
    rounding_power = 2.5;

    blur = {
      enabled = true;
      inherit (appearance.blur) size passes;
      ignore_opacity = true;
      xray = false;
      new_optimizations = false;
    };

    dim_inactive = false;
  };

  general = {
    gaps_in = appearance.gaps.inner;
    gaps_out = appearance.gaps.outer;
    gaps_workspaces = 50;
    border_size = 0;
    "col.active_border" = "rgba(33ccffee) rgba(00ff99ee) 45deg";
    "col.inactive_border" = "rgba(595959aa)";
    layout = "dwindle";

    allow_tearing = true;
  };
}
