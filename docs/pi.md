# Pi

`packages/pi/` configures the Pi coding agent: a pinned package set, our harness, separate extensions, settings and themes. Hosts turn it on with `custom.pi.enable`.

```mermaid
flowchart LR
  npm["package.json<br/>package-lock.json"] --> tools["pi-tools<br/>installs and patches"]
  patches["pi-tools/patches"] --> tools
  keys["pi-hook-keys.ts"] --> patches
  keys --> harness["agent-configuration/harness"]
  tools --> pi["pi command"]
  harness --> home["~/.pi/agent<br/>placed by home-manager"]
  extensions["agent-configuration/extensions"] --> home
  settings["settings, skills, themes"] --> home
  home --> pi
```

| Folder | Holds |
| --- | --- |
| `agent-configuration/harness/` | The harness. `harness.extension.ts` registers everything, one folder per feature |
| `agent-configuration/extensions/` | Extensions that work without the harness: `/clear`, last model, quiet tool output, Codex fast mode |
| `agent-configuration/{settings,skills,themes}/` | Settings written as JSON, the two skills Pi loads, colors |
| `home-manager/` | Which file goes where under `~/.pi/agent/`. `installed-source.nix` leaves out tests and test doubles |
| `pi-tools/` | The npm packages and the patches applied to them |
| `pi-check/` | The sandboxed check |

After `nrs`, run `/reload` in each open Pi.

## Commands and keys

| Command | Key | Does |
| --- | --- | --- |
| `/activity` | `Alt+I` | Opens the inspector: activity, subagents and history |
| | `Alt+V` | Shows or hides tool activity in the transcript |
| | `Alt+H` | Switches between the focused turn and all turns |
| | `Alt+T` | Chooses the turn to focus |
| `/prompts` | `Ctrl+Alt+U` | Browses and copies sent prompts |
| `/sessions` | `Ctrl+Alt+S` | Lists live sessions in Herdr |
| | `Ctrl+Alt+N` | Starts another Pi in the same project |
| `/exit` | `Ctrl+Alt+Q` | Closes Pi, and its pane in Herdr |
| `/fast [on, off, toggle, status]` | `Ctrl+Alt+F` | Codex fast mode |
| `/clear` | | Starts a new session and keeps the model |
| `/subagent-status`, `/subagent-cancel` | | Lists or stops subagents |
| `/harness-status` | | Shows the active harness tools |
| `/session-stats [days]` | | Sums turns, tokens and cost of recent sessions |

## Prompt browser

Long prompts show three lines in the transcript. Pi still stores and sends the full text. The browser lists prompts of the current branch, newest first, with an unsent draft on top.

`Tab` switches panes. The text pane uses Vim keys: `h j k l`, `w`, `b`, `gg`, `G`, `Ctrl+D`, `Ctrl+U`, `v`, `V`, `y`, `yy`. Copies keep the original whitespace. Escape cancels a selection, then closes the browser.

## Live sessions in Herdr

- Each interactive Pi in Herdr writes a record to `$XDG_STATE_HOME/pi/sessions/`, one registry per Herdr socket. It holds the process start time, session, project path and status, never the editor text. A changed record is written within a second, an unchanged one every five seconds. A session leaves the menu after 15 seconds without a heartbeat, but keeps its name while its process lives, for example while it is suspended.
- A `.history` file marks a session that was used. It outlives the process, because a pane can start Pi again under the same identity, and is deleted after the next boot.
- In the menu, Enter focuses a session, `N` starts one in another project and `i` filters. New panes split right in wide panes and down in narrow ones.
- Names are `<project>-pi-<number>`. Herdr allows 32 lowercase ASCII characters, so longer folder names are cut. Numbers close up when a session ends.
- After a switch, the manager closes the session you left only if the manager started it and it was never used: no conversation, text, queued prompt or running work. Pasting from the clipboard counts as use, because Pi does not report when a paste ends.
- The harness never tells Herdr that Pi ends. Herdr 0.9.5 sees the end of the process itself, but after `release-agent` it keeps the pane marked as Pi, and `/exit` then leaves the pane open.
- The harness reports `working` and `idle` to Herdr as `pi:harness`. Herdr's own sound for Pi is muted, so a finished turn rings once.

## Exit

`/exit` asks first when work, queued messages or a draft would be lost. In Herdr, a separate process waits up to 60 seconds for Pi to end, checks that only the original shell is left, and closes that one pane. When anything differs, it leaves the pane open. This cleanup worker is its own file because it must outlive Pi. It runs under plain Node from the installed harness, which has no `node_modules`, so it and everything it imports may use only Node's own modules.

## Codex fast mode

