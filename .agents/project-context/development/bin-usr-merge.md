# /bin migration failure

2026-12-24, revision `50e829f` plus uncommitted `flake.lock` update.

- nixpkgs `23bf328` activation (`binsh`) turns `/bin` into a symlink to `usr/bin`, via `/.bin.tmp`.
- Extra files in the old `/bin` (NixOS-WSL creates several) survive in `/.bin.tmp`; later switches fail with `mv: cannot overwrite non-directory '/bin'`.
- Proposed fix, not yet run: `sudo mv /.bin.tmp /root/old-bin`, then `nrs`.
- WSL evaluates the same snippet; expected there, untested.
