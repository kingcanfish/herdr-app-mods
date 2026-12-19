# herdr-app-mods

**English** | [简体中文](README.zh-CN.md)

A set of customizations for the [Herdr](https://herdr.dev) desktop app: a sidebar that shows what every agent is doing, by title and by machine, with the same status icons everywhere.

It is for the herdr-core backed GUI, not the herdr TUI. This is not an official Herdr project.

![The Herdr window with these mods: spaces, machine tabs, pinned agents and the agents list in the sidebar, status icons in the tab strip](docs/screenshots/overview.png)

## What you get

- **Agents listed by session title**, not by folder name, grouped by space or by priority.
- **One strip of machine tabs** for the Spaces and Agents lists, with per-machine counts of agents that need you, are done or are working.
- **Agent counts on each space**: an icon and count per kind of agent (Claude Code ×2, Codex ×1), colored by the most urgent one.
- **The same status icons everywhere**: sidebar, tab strip, pane header and search picker.
- **A character spinner** (`⣾⣽⣻⢿⡿⣟⣯⣷`) instead of a turning ring.
- **A search picker that matches agent titles**, so unnamed tabs are findable.
- **Ghostty's colors, fonts and my key bindings**, all optional.

## Install

```sh
git clone https://github.com/kingcanfish/herdr-app-mods.git
cd herdr-app-mods
./install.sh               # mods, layout, theme, keys and the look settings
./install.sh --no-settings # same, but leave your settings.json alone
```

- It installs into `~/.config/herdr-app`, or `$HERDR_APP_HOME` if set. Open Herdr once first so that folder exists.
- It backs up everything it replaces to `backups/herdr-app-mods-<time>/` in that folder.
- It switches the running app to the `my-main` layout. To switch back to Herdr's own layout, choose `main` under Switch layout in the command palette.
- The layout file sets `"theme": "ghostty"`, which overrides a theme picked earlier in Herdr's theme picker. If you pick another theme there later, that pick takes over again.
- If Maple Mono NF CN isn't installed, Herdr falls back to JetBrains Mono.

## The sidebar

<img src="docs/screenshots/sidebar.png" alt="The sidebar: spaces with agent counts and branches, machine tabs, a pinned agent, and agents in the Priority view" width="380" align="right">

From top to bottom:

1. **Header.** Search opens the picker; the gear opens Settings. The footer is gone.
2. **Spaces**, for the open machine only.
3. **Machine tabs**, shared by both lists.
4. **Pinned agents**, from any machine.
5. **Agents**, for the open machine.

The screenshot shows the Priority view. The frames around the two lists take the machine's color: blue for this computer, purple for a remote one, grey when it is away.

<br clear="right">

### Spaces (`spaces-fold`)

- After each space's name: an icon and count per kind of agent in it, colored by the most urgent one.
- A branch other than main/master, and ahead/behind counts, go on a second line under the name.
- Only the open machine's spaces show. The lists' scrollbars show only while they scroll.
- Closing a machine's bottom space goes to the space above it, on the same machine, instead of the next machine's first space.
- Cmd+W and Cmd+Ctrl+W (bound to `tabs-spin.close-pane` / `tabs-spin.close-space`) switch before closing, so nothing flashes. Other ways of closing (a shell's `exit`, the menu) switch back just after.

### Machine tabs

Once a machine other than this computer is known, machines become tabs: Local first, then the remote ones. The strip is drawn by `agents-title` and takes the place of the Agents title.

- Each tab has the machine's icon with its connection dot, and counts its agents that need you (`!`), are done (`✓`) or are working (`⣾`). The counts go under the name when they don't fit beside it.
- The tooltip gives the machine's state and space count.
- Clicking a tab shows that machine's spaces and agents. It doesn't change the active space.
- The tab follows the active space when it moves to another machine.
- Cmd+Shift+Left/Right goes to the machine before/after and its last-used space.
- At the end of the strip, `+` makes a space on the open machine, then comes the sort button.

### Agents (`agents-title`)

- **Titles, not folders.** Each row shows the agent's session title, e.g. Claude Code's terminal title.
- **Grouped by space** by default. Within each space, agents sort by urgency (needs you, done, working, idle), then by the most recent status change. Spaces keep their order.
- **Priority view** (the sort button): rows show only the title, without the space name, so the title is no longer cut off.
- **Pinned agents**, from any machine, sit in a block of their own under the tabs, each saying which machine. In the grouped view they also add the space name after the title, dimmed.
- **Other machines.** Agents on other machines that need you or are done stay in the list under **Other machines**, each saying which machine, so you see their news without switching. Going to one opens that machine's tabs.

## Status icons, the same everywhere

Each status has its own shape, so it doesn't rely on color alone.

![The tab strip: a green check on a done tab, a red ! on the tab that needs you, a braille spinner on the working tab](docs/screenshots/tabs.png)

| Status | Agents list | Tab strip | Pane header | Spaces rail | Picker |
|---|---|---|---|---|---|
| Needs you | `Needs you` badge / `!` | `!` badge | `Needs you` badge | `!` | `!` |
| Done | green check, **bold title** | green check | green `Done` badge | `✓` | green check |
| Working | `⣾` braille spinner | `⣾` braille spinner | `⣾` braille spinner | – | `⣾` braille spinner |
| Idle | dim ring | – | – | `·` | `○` |

- Herdr turns done into idle once you look at the agent, so the check and bold title go away by themselves.
- The spinner is 8-dot braille in Maple Mono NF CN at 16 px bold. It uses Herdr's native `.frames()` (90 ms a frame), so it costs no timer.

## Search picker (`picker-title`)

<img src="docs/screenshots/picker.png" alt="The search picker listing tabs by agent title, grouped by space, with status and agent kind" width="620">

Unnamed tabs are labeled and matched by their agent's title, as in the tab strip, instead of by tab number. Cmd+Shift+P, Cmd+Shift+W or the header's search button opens it.

## Key bindings (`keys.example.json`)

These are my full bindings. The installer merges them into `keys.json` key by key; bindings not listed here stay.

| Keys | Action |
|---|---|
| Cmd+P | Command palette |
| Cmd+Shift+P, Cmd+Shift+W | Search picker (`picker-title`) |
| Cmd+Up / Down | Previous / next space |
| Cmd+Left / Right | Previous / next tab |
| Cmd+Shift+Left / Right | Previous / next machine (`spaces-fold`) |
| Cmd+[ / ] | Pane to the left / right |
| Cmd+Shift+[ / ] | Pane above / below |
| Cmd+W | Close the pane |
| Cmd+Ctrl+W | Close the space |
| Cmd+R / Cmd+Shift+R | Rename the tab / the space |

Add machine is in the command palette: Cmd+P, "Add machine".

## What's in the repo

| Path | What it is |
|---|---|
| `mods/agents-title/` | Herdr's Agents list, changed as above. It also draws the machine tabs. |
| `mods/spaces-fold/` | Herdr's Spaces list, changed as above. |
| `mods/picker-title/` | Herdr's search picker, matching agent titles. |
| `mods/workspace-chrome-title/` | Herdr's sidebar header. Its search button opens `picker-title`; Settings is a gear next to it, with the update-ready dot (on the rail it sits above »). |
| `mods/tabs-spin/`, `mods/pane-spin/` | Herdr's tab strip and pane header, with the shared status icons and spinner. |
| `layouts/my-main.json` | Herdr's `main` layout, using the mods above and the `ghostty` theme. |
| `themes/ghostty.json` | Ghostty's default color scheme (background `#282c34`, its 16 ANSI colors), plus fixed status colors: working blue `#7aa6da`, done green `#b9ca4a`, needs-you red `#d54e53`. |
| `settings.example.json` | Look settings merged into `settings.json`: theme, Maple Mono NF CN at 13 px for terminals, PingFang SC for the interface, light weight (300, since Herdr draws text heavier than Ghostty), programming ligatures on. |
| `keys.example.json` | The key bindings above. |

## After a Herdr update

The mods are copies of Herdr's `agents`, `spaces`, `picker`, `workspace-chrome`, `tabs` and `pane` mods as of version **0.1.18**, so they don't pick up later changes to those mods. If the sidebar breaks after an update, re-clone the shipped mods and apply the edits again. Every change is marked in `main.js` with a comment naming its mod (`agents-title:`, `spaces-fold:`, `picker-title:`, `workspace-chrome-title:`), so `rg 'agents-title:'` finds them.

```sh
herdr-app do mod.clone '{"name":"agents","as":"agents-title"}'
herdr-app do mod.clone '{"name":"spaces","as":"spaces-fold"}'
herdr-app do mod.clone '{"name":"picker","as":"picker-title"}'
herdr-app do mod.clone '{"name":"workspace-chrome","as":"workspace-chrome-title"}'
herdr-app do mod.clone '{"name":"tabs","as":"tabs-spin"}'
herdr-app do mod.clone '{"name":"pane","as":"pane-spin"}'
herdr-app check ~/.config/herdr-app/mods/agents-title
```

## License

Apache License 2.0, the same license as Herdr, whose shipped mods these files are derived from. See [NOTICE](NOTICE) for what was changed.
