// Gzowo Labs hall in the Worker: the live activity stream of Jurek's agents, the Mac snapshot (sessions, calendar, limits, machines, ships), the reel line with Jurek's review, private media in KV and the WebSocket that pushes it all to the 3D hall in Brain OS.
import { DurableObject } from "cloudflare:workers";
import { json, text, te, hex, same, authed, readJSON, rid, seal, unseal } from "./util.js";
import { petiteState } from "./petite.js";

const AGENTS = ["claude", "codex", "houston", "mausbot", "link", "otto", "jurek", "mac", "system"];
const KINDS = ["tool", "think", "prompt", "reply", "idle", "busy", "helper+", "helper-", "commit", "deploy", "task", "task-taken", "task-done", "task-needs", "task-failed", "mail-in", "mail-out", "lesson", "cal", "error", "reel"];
const STAGES = ["pomysl", "material", "montaz", "review", "odbior", "publikacja"];
const KEEP = 14 * 864e5;
const MEDIA_MAX = 24 * 1024 * 1024;

export class Hall extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/ws") {
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (url.pathname === "/push") {
      const j = await req.json();
      if (j.snap) await this.ctx.storage.put("snap", { ...j.snap, at: Date.now() });
      const msg = JSON.stringify({ t: "push", acts: j.acts || [], ...(j.snap ? { snap: { ...j.snap, at: Date.now() } } : {}), ...(j.reel ? { reel: j.reel } : {}), ...(j.sched ? { sched: j.sched } : {}) });
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(msg);
        } catch {}
      }
      return new Response("ok");
    }
    if (url.pathname === "/snap") return Response.json((await this.ctx.storage.get("snap")) || {});
    return new Response("not found", { status: 404 });
  }

  async webSocketMessage() {}

  async webSocketClose(ws, code, reason) {
    try {
      ws.close(code, reason);
    } catch {}
  }
}

const hall = (env) => env.HALL.get(env.HALL.idFromName("gzowo-labs"));
const clip = (s, n) => (s == null ? null : String(s).replace(/\s+/g, " ").trim().slice(0, n) || null);

async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, te.encode(msg)));
}

