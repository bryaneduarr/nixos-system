{
  input = {
    kb_layout = "us";
    numlock_by_default = true;
    repeat_delay = 250;
    repeat_rate = 35;
    follow_mouse = 1;
    off_window_axis_events = 2;
    touchpad = {
      natural_scroll = true;
      disable_while_typing = true;
      clickfinger_behavior = true;
      scroll_factor = 0.7;
    };
    sensitivity = 0;
  };

  bind = [
    "SUPER, T, exec, kitty"
    "SUPER, Q, killactive"
    "SUPER, M, exit"
    "SUPER, V, togglefloating"
    "SUPER, R, exec, rofi -show drun"
    "SUPER, P, pseudo"
    "SUPER, B, exec, zen-twilight"
    "SUPER SHIFT, D, exec, desktop-theme toggle"
    "SUPER SHIFT, J, layoutmsg, togglesplit"

    "SUPER, left, movefocus, l"
    "SUPER, right, movefocus, r"
    "SUPER, up, movefocus, u"
    "SUPER, down, movefocus, d"
    "SUPER, h, movefocus, l"
    "SUPER, l, movefocus, r"
    "SUPER, k, movefocus, u"
    "SUPER, j, movefocus, d"

    "SUPER, 1, workspace, 1"
    "SUPER, 2, workspace, 2"
    "SUPER, 3, workspace, 3"
    "SUPER, 4, workspace, 4"
    "SUPER, 5, workspace, 5"

    "SUPER SHIFT, 1, movetoworkspace, 1"
    "SUPER SHIFT, 2, movetoworkspace, 2"
    "SUPER SHIFT, 3, movetoworkspace, 3"
    "SUPER SHIFT, 4, movetoworkspace, 4"
    "SUPER SHIFT, 5, movetoworkspace, 5"

    "SUPER SHIFT, W, exec, bash $HOME/.config/wallpapers/awww-wallpaper-switch.sh"
  ];

  bindm = [
    "SUPER, mouse:272, movewindow"
    "SUPER, mouse:273, resizewindow"
  ];
}
