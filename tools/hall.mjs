// Gzowo Labs hall collector on the Mac: tails Claude Code and Codex transcripts into live agent activity (tools, helpers, prompts, commits, deploys), and keeps the hall snapshot fresh: sessions, the agents' calendar, limits, machines, recent ships and the reel line.
import { execFile } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, openSync, readSync, closeSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, loadavg, hostname, tmpdir } from "node:os";
import { join, basename, dirname, resolve } from "node:path";
import { api, HOME, API } from "./bridge.mjs";

const H = homedir();
const CLAUDE_DIR = join(H, ".claude/projects");
const CODEX_DIR = join(H, ".codex/sessions");
const ROOTS = [join(H, "Downloads/AI/Claude/Projects"), join(H, "Downloads/AI/ChatGPT/Projects")];
const REELS = join(H, "Documents/Gzowo Labs");
const AGENTS_DIR = join(H, "Library/LaunchAgents");
const SCHED = join(H, "Library/Application Support/Claude/claude-code-sessions");
const STATE = join(HOME, process.env.BRAINOS_API ? "hall-test.json" : "hall.json");
const LOGF = join(HOME, "hall.log");
const FFMPEG = ["/usr/local/bin/ffmpeg", "/opt/homebrew/bin/ffmpeg"].find((f) => existsSync(f));
const TICK = 1500;
const RECENT = 20 * 60e3;
const ONCE = process.argv.includes("--once");

const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
st.off ||= {};
st.reels ||= {};
st.previews ||= {};
const save = () => writeFileSync(STATE, JSON.stringify(st));
const log = (...a) => {
  try {
    writeFileSync(LOGF, `${new Date().toISOString()} ${a.join(" ")}\n`, { flag: "a" });
  } catch {}
};
const run = (cmd, args, opts = {}) => new Promise((res) => execFile(cmd, args, { timeout: opts.timeout || 20000, maxBuffer: 16 << 20, ...opts }, (err, out) => res(err ? null : String(out))));

const queue = [];
const sessions = new Map();
const pendingShip = new Map();
const tokens = { day: new Date().toDateString(), claude: 0, codex: 0 };
let codexLimits = null;

function push(a) {
  queue.push({ ts: Date.now(), ...a });
  if (queue.length > 400) queue.splice(0, queue.length - 400);
}

function project(cwd) {
  if (!cwd) return null;
  for (const r of ROOTS) if (cwd.startsWith(r + "/")) return cwd.slice(r.length + 1).split("/")[0];
  if (cwd.startsWith(join(H, ".claude"))) return "brain";
  return basename(cwd);
}

function sess(agent, sid, cwd) {
  let s = sessions.get(sid);
  if (!s) {
    s = { agent, sid, cwd, project: project(cwd), title: null, last: 0, label: null, helpers: new Map(), busy: false, prompt: null };
    sessions.set(sid, s);
  }
  if (cwd && cwd !== s.cwd) {
    s.cwd = cwd;
    s.project = project(cwd);
  }
  return s;
}

const short = (s, n = 90) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
const file = (p) => basename(String(p || ""));

function claudeLabel(name, i = {}) {
  if (name === "Bash") return short(i.description || i.command, 90);
  if (name === "Read") return `Czyta ${file(i.file_path)}`;
  if (name === "Edit" || name === "MultiEdit") return `Zmienia ${file(i.file_path)}`;
  if (name === "Write") return `Pisze ${file(i.file_path)}`;
  if (name === "Grep" || name === "Glob") return `Szuka: ${short(i.pattern, 60)}`;
  if (name === "WebSearch") return `Szuka w sieci: ${short(i.query, 60)}`;
  if (name === "WebFetch") return `Czyta ${short(String(i.url || "").replace(/^https?:\/\//, ""), 60)}`;
  if (name === "Skill") return `Skill ${i.skill || ""}`;
  if (name === "Agent" || name === "Task") return `Podagent: ${short(i.description, 70)}`;
  if (name === "AskUserQuestion") return "Pyta Jurka";
  if (/^mcp__Claude_Browser__/.test(name)) return `Przeglądarka: ${name.split("__").pop().replace(/_/g, " ")}`;
  if (/^mcp__computer-use__/.test(name)) return `Steruje Makiem: ${name.split("__").pop().replace(/_/g, " ")}`;
  if (/^mcp__obrazek__/.test(name)) return "Generuje obrazek";
  if (/^mcp__ccd_turn__update_plan/.test(name)) return "Aktualizuje plan";
  if (/^mcp__/.test(name)) return short(name.replace(/^mcp__/, "").replace(/__/g, " ").replace(/_/g, " "), 60);
  return name;
}

