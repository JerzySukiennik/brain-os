/* Gzowo Link WhatsApp: a linked-device session through Baileys on MacPetite, the local message store, and the read and send calls Gzowo Bridge forwards from Houston. */
import { chmodSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import makeWASocket, { Browsers, DisconnectReason, fetchLatestBaileysVersion, getContentType, jidNormalizedUser, normalizeMessageContent, useMultiFileAuthState } from "baileys";
import pino from "pino";
import QRCode from "qrcode";
import { openStore } from "./wastore.mjs";

const HOUR = 3600000;
const norm = (jid) => (jid ? jidNormalizedUser(jid) : "");
const stamp = (t) => { const n = typeof t === "number" ? t : Number(t?.toString?.() || 0); return n > 0 ? n * 1000 : Date.now(); };
const usable = (jid) => !!jid && (jid.endsWith("@g.us") || jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid"));

function textOf(message) {
  const c = normalizeMessageContent(message);
  if (!c) return "";
  const type = getContentType(c);
  if (c.conversation) return c.conversation;
  if (c.extendedTextMessage?.text) return c.extendedTextMessage.text;
  if (c.imageMessage) return ["[zdjęcie]", c.imageMessage.caption].filter(Boolean).join(" ");
  if (c.videoMessage) return ["[film]", c.videoMessage.caption].filter(Boolean).join(" ");
  if (c.audioMessage) return "[wiadomość głosowa]";
  if (c.documentMessage) return ["[plik]", c.documentMessage.fileName || c.documentMessage.caption].filter(Boolean).join(" ");
  if (c.locationMessage || c.liveLocationMessage) return "[lokalizacja]";
  if (c.contactMessage) return ["[kontakt]", c.contactMessage.displayName].filter(Boolean).join(" ");
  const poll = c.pollCreationMessage || c.pollCreationMessageV2 || c.pollCreationMessageV3;
  if (poll) return `[ankieta] ${poll.name || ""}: ${(poll.options || []).map((o) => o.optionName).join(", ")}`.trim();
  return type === "albumMessage" ? "[album zdjęć]" : "";
}

export function startWhatsApp({ home, log, onIncoming, onState }) {
  const AUTH = join(home, "wa-auth");
  mkdirSync(AUTH, { recursive: true });
  chmodSync(AUTH, 0o700);
  const store = openStore(join(home, "wa.db"));
  const S = { state: "connecting", qr: "", retry: 2000, sends: [] };
  let sock = null;

  const setState = (state) => { S.state = state; onState?.(state); };

  function keep(m, live) {
    const key = m.key || {};
    const chat = norm(key.remoteJid);
    if (!usable(chat) || !key.id) return null;
    const group = chat.endsWith("@g.us");
    if (!group && key.remoteJidAlt) {
      const alt = norm(key.remoteJidAlt);
      if (chat.endsWith("@lid") && alt.endsWith("@s.whatsapp.net")) store.link(chat, alt);
      if (alt.endsWith("@lid") && chat.endsWith("@s.whatsapp.net")) store.link(alt, chat);
    }
    const sender = key.fromMe ? "" : group ? norm(key.participant) : chat;
    if (group && key.participant && key.participantAlt) {
      const a = norm(key.participant), b = norm(key.participantAlt);
      if (a.endsWith("@lid") && b.endsWith("@s.whatsapp.net")) store.link(a, b);
      if (b.endsWith("@lid") && a.endsWith("@s.whatsapp.net")) store.link(b, a);
    }
    if (!key.fromMe && sender && m.pushName) store.setName(sender, m.pushName, false);
    const text = textOf(m.message);
    if (!text) return null;
    const ts = stamp(m.messageTimestamp);
    const fresh = store.addMessage({ chat, id: key.id, ts, sender, me: !!key.fromMe, text, incoming: live && !key.fromMe });
    return fresh ? { chat: store.canon(chat), sender, ts, text, me: !!key.fromMe } : null;
  }

  async function groups() {
    try {
      const all = await sock.groupFetchAllParticipating();
      for (const g of Object.values(all)) {
        store.touch(g.id, { name: g.subject, group: true });
        for (const p of g.participants || []) {
          const lid = p.lid || (String(p.id).endsWith("@lid") ? p.id : ""), pn = p.phoneNumber || (String(p.id).endsWith("@s.whatsapp.net") ? p.id : "");
          if (lid && pn) store.link(norm(lid), norm(pn));
          if (p.name || p.notify) store.setName(norm(p.id), p.name || p.notify, !!p.name);
        }
      }
      log("wa groups", Object.keys(all).length);
    } catch (err) {
      log("wa groups failed", String(err?.message || err));
    }
  }

  function contacts(list, strong) {
    for (const c of list || []) {
      const id = norm(c.id);
      if (c.lid && c.phoneNumber) store.link(norm(c.lid), norm(c.phoneNumber));
      else if (c.lid && id.endsWith("@s.whatsapp.net")) store.link(norm(c.lid), id);
      else if (c.phoneNumber && id.endsWith("@lid")) store.link(id, norm(c.phoneNumber));
      if (c.name) store.setName(id, c.name, true);
      else if (c.notify || c.verifiedName) store.setName(id, c.notify || c.verifiedName, strong);
    }
  }

  async function connect() {
    const { state, saveCreds } = await useMultiFileAuthState(AUTH);
    setState("connecting");
    const latest = await fetchLatestBaileysVersion().catch(() => null);
    sock = makeWASocket({
      auth: state,
      ...(latest?.version ? { version: latest.version } : {}),
      logger: pino({ level: "silent" }),
      browser: Browsers.macOS("Chrome"),
      syncFullHistory: true,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      getMessage: async (key) => { const text = store.textById(norm(key.remoteJid), key.id); return text ? { conversation: text } : undefined; },
    });
    const mine = sock;
    sock.ev.on("creds.update", saveCreds);
    sock.ev.on("connection.update", async (u) => {
      if (mine !== sock) return;
      if (u.qr) {
        S.qr = await QRCode.toString(u.qr, { type: "svg", margin: 2 });
        setState("qr");
      }
      if (u.connection === "open") {
        S.qr = "";
        S.retry = 2000;
        store.setOwn(norm(sock.user?.id), norm(sock.user?.lid));
        setState("open");
        log("wa open");
        groups();
      }
      if (u.connection === "close") {
        const code = u.lastDisconnect?.error?.output?.statusCode;
        log("wa closed", code || "");
        S.qr = "";
        if (code === DisconnectReason.loggedOut) {
          rmSync(AUTH, { recursive: true, force: true });
          mkdirSync(AUTH, { recursive: true });
          chmodSync(AUTH, 0o700);
          setState("logged_out");
        } else setState("connecting");
        const wait = code === DisconnectReason.restartRequired ? 200 : S.retry;
        S.retry = Math.min(60000, S.retry * 2);
        setTimeout(() => connect().catch((err) => log("wa failed", String(err?.message || err))), wait);
      }
    });
    sock.ev.on("messaging-history.set", ({ chats, contacts: people, messages, lidPnMappings }) => {
      for (const m of lidPnMappings || []) store.link(norm(m.lid), norm(m.pn));
      contacts(people, false);
      for (const c of chats || []) {
        const id = norm(c.id);
        if (!usable(id)) continue;
        if (c.lidJid && c.pnJid) store.link(norm(c.lidJid), norm(c.pnJid));
        store.touch(id, { name: id.endsWith("@g.us") ? c.name : "", last: c.conversationTimestamp ? stamp(c.conversationTimestamp) : 0, unread: c.unreadCount ?? undefined });
        if (!id.endsWith("@g.us") && (c.name || c.displayName)) store.setName(id, c.name || c.displayName, false);
      }
      let kept = 0;
      for (const m of messages || []) if (keep(m, false)) kept++;
      log("wa history", (chats || []).length, "chats,", kept, "messages");
    });
    sock.ev.on("lid-mapping.update", (m) => store.link(norm(m.lid), norm(m.pn)));
    sock.ev.on("contacts.upsert", (list) => contacts(list, false));
    sock.ev.on("contacts.update", (list) => contacts(list, false));
    sock.ev.on("chats.upsert", (list) => { for (const c of list) if (usable(norm(c.id))) store.touch(norm(c.id), { name: String(c.id).endsWith("@g.us") ? c.name : "", unread: c.unreadCount ?? undefined }); });
    sock.ev.on("chats.update", (list) => { for (const c of list) if (c.id && usable(norm(c.id)) && c.unreadCount !== undefined && c.unreadCount !== null) store.touch(norm(c.id), { unread: c.unreadCount }); });
    sock.ev.on("groups.upsert", (list) => { for (const g of list) store.touch(g.id, { name: g.subject, group: true }); });
    sock.ev.on("groups.update", (list) => { for (const g of list) if (g.id && g.subject) store.touch(g.id, { name: g.subject, group: true }); });
    sock.ev.on("messages.update", (list) => { for (const u of list || []) if (u.key?.fromMe && u.key.id && u.update?.status) store.ack(norm(u.key.remoteJid), u.key.id, +u.update.status); });
    sock.ev.on("messages.upsert", ({ messages, type }) => {
      for (const m of messages || []) {
        const live = type === "notify";
        const got = keep(m, live);
        if (!got || !live || got.me || Date.now() - got.ts > 30 * 60000) continue;
        try { onIncoming?.(got); } catch (err) { log("wa incoming failed", String(err?.message || err)); }
      }
    });
  }

  function online() {
    if (S.state !== "open" || !sock) throw new Error(S.state === "qr" || S.state === "logged_out" ? "WhatsApp na MacPetite czeka na zeskanowanie kodu QR (Połączone urządzenia w telefonie)." : "Łącze WhatsApp na MacPetite łączy się. Spróbuj za chwilę.");
  }

  async function target(query) {
    const hit = store.find(query || "");
    if (hit.chat) return { jid: hit.chat.jid, title: hit.chat.title };
    const digits = String(query || "").replace(/\D/g, "");
    if (digits.length >= 9 && !hit.candidates.length) {
      const full = digits.length === 9 ? `48${digits}` : digits;
      const [found] = await sock.onWhatsApp(`${full}@s.whatsapp.net`);
      if (found?.exists) return { jid: norm(found.jid), title: `+${full}` };
      throw new Error(`Numer +${full} nie ma WhatsAppa.`);
    }
    if (hit.candidates.length) throw new Error(`„${query}” pasuje do kilku czatów: ${hit.candidates.join(", ")}. Podaj dokładniej.`);
    throw new Error(`Nie mam w WhatsAppie czatu „${query}”. Podaj numer z kierunkowym albo sprawdź whatsapp_chats.`);
  }

  function budget() {
    const hour = Date.now() - HOUR;
    S.sends = S.sends.filter((t) => t > hour);
    if (S.sends.length >= 30) throw new Error("Za dużo wiadomości WhatsApp w ciągu godziny, wstrzymuję wysyłanie dla bezpieczeństwa konta.");
    S.sends.push(Date.now());
  }

  async function deliver(to, content, textForStore) {
    online();
    const t = await target(to);
    budget();
    const done = await sock.sendMessage(t.jid, content);
    const id = done?.key?.id || "";
    if (id) store.addMessage({ chat: t.jid, id, ts: Date.now(), sender: "", me: true, text: textForStore });
    let acked = false;
    for (let i = 0; i < 25 && id && !(acked = store.acked(t.jid, id)); i++) await new Promise((r) => setTimeout(r, 200));
    return { chat: t.title, acked };
  }

  connect().catch((err) => { log("wa failed", String(err?.message || err)); setTimeout(() => connect().catch(() => {}), 5000); });

  return {
    store,
    state: () => S.state,
    qr: () => S.qr,
    chats(query, limit) { online(); return store.chats(query || "", Math.min(80, +limit || 30)); },
    read(chat, hours, limit) { online(); return store.read(chat || "", Date.now() - Math.min(720, Math.max(1, +hours || 48)) * HOUR, Math.min(300, +limit || 120)); },
    async send(to, text) {
      const body = String(text || "").trim();
      if (!body) throw new Error("Pusta wiadomość.");
      return deliver(to, { text: body }, body);
    },
    async sendMedia(to, file, caption, video) {
      const cap = String(caption || "").trim();
      const media = video ? { video: readFileSync(file) } : { image: readFileSync(file) };
      return deliver(to, { ...media, ...(cap ? { caption: cap } : {}) }, [video ? "[film]" : "[zdjęcie]", cap].filter(Boolean).join(" "));
    },
  };
}
