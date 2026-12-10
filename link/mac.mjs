/* Gzowo Link on MacPetite: iMessage history from chat.db and sending through Messages, the Contacts book, and photos from the iCloud Photos library, all read straight from their databases without touching the screen. */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const HOME = homedir();
const CHAT_DB = join(HOME, "Library/Messages/chat.db");
const BOOK = join(HOME, "Library/Application Support/AddressBook");
const LIBRARY = join(HOME, "Pictures/Photos Library.photoslibrary");
const OUTBOX = join(HOME, "Pictures/Gzowo Link");
const APPLE = 978307200;
const HOUR = 3600000;

const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/\s+/g, " ").trim();
const tail = (s) => String(s || "").replace(/\D/g, "").slice(-9);
const openRO = (file) => new DatabaseSync(file, { readOnly: true });

export function run(cmd, args, timeout = 60000) {
  return new Promise((resolve, reject) => execFile(cmd, args, { timeout, maxBuffer: 8 << 20 }, (err, out, serr) => (err ? reject(Object.assign(new Error(String(serr || err.message).trim().slice(0, 400)), { timedOut: !!err.killed })) : resolve(String(out).trim()))));
}
const osa = (script, args = [], timeout) => run("/usr/bin/osascript", ["-e", script, ...args], timeout);

function books() {
  const files = [join(BOOK, "AddressBook-v22.abcddb")];
  try { for (const d of readdirSync(join(BOOK, "Sources"))) files.push(join(BOOK, "Sources", d, "AddressBook-v22.abcddb")); } catch (err) {}
  return files.filter((f) => existsSync(f));
}

let cache = { at: 0, people: [], byTail: new Map(), byMail: new Map() };
export function people() {
  if (cache.at > Date.now() - 10 * 60000) return cache;
  const list = [];
  for (const file of books()) {
    let db;
    try {
      db = openRO(file);
      const rows = db.prepare("SELECT Z_PK id, ZFIRSTNAME f, ZLASTNAME l, ZNICKNAME n, ZORGANIZATION o FROM ZABCDRECORD WHERE ZFIRSTNAME IS NOT NULL OR ZLASTNAME IS NOT NULL OR ZORGANIZATION IS NOT NULL OR ZNICKNAME IS NOT NULL").all();
      const phones = db.prepare("SELECT ZOWNER o, ZFULLNUMBER v FROM ZABCDPHONENUMBER WHERE ZFULLNUMBER IS NOT NULL").all();
      const mails = db.prepare("SELECT ZOWNER o, ZADDRESS v FROM ZABCDEMAILADDRESS WHERE ZADDRESS IS NOT NULL").all();
      for (const r of rows) {
        const name = [r.f, r.l].filter(Boolean).join(" ") || r.o || r.n;
        list.push({ name, nick: r.n || "", phones: phones.filter((p) => p.o === r.id).map((p) => p.v), emails: mails.filter((m) => m.o === r.id).map((m) => m.v) });
      }
    } catch (err) {
    } finally {
      try { db?.close(); } catch (err) {}
    }
  }
  const byTail = new Map(), byMail = new Map();
  for (const p of list) {
    for (const ph of p.phones) if (tail(ph).length === 9) byTail.set(tail(ph), p.name);
    for (const m of p.emails) byMail.set(m.toLowerCase(), p.name);
  }
  cache = { at: Date.now(), people: list, byTail, byMail };
  return cache;
}

function nameOf(handle) {
  const c = people();
  if (!handle) return "";
  if (handle.includes("@")) return c.byMail.get(handle.toLowerCase()) || handle;
  return c.byTail.get(tail(handle)) || handle;
}

export function findPeople(query) {
  const want = fold(query);
  if (!want) return [];
  return people().people.filter((p) => fold(`${p.name} ${p.nick}`).includes(want)).slice(0, 12);
}

