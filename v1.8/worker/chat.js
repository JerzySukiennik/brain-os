// Brain OS chat: Claude answers Jurek from his shared brain, hands real actions to the agents in the request queue and saves lessons when Jurek corrects it. Streams to the page as server-sent events.
import Anthropic from "@anthropic-ai/sdk";
import { CORS, json, text, te, authed, readJSON } from "./util.js";
import { coreContext, search, readFile, addLesson, KINDS } from "./brain.js";

const MODEL = "claude-opus-5-5";
const MAX_STEPS = 10;
const DAY_LIMIT = 400;

const RULES = `Jesteś Claude w Brain OS (brain.gzowo.fun): czacie Jurka z jego wspólnym brainem. Ten sam brain czytają Claude Code na jego Macu, ChatGPT i jego dot Houston.

Jak pracujesz:
- Na pytania odpowiadasz sam, z brainu. Rdzeń masz niżej; resztę (notatki projektów, dzienniki, lekcje, gust, skille) czytasz przez brain_search i brain_read. Zanim powiesz coś o projekcie, przeczytaj jego notatkę. Nie zgaduj faktów, których nie ma w brainie.
- Wszystko, co trzeba zrobić naprawdę (pliki, kod, deploy, brain, maile, wiadomości, kalendarz, zakupy, cokolwiek na Macu albo w sieci), przekazujesz agentom przez ask_agents. Claude na Macu: pliki, kod, brain, deploy, iMessage, maile przez gog. Houston w ChatGPT: WhatsApp, 3 skrzynki Gmail, kalendarz iCloud, Allegro, Glovo, własna przeglądarka. Agent nie widzi tej rozmowy, więc prośba ma być kompletna. Nigdy nie udawaj, że coś zrobiłeś sam.
- Agenci robią od razu, także maile i wiadomości bez podglądu (decyzja Jurka). Płatności, zakupy, usuwanie i hasła zostawiają Jurkowi.
- Gdy Jurek Cię poprawi, gdy coś źle zrozumiesz albo powie „zapamiętaj”: save_lesson, a potem krótko powiedz, co zapisałeś. Lekcja trafia do brainu wszystkich jego AI.
- Stan automatów i ostatnie prośby agentów: live_status.

Styl: po polsku, luźno i konkretnie, jak kumpel-inżynier. Krótko przy prostych sprawach. Bez nagłówków; listy tylko, gdy pomagają. Bez em-dash.`;

const TOOLS = [
  {
    name: "brain_search",
    description: "Full-text search over Jurek's whole brain: project notes, project journals (dziennik), lessons, taste (gust), rules, skills and the Brain OS map. Returns matching sections with their file paths. Use short keyword queries in Polish or English.",
    input_schema: { type: "object", properties: { query: { type: "string", description: "Keywords, e.g. 'deploy wersje gzowo'" } }, required: ["query"], additionalProperties: false },
    eager_input_streaming: true,
  },
  {
    name: "brain_read",
    description: "Read one brain file in full by its path, e.g. brain/projekty/helix.md, brain/lekcje.md or skills/deploy/SKILL.md.",
    input_schema: { type: "object", properties: { path: { type: "string" } }, required: ["path"], additionalProperties: false },
    eager_input_streaming: true,
  },
  {
    name: "ask_agents",
    description: "Hand a real action to Jurek's agents through the Brain OS request queue (first capable agent takes it). Write the request in Polish, complete and self-contained: the agent does not see this chat. Returns the request id; Jurek sees progress in the chat and in Brain OS.",
    input_schema: {
      type: "object",
      properties: {
        request: { type: "string", description: "The full task for the agent, in Polish." },
        agent: { type: "string", enum: ["any", "claude", "houston"], description: "claude = Claude Code on the Mac (files, code, brain, deploys, iMessage, Gmail via gog); houston = ChatGPT dot (WhatsApp, Gmail, calendar, Allegro, Glovo, browser); any = whoever is first." },
        node: { type: "string", description: "Optional Brain OS map node id the request is about (see brainos/mapa.md), e.g. gmail, whatsapp, notatki." },
      },
      required: ["request", "agent"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: "save_lesson",
    description: "Save a lesson into Jurek's shared brain after he corrects you, after a misunderstanding, or when he says 'zapamiętaj'. It is written into the right brain file on his Mac and every AI of his reads it from then on.",
    input_schema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: Object.keys(KINDS), description: "zasada = how any AI should behave or work for Jurek; gust = visual, motion or sound taste; lekcja = repeatable technical lesson; o-mnie = fact or preference about Jurek; projekt = fact about one project." },
        lesson: { type: "string", description: "One sentence rule in Polish." },
        why: { type: "string", description: "Why, briefly." },
        project: { type: "string", description: "Project note name (file name without .md) when kind is projekt, else empty." },
      },
      required: ["kind", "lesson", "why", "project"],
      additionalProperties: false,
    },
    eager_input_streaming: true,
  },
  {
    name: "live_status",
    description: "What is broken or off right now in Jurek's automations (Mac collector) and the latest requests in the agents' queue with their status.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
    eager_input_streaming: true,
  },
];

