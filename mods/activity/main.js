import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, layout, window, nextCommand } from "herdr";

// The sidebar's body (a stack of views) is swapped from here, VS Code style:
// one rail button per view, the active one filled, its icon click folds the sidebar.
const SIDEBAR = "sidebar", PANEL = "panel", BODY = "panel-body";
const VIEWS = ["workspace", "files", "changes", "skillshare"];
const WIDE = 300;
const SKILLSHARE_WIDE = 400; // the skillshare panel is drawn for about this width
const ICON = p => p.includes("/") ? p : `mods/workspace-chrome/${p}.svg`;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

const open = (root, id) => {
  const node = find(root, id);
  return Boolean(node && !node.hidden);
};

export default class ActivityRail extends View {
  init(_props, cx) {
    // One key steps down the rail (ctrl-shift-g): mods get "<mod>.<command>" here as the command.
    cx.spawn(async cx => {
      for (;;) {
        if ((await nextCommand()) === "next") this.next();
        cx.notify();
      }
    });
  }

  next() {
    const root = layout();
    const body = find(root, BODY);
    const shown = open(root, SIDEBAR) && open(root, PANEL) ? body?.active ?? null : null;
    const at = VIEWS.indexOf(shown);
    this.select(VIEWS[(at + 1) % VIEWS.length]);
  }

  select(view) {
    const root = layout();
    const sidebar = find(root, SIDEBAR);
    const body = find(root, BODY);
    const shown = open(root, SIDEBAR) && open(root, PANEL) ? body?.active ?? null : null;
    if (shown === view) {
      run("layout.hide", { id: SIDEBAR });
      return;
    }
    // Folded to the rail or hidden: bring the sidebar back before swapping the view.
    if (!open(root, SIDEBAR)) run("layout.show", { id: SIDEBAR });
    const width = sidebar?.size?.px ?? WIDE;
    if (view === "skillshare" && width < SKILLSHARE_WIDE) run("layout.resize", { id: SIDEBAR, px: SKILLSHARE_WIDE });
    else if (view !== "skillshare" && width === SKILLSHARE_WIDE) run("layout.resize", { id: SIDEBAR, px: WIDE });
    else if (width < 160) run("layout.resize", { id: SIDEBAR, px: WIDE });
    if (!open(root, PANEL)) run("layout.show", { id: PANEL });
    run("layout.select", { stack: BODY, child: view });
  }

  render() {
    const t = theme();
    const root = layout();
    const body = find(root, BODY);
    const shown = open(root, SIDEBAR) && open(root, PANEL) ? body?.active ?? null : null;
    const mac = window()?.platform === "macos";
    const button = (id, icon, label, on, action) => div()
      .id(`rail-${id}`).relative().flex_none().size(34).flex().items_center().justify_center().rounded(8)
      .cursor_pointer().accessibility_label(label).tooltip(label)
      .when(on, el => el.bg(t.selected).text_color(t.foreground))
      .when(!on, el => el.text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)))
      .on_click(action)
      .child(svg(ICON(icon)).size(20))
      .when(on, el => el.child(div().absolute().left(0).top(8).h(18).w(2).rounded(1).bg(t.accent)));
    const view = (id, icon, label) => button(id, icon, label, shown === id, () => this.select(id));
    return v_flex().size_full().bg(t.chrome).items_center()
      .pt(mac && !window()?.fullscreen ? 62 : 8).pb(8).gap(4)
      .child(view("workspace", "layers", "Workspaces and agents"))
      .child(view("files", "files", "Files"))
      .child(view("changes", "git-branch", "Source control"))
      .child(view("skillshare", "mods/skillshare/mark.svg", "Skillshare"))
      .child(div().flex_1())
      .child(button("search", "search", "Search or run a command", false, () => run("app.palette")))
      .child(button("settings", "settings", "Settings", false, () => run("app.settings")));
  }
}
