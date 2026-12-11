// Gzowo Labs hall data: snapshot, live activity over a WebSocket with polling fallback, today's history for replay, and per-agent views derived from activity, sessions and queue tasks.
import { iconFor } from "./screens.js?v=2";

const QUIET = new Set(["idle", "task-done", "task-needs", "task-failed", "commit", "deploy", "lesson", "reel", "cal", "mail-in", "mail-out"]);

export class HallData {
  constructor(api, token) {
    this.api = api;
    this.token = token;
    this.snap = {};
    this.acts = [];
    this.reels = new Map();
    this.sched = [];
    this.link = { online: false };
    this.skew = 0;
    this.fn = { act: [], snap: [], reel: [], load: [], conn: [] };
    this.ws = null;
    this.fails = 0;
    this.closed = false;
    this.dayCache = null;
    this.connected = false;
    this.typical = { at: 0, v: {} };
  }

  on(type, fn) {
    this.fn[type].push(fn);
  }

  emit(type, ...a) {
    for (const f of this.fn[type]) {
      try {
        f(...a);
      } catch (e) {
        console.error(e);
      }
    }
  }

  async get(path, opts = {}) {
    const r = await fetch(this.api + path, { ...opts, headers: { Authorization: `Bearer ${this.token}`, ...(opts.body ? { "Content-Type": "application/json" } : {}) }, cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }

  post(path, body) {
    return this.get(path, { method: "POST", body: JSON.stringify(body) });
  }

  now() {
    return Date.now() - this.skew;
  }

  async load() {
    const j = await this.get("/h/state");
    this.skew = Date.now() - j.now;
    this.snap = j.snap || {};
    this.acts = j.acts || [];
    this.reels = new Map((j.reels || []).map((r) => [r.id, r]));
    this.sched = j.sched || [];
    this.link = j.link || { online: false };
    this.emit("load");
  }

  async start() {
    await this.load();
    this.connect();
    this.pollT = setInterval(() => {
      if (!this.connected && !document.hidden) this.load().catch(() => {});
    }, 20000);
  }

  async connect() {
    if (this.closed) return;
    try {
      const { k } = await this.get("/h/ticket");
      const ws = new WebSocket(`${this.api.replace(/^http/, "ws")}/h/ws?k=${encodeURIComponent(k)}`);
      this.ws = ws;
      ws.onopen = () => {
        this.fails = 0;
        this.connected = true;
        this.emit("conn", true);
        if (this.lastClose && Date.now() - this.lastClose > 15000) this.load().catch(() => {});
        clearInterval(this.pingT);
        this.pingT = setInterval(() => ws.readyState === 1 && ws.send("ping"), 30000);
      };
      ws.onmessage = (e) => {
        if (e.data === "pong") return;
        let m;
        try {
          m = JSON.parse(e.data);
        } catch {
          return;
        }
        if (m.t !== "push") return;
        if (m.snap) {
          this.snap = m.snap;
          this.emit("snap", m.snap);
        }
        if (m.reel) {
          this.reels.set(m.reel.id, m.reel);
          this.emit("reel", m.reel);
        }
        if (m.sched) {
          this.sched = m.sched;
          this.emit("snap", this.snap);
        }
        for (const a of m.acts || []) {
          this.acts.push(a);
          if (this.dayCache) this.dayCache.acts.push(a);
          this.emit("act", a);
        }
        if (this.acts.length > 2500) this.acts.splice(0, this.acts.length - 2000);
      };
      ws.onclose = () => {
        this.connected = false;
        this.lastClose = Date.now();
        this.emit("conn", false);
        clearInterval(this.pingT);
        if (this.closed) return;
        this.fails++;
        setTimeout(() => this.connect(), Math.min(30000, 1500 * 2 ** Math.min(this.fails, 5)));
      };
    } catch {
      this.fails++;
      if (!this.closed) setTimeout(() => this.connect(), Math.min(30000, 1500 * 2 ** Math.min(this.fails, 5)));
    }
  }

  stop() {
    this.closed = true;
    clearInterval(this.pollT);
    clearInterval(this.pingT);
    try {
      this.ws?.close();
    } catch {}
  }

  async day() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    if (this.dayCache && this.dayCache.from === start.getTime()) return this.dayCache.acts;
    const j = await this.get(`/h/acts?from=${start.getTime()}`);
    this.dayCache = { from: start.getTime(), acts: j.acts };
    return j.acts;
  }

  typicalTurn(agent) {
    const now = Date.now();
    if (now - this.typical.at > 60000) {
      const v = {};
      const open = new Map();
      for (const a of this.acts) {
        const key = `${a.agent}:${a.sid}`;
        if (a.kind === "prompt" || a.kind === "busy") open.set(key, a.ts);
        else if (a.kind === "idle" && open.has(key)) {
          (v[a.agent] ||= []).push(a.ts - open.get(key));
          open.delete(key);
        }
      }
      for (const k of Object.keys(v)) {
        const s = v[k].filter((x) => x > 5000 && x < 3 * 3600e3).sort((a, b) => a - b);
        v[k] = s.length ? s[s.length >> 1] : null;
      }
      this.typical = { at: now, v };
    }
    return this.typical.v[agent] || (agent === "codex" ? 120e3 : 300e3);
  }
}

const fmtMin = (ms) => {
  const m = Math.round(ms / 60000);
  return m <= 1 ? "ok. minuta" : m < 5 ? `ok. ${m} minuty` : `ok. ${m} min`;
};

export function viewOf(id, data, tasks, at, live, actsSrc) {
  const acts = actsSrc || data.acts;
  const mine = [];
  for (let i = acts.length - 1; i >= 0 && mine.length < 400; i--) {
    const a = acts[i];
    if (a.ts > at) continue;
    if (at - a.ts > 6 * 3600e3) break;
    if (a.agent === id) mine.push(a);
  }
  mine.reverse();
  const last = mine[mine.length - 1] || null;
  const bySid = new Map();
  for (const a of mine) {
    if (at - a.ts > 20 * 60e3) continue;
    const sid = a.sid || (id === "houston" ? "mcp" : id === "link" ? "link" : null);
    if (!sid) continue;
    const s = bySid.get(sid) || { sid, acts: [], helpers: new Map() };
    s.acts.push(a);
    if (a.kind === "helper+") s.helpers.set(a.ref, { id: a.ref, now: a.label, last: a.ts });
    if (a.kind === "helper-") s.helpers.delete(a.ref);
    if (a.kind === "tool" && String(a.ref || "").startsWith("h:")) s.helpers.set(a.ref, { id: a.ref, now: a.label, last: a.ts });
    bySid.set(sid, s);
  }
  const liveSess = live ? (data.snap.sessions || []).filter((s) => s.agent === id && at - s.last < 20 * 60e3) : [];
  const sessions = [];
  const seen = new Set();
  const typical = data.typicalTurn(id);
  const build = (sid, info) => {
    const s = bySid.get(sid);
    const list = s?.acts || [];
    const lastA = list[list.length - 1];
    let startTs = null;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].kind === "idle") break;
      startTs = list[i].ts;
      if (list[i].kind === "prompt" || list[i].kind === "busy") break;
    }
    const busy = info ? !!info.busy : !!(lastA && !QUIET.has(lastA.kind) && at - lastA.ts < 150e3);
    const tools = list.filter((a) => a.kind === "tool" && !String(a.ref || "").startsWith("h:"));
    const cur = tools[tools.length - 1];
    const label = info?.label || cur?.label || lastA?.label;
    const since = busy ? startTs || lastA?.ts || at : null;
    const el = since ? at - since : 0;
    const helpers = info ? info.helpers || [] : [...(s?.helpers.values() || [])].filter((h) => at - h.last < 180e3);
    return {
      sid,
      title: info?.title || null,
      project: info?.project || lastA?.project || null,
      busy,
      label,
      icon: iconFor(cur || lastA),
      since,
      progress: busy ? Math.min(0.94, el / typical) : 1,
      eta: busy ? (el < typical * 0.92 ? `zwykle jeszcze ${fmtMin(typical - el)}` : "zaraz koniec") : null,
      log: tools.slice(-4, -1).reverse().map((a) => a.label),
      helpers,
      last: info?.last || lastA?.ts || 0,
      prompt: info?.prompt || [...list].reverse().find((a) => a.kind === "prompt")?.label || null,
    };
  };
  for (const s of liveSess) {
    seen.add(s.sid);
    sessions.push(build(s.sid, s));
  }
  for (const sid of bySid.keys()) if (!seen.has(sid)) sessions.push(build(sid, null));
  sessions.sort((a, b) => b.busy - a.busy || b.last - a.last);
  const taken = (tasks || []).filter((t) => t.agent === id && t.status === "taken");
  const busy = sessions.some((s) => s.busy) || (live && taken.length > 0) || !!(last && !QUIET.has(last.kind) && at - last.ts < 45e3);
  const ships = [];
  for (let i = mine.length - 1; i >= 0 && ships.length < 3; i--) if (mine[i].kind === "commit" || mine[i].kind === "deploy") ships.push(mine[i]);
  if (ships.length < 3 && live)
    for (const s of data.snap.ships || []) {
      if (ships.length >= 3) break;
      if (s.by === id && !ships.some((x) => x.label === s.msg)) ships.push({ kind: "commit", label: s.msg, project: s.project, url: s.url, ts: s.ts });
    }
  return { id, busy, sessions: sessions.slice(0, 6), helpers: sessions.flatMap((s) => s.helpers.map((h) => ({ ...h, sid: s.sid }))), last, taken, ships, active: mine.length ? mine[mine.length - 1].ts : 0 };
}