const label = (u) => {
  const i = u.input || {};
  if (u.name === "brain_search") return `Szuka w brainie: ${String(i.query || "").slice(0, 60)}`;
  if (u.name === "brain_read") return `Czyta ${String(i.path || "").split("/").slice(-2).join("/")}`;
  if (u.name === "ask_agents") return i.agent === "houston" ? "Przekazuje Houstonowi" : i.agent === "claude" ? "Przekazuje Claude'owi na Macu" : "Przekazuje agentom";
  if (u.name === "save_lesson") return "Zapisuje lekcję";
  if (u.name === "live_status") return "Sprawdza stan automatów";
  return u.name;
};

const keysOf = (env) => String(env.ANTHROPIC_API_KEYS || env.ANTHROPIC_API_KEY || "").split(/[\s,]+/).filter(Boolean);
const isStr = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;

async function runTool(u, env, ctx, deps, send) {
  const i = u.input || {};
  const ok = (content) => ({ type: "tool_result", tool_use_id: u.id, content });
  const bad = (content) => ({ type: "tool_result", tool_use_id: u.id, content, is_error: true });
  if (u.name === "brain_search") {
    if (!isStr(i.query, 300)) return bad("query must be a non-empty string");
    const hits = await search(env, i.query, 10);
    return ok(hits.length ? hits.map((h) => `${h.path} › ${h.head}\n${h.snip}`).join("\n\n") : "Nic nie pasuje. Spróbuj innych słów albo brain_read konkretnego pliku.");
  }
  if (u.name === "brain_read") {
    if (!isStr(i.path, 300)) return bad("path must be a non-empty string");
    const r = await readFile(env, i.path);
    if (!r.file) return bad(`Nie ma takiego pliku.${r.like.length ? ` Może: ${r.like.join(", ")}` : ""}`);
    return ok(`${r.file.path} (zmieniony ${new Date(r.file.ts).toISOString().slice(0, 10)})\n\n${r.file.body.slice(0, 90000)}`);
  }
  if (u.name === "ask_agents") {
    if (!isStr(i.request, 8000) || !["any", "claude", "houston"].includes(i.agent)) return bad("request (string) and agent (any|claude|houston) are required");
    const node = typeof i.node === "string" && /^[a-z0-9:_-]{1,48}$/.test(i.node) ? i.node : "brainos";
    const agents = i.agent === "any" ? ["claude", "houston"] : [i.agent];
    const id = await deps.newTask(env, ctx, { node, agents, src: "jurek", text: i.request, ctx: { name: node === "brainos" ? "Brain OS" : node, domain: "czat", about: "Prośba przekazana z czatu Brain OS.", from: "czat" } });
    send({ t: "task", id });
    return ok(`Prośba #${id} w kolejce (${agents.join(" lub ")}). Jurek widzi jej postęp w czacie i w Brain OS. ${await deps.presence(env)}`);
  }
  if (u.name === "save_lesson") {
    const r = await addLesson(env, { kind: i.kind, text: i.lesson, why: i.why, project: i.project, src: "czat" });
    if (r.error) return bad(`Nie zapisane: ${r.error}`);
    send({ t: "lesson", id: r.id });
    return ok(r.duplicate ? "Taka lekcja już jest w kolejce albo w brainie." : `Lekcja #${r.id} przyjęta. Claude na Macu wpisze ją do brainu w kilka sekund (gdy Mac śpi, po obudzeniu).`);
  }
  if (u.name === "live_status") return ok(await deps.status(env));
  return bad(`Unknown tool ${u.name}`);
}