function codexLabel(name, args) {
  let a = args;
  if (typeof a === "string") {
    try {
      a = JSON.parse(a);
    } catch {}
  }
  const cmd = typeof a === "string" ? a : a?.cmd || a?.command || a?.code;
  if (/exec|shell|command/i.test(name)) return short(Array.isArray(cmd) ? cmd.join(" ") : cmd, 90) || "Terminal";
  if (/apply_patch|patch/i.test(name)) {
    const m = String(typeof a === "string" ? a : JSON.stringify(a)).match(/\*\*\* (?:Update|Add) File: ([^\n\\]+)/);
    return `Zmienia ${m ? file(m[1]) : "pliki"}`;
  }
  if (/web|search/i.test(name)) return `Szuka w sieci`;
  if (/js|repl/i.test(name)) return "Liczy w JavaScripcie";
  return short(name.replace(/_/g, " "), 60);
}

function repoRoot(dir) {
  let d = dir;
  for (let i = 0; i < 8 && d && d !== "/"; i++) {
    if (existsSync(join(d, ".git"))) return d;
    d = dirname(d);
  }
  return null;
}

function liveUrl(root) {
  if (!root) return null;
  try {
    const c = readFileSync(join(root, "CNAME"), "utf8").trim();
    if (c) return `https://${c}`;
  } catch {}
  for (const w of [join(root, "wrangler.toml"), join(root, "worker/wrangler.toml")]) {
    try {
      const m = readFileSync(w, "utf8").match(/^name\s*=\s*"([^"]+)"/m);
      if (m && w === join(root, "wrangler.toml")) return `https://${m[1]}.kalakasanyt.workers.dev`;
    } catch {}
  }
  try {
    const cfg = readFileSync(join(root, ".git/config"), "utf8");
    const m = cfg.match(/url = (?:https:\/\/github\.com\/|git@github\.com:)([^/\s]+)\/([^\s]+?)(?:\.git)?\s/);
    if (m) return existsSync(join(root, "index.html")) ? `https://${m[1].toLowerCase()}.github.io/${m[2]}/` : `https://github.com/${m[1]}/${m[2]}`;
  } catch {}
  return null;
}

