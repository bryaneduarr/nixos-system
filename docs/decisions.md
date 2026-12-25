# Decisions

What was chosen, why, and what was rejected. Read the row before you change one of these, and add a row when a choice has a rejected option that someone could try again. Every row is in force: when a choice changes, replace its row, because an outdated one misleads the next reader. Git keeps the old text. What does not work at all is under [known limits](known-limits.md).

## Structure

| Choice | Reason | Rejected |
| --- | --- | --- |
| The flake finds feature modules by file name | A new feature needs no edit in `flake.nix` | A list of imports, which every feature had to extend |
| One folder per feature with its modules, settings, scripts and tests | A change stays in one place | Separate folders for tests, modules or dotfiles |
| Facts that code cannot show live in `docs/` | They stay in one place, and code stays readable by its names | Comments, a README in each feature |
| `AGENTS.md` holds the rules, `rule-audit` enforces them | An agent gets the fix from the checker, not from memory | Rules that only exist as text |

## Checks

| Choice | Reason | Rejected |
| --- | --- | --- |
| `verify.sh` always runs everything | Nix keeps the result of each check until one of its inputs changes, so unchanged parts cost almost nothing | Guessing from the changed files which tests are affected: one wrong guess hides a fault |
| Nix tests load the flake through `git+file:` | 0.03 s per test. Nix reads only tracked files | `path:`, which copied `node_modules` (1 GB) in 1.2 s per test and made the tests wait for each other |
| A Nix test passes only when it evaluates to `true` | Two tests returned data that nobody compared, so they could not fail | Accepting every result without an error |
| TypeScript checks run in the Nix sandbox | The dependencies always match the lockfile | `node_modules` in the checkout, which reported false errors after an update |
| The live Pi check runs the installed Pi in the real Herdr, with a fake model | It found a pane that never closed, which 254 tests with stubs had missed. It takes 5 s, no tokens and no network | A real model, which costs money and answers differently each time. A virtual machine, which needs minutes |
| `freeze` draws a terminal as SVG and `rsvg-convert` turns it into PNG | Reliable in every repeated run | The PNG output of `freeze` 0.2.2, which crashed at random |
| GitHub runs the same `verify.sh` and stores nothing | One definition of the checks, and no storage limit to reach | Artifacts or a cache of the Nix store, which count towards limits. A second list of checks in the workflow |
| The Neovim test fetches each plugin at the commit in `lazy-lock.json` | It tests the versions in use, so a bad plugin update fails | The plugins of nixpkgs, which have other versions |
| `boot-check.sh` starts the whole system in a virtual machine | It shows that a change can be activated, without the password and without touching the running system | Waiting for `nrs` to find out. Running it in `verify.sh` or on GitHub: it needs about 20 GB of packages |
| The browser test runs in a virtual machine | Only real processes show whether a browser is left behind | Replacing Chrome with a stub |

## Access

| Choice | Reason | Rejected |
| --- | --- | --- |
| SSH only through Tailscale, without passwords | Port 22 is closed on every other network. Tailscale checks who connects | An open port with password sign-in |
| `sudo` always asks for the password | `nrs` asks once anyway. A rule without a password for `nixos-rebuild *` let every program of the user become root | That rule |
| Docker runs as root, and the account is in the `docker` group | Development containers that run as user 1000 must write to mounted project folders | Rootless Docker. It is safer, but in a test in virtual machines user 1000 of a container could not write to a mounted folder. See [known limits](known-limits.md#docker) |
| Agents read logs and take pictures as the user | Nothing they check needs root | Passwordless `sudo` for agents |

## Programs

| Choice | Reason | Rejected |
| --- | --- | --- |
| Nix provides the zsh plugins | `zsh -ic exit` takes 50 ms | zplug: 1015 ms |
| `nfu` updates each package on its own | One failure does not stop the others | One update for all, which left half of the files changed |
| Pi uses its own MCP client | It reads `~/.pi/agent/mcp.json` and has `/mcp` | `pi-mcp-adapter`, which nothing loaded, with 36 more packages |
| PostgreSQL is pinned to one major version | Each major version has its own data folder | `pkgs.postgresql`, which would start with an empty database after a major update |
| The Engram build skips the upstream tests | They need the network and take about 100 s. The build compares the version instead | Running them |
| `nrs` copies only files that Git does not ignore | The Nix store is readable by every user | Copying the folder, which included private files |
