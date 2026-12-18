// Workspace spaces: stable colored avatars, worktrees under their checkout,
// one machine at a time under a tab per machine when more than one is known (spaces-fold: was grouped). After a space's name, the repo
// its first terminal is in now, only where unusual: branch, ahead/behind. spaces-fold: after the name, an icon and count per kind of agent in that space. Click to
// switch, right-click for its menu, drag to reorder.

import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { spaces, agents, machines, panes, run, openOverlay, exec, hc, theme, shared, setShared, watchFolder, window, layout, nextCommand } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
const rowHeight = ({ tree }) => (tree ? 28 : 30);
const RAIL_CELL = 32;
// A space's name and its git tail never shrink below this, so a short one ("api")
// stays readable instead of turning into an ellipsis next to a long branch.
const SIDE_MIN = 48;
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
const base = (path) => path.replace(/\/+$/, "").split("/").pop();
// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
const repoName = (common) => {
  if (common.endsWith("/.git")) return base(common.slice(0, -5));
  const own = base(common);
  return own === ".bare" ? base(common.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

// Keep the whole leading emoji in the avatar (same rule in spaces and picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
const EMOJI = /^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=\uFE0F)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))\uFE0F?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}\u200D])/u;
function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}

// A space speaks up only when something in it needs you.
export function glyph(status) {
  return status === "blocked" ? "!" : status === "done" ? "✓" : "·"; // spaces-fold: ! and ✓ (was ● for both)
}

export function tone(t, status) {
  return t[status] ?? t.unknown;
}

// spaces-fold: the agents in each space, one badge per program (Claude Code, agy, ...): its icon
// and how many there are, colored by the most urgent of them, so a space shows what runs in it
// without opening the agents list.
const URGENCY = { blocked: 3, done: 2, working: 1, idle: 0 };
function agentGroups(list) {
  const by = {};
  for (const a of list) {
    const key = a.program?.key ?? a.app ?? "agent";
    const g = ((by[a.space] ??= {})[key] ??= { p: a.program, name: a.program?.name ?? key, n: 0, status: "idle" });
    g.n += 1;
    if ((URGENCY[a.status] ?? 0) > (URGENCY[g.status] ?? 0)) g.status = a.status;
  }
  return by;
}

