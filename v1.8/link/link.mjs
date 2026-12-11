/* Gzowo Link: the 24/7 program on MacPetite. Holds a socket to Gzowo Bridge and answers Houston's calls for WhatsApp, iMessage, Contacts and Photos, and watches the school chats so confirmed school events land in the !SZKOŁA calendar. */
import { createHmac } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { startWhatsApp } from "./wa.mjs";
import { checkAccess, findPeople, imsgChats, imsgRead, imsgSend, imsgSendFile, photoFile, photosSearch, thumbnail } from "./mac.mjs";
import { openCalendar } from "./cal.mjs";

const HOME = process.env.GZOWO_LINK_HOME || join(homedir(), ".gzowo-link");
const API = process.env.GZOWO_LINK_API || "https://brain-os.kalakasanyt.workers.dev";
const PORT = +(process.env.GZOWO_LINK_PORT || 21431);
const MIN = 60000;
const HOUR = 60 * MIN;
mkdirSync(HOME, { recursive: true });
chmodSync(HOME, 0o700);

const TOKEN = readFileSync(join(HOME, "token"), "utf8").trim();
const CONFIG = existsSync(join(HOME, "config.json")) ? JSON.parse(readFileSync(join(HOME, "config.json"), "utf8")) : {};
const SCHOOL = new Set(CONFIG.school || []);
const log = (...a) => process.stdout.write(`${new Date().toISOString().slice(0, 19)} ${a.join(" ")}\n`);
for (const name of ["log", "info", "warn", "error", "debug", "trace"]) console[name] = () => {};

const cal = CONFIG.icloudUser && existsSync(join(HOME, "icloud.keys")) ? openCalendar({ home: HOME, user: CONFIG.icloudUser, log }) : null;
const waiting = new Map();
let bridge = null;
let retry = 2000;
let dialed = 0;
let redial = null;

const wa = startWhatsApp({
  home: HOME,
  log,
  onIncoming: (got) => {
    if (SCHOOL.has(got.chat)) schedule(got.chat, got.ts);
    event("mail-in", `WhatsApp: ${chatTitle(got.chat)}`, "whatsapp");
  },
  onState: () => hello(),
});

function send(body) {
  try { if (bridge && bridge.readyState === 1) bridge.send(JSON.stringify(body)); } catch (err) {}
}

function chatTitle(jid) {
  try { return wa.store.list().find((c) => c.jid === jid)?.title || "czat"; } catch (err) { return "czat"; }
}

const lastEvent = new Map();
function event(kind, label, ref) {
  const k = `${kind}:${label}`;
  if (Date.now() - (lastEvent.get(k) || 0) < 20000) return;
  lastEvent.set(k, Date.now());
  if (lastEvent.size > 200) lastEvent.clear();
  send({ t: "event", kind, label: String(label).slice(0, 80), ref });
}

function hello() {
  send({ t: "hello", host: hostname().replace(/\.local$/, ""), wa: wa.state(), school: SCHOOL.size, calendar: !!cal, at: Date.now() });
}