function bodyOf(row) {
  if (row.text && row.text.trim()) return row.text.trim();
  if (row.attributedBody) {
    const buf = Buffer.from(row.attributedBody);
    const at = buf.indexOf("NSString");
    if (at >= 0) {
      let i = at + 8;
      while (i < buf.length && buf[i] !== 0x2b) i++;
      i++;
      let len = buf[i++];
      if (len === 0x81) { len = buf.readUInt16LE(i); i += 2; }
      else if (len === 0x82) { len = buf.readUInt32LE(i); i += 4; }
      const s = buf.subarray(i, i + len).toString("utf8").trim();
      if (s) return s;
    }
  }
  return row.att ? "[załącznik]" : "";
}

function chatRows(db) {
  const chats = db.prepare(`SELECT c.ROWID id, c.guid guid, c.chat_identifier ident, c.display_name dname, c.style style, c.service_name service,
    (SELECT max(m.date) / 1000000 FROM chat_message_join j JOIN message m ON m.ROWID = j.message_id WHERE j.chat_id = c.ROWID) last,
    (SELECT count(*) FROM chat_message_join j JOIN message m ON m.ROWID = j.message_id WHERE j.chat_id = c.ROWID AND m.is_from_me = 0 AND m.is_read = 0 AND m.item_type = 0 AND m.associated_message_type = 0) unread
    FROM chat c`).all();
  const members = db.prepare("SELECT h.id handle FROM chat_handle_join ch JOIN handle h ON h.ROWID = ch.handle_id WHERE ch.chat_id = ?");
  const merged = new Map();
  for (const c of chats) {
    if (!c.last) continue;
    const group = c.style === 43;
    const handles = members.all(c.id).map((r) => r.handle);
    const title = c.dname || (group ? handles.map(nameOf).join(", ") || "Grupa" : nameOf(c.ident));
    const key = group ? c.guid : `p:${c.ident.includes("@") ? c.ident.toLowerCase() : tail(c.ident)}`;
    const row = merged.get(key) || { title, group, ids: [], guids: [], handles: new Set(), last: 0, unread: 0, ident: c.ident };
    row.ids.push(c.id);
    row.guids.push({ guid: c.guid, service: c.service, last: c.last });
    for (const h of handles) row.handles.add(h);
    row.last = Math.max(row.last, c.last);
    row.unread += c.unread;
    merged.set(key, row);
  }
  return [...merged.values()].sort((a, b) => b.last - a.last);
}

const when = (appleMs) => Math.round(appleMs + APPLE * 1000);

function pick(rows, query) {
  const want = fold(query);
  const digits = tail(query);
  if (!want) return { candidates: [] };
  const hit = (r) => fold(r.title) === want || (digits.length === 9 && [...r.handles, r.ident].some((h) => tail(h) === digits)) || [...r.handles, r.ident].some((h) => String(h).toLowerCase() === want);
  const exact = rows.filter(hit);
  const found = exact.length ? exact : rows.filter((r) => fold(r.title).includes(want));
  if (found.length === 1) return { chat: found[0] };
  return { candidates: [...new Set(found.map((r) => r.title))].slice(0, 8) };
}

export function imsgChats(query, limit) {
  const db = openRO(CHAT_DB);
  try {
    const want = fold(query);
    return chatRows(db).filter((r) => !want || fold(r.title).includes(want)).slice(0, Math.min(60, +limit || 25)).map((r) => ({ name: r.title, group: r.group, last: when(r.last), unread: r.unread }));
  } finally {
    db.close();
  }
}