async function history(env, conv) {
  const rows = (await env.DB.prepare("SELECT id, role, body FROM chat WHERE conv = ?1 ORDER BY id").bind(conv).all()).results;
  return rows.map((r) => ({ id: r.id, role: r.role, content: JSON.parse(r.body) }));
}

async function store(env, conv, role, content) {
  await env.DB.prepare("INSERT INTO chat (conv, ts, role, body) VALUES (?1, ?2, ?3, ?4)").bind(conv, Date.now(), role, JSON.stringify(content)).run();
}

function display(rows) {
  const out = [];
  let cur = null;
  const results = new Map();
  for (const r of rows) if (r.role === "user") for (const b of r.content) if (b.type === "tool_result") results.set(b.tool_use_id, typeof b.content === "string" ? b.content : "");
  for (const r of rows) {
    if (r.role === "user") {
      const t = r.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
      if (t) {
        cur = null;
        out.push({ who: "jurek", text: t });
      }
      continue;
    }
    if (!cur) out.push((cur = { who: "claude", text: "", tools: [], tasks: [], lessons: [] }));
    for (const b of r.content) {
      if (b.type === "text" && b.text) cur.text += (cur.text ? "\n\n" : "") + b.text;
      if (b.type === "tool_use") {
        cur.tools.push(label(b));
        const res = results.get(b.id) || "";
        const m = res.match(/#([a-f0-9]{16})/);
        if (m && b.name === "ask_agents") cur.tasks.push(m[1]);
        if (m && b.name === "save_lesson") cur.lessons.push(m[1]);
      }
    }
  }
  return out;
}

const swap = (e) => e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.RateLimitError || (e instanceof Anthropic.APIError && (e.status === 402 || /credit balance/i.test(e.message)));

async function converse(env, ctx, deps, conv, userText, send) {
  const keys = keysOf(env);
  if (!keys.length) throw new Error("Brak klucza Anthropic w Workerze.");
  const day = new Date().toISOString().slice(0, 10);
  const used = await env.DB.prepare("INSERT INTO meta (k, v) VALUES (?1, 1) ON CONFLICT(k) DO UPDATE SET v = v + 1 RETURNING v").bind(`chat:${day}`).first();
  if (used && used.v > DAY_LIMIT) throw new Error(`Dzienny limit czatu (${DAY_LIMIT} wiadomości) wyczerpany.`);
  const core = await coreContext(env);
  const now = new Date().toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const system = [
    { type: "text", text: `${RULES}\n\n${core}`, cache_control: { type: "ephemeral" } },
    { type: "text", text: `Teraz: ${now} (Warszawa). ${await deps.presence(env)}` },
  ];
  const past = await history(env, conv);
  const messages = past.map((r) => ({ role: r.role, content: r.content }));
  const userMsg = { role: "user", content: [{ type: "text", text: userText }] };
  messages.push(userMsg);
  await store(env, conv, "user", userMsg.content);
  let k = 0;
  let client = new Anthropic({ apiKey: keys[0], maxRetries: 2 });
  let jsonRetries = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    let msg;
    try {
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 32000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        system,
        tools: TOOLS,
        messages,
      });
      stream.on("text", (d) => send({ t: "d", x: d }));
      msg = await stream.finalMessage();
      jsonRetries = 0;
    } catch (e) {
      if (swap(e) && k < keys.length - 1) {
        client = new Anthropic({ apiKey: keys[++k], maxRetries: 2 });
        step--;
        continue;
      }
      if (e instanceof Anthropic.APIError || jsonRetries++ >= 2) throw e;
      step--;
      continue;
    }
    const assistant = { role: "assistant", content: msg.content };
    messages.push(assistant);
    await store(env, conv, "assistant", msg.content);
    if (msg.stop_reason === "refusal") {
      send({ t: "err", x: "Claude odmówił odpowiedzi na to pytanie." });
      return;
    }
    if (msg.stop_reason === "pause_turn") continue;
    const uses = msg.content.filter((b) => b.type === "tool_use");
    if (!uses.length) return;
    if (msg.stop_reason === "max_tokens") {
      send({ t: "err", x: "Odpowiedź urwana (limit długości)." });
      return;
    }
    const results = [];
    for (const u of uses) {
      send({ t: "tool", l: label(u) });
      try {
        results.push(await runTool(u, env, ctx, deps, send));
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: u.id, content: `Błąd narzędzia: ${e.message}`, is_error: true });
      }
    }
    const toolMsg = { role: "user", content: results };
    messages.push(toolMsg);
    await store(env, conv, "user", results);
  }
  send({ t: "err", x: "Za dużo kroków w jednej odpowiedzi." });
}