function shipFrom(cmd, cwd) {
  const c = String(cmd || "");
  if (!/git\s+(commit|push)|wrangler\s+(pages\s+)?deploy|firebase\s+deploy|netlify\s+deploy/.test(c)) return [];
  let dir = cwd;
  const cd = c.match(/cd\s+(?:"([^"]+)"|'([^']+)'|(\S+))\s*(?:&&|;)/);
  if (cd) dir = resolve(cwd || H, (cd[1] || cd[2] || cd[3]).replace(/^~(?=\/|$)/, H));
  const root = repoRoot(dir) || dir;
  const proj = project(root) || basename(root || "");
  const out = [];
  if (/git\s+commit/.test(c)) {
    const m = c.match(/-m\s+(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|\$\(cat <<'?EOF'?\n([\s\S]*?)\n)/);
    out.push({ kind: "commit", project: proj, label: short((m && (m[1] || m[2] || m[3])) || "commit", 140).split("\\n")[0], url: liveUrl(root) });
  }
  if (/wrangler\s+(pages\s+)?deploy|firebase\s+deploy|netlify\s+deploy/.test(c) || (/git\s+push/.test(c) && root && (existsSync(join(root, "CNAME")) || existsSync(join(root, "index.html")))))
    out.push({ kind: "deploy", project: proj, label: `Deploy ${proj}`, url: liveUrl(root) });
  return out;
}

function day(ts) {
  if (new Date().toDateString() !== tokens.day) {
    tokens.day = new Date().toDateString();
    tokens.claude = 0;
    tokens.codex = 0;
  }
  return new Date(ts).toDateString() === tokens.day;
}

function claudeLine(d, path, fresh) {
  const sid = d.sessionId;
  if (!sid) return;
  if (d.type === "custom-title" || d.type === "agent-name") {
    sess("claude", sid).title = short(d.customTitle || d.agentName, 80);
    return;
  }
  if (!["assistant", "user"].includes(d.type)) return;
  const ts = Date.parse(d.timestamp) || Date.now();
  const s = sess("claude", sid, d.cwd);
  const helper = d.isSidechain && d.agentId ? `h:${d.agentId}` : null;
  if (d.type === "assistant") {
    const u = d.message?.usage;
    if (u && day(ts)) tokens.claude += (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0);
    if (!fresh(ts)) return;
    s.last = Math.max(s.last, ts);
    s.busy = true;
    for (const c of d.message?.content || []) {
      if (c.type !== "tool_use") continue;
      const label = claudeLabel(c.name, c.input);
      if (helper) {
        const h = s.helpers.get(helper) || { id: helper, label: "Podagent", last: ts };
        h.now = label;
        h.last = ts;
        s.helpers.set(helper, h);
      } else s.label = label;
      push({ ts, agent: "claude", kind: "tool", sid, project: s.project, label, ref: helper || c.name });
      if ((c.name === "Agent" || c.name === "Task") && !helper) {
        s.pendingHelpers ||= new Map();
        s.pendingHelpers.set(c.id, { label: short(c.input?.description, 70), ts });
        push({ ts, agent: "claude", kind: "helper+", sid, project: s.project, label: short(c.input?.description, 90), ref: c.id });
      }
      if (c.name === "Bash") for (const ship of shipFrom(c.input?.command, d.cwd)) pendingShip.set(c.id, { ...ship, ts, sid });
    }
    if (!helper && d.message?.stop_reason === "end_turn") {
      s.busy = false;
      const t = (d.message.content || []).filter((c) => c.type === "text").map((c) => c.text).join(" ");
      push({ ts, agent: "claude", kind: "idle", sid, project: s.project, label: short(t, 140) });
    }
    return;
  }
  const content = d.message?.content;
  if (!fresh(ts)) return;
  if (typeof content === "string" && !helper && !d.isMeta) {
    const t = content.replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, "").trim();
    if (!t || t.startsWith("Caveat:")) return;
    s.last = Math.max(s.last, ts);
    s.busy = true;
    s.prompt = short(t, 140);
    push({ ts, agent: "claude", kind: "prompt", sid, project: s.project, label: short(t, 140) });
    return;
  }
  for (const c of Array.isArray(content) ? content : []) {
    if (c.type !== "tool_result") continue;
    const ship = pendingShip.get(c.tool_use_id);
    if (ship) {
      pendingShip.delete(c.tool_use_id);
      if (!c.is_error) push({ ts, agent: "claude", ...ship, sid });
    }
    const hp = s.pendingHelpers?.get(c.tool_use_id);
    if (hp) {
      s.pendingHelpers.delete(c.tool_use_id);
      push({ ts, agent: "claude", kind: "helper-", sid, project: s.project, label: hp.label, ref: c.tool_use_id });
    }
  }
}