export default class Spaces extends View {
  init(_props, cx) {
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.pressed = null;
    this.over = null;
    this.scroll = ScrollHandle.new(); // the list's position: the active space is brought into view through it
    this.activeAt = -1; // the active space's place among the list's children (headers and rows), -1 when not drawn
    this.machines = [];
    try {
      this.reconnecting = JSON.parse(localStorage.getItem("machines.reconnecting") ?? "{}");
      if (!this.reconnecting || typeof this.reconnecting !== "object" || Array.isArray(this.reconnecting)) this.reconnecting = {};
      for (const state of Object.values(this.reconnecting)) state.busy = false;
    } catch { this.reconnecting = {}; }
    // spaces-fold: the open machine tab, and the space used last on each machine (for Cmd+Shift+Left/Right).
    try { const saved = localStorage.getItem("machines.tab"); const tab = saved == null ? undefined : JSON.parse(saved); this.tab = typeof tab === "string" || tab === null ? tab : undefined; } catch { this.tab = undefined; }
    try { this.lastSpace = JSON.parse(localStorage.getItem("machines.last") ?? "{}") ?? {}; } catch { this.lastSpace = {}; }
    this.tabs = null;
    localStorage.removeItem("machines.folded");
    setShared("machines.folded", null); // spaces-fold: replaced by machines.tabs
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "machine-next" || c === "machine-prev") this.stepMachine(c === "machine-next" ? 1 : -1);
        cx.notify();
      }
    });
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => this.refreshMachines(cx));
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => this.checkNew(cx));
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes());
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now) || now < (this.revealUntil ?? 0)) cx.notify();
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.hiddenMachine(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try { const r = await hc(["machine", "ls", "--json"]); if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary); } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      localStorage.setItem("machines.reconnecting", JSON.stringify(this.reconnecting));
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\n$/, ""), repo = common.stdout.replace(/\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: repo !== `${top}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  menu(w) {
    // A popup is as tall as its items; height is only the most.
    openOverlay({ mod: "menu", kind: "popup", width: 200, height: 260, props: { tab: "space", target: { id: w.id } } });
  }

  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => machines().some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered() {
    const sp = spaces(), ps = panes();
    const ready = (w) => this.shown.has(w.id) || where(w, ps) in this.git || Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[where(w, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, machines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (this.ordering?.key !== key || this.orderingDue(Date.now())) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  // spaces-fold: machines as tabs (was a foldable header per machine). Once a machine other than this
  // computer is known, a band of tabs, one per machine, sits on top of a frame holding the open
  // machine's spaces, both in its color. The open tab follows the active space to its machine;
  // clicking a tab only looks, it doesn't switch spaces. A tab not open says when its machine
  // needs you (!) or has something done (✓).
  grouped(t, collapsed) {
    const rows = this.ordered();
    const draw = (r) => (collapsed ? this.compact(r, t) : this.row(r, t));
    // Where the active space's row lands among the children this returns: the list scrolls by its direct
    // children, and the tab band, login notes and loading rows count too.
    this.activeAt = -1;
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    const loading = m => {
      const layout = machines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || spaces().some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…");
    if (!remote.length) {
      this.tabs = null;
      this.publishTabs(null);
      if (loading(null) && !rows.length) return { rows: [loadingRow(null)] };
      this.activeAt = rows.findIndex(r => r.w.active);
      return { rows: rows.map(draw) };
    }
    const names = [null, ...remote];
    this.tabs = names;
    const open = this.openTab(names);
    const info = names.map((m) => {
      const repair = this.reconnecting[m];
      const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const mine = rows.filter((r) => (r.w.machine ?? null) === m);
      // The most urgent agent in its spaces.
      let status = "idle";
      for (const r of mine) for (const g of Object.values(this.byAgent?.[r.w.id] ?? {}))
        if ((URGENCY[g.status] ?? 0) > (URGENCY[status] ?? 0)) status = g.status;
      return {
        m, machine, repair, connected, mine, status,
        rebuilt: this.rebuilt(machine) || !!repair,
        login: machine?.state === "needs_login" ? `hc machine login ${m}` : null,
        state: (machine?.state ?? "asleep").replace(/_/g, " "),
        hue: !connected ? t.dim : m ? MARK.ansi5 : MARK.ansi4,
      };
    });
    this.publishTabs({ open, list: info.map(x => ({ m: x.m, connected: x.connected })) });
    const at = info.find(x => x.m === open);
    const frame = at.hue + "80";
    const dot = (x, ring) => div().absolute().right(-3).bottom(-3).size(8).rounded(4).border_2().border_color(ring).bg(x.connected ? t.ansi2 : t.dim);
    const mark = (x) => x.status === "blocked" || x.status === "done"
      ? div().flex_none().text_size(11).font_bold().text_color(tone(t, x.status)).child(glyph(x.status)) : null;
    const describe = (x) => (x.m ?? "This computer") + (x.login ? ` · needs a login: run ${x.login}` : x.m ? ` · ${x.connected ? "connected" : x.state}` : "")
      + (x.status === "blocked" ? " · needs you" : x.status === "done" ? " · done" : "");
    const pick = (x) => (_e, cx) => {
      if (collapsed && x.login && x.m === open) { run("app.settings", { section: "machines" }); return; }
      this.setTab(x.m);
      cx.notify();
    };

    // What the open machine shows: a line about its state, then its spaces.
    const empty = h_flex().id(`machine-new-${open ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().rounded(7)
      .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_click(() => run("space.new", { machine: open ?? "" }))
      .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${open ?? "this computer"}`)
        .child(h_flex().size(18).rounded(5).border_1().border_color(t.dim).items_center().justify_center()
          .child(svg("mods/workspace-chrome/plus.svg").size(10))))
      .when(!collapsed, el => el.child(svg("mods/workspace-chrome/plus.svg").size(12)).child("New space there"));
    const cell = collapsed ? railCell : (el) => el;
    const notes = [];
    if (!collapsed && at.rebuilt) notes.push(h_flex().h(28).px(8).gap(4).items_center().text_size(12).text_color(t.dim)
      .child(div().min_w(0).truncate().child(at.repair?.error || "Rebuilt or replaced ·"))
      .child(div().id(`machine-connect-${open}`).flex_none().text_color(at.repair?.error ? t.blocked : t.muted).cursor_pointer()
        .hover(s => s.text_color(t.foreground))
        .tooltip(at.repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
        .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(at.machine, cx); })
        .child(at.repair?.busy ? "Connecting…" : "Connect")));
    else if (!collapsed && at.login) notes.push(v_flex().px(8).py(4).gap(3).flex_none()
      .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
      .child(h_flex().gap(5).items_center()
        .child(div().flex_1().min_w(0).truncate().tooltip(at.login).text_size(11).text_color(t.muted).child(at.login))
        .child(div().id(`machine-login-copy-${open}`).flex_none().px(5).py(2).rounded(4)
          .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
          .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(at.login); this.copiedLogin = at.login; cx.notify(); })
          .child(this.copiedLogin === at.login ? "Copied" : "Copy"))));
    else if (!collapsed && !at.connected) notes.push(h_flex().h(28).px(8).items_center().text_size(12).text_color(t.dim).child(at.state));
    if (!collapsed && at.machine?.keeps_running_after_logout === false) notes.push(h_flex().id(`machine-logout-${open}`).h(26).px(8).gap(5).items_center()
      .text_size(11).text_color(t.blocked).cursor_pointer().hover(s => s.text_color(t.foreground))
      .on_click(() => openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }))
      .child("⚠").child(div().min_w(0).truncate().child("Agents stop when you disconnect. Fix…")));
    const spacesThere = at.rebuilt && !collapsed ? []
      : at.mine.length ? at.mine.map(draw)
      : at.connected ? [loading(open) ? loadingRow(open) : cell(empty)] : [];
    const body = [...notes, ...spacesThere];
    const first = at.mine.findIndex(r => r.w.active);

    if (collapsed) {
      // The rail: one icon per machine on top, the open one's spaces under them.
      const icons = info.map((x) => railCell(div().id(`machine-${x.m ?? "local"}`).relative().w(RAIL_CELL).h(26).mt(x.m === null ? 4 : 0).rounded(6)
        .flex().items_center().justify_center().cursor_pointer().tooltip(describe(x))
        .when(x.m === open, el => el.bg(x.hue + "33"))
        .when(x.m !== open, el => el.hover(s => s.bg(t.hover)))
        .on_click(pick(x))
        .child(div().relative().flex_none().child(svg(`mods/workspace-chrome/${x.m ? "server" : "monitor"}.svg`).size(13).text_color(x.m === open ? x.hue : t.dim)).child(dot(x, t.chrome)))
        .when(x.m !== open && Boolean(mark(x)), el => el.child(div().absolute().top(0).right(3).child(mark(x))))));
      const rule = h_flex().flex_none().justify_center().py(4).child(div().w(18).h(1).bg(t.border));
      if (first >= 0) this.activeAt = first;
      return { band: v_flex().flex_none().children([...icons, rule]), rows: body };
    }

    // The band: a tab per machine, all the same width, so switching moves nothing. The open one shows
    // its name and space count; the others show their name too when there's room.
    // Names on the other tabs only when they'd fit: three machines in a sidebar 290 px or wider.
    const roomy = names.length <= 3 && (find(layout(), "sidebar")?.size?.px ?? 300) >= 290;
    const tab = (x) => {
      const on = x.m === open;
      const tile = div().relative().size(18).flex_none().rounded(5).bg(x.hue + "40").flex().items_center().justify_center()
        .child(svg(`mods/workspace-chrome/${x.m ? "server" : "monitor"}.svg`).size(12).flex_none().text_color(x.hue))
        .child(dot(x, t.chrome));
      return h_flex().id(`machine-${x.m ?? "local"}`).flex_1().min_w(0).h(26).px(5).gap(5).items_center().rounded(6).cursor_pointer()
        .tooltip(describe(x))
        .when(on, el => el.bg(x.hue + "38").text_color(t.foreground).font_semibold())
        .when(!on, el => el.text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)))
        .on_click(pick(x))
        .child(tile)
        .when(on || roomy, el => el.child(div().min_w(0).truncate().child(x.m ?? "Local"))) // the tooltip says "This computer"
        .when(on && x.mine.length > 0, el => el.child(div().flex_none().text_size(11).font_weight(400).text_color(t.dim).child(String(x.mine.length))))
        .when(!on, el => el.when(Boolean(mark(x)), el => el.child(mark(x))));
    };
    // The band stays put above the list (it takes the place of the "Spaces" title), with the
    // new-space button at its end; the list scrolls in a frame under it.
    const plus = div().id("space-new").size(24).flex_none().flex().items_center().justify_center().rounded(6)
      .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip(`New space on ${open ?? "this computer"}`)
      .on_click(() => run("space.new", { machine: open ?? "" })).child(svg("mods/workspace-chrome/plus.svg").size(14));
    const band = h_flex().id("machine-tabs").flex_none().mx(8).mt(8).h(36).px(4).gap(3).items_center().text_size(12.5)
      .rounded_t(8).border_1().border_b(0).border_color(frame).bg(at.hue + "1a")
      .children(info.map(tab))
      .child(plus);
    if (first >= 0) this.activeAt = notes.length + first;
    return { band, hue: at.hue, frame, rows: body };
  }

  // spaces-fold: which machine's tab is open. It moves to the active space's machine whenever the
  // active space moves to another machine; otherwise it stays where it was clicked.
  openTab(names) {
    const active = spaces().find(s => s.active);
    if (active) {
      const here = active.machine ?? null;
      if (this.lastSpace[here ?? ""] !== active.id) {
        this.lastSpace[here ?? ""] = active.id;
        localStorage.setItem("machines.last", JSON.stringify(this.lastSpace));
      }
      // Any move to another space (or the same space chosen again after looking at another
      // machine's tab: an agent clicked in the agents list) opens the active space's machine.
      if (active.id !== this.followedSpace) {
        const first = this.followedSpace === undefined;
        this.followedSpace = active.id;
        this.followed = here;
        if (!first || this.tab === undefined) this.setTab(here);
      }
    }
    // The agents list asks for a machine by setting shared("machines.open") (a click on its header).
    // Only a change counts: a value this copy just wrote may not read back until the next render.
    const asked = shared("machines.open");
    const seen = JSON.stringify(asked ?? null);
    if (this.seenAsked !== undefined && seen !== this.seenAsked && asked && typeof asked === "object" && "m" in asked && names.includes(asked.m) && asked.m !== this.tab) this.setTab(asked.m);
    this.seenAsked = seen;
    if (this.tab === undefined || !names.includes(this.tab)) this.setTab(names.includes(this.followed) ? this.followed : null);
    return this.tab;
  }

  // spaces-fold: the machines, in tab order, and which one is open, for the agents list to split by
  // (null: one machine, no tabs). Only when it changes: setting it re-renders every mod.
  publishTabs(tabs) {
    const key = JSON.stringify(tabs);
    if (key === this.publishedTabs) return;
    this.publishedTabs = key;
    setShared("machines.tabs", tabs);
  }

  setTab(m) {
    this.tab = m;
    localStorage.setItem("machines.tab", JSON.stringify(m));
    const asked = shared("machines.open");
    if (!asked || asked.m !== m) setShared("machines.open", { m });
  }

  // spaces-fold: Cmd+Shift+Left/Right. Opens the machine before or after, and goes to the space
  // used last there (its first one if none), since the keyboard has no other way to pick one.
  stepMachine(dir) {
    const names = this.tabs;
    if (!names || names.length < 2) return;
    const i = Math.max(0, names.indexOf(this.tab ?? null));
    const next = names[(i + dir + names.length) % names.length];
    this.setTab(next);
    const there = spaces().filter(s => (s.machine ?? null) === next);
    const id = there.find(s => s.id === this.lastSpace[next ?? ""])?.id ?? there[0]?.id;
    if (id) {
      this.followed = next;
      this.followedSpace = id;
      run("space.select", { id });
    }
  }

  // spaces-fold: a machine whose tab isn't open: its repos aren't looked at on the timer.
  hiddenMachine(m) {
    return Boolean(this.tabs) && (m ?? null) !== (this.tab ?? null);
  }

  // Only what's unusual, under the name (spaces-fold: was after it): "herdr \u00b7 spike \u21912 \u21931". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one. When the row is full, it
  // and the name both start from their text's width and give way in proportion.
  gitTail(g, tree, name, t) {
    const raw = g.branch ?? "detached";
    const fullName = name.toLowerCase();
    const emoji = EMOJI.exec(name)?.[0];
    const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
    const same = (a) => {
      const text = a.toLowerCase();
      return text === fullName || text === label;
    };
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" \u00b7 ");
    // spaces-fold: this is a second line under the name now (was squeezed in after it, next to
    // the agent badges), so it's null when there's nothing to say and the row stays one line.
    if (!where && !(g.ahead > 0) && !(g.behind > 0)) return null;
    return h_flex()
      .min_w(0)
      .gap(5)
      .items_center()
      .text_size(11)
      .text_color(t.dim)
      .when(Boolean(where) && !tree, (el) => el.child(svg("mods/workspace-chrome/branch.svg").size(11).flex_none()))
      .when(Boolean(where), (el) => el.child(div().min_w(0).truncate().child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`\u2191${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`\u2193${g.behind}`)));
  }

  // spaces-fold: icon + count per program, most urgent first. A picture icon can't be recolored,
  // so the count carries the status color too.
  agentTail(groups, t) {
    const gs = Object.values(groups ?? {}).sort((a, b) => (URGENCY[b.status] - URGENCY[a.status]) || (b.n - a.n));
    if (gs.length === 0) return div().flex_none();
    return h_flex().flex_none().gap(7).items_center().text_size(11.5).children(gs.map((g) => {
      const color = tone(t, g.status);
      const mark = !g.p?.icon ? div().text_color(color).child("\u25cf")
        : g.p.tint ? svg(g.p.icon).size(12).flex_none().text_color(color)
        : image(g.p.icon).w(12).h(12).flex_none();
      return h_flex().gap(4).items_center().child(mark).child(div().text_color(color).child(String(g.n)));
    }));
  }

  row({ w, i, g, tree }, t) {
    const on = w.active;
    const fromIndex = this.pressed === null ? -1 : spaces().findIndex(s => s.id === this.pressed);
    const colors = shared("space.colors") ?? {};
    const color = colors[w.id] ?? "ansi6";
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color]);
    const gitLine = g ? this.gitTail(g, tree, w.name, t) : null; // spaces-fold: branch on its own line
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .h(rowHeight({ tree }) + (gitLine ? 14 : 0)) // spaces-fold: room for the branch line
      .flex_none()
      .justify_center()
      .rounded(8)
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.pressed === w.id && this.over !== w.id, (el) => el.opacity(0.5))
      .when(this.pressed !== null && this.over === w.id && this.pressed !== w.id, (el) => el.child(
        div().absolute().left(0).right(0).h(2).bg(t.accent)
          .when(fromIndex < i, line => line.bottom(0))
          .when(fromIndex > i, line => line.top(0)),
      ))
      .on_mouse_down("left", () => {
        this.pressed = w.id;
        this.over = w.id;
      })
      .on_mouse_move((_e, cx) => {
        const source = spaces().find(s => s.id === this.pressed);
        const over = source && (source.machine ?? null) === (w.machine ?? null) ? w.id : null;
        if (this.pressed !== null && this.over !== over) {
          this.over = over;
          cx.notify();
        }
      })
      .on_mouse_up("left", (_e, cx) => {
        const from = this.pressed;
        const over = this.over;
        this.pressed = null;
        this.over = null;
        if (from !== null && over === w.id && from !== w.id) {
          const index = spaces().findIndex(s => s.id === w.id);
          if (index !== -1) run("space.move", { id: from, index: index + 1 });
        } else if (from === w.id) run("space.select", { id: w.id });
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu(w))
      .child(
        h_flex()
          .gap(9)
          .items_center()
          .when(Boolean(tree), el => el.pl(22).child(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim)))
          .when(!tree, el => el.child(h_flex().size(18).flex_none().rounded(5).bg(fill).items_center().justify_center().text_size(10.5).font_bold().text_color("#ffffff").child(spaceAvatar(w.name))))
          .child(div().flex_1().min_w(SIDE_MIN).truncate().text_color(t.foreground).child(w.name))
          .child(this.agentTail(this.byAgent?.[w.id], t)), // spaces-fold: agent badges, right-aligned
      )
      // spaces-fold: branch and ahead/behind under the name, lined up with it.
      .when(Boolean(gitLine), (el) => el.child(gitLine.pl(tree ? 44 : 27)));
  }

  compact({ w, i }, t) {
    return railCell(h_flex()
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(26)
      .rounded(6)
      .justify_center()
      .items_center()
      .when(w.active, (el) => el.bg(t.selected))
      .when(!w.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => run("space.select", { id: w.id }))
      .child(div().text_color(w.active ? t.foreground : t.muted).child(String(i + 1)))
      .child(div().absolute().right(5).text_color(tone(t, w.status)).child(glyph(w.status))));
  }

  render() {
    const t = theme();
    const collapsed = narrow();
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const sp = spaces();
    const ids = new Set(sp.map(p => p.id));
    const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = c => Object.values(kept).filter(v => v === c).length;
      kept[p.id] = palette.reduce((best, c) => uses(c) < uses(best) ? c : best);
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
    this.byAgent = agentGroups(agents()); // spaces-fold: read once per render, used by every row
    const { band, hue, frame, rows: list } = this.grouped(t, collapsed);
    // Bring the active space into view when it, or its place in the list, changes; a row already in view stays put.
    const active = sp.find(p => p.active)?.id;
    if (active !== this.revealed || this.activeAt !== this.revealedAt) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      this.revealUntil = Date.now() + 1000; // spaces-fold: the framed list may not be laid out yet: try again for a moment
    }
    if (this.activeAt >= 0 && Date.now() < (this.revealUntil ?? 0)) this.scroll.scroll_to_item(this.activeAt);
    const scroller = v_flex().id("spaces-list").min_h(0).px(collapsed ? 0 : 8).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
      // A block above (another mod's) growing, or the window resizing, shrinks this list and can push the active space out.
      .on_size_change((_size, cx) => { if (this.activeAt >= 0) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); } })
      .on_mouse_up("left", (_e, cx) => { this.pressed = null; cx.notify(); })
      .children(list);
    // spaces-fold: with machine tabs, the tabs are the title and the list scrolls in a frame under them.
    if (band && !collapsed) return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(band)
      .child(v_flex().flex_shrink(1).min_h(0).mx(8).mb(10).border_1().border_t(0).border_color(frame).rounded_b(8).bg(hue + "0d").pt(4).pb(4)
        .child(scroller.flex_shrink(1).px(4)));
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().h(31).pl(16).pr(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .when(collapsed, el => el.pl(0).pr(0).justify_center())
        .when(!collapsed, el => el.child("Spaces"))
        .child(div().id("space-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).hover(s => s.bg(t.hover).text_color(t.foreground))
          .when(Boolean(this.tabs), el => el.tooltip(`New space on ${this.tab ?? "this computer"}`)) // spaces-fold: on the open machine tab
          .on_click(() => run("space.new", this.tabs ? { machine: this.tab ?? "" } : {})).child(svg("mods/workspace-chrome/plus.svg").size(14))))
      .when(Boolean(band), el => el.child(band))
      .child(scroller.flex_1().pb(14));
  }
}