export function imsgRead(query, hours, limit) {
  const db = openRO(CHAT_DB);
  try {
    const got = pick(chatRows(db), query);
    if (!got.chat) return { candidates: got.candidates };
    const since = BigInt(Math.round((Date.now() - Math.min(720, Math.max(1, +hours || 48)) * HOUR) / 1000 - APPLE)) * 1000000000n;
    const ph = got.chat.ids.map(() => "?").join(",");
    const rows = db.prepare(`SELECT m.text text, m.attributedBody attributedBody, m.date / 1000000 date, m.is_from_me me, h.id handle, m.cache_has_attachments att
      FROM chat_message_join j JOIN message m ON m.ROWID = j.message_id LEFT JOIN handle h ON h.ROWID = m.handle_id
      WHERE j.chat_id IN (${ph}) AND m.date >= ? AND m.item_type = 0 AND m.associated_message_type = 0 ORDER BY m.date DESC LIMIT ?`).all(...got.chat.ids, since, Math.min(300, +limit || 120));
    return { chat: got.chat.title, group: got.chat.group, messages: rows.reverse().map((r) => ({ ts: when(r.date), from: r.me ? "Jurek" : nameOf(r.handle) || got.chat.title, me: !!r.me, text: bodyOf(r) })).filter((m) => m.text) };
  } finally {
    db.close();
  }
}

const SEND_CHAT = `on run argv
tell application "Messages" to send (item 2 of argv) to chat id (item 1 of argv)
end run`;
const SEND_BUDDY = `on run argv
tell application "Messages"
set svc to 1st account whose service type = iMessage
send (item 2 of argv) to participant (item 1 of argv) of svc
end tell
end run`;
const SEND_FILE_CHAT = `on run argv
tell application "Messages" to send (POSIX file (item 2 of argv)) to chat id (item 1 of argv)
end run`;
const SEND_FILE_BUDDY = `on run argv
tell application "Messages"
set svc to 1st account whose service type = iMessage
send (POSIX file (item 2 of argv)) to participant (item 1 of argv) of svc
end tell
end run`;

function route(to) {
  const db = openRO(CHAT_DB);
  let got;
  try { got = pick(chatRows(db), to); } finally { db.close(); }
  if (got.chat) {
    const best = got.chat.guids.filter((g) => g.service === "iMessage").sort((a, b) => b.last - a.last)[0] || got.chat.guids.sort((a, b) => b.last - a.last)[0];
    return { chat: best.guid, label: got.chat.title };
  }
  if (got.candidates?.length) throw new Error(`„${to}” pasuje do kilku rozmów: ${got.candidates.join(", ")}. Podaj dokładniej.`);
  const raw = String(to || "").trim();
  if (raw.includes("@") || tail(raw).length === 9) {
    const digits = raw.replace(/[^\d+]/g, "");
    return { buddy: raw.includes("@") ? raw : digits.startsWith("+") ? digits : digits.length === 9 ? `+48${digits}` : `+${digits}`, label: raw };
  }
  const hits = findPeople(raw).filter((p) => p.phones.length || p.emails.length);
  if (hits.length > 1) throw new Error(`„${to}” pasuje do kilku kontaktów: ${hits.map((p) => p.name).join(", ")}. Podaj dokładniej.`);
  if (!hits.length) throw new Error(`Nie ma rozmowy ani kontaktu „${to}”. Podaj numer z kierunkowym.`);
  const ph = hits[0].phones[0];
  return { buddy: ph ? (tail(ph).length === 9 && !ph.trim().startsWith("+") ? `+48${tail(ph)}` : ph.replace(/[^\d+]/g, "")) : hits[0].emails[0], label: hits[0].name };
}

export async function imsgSend(to, text) {
  const body = String(text || "").trim();
  if (!body) throw new Error("Pusta wiadomość.");
  const r = route(to);
  if (r.chat) await osa(SEND_CHAT, [r.chat, body]);
  else await osa(SEND_BUDDY, [r.buddy, body]);
  return { to: r.label };
}

export async function imsgSendFile(to, file) {
  const r = route(to);
  if (r.chat) await osa(SEND_FILE_CHAT, [r.chat, file]);
  else await osa(SEND_FILE_BUDDY, [r.buddy, file]);
  return { to: r.label };
}

function photosDb() {
  return openRO(join(LIBRARY, "database/Photos.sqlite"));
}

