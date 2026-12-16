# Herdr VS Code layout

A Herdr window shaped like VS Code: a 48px icon rail on the far left, a single sidebar view
swapped from it, tabs + terminal on the right and a status bar along the bottom.

![Herdr VS Code layout](preview.png)

## What you see

Left to right:

- **Rail** — 48px, `chrome` background, one 34px rounded button per view, 20px tinted SVGs,
  active button on the theme's `selected` with a 2px `accent` bar down its left edge, hover on
  `hover`. Top: Workspaces+Agents (`layers.svg`), Files (`files.svg`), Source control
  (`git-branch.svg`), Skillshare (`mods/skillshare/mark.svg`). Bottom, past a spacer: Search
  (`search.svg`, opens the palette) and Settings (`settings.svg`). On macOS the top leaves
  62px for the traffic lights.
- **Sidebar** — 300px by default (min 240, max 520, 1px `border` divider), `sheet-side`'s
  search row on top (46px), the view stack, and the machine/settings footer (32px).
- **Views**, one at a time in the stack:
  - `workspace` — a column of `sheet-side` `part: spaces` and `part: agents`, each weight 1,
    min 90/70.
  - `files` — the `files` mod with `bare: true` (its own 32px "Files" header, folder tree).
  - `changes` — the `vscode-scm` mod: VS Code's Source control panel (see below).
  - `skillshare` — the `skillshare` panel mod (takes 400px of sidebar).
- **Right** — tab strip (46px, `vscode-tabs`), the terminal sheet with a 32px `sheet-pane`
  header and 1px `border`/`accent` focus frame, an 8px right margin, and a 26px
  `workspace-status` bar.

## How it behaves

- Rail click: `layout.show panel` if hidden, `layout.select panel-body <view>`, and
  `layout.show sidebar` / `layout.resize sidebar 300` if the sidebar was hidden or folded
  below 160px.
- Rail click on the active view: `layout.hide sidebar` (a fold, like VS Code).
- Skillshare: the sidebar is resized to 400px when selected, and back to 300px when another
  view is selected — only when it is exactly 400, so a width the person dragged is kept.
- `activity.next` (bound to `ctrl-shift-g`) computes the next id in
  `["workspace", "files", "changes", "skillshare"]` from the stack's `active` and runs the
  same select path; from a hidden sidebar it starts at `workspace`.
- The rail's active state is read from the layout tree every render, so it follows clicks,
  commands and layout switches.
- `vscode-scm` (panel role) runs in the shown space's focused folder: `git rev-parse
  --show-toplevel`, `status --porcelain=v2 --branch -z --untracked-files=all`, and
  `diff --cached --numstat` / `diff --numstat` for the counts. Rows are split into
  `Changes` (worktree) and `Staged Changes` (index), with the letter from XY
  (M yellow, A/U green, D red). Actions: `add -A -- <path|.>`, `restore --staged --`
  (`rm --cached` before the first commit), `restore -- <path>` for discard,
  `clean -f -q -- <path>` for untracked discard, `commit -m`, and `add -A` + `commit -m`
  for Commit All. Discard arms on the first click and runs on the second. It polls every
  4s and refreshes after every action; a row click opens the same mod with
  `props.role === "diff"` as a 900×620 dialog, which runs
  `git diff [--cached|HEAD] --no-ext-diff --no-textconv --no-color -- <path>` and paints
  `@` hunks, `+`/`-` rows with tinted backgrounds and a sign column; Esc closes it.
- `vscode-tabs` paints only tabs, the new-tab button, overflow fades/more buttons and window
  buttons; it has no Files/Changes buttons and no per-space panel memory, so it never closes
  the sidebar.

## Built from

- `layouts/vscode.json`: root `row` (`chrome`, `titlebar: none`, `traffic_lights [12,16]`,
  `terminal_padding [6,18]`) → `rail` block (48px, `mod: activity`, `window_drag`),
  `sidebar` column (300px) with `sidebar-top`, `panel` column → `panel-body` **stack**
  (`active: workspace`) of `workspace` column / `files` / `changes` / `skillshare`, and
  `sidebar-footer`; then `work` column with `tabs-row` → `tabs` block (`mod: vscode-tabs`),
  `work-body` → `sheet` → `main` tab block, and `status` block (`mod: workspace-status`).
- `mods/activity/main.js`: `View` using `theme, run, layout, window, nextCommand` from
  `herdr`, `div, svg` from `gpui-kit`, `v_flex` from `gpui-base`. `select(view)`,
  `next()`, `init()` with the `nextCommand()` loop, `render()` drawing the buttons.
- `mods/vscode-scm/main.js`: one `View` with two roles: `panel` (message `InputState`,
  groups, rows, `act()`/`commit()`) and `diff` (fetches the diff in `init`, renders rows).
  Icons are the shipped `mods/workspace-chrome/{plus,minus,x,chevron-down,git-branch}.svg`.
- `mods/vscode-tabs/`: a copy of Herdr's `sheet-tabs` with the panel button block, its
  `syncPanel` call and `enabled` list removed (`const enabled = []`), kept so the tab strip
  keeps its scroll, drag-to-reorder, rename and window controls. Its `foot-*.svg` are copied.

## Install

See [README.md](README.md): copy `layouts/vscode.json`, `mods/activity`,
`mods/vscode-tabs`, `mods/vscode-scm` and optionally `themes/github-dark.json` into `~/.config/herdr-app`,
add `"ctrl-shift-g": "activity.next"` to `keys.json`'s `global` section (string form — the
object form only takes app commands), then `herdr-app do layout.switch --name vscode`.
