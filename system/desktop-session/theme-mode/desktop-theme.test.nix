let
  flake = builtins.getFlake ("path:" + toString ../../..);
  pkgs = flake.inputs.nixpkgs.legacyPackages.${builtins.currentSystem};
  inherit (pkgs) lib;

  stubCommand = pkgs.writeShellScript "desktop-theme-test-stub" ''
    command="''${0##*/}"
    {
      printf '%s' "$command"
      printf ' <%s>' "$@"
      printf '\n'
    } >> "$THEME_TEST_EVENTS"
    if [ "$command" = matugen ]; then
      sleep "''${THEME_TEST_DELAY:-0}"
    fi
    failure_variable="THEME_TEST_FAIL_$command"
    exit "''${!failure_variable:-0}"
  '';

  scenario =
    name: steps:
    let
      result = pkgs.runCommand "desktop-theme-${name}" { nativeBuildInputs = [ pkgs.util-linux ]; } ''
        export HOME="$TMPDIR/home"
        export PATH="$HOME/bin:$PATH"
        export THEME_TEST_EVENTS="$HOME/events"
        export XDG_STATE_HOME="$HOME/.local/state" XDG_CACHE_HOME="$HOME/.cache" XDG_CONFIG_HOME="$HOME/.config"
        export XDG_CURRENT_DESKTOP=niri
        theme_script=${./desktop-theme.sh}
        mode_file="$XDG_STATE_HOME/desktop-theme/mode"
        wallpaper_cache="$XDG_CACHE_HOME/matugen/last-wallpaper"
        mkdir -p "$HOME/bin" "$out"
        for command in gsettings matugen kitty pkill; do
          ln -s ${stubCommand} "$HOME/bin/$command"
        done
        touch "$THEME_TEST_EVENTS"

        snapshot() {
          mkdir "$out/$1"
          echo "$2" > "$out/$1/status"
          cat "$mode_file" > "$out/$1/mode" 2>/dev/null || echo missing > "$out/$1/mode"
          sed "s|$HOME|~|g" "$wallpaper_cache" > "$out/$1/cache" 2>/dev/null || echo missing > "$out/$1/cache"
          sed "s|$HOME|~|g" "$THEME_TEST_EVENTS" > "$out/$1/events"
          : > "$THEME_TEST_EVENTS"
        }

        run() {
          local label="$1"
          local status=0
          shift
          bash "$theme_script" "$@" || status=$?
          snapshot "$label" "$status"
        }

        ${steps}
      '';
    in
    label:
    let
      read = file: lib.trim (builtins.readFile "${result}/${label}/${file}");
    in
    {
      status = lib.toInt (read "status");
      mode = read "mode";
      cache = read "cache";
      events = lib.filter (line: line != "") (lib.splitString "\n" (read "events"));
    };

  matugenEvents = run: lib.filter (lib.hasPrefix "matugen ") run.events;

  modeApplied =
    mode: run:
    let
      gtkTheme = if mode == "dark" then "Adwaita-dark" else "Adwaita";
    in
    run.status == 0
    && run.mode == mode
    && builtins.elem "gsettings <set> <org.gnome.desktop.interface> <gtk-theme> <${gtkTheme}>" run.events
    && builtins.elem "gsettings <set> <org.gnome.desktop.interface> <color-scheme> <prefer-${mode}>" run.events
    && lib.hasInfix "<--mode> <${mode}>" (lib.last (matugenEvents run));

  toggles = scenario "toggles" ''
    for compositor in Hyprland niri; do
      rm -f "$mode_file"
      XDG_CURRENT_DESKTOP="$compositor" run "$compositor-light" toggle
      XDG_CURRENT_DESKTOP="$compositor" run "$compositor-dark" toggle
    done
  '';

  savedModes = scenario "saved-modes" ''
    run default-apply apply
    run set-light light
    XDG_CURRENT_DESKTOP=Hyprland run saved-light-apply apply
  '';

  wallpapers = scenario "wallpapers" ''
    mkdir -p "$(dirname "$wallpaper_cache")"
    echo image > "$HOME/image with spaces.png"
    echo "$HOME/image with spaces.png" > "$wallpaper_cache"
    run cached light
    echo image > "$HOME/new wallpaper.png"
    run explicit apply "$HOME/new wallpaper.png"
    echo "$HOME/deleted.png" > "$wallpaper_cache"
    run deleted light
  '';

  concurrentToggles = scenario "concurrent-toggles" ''
    export THEME_TEST_DELAY=0.2
    bash "$theme_script" toggle & first=$!
    bash "$theme_script" toggle & second=$!
    status=0
    wait "$first" || status=$?
    wait "$second" || status=$?
    snapshot both "$status"
  '';

  imageEvent = path: "matugen <image> <~/${path}> <--mode> <light> <--source-color-index> <0>";
  lastArguments = run: map (event: lib.last (lib.splitString " " event)) (matugenEvents run);

  failures = scenario "failures" ''
    run invalid-action invalid
    mkdir -p "$(dirname "$mode_file")"
    echo invalid > "$mode_file"
    run invalid-mode apply
    THEME_TEST_FAIL_matugen=1 run renderer-failure toggle
    THEME_TEST_FAIL_gsettings=1 run gsettings-failure toggle
    THEME_TEST_FAIL_pkill=1 run reload-failure toggle
  '';

  checks = {
    toggleRoundTripInHyprland =
      modeApplied "light" (toggles "Hyprland-light") && modeApplied "dark" (toggles "Hyprland-dark");
    toggleRoundTripInNiri =
      modeApplied "light" (toggles "niri-light") && modeApplied "dark" (toggles "niri-dark");
    applyDefaultsToDark = modeApplied "dark" (savedModes "default-apply");
    applyPreservesSavedLight = modeApplied "light" (savedModes "saved-light-apply");
    cachedWallpaperWithSpacesIsUsedUnchanged =
      modeApplied "light" (wallpapers "cached")
      && (wallpapers "cached").cache == "~/image with spaces.png"
      && builtins.elem (imageEvent "image with spaces.png") (wallpapers "cached").events;
    explicitWallpaperPreservesLight =
      modeApplied "light" (wallpapers "explicit")
      && builtins.elem (imageEvent "new wallpaper.png") (wallpapers "explicit").events;
    deletedWallpaperUsesFallbackColor = builtins.elem "matugen <color> <hex> <#89b4fa> <--mode> <light>" (wallpapers "deleted")
    .events;
    simultaneousTogglesAreSerialized =
      (concurrentToggles "both").status == 0
      && (concurrentToggles "both").mode == "dark"
      &&
        lastArguments (concurrentToggles "both") == [
          "<light>"
          "<dark>"
        ];
    invalidActionChangesNothing =
      failures "invalid-action" == {
        status = 2;
        mode = "missing";
        cache = "missing";
        events = [ ];
      };
    invalidModeFileRecoversToDark = modeApplied "dark" (failures "invalid-mode");
    rendererFailureCommitsNothing =
      (failures "renderer-failure").status != 0
      && (failures "renderer-failure").mode == "dark"
      && map (lib.hasPrefix "matugen ") (failures "renderer-failure").events == [ true ];
    gsettingsFailureKeepsMode =
      (failures "gsettings-failure").status != 0 && (failures "gsettings-failure").mode == "dark";
    reloadFailureDoesNotFailToggle = modeApplied "light" (failures "reload-failure");
  };

  failed = lib.attrNames (lib.filterAttrs (_: passed: !passed) checks);
in
if failed == [ ] then
  lib.attrNames checks
else
  throw "desktop-theme checks failed: ${lib.concatStringsSep ", " failed}"
