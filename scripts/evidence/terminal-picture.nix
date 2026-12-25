{
  charm-freeze,
  coreutils,
  jetbrains-mono,
  librsvg,
  makeFontsConf,
  writeShellApplication,
}:
writeShellApplication {
  name = "terminal-picture";
  runtimeInputs = [
    charm-freeze
    coreutils
    librsvg
  ];
  runtimeEnv.FONTCONFIG_FILE = makeFontsConf { fontDirectories = [ jetbrains-mono ]; };
  text = ''
    if (($# != 1)); then
      printf 'Usage: terminal-picture <file.png>, with the terminal text on standard input\n' >&2
      exit 2
    fi
    drawing="$(mktemp --suffix .svg)"
    trap 'rm -f "$drawing"' EXIT
    freeze --language ansi --output "$drawing" >/dev/null
    rsvg-convert --zoom 1.5 --output "$1" "$drawing"
  '';
}
