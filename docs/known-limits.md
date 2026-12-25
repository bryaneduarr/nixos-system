# Known limits

## System

- **`/bin` on older installations.** Since nixpkgs `23bf328`, activation turns `/bin` into a link to `/usr/bin` and moves the old folder to `/.bin.tmp`. If that folder holds extra files, later switches fail with `mv: cannot overwrite non-directory '/bin'`. Moving it away with `sudo mv /.bin.tmp /root/old-bin` and rebuilding should fix it; this has not been tried on WSL, which creates several files there.
- **Programs built for other distributions** need `programs.nix-ld`. The Claude program inside Pi and the browsers Playwright downloads depend on it.

## Docker

- **The `docker` group is as powerful as root.** A container can mount `/` and read or change every file, without a password. Run only images and compose files you trust.
- Rootless Docker closes this hole. Memory and processor limits work there too, but inside a container only user 0 is the user of the host. Before switching, each project must run its containers as user 0 in rootless mode, and the volumes in `/var/lib/docker` must be copied, because rootless Docker starts empty. Crawl4AI needs a user service, because the NixOS module for containers supports only Docker as root.

## Browsers

- Playwright's Chromium and Firefox run on WSL. Its WebKit needs library versions that nixpkgs does not have.
- The desktop portal ignores the default handler of a link type when several programs register it. T3 Code writes its own desktop entry at each start, so only that entry may handle `t3code://`.

## OneDrive

- Measured on the mount: listing a folder for the first time takes about 0.6 s, reading a file for the first time about 1.9 s, and cached reads no noticeable time.
- The folder list lives in memory, so it fills again after a restart. Loading the whole drive at start took more than 6 minutes, so the mount does not do it.

## Usage command

- `agents --usage` reads the OpenCode Go key from Pi's sign-in file, because OpenCode's own copy had expired.
- For OpenCode, the command assumes that `percent` means used, not left. No source confirmed it.

## Builds

- `bun install --cpu='*' --os=linux` downloads the packages of every processor, so one hash works on x86_64 and aarch64.
- The Nix sandbox has no `/usr/bin/env`. Run package scripts through `node` or `bun` instead of their first line.