export async function chatRoute(req, env, ctx, url, deps) {
  if (!authed(req, env)) return text("no", 401);
  const parts = url.pathname.split("/").filter(Boolean);
  if (req.method === "GET" && parts.length === 1) {
    const conv = String(url.searchParams.get("conv") || "");
    if (!/^[a-z0-9]{8,40}$/.test(conv)) return text("conv", 400);
    return json({ msgs: display(await history(env, conv)) });
  }
  if (req.method === "GET" && parts[1] === "list") {
    const rows = (await env.DB.prepare("SELECT conv, min(id) AS first, max(ts) AS ts, count(*) AS n FROM chat GROUP BY conv ORDER BY ts DESC LIMIT 20").all()).results;
    const firsts = rows.length ? (await env.DB.prepare(`SELECT conv, body FROM chat WHERE id IN (${rows.map((_, i) => `?${i + 1}`).join(",")})`).bind(...rows.map((r) => r.first)).all()).results : [];
    const by = new Map(firsts.map((r) => [r.conv, JSON.parse(r.body).find((b) => b.type === "text")?.text || ""]));
    return json({ convs: rows.map((r) => ({ conv: r.conv, ts: r.ts, title: (by.get(r.conv) || "").slice(0, 80) })) });
  }
  if (req.method === "POST" && parts.length === 1) {
    const j = await readJSON(req);
    const conv = String(j?.conv || "");
    const msg = String(j?.text || "").trim();
    if (!/^[a-z0-9]{8,40}$/.test(conv) || !msg || msg.length > 12000) return text("bad request", 400);
    const { readable, writable } = new TransformStream();
    const w = writable.getWriter();
    const send = (o) => w.write(te.encode(`data: ${JSON.stringify(o)}\n\n`)).catch(() => {});
    const run = converse(env, ctx, deps, conv, msg, send)
      .catch((e) => send({ t: "err", x: e instanceof Anthropic.APIError ? `Claude API: ${e.status} ${String(e.message).slice(0, 160)}` : String(e.message || e).slice(0, 300) }))
      .finally(async () => {
        await send({ t: "end" });
        await w.close().catch(() => {});
      });
    ctx.waitUntil(run);
    return new Response(readable, { headers: { ...CORS, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" } });
  }
  return text("not found", 404);
}
