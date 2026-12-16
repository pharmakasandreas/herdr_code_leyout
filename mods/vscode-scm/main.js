import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, Scrollbar } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, theme, window, props, openOverlay, closeOverlay } from "herdr";

// A VS Code-shaped Source control panel: message + Commit on top, then the unstaged
// ("Changes") and staged groups, with per-file stage / unstage / discard. A file's diff
// opens in a dialog (a copy of this mod with props.role === "diff").

const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "diff.autoRefreshIndex=false"];
const STATUS = ["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all"];
const LETTER = { M: "M", A: "A", D: "D", R: "R", C: "C", T: "T", U: "U" };

function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}
const key = () => JSON.stringify(location());
const countLines = text => text ? text.split("\n").length - Number(text.endsWith("\n")) : 0;

// Porcelain v2 records, NUL separated; a rename carries its original path as the next record.
function parse(stdout) {
  const parts = stdout.split("\0"), files = [], info = {};
  for (let i = 0; i < parts.length; i++) {
    const line = parts[i];
    if (!line) continue;
    if (line.startsWith("# ")) {
      const fields = line.split(" ");
      if (fields[1] === "branch.head") info.branch = fields.slice(2).join(" ");
      else if (fields[1] === "branch.ab") { info.ahead = Number(fields[2]) || 0; info.behind = Math.abs(Number(fields[3])) || 0; }
      continue;
    }
    if (line.startsWith("2 ")) {
      const fields = line.split(" ");
      files.push({ path: fields.slice(9).join(" "), x: fields[1][0], y: fields[1][1], from: parts[i + 1] ?? null });
      i++;
      continue;
    }
    if (line.startsWith("1 ")) {
      const fields = line.split(" ");
      files.push({ path: fields.slice(8).join(" "), x: fields[1][0], y: fields[1][1], from: null });
      continue;
    }
    if (line.startsWith("u ")) {
      const fields = line.split(" ");
      files.push({ path: fields.slice(10).join(" "), x: "U", y: "U", from: null });
      continue;
    }
    if (line.startsWith("? ") || line.startsWith("! ")) files.push({ path: line.slice(2), x: "?", y: "?", from: null });
  }
  return { files, info };
}

function groups(files) {
  const staged = [], changes = [];
  for (const f of files) {
    if (f.x === "?" && f.y === "?") changes.push({ ...f, letter: "U" });
    else {
      if (f.x !== ".") staged.push({ ...f, letter: LETTER[f.x] ?? "M" });
      if (f.y !== ".") changes.push({ ...f, letter: LETTER[f.y] ?? "M" });
    }
  }
  return { staged, changes };
}

const color = (letter, t) => letter === "A" ? t.ansi2 : letter === "D" ? t.ansi1 : letter === "U" ? t.ansi2 : letter === "M" ? t.blocked : t.muted;

async function numstat(git, args) {
  const r = await git(args), out = {};
  if (r.code !== 0) return out;
  for (const entry of r.stdout.split("\0")) {
    const [a, d, ...parts] = entry.split("\t");
    if (!parts.length) continue;
    out[parts.join("\t")] = { add: Number(a) || 0, del: Number(d) || 0, binary: a === "-" };
  }
  return out;
}

function diffArgs(path, staged, hasHead) {
  return ["diff", ...(staged ? ["--cached"] : []), ...(hasHead && !staged ? ["HEAD"] : []),
    "--no-ext-diff", "--no-textconv", "--no-color", "--", path];
}

export default class SourceControl extends View {
  init(_props, cx) {
    this.role = props()?.role ?? "panel";
    if (this.role === "diff") return this.initDiff(cx);
    this.handle = cx.focus_handle();
    this.staged = []; this.changes = []; this.note = null; this.error = null;
    this.message = ""; this.busy = false; this.loading = false; this.discard = null; this.typing = false;
    this.input = InputState.new({ placeholder: "Message (Ctrl+Enter to commit)" });
    this.input.on("change", (_e, cx) => { this.message = this.input.value(); cx.notify(); });
    this.input.on("submit", (_e, cx) => this.commit(cx, false));
    this.input.on("focus", (_e, cx) => { this.typing = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.typing = false; cx.notify(); });
    this.refresh(cx);
    cx.timer.every(4000, cx => this.refresh(cx));
  }

