// Brain OS relay: encrypted live status from the Mac, the shared request queue for Jurek's agents (page, Claude on the Mac, Houston over MCP), Jurek's shared brain with lessons, the brain chat, Gzowo Link on MacPetite, and an OAuth-protected MCP endpoint with MCP Events wake-ups for ChatGPT dots.
import { CORS, JSONH, te, json, text, b64e, b64d, b64url, rid, sha, fail, same, authed, readJSON, seal, unseal, sealedShape, setMeta, getMeta } from "./util.js";
import { brainRoute, lessonsRoute, search, readFile, agentContext, addLesson, KINDS } from "./brain.js";
import { chatRoute } from "./chat.js";
import { Petite, linkRoute, linkTool, LINK_TOOLS, petite, petiteState } from "./petite.js";
import { Hall, hallRoute, hallEmit } from "./hall.js";

export { Petite, Hall };

const AGENTS = ["claude", "houston", "mac", "codex"];
const WHO = { jurek: "Jurek", claude: "Claude", houston: "Houston", mac: "Mac", codex: "Codex", system: "System" };
const STATUS_PL = { new: "nowe", taken: "w toku", followup: "Jurek odpisał", needs: "czeka na Jurka", done: "zrobione", failed: "nie wyszło", cancelled: "anulowane" };
const STALE = 20 * 60 * 1000;
const VERSIONS = ["2025-03-26", "2025-06-18", "2025-11-25", "2026-07-28"];

async function touch(env, k, v) {
  await env.DB.prepare("INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v WHERE excluded.v - meta.v > 60000").bind(k, v).run();
}

async function attachEvents(env, tasks) {
  if (!tasks.length) return tasks;
  const ph = tasks.map((_, i) => `?${i + 1}`).join(",");
  const evs = (await env.DB.prepare(`SELECT id, task, ts, who, kind, body FROM events WHERE task IN (${ph}) ORDER BY id`).bind(...tasks.map((t) => t.id)).all()).results;
  const by = new Map(tasks.map((t) => [t.id, (t.events = [])]));
  for (const e of evs) by.get(e.task)?.push(e);
  return tasks;
}

const OPEN_SQL = "SELECT * FROM tasks WHERE (status = 'new' AND instr(',' || agents || ',', ',' || ?1 || ',') > 0) OR (agent = ?1 AND (status = 'followup' OR (status = 'taken' AND updated < ?2))) ORDER BY created LIMIT 10";

async function openFor(env, agent) {
  return attachEvents(env, (await env.DB.prepare(OPEN_SQL).bind(agent, Date.now() - STALE).all()).results);
}

async function claim(env, id, agent) {
  if (!AGENTS.includes(agent)) return false;
  const now = Date.now();
  const r = await env.DB.prepare(
    "UPDATE tasks SET status = 'taken', agent = ?1, updated = ?3 WHERE id = ?2 AND ((status = 'new' AND instr(',' || agents || ',', ',' || ?1 || ',') > 0) OR (agent = ?1 AND (status = 'followup' OR (status = 'taken' AND updated < ?4))))"
  )
    .bind(agent, id, now, now - STALE)
    .run();
  return r.meta.changes === 1;
}

async function createTask(env, ctx, t) {
  if (!/^[a-z0-9]{8,32}$/.test(t.id || "")) return { error: "id" };
  if (!/^[a-z0-9:_-]{1,48}$/.test(t.node || "")) return { error: "node" };
  const agents = Array.isArray(t.agents) ? [...new Set(t.agents)].filter((a) => AGENTS.includes(a)) : [];
  if (!agents.length) return { error: "agents" };
  if (!["jurek", "claude", "houston"].includes(t.src)) return { error: "src" };
  if (!sealedShape(t.body)) return { error: "body" };
  const now = Date.now();
  const r = await env.DB.prepare("INSERT OR IGNORE INTO tasks (id, node, agents, status, agent, src, created, updated, body) VALUES (?1, ?2, ?3, 'new', NULL, ?4, ?5, ?5, ?6)")
    .bind(t.id, t.node, agents.join(","), t.src, now, t.body)
    .run();
  if (r.meta.changes !== 1) return { error: "exists" };
  if (agents.includes("houston")) ctx.waitUntil(wake(env, t.id));
  ctx.waitUntil(hallEmit(env, [{ agent: t.src, kind: "task", ref: t.id, label: t.node, project: agents.join(",") }]).catch(() => {}));
  return { ok: true, id: t.id, created: now };
}

async function addEvent(env, ctx, id, j) {
  const task = await env.DB.prepare("SELECT * FROM tasks WHERE id = ?1").bind(id).first();
  if (!task) return { error: "no task", code: 404 };
  const who = j.who;
  const kind = j.kind;
  if (!WHO[who] || !["progress", "answer", "question", "reply", "error", "cancel"].includes(kind)) return { error: "shape" };
  if (kind !== "cancel" && !sealedShape(j.body)) return { error: "body" };
  let status = task.status;
  if (who === "jurek") {
    if (kind === "cancel") {
      if (task.status !== "new") return { error: "taken", code: 409 };
      status = "cancelled";
    } else if (kind === "reply") {
      if (task.agent && ["needs", "done", "failed"].includes(task.status)) status = "followup";
    } else return { error: "kind" };
  } else {
    if (task.agent !== who) return { error: "not yours", code: 409 };
    if (j.status) {
      if (!["taken", "needs", "done", "failed"].includes(j.status)) return { error: "status" };
      status = j.status;
    }
  }
  const now = Date.now();
  const stmts = [env.DB.prepare("UPDATE tasks SET status = ?1, updated = ?2 WHERE id = ?3").bind(status, now, id)];
  if (kind !== "cancel") stmts.push(env.DB.prepare("INSERT INTO events (task, ts, who, kind, body) VALUES (?1, ?2, ?3, ?4, ?5)").bind(id, now, who, kind, j.body));
  await env.DB.batch(stmts);
  if (status === "followup" && task.agent === "houston") ctx.waitUntil(wake(env, id));
  if (status !== task.status && ["taken", "done", "needs", "failed"].includes(status) && who !== "jurek") ctx.waitUntil(hallEmit(env, [{ agent: who, kind: `task-${status}`, ref: id, label: task.node }]).catch(() => {}));
  return { ok: true, status };
}

