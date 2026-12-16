# Herdr VS Code layout

A layout for [Herdr](https://herdr.dev) that works like VS Code: an activity rail on the
far left, one sidebar view at a time, tabs and the terminal on the right, and a status bar
at the bottom.

![The layout](preview.png)

## What you see

```
┌────┬──────────────────────┬──────────────────────────────────┐
│ ▤  │  Search or run       │  tabs                            │
│    ├──────────────────────┼──────────────────────────────────┤
│ 📄 │                      │                                  │
│    │   one sidebar view   │    terminal / agent              │
│ ⑂  │   at a time          │                                  │
│ ✦  │                      │                                  │
│    │                      ├──────────────────────────────────┤
│ ⚲  │                      │ 🖥 host ⑂ main · 4 agents   Ctrl+⇧P │
│ ⚙  │  This computer       │                                  │
└────┴──────────────────────┴──────────────────────────────────┘
 rail         300px                        rest
```

- **Activity rail (48px)** — icons top to bottom: Workspaces+Agents, Files, Source control,
  Skillshare; Search and Settings pinned at the bottom. The active view's icon is filled,
  with a 2px accent bar on its left.
- **Sidebar (300px, resizable 240–520)** — shows exactly one view:
  - **Workspaces + Agents**: spaces grouped by machine, then the agent list (working / idle),
    exactly as `sheet-side` draws them.
  - **Files**: the focused terminal's folder tree (`files` mod, bare).
  - **Source control**: a VS Code-style panel (`vscode-scm`): commit message box with
    `Ctrl+Enter`, **Commit** / **Commit All**, `Changes` and `Staged Changes` groups with
    per-file stage (`+`), unstage (`−`) and discard (`×`, click twice), and `+add −del`
    counts. Clicking a file opens its diff in a dialog.
  - **Skillshare**: the skillshare panel (Overview / Library / Machines). The rail widens the
    sidebar to 400px for it and back to 300px when you leave.
- **Right**: tab strip, terminal sheet with a 32px pane header, and a **status bar** with
  machine, git branch, agent count and the palette hint.
- Ships with a **github-dark** theme file so the chrome matches GitHub's dark palette.

## How it behaves

- Click a rail icon to show that view; the sidebar swaps in place. Click the **already active**
  icon to fold the sidebar; click any icon to bring it back.
- **Ctrl+Shift+G** steps down the views: Workspaces+Agents → Files → Source control →
  Skillshare → Workspaces+Agents. It re-opens the sidebar if it was folded and applies the
  Skillshare width rule.
- The sidebar's own Search row, machine picker and the fold button still work as in the
  stock layout (`Ctrl+Shift+B` folds the sidebar).
- Files and Changes refresh themselves as the folder changes; the Changes panel commits.

| | |
|---|---|
| ![Workspaces](docs/workspaces.png) | ![Files](docs/files.png) |
| ![Source control](docs/changes.png) | ![Diff](docs/diff.png) |

![Skillshare](docs/skillshare.png)

## Requirements

- Herdr desktop app, built against the `main` layout version **0.1.21**
  (`layouts/main.json` → `cloned_from.version`).
- The `files`, `changes` and `skillshare` mods that ship with Herdr (the layout uses them
  as-is; nothing is modified).

## Install

```sh
git clone git@github.com:pharmakasandreas/herdr_code_leyout.git
cd herdr_code_leyout

H=~/.config/herdr-app            # %USERPROFILE%\.config\herdr-app on Windows

cp layouts/vscode.json  "$H/layouts/"
cp -a mods/activity     "$H/mods/"
cp -a mods/vscode-tabs  "$H/mods/"
cp -a mods/vscode-scm   "$H/mods/"
cp themes/github-dark.json "$H/themes/"     # optional, for the GitHub look
```

Then merge the shortcuts into `$H/keys.json` (see **Shortcuts** below), and switch to the
layout:

```sh
herdr-app do layout.switch --name vscode     # or Ctrl+Shift+L cycles layouts
herdr-app do app.theme --name github-dark    # optional; picks the dark appearance
```

Check the mods loaded cleanly:

```sh
herdr-app check "$H/mods/activity"
herdr-app check "$H/mods/vscode-tabs"
herdr-app check "$H/mods/vscode-scm"
herdr-app status                             # errors must be empty
```

## Shortcuts

`keys.json` is live — save the file and the keys apply.

| Key | Action | Notes |
|---|---|---|
| `ctrl-shift-g` | `activity.next` | Next sidebar view, top to bottom, wrapping. |
| `ctrl-shift-b` | Fold / unfold the sidebar | Herdr's own binding, untouched. |
| `ctrl-shift-l` | Switch layout | Cycles `main`, `vscode`, `terminals`, `win98`. |
| `ctrl-shift-p` | Command palette | Herdr's own binding. |

Add this to the **`global`** section of `keys.json`:

```json
"ctrl-shift-g": "activity.next"
```

Use the **string** form for mod commands. The object form
(`{ "command": "…", "args": {…} }`) only accepts app commands and shows
`unknown key binding command` for a mod command.
[keys.snippet.json](keys.snippet.json) is the same snippet on its own.

## Customise

- **Sidebar width**: drag its edge, or edit `sidebar.size.px` in `layouts/vscode.json`.
  The rail's memories live in `mods/activity/main.js` (`WIDE`, `SKILLSHARE_WIDE`).
- **Rail order / icons**: `VIEWS` and the `view(...)` calls in `mods/activity/main.js`.
- **Theme**: any Herdr theme works; the layout itself has no colours of its own.

## Uninstall

```sh
H=~/.config/herdr-app
herdr-app do layout.switch --name main
rm "$H/layouts/vscode.json"
rm -rf "$H/mods/activity" "$H/mods/vscode-tabs" "$H/mods/vscode-scm"
# then delete the "ctrl-shift-g" line from keys.json
```

Herdr leaves the rest of your setup untouched; the layout is a separate personal layout.

## Files

| Path | What |
|---|---|
| `layouts/vscode.json` | the whole window: rail, sidebar, view stack, tabs, sheet, status bar |
| `mods/activity/` | the rail: SVG buttons, view switching, the `activity.next` command |
| `mods/vscode-tabs/` | `sheet-tabs` clone with the Files/Changes panel buttons removed (the rail owns the views) |
| `mods/vscode-scm/` | VS Code-style Source control panel: message + Commit, staged/unstaged groups, stage/unstage/discard, diff dialog |
| `themes/github-dark.json` | optional GitHub dark theme |
| `keys.snippet.json` | the `ctrl-shift-g` binding |
| `preview.png`, `docs/` | screenshots of each view |