export function photosSearch({ query, from, to, limit }) {
  const db = photosDb();
  try {
    const start = from ? Date.parse(`${from}T00:00:00`) / 1000 - APPLE : 0;
    const end = to ? Date.parse(`${to}T23:59:59`) / 1000 - APPLE : 9e9;
    const rows = db.prepare(`SELECT a.ZUUID uuid, a.ZDATECREATED d, a.ZKIND kind, a.ZFILENAME file, a.ZLATITUDE lat, a.ZLONGITUDE lon, a.ZFAVORITE fav,
      aa.ZORIGINALFILENAME orig, aa.ZTITLE title, aa.ZASSETDESCRIPTION descr, mo.ZTITLE mt, mo.ZSUBTITLE ms
      FROM ZASSET a LEFT JOIN ZADDITIONALASSETATTRIBUTES aa ON aa.ZASSET = a.Z_PK LEFT JOIN ZMOMENT mo ON mo.Z_PK = a.ZMOMENT
      WHERE a.ZTRASHEDSTATE = 0 AND a.ZHIDDEN = 0 AND a.ZDATECREATED BETWEEN ? AND ? ORDER BY a.ZDATECREATED DESC LIMIT 2000`).all(start, end);
    let faces = new Map();
    try {
      for (const f of db.prepare("SELECT a.ZUUID uuid, p.ZFULLNAME name FROM ZDETECTEDFACE df JOIN ZPERSON p ON p.Z_PK = df.ZPERSON JOIN ZASSET a ON a.Z_PK = df.ZASSET WHERE p.ZFULLNAME IS NOT NULL AND p.ZFULLNAME != ''").all()) faces.set(f.uuid, [...(faces.get(f.uuid) || []), f.name]);
    } catch (err) {}
    const want = fold(query);
    const out = [];
    for (const r of rows) {
      const words = [r.title, r.descr, r.mt, r.ms, r.orig, ...(faces.get(r.uuid) || [])].filter(Boolean).join(" ");
      if (want && !fold(words).includes(want)) continue;
      out.push({
        id: r.uuid,
        date: new Date((r.d + APPLE) * 1000).toISOString().slice(0, 16).replace("T", " "),
        kind: r.kind === 1 ? "film" : /\.png$/i.test(r.file || "") ? "zrzut lub grafika" : "zdjęcie",
        ...(r.mt || r.ms ? { place: [r.mt, r.ms].filter(Boolean).join(", ") } : {}),
        ...(faces.get(r.uuid) ? { people: faces.get(r.uuid) } : {}),
        ...(r.title || r.descr ? { caption: [r.title, r.descr].filter(Boolean).join(" ") } : {}),
        ...(r.fav ? { favorite: true } : {}),
      });
      if (out.length >= Math.min(40, +limit || 12)) break;
    }
    return { total: rows.length, photos: out };
  } finally {
    db.close();
  }
}

function derivative(uuid) {
  const dir = join(LIBRARY, "resources/derivatives", uuid[0]);
  const names = existsSync(dir) ? readdirSync(dir).filter((n) => n.startsWith(uuid)) : [];
  const masters = join(LIBRARY, "resources/derivatives/masters", uuid[0]);
  if (existsSync(masters)) for (const n of readdirSync(masters).filter((n) => n.startsWith(uuid))) names.push(`masters/${uuid[0]}/${n}`);
  const full = names.map((n) => (n.startsWith("masters/") ? join(LIBRARY, "resources/derivatives", n) : join(dir, n))).filter((f) => /\.jpe?g$/i.test(f));
  return full.sort((a, b) => statSync(b).size - statSync(a).size)[0] || "";
}

const EXPORT_CURRENT = `on run argv
tell application "Photos"
set m to media item id (item 1 of argv)
export {m} to (POSIX file (item 2 of argv))
end tell
end run`;

let photosLine = Promise.resolve();