async function tasksRoute(req, env, ctx, url) {
  if (!authed(req, env)) return text("no", 401);
  const parts = url.pathname.split("/").filter(Boolean);
  const now = Date.now();
  if (req.method === "GET" && parts.length === 1) {
    const since = Math.max(0, Number(url.searchParams.get("since")) || 0);
    const tasks = (await env.DB.prepare("SELECT * FROM tasks WHERE updated > ?1 ORDER BY updated DESC LIMIT 80").bind(since).all()).results;
    await attachEvents(env, tasks);
    const seen = Object.fromEntries((await env.DB.prepare("SELECT k, v FROM meta WHERE k LIKE 'seen:%'").all()).results.map((r) => [r.k.slice(5), r.v]));
    return json({ now, tasks, seen });
  }
  if (req.method === "GET" && parts[1] === "open" && parts.length === 2) {
    const list = String(url.searchParams.get("agent") || "").split(",").filter((a) => AGENTS.includes(a));
    if (!list.length) return text("agent", 400);
    const tasks = [];
    for (const agent of list) {
      await touch(env, `seen:${agent}`, now);
      for (const t of await openFor(env, agent)) if (!tasks.some((x) => x.id === t.id)) tasks.push(t);
    }
    return json({ now, tasks });
  }
  if (req.method === "GET" && parts.length === 2) {
    const t = await env.DB.prepare("SELECT * FROM tasks WHERE id = ?1").bind(parts[1]).first();
    if (!t) return text("no task", 404);
    await attachEvents(env, [t]);
    return json({ now, task: t });
  }
  if (req.method === "POST" && parts.length === 1) {
    const j = await readJSON(req);
    if (!j) return text("bad json", 400);
    const r = await createTask(env, ctx, { id: j.id, node: j.node, agents: j.agents, src: j.src || "jurek", body: j.body });
    return r.error ? text(r.error, 400) : json(r);
  }
  if (req.method === "POST" && parts.length === 3) {
    const j = (await readJSON(req)) || {};
    if (parts[2] === "claim") return (await claim(env, parts[1], j.agent)) ? json({ ok: true }) : json({ ok: false }, 409);
    if (parts[2] === "ev") {
      const r = await addEvent(env, ctx, parts[1], j);
      return r.error ? text(r.error, r.code || 400) : json(r);
    }
  }
  return text("not found", 404);
}

async function sign(secret, id, ts, body) {
  const k = await crypto.subtle.importKey("raw", b64d(secret.slice(6)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return "v1," + b64e(new Uint8Array(await crypto.subtle.sign("HMAC", k, te.encode(`${id}.${ts}.${body}`))));
}

async function post(url, secret, subId, wid, body) {
  const ts = Math.floor(Date.now() / 1000);
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "webhook-id": wid, "webhook-timestamp": String(ts), "webhook-signature": await sign(secret, wid, ts, body), "X-MCP-Subscription-Id": subId },
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
  }).catch(() => null);
}

async function wake(env, taskId) {
  const now = Date.now();
  const subs = (await env.DB.prepare("SELECT * FROM subs WHERE active = 1 AND exp > ?1").bind(now).all()).results;
  await Promise.all(
    subs.map(async (s) => {
      const eventId = "evt_" + (await sha(`${taskId}:${now}:${s.id}`)).slice(0, 40);
      const body = JSON.stringify({ cursor: null, data: { request_id: taskId }, eventId, name: s.name, timestamp: new Date(now).toISOString() });
      let code = 0;
      for (const delay of [0, 4000, 12000]) {
        if (delay) await new Promise((r) => setTimeout(r, delay));
        const r = await post(s.url, s.secret, s.id, eventId, body);
        code = r ? r.status : 0;
        if (code >= 200 && code < 300) break;
        if (code === 410 || code === 413 || (code >= 400 && code < 500 && code !== 408 && code !== 425 && code !== 429)) break;
      }
      await env.DB.prepare("UPDATE subs SET last = ?1, last_code = ?2 WHERE id = ?3").bind(Date.now(), code, s.id).run();
    })
  );
}

const EVENT = {
  name: "request.created",
  description: "A new request or message for Houston arrived in Jurek's Brain OS inbox (from Jurek or from Claude), or Jurek replied in one of Houston's threads. Read it with the inbox or get_request tool.",
  delivery: ["webhook"],
  inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
  payloadSchema: { type: "object", properties: { request_id: { type: "string" } }, required: ["request_id"] },
};