  // ------------------------------------------------------------ diff dialog
  initDiff(cx) {
    this.lines = ["Loading…"];
    const { root, on, path, staged, hasHead } = props();
    cx.spawn(async cx => {
      try { this.lines = await this.readDiff(root, on, path, staged, hasHead); }
      catch (e) { this.lines = [`Cannot show this diff: ${e}`]; }
      cx.notify();
    });
  }

  async readDiff(root, on, path, staged, hasHead) {
    if (!staged && !hasHead) {
      const text = await readTextFile(`${root}/${path}`, { on }).catch(() => null);
      if (text === null) return ["Cannot preview this file (binary, too large, or unreadable)"];
      if (text.includes("\0")) return ["Binary file · no text diff"];
      return [`@@ -0,0 +1,${countLines(text)} @@`, ...text.slice(0, 400000).replace(/\n$/, "").split("\n").slice(0, 1500).map(l => `+${l}`)];
    }
    const r = await exec("git", [...READ, ...diffArgs(path, staged, hasHead)], { cwd: root, on });
    if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
    const all = r.stdout.replace(/\n$/, "").split("\n");
    const first = all.findIndex(l => l.startsWith("@@"));
    return first < 0 ? ["No text diff available"] : all.slice(first, first + 1500);
  }

  renderDiff() {
    const t = theme(), { path, staged, overlay } = props();
    return v_flex().size_full().min_h(0).bg(t.background).text_color(t.foreground)
      .child(h_flex().h(34).flex_none().px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(svg("mods/workspace-chrome/git-branch.svg").size(13).text_color(t.muted))
        .child(div().min_w(0).truncate().text_size(12.5).child(path))
        .when(Boolean(staged), el => el.child(div().px(5).py(1).rounded(4).bg(t.raised).text_size(10).text_color(t.muted).child("staged")))
        .child(div().flex_1())
        .child(div().id("diff-close").size(22).flex().items_center().justify_center().rounded(5).text_color(t.muted)
          .hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().on_click(() => closeOverlay(overlay))
          .child(svg("mods/workspace-chrome/x.svg").size(13))))
      .child(v_flex().flex_1().min_h(0).overflow_y_scroll().pt(4)
        .children(this.lines.map(line => this.diffRow(line, t))))
      .child(h_flex().h(24).flex_none().px(12).items_center().border_t(1).border_color(t.border)
        .child(div().text_size(10.5).text_color(t.dim).child("Esc closes")));
  }

  diffRow(line, t) {
    if (line.startsWith("@@")) return div().w_full().px(12).h(20).flex_none().truncate().bg(t.raised).text_color(t.dim).child(line);
    const kind = line[0], sign = kind === "+" || kind === "-" ? kind : "";
    return h_flex().w_full().h(20).flex_none()
      .when(kind === "+", el => el.bg(t.ansi2 + "18")).when(kind === "-", el => el.bg(t.ansi1 + "18"))
      .child(div().w(16).flex_none().text_center().text_color(kind === "+" ? t.ansi2 : kind === "-" ? t.ansi1 : t.dim).child(sign))
      .child(div().flex_1().min_w(0).truncate().child(line.slice(1) || " "));
  }