async function api(path, body) {
  const res = await fetch(`${API}${path}`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json();
}

function schedule(jid, ts) {
  const now = Date.now();
  const w = waiting.get(jid) || { first: now, since: ts };
  w.since = Math.min(w.since, ts);
  clearTimeout(w.timer);
  w.timer = setTimeout(() => { waiting.delete(jid); watch(jid, w.since).catch((err) => log("watch failed", String(err?.message || err).slice(0, 200))); }, Math.max(5000, Math.min(90000, w.first + 4 * MIN - now)));
  waiting.set(jid, w);
}

const shift = (day, by) => new Date(Date.parse(`${day}T12:00:00Z`) + by * 86400000).toISOString().slice(0, 10);

async function watch(jid, since) {
  const chat = wa.store.byJid(jid);
  if (!chat) return;
  const recent = wa.store.readJid(jid, Date.now() - 48 * HOUR, 25);
  const fresh = recent.filter((m) => !m.me && m.ts >= since - 1000);
  if (!fresh.length) return;
  let upcoming = [];
  let calendarError = "";
  const today = cal ? cal.today() : new Date().toISOString().slice(0, 10);
  if (cal) {
    try { upcoming = await cal.events(shift(today, -1), shift(today, 120)); } catch (err) { calendarError = String(err?.message || err); }
  }
  const verdict = await api("/p/watch", {
    chat: chat.title,
    group: !!chat.grp,
    today,
    lines: recent.map((m) => ({ ts: m.ts, from: m.from, text: m.text, fresh: fresh.includes(m) })),
    upcoming,
  });
  if (!verdict.add?.length) { log("watch", chat.title, "nothing", verdict.why || ""); return; }
  const added = [], failed = [];
  for (const ev of verdict.add) {
    if (!cal || calendarError) { failed.push({ ...ev, error: calendarError || "brak kalendarza" }); continue; }
    try { await cal.add({ ...ev, notes: [ev.notes, `Z czatu „${chat.title}”, wpisał Gzowo Link.`].filter(Boolean).join("\n") }); added.push(ev); }
    catch (err) { failed.push({ ...ev, error: String(err?.message || err).slice(0, 200) }); }
  }
  log("watch", chat.title, "added", added.length, "failed", failed.length);
  await api("/p/report", { chat: chat.title, added, failed }).catch((err) => log("report failed", String(err?.message || err)));
}

function people(name) {
  const book = findPeople(name).map((p) => ({ name: p.name, phones: p.phones, emails: p.emails, source: "Kontakty" }));
  const waPeople = wa.state() === "open" ? wa.store.people(name).map((p) => ({ name: p.name, phones: [p.phone], emails: [], source: "WhatsApp" })) : [];
  const seen = new Set(book.flatMap((p) => p.phones.map((x) => x.replace(/\D/g, "").slice(-9))));
  return [...book, ...waPeople.filter((p) => !seen.has(p.phones[0].replace(/\D/g, "").slice(-9)))].slice(0, 15);
}

async function call(tool, a) {
  if (tool === "status") return { host: hostname(), wa: wa.state(), ...wa.store.counts(), school: SCHOOL.size, calendar: !!cal, waiting: waiting.size, access: await checkAccess() };
  if (tool === "wa.chats") return { chats: wa.chats(a.query, a.limit) };
  if (tool === "wa.read") return wa.read(a.chat, a.hours, a.limit);
  if (tool === "wa.send") {
    const r = await wa.send(a.chat, a.text);
    event("mail-out", `WhatsApp do ${r?.chat || a.chat}`, "whatsapp_send");
    return r;
  }
  if (tool === "im.chats") return { chats: imsgChats(a.query, a.limit) };
  if (tool === "im.read") return imsgRead(a.chat, a.hours, a.limit);
  if (tool === "im.send") {
    const r = await imsgSend(a.to, a.text);
    event("mail-out", `iMessage do ${a.to}`, "send_imessage");
    return r;
  }
  if (tool === "people.find") return { people: people(a.name) };
  if (tool === "photos.search") {
    const r = photosSearch(a);
    const thumbs = [];
    const until = Date.now() + 45000;
    for (const p of r.photos.slice(0, Math.min(4, +a.thumbs || 0))) {
      if (Date.now() > until - 4000) break;
      try { const data = await thumbnail(p.id, 480, Math.min(20000, until - Date.now())); if (data) thumbs.push({ id: p.id, data }); } catch (err) {}
    }
    return { ...r, thumbs };
  }
  if (tool === "photos.send") {
    const { file, video } = await photoFile(a.id);
    if (a.via === "imessage") {
      const r = await imsgSendFile(a.to, file);
      if (a.caption) await imsgSend(a.to, a.caption);
      return r;
    }
    return wa.sendMedia(a.to, file, a.caption, video);
  }
  throw new Error(`Łącze nie zna polecenia ${tool}.`);
}

function ticket() {
  const ts = Date.now();
  return `${ts}.${createHmac("sha256", TOKEN).update(`gzowo-link:${ts}`).digest("hex")}`;
}

function connect() {
  let ws;
  dialed = Date.now();
  try { ws = new WebSocket(`${API.replace(/^http/, "ws")}/p/ws?k=${ticket()}`); } catch (err) { return again(null); }
  bridge = ws;
  let heard = Date.now();
  let pinger = null;
  ws.addEventListener("open", () => {
    retry = 2000;
    heard = Date.now();
    log("bridge open");
    hello();
    pinger = setInterval(() => {
      if (Date.now() - heard > 75000) { log("bridge silent"); try { ws.close(); } catch (err) {} return; }
      try { ws.send("ping"); } catch (err) {}
    }, 25000);
  });
  ws.addEventListener("message", async (e) => {
    heard = Date.now();
    if (e.data === "pong" || typeof e.data !== "string") return;
    let m;
    try { m = JSON.parse(e.data); } catch (err) { return; }
    if (m.t !== "call" || !m.id) return;
    try { send({ t: "result", id: m.id, ok: true, data: await call(m.tool, m.input || {}) }); }
    catch (err) { send({ t: "result", id: m.id, ok: false, error: plain(err) }); }
  });
  ws.addEventListener("close", () => { clearInterval(pinger); again(ws); });
  ws.addEventListener("error", () => { try { ws.close(); } catch (err) {} });
}

function plain(err) {
  const msg = String(err?.message || err);
  if (/unable to open database file|authorization denied|operation not permitted/i.test(msg)) return "MacPetite nie ma jeszcze zgody na ten dostęp: Jurek musi dać łącznikowi (node) Pełny dostęp do dysku w Ustawieniach MacPetite.";
  if (/not allowed to send apple events|-1743|not authorized to send apple events/i.test(msg)) return "MacPetite nie ma jeszcze zgody Automatyzacji (Wiadomości albo Zdjęcia): Jurek musi kliknąć OK w okienku na MacPetite.";
  return msg.slice(0, 400);
}

function again(ws) {
  if (ws && bridge !== ws) return;
  bridge = null;
  const wait = retry;
  retry = Math.min(60000, retry * 2);
  clearTimeout(redial);
  redial = setTimeout(connect, wait);
}

setInterval(() => {
  if (!bridge || bridge.readyState === WebSocket.OPEN || Date.now() - dialed < 30000) return;
  const stuck = bridge;
  log("bridge stuck", stuck.readyState);
  try { stuck.close(); } catch (err) {}
  again(stuck);
}, 15000);

const PAGE = `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Gzowo Link, WhatsApp</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f5f7;color:#1d1d1f;font:16px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",sans-serif}
main{width:min(440px,calc(100vw - 48px));text-align:center;display:grid;gap:16px;justify-items:center}
h1{font:600 26px/1.15 -apple-system,"SF Pro Display",sans-serif;margin:0;letter-spacing:-.02em}
#qr{background:#fff;border-radius:20px;padding:14px;width:300px;height:300px;display:grid;place-items:center;box-shadow:0 1px 3px rgba(0,0,0,.08)}
#qr svg{width:100%;height:100%;display:block}
ol{text-align:left;margin:0;padding-left:22px;color:#424245;display:grid;gap:4px}
p{margin:0;color:#86868b}
</style></head><body><main><h1 id="title">Połącz WhatsApp z MacPetite</h1><div id="qr"></div><ol id="steps"><li>Otwórz WhatsApp na telefonie.</li><li>Ustawienia, potem Połączone urządzenia.</li><li>Połącz urządzenie i zeskanuj ten kod.</li></ol><p id="note">Kod odświeża się sam.</p></main><script>
async function tick(){try{const s=await (await fetch("/state",{cache:"no-store"})).json();const q=document.getElementById("qr");if(s.state==="open"){document.getElementById("title").textContent="WhatsApp połączony";q.style.display="none";document.getElementById("steps").style.display="none";document.getElementById("note").textContent="Gotowe. MacPetite pobiera teraz historię rozmów.";}else if(s.qr){if(q.dataset.v!==s.qr){q.dataset.v=s.qr;q.innerHTML=s.qr;}}else{document.getElementById("note").textContent="Czekam na kod z WhatsAppa.";}}catch(e){document.getElementById("note").textContent="Łącze nie odpowiada.";}setTimeout(tick,1500)}tick();
</script></body></html>`;

createServer((req, res) => {
  if (req.url === "/state") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    return res.end(JSON.stringify({ state: wa.state(), qr: wa.qr() }));
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(PAGE);
}).listen(PORT, "127.0.0.1", () => log("pairing page", `http://127.0.0.1:${PORT}/`));

process.on("unhandledRejection", (err) => log("unhandled", String(err?.message || err)));
connect();
if (process.env.GZOWO_LINK_NOCHECK !== "1") setTimeout(() => checkAccess().then((a) => log("access", JSON.stringify(a))), 5000);