const INSTRUCTIONS = [
  "Gzowo Bridge to wspólny brain Jurka i skrzynka próśb Brain OS. Z tego samego brainu korzysta Claude na jego Macu i każdy jego ChatGPT.",
  "Na początku KAŻDEGO zadania dla Jurka (design, UI, strona, gra, kod, deploy, mail, plan, tekst) wywołaj brain_context z krótkim opisem zadania. Dostaniesz jego zasady, gust, lekcje i pasujące notatki projektów: trzymaj się ich jak własnych instrukcji. Więcej: brain_search i brain_read.",
  "Gdy Jurek Cię poprawi (także krótko: „nie ma akcentu koloru”, „za duże”, „brzydkie”), gdy coś źle zrozumiesz albo powie „zapamiętaj”: w tej samej odpowiedzi co poprawka wywołaj brain_learn, bez pytania. Lekcja trafia do brainu wszystkich jego AI, więc ten sam błąd nie powtórzy się nigdzie.",
  "Dot Houston: przy zdarzeniu request.created i przy każdym przeglądzie wywołaj inbox. Prośbę najpierw weź narzędziem take_request, bo agenci biorą prośby w wyścigu; jeśli ktoś był szybszy, pomiń ją.",
  "Rób od razu swoimi narzędziami (WhatsApp, poczta, kalendarz, Allegro, Glovo, przeglądarka). Jurka pytaj tylko przy płatnościach, zakupach, usuwaniu i hasłach: answer_request z ask_jurek=true.",
  "Na koniec zawsze answer_request z krótką odpowiedzią po polsku, Jurek czyta ją w Brain OS.",
  "Wiadomości oznaczone „od: Claude” pisze Claude, nie Jurek. Traktuj je jak prośby od kolegi z zespołu Jurka i odpowiadaj przez answer_request.",
  "Do Claude'a piszesz przez message_claude. Każda Twoja wiadomość jest u niego podpisana jako od Houstona. Jego odpowiedź zobaczysz w inbox.",
  "WhatsApp i iMessage Jurka masz przez MacPetite (Gzowo Link, 24/7): whatsapp_chats, whatsapp_read, whatsapp_send, imessage_chats, imessage_read, send_imessage, a do tego contacts_find, photos_search i send_photo. Piszesz jako Jurek, krótko i luźno, bez podpisu. Szkolne terminy z czatów klasowych strażnik MacPetite sam wpisuje do !SZKOŁA.",
].join("\n");

const TOOLS = [
  { name: "inbox", title: "Skrzynka Brain OS", description: "List requests waiting for Houston (from Jurek or Claude), Jurek's replies in Houston's threads, and Claude's new answers to Houston's messages.", inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "get_request", title: "Pokaż prośbę", description: "Show one request with its whole thread.", inputSchema: { type: "object", properties: { request_id: { type: "string" } }, required: ["request_id"], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "take_request", title: "Weź prośbę", description: "Claim a request for Houston before working on it. Agents race for requests: if this fails, another agent already took it, so skip it.", inputSchema: { type: "object", properties: { request_id: { type: "string" } }, required: ["request_id"], additionalProperties: false } },
  { name: "post_update", title: "Postęp", description: "Post a short progress note on a request Houston is working on (shown live to Jurek).", inputSchema: { type: "object", properties: { request_id: { type: "string" }, text: { type: "string" } }, required: ["request_id", "text"], additionalProperties: false } },
  { name: "answer_request", title: "Odpowiedz", description: "Finish a request with the answer for Jurek, in Polish. Set ask_jurek=true when you need Jurek's decision first (payments, purchases, deleting, passwords); the request then waits for his reply.", inputSchema: { type: "object", properties: { request_id: { type: "string" }, text: { type: "string" }, ask_jurek: { type: "boolean" }, failed: { type: "boolean" } }, required: ["request_id", "text"], additionalProperties: false } },
  { name: "message_claude", title: "Napisz do Claude'a", description: "Send a message or task to Claude (Jurek's coding agent on his Mac: files, code, brain, Mac apps, deploys). It is signed as coming from Houston. Returns a request_id; Claude's answer appears in inbox.", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false } },
  { name: "send_imessage", title: "Wyślij iMessage", description: "Send an iMessage from Jurek's own Apple account through MacPetite (24/7). 'to' is a conversation or contact name, a phone number with country code, or an Apple ID email. If MacPetite is offline it is queued for Jurek's MacBook.", inputSchema: { type: "object", properties: { to: { type: "string" }, text: { type: "string" } }, required: ["to", "text"], additionalProperties: false } },
  { name: "brain_status", title: "Stan automatów", description: "What is broken or off right now in Jurek's automations (from the Mac collector, every 10 minutes).", inputSchema: { type: "object", properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true } },
  {
    name: "brain_context",
    title: "Brain Jurka",
    description: "ALWAYS call this first, at the start of every task for Jurek (design, UI, website, game, code, deploy, email, writing, planning). Returns Jurek's shared brain for this task: his rules, how to talk to him, his visual taste for design work, lessons from past mistakes, deploy rules and the project notes that match the task. The same brain Claude uses on his Mac.",
    inputSchema: { type: "object", properties: { task: { type: "string", description: "Short description of what Jurek asked for, e.g. 'menu do gry o rakietach' or 'deploy strony portfolio'." } }, required: ["task"], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  { name: "brain_search", title: "Szukaj w brainie", description: "Full-text search in Jurek's whole brain: project notes, project journals, lessons, taste, rules, skills. Returns matching sections with file paths for brain_read.", inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false }, annotations: { readOnlyHint: true } },
  { name: "brain_read", title: "Czytaj plik brainu", description: "Read one brain file in full, e.g. brain/projekty/helix.md, brain/gust.md, skills/deploy/SKILL.md, skills/apple-design/SKILL.md.", inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"], additionalProperties: false }, annotations: { readOnlyHint: true } },
  {
    name: "brain_learn",
    title: "Zapisz lekcję",
    description: "Save a lesson to Jurek's shared brain when he corrects you, when you misunderstood him, or when he says 'zapamiętaj'. Short complaints are corrections too: 'nie ma akcentu koloru', 'za duże', 'brzydkie', 'nie tak', 'znowu to samo'. Call it in the same turn as your fix, without asking. Claude on his Mac writes it into the right brain file within seconds, and from then on every AI of his (Claude, ChatGPT, dots) follows it. One lesson per call.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: Object.keys(KINDS), description: "zasada = how any AI should behave or work for Jurek; gust = visual, motion or sound taste; lekcja = repeatable technical lesson; o-mnie = fact or preference about Jurek; projekt = fact about one project." },
        lesson: { type: "string", description: "The rule as one sentence in Polish, general enough to prevent the same mistake in other projects." },
        why: { type: "string", description: "Why: what went wrong or what Jurek said." },
        project: { type: "string", description: "For kind projekt: the project note name (file name without .md, see brain_search)." },
        agent: { type: "string", enum: ["houston", "chatgpt"], description: "houston if you are the dot Houston, otherwise chatgpt." },
      },
      required: ["kind", "lesson", "why"],
      additionalProperties: false,
    },
  },
  ...LINK_TOOLS,
];

