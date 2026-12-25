# Command-line scripts

| Command | What it does | Source |
| --- | --- | --- |
| `agents` | Shows how much of the Claude Code and OpenCode Go limits is left | [scripts/agents](../scripts/agents) |
| `agent-chrome` | Starts real Chrome windows for agents, each with its own profile and port | [scripts/agent-chrome](../scripts/agent-chrome) |
| `evidence` | Shows logs and takes pictures of the desktop or of a terminal program, without `sudo`. See [checks](checks.md#see-what-happened) | [scripts/evidence](../scripts/evidence) |
| `worktree-dev` | Runs the development servers of a Git worktree on free ports | [scripts/worktree-dev](../scripts/worktree-dev) |
| `onedrive` | Starts, stops and checks the OneDrive mount | [packages/onedrive](../packages/onedrive) |
| `t3code-install`, `t3code-update` | Install T3 Code, or update it | [packages/t3code](../packages/t3code) |

[nrs and nfu](nrs-and-nfu.md) have their own page, which also covers how `nfu` updates the Antigravity release. `check-code` is under [Checks](checks.md).

## agents

```mermaid
flowchart LR
  arguments["command/<br/>reads the arguments"] --> providers["providers/<br/>sign-in file, request, limits"]
  providers --> cards["cards/<br/>draws the cards"]
  providers --> json["JSON"]
  cards --> terminal["terminal/<br/>colors, spinner, watch"]
```

- Names and messages from a provider can hold control characters. They become spaces before anything is drawn, so a provider cannot move the cursor or change colors.
- A sign-in file without a token counts as "not signed in". A file with a token but an unknown shape is an error, because signing in again would hide a format change.
- Exit code 1 means that every requested provider failed, and 2 that the arguments are wrong.
- [Known limits](known-limits.md) explains where the OpenCode key comes from.

## agent-chrome

- Claude Code, OpenCode and Pi rewrite their own settings files. Activation therefore merges the two MCP servers into those files instead of replacing them, and writes nothing when they are already there.
- A temporary browser is the user service `agent-chrome-<name>`, outside the agent's process tree and systemd scope, because ending an agent can kill everything in both. The service waits for its owner, the MCP server, and closes Chrome and deletes its profile when the owner ends in any way.
- Without a connected monitor, Chrome waits for one forever before it opens its port. Meanwhile it and the compositor use processor time without stopping. `agent-chrome start` therefore gives up after 20 seconds, before MCP clients do at 30, and closes that Chrome.
- T3 Code runs agents in their own user namespace, where `ss` cannot name processes outside it. `agent-chrome stop` therefore finds a browser by its command line.
- The test starts real Chrome in a virtual machine, so it needs KVM: `nix eval --impure --json --file scripts/agent-chrome/ephemeral/leftover-browsers.test.nix`.
- `agent-chrome list` asks every recorded instance whether it runs, which takes about 6 ms each. A crash of the whole system leaves records of temporary instances behind; `agent-chrome gc` removes them.

## worktree-dev

While it runs, `apps/server/.env` links to a temporary copy with the chosen ports, and the `next` commands of the apps use those ports. Both are put back when it ends, also after Ctrl-C. The original waits next to it as `.env.worktree-original`. If the command was killed, the next run puts that file back first.

## OneDrive

- User services cannot wait for the network. If it is missing at login, the mount fails and tries again every 10 seconds.
- rclone reports when the mount is usable, so a started service means that the folder works.
- The service needs `/run/wrappers/bin` in its `PATH`, because NixOS keeps the setuid `fusermount` there.
- The mount folder must be writable before the mount. Otherwise rclone stops and restarts forever.
- Folder lists stay cached for 1000 hours. rclone asks OneDrive for changes every minute, which keeps them current.
- The `onedrive` command expects some of its checks to fail, so it stops only on unset variables.
- The remote may also be mounted by hand, so `onedrive stop` unmounts it even when the service is not running.

## T3 Code

- `t3code-install` runs at each activation and downloads only what is missing. `t3code-update` runs `nfu t3code`, which updates the desktop app and the command-line program.
- The desktop entry must not handle `t3code://` links. [Known limits](known-limits.md) says why.