Fast mode asks for the `priority` service tier, which uses more of the plan. The choice is saved in `$XDG_STATE_HOME/pi/codex-fast-mode.json`. Supported models come from `$CODEX_HOME/models_cache.json`, or `gpt-5.4` and `gpt-5.5` when that file is missing. Restart Pi after Codex updates it.

## Patches

Each file in `pi-tools/patches/` changes one behavior and stops the build when its target text is not found exactly once. A patch edits both the module files and the bundle, because Pi ships both.

- The order in `install-pinned-npm-packages.sh` matters: `hide-thinking` runs before `render-thinking-box`, and `hide-empty-messages` before `show-focused-turn`.
- Patched code finds the harness through global keys in `pi-hook-keys.ts`. Without the harness, Pi draws its own version.
- `remove-jump-indicator` exists because the activity summary shows that hint.
- `load-lua-grammar` replaces a Lua grammar built for an ABI that `web-tree-sitter` 0.26 refuses. Swift, TOML, YAML and Vue still come from that old source.

## Why it works this way

Tools and transcript:

- A `registerToolRenderer` resolver must return `next()` for tools it does not draw. Otherwise every tool shows raw JSON.
- Pi keeps one Markdown transformer per extension. A second registration replaces the first.
- Markdown escaping leaves `(`, `)` and `[` alone, because pi-tui reads their escaped forms as LaTeX.
- Some providers repeat an API error as reply text. That text is hidden, since the error box shows it.
- Search backends report failures and empty results as plain text, so the harness reads the text to tell them apart.
- Commands run in their own process group, so a timeout or cancel also stops their children. Whatever still runs when Pi exits is stopped too.
- Previews of long output keep the start and the end, because most failures are at the end.
- `exit: 0` in a result is not a failure. A finished call inside a running subagent does not mark the subagent as done.
- A failing activity listener is ignored, so that recording continues.
- Old sessions contain activity summary entries. Their renderer returns nothing, which keeps them hidden.
- Focused turns are matched by counting from the end of the session.
- The tool list in `quiet-tool-output.extension.ts` must match the harness tools. It is installed separately and cannot import them.

Models and settings:

- `claude-bridge` refuses a system prompt that does not contain one recorded from the parent session, so subagents embed it. Its bundled `claude` program needs `programs.nix-ld`.
- Pi compacts at the context window minus `reserveTokens` and finds overrides by exact `provider/model`. The settings cap models with 1M tokens at 300k.
- `/clear` saves the model before the switch and restores it when the new session starts, because the old extension objects stop working in between.
- `pi-fff` prefers environment variables to its settings file, so both hold the same values. `POWERLINE_NERD_FONTS=0` selects plain ASCII symbols.
- The web search settings hold a command that reads the Crawl4AI token at run time, so no secret enters the Nix store. `ssrf.allowRanges` applies only to pages Pi fetches, not to the search services.
- Pi has its own MCP client. It reads `~/.pi/agent/mcp.json`; `/mcp` shows the servers and signs in, and `pi mcp add` adds one.

Installation:

- Activation removes unmanaged copies of managed files and a `pi` installed with Bun. It never touches sessions, credentials or trust decisions.
- Fast mode is copied next to a `node_modules` link, because Pi resolves imports from the real path of a file.
- `pi-powerline-footer` ships TypeScript that fails strict checks, so `tsconfig.json` points its import to a local declaration.
- `pi-ast-grep` is in `package.json` but Pi does not load it.

## Check

Run `bun install` and `bun run check` in `packages/pi/`, or `nix build .#checks.x86_64-linux.pi`. Color tests need `COLORTERM=truecolor`. The Nix check also starts the cleanup worker from the installed files with a fake Herdr.

```mermaid
flowchart LR
  model["fake-model.ts<br/>scripted answers"] <--> pi["installed Pi<br/>and harness"]
  pi <--> herdr["real Herdr"]
  herdr --> tmux["hidden terminal"]
  tmux --> result["result/<br/>text and pictures"]
```

`pi-check/live-session/` runs the Pi that this checkout installs, in the Nix sandbox. A local server plays the model, so it costs no tokens. It starts Pi in Herdr, lets the model call `read` and `run`, sends out a subagent, suspends Pi and brings it back, opens the inspector, leaves with `/exit`, and fails when the pane stays open. It takes about 5 s. To see the screens:

```sh
nix build .#checks.x86_64-linux.pi-live-session
```

`result/` then holds each screen as text and PNG, and every request the model got. Extend `TOOL_CALLS` in `fake-model.ts` to try another tool. It does not cover real models or sign-in.

Both builds read `package-lock.json` and download each package on its own with the checksum from that file, so there is no separate hash to maintain and a new version downloads only itself. Packages for other processors and systems are left out.