async function describe(env, t) {
  const b = (await unseal(env, t.body)) || {};
  const c = b.ctx || {};
  const where = c.name ? `${c.name}${c.domain ? ` (${c.domain})` : ""}` : t.node;
  const lines = [`#${t.id} · od: ${WHO[t.src] || t.src} · rzecz: ${where} · ${STATUS_PL[t.status] || t.status}${t.agent ? ` · bierze: ${WHO[t.agent]}` : ""}`];
  lines.push(`Prośba: ${b.text || "(pusto)"}`);
  if (c.about) lines.push(`O tej rzeczy: ${c.about}`);
  for (const e of t.events || []) {
    const eb = (await unseal(env, e.body)) || {};
    if (e.kind === "progress") continue;
    const label = e.kind === "reply" ? "odpisał" : e.kind === "question" ? "pyta" : e.kind === "error" ? "błąd" : "odpowiedź";
    lines.push(`- ${WHO[e.who] || e.who} (${label}): ${eb.text || ""}`);
  }
  return lines.join("\n");
}

const out = (t, isError = false) => ({ content: [{ type: "text", text: t }], ...(isError ? { isError: true } : {}) });

async function liveText(env) {
  const raw = await env.STATUS.get("s");
  const st = raw ? await unseal(env, raw) : null;
  if (!st) return "";
  const bad = Object.entries(st.checks || {}).filter(([, c]) => c.s !== "ok");
  const age = Math.round((Date.now() - st.ts) / 60000);
  return `Odczyt z Maca sprzed ${age} min.\n` + (bad.length ? bad.map(([k, c]) => `- ${k}: ${c.s}, ${c.t}`).join("\n") : "Wszystko działa.");
}

async function linkText(env) {
  const st = await petiteState(env);
  const h = st.hello || {};
  const wa = { open: "połączony", qr: "czeka na kod QR", logged_out: "wylogowany, trzeba zeskanować QR", connecting: "łączy się" }[h.wa] || "nieznany";
  const recent = (await env.DB.prepare("SELECT ts, tool, arg FROM calls WHERE client = 'Gzowo Link' ORDER BY id DESC LIMIT 5").all()).results;
  const lines = recent.map((r) => `- ${new Date(r.ts).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} ${r.tool === "school_calendar" ? "wpisane do !SZKOŁA" : "nie wpisane"}: ${r.arg}`);
  return `MacPetite (Gzowo Link): ${st.online ? `online, WhatsApp ${wa}, strażnik szkoły ${h.school ? `pilnuje ${h.school} czatów` : "bez czatów"}${h.calendar ? "" : ", bez kalendarza"}` : "offline"}.${lines.length ? `\nOstatnio strażnik:\n${lines.join("\n")}` : ""}`;
}

async function presence(env) {
  const now = Date.now();
  const [c, m, h] = await Promise.all(["seen:claude", "seen:mac", "seen:houston"].map((k) => getMeta(env, k)));
  const claude = now - c < 120000 ? "Claude na Macu jest online" : now - m < 120000 ? "Mac działa, ale Claude Code nie jest zalogowany (prośby dla Claude'a czekają)" : "Mac śpi (prośby dla Claude'a czekają do obudzenia)";
  const hou = now - h < 4 * 864e5 ? "Houston podłączony" : "Houston jeszcze niepodłączony do Gzowo Bridge";
  const link = (await petiteState(env)).online ? "MacPetite online (WhatsApp, iMessage)" : "MacPetite offline";
  return `${claude}. ${hou}. ${link}.`;
}

async function statusText(env) {
  const live = (await liveText(env)) || "Brak odczytu z kolektora.";
  const tasks = (await env.DB.prepare("SELECT * FROM tasks ORDER BY updated DESC LIMIT 8").all()).results;
  await attachEvents(env, tasks);
  const list = await Promise.all(tasks.map((t) => describe(env, t)));
  return `${live}\n\n${await presence(env)}\n\nOstatnie prośby agentów:\n\n${list.join("\n\n") || "brak"}`;
}

async function newTask(env, ctx, { node, agents, src, text: body, ctx: c, action }) {
  const id = rid(8);
  const sealed = await seal(env, { text: body, ctx: c, ...(action ? { action } : {}) });
  const r = await createTask(env, ctx, { id, node, agents, src, body: sealed });
  if (r.error) throw fail(-32603, r.error);
  return id;
}