function cleanAct(a, now) {
  if (!a || !AGENTS.includes(a.agent) || !KINDS.includes(a.kind)) return null;
  const ts = Number(a.ts) || now;
  return { ts: Math.min(now + 5000, Math.max(now - 7 * 864e5, ts)), agent: a.agent, kind: a.kind, sid: clip(a.sid, 64), project: clip(a.project, 80), label: clip(a.label, 200), ref: clip(a.ref, 120), url: /^https?:\/\//.test(a.url || "") ? clip(a.url, 300) : null };
}

export async function hallEmit(env, acts, extra = {}) {
  const now = Date.now();
  const list = (acts || []).map((a) => cleanAct(a, now)).filter(Boolean).slice(0, 30);
  if (list.length) {
    const stmts = list.map((a) => env.DB.prepare("INSERT INTO acts (ts, agent, kind, sid, project, label, ref, url) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").bind(a.ts, a.agent, a.kind, a.sid, a.project, a.label, a.ref, a.url));
    if (Math.random() < 0.02) stmts.push(env.DB.prepare("DELETE FROM acts WHERE ts < ?1").bind(now - KEEP));
    await env.DB.batch(stmts);
  }
  if (list.length || extra.snap || extra.reel || extra.sched) await hall(env).fetch("https://hall/push", { method: "POST", body: JSON.stringify({ acts: list, ...extra }) });
  return list.length;
}

const reelRow = (r) => (r ? { id: r.id, title: r.title, project: r.project, stage: r.stage, updated: r.updated, ...(r.info ? JSON.parse(r.info) : {}) } : null);

const EDITORS = ["claude", "codex"];
const REPS = ["once", "daily", "weekdays", "weekly"];
const tzf = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" });

function zparts(ts) {
  const o = {};
  for (const p of tzf.formatToParts(new Date(ts))) if (p.type !== "literal") o[p.type] = +p.value;
  return o;
}

function zts(y, mo, d, h, mi) {
  const want = Date.UTC(y, mo - 1, d, h, mi);
  let ts = want;
  for (let k = 0; k < 3; k++) {
    const p = zparts(ts);
    ts += want - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return ts;
}

function runs(e, after, n) {
  const out = [];
  if (e.rep === "once") {
    const [y, mo, d] = String(e.day || "").split("-").map(Number);
    if (y) {
      const ts = zts(y, mo, d, e.hour, e.minute);
      if (ts > after) out.push(ts);
    }
    return out;
  }
  const p = zparts(after);
  for (let i = 0; i < 40 && out.length < n; i++) {
    const b = new Date(Date.UTC(p.year, p.month - 1, p.day + i));
    const wd = b.getUTCDay();
    if (e.rep === "weekdays" && (wd === 0 || wd === 6)) continue;
    if (e.rep === "weekly" && wd !== e.wday) continue;
    const ts = zts(b.getUTCFullYear(), b.getUTCMonth() + 1, b.getUTCDate(), e.hour, e.minute);
    if (ts > after) out.push(ts);
  }
  return out;
}

async function schedList(env) {
  const rows = (await env.DB.prepare("SELECT * FROM sched ORDER BY created LIMIT 100").all()).results;
  const now = Date.now();
  return Promise.all(rows.map(async (r) => ({ id: r.id, agent: r.agent, text: (await unseal(env, r.body))?.text || "", hour: r.hour, minute: r.minute, rep: r.rep, wday: r.wday, day: r.day, active: !!r.active, next: r.active ? runs(r, now, 8) : [], last: r.last, lastTask: r.last_task })));
}
const SKILL = "~/.claude/skills/createanimation/SKILL.md";
const BOS = "~/.claude/brain/bin/brainos";

async function upsertReel(env, j) {
  const now = Date.now();
  const id = /^[a-z0-9-]{4,64}$/.test(j.id || "") ? j.id : rid(6);
  const cur = reelRow(await env.DB.prepare("SELECT * FROM reels WHERE id = ?1").bind(id).first());
  const stage = STAGES.includes(j.stage) ? j.stage : cur?.stage || "pomysl";
  const info = { ...(cur ? { file: cur.file, thumb: cur.thumb, preview: cur.preview, feedback: cur.feedback, idea: cur.idea, song: cur.song, worker: cur.worker, note: cur.note, task: cur.task } : {}) };
  for (const k of ["file", "thumb", "preview", "idea", "song", "worker", "note", "task"]) if (j[k] != null) info[k] = clip(j[k], 600);
  if (j.feedback) info.feedback = [...(info.feedback || []), { ts: now, text: clip(j.feedback, 600) }].slice(-20);
  const title = clip(j.title, 140) || cur?.title || "Nowa rolka";
  const project = clip(j.project, 80) || cur?.project || null;
  await env.DB.prepare("INSERT INTO reels (id, title, project, stage, updated, info) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(id) DO UPDATE SET title = excluded.title, project = excluded.project, stage = excluded.stage, updated = excluded.updated, info = excluded.info")
    .bind(id, title, project, stage, now, JSON.stringify(info))
    .run();
  const reel = { id, title, project, stage, updated: now, ...info };
  const moved = !cur || cur.stage !== stage;
  await hallEmit(env, moved ? [{ agent: j.by || info.worker || "claude", kind: "reel", ref: id, label: `${title}: ${stage}`, project }] : [], { reel });
  return reel;
}

const ok = (req, env) => authed(req, env);

export async function hallRoute(req, env, ctx, url, { newTask }) {
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[1] === "ws") {
    if (req.headers.get("Upgrade") !== "websocket") return text("upgrade", 426);
    const [ts, sig] = String(url.searchParams.get("k") || "").split(".");
    if (!env.TASK_TOKEN || !ts || Math.abs(Date.now() - Number(ts)) > 120000 || !same(sig || "", await hmac(env.TASK_TOKEN, `hall:${ts}`))) return text("no", 401);
    return hall(env).fetch(new Request("https://hall/ws", req));
  }
  if (!ok(req, env)) return text("no", 401);
  const now = Date.now();

  if (req.method === "GET" && parts[1] === "ticket") {
    const ts = String(now);
    return json({ k: `${ts}.${await hmac(env.TASK_TOKEN, `hall:${ts}`)}` });
  }
  if (req.method === "GET" && parts[1] === "state") {
    const [snap, acts, reels, link, sched] = await Promise.all([
      hall(env).fetch("https://hall/snap").then((r) => r.json()),
      env.DB.prepare("SELECT * FROM acts WHERE ts > ?1 ORDER BY id DESC LIMIT 500").bind(now - 6 * 3600e3).all(),
      env.DB.prepare("SELECT * FROM reels ORDER BY updated DESC LIMIT 60").all(),
      petiteState(env),
      schedList(env),
    ]);
    return json({ now, snap, acts: acts.results.reverse(), reels: reels.results.map(reelRow), sched, link: { online: !!link.online, hello: link.hello || null } });
  }
  if (req.method === "GET" && parts[1] === "acts") {
    const from = Math.max(0, Number(url.searchParams.get("from")) || now - 864e5);
    const to = Number(url.searchParams.get("to")) || now;
    const rows = (await env.DB.prepare("SELECT * FROM acts WHERE ts >= ?1 AND ts <= ?2 ORDER BY id LIMIT 4000").bind(from, to).all()).results;
    return json({ now, acts: rows });
  }
  if (req.method === "POST" && parts[1] === "ev") {
    const j = await readJSON(req, 262144);
    if (!j) return text("bad json", 400);
    const n = await hallEmit(env, j.acts, j.snap && typeof j.snap === "object" ? { snap: j.snap } : {});
    return json({ ok: true, n });
  }
  if (req.method === "POST" && parts[1] === "reel" && parts.length === 2) {
    const j = await readJSON(req);
    if (!j) return text("bad json", 400);
    return json({ ok: true, reel: await upsertReel(env, j) });
  }
  if (req.method === "POST" && parts[1] === "reel" && parts[3] === "review") {
    const j = (await readJSON(req)) || {};
    const cur = reelRow(await env.DB.prepare("SELECT * FROM reels WHERE id = ?1").bind(parts[2]).first());
    if (!cur) return text("no reel", 404);
    if (j.action === "approve") {
      const reel = await upsertReel(env, { id: cur.id, stage: "odbior", by: "jurek" });
      if (cur.file) await newTask(env, ctx, { node: `rolka:${cur.id}`, agents: ["mac"], src: "jurek", text: `Odbiór rolki „${cur.title}”`, ctx: { name: cur.title, domain: "Rolki" }, action: { type: "reel-approve", id: cur.id, file: cur.file, title: cur.title } });
      return json({ ok: true, reel });
    }
    if (j.action === "feedback" && String(j.text || "").trim()) {
      const body = String(j.text).trim().slice(0, 1500);
      const who = EDITORS.includes(j.agent) ? j.agent : cur.worker || "claude";
      const task = await newTask(env, ctx, {
        node: `rolka:${cur.id}`,
        agents: [who],
        src: "jurek",
        text: `Poprawka rolki „${cur.title}”${cur.project ? ` (projekt ${cur.project})` : ""}: ${body}\n\nPlik: ${cur.file || "nieznany"}. Zrób poprawioną wersję według skilla createanimation (${SKILL}) i zgłoś ją komendą: ${BOS} rolka ${cur.id} review --plik <nowy plik>. Gdyby trzeba było o coś zapytać, odpowiedź zacznij od „PYTANIE:”, Jurek odpowie w karcie rolki.`,
        ctx: { name: cur.title, domain: "Rolki" },
      });
      const reel = await upsertReel(env, { id: cur.id, stage: "montaz", feedback: body, task, worker: who, by: "jurek" });
      return json({ ok: true, reel, task });
    }
    return text("action", 400);
  }
  if (req.method === "POST" && parts[1] === "idea") {
    const j = (await readJSON(req)) || {};
    const idea = String(j.text || "").trim().slice(0, 1500);
    if (!idea) return text("text", 400);
    const id = rid(6);
    const who = EDITORS.includes(j.agent) ? j.agent : "claude";
    const task = await newTask(env, ctx, {
      node: `rolka:${id}`,
      agents: [who],
      src: "jurek",
      text: `Nowa rolka z linii filmów w hali Gzowo Labs. Pomysł Jurka: ${idea}\n\nZrób ją według skilla createanimation (${SKILL}). Jedyne pytanie skilla, wybór piosenki, zadaj odpowiedzią zaczynającą się od „PYTANIE:” z 5 propozycjami (wykonawca, tytuł, czemu pasuje). Jurek odpowie w karcie rolki, wtedy pobierz wybraną i rób dalej. Postęp zgłaszaj: ${BOS} rolka ${id} material (muzyka i nagrania), ${BOS} rolka ${id} montaz, a gotową wersję do oceny: ${BOS} rolka ${id} review --plik <plik mp4> --tytul "<tytuł>" --projekt <projekt>. Nie publikuj sam, Jurek ocenia rolkę w hali.`,
      ctx: { name: "Nowa rolka", domain: "Rolki" },
    });
    const reel = await upsertReel(env, { id, title: clip(j.title, 140) || idea.slice(0, 60), stage: "pomysl", idea, task, worker: who, by: "jurek" });
    return json({ ok: true, reel, task });
  }
  if (parts[1] === "sched") {
    if (req.method === "GET" && !parts[2]) return json({ sched: await schedList(env) });
    if (req.method === "POST" && parts[2] === "tick") {
      const due = (await env.DB.prepare("SELECT * FROM sched WHERE active = 1 AND next IS NOT NULL AND next <= ?1 LIMIT 10").bind(now).all()).results;
      const fired = [];
      for (const r of due) {
        const nx = r.rep === "once" ? null : (runs(r, now, 1)[0] ?? null);
        const upd = await env.DB.prepare("UPDATE sched SET next = ?1, active = ?2, last = ?3, updated = ?3 WHERE id = ?4 AND next = ?5").bind(nx, nx ? 1 : 0, now, r.id, r.next).run();
        if (!upd.meta?.changes) continue;
        const b = (await unseal(env, r.body)) || {};
        const task = await newTask(env, ctx, { node: `kal:${r.id}`, agents: [r.agent], src: "jurek", text: b.text || "", ctx: { name: "Kalendarz agentów", domain: "Hala" } });
        await env.DB.prepare("UPDATE sched SET last_task = ?1 WHERE id = ?2").bind(task, r.id).run();
        fired.push({ agent: r.agent, kind: "cal", label: `Z kalendarza: ${String(b.text || "").slice(0, 60)}` });
      }
      if (fired.length) await hallEmit(env, fired, { sched: await schedList(env) });
      return json({ ok: true, fired: fired.length });
    }
    if (req.method === "POST" && parts[2] && parts[3] === "delete") {
      await env.DB.prepare("DELETE FROM sched WHERE id = ?1").bind(parts[2]).run();
      const sched = await schedList(env);
      await hallEmit(env, [], { sched });
      return json({ ok: true, sched });
    }
    if (req.method === "POST" && !parts[2]) {
      const j = (await readJSON(req)) || {};
      const body = String(j.text || "").trim().slice(0, 1500);
      const e = { agent: EDITORS.includes(j.agent) ? j.agent : null, hour: Number(j.hour), minute: Number(j.minute), rep: REPS.includes(j.rep) ? j.rep : null, wday: j.rep === "weekly" ? Number(j.wday) : null, day: j.rep === "once" ? String(j.day || "") : null };
      if (!body || !e.agent || !e.rep || !Number.isInteger(e.hour) || e.hour < 0 || e.hour > 23 || !Number.isInteger(e.minute) || e.minute < 0 || e.minute > 59 || (e.rep === "weekly" && !(e.wday >= 0 && e.wday <= 6)) || (e.rep === "once" && !/^\d{4}-\d{2}-\d{2}$/.test(e.day))) return text("shape", 400);
      const nx = runs(e, now, 1)[0] ?? null;
      if (!nx) return text("past", 400);
      const id = /^[a-f0-9]{8,16}$/.test(j.id || "") ? j.id : rid(6);
      await env.DB.prepare("INSERT INTO sched (id, agent, body, hour, minute, rep, wday, day, next, active, created, updated) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10, ?10) ON CONFLICT(id) DO UPDATE SET agent = excluded.agent, body = excluded.body, hour = excluded.hour, minute = excluded.minute, rep = excluded.rep, wday = excluded.wday, day = excluded.day, next = excluded.next, active = 1, updated = excluded.updated")
        .bind(id, e.agent, await seal(env, { text: body }), e.hour, e.minute, e.rep, e.wday, e.day, nx, now)
        .run();
      const sched = await schedList(env);
      await hallEmit(env, [{ agent: e.agent, kind: "cal", label: `Nowe w kalendarzu: ${body.slice(0, 60)}` }], { sched });
      return json({ ok: true, id, sched });
    }
    return text("sched", 400);
  }
  if (req.method === "POST" && parts[1] === "cal" && parts[2] === "move") {
    const j = (await readJSON(req)) || {};
    if (!/^[\w.-]{3,120}$/.test(j.id || "") || !(j.hour >= 0 && j.hour < 24) || !(j.minute >= 0 && j.minute < 60)) return text("shape", 400);
    const task = await newTask(env, ctx, { node: "hala:kalendarz", agents: ["mac"], src: "jurek", text: `Przestaw ${j.title || j.id} na ${String(j.hour).padStart(2, "0")}:${String(j.minute).padStart(2, "0")}`, ctx: { name: "Kalendarz agentów", domain: "Hala" }, action: { type: "reschedule", id: j.id, hour: +j.hour, minute: +j.minute, ...(j.weekday != null ? { weekday: +j.weekday } : {}) } });
    await hallEmit(env, [{ agent: "jurek", kind: "cal", ref: j.id, label: `Przestawione: ${j.title || j.id}` }]);
    return json({ ok: true, task });
  }
  if (parts[1] === "media" && parts[2]) {
    const name = parts.slice(2).join("/");
    if (!/^[\w.-]{1,120}(\/[\w.-]{1,120})?$/.test(name)) return text("name", 400);
    if (req.method === "PUT") {
      const buf = await req.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > MEDIA_MAX) return text("size", 413);
      await env.STATUS.put(`m:${name}`, buf, { metadata: { type: req.headers.get("Content-Type") || "application/octet-stream", size: buf.byteLength, at: now, ...(req.headers.get("X-Title") ? { title: decodeURIComponent(req.headers.get("X-Title")).slice(0, 80) } : {}) } });
      return json({ ok: true, size: buf.byteLength });
    }
    if (req.method === "GET") {
      const r = await env.STATUS.getWithMetadata(`m:${name}`, { type: "stream" });
      if (!r.value) return text("no media", 404);
      return new Response(r.value, { headers: { "Content-Type": r.metadata?.type || "application/octet-stream", "Cache-Control": "private, max-age=86400", "Access-Control-Allow-Origin": "*" } });
    }
  }
  if (req.method === "GET" && parts[1] === "medialist") {
    const list = await env.STATUS.list({ prefix: "m:" });
    return json({ media: list.keys.map((k) => ({ name: k.name.slice(2), ...(k.metadata || {}) })) });
  }
  return text("not found", 404);
}
