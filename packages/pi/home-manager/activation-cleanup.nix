{
  config,
  lib,
  pkgs,
  ...
}:
lib.mkIf config.custom.pi.enable {
  home.activation.preparePiFiles = lib.hm.dag.entryBefore [ "linkGeneration" ] ''
    for path in \
      "$HOME/.pi/agent/settings.json" \
      "$HOME/.pi/agent/lsp.json" \
      "$HOME/.pi/agent/lsp/lsp.lock.json" \
      "$HOME/.pi/agent/extensions/clear.ts" \
      "$HOME/.pi/agent/extensions/quiet-tools.ts" \
      "$HOME/.pi/agent/AGENTS.md"; do
      if { [ -e "$path" ] || [ -L "$path" ]; } && [ ! -L "$path" ]; then
        run rm -f "$path"
      fi
    done

    if [ -d "$HOME/.pi/agent/npm" ] && [ ! -L "$HOME/.pi/agent/npm" ]; then
      run rm -rf "$HOME/.pi/agent/npm"
    fi

    if [ -e "$HOME/.bun/bin/pi" ] || [ -L "$HOME/.bun/bin/pi" ]; then
      if ! run --quiet ${lib.getExe pkgs.bun} remove --global @earendil-works/pi-coding-agent; then
        warnEcho "Bun could not remove its Pi package. Only its command is deleted."
      fi
      run rm -f "$HOME/.bun/bin/pi"
    fi
  '';
}