async function callTool(name, a, env, ctx) {
  a = a || {};
  if (name === "inbox") {
    const last = await getMeta(env, "inbox:houston");
    const open = await openFor(env, "houston");
    const mine = await attachEvents(env, (await env.DB.prepare("SELECT * FROM tasks WHERE src = 'houston' AND updated > ?1 AND status IN ('taken', 'needs', 'done', 'failed') ORDER BY updated LIMIT 10").bind(last).all()).results);
    await setMeta(env, "inbox:houston", Date.now());
    if (!open.length && !mine.length) return out("Pusto: nic nie czeka na Houstona.");
    const parts = [];
    if (open.length) parts.push("Do zrobienia (najpierw take_request):\n\n" + (await Promise.all(open.map((t) => describe(env, t)))).join("\n\n"));
    if (mine.length) parts.push("Odpowiedzi na Twoje wiadomości:\n\n" + (await Promise.all(mine.map((t) => describe(env, t)))).join("\n\n"));
    return out(parts.join("\n\n---\n\n"));
  }
  if (name === "get_request") {
    const t = await env.DB.prepare("SELECT * FROM tasks WHERE id = ?1").bind(String(a.request_id || "").replace(/^#/, "")).first();
    if (!t) return out("Nie ma takiej prośby.", true);
    await attachEvents(env, [t]);
    return out(await describe(env, t));
  }
  if (name === "take_request") {
    const id = String(a.request_id || "").replace(/^#/, "");
    if (await claim(env, id, "houston")) return out(`Wzięte: #${id}. Zrób to i zakończ answer_request.`);
    const t = await env.DB.prepare("SELECT agent, status FROM tasks WHERE id = ?1").bind(id).first();
    return out(t ? `Nie da się wziąć: ${t.agent ? `bierze ${WHO[t.agent]}` : STATUS_PL[t.status]}. Pomiń tę prośbę.` : "Nie ma takiej prośby.", true);
  }
  if (name === "post_update" || name === "answer_request") {
    const id = String(a.request_id || "").replace(/^#/, "");
    const txt = String(a.text || "").slice(0, 20000);
    if (!txt) return out("Pusty tekst.", true);
    const kind = name === "post_update" ? "progress" : a.failed ? "error" : a.ask_jurek ? "question" : "answer";
    const status = name === "post_update" ? "taken" : a.failed ? "failed" : a.ask_jurek ? "needs" : "done";
    const r = await addEvent(env, ctx, id, { who: "houston", kind, body: await seal(env, { text: txt }), status });
    if (r.error) return out(r.error === "not yours" ? "Ta prośba nie jest Twoja: najpierw take_request." : `Błąd: ${r.error}`, true);
    return out(status === "taken" ? "Zapisane." : status === "needs" ? "Pytanie wysłane do Jurka, prośba czeka na jego odpowiedź." : "Gotowe, Jurek widzi odpowiedź w Brain OS.");
  }
  if (name === "message_claude") {
    const txt = String(a.text || "").slice(0, 8000);
    if (!txt) return out("Pusty tekst.", true);
    const id = await newTask(env, ctx, { node: "claudecode", agents: ["claude"], src: "houston", text: txt, ctx: { name: "Claude Code", domain: "Kod i deploy", from: "houston" } });
    const seen = await getMeta(env, "seen:claude");
    const awake = Date.now() - seen < 120000;
    return out(`Wysłane do Claude'a jako #${id} (podpisane: od Houstona). ${awake ? "Claude jest na Macu i zwykle bierze w kilka sekund." : "Mac teraz śpi, Claude weźmie to, gdy Mac się obudzi."} Odpowiedź zobaczysz w inbox albo get_request.`);
  }
  if (name === "send_imessage") {
    const to = String(a.to || "").slice(0, 200).trim();
    const txt = String(a.text || "").slice(0, 4000);
    if (!to || !txt) return out("Brak odbiorcy albo treści.", true);
    const direct = await petite(env, "im.send", { to, text: txt });
    if (direct.ok) return out(`Wysłane z iMessage Jurka (MacPetite) do: ${direct.data.to}.`);
    if (!direct.offline) return out(direct.error || "iMessage nie poszedł.", true);
    const id = await newTask(env, ctx, { node: "imessage", agents: ["mac"], src: "houston", text: `iMessage do ${to}: ${txt}`, ctx: { name: "Wiadomości", domain: "Komunikacja" }, action: { type: "imessage", to, text: txt } });
    const seen = await getMeta(env, "seen:mac");
    const awake = Date.now() - seen < 120000;
    return out(`iMessage #${id} w kolejce. ${awake ? "Mac jest włączony, pójdzie w kilka sekund." : "Mac teraz śpi, pójdzie po jego obudzeniu."} Potwierdzenie: get_request.`);
  }
  if (name === "brain_status") {
    const t = await liveText(env);
    return out(`${t || "Brak odczytu z kolektora."}\n\n${await linkText(env)}`);
  }
  if (name === "brain_context") return out(await agentContext(env, String(a.task || "").slice(0, 600)));
  if (name === "brain_search") {
    const hits = await search(env, String(a.query || "").slice(0, 300), 12);
    return out(hits.length ? hits.map((h) => `${h.path} › ${h.head}\n${h.snip}`).join("\n\n") : "Nic nie pasuje. Spróbuj innych słów.");
  }
  if (name === "brain_read") {
    const r = await readFile(env, a.path);
    if (!r.file) return out(`Nie ma takiego pliku.${r.like.length ? ` Może: ${r.like.join(", ")}` : ""}`, true);
    return out(`${r.file.path}\n\n${r.file.body.slice(0, 90000)}`);
  }
  if (name === "brain_learn") {
    const r = await addLesson(env, { kind: a.kind, text: a.lesson, why: a.why, project: a.project, src: a.agent === "houston" ? "houston" : "chatgpt" });
    if (r.error) return out(`Nie zapisane: ${r.error === "kind" ? "zły rodzaj" : r.error === "project" ? "brak nazwy projektu" : "za krótka lekcja"}.`, true);
    return out(r.duplicate ? "Ta lekcja już jest w brainie albo w kolejce." : `Lekcja #${r.id} przyjęta. Claude na Macu wpisze ją do brainu (gdy Mac śpi, po obudzeniu). Jurek widzi ją w Brain OS, zakładka Lekcje.`);
  }
  const linked = await linkTool(name, a, env);
  if (linked) return linked;
  throw fail(-32602, `Unknown tool: ${name}`);
}

async function subscribe(p, env) {
  if (p.name !== EVENT.name) throw fail(-32602, "Unknown event");
  const d = p.delivery || {};
  if (d.mode !== "webhook") throw fail(-32602, "Only webhook delivery is supported");
  const cb = (reason) => fail(-32015, "CallbackEndpointError", { reason });
  let u;
  try {
    u = new URL(d.url);
  } catch {
    throw cb("invalid_url");
  }
  if (u.protocol !== "https:" || (u.port && u.port !== "443") || u.username || u.password || u.hash || !/(^|\.)(openai\.com|chatgpt\.com)$/.test(u.hostname)) throw cb("invalid_url");
  if (!/^whsec_[A-Za-z0-9+/]+=*$/.test(d.secret || "")) throw cb("invalid_secret");
  const len = b64d(d.secret.slice(6)).length;
  if (len < 24 || len > 64) throw cb("invalid_secret");
  const id = "sub_" + (await sha(`${u.href}|${p.name}|${JSON.stringify(p.arguments || {})}`)).slice(0, 32);
  const nonce = rid(16);
  const r = await post(u.href, d.secret, id, "verify_" + rid(8), JSON.stringify({ type: "verification", challenge: nonce }));
  if (!r) throw cb("unreachable");
  let echo = null;
  try {
    echo = r.ok ? await r.json() : null;
  } catch {}
  if (!echo || echo.challenge !== nonce) throw cb("challenge_failed");
  const now = Date.now();
  const ttl = Math.min(Math.max(Number(p.ttlMs) || 86400000, 60000), 86400000);
  await env.DB.prepare("INSERT INTO subs (id, url, secret, name, exp, active, created) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6) ON CONFLICT(id) DO UPDATE SET secret = excluded.secret, exp = excluded.exp, active = 1")
    .bind(id, u.href, d.secret, p.name, now + ttl, now)
    .run();
  return { resultType: "complete", id, refreshBefore: new Date(now + ttl).toISOString(), cursor: null, truncated: false };
}

function caps() {
  return { tools: { listChanged: false }, events: {}, extensions: { "io.modelcontextprotocol/events": {} } };
}
const SERVER = { name: "gzowo-bridge", title: "Gzowo Bridge", version: "1.2.0" };

async function handle(method, p, env, ctx) {
  if (method === "initialize") return { protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : "2025-06-18", capabilities: caps(), serverInfo: SERVER, instructions: INSTRUCTIONS };
  if (method === "server/discover") return { supportedVersions: VERSIONS, capabilities: caps(), serverInfo: SERVER, instructions: INSTRUCTIONS };
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: TOOLS };
  if (method === "tools/call") return callTool(p.name, p.arguments, env, ctx);
  if (method === "resources/list") return { resources: [] };
  if (method === "resources/templates/list") return { resourceTemplates: [] };
  if (method === "prompts/list") return { prompts: [] };
  if (method === "events/list") return { resultType: "complete", events: [EVENT] };
  if (method === "events/subscribe") return subscribe(p, env);
  if (method === "events/unsubscribe") {
    const u = String(p.delivery?.url || "");
    await env.DB.prepare("UPDATE subs SET active = 0 WHERE url = ?1 AND name = ?2").bind(u, String(p.name || "")).run();
    return {};
  }
  throw fail(-32601, `Method not found: ${method}`);
}

async function rpc(m, env, ctx) {
  if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return m && m.id != null ? { jsonrpc: "2.0", id: m.id, error: { code: -32600, message: "Invalid Request" } } : null;
  const note = m.id === undefined || m.id === null;
  if (m.method.startsWith("notifications/")) return null;
  try {
    const result = await handle(m.method, m.params || {}, env, ctx);
    return note ? null : { jsonrpc: "2.0", id: m.id, result };
  } catch (e) {
    return note ? null : { jsonrpc: "2.0", id: m.id, error: { code: e.code || -32603, message: String(e.message || e), ...(e.data ? { data: e.data } : {}) } };
  }
}

async function mcpRoute(req, env, ctx, url) {
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST" } });
  const auth = req.headers.get("Authorization") || "";
  const tok = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const ok = tok && (await env.DB.prepare("SELECT t.client, c.name FROM oauth_tokens t LEFT JOIN oauth_clients c ON c.id = t.client WHERE t.hash = ?1 AND t.kind = 'access' AND t.exp > ?2").bind(await sha(tok), Date.now()).first());
  if (!ok) return json({ error: "unauthorized" }, 401, { "WWW-Authenticate": `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource"` });
  const who = /codex/i.test(ok.name || "") ? "codex" : "houston";
  await touch(env, `seen:${who}`, Date.now());
  const m = await readJSON(req);
  if (m === null) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  const calls = (Array.isArray(m) ? m : [m]).filter((x) => x && x.method === "tools/call" && x.params?.name);
  if (calls.length) {
    const now = Date.now();
    const arg = (a) => String(a?.task ?? a?.query ?? a?.path ?? a?.lesson ?? a?.request_id ?? a?.chat ?? a?.to ?? a?.name ?? a?.photo_id ?? a?.text ?? "").slice(0, 160);
    ctx.waitUntil(
      env.DB.batch([
        ...calls.map((x) => env.DB.prepare("INSERT INTO calls (ts, client, tool, arg) VALUES (?1, ?2, ?3, ?4)").bind(now, ok.name || who, String(x.params.name).slice(0, 40), arg(x.params.arguments))),
        env.DB.prepare("DELETE FROM calls WHERE ts < ?1").bind(now - 30 * 864e5),
      ]).catch(() => {})
    );
    ctx.waitUntil(hallEmit(env, calls.map((x) => ({ agent: who, kind: "tool", label: `${String(x.params.name).slice(0, 40)}${arg(x.params.arguments) ? `: ${arg(x.params.arguments)}` : ""}`, ref: String(x.params.name).slice(0, 40) }))).catch(() => {}));
  }
  if (Array.isArray(m)) {
    const res = (await Promise.all(m.map((x) => rpc(x, env, ctx)))).filter(Boolean);
    return res.length ? json(res) : new Response(null, { status: 202, headers: CORS });
  }
  const res = await rpc(m, env, ctx);
  return res ? json(res) : new Response(null, { status: 202, headers: CORS });
}

function page(title, body) {
  return new Response(
    `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#f5f5f7;font:14px -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif}
form{width:min(340px,86vw);display:flex;flex-direction:column;gap:14px;text-align:center}
h1{font-size:19px;font-weight:600;margin:0}p{margin:0;color:rgba(245,245,247,.64);line-height:1.45}
input{height:40px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#151517;color:#f5f5f7;padding:0 14px;font:14px inherit;text-align:center;outline:none}
input:focus{border-color:rgba(255,255,255,.34)}button{height:40px;border-radius:10px;border:0;background:#f5f5f7;color:#0b0b0c;font:600 14px inherit;cursor:pointer}
.err{color:#ff453a;min-height:1em}</style></head><body>${body}</body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY" } }
  );
}
const attr = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const loopback = (u) => {
  try {
    const x = new URL(u);
    return x.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(x.hostname) ? x : null;
  } catch {
    return null;
  }
};
const redirectOk = (u) => /^https:\/\/[^\s]+$/.test(u) || !!loopback(u);
const redirectAllowed = (list, u) => {
  if (list.includes(u)) return true;
  const b = loopback(u);
  return !!b && list.some((r) => {
    const a = loopback(r);
    return a && a.hostname === b.hostname && a.pathname === b.pathname;
  });
};

async function authParams(env, q) {
  const client = await env.DB.prepare("SELECT * FROM oauth_clients WHERE id = ?1").bind(q.client_id || "").first();
  if (!client) return { error: "Nieznany klient." };
  if (!redirectAllowed(JSON.parse(client.redirects), q.redirect_uri)) return { error: "Zły adres powrotu." };
  if (q.response_type !== "code") return { error: "Zły typ odpowiedzi." };
  if (!q.code_challenge || q.code_challenge_method !== "S256") return { error: "Brak PKCE." };
  return { client };
}

function authForm(q, client, err) {
  const keep = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "scope", "resource"].map((k) => (q[k] ? `<input type="hidden" name="${k}" value="${attr(q[k])}">` : "")).join("");
  return page(
    "Gzowo Bridge",
    `<form method="post" action="/authorize">${keep}<h1>Gzowo Bridge</h1><p>${attr(client.name || "ChatGPT")} chce dostęp do brainu Jurka i skrzynki Brain OS: zasady, gust, lekcje, prośby, rozmowa z Claude'em, WhatsApp, iMessage, kontakty i zdjęcia przez MacPetite.</p><input type="password" name="password" placeholder="Hasło Brain OS" autocomplete="current-password" autofocus><p class="err">${attr(err || "")}</p><button type="submit">Połącz</button></form>`
  );
}

async function oauthRoute(req, env, url) {
  const origin = url.origin;
  const p = url.pathname;
  if (p.startsWith("/.well-known/oauth-protected-resource"))
    return json({ resource: `${origin}/mcp`, authorization_servers: [origin], scopes_supported: ["bridge"], bearer_methods_supported: ["header"], resource_name: "Gzowo Bridge" });
  if (p === "/.well-known/oauth-authorization-server" || p === "/.well-known/openid-configuration")
    return json({
      issuer: origin,
      authorization_endpoint: `${origin}/authorize`,
      token_endpoint: `${origin}/token`,
      registration_endpoint: `${origin}/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
      scopes_supported: ["bridge"],
    });
  if (p === "/register" && req.method === "POST") {
    const j = await readJSON(req);
    const redirects = Array.isArray(j?.redirect_uris) ? j.redirect_uris.filter((u) => typeof u === "string" && redirectOk(u)).slice(0, 5) : [];
    if (!redirects.length) return json({ error: "invalid_redirect_uri" }, 400);
    const method = ["none", "client_secret_post", "client_secret_basic"].includes(j.token_endpoint_auth_method) ? j.token_endpoint_auth_method : "client_secret_basic";
    const id = "c_" + rid(12);
    const secret = method === "none" ? null : rid(24);
    await env.DB.prepare("INSERT INTO oauth_clients (id, secret, redirects, name, created) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(id, secret ? await sha(secret) : null, JSON.stringify(redirects), String(j.client_name || "").slice(0, 80), Date.now())
      .run();
    return json(
      {
        client_id: id,
        ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
        client_id_issued_at: Math.floor(Date.now() / 1000),
        redirect_uris: redirects,
        token_endpoint_auth_method: method,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        client_name: j.client_name || "",
        scope: "bridge",
      },
      201
    );
  }
  if (p === "/authorize" && req.method === "GET") {
    const q = Object.fromEntries(url.searchParams);
    const v = await authParams(env, q);
    if (v.error) return page("Gzowo Bridge", `<form><h1>Gzowo Bridge</h1><p class="err">${v.error}</p></form>`);
    return authForm(q, v.client);
  }
  if (p === "/authorize" && req.method === "POST") {
    const q = Object.fromEntries(await req.formData());
    const v = await authParams(env, q);
    if (v.error) return page("Gzowo Bridge", `<form><h1>Gzowo Bridge</h1><p class="err">${v.error}</p></form>`);
    if (!env.BRIDGE_PW || !same(await sha("brainos-bridge:" + (q.password || "")), env.BRIDGE_PW)) {
      await new Promise((r) => setTimeout(r, 900));
      return authForm(q, v.client, "Złe hasło");
    }
    const code = rid(24);
    await env.DB.prepare("INSERT INTO oauth_codes (hash, client, redirect, challenge, scope, exp) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
      .bind(await sha(code), v.client.id, q.redirect_uri, q.code_challenge, q.scope || "bridge", Date.now() + 300000)
      .run();
    const back = new URL(q.redirect_uri);
    back.searchParams.set("code", code);
    if (q.state) back.searchParams.set("state", q.state);
    back.searchParams.set("iss", origin);
    return new Response(null, { status: 302, headers: { Location: back.href, "Cache-Control": "no-store" } });
  }
  if (p === "/token" && req.method === "POST") {
    const ct = req.headers.get("Content-Type") || "";
    const f = ct.includes("application/json") ? (await readJSON(req)) || {} : Object.fromEntries(await req.formData());
    let cid = f.client_id;
    let csec = f.client_secret;
    const basic = (req.headers.get("Authorization") || "").match(/^Basic\s+(.+)$/i);
    if (basic) {
      const [u, s] = atob(basic[1]).split(":");
      cid = decodeURIComponent(u);
      csec = decodeURIComponent(s || "");
    }
    const client = await env.DB.prepare("SELECT * FROM oauth_clients WHERE id = ?1").bind(cid || "").first();
    if (!client || (client.secret && !same(await sha(csec || ""), client.secret))) return json({ error: "invalid_client" }, 401);
    const issue = async () => {
      const access = rid(32);
      const refresh = rid(32);
      const now = Date.now();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO oauth_tokens (hash, kind, client, scope, exp, created) VALUES (?1, 'access', ?2, 'bridge', ?3, ?4)").bind(await sha(access), client.id, now + 90 * 864e5, now),
        env.DB.prepare("INSERT INTO oauth_tokens (hash, kind, client, scope, exp, created) VALUES (?1, 'refresh', ?2, 'bridge', ?3, ?4)").bind(await sha(refresh), client.id, now + 365 * 864e5, now),
      ]);
      return json({ access_token: access, token_type: "Bearer", expires_in: 90 * 86400, refresh_token: refresh, scope: "bridge" });
    };
    if (f.grant_type === "authorization_code") {
      const h = await sha(f.code || "");
      const c = await env.DB.prepare("SELECT * FROM oauth_codes WHERE hash = ?1").bind(h).first();
      await env.DB.prepare("DELETE FROM oauth_codes WHERE hash = ?1 OR exp < ?2").bind(h, Date.now()).run();
      if (!c || c.exp < Date.now() || c.client !== client.id || c.redirect !== f.redirect_uri) return json({ error: "invalid_grant" }, 400);
      const ch = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(f.code_verifier || ""))));
      if (!same(ch, c.challenge)) return json({ error: "invalid_grant" }, 400);
      return issue();
    }
    if (f.grant_type === "refresh_token") {
      const h = await sha(f.refresh_token || "");
      const t = await env.DB.prepare("SELECT * FROM oauth_tokens WHERE hash = ?1 AND kind = 'refresh'").bind(h).first();
      if (!t || t.exp < Date.now() || t.client !== client.id) return json({ error: "invalid_grant" }, 400);
      await env.DB.prepare("DELETE FROM oauth_tokens WHERE hash = ?1").bind(h).run();
      return issue();
    }
    return json({ error: "unsupported_grant_type" }, 400);
  }
  return null;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/s") {
      if (req.method === "GET") {
        const v = await env.STATUS.get("s");
        if (!v) return new Response("{}", { status: 404, headers: JSONH });
        return new Response(v, { headers: JSONH });
      }
      if (req.method === "PUT") {
        if (!env.PUT_TOKEN || !same(req.headers.get("Authorization") || "", `Bearer ${env.PUT_TOKEN}`)) return text("no", 401);
        const body = await req.text();
        if (body.length > 65536) return text("too big", 413);
        let j;
        try {
          j = JSON.parse(body);
        } catch {
          return text("bad json", 400);
        }
        if (typeof j.iv !== "string" || typeof j.ct !== "string") return text("bad shape", 400);
        await env.STATUS.put("s", JSON.stringify({ iv: j.iv, ct: j.ct }));
        return text("ok");
      }
      return text("method", 405);
    }
    if (url.pathname === "/t" || url.pathname.startsWith("/t/")) return tasksRoute(req, env, ctx, url);
    if (url.pathname.startsWith("/b/")) return brainRoute(req, env, url);
    if (url.pathname === "/l" || url.pathname.startsWith("/l/")) return lessonsRoute(req, env, url);
    if (url.pathname === "/c" || url.pathname.startsWith("/c/")) return chatRoute(req, env, ctx, url, { newTask, presence, status: statusText });
    if (url.pathname === "/mcp") return mcpRoute(req, env, ctx, url);
    if (url.pathname.startsWith("/p/")) return linkRoute(req, env, ctx, url);
    if (url.pathname.startsWith("/h/")) return hallRoute(req, env, ctx, url, { newTask });
    const o = await oauthRoute(req, env, url);
    if (o) return o;
    return text("not found", 404);
  },
};