function photosExport(uuid, dir, originals, wait) {
  const job = photosLine.then(async () => {
    try {
      await osa(originals ? EXPORT : EXPORT_CURRENT, [`${uuid}/L0/001`, dir], wait);
    } catch (err) {
      if (err.timedOut) await run("/usr/bin/pkill", ["-x", "Photos"], 5000).catch(() => {});
      if (!readdirSync(dir).length) throw err;
    }
    return readdirSync(dir).map((n) => join(dir, n))[0] || "";
  });
  photosLine = job.catch(() => {});
  return job;
}

export async function thumbnail(uuid, size = 480, wait = 20000) {
  if (!/^[0-9A-F-]{36}$/i.test(uuid)) return null;
  mkdirSync(OUTBOX, { recursive: true });
  const tmp = join(OUTBOX, `thumb-${uuid}`);
  const outFile = join(OUTBOX, `thumb-${uuid}.jpg`);
  let src = derivative(uuid);
  try {
    if (!src) {
      rmSync(tmp, { recursive: true, force: true });
      mkdirSync(tmp, { recursive: true });
      src = await photosExport(uuid, tmp, false, wait);
      if (!src) return null;
      if (/\.(mov|mp4|m4v)$/i.test(src)) {
        await run("/usr/bin/qlmanage", ["-t", "-s", String(size), "-o", tmp, src], wait);
        const png = readdirSync(tmp).find((n) => n.endsWith(".png"));
        if (!png) return null;
        src = join(tmp, png);
      }
    }
    await run("/usr/bin/sips", ["-s", "format", "jpeg", "-s", "formatOptions", "70", "-Z", String(size), src, "--out", outFile]);
    return readFileSync(outFile).toString("base64");
  } finally {
    rmSync(outFile, { force: true });
    rmSync(tmp, { recursive: true, force: true });
  }
}

const EXPORT = `on run argv
tell application "Photos"
set m to media item id (item 1 of argv)
export {m} to (POSIX file (item 2 of argv)) with using originals
end tell
end run`;

export async function photoFile(uuid) {
  if (!/^[0-9A-F-]{36}$/i.test(uuid)) throw new Error("Zły identyfikator zdjęcia, weź id z photos_search.");
  mkdirSync(OUTBOX, { recursive: true });
  for (const n of readdirSync(OUTBOX)) if (Date.now() - statSync(join(OUTBOX, n)).mtimeMs > 24 * HOUR) rmSync(join(OUTBOX, n), { force: true, recursive: true });
  const dir = join(OUTBOX, uuid);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let src = "";
  try {
    src = await photosExport(uuid, dir, true, 150000);
  } catch (err) {
    src = derivative(uuid);
    if (!src) throw new Error(`Nie udało się wyjąć zdjęcia z biblioteki: ${err.message}`);
  }
  if (!src) src = derivative(uuid);
  if (!src) throw new Error("Zdjęcia nie ma jeszcze na MacPetite (iCloud go nie pobrał).");
  if (/\.(mov|mp4|m4v)$/i.test(src)) return { file: src, video: true };
  const out = join(dir, `${uuid}.jpg`);
  await run("/usr/bin/sips", ["-s", "format", "jpeg", "-s", "formatOptions", "85", "-Z", "2560", src, "--out", out]);
  return { file: out, video: false };
}

export async function checkAccess() {
  const out = {};
  const probe = (name, fn) => { try { fn(); out[name] = "ok"; } catch (err) { out[name] = String(err?.message || err).slice(0, 80); } };
  probe("messages", () => { const db = openRO(CHAT_DB); db.prepare("SELECT count(*) n FROM chat").get(); db.close(); });
  probe("photos", () => { const db = photosDb(); db.prepare("SELECT count(*) n FROM ZASSET").get(); db.close(); });
  probe("contacts", () => { if (!people().people.length) throw new Error("pusto"); });
  for (const [name, script] of [["messagesApp", 'tell application "Messages" to get connection status of 1st account whose service type = iMessage'], ["photosApp", 'tell application "Photos" to get name of 1st album']]) {
    try { await osa(script, [], 120000); out[name] = "ok"; } catch (err) { out[name] = String(err?.message || err).slice(0, 80); }
  }
  return out;
}
