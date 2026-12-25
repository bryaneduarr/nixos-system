{ pkgs }:
let
  inherit (pkgs) lib;

  configuration = ../../nvim;
  lockedPlugins = lib.importJSON (configuration + "/lazy-lock.json");

  quotedAddresses =
    file:
    map builtins.head (
      builtins.filter builtins.isList (
        builtins.split ''"([A-Za-z0-9_-]+/[A-Za-z0-9._-]+)"'' (builtins.readFile file)
      )
    );
  addresses = [
    "folke/lazy.nvim"
  ]
  ++ lib.concatMap quotedAddresses (
    lib.filesystem.listFilesRecursive (configuration + "/lua/plugins")
  );

  fetchPlugin =
    name: commit:
    let
      address = lib.findFirst (
        candidate: lib.hasSuffix "/${name}" candidate
      ) (throw "lazy-lock.json lists ${name}, but no plugin file names it") addresses;
    in
    builtins.fetchTree {
      type = "github";
      owner = builtins.dirOf address;
      repo = name;
      rev = commit;
    };

  installPlugin =
    name:
    { branch, commit }:
    ''
      cp -r --no-preserve=mode ${fetchPlugin name commit} "$plugins/${name}"
      mkdir -p "$plugins/${name}/.git/refs/remotes/origin"
      echo ${commit} >"$plugins/${name}/.git/HEAD"
      echo "ref: refs/remotes/origin/${branch}" >"$plugins/${name}/.git/refs/remotes/origin/HEAD"
    '';
in
{
  inherit lockedPlugins;

  install = ''
    export HOME="$PWD/home"
    plugins="$HOME/.local/share/nvim/lazy"
    mkdir -p "$plugins" "$HOME/.config"
    cp -r --no-preserve=mode ${configuration} "$HOME/.config/nvim"
    ${lib.concatStrings (lib.mapAttrsToList installPlugin lockedPlugins)}
  '';
}