function codexLine(d, path, fresh) {
  const p = d.payload && typeof d.payload === "object" ? d.payload : {};
  const sid = basename(path).replace(/^rollout-[\dT-]+-/, "").replace(/\.jsonl$/, "");
  const ts = Date.parse(d.timestamp) || Date.now();
  const s = sess("codex", sid);
  if (d.type === "session_meta" || d.type === "turn_context") {
    if (p.cwd) {
      s.cwd = p.cwd;
      s.project = project(p.cwd);
    }
    return;
  }
  if (d.type === "event_msg" && p.type === "token_count") {
    const u = p.info?.last_token_usage;
    if (u && day(ts)) tokens.codex += (u.input_tokens || 0) - (u.cached_input_tokens || 0) + (u.output_tokens || 0);
    if (p.rate_limits) codexLimits = { ...p.rate_limits, at: ts };
    return;
  }
  if (!fresh(ts)) return;
  if (d.type === "event_msg" && p.type === "task_started") {
    s.busy = true;
    s.last = ts;
    push({ ts, agent: "codex", kind: "busy", sid, project: s.project, label: "Zaczyna" });
  } else if (d.type === "event_msg" && p.type === "task_complete") {
    s.busy = false;
    s.last = ts;
    push({ ts, agent: "codex", kind: "idle", sid, project: s.project, label: short(p.last_agent_message, 140) });
  } else if (d.type === "event_msg" && p.type === "user_message") {
    s.prompt = short(p.message, 140);
    push({ ts, agent: "codex", kind: "prompt", sid, project: s.project, label: s.prompt });
  } else if (d.type === "response_item" && (p.type === "function_call" || p.type === "custom_tool_call")) {
    const args = p.arguments ?? p.input;
    const label = codexLabel(p.name || "", args);
    s.label = label;
    s.last = ts;
    s.busy = true;
    push({ ts, agent: "codex", kind: "tool", sid, project: s.project, label, ref: p.name });
    const cmd = typeof args === "string" ? args : JSON.stringify(args || "");
    for (const ship of shipFrom(cmd.replace(/\\n/g, "\n").replace(/\\"/g, '"'), s.cwd)) push({ ts, agent: "codex", ...ship, sid });
  }
}

function recentFiles() {
  const now = Date.now();
  const out = [];
  const add = (f, kind) => {
    try {
      const m = statSync(f).mtimeMs;
      if (now - m < RECENT) out.push({ f, kind, m });
    } catch {}
  };
  for (const d of existsSync(CLAUDE_DIR) ? readdirSync(CLAUDE_DIR) : []) {
    const dir = join(CLAUDE_DIR, d);
    let names = [];
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    for (const n of names) {
      if (n.endsWith(".jsonl")) add(join(dir, n), "claude");
      else if (!n.includes(".")) {
        const sub = join(dir, n, "subagents");
        if (existsSync(sub)) for (const s of readdirSync(sub)) if (s.endsWith(".jsonl")) add(join(sub, s), "claude");
      }
    }
  }
  for (const back of [0, 1]) {
    const dt = new Date(now - back * 864e5);
    const dir = join(CODEX_DIR, String(dt.getFullYear()), String(dt.getMonth() + 1).padStart(2, "0"), String(dt.getDate()).padStart(2, "0"));
    if (existsSync(dir)) for (const n of readdirSync(dir)) if (n.endsWith(".jsonl")) add(join(dir, n), "codex");
  }
  return out;
}

function readNew(f, from) {
  const size = statSync(f).size;
  if (size < from) from = 0;
  if (size === from) return { text: "", end: from };
  const len = Math.min(size - from, 8 << 20);
  const buf = Buffer.alloc(len);
  const fd = openSync(f, "r");
  readSync(fd, buf, 0, len, from);
  closeSync(fd);
  const s = buf.toString("utf8");
  const cut = s.lastIndexOf("\n");
  if (cut < 0) return { text: "", end: from };
  return { text: s.slice(0, cut), end: from + Buffer.byteLength(s.slice(0, cut + 1)) };
}

function tail() {
  const since = Date.now() - 3 * 60e3;
  for (const { f, kind } of recentFiles()) {
    const known = f in st.off;
    let from = known ? st.off[f] : 0;
    if (!known) {
      const size = statSync(f).size;
      from = Math.max(0, size - (kind === "claude" ? 512 << 10 : 256 << 10));
    }
    let r;
    try {
      r = readNew(f, from);
    } catch {
      continue;
    }
    st.off[f] = r.end;
    if (!r.text) continue;
    const fresh = known ? () => true : (ts) => ts > since;
    for (const line of r.text.split("\n")) {
      if (!line || line.length > 4e6) continue;
      let d;
      try {
        d = JSON.parse(line);
      } catch {
        continue;
      }
      try {
        if (kind === "claude") claudeLine(d, f, fresh);
        else codexLine(d, f, fresh);
      } catch (e) {
        log("line", e.message);
      }
    }
  }
  for (const k of Object.keys(st.off)) if (!existsSync(k)) delete st.off[k];
}

async function flush() {
  if (!queue.length) return;
  const batch = queue.splice(0, 30);
  const r = await api("/h/ev", { method: "POST", body: { acts: batch } }).catch((e) => ({ ok: false, status: e.message }));
  if (!r.ok) {
    queue.unshift(...batch);
    log("ev", r.status);
  }
}

function cronNext(expr, from, count = 3) {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) return [];
  const parse = (s, lo, hi) => {
    const set = new Set();
    for (const part of s.split(",")) {
      const [r, step] = part.split("/");
      let [a, b] = r === "*" ? [lo, hi] : r.split("-").map(Number);
      if (b == null) b = step ? hi : a;
      for (let v = a; v <= b; v += +step || 1) set.add(v);
    }
    return set;
  };
  const [mi, ho, dm, mo, dw] = [parse(f[0], 0, 59), parse(f[1], 0, 23), parse(f[2], 1, 31), parse(f[3], 1, 12), parse(f[4], 0, 7)];
  if (dw.has(7)) dw.add(0);
  const out = [];
  const t = new Date(from);
  t.setSeconds(0, 0);
  t.setMinutes(t.getMinutes() + 1);
  for (let i = 0; i < 60 * 24 * 62 && out.length < count; i++) {
    const domOk = dm.has(t.getDate());
    const dowOk = dw.has(t.getDay());
    const dayOk = f[2] === "*" || f[4] === "*" ? domOk && dowOk : domOk || dowOk;
    if (mi.has(t.getMinutes()) && ho.has(t.getHours()) && mo.has(t.getMonth() + 1) && dayOk) out.push(t.getTime());
    t.setMinutes(t.getMinutes() + 1);
  }
  return out;
}

const NAMES = {
  "fun.gzowo.brainos.harvest": ["Nocne żniwa rozmów", "claude"],
  "fun.gzowo.brainos.collect": ["Kolektor statusu Brain OS", "mac"],
  "fun.gzowo.otto.ios.keeper": ["Odnawianie profilu Otto", "otto"],
  "fun.gzowo.helix.ios.keeper": ["Odnawianie profilu Helix", "mac"],
};

async function calendar() {
  const now = Date.now();
  const items = [];
  const listing = (await run("/bin/launchctl", ["list"])) || "";
  const exitOf = (label) => {
    const l = listing.split("\n").find((x) => x.endsWith(`\t${label}`));
    return l ? Number(l.split("\t")[1]) : null;
  };
  for (const n of existsSync(AGENTS_DIR) ? readdirSync(AGENTS_DIR) : []) {
    if (!/^(fun|com)\.gzowo\..+\.plist$/.test(n)) continue;
    const j = await run("/usr/bin/plutil", ["-convert", "json", "-o", "-", join(AGENTS_DIR, n)]);
    if (!j) continue;
    let p;
    try {
      p = JSON.parse(j);
    } catch {
      continue;
    }
    const label = p.Label || n.replace(/\.plist$/, "");
    const [title, agent] = NAMES[label] || [label.replace(/^(fun|com)\.gzowo\./, "").replace(/[.-]/g, " "), "mac"];
    let lastRun = null;
    for (const lf of [p.StandardOutPath, p.StandardErrorPath].filter(Boolean)) {
      try {
        lastRun = Math.max(lastRun || 0, statSync(lf).mtimeMs);
      } catch {}
    }
    if (p.StartCalendarInterval) {
      const list = Array.isArray(p.StartCalendarInterval) ? p.StartCalendarInterval : [p.StartCalendarInterval];
      const next = [];
      for (const c of list) {
        const expr = `${c.Minute ?? 0} ${c.Hour ?? "*"} ${c.Day ?? "*"} ${c.Month ?? "*"} ${c.Weekday ?? "*"}`;
        next.push(...cronNext(expr, now, 4));
      }
      next.sort((a, b) => a - b);
      items.push({ id: label, title, agent, kind: "launchd", when: list.map((c) => ({ h: c.Hour ?? null, m: c.Minute ?? 0, wd: c.Weekday ?? null, d: c.Day ?? null })), next: next.slice(0, 6), lastRun, exit: exitOf(label), movable: list.length === 1 && c0(list) });
    } else if (p.StartInterval) items.push({ id: label, title, agent, kind: "interval", every: p.StartInterval, lastRun, exit: exitOf(label), next: [] });
  }
  for (const a of existsSync(SCHED) ? readdirSync(SCHED) : []) {
    for (const b of readdirSync(join(SCHED, a)).filter((x) => !x.includes("."))) {
      const f = join(SCHED, a, b, "scheduled-tasks.json");
      if (!existsSync(f)) continue;
      try {
        for (const t of JSON.parse(readFileSync(f, "utf8")).scheduledTasks || []) {
          if (!t.enabled) continue;
          items.push({ id: `claude:${t.id}`, title: t.displayName || t.id, agent: "claude", kind: "cron", cron: t.cronExpression, next: cronNext(t.cronExpression, now, 4), lastRun: t.lastRunAt ? Date.parse(t.lastRunAt) : null, lastPlanned: t.lastScheduledFor ? Date.parse(t.lastScheduledFor) : null });
        }
      } catch {}
    }
  }
  return items;
}

function c0(list) {
  const c = list[0];
  return c.Hour != null && c.Day == null && c.Month == null;
}

async function ships() {
  const out = [];
  for (const root of ROOTS) {
    for (const n of existsSync(root) ? readdirSync(root) : []) {
      const dir = join(root, n);
      if (!existsSync(join(dir, ".git"))) continue;
      try {
        if (Date.now() - statSync(join(dir, ".git")).mtimeMs > 14 * 864e5) continue;
      } catch {}
      const l = await run("/usr/bin/git", ["-C", dir, "log", "-3", "--format=%H%x09%ct%x09%s"], { timeout: 8000 });
      if (!l) continue;
      const url = liveUrl(dir);
      for (const line of l.trim().split("\n")) {
        const [h, t, s] = line.split("\t");
        if (!h) continue;
        out.push({ project: n, sha: h.slice(0, 7), ts: +t * 1000, msg: short(s, 120), url, by: root.includes("ChatGPT") ? "codex" : "claude" });
      }
    }
  }
  return out.sort((a, b) => b.ts - a.ts).slice(0, 40);
}

let keysCache = { at: 0, v: null };
async function keys() {
  if (Date.now() - keysCache.at < 30 * 60e3) return keysCache.v;
  const out = await run(join(H, ".claude/brain/bin/keys"), ["list"], { timeout: 30000 });
  if (!out) return keysCache.v;
  const by = {};
  for (const line of out.split("\n")) {
    const m = line.match(/^([A-Z0-9]+)_\d+\s+\S+\s+(\S+)/);
    if (!m) continue;
    if (m[2].startsWith("?")) continue;
    const p = (by[m[1].toLowerCase()] ||= { ok: 0, all: 0 });
    p.all++;
    if (m[2] === "ok") p.ok++;
  }
  keysCache = { at: Date.now(), v: by };
  return by;
}

async function hpState() {
  const out = await run(join(H, ".claude/brain/bin/hp"), ["status"], { timeout: 25000 });
  if (out == null) return { online: false, note: "nie odpowiada" };
  return { online: !/nie odpowiada|wyłączony/i.test(out), note: short(out.split("\n")[0], 120) };
}

function sessionList() {
  const now = Date.now();
  const list = [];
  for (const s of sessions.values()) {
    if (now - s.last > RECENT) continue;
    const helpers = [...s.helpers.values()].filter((h) => now - h.last < 120e3);
    list.push({ agent: s.agent, sid: s.sid, title: s.title, project: s.project, last: s.last, label: s.label, busy: s.busy && now - s.last < 150e3, prompt: s.prompt, helpers: helpers.map((h) => ({ id: h.id, now: h.now, last: h.last })) });
  }
  for (const [k, s] of sessions) if (now - s.last > 6 * 3600e3) sessions.delete(k);
  return list.sort((a, b) => b.last - a.last);
}

const reelId = (p) => createHash("sha1").update(p).digest("hex").slice(0, 10);

let tokenCache = null;
const token = () => (tokenCache ||= createHmac("sha256", Buffer.from(readFileSync(join(HOME, "key"), "utf8").trim(), "hex")).update("brainos-tasks").digest("hex"));

async function upload(name, path, type, title) {
  const headers = { Authorization: `Bearer ${token()}`, "Content-Type": type, ...(title ? { "X-Title": encodeURIComponent(title) } : {}) };
  const res = await fetch(`${API}/h/media/${name}`, { method: "PUT", headers, body: readFileSync(path), signal: AbortSignal.timeout(180000) }).catch(() => null);
  return !!res?.ok;
}

async function music() {
  const dir = join(HOME, "music");
  const list = join(dir, "list.txt");
  if (!existsSync(list)) return;
  st.music ||= {};
  for (const line of readFileSync(list, "utf8").split("\n")) {
    const [slug, title] = line.split("|");
    const f = join(dir, `${slug}.mp3`);
    if (!slug || !existsSync(f) || st.music[slug] === statSync(f).size || statSync(f).size > 24 << 20) continue;
    if (await upload(`music-${slug}.mp3`, f, "audio/mpeg", title)) {
      st.music[slug] = statSync(f).size;
      save();
    }
  }
}

async function thumbAndPreview(path, id, withPreview) {
  if (!FFMPEG) return {};
  const dir = mkdtempSync(join(tmpdir(), "hall-"));
  const out = {};
  try {
    const jpg = join(dir, "t.jpg");
    await run("/usr/bin/nice", ["-n", "15", FFMPEG, "-v", "error", "-ss", "1.2", "-i", path, "-frames:v", "1", "-vf", "scale=270:-2", "-q:v", "4", jpg], { timeout: 60000 });
    if (existsSync(jpg) && (await upload(`thumb-${id}.jpg`, jpg, "image/jpeg"))) out.thumb = `thumb-${id}.jpg`;
    if (withPreview) {
      const mp4 = join(dir, "p.mp4");
      await run("/usr/bin/nice", ["-n", "15", FFMPEG, "-v", "error", "-i", path, "-vf", "scale=540:-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-threads", "2", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", mp4], { timeout: 600000 });
      if (existsSync(mp4) && statSync(mp4).size < 24 << 20 && (await upload(`prev-${id}.mp4`, mp4, "video/mp4"))) out.preview = `prev-${id}.mp4`;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return out;
}

async function reels() {
  if (!existsSync(REELS)) return;
  let previewBudget = 1;
  for (const proj of readdirSync(REELS)) {
    const dir = join(REELS, proj, "Rolki");
    if (!existsSync(dir)) continue;
    for (const n of readdirSync(dir).filter((x) => /\.(mp4|mov)$/i.test(x))) {
      const path = join(dir, n);
      const id = reelId(path);
      const known = st.reels[id];
      if (!known) {
        const media = await thumbAndPreview(path, id, false);
        const r = await api("/h/reel", { method: "POST", body: { id, title: n.replace(/\.(mp4|mov)$/i, ""), project: proj, stage: "publikacja", file: path, ...media, by: "claude" } });
        if (r.ok) st.reels[id] = { path, thumb: !!media.thumb };
        save();
      } else if (!st.previews[id] && previewBudget > 0) {
        previewBudget--;
        const media = await thumbAndPreview(path, id, true);
        if (media.preview) {
          await api("/h/reel", { method: "POST", body: { id, ...media } });
          st.previews[id] = true;
          save();
        }
      }
    }
  }
}

let slowAt = 0;
let midAt = 0;
let snapCache = {};
async function snapshot(force) {
  const now = Date.now();
  if (!force && now - midAt < 30e3) return;
  midAt = now;
  const snap = { ...snapCache, sessions: sessionList(), limits: { tokens: { claude: tokens.claude, codex: tokens.codex, day: tokens.day }, codex: codexLimits, keys: await keys() }, mac: { host: hostname(), load: loadavg()[0], at: now } };
  if (force || now - slowAt > 5 * 60e3) {
    slowAt = now;
    const [cal, sh, hp] = await Promise.all([calendar(), ships(), hpState()]);
    snapCache = { calendar: cal, ships: sh, hp };
    Object.assign(snap, snapCache);
    if (!ONCE) reels().then(music).catch((e) => log("media", e.message));
    else if (process.argv.includes("--media")) await reels().then(music);
  }
  const r = await api("/h/ev", { method: "POST", body: { acts: [], snap } }).catch(() => ({ ok: false }));
  if (!r.ok) log("snap", r.status);
}

async function primeTokens() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  for (const { f, kind } of recentFilesSince(start.getTime())) {
    try {
      const text = readFileSync(f, "utf8");
      for (const line of text.split("\n")) {
        if (!line.includes(kind === "claude" ? '"usage"' : "token_count")) continue;
        let d;
        try {
          d = JSON.parse(line);
        } catch {
          continue;
        }
        const ts = Date.parse(d.timestamp) || 0;
        if (ts < start.getTime()) continue;
        if (kind === "claude" && d.type === "assistant" && d.message?.usage) {
          const u = d.message.usage;
          tokens.claude += (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_creation_input_tokens || 0);
        }
        if (kind === "codex" && d.payload?.type === "token_count") {
          const u = d.payload.info?.last_token_usage;
          if (u) tokens.codex += (u.input_tokens || 0) - (u.cached_input_tokens || 0) + (u.output_tokens || 0);
          if (d.payload.rate_limits) codexLimits = { ...d.payload.rate_limits, at: ts };
        }
      }
    } catch {}
  }
}

function recentFilesSince(t) {
  const keep = [];
  const now = Date.now();
  const add = (f, kind) => {
    try {
      if (statSync(f).mtimeMs >= t) keep.push({ f, kind });
    } catch {}
  };
  for (const d of existsSync(CLAUDE_DIR) ? readdirSync(CLAUDE_DIR) : []) {
    try {
      for (const n of readdirSync(join(CLAUDE_DIR, d))) {
        if (n.endsWith(".jsonl")) add(join(CLAUDE_DIR, d, n), "claude");
        else if (!n.includes(".") && existsSync(join(CLAUDE_DIR, d, n, "subagents"))) for (const s of readdirSync(join(CLAUDE_DIR, d, n, "subagents"))) add(join(CLAUDE_DIR, d, n, "subagents", s), "claude");
      }
    } catch {}
  }
  for (const back of [0, 1]) {
    const dt = new Date(now - back * 864e5);
    const dir = join(CODEX_DIR, String(dt.getFullYear()), String(dt.getMonth() + 1).padStart(2, "0"), String(dt.getDate()).padStart(2, "0"));
    if (existsSync(dir)) for (const n of readdirSync(dir)) add(join(dir, n), "codex");
  }
  return keep;
}

log("start", ONCE ? "once" : "loop");
await primeTokens();
tail();
if (ONCE) {
  await flush();
  await snapshot(true);
  await reels();
  while (queue.length) await flush();
  save();
  console.log(JSON.stringify({ sessions: sessionList().length, tokens, calendar: snapCache.calendar?.length, ships: snapCache.ships?.length }, null, 1));
  process.exit(0);
}
let saveAt = 0;
for (;;) {
  try {
    tail();
    await flush();
    await snapshot(false);
    if (Date.now() - saveAt > 10e3) {
      saveAt = Date.now();
      save();
    }
  } catch (e) {
    log("tick", e.message);
  }
  await new Promise((r) => setTimeout(r, TICK));
}