  // ------------------------------------------------------------ panel
  refresh(cx, force = false) {
    const { cwd, on } = location(), next = key();
    if (this.loading || this.busy) return;
    if (!force && next === this.key && Date.now() < (this.pollAt ?? 0)) return;
    if (next !== this.key) {
      this.key = next; this.root = null; this.branch = null; this.ahead = this.behind = 0;
      this.staged = []; this.changes = []; this.error = null; this.note = null; this.discard = null;
      this.message = ""; this.input.set_value("");
    }
    if (!cwd) return;
    const context = this.key;
    this.pollAt = Date.now() + 4000;
    this.loading = true;
    cx.spawn(async cx => {
      try {
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on });
        if (this.key !== context) return;
        if (top.code !== 0) {
          this.root = null; this.branch = null; this.staged = []; this.changes = [];
          this.error = "Not a git repository"; return;
        }
        const root = top.stdout.trim();
        const git = args => exec("git", [...READ, ...args], { cwd: root, on });
        const head = (await git(["rev-parse", "--verify", "HEAD"])).code === 0;
        const status = await git(STATUS);
        if (status.code !== 0) throw new Error((status.stderr || status.stdout).trim());
        const { files, info } = parse(status.stdout);
        const { staged, changes } = groups(files.slice(0, 1000));
        const [stagedStat, unstagedStat] = await Promise.all([
          numstat(git, ["diff", "--cached", "--numstat", "-z", "--no-renames"]),
          head ? numstat(git, ["diff", "--numstat", "-z", "--no-renames"]) : {},
        ]);
        for (const f of staged) Object.assign(f, stagedStat[f.path] ?? { add: 0, del: 0 });
        for (const f of changes) Object.assign(f, unstagedStat[f.path] ?? { add: 0, del: 0 });
        if (this.key !== context) return;
        this.root = root; this.on = on; this.hasHead = head;
        this.branch = info.branch ?? null; this.ahead = info.ahead ?? 0; this.behind = info.behind ?? 0;
        this.staged = staged; this.changes = changes; this.error = null;
        if (!files.length) this.discard = null;
      } catch (e) { if (this.key === context) this.error = String(e); }
      finally { this.loading = false; cx.notify(); }
    });
  }

  act(cx, commands) {
    if (!this.root || this.busy) return;
    const root = this.root, on = this.on, context = this.key;
    const steps = Array.isArray(commands[0]) ? commands : [commands];
    this.busy = true; this.note = null;
    cx.spawn(async cx => {
      try {
        for (const args of steps) {
          const r = await exec("git", args, { cwd: root, on });
          if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        }
      } catch (e) { if (this.key === context) this.note = String(e); }
      finally { this.busy = false; this.refresh(cx, true); cx.notify(); }
    });
    cx.notify();
  }

  stage(cx, path) { this.act(cx, ["add", "-A", "--", path]); }
  unstage(cx, path) { this.act(cx, this.hasHead ? ["restore", "--staged", "--", path] : ["rm", "--cached", "-r", "-q", "--", path]); }
  stageAll(cx) { this.act(cx, ["add", "-A"]); }
  unstageAll(cx) { this.act(cx, this.hasHead ? ["restore", "--staged", "--", "."] : ["rm", "--cached", "-r", "-q", "--", "."]); }

  discardFile(cx, file) {
    const untracked = file.x === "?" && file.y === "?";
    if (this.discard !== file.path) { this.discard = file.path; this.note = `Click ↺ again to discard ${file.path}`; cx.notify(); return; }
    this.discard = null;
    // Untracked files are removed with git clean, which only ever touches untracked paths.
    this.act(cx, untracked ? ["clean", "-f", "-q", "--", file.path] : ["restore", "--", file.path]);
  }

  discardAll(cx) {
    if (this.discard !== "*") { this.discard = "*"; this.note = "Click ↺ again to discard every change (untracked files included)"; cx.notify(); return; }
    this.discard = null;
    this.act(cx, [["restore", "--", "."], ["clean", "-f", "-d", "-q"]]);
  }

  commit(cx, all) {
    const message = this.message.trim();
    if (!message || !this.root || this.busy || this.loading) return;
    if (!all && !this.staged.length) { this.note = "Nothing staged — use Commit All"; cx.notify(); return; }
    const root = this.root, on = this.on, context = this.key;
    this.busy = true; this.note = null;
    cx.spawn(async cx => {
      try {
        const steps = all ? [["add", "-A"], ["commit", "-m", message]] : [["commit", "-m", message]];
        for (const args of steps) {
          const r = await exec("git", args, { cwd: root, on });
          if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
        }
        if (this.key === context) { this.message = ""; this.input.set_value(""); this.note = "Committed"; }
      } catch (e) { if (this.key === context) this.note = `Commit failed: ${e}`; }
      finally { this.busy = false; this.refresh(cx, true); cx.notify(); }
    });
    cx.notify();
  }

  openDiff(file, staged) {
    if (!this.root) return;
    openOverlay({ mod: "vscode-scm", kind: "dialog", width: 900, height: 620,
      props: { role: "diff", root: this.root, on: this.on, path: file.path, staged, hasHead: this.hasHead } });
  }

  row(file, staged, t) {
    const parts = file.path.split("/"), name = parts.pop(), dir = parts.join("/");
    const armed = this.discard === (staged ? null : file.path);
    return h_flex().id(`scm-${staged ? "s" : "c"}-${file.path}`).h(26).flex_none().px(8).gap(7).items_center().rounded(6)
      .cursor_pointer().hover(s => s.bg(t.hover))
      .on_click(() => this.openDiff(file, staged))
      .child(div().w(14).flex_none().text_size(11).font_medium().text_color(color(file.letter, t)).child(file.letter))
      .child(h_flex().flex_1().min_w(0)
        .when(Boolean(dir), el => el.child(div().text_color(t.dim).truncate().child(dir + "/")))
        .child(div().min_w(0).truncate().child(name)))
      .when(file.add > 0, el => el.child(div().text_size(10.5).text_color(t.ansi2).child(`+${file.add}`)))
      .when(file.del > 0, el => el.child(div().text_size(10.5).text_color(t.ansi1).child(`−${file.del}`)))
      .child(div().id(`scm-${staged ? "unstage" : "stage"}-${file.path}`).size(18).flex_none().flex().items_center().justify_center().rounded(4).text_color(t.muted)
        .hover(s => s.bg(t.raised).text_color(t.foreground)).tooltip(staged ? "Unstage" : "Stage")
        .on_click((_e, cx) => { cx.stop_propagation(); staged ? this.unstage(cx, file.path) : this.stage(cx, file.path); })
        .child(svg(`mods/workspace-chrome/${staged ? "minus" : "plus"}.svg`).size(11)))
      .when(!staged, el => el.child(div().id(`scm-discard-${file.path}`).size(18).flex_none().flex().items_center().justify_center().rounded(4)
        .text_color(armed ? t.ansi1 : t.muted).hover(s => s.bg(t.raised).text_color(t.ansi1))
        .tooltip(armed ? "Click again to discard" : "Discard changes")
        .on_click((_e, cx) => { cx.stop_propagation(); this.discardFile(cx, file); })
        .child(svg("mods/workspace-chrome/x.svg").size(11))));
  }

  group(title, files, staged, t) {
    return v_flex().flex_none()
      .child(h_flex().h(26).flex_none().px(8).gap(6).items_center()
        .child(svg("mods/workspace-chrome/chevron-down.svg").size(11).text_color(t.muted))
        .child(div().text_size(11.5).font_medium().text_color(t.muted).child(title))
        .when(files.length > 0, el => el.child(div().text_size(10.5).text_color(t.dim).child(String(files.length))))
        .child(div().flex_1())
        .child(div().id(`scm-all-${staged ? "unstage" : "stage"}`).size(18).flex().items_center().justify_center().rounded(4).text_color(t.muted)
          .hover(s => s.bg(t.raised).text_color(t.foreground)).tooltip(staged ? "Unstage all" : "Stage all")
          .on_click((_e, cx) => { cx.stop_propagation(); staged ? this.unstageAll(cx) : this.stageAll(cx); })
          .child(svg(`mods/workspace-chrome/${staged ? "minus" : "plus"}.svg`).size(11)))
        .when(!staged, el => el.child(div().id("scm-all-discard").size(18).flex().items_center().justify_center().rounded(4)
          .text_color(this.discard === "*" ? t.ansi1 : t.muted).hover(s => s.bg(t.raised).text_color(t.ansi1))
          .tooltip(this.discard === "*" ? "Click again to discard all" : "Discard all changes")
          .on_click((_e, cx) => { cx.stop_propagation(); this.discardAll(cx); })
          .child(svg("mods/workspace-chrome/x.svg").size(11)))))
      .children(files.map(f => this.row(f, staged, t)));
  }

  renderPanel() {
    const t = theme();
    const enabled = Boolean(this.message.trim() && this.root && !this.busy && !this.loading && this.staged.length);
    const allEnabled = Boolean(this.message.trim() && this.root && !this.busy && !this.loading && this.changes.length);
    return v_flex().id("scm").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .child(h_flex().h(32).flex_none().px(12).gap(8).items_center()
        .child(div().text_size(12.5).font_medium().child("Source Control"))
        .child(div().flex_1())
        .child(div().id("scm-refresh").size(20).flex().items_center().justify_center().rounded(5).text_color(t.muted)
          .hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip("Refresh")
          .on_click((_e, cx) => this.refresh(cx, true)).child(div().text_size(13).child("↻"))))
      .when(Boolean(this.branch), el => el.child(h_flex().h(22).flex_none().px(12).gap(6).items_center()
        .child(svg("mods/workspace-chrome/git-branch.svg").size(11).text_color(t.muted))
        .child(div().text_size(11.5).text_color(t.muted).child(this.branch))
        .when(this.ahead > 0, el => el.child(div().text_size(10.5).text_color(t.muted).child(`↑${this.ahead}`)))
        .when(this.behind > 0, el => el.child(div().text_size(10.5).text_color(t.muted).child(`↓${this.behind}`)))))
      .when(Boolean(this.root), el => el.child(v_flex().flex_none().px(8).pt(4).gap(4)
        .child(div().id("scm-message").h(56).px(8).py(6).rounded(6).border_1()
          .border_color(this.typing ? t.accent : t.border).bg(t.background).cursor_text()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(Input.new(this.input).h_full().text_size(12).text_color(t.foreground)))
        .child(h_flex().gap(6)
          .child(div().id("scm-commit").h(26).px(12).flex().items_center().justify_center().rounded(6).text_size(11.5)
            .bg(enabled ? t.solid : t.raised).text_color(enabled ? t.solid_foreground : t.dim)
            .when(enabled, el => el.cursor_pointer()).on_click((_e, cx) => this.commit(cx, false))
            .child(this.busy ? "Working…" : "Commit"))
          .child(div().id("scm-commit-all").h(26).px(10).flex().items_center().justify_center().rounded(6).text_size(11.5)
            .border_1().border_color(t.border).text_color(allEnabled ? t.foreground : t.dim)
            .when(allEnabled, el => el.cursor_pointer().hover(s => s.bg(t.hover)))
            .on_click((_e, cx) => this.commit(cx, true)).child("Commit All")))))
      .child(v_flex().flex_1().min_h(0).overflow_y_scroll().pt(6)
        .when(Boolean(this.error), el => el.child(div().px(12).py(6).text_size(11.5).text_color(t.blocked).child(this.error)))
        .when(!this.root && !this.error, el => el.child(div().px(12).py(6).text_size(11.5).text_color(t.dim).child("Loading…")))
        .when(Boolean(this.root) && !this.changes.length && !this.staged.length, el => el.child(div().px(12).py(6).text_size(11.5).text_color(t.dim).child("No changes")))
        .when(this.changes.length > 0, el => el.child(this.group("Changes", this.changes, false, t)))
        .when(this.staged.length > 0, el => el.child(div().mt(6).child(this.group("Staged Changes", this.staged, true, t)))))
      .when(Boolean(this.note), el => el.child(div().px(10).py(4).text_size(11).text_color(t.muted).child(this.note)));
  }

  render() {
    return this.role === "diff" ? this.renderDiff() : this.renderPanel();
  }
}
