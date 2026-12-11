// Gzowo Labs hall overlay: small matte cards beside objects (agents and their threads, calendar with draggable times, shipped, limits, library, racks, mailroom, project and reel lines, parcels), reply bubbles, hover tips, the replay bar and the sound switch.
import { AG_NAME } from "./world.js?v=2";

export const AG = {
  claude: { name: "Claude", role: "Claude Code na Macu", color: "#d97757", chat: true },
  houston: { name: "Houston", role: "dot w ChatGPT: WhatsApp, Gmail, kalendarz", color: "#2d4f8f", chat: true },
  codex: { name: "Codex", role: "ChatGPT na Twojej subskrypcji, w tle na Macu", color: "#17171a", ring: true, chat: true },
  mausbot: { name: "MausBot", role: "biurko wysuwa się, gdy działa", color: "#8a6cc8" },
  otto: { name: "Otto", role: "Concierge Valet, rzadko używany", color: "#2aa197" },
  link: { name: "Gzowo Link", role: "listonosz na MacPetite", color: "#e0ae3a" },
  editor: { name: "Montażysta", role: "stanowisko montażu na linii filmów", color: "#5e7c5a" },
};

const STAGE = { pomysl: "Pomysł", material: "Materiał", montaz: "Montaż", review: "Twój review", odbior: "Odbiór", publikacja: "Publikacja" };
const PSTAGE = { pomysl: "Pomysł", budowa: "Budowa", test: "Test", deploy: "Deploy", live: "W sieci" };
const TST = { new: "czeka", taken: "w toku", followup: "odpisałeś", needs: "pyta Ciebie", done: "zrobione", failed: "nie wyszło", cancelled: "anulowane" };
const DAYS = ["niedziele", "poniedziałki", "wtorki", "środy", "czwartki", "piątki", "soboty"];
const SEND_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
const X_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const pad = (n) => String(n).padStart(2, "0");
export function hm(ts) {
  const d = new Date(ts);
  return `${d.getHours()}:${pad(d.getMinutes())}`;
}
export function ago(ts, now = Date.now()) {
  if (!ts) return "";
  const s = Math.max(0, (now - ts) / 1000);
  if (s < 50) return "przed chwilą";
  if (s < 3600) return `${Math.round(s / 60)} min temu`;
  const d = new Date(ts);
  const today = new Date(now);
  if (d.toDateString() === today.toDateString()) return `dziś ${hm(ts)}`;
  const y = new Date(now - 864e5);
  if (d.toDateString() === y.toDateString()) return `wczoraj ${hm(ts)}`;
  return `${d.getDate()}.${pad(d.getMonth() + 1)} ${hm(ts)}`;
}
function when(ts, now = Date.now()) {
  if (!ts) return "";
  const d = new Date(ts);
  const t = new Date(now);
  if (d.toDateString() === t.toDateString()) return `dziś ${hm(ts)}`;
  if (d.toDateString() === new Date(now + 864e5).toDateString()) return `jutro ${hm(ts)}`;
  return `${d.getDate()}.${pad(d.getMonth() + 1)} ${hm(ts)}`;
}
function fmtTokens(n) {
  if (!n) return "0";
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(".", ",")} mln`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} tys.`;
  return String(n);
}
export function schedText(c) {
  if (c.kind === "interval") {
    const s = c.every;
    return s % 3600 === 0 ? `co ${s / 3600 === 1 ? "godzinę" : s / 3600 + " h"}` : s % 60 === 0 ? `co ${s / 60} min` : `co ${s} s`;
  }
  if (c.kind === "plan") {
    const e = c.plan;
    const t = `${e.hour}:${pad(e.minute)}`;
    if (e.rep === "once") return `raz, ${String(e.day || "").split("-").reverse().slice(0, 2).join(".")} o ${t}`;
    if (e.rep === "weekdays") return `w dni robocze o ${t}`;
    if (e.rep === "weekly") return `w ${DAYS[e.wday % 7]} o ${t}`;
    return `codziennie o ${t}`;
  }
  if (c.kind === "cron") {
    const [mi, ho, dm, mo, dw] = String(c.cron).split(/\s+/);
    const t = /^\d+$/.test(ho) && /^\d+$/.test(mi) ? `${ho}:${pad(mi)}` : c.cron;
    if (dm !== "*" && mo === "*" && dw === "*") return `${dm}. dnia miesiąca o ${t}`;
    if (dm === "*" && dw !== "*" && /^\d$/.test(dw)) return `w ${DAYS[+dw % 7]} o ${t}`;
    if (dm === "*" && dw === "*") return `codziennie o ${t}`;
    return c.cron;
  }
  return (c.when || [])
    .map((w) => {
      const t = w.h == null ? `o :${pad(w.m)}` : `${w.h}:${pad(w.m)}`;
      if (w.wd != null) return `w ${DAYS[w.wd % 7]} ${t}`;
      if (w.d != null) return `${w.d}. dnia miesiąca ${t}`;
      return w.h == null ? `co godzinę ${t}` : `codziennie ${t}`;
    })
    .join(", ");
}

const KIND_TXT = { task: "nowa prośba", "task-taken": "wziął prośbę", "task-done": "skończył prośbę", "task-needs": "pyta o coś", "task-failed": "prośba nie wyszła", idle: "skończył turę", prompt: "dostał polecenie" };
const lastText = (a) => (KIND_TXT[a.kind] && (!a.label || /^hala/.test(a.label)) ? KIND_TXT[a.kind] : a.label || KIND_TXT[a.kind] || a.kind);

export class HallUI {
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.esc = ctx.esc;
    this.layer = document.createElement("div");
    this.layer.className = "h-layer";
    root.appendChild(this.layer);
    this.card = null;
    this.bubbles = new Map();
    this.drafts = {};
    this.tip = document.createElement("div");
    this.tip.className = "h-tip";
    this.layer.appendChild(this.tip);
    this.buildHud();
    this.buildReplay();
    this.buildSound();
    this.layer.addEventListener("click", (e) => this.click(e));
    this.layer.addEventListener("keydown", (e) => this.key(e));
    this.layer.addEventListener("input", (e) => {
      const t = e.target;
      if (t.dataset.draft) this.drafts[t.dataset.draft] = t.value;
      if (t.dataset.draft === "cal:rep") this.force();
      if (t.tagName === "TEXTAREA") {
        t.style.height = "auto";
        t.style.height = Math.min(120, t.scrollHeight) + "px";
      }
    });
  }

  buildHud() {
    const el = document.createElement("div");
    el.className = "h-hud";
    el.innerHTML = `<button class="h-chip" data-h="home"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>Cała hala</button><span class="h-chip" id="hConn"><i></i><span>Łączę</span></span>`;
    this.layer.appendChild(el);
    this.connEl = el.querySelector("#hConn");
  }

  setConn(on) {
    this.connEl.classList.toggle("on", on);
    this.connEl.querySelector("span").textContent = on ? "Na żywo" : "Odświeżam co 20 s";
  }

  buildReplay() {
    const el = document.createElement("div");
    el.className = "h-replay";
    el.innerHTML = `<button class="h-chip on" data-h="live"><i></i>Na żywo</button><button class="h-chip h-play" data-h="play"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>Odtwórz dzień</button><canvas></canvas><span class="h-time">teraz</span>`;
    this.layer.appendChild(el);
    this.rp = { el, canvas: el.querySelector("canvas"), live: el.querySelector('[data-h="live"]'), play: el.querySelector('[data-h="play"]'), time: el.querySelector(".h-time") };
    const cv = this.rp.canvas;
    let drag = false;
    const at = (e) => {
      const r = cv.getBoundingClientRect();
      const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const d0 = new Date();
      d0.setHours(0, 0, 0, 0);
      return Math.min(Date.now(), d0.getTime() + f * 864e5);
    };
    cv.addEventListener("pointerdown", (e) => {
      drag = true;
      cv.setPointerCapture(e.pointerId);
      this.ctx.replay.seek(at(e));
    });
    cv.addEventListener("pointermove", (e) => drag && this.ctx.replay.seek(at(e)));
    cv.addEventListener("pointerup", () => (drag = false));
  }

  paintReplay(acts, at, live, playing) {
    const cv = this.rp.canvas;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const W = Math.max(10, cv.clientWidth);
    const H = 30;
    if (cv.width !== Math.round(W * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    const c = cv.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const cs = getComputedStyle(this.root);
    const fg = cs.getPropertyValue("--fg").trim() || "#fff";
    const line = cs.getPropertyValue("--line2").trim();
    const acc = cs.getPropertyValue("--accent").trim();
    const d0 = new Date();
    d0.setHours(0, 0, 0, 0);
    const t0 = d0.getTime();
    const buckets = new Array(144).fill(0);
    for (const a of acts || []) {
      const b = Math.floor((a.ts - t0) / 600e3);
      if (b >= 0 && b < 144) buckets[b]++;
    }
    const max = Math.max(4, ...buckets);
    c.fillStyle = line;
    for (let h = 0; h <= 24; h += 6) c.fillRect((h / 24) * W, H - 4, 1, 4);
    const nowX = ((Date.now() - t0) / 864e5) * W;
    buckets.forEach((n, i) => {
      if (!n) return;
      const x = (i / 144) * W;
      const h = Math.max(2, (n / max) * (H - 10));
      c.globalAlpha = 0.55;
      c.fillStyle = fg;
      c.fillRect(x, H - 6 - h, Math.max(1, W / 144 - 1), h);
    });
    c.globalAlpha = 1;
    c.fillStyle = line;
    c.fillRect(nowX, 3, 1, H - 6);
    const x = ((at - t0) / 864e5) * W;
    c.fillStyle = live ? acc : fg;
    c.fillRect(Math.max(0, x - 1.5), 1, 3, H - 2);
    this.rp.live.classList.toggle("on", live);
    this.rp.play.innerHTML = playing ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>Pauza' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>Odtwórz dzień';
    this.rp.time.textContent = live ? "teraz" : `${hm(at)} · powtórka`;
  }

  buildSound() {
    const el = document.createElement("div");
    el.className = "h-sound";
    el.innerHTML = `<button class="h-chip" data-h="music"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg><span>Muzyka</span></button><button class="h-chip h-next" data-h="next" title="Następny utwór"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l9 7-9 7z"/><path d="M18 5v14"/></svg></button><button class="h-chip" data-h="sfx"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg><span>Dźwięki</span></button>`;
    this.layer.appendChild(el);
    this.snd = { music: el.querySelector('[data-h="music"]'), next: el.querySelector('[data-h="next"]'), sfx: el.querySelector('[data-h="sfx"]') };
  }

  paintSound(s) {
    this.snd.music.classList.toggle("on", s.music);
    this.snd.music.querySelector("span").textContent = s.music ? s.track || "Muzyka" : "Muzyka wył.";
    this.snd.next.hidden = !s.music;
    this.snd.sfx.classList.toggle("on", s.sfx);
    this.snd.sfx.querySelector("span").textContent = s.sfx ? "Dźwięki" : "Dźwięki wył.";
  }

  showTip(text, x, y) {
    if (!text) return this.tip.classList.remove("on");
    this.tip.textContent = text;
    this.tip.style.transform = `translate(${x}px, ${y}px) translate(-50%, calc(-100% - 12px))`;
    this.tip.classList.add("on");
  }

  open(kind, id, anchor, extra) {
    this.close(true);
    const el = document.createElement("div");
    el.className = "h-card";
    this.layer.appendChild(el);
    this.card = { el, kind, id, anchor, extra, sig: "" };
    this.render(true);
    this.ctx.sound?.("open");
  }

  close(instant) {
    const c = this.card;
    if (!c) return;
    this.card = null;
    c.video?.pause?.();
    if (instant) c.el.remove();
    else {
      c.el.classList.add("out");
      setTimeout(() => c.el.remove(), 200);
    }
    this.ctx.onClose?.();
  }

  refresh() {
    if (this.card) this.render(false);
  }

  force() {
    if (!this.card) return;
    this.card.sig = "";
    this.render(false);
  }

  render(first) {
    const c = this.card;
    const b = this.build(c.kind, c.id, c.extra);
    if (!b) return this.close(true);
    const sig = JSON.stringify([b.head, b.body.replace(/(<textarea\b[^>]*>)[\s\S]*?(<\/textarea>)/g, "$1$2").replace(/ (value="[^"]*"|selected)/g, ""), b.chat ? b.chat.msgs : null, b.chat?.disabled, b.chat?.note]);
    if (!first && sig === c.sig) return;
    c.sig = sig;
    const esc = this.esc;
    if (first) {
      c.el.innerHTML = `<div class="h-head"></div><div class="h-body"></div>${b.chat ? '<div class="h-chat"><div class="h-msgs"></div><div class="h-note"></div><div class="h-input"><textarea rows="1"></textarea><button data-h="send" aria-label="Wyślij">' + SEND_SVG + "</button></div></div>" : ""}`;
      if (b.chat) {
        const ta = c.el.querySelector("textarea");
        ta.dataset.draft = b.chat.key;
        ta.placeholder = b.chat.placeholder;
        ta.value = this.drafts[b.chat.key] || "";
      }
    }
    c.el.querySelector(".h-head").innerHTML = `<i class="h-dot${b.square ? " sq" : ""}" style="--c:${b.color || "var(--fg3)"}${b.ring ? ";box-shadow:inset 0 0 0 2px #f2f2f2" : ""}"></i><div class="h-title"><b>${esc(b.title)}</b><span>${esc(b.sub || "")}</span></div><button class="h-x" data-h="close" aria-label="Zamknij">${X_SVG}</button>`;
    const body = c.el.querySelector(".h-body");
    const keep = body.scrollTop;
    const act = document.activeElement;
    const live = act && act !== body && body.contains(act) && act.dataset?.draft ? act : null;
    const sel = live && typeof live.selectionStart === "number" ? [live.selectionStart, live.selectionEnd] : null;
    body.innerHTML = b.body;
    if (live) {
      const fresh = [...body.querySelectorAll("[data-draft]")].find((n) => n.dataset.draft === live.dataset.draft);
      if (fresh) {
        const want = this.drafts[live.dataset.draft] !== undefined ? this.drafts[live.dataset.draft] : fresh.value;
        fresh.replaceWith(live);
        if (live.value !== want) live.value = want;
        live.focus({ preventScroll: true });
        if (sel) live.setSelectionRange(sel[0], sel[1]);
      }
    }
    body.scrollTop = keep;
    if (b.chat) {
      const box = c.el.querySelector(".h-msgs");
      const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 30;
      box.innerHTML = b.chat.msgs.map((m) => `<div class="h-msg${m.me ? " me" : ""}${m.err ? " err" : ""}">${m.html || esc(m.text)}<small>${esc(m.meta || "")}</small></div>`).join("") + (b.chat.typing ? `<div class="h-typing">${esc(b.chat.typing)}</div>` : "");
      if (atEnd || first) box.scrollTop = box.scrollHeight;
      box.style.display = b.chat.msgs.length || b.chat.typing ? "" : "none";
      c.el.querySelector(".h-chat > .h-note").textContent = b.chat.note || "";
      c.el.querySelector(".h-chat > .h-note").style.display = b.chat.note ? "" : "none";
      const ta = c.el.querySelector("textarea");
      ta.disabled = !!b.chat.disabled;
      ta.placeholder = b.chat.disabled ? b.chat.disabled : b.chat.placeholder;
      c.el.querySelector('[data-h="send"]').disabled = !!b.chat.disabled;
    }
    this.afterRender?.(c, b);
    if (b.after) b.after(c.el);
  }

  place(project) {
    const c = this.card;
    if (!c) return;
    const p = project(c.anchor);
    const W = this.root.clientWidth;
    const H = this.root.clientHeight;
    const cw = c.el.offsetWidth || 326;
    const ch = c.el.offsetHeight || 300;
    let x = p.x + 46;
    if (x + cw > W - 12) x = p.x - cw - 46;
    x = Math.max(12, Math.min(W - cw - 12, x));
    let y = p.y - ch * 0.42;
    y = Math.max(52, Math.min(H - ch - 64, y));
    c.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  bubble(id, who, text, anchor) {
    const old = this.bubbles.get(id);
    if (old) old.el.remove();
    const el = document.createElement("div");
    el.className = "h-bub";
    el.innerHTML = `<b>${this.esc(AG_NAME[who] || who)}</b>${this.esc(String(text).replace(/\s+/g, " ").slice(0, 150))}${String(text).length > 150 ? "…" : ""}`;
    el.dataset.h = "bubble";
    el.dataset.who = who;
    this.layer.appendChild(el);
    const b = { el, anchor, until: performance.now() + 16000 };
    this.bubbles.set(id, b);
  }

  frame(project, now) {
    this.place(project);
    for (const [id, b] of this.bubbles) {
      if (now > b.until) {
        b.el.classList.add("out");
        setTimeout(() => b.el.remove(), 320);
        this.bubbles.delete(id);
        continue;
      }
      const p = project(b.anchor);
      b.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, calc(-100% - 8px))`;
      b.el.style.visibility = p.visible ? "" : "hidden";
    }
  }

  click(e) {
    const t = e.target.closest("[data-h]");
    if (!t) return;
    const h = t.dataset.h;
    const C = this.ctx;
    if (h === "close") return this.close();
    if (h === "home") return C.home();
    if (h === "live") return C.replay.live();
    if (h === "play") return C.replay.toggle();
    if (h === "music") return C.toggleMusic();
    if (h === "sfx") return C.toggleSfx();
    if (h === "next") return C.nextTrack();
    if (h === "send") return this.send();
    if (h === "bubble") return C.openAgent(t.dataset.who);
    if (h === "agent") return C.openAgent(t.dataset.id);
    if (h === "reel") return C.openReel(t.dataset.id);
    if (h === "book") return C.openBook(+t.dataset.i);
    if (h === "brain") return C.openBrain(t.dataset.path);
    if (h === "undo") return C.undoLesson(t.dataset.id).then(() => this.refresh());
    if (h === "approve") return this.reelAct(t.dataset.id, "approve");
    if (h === "feedback") return this.reelAct(t.dataset.id, "feedback");
    if (h === "idea") return this.idea();
    if (h === "answer") return this.answer(t.dataset.id);
    if (h === "pickwho") {
      this.drafts[t.dataset.key] = t.dataset.id;
      return this.force();
    }
    if (h === "caledit") return this.calEditOpen(t.dataset.id);
    if (h === "calsave") return this.calSave();
    if (h === "calcancel") return this.calReset();
    if (h === "caldel") return this.ctx.schedDelete(t.dataset.id).then(() => this.calReset(), () => {});
    if (h === "calchg") {
      this.calChg = this.calChg === t.dataset.id ? null : t.dataset.id;
      return this.force();
    }
    if (h === "calchgsend") return this.calChgSend(t.dataset.id);
    if (h === "handto") return this.ctx.handTo(t.dataset.id, t.dataset.who).then(() => this.close(), () => {});
    if (h === "editor") {
      this.editor = t.dataset.id;
      try {
        localStorage.setItem("hall.editor", this.editor);
      } catch {}
      return this.render(false);
    }
    if (h === "who") {
      t.classList.toggle("on");
      return;
    }
    if (h === "request") return this.request();
    if (h === "newthread") {
      C.newThread(this.card.id);
      return this.render(false);
    }
  }

  key(e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.target.tagName === "TEXTAREA") {
      const r = e.target.closest(".h-chat") ? "send" : e.target.dataset.enter;
      if (!r) return;
      e.preventDefault();
      if (r === "send") this.send();
      if (r === "idea") this.idea();
      if (r === "feedback") this.reelAct(e.target.dataset.id, "feedback");
      if (r === "answer") this.answer(e.target.dataset.id);
      if (r === "calsave") this.calSave();
      if (r === "calchg") this.calChgSend(e.target.dataset.id);
      if (r === "request") this.request();
    }
    if (e.key === "Escape") {
      e.target.blur();
      this.close();
    }
  }

  async send() {
    const c = this.card;
    const ta = c?.el.querySelector(".h-chat textarea");
    const text = ta?.value.trim();
    if (!text || ta.disabled) return;
    ta.value = "";
    this.drafts[ta.dataset.draft] = "";
    ta.style.height = "auto";
    try {
      await this.ctx.send(c.id, text);
    } catch {
      ta.value = text;
    }
    this.render(false);
  }

  async reelAct(id, action) {
    const ta = this.card?.el.querySelector('textarea[data-enter="feedback"]');
    const text = ta?.value.trim();
    if (action === "feedback" && !text) return ta?.focus();
    if (ta) {
      ta.value = "";
      this.drafts[ta.dataset.draft] = "";
    }
    await this.ctx.reelReview(id, action, text, this.editorOf()).catch(() => {});
    this.render(false);
  }

  async answer(id) {
    const ta = this.card?.el.querySelector('textarea[data-enter="answer"]');
    const text = ta?.value.trim();
    if (!text) return ta?.focus();
    ta.value = "";
    this.drafts[ta.dataset.draft] = "";
    try {
      await this.ctx.replyTask(id, text);
      this.ctx.sound?.("send");
    } catch {
      ta.value = text;
    }
    this.render(false);
  }

  whoOf(key) {
    const w = this.drafts[key];
    return ["claude", "codex"].includes(w) ? w : this.ctx.online().claude ? "claude" : "codex";
  }

  whoPick(key) {
    const who = this.whoOf(key);
    const off = !this.ctx.online()[who];
    return `<div class="h-pick"><span>Kto</span>${["claude", "codex"].map((id) => `<button class="h-btn${id === who ? " pri" : ""}" data-h="pickwho" data-key="${key}" data-id="${id}">${AG[id].name}</button>`).join("")}</div>${off ? `<div class="h-note">${AG[who].name} na Macu teraz nie odpowiada. Poczeka, aż wróci.</div>` : ""}`;
  }

  calEditOpen(id) {
    if (this.calEdit === id) return this.calReset();
    const c = this.ctx.calItems().find((x) => x.plan?.id === id);
    if (!c) return;
    const e = c.plan;
    this.calEdit = id;
    this.calErr = "";
    Object.assign(this.drafts, { "cal:text": e.text, "cal:time": `${pad(e.hour)}:${pad(e.minute)}`, "cal:rep": e.rep, "cal:wday": String(e.wday ?? 1), "cal:day": e.day || "", "cal:who": e.agent });
    this.calFocus = true;
    this.force();
  }

  calReset() {
    this.calEdit = null;
    this.calErr = "";
    for (const k of ["text", "time", "rep", "wday", "day"]) delete this.drafts[`cal:${k}`];
    this.force();
  }

  async calSave() {
    const d = (k) => this.drafts[`cal:${k}`];
    const text = String(d("text") || "").trim();
    if (!text) {
      this.calErr = "Wpisz, co agent ma zrobić.";
      return this.force();
    }
    const [h, m] = String(d("time") || "08:00").split(":").map(Number);
    const now = new Date();
    try {
      await this.ctx.schedSave({ id: this.calEdit || undefined, text, agent: this.whoOf("cal:who"), hour: h, minute: m, rep: d("rep") || "daily", wday: Number(d("wday") ?? 1), day: d("day") || `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}` });
      this.ctx.sound?.("ok");
      this.calReset();
    } catch (e) {
      this.calErr = e.message === "400" ? "Ta pora już minęła albo data jest zła." : "Nie udało się zapisać, spróbuj jeszcze raz.";
      this.force();
    }
  }

  async calChgSend(id) {
    const item = this.ctx.calItems().find((c) => c.id === id);
    const k = `chg:${id}`;
    const text = String(this.drafts[k] || "").trim();
    if (!item || !text) return;
    try {
      await this.ctx.calChange(item, text, this.whoOf("chg:who"), schedText(item));
      delete this.drafts[k];
      this.calChg = null;
    } catch {}
    this.force();
  }

  editorOf() {
    if (!this.editor) {
      try {
        this.editor = localStorage.getItem("hall.editor");
      } catch {}
    }
    if (!["claude", "codex"].includes(this.editor)) this.editor = this.ctx.online().claude ? "claude" : "codex";
    return this.editor;
  }

  editorPick(label) {
    const who = this.editorOf();
    const off = !this.ctx.online()[who];
    return `<div class="h-pick"><span>${label}</span>${["claude", "codex"].map((id) => `<button class="h-btn${id === who ? " pri" : ""}" data-h="editor" data-id="${id}">${AG[id].name}</button>`).join("")}</div>${off ? `<div class="h-note">${AG[who].name} na Macu teraz nie odpowiada. Rolka poczeka, aż wróci.</div>` : ""}`;
  }

  async idea() {
    const ta = this.card?.el.querySelector('textarea[data-enter="idea"]');
    const text = ta?.value.trim();
    if (!text) return ta?.focus();
    ta.value = "";
    this.drafts[ta.dataset.draft] = "";
    await this.ctx.newIdea(text, this.editorOf()).catch(() => {});
    this.render(false);
  }

  async request() {
    const ta = this.card?.el.querySelector('textarea[data-enter="request"]');
    const text = ta?.value.trim();
    if (!text) return ta?.focus();
    const who = [...this.card.el.querySelectorAll('[data-h="who"].on')].map((b) => b.dataset.id);
    ta.value = "";
    this.drafts[ta.dataset.draft] = "";
    await this.ctx.request(who.length ? who : ["claude", "houston"], text).catch(() => {});
    this.render(false);
  }

  row(t, sub, meta, attrs = "") {
    const esc = this.esc;
    return `<div class="h-row"${attrs}><div class="t">${t}${sub ? `<small>${esc(sub)}</small>` : ""}</div><div class="m">${meta || ""}</div></div>`;
  }

  link(url, label = "Otwórz") {
    return url ? `<a class="h-link" href="${this.esc(url)}" target="_blank" rel="noopener">${label}</a>` : "";
  }

  build(kind, id, extra) {
    const f = this["c_" + kind];
    return f ? f.call(this, id, extra) : null;
  }

  c_agent(id) {
    const C = this.ctx;
    const esc = this.esc;
    const info = AG[id] || { name: AG_NAME[id] || id, role: "" };
    const v = C.view(id);
    const now = C.now();
    const cur = v.sessions.find((s) => s.busy) || v.sessions[0];
    const status = v.busy ? "pracuje" : C.isLive() ? "wolne" : "w powtórce";
    let body = `<div class="h-sec"><i>Teraz</i><div class="h-now">${esc(v.busy ? cur?.label || "Pracuje" : v.last ? `Ostatnio: ${lastText(v.last)}` : "Nic się nie dzieje")}<small>${esc([cur?.project, cur?.title].filter(Boolean).join(" · "))}${v.busy && cur?.since ? ` · od ${hm(cur.since)}` : v.last ? ` · ${ago(v.last.ts, now)}` : ""}</small></div></div>`;
    if (id === "link") {
      const l = C.data.link || {};
      const h = l.hello || {};
      body += `<div class="h-sec"><i>MacPetite</i>${this.row(esc(l.online ? "Połączony" : "Offline"), h.host || "", `<span class="h-pill${l.online ? " on" : ""}">${l.online ? "online" : "offline"}</span>`)}${this.row("WhatsApp", h.wa || "brak odczytu", "")}${this.row("Szkolne czaty pod okiem strażnika", "", String(h.school ?? "-"))}</div>`;
    }
    if (v.sessions.length && id !== "link") {
      body += `<div class="h-sec"><i>${id === "houston" ? "Wywołania przez Gzowo Bridge" : `Sesje (${v.sessions.length})`}</i>${v.sessions
        .map((s) => this.row(esc(s.title || s.project || (id === "houston" ? "Gzowo Bridge" : "Sesja")), s.label || "", s.busy ? '<span class="h-pill on">teraz</span>' : esc(ago(s.last, now))))
        .join("")}</div>`;
    }
    if (id === "claude" || v.helpers.length) {
      body += `<div class="h-sec"><i>Podagenci${v.helpers.length ? ` (${v.helpers.length})` : ""}</i>${v.helpers.length ? v.helpers.map((h) => this.row(esc(h.now || "Podagent"), "", esc(ago(h.last, now)))).join("") : '<div class="h-note">Teraz żadnych.</div>'}</div>`;
    }
    if (v.ships.length) body += `<div class="h-sec"><i>Ostatnio wydane</i>${v.ships.map((s) => this.row(esc(s.label || s.kind), [s.project, s.kind === "deploy" ? "deploy" : "commit"].filter(Boolean).join(" · "), s.url ? this.link(s.url) : esc(ago(s.ts, now)))).join("")}</div>`;
    if (v.taken.length) body += `<div class="h-sec"><i>Prośby w toku</i>${v.taken.map((t) => this.row(esc(t.data?.text || t.node), t.node, esc(TST[t.status]))).join("")}</div>`;
    const out = { title: info.name, sub: info.role, color: info.color, ring: info.ring, body, head: [id, status] };
    out.sub = `${info.role}${info.role ? " · " : ""}${status}`;
    if (info.chat) out.chat = this.chatFor(id);
    return out;
  }

  chatFor(id) {
    const C = this.ctx;
    const t = C.thread(id);
    const name = AG[id].name;
    const msgs = [];
    let typing = null;
    let disabled = null;
    if (t) {
      msgs.push({ me: true, text: t.data?.text || "", meta: hm(t.created) });
      for (const e of t.events || []) {
        const txt = e.data?.text || "";
        if (e.who === "jurek" && e.kind === "reply") msgs.push({ me: true, text: txt, meta: e.ts ? hm(e.ts) : "" });
        else if (e.kind === "answer" || e.kind === "question") msgs.push({ html: C.md(txt), text: txt, meta: e.kind === "question" ? "pyta" : "" });
        else if (e.kind === "error") msgs.push({ err: true, text: txt });
      }
      if (["new", "taken", "followup"].includes(t.status)) {
        const prog = [...(t.events || [])].reverse().find((e) => e.kind === "progress");
        typing = t.status === "new" ? `${name} zaraz przeczyta` : prog?.data?.text ? `${name}: ${prog.data.text}` : `${name} pisze`;
        disabled = `Czekam na odpowiedź ${id === "houston" ? "Houstona" : id === "codex" ? "Codexa" : "Claude'a"}`;
      }
    }
    let note = "";
    if (id === "claude" && !C.online().claude) note = "Agent Claude na Macu teraz nie odpowiada. Wiadomość poczeka, aż wróci.";
    if (id === "codex" && !C.online().codex) note = "Agent Codex na Macu teraz nie odpowiada. Wiadomość poczeka, aż wróci.";
    if (id === "houston") note = note || "Houston odpowiada z ChatGPT, zwykle w kilka minut.";
    return { key: `chat:${id}`, msgs: msgs.slice(-14), typing, disabled, note, placeholder: `Napisz do ${id === "houston" ? "Houstona" : id === "codex" ? "Codexa" : "Claude'a"}` };
  }

  c_calendar() {
    const C = this.ctx;
    const esc = this.esc;
    const now = C.now();
    const items = C.calItems().sort((a, b) => (a.next?.[0] || 9e15) - (b.next?.[0] || 9e15));
    const mac = items.filter((c) => c.kind !== "plan");
    const own = items.filter((c) => c.kind === "plan");
    const pill = (c) => {
      if (c.kind === "plan") {
        const st = c.task?.status;
        if (st === "failed") return '<span class="h-pill err">nie wyszło</span>';
        if (st === "needs") return '<span class="h-pill">pyta</span>';
        if (["new", "taken", "followup"].includes(st)) return '<span class="h-pill on">w toku</span>';
      }
      if (c.exit != null && c.exit !== 0) return `<span class="h-pill err">błąd (kod ${c.exit})</span>`;
      return c.lastRun ? `<span class="h-pill on">${esc(ago(c.lastRun, now))}</span>` : '<span class="h-pill">jeszcze nie</span>';
    };
    const ownRows = own.map((c) => {
      const e = c.plan;
      const nx = c.next?.[0] ? ` · następnie ${when(c.next[0], now)}` : "";
      const last = this.calEdit === e.id && c.task ? [...(c.task.events || [])].reverse().find((x) => ["answer", "question", "error"].includes(x.kind)) : null;
      return `<div class="h-row h-calrow${this.calEdit === e.id ? " on" : ""}" data-h="caledit" data-id="${esc(e.id)}" style="grid-template-columns:1fr auto"><div class="t" style="white-space:normal">${esc(e.text)}<small>${esc(AG_NAME[e.agent] || e.agent)} · ${esc(schedText(c))}${esc(nx)}</small></div><div class="m">${pill(c)}</div></div>${last ? `<div class="h-doc h-callast">${C.md(String(last.data?.text || "").slice(0, 700))}</div>` : ""}`;
    });
    const macRows = mac.map((c, i) => {
      const nx = c.next?.[0] ? `następnie ${when(c.next[0], now)}` : "";
      let strip = "";
      if (c.movable && c.when?.[0]) {
        const w = c.when[0];
        const pos = ((w.h * 60 + w.m) / 1440) * 100;
        strip = `<div class="h-strip" data-strip="${i}">${[0, 6, 12, 18].map((h) => `<span style="left:${(h / 24) * 100}%"></span>`).join("")}<b style="left:${pos}%">${w.h}:${pad(w.m)}</b></div>`;
      }
      const open = this.calChg === c.id;
      const k = `chg:${c.id}`;
      return `<div class="h-row" style="grid-template-columns:1fr auto"><div class="t" style="white-space:normal">${esc(c.title)}<small>${esc(AG_NAME[c.agent] || c.agent)} · ${esc(schedText(c))}${nx ? " · " + esc(nx) : ""}</small>${strip}</div><div class="m h-calm">${pill(c)}<button class="h-link" data-h="calchg" data-id="${esc(c.id)}">${open ? "Zamknij" : "Zmień"}</button></div></div>${open ? `<div class="h-calchg"><textarea class="h-field" rows="2" data-enter="calchg" data-id="${esc(c.id)}" data-draft="${esc(k)}" placeholder="Co zmienić? Np. przesuń na 6:00, wyłącz albo uruchom teraz">${esc(this.drafts[k] || "")}</textarea>${this.whoPick("chg:who")}<div class="h-btns"><button class="h-btn pri" data-h="calchgsend" data-id="${esc(c.id)}">Wyślij agentowi</button></div></div>` : ""}`;
    });
    const f = (k, d) => this.drafts[`cal:${k}`] ?? d;
    const today = new Date(now);
    const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const rep = f("rep", "daily");
    const editing = this.calEdit && own.some((c) => c.plan.id === this.calEdit);
    const opt = (v, l, cur) => `<option value="${v}"${String(v) === String(cur) ? " selected" : ""}>${l}</option>`;
    const REPN = [["once", "raz"], ["daily", "codziennie"], ["weekdays", "w dni robocze"], ["weekly", "co tydzień"]];
    const WD = [[1, "pon"], [2, "wt"], [3, "śr"], [4, "czw"], [5, "pt"], [6, "sob"], [0, "niedz"]];
    const form = `<div class="h-sec"><i>${editing ? "Zmień wpis" : "Dodaj do kalendarza"}</i><textarea class="h-field" rows="2" data-enter="calsave" data-draft="cal:text" placeholder="Co ma zrobić agent? Np. sprawdź pogodę w Gzowie i napisz mi, jeśli będzie padać">${esc(f("text", ""))}</textarea><div class="h-form"><input class="h-in" type="time" step="300" data-draft="cal:time" value="${esc(f("time", "08:00"))}"><select class="h-in" data-draft="cal:rep">${REPN.map(([v, l]) => opt(v, l, rep)).join("")}</select>${rep === "weekly" ? `<select class="h-in" data-draft="cal:wday">${WD.map(([v, l]) => opt(v, l, f("wday", 1))).join("")}</select>` : ""}${rep === "once" ? `<input class="h-in" type="date" min="${iso}" data-draft="cal:day" value="${esc(f("day", iso))}">` : ""}</div>${this.whoPick("cal:who")}${this.calErr ? `<div class="h-note h-err">${esc(this.calErr)}</div>` : ""}<div class="h-btns"><button class="h-btn pri" data-h="calsave">${editing ? "Zapisz" : "Dodaj"}</button>${editing ? `<button class="h-btn" data-h="caldel" data-id="${esc(this.calEdit)}">Usuń</button><button class="h-btn" data-h="calcancel">Anuluj</button>` : ""}</div></div>`;
    return {
      title: "Kalendarz agentów",
      sub: "co agenci robią sami i kiedy, robot sprawdza, czy poszło",
      color: "var(--fg)",
      square: true,
      body: `${own.length ? `<div class="h-sec"><i>Twoje wpisy</i>${ownRows.join("")}</div>` : ""}${form}<div class="h-sec"><i>Automaty na Macu</i>${macRows.join("") || '<div class="h-note">Mac jeszcze nie przysłał harmonogramu.</div>'}</div>`,
      after: (el) => {
        this.bindStrips(el, mac);
        if (this.calFocus) {
          this.calFocus = false;
          const ta = el.querySelector('[data-draft="cal:text"]');
          ta?.scrollIntoView({ block: "nearest" });
          ta?.focus({ preventScroll: true });
        }
      },
    };
  }

  bindStrips(el, items) {
    for (const s of el.querySelectorAll("[data-strip]")) {
      const item = items[+s.dataset.strip];
      const handle = s.querySelector("b");
      let drag = false;
      let val = null;
      const set = (e) => {
        const r = s.getBoundingClientRect();
        const f = Math.max(0, Math.min(0.9965, (e.clientX - r.left) / r.width));
        const mins = Math.round((f * 1440) / 5) * 5;
        val = { h: Math.floor(mins / 60) % 24, m: mins % 60 };
        handle.style.left = `${(mins / 1440) * 100}%`;
        handle.textContent = `${val.h}:${pad(val.m)}`;
      };
      handle.addEventListener("pointerdown", (e) => {
        drag = true;
        handle.classList.add("drag");
        handle.setPointerCapture(e.pointerId);
        this.card.lock = true;
      });
      handle.addEventListener("pointermove", (e) => drag && set(e));
      handle.addEventListener("pointerup", async () => {
        if (!drag) return;
        drag = false;
        handle.classList.remove("drag");
        if (val) {
          handle.textContent = "…";
          await this.ctx.calMove(item, val.h, val.m).catch(() => {});
          handle.textContent = `${val.h}:${pad(val.m)}`;
        }
        if (this.card) this.card.lock = false;
      });
    }
  }

  c_shipped() {
    const C = this.ctx;
    const esc = this.esc;
    const list = C.shipped(12);
    return {
      title: "Właśnie wydane",
      sub: "ostatnie deploye i commity z linkami",
      color: "var(--fg)",
      square: true,
      body: `<div class="h-sec">${list.map((s) => this.row(esc(s.msg), `${s.project || ""} · ${s.kind === "deploy" ? "deploy" : "commit"} · ${ago(s.ts, C.now())}`, this.link(s.url))).join("") || '<div class="h-note">Na razie nic.</div>'}</div>`,
    };
  }

  c_limits() {
    const C = this.ctx;
    const esc = this.esc;
    const L = C.data.snap.limits || {};
    const t = L.tokens || {};
    const cx = L.codex;
    const win = (w) => {
      if (!w) return "";
      const used = w.used_percent ?? w.usedPercent;
      const reset = w.resets_at ? w.resets_at * 1000 : w.resets_in_seconds ? (cx.at || Date.now()) + w.resets_in_seconds * 1000 : null;
      const mins = w.window_minutes ?? w.windowMinutes;
      const name = mins >= 10000 ? "tydzień" : mins ? `okno ${Math.round(mins / 60)} h` : "okno";
      return `<div class="h-row"><div class="t">${esc(name)}<small>${reset ? "reset " + esc(when(reset)) : ""}</small><div class="h-bar"><i style="width:${Math.min(100, used || 0)}%"></i></div></div><div class="m">${Math.round(used || 0)}%</div></div>`;
    };
    const keys = Object.entries(L.keys || {}).sort((a, b) => a[0].localeCompare(b[0]));
    return {
      title: "Limity i klucze",
      sub: "same liczby, bez zgadywania",
      color: "var(--fg)",
      square: true,
      body: `<div class="h-grid2"><div><div class="h-num">${fmtTokens(t.claude)}</div><div class="h-note">tokenów Claude dziś</div></div><div><div class="h-num">${fmtTokens(t.codex)}</div><div class="h-note">tokenów Codex dziś</div></div></div>
      <div class="h-sec"><i>Subskrypcja ChatGPT (Codex)</i>${cx ? win(cx.primary) + win(cx.secondary) : '<div class="h-note">Brak odczytu, Codex dziś nic nie robił.</div>'}</div>
      <div class="h-sec"><i>Klucze API</i>${keys.map(([k, v]) => this.row(esc(k), "", `<span class="h-pill${v.ok === v.all ? " on" : v.ok ? "" : " err"}">${v.ok}/${v.all} działa</span>`)).join("") || '<div class="h-note">Brak odczytu.</div>'}</div>
      <div class="h-sec"><i>Kaggle GPU</i><div class="h-note">Brak odczytu: na Macu nie ma Kaggle CLI.</div></div>`,
    };
  }

  c_shelf() {
    const C = this.ctx;
    const esc = this.esc;
    const by = new Map();
    for (const s of C.data.snap.ships || []) {
      const p = by.get(s.project) || { n: 0, last: s, url: s.url };
      p.n++;
      if (s.ts > p.last.ts) p.last = s;
      by.set(s.project, p);
    }
    const list = [...by.entries()].sort((a, b) => b[1].last.ts - a[1].last.ts);
    return {
      title: "Półka projektów",
      sub: "pudełko na projekt, ostatnie commity",
      color: "var(--fg)",
      square: true,
      body: `<div class="h-sec">${list.map(([p, v]) => this.row(esc(p), v.last.msg, `${esc(ago(v.last.ts, C.now()))}${v.url ? " · " + this.link(v.url) : ""}`)).join("") || '<div class="h-note">Pusto.</div>'}</div>`,
    };
  }

  c_library() {
    const C = this.ctx;
    const esc = this.esc;
    const files = C.brainFiles() || [];
    const cnt = (f) => files.filter(f).length;
    const lessons = (C.lessons() || []).slice(0, 6);
    return {
      title: "Biblioteka brainu",
      sub: `${files.length} plików, każdy to książka`,
      color: "#30d158",
      square: true,
      body: `<div class="h-sec"><i>Półki</i>${this.row("Rdzeń i reguły", "", cnt((f) => f.path === "CLAUDE.md" || f.path.startsWith("rules/")))}${this.row("Brain", "profil, gust, lekcje, infrastruktura", cnt((f) => /^brain\/[^/]+$/.test(f.path)))}${this.row("Projekty", "", cnt((f) => /^brain\/projekty\/[^/]+$/.test(f.path)))}${this.row("Dzienniki", "", cnt((f) => f.path.startsWith("brain/projekty/dziennik/")))}${this.row("Skille", "", cnt((f) => f.path.startsWith("skills/")))}</div>
      <div class="h-sec"><i>Najnowsze lekcje</i>${lessons.map((l) => this.row(esc(l.text), `${l.kind} · ${ago(l.ts, C.now())}`, l.status === "applied" ? `<button class="h-btn" data-h="undo" data-id="${esc(l.id)}">Cofnij</button>` : esc(l.status))).join("") || '<div class="h-note">Brak.</div>'}</div>
      <div class="h-btns"><button class="h-btn" data-h="brain" data-path="">Otwórz Brain</button></div>`,
    };
  }

  c_book(i) {
    const C = this.ctx;
    const esc = this.esc;
    const b = C.book(i);
    if (!b) return null;
    if (b.kind === "lesson") {
      const l = b.f;
      return {
        title: "Lekcja",
        sub: `${l.kind} · ${l.src} · ${ago(l.ts, C.now())}`,
        color: "#30d158",
        square: true,
        body: `<div class="h-text">${esc(l.text)}</div>${l.file ? `<div class="h-sec h-note">Wpisana do ${esc(l.file)}</div>` : ""}<div class="h-btns">${l.status === "applied" ? `<button class="h-btn" data-h="undo" data-id="${esc(l.id)}">Cofnij</button>` : ""}${l.file ? `<button class="h-btn" data-h="brain" data-path="${esc(l.file)}">Otwórz plik</button>` : ""}</div>`,
      };
    }
    const f = b.f;
    const doc = C.doc(f.path);
    return {
      title: f.title || f.path,
      sub: `${f.path} · ${ago(f.ts, C.now())}`,
      color: "var(--fg)",
      square: true,
      body: `<div class="h-doc">${doc === undefined ? '<span class="h-note">Wczytuję…</span>' : doc ? C.md(doc.slice(0, 1800)) + (doc.length > 1800 ? "<p>…</p>" : "") : '<span class="h-note">Nie udało się wczytać.</span>'}</div><div class="h-btns"><button class="h-btn pri" data-h="brain" data-path="${esc(f.path)}">Otwórz w Brain</button></div>`,
    };
  }

  c_rack(id) {
    const C = this.ctx;
    const esc = this.esc;
    const s = C.data.snap;
    const L = C.data.link || {};
    if (id === "mac") return { title: "MacBook Pro", sub: s.mac?.host || "ten Mac", color: "var(--fg)", square: true, body: `${this.row("Obciążenie", "średnia z ostatniej minuty", esc((s.mac?.load ?? 0).toFixed(2).replace(".", ",")))}${this.row("Ostatni sygnał", "", esc(ago(s.mac?.at, C.now())))}${this.row("Sesje agentów", "", String((s.sessions || []).length))}` };
    if (id === "petite") return { title: "MacPetite", sub: "serwer 24/7, Gzowo Link", color: "#e0ae3a", square: true, body: `${this.row("Stan", L.hello?.host || "", `<span class="h-pill${L.online ? " on" : ""}">${L.online ? "online" : "offline"}</span>`)}${this.row("WhatsApp", "", esc(L.hello?.wa || "brak odczytu"))}${this.row("Strażnik szkoły", "szkolne czaty", String(L.hello?.school ?? "-"))}` };
    if (id === "hp") return { title: "Laptop HP", sub: "zadania przez hp, niski priorytet", color: "var(--fg)", square: true, body: `${this.row("Stan", s.hp?.note || "", `<span class="h-pill${s.hp?.online ? " on" : ""}">${s.hp?.online ? "online" : "offline"}</span>`)}` };
    return { title: "Kaggle GPU", sub: "trening i rendery", color: "var(--fg)", square: true, body: '<div class="h-note">Brak odczytu: Mac nie ma Kaggle CLI, więc hala nie wie, czy kernel liczy. Wiatraki ruszą, gdy dojdzie taki odczyt.</div>' };
  }

  c_mailroom() {
    const C = this.ctx;
    const esc = this.esc;
    const L = C.data.link || {};
    const mail = C.mail(10);
    return {
      title: "Poczta",
      sub: "Gzowo Link nosi wiadomości do Houstona i z powrotem",
      color: "#e0ae3a",
      square: true,
      body: `${this.row("MacPetite", L.hello?.wa ? `WhatsApp: ${L.hello.wa}` : "", `<span class="h-pill${L.online ? " on" : ""}">${L.online ? "online" : "offline"}</span>`)}<div class="h-sec"><i>Ostatnie koperty</i>${mail.map((a) => this.row(esc(a.label || a.ref || a.kind), `${AG_NAME[a.agent] || a.agent}`, esc(ago(a.ts, C.now())))).join("") || '<div class="h-note">Dziś cisza.</div>'}</div>`,
    };
  }

  c_reserved() {
    return { title: "Miejsce na przyszłość", sub: "zarezerwowane stanowiska", color: "var(--fg3)", square: true, body: `${this.row("Drukarka 3D", "druk dla GSP, podgląd wydruku na żywo", "")}${this.row("Modele G", "trening i testy Twoich modeli", "")}${this.row("Render farm", "rendery filmów z Kaggle", "")}<div class="h-sec h-note">Stanowisko stanie tu, gdy będzie skąd brać jego dane.</div>` };
  }

  c_logo() {
    return { title: "Gzowo Labs", sub: "hala na żywo", color: "var(--fg)", square: true, body: `${this.row("Strona", "gzowo.fun", this.link("https://gzowo.fun"))}${this.row("Instagram", "@gzowo_labs", this.link("https://instagram.com/gzowo_labs"))}` };
  }

  c_truck() {
    const C = this.ctx;
    const esc = this.esc;
    const list = C.shipped(8).filter((s) => s.kind === "deploy");
    return { title: "Rampa", sub: "deploy wyjeżdża ciężarówką", color: "var(--fg)", square: true, body: `<div class="h-sec">${list.map((s) => this.row(esc(s.project || s.msg), ago(s.ts, C.now()), this.link(s.url))).join("") || '<div class="h-note">Dziś nic nie wyjechało.</div>'}</div>` };
  }

  c_intake() {
    const esc = this.esc;
    const key = "req";
    return {
      title: "Nowa prośba",
      sub: "paczka jedzie taśmą do tego, kto ją weźmie",
      color: "var(--fg)",
      square: true,
      body: `<div class="h-btns" style="margin-top:0">${["claude", "codex", "houston"].map((id) => `<button class="h-btn" data-h="who" data-id="${id}">${AG[id].name}</button>`).join("")}</div><div class="h-sec"><textarea class="h-field" rows="3" data-enter="request" data-draft="${key}" placeholder="Co ma być zrobione? Bez wyboru biorą w wyścigu Claude i Houston.">${esc(this.drafts[key] || "")}</textarea></div><div class="h-btns"><button class="h-btn pri" data-h="request">Wyślij</button></div>`,
      after: (el) => {
        for (const b of el.querySelectorAll('[data-h="who"]')) b.addEventListener("click", () => b.classList.toggle("pri"));
      },
    };
  }

  c_parcel(id) {
    const C = this.ctx;
    const esc = this.esc;
    const t = C.task(id);
    if (!t) return null;
    const ev = [...(t.events || [])].reverse().find((e) => ["answer", "question", "error", "progress"].includes(e.kind));
    let wait = "";
    if (t.status === "new" && t.src === "jurek") {
      const ags = String(t.agents || "").split(",").filter(Boolean);
      const on = C.online();
      if (ags.every((a) => a === "houston" || !on[a])) {
        const why = ags.map((a) => (a === "houston" ? "Houston bierze prośby dopiero, gdy napiszesz do niego w ChatGPT." : `${AG[a]?.name || a} na Macu teraz nie odpowiada.`)).join(" ");
        const alt = ["codex", "claude"].filter((a) => on[a] && !ags.includes(a));
        wait = `<div class="h-sec"><i>Czemu czeka</i><div class="h-text">${esc(why)}</div>${alt.length ? `<div class="h-btns">${alt.map((a) => `<button class="h-btn pri" data-h="handto" data-id="${esc(t.id)}" data-who="${a}">Daj ${a === "codex" ? "Codexowi" : "Claude'owi"}</button>`).join("")}</div>` : ""}</div>`;
      }
    }
    return {
      title: t.node.startsWith("hala:") ? `Do: ${AG_NAME[t.node.slice(5)] || t.node.slice(5)}` : "Prośba",
      sub: `${TST[t.status] || t.status}${t.agent ? " · " + (AG_NAME[t.agent] || t.agent) : ""} · ${ago(t.created, C.now())}`,
      color: AG[t.agent]?.color || "var(--fg3)",
      square: true,
      body: `<div class="h-text">${esc((t.data?.text || "").slice(0, 600))}</div>${wait}${ev ? `<div class="h-sec"><i>${ev.kind === "progress" ? "Teraz" : "Odpowiedź"}</i><div class="h-doc">${C.md(String(ev.data?.text || "").slice(0, 900))}</div></div>` : ""}${t.agent && AG[t.agent]?.chat ? `<div class="h-btns"><button class="h-btn" data-h="agent" data-id="${t.agent}">Otwórz rozmowę</button></div>` : ""}`,
    };
  }

  c_gotowe() {
    const C = this.ctx;
    const esc = this.esc;
    const done = C.tasks().filter((t) => t.status === "done").sort((a, b) => b.updated - a.updated).slice(0, 10);
    return { title: "Gotowe", sub: "zrobione prośby", color: "var(--fg)", square: true, body: `<div class="h-sec">${done.map((t) => `<div data-h="parcel">${this.row(esc(t.data?.text || t.node), AG_NAME[t.agent] || t.agent || "", esc(ago(t.updated, C.now())))}</div>`).join("") || '<div class="h-note">Pusto.</div>'}</div>` };
  }

  reelThumb(r) {
    const src = this.ctx.mediaUrl(r.thumb);
    return `<button class="h-reel" data-h="reel" data-id="${this.esc(r.id)}">${src ? `<img class="h-thumb" src="${src}" alt="">` : '<span class="h-thumb"></span>'}<span>${this.esc(r.title)}</span></button>`;
  }

  c_station(id) {
    const C = this.ctx;
    const esc = this.esc;
    const reels = C.reels().filter((r) => r.stage === id);
    const list = reels.length ? `<div class="h-reels">${reels.slice(0, 14).map((r) => this.reelThumb(r)).join("")}</div>` : '<div class="h-note">Nic tu teraz nie stoi.</div>';
    if (id === "pomysl") {
      const key = "idea";
      return {
        title: "01 Pomysł",
        sub: "opisz rolkę, agent ją zrobi i przyśle do Twojego review",
        color: "var(--fg)",
        square: true,
        body: `<textarea class="h-field" rows="3" data-enter="idea" data-draft="${key}" placeholder="Np. rolka o Gzowo Link: listonosz w hali, beat na każdą kopertę">${esc(this.drafts[key] || "")}</textarea>${this.editorPick("Montuje")}<div class="h-btns"><button class="h-btn pri" data-h="idea">Na taśmę</button></div><div class="h-sec"><i>Pomysły na taśmie</i>${list}</div>`,
      };
    }
    const sub = { material: "muzyka i nagrania", montaz: "agent montuje i poprawia", review: "tu oceniasz Ty", odbior: "zatwierdzone, czekają na publikację", publikacja: "gotowe rolki" }[id];
    return { title: `${REEL_IDX[id]} ${STAGE[id]}`, sub, color: "var(--fg)", square: true, body: list };
  }

  c_reel(id) {
    const C = this.ctx;
    const esc = this.esc;
    const r = C.reel(id);
    if (!r) return null;
    const media = r.preview ? C.mediaUrl(r.preview) : null;
    const thumb = C.mediaUrl(r.thumb);
    const fb = (r.feedback || []).map((f) => this.row(esc(f.text), ago(f.ts, C.now()), "")).join("");
    const key = `fb:${id}`;
    const review = r.stage === "review" || r.stage === "montaz";
    const t = r.task ? C.task(r.task) : null;
    let job = "";
    if (t) {
      const ag = t.agent || r.worker || String(t.agents || "").split(",")[0] || "claude";
      const who = AG[ag]?.name || ag;
      const last = [...(t.events || [])].reverse().find((e) => ["answer", "question", "error", "progress"].includes(e.kind));
      const txt = String(last?.data?.text || "");
      if (t.status === "needs" || t.status === "failed") {
        const k = `ans:${t.id}`;
        job = `<div class="h-sec"><i>${t.status === "needs" ? `${esc(who)} pyta` : esc(who)}</i><div class="h-doc">${C.md(txt.slice(0, 1400))}</div><textarea class="h-field" rows="2" data-enter="answer" data-id="${esc(t.id)}" data-draft="${k}" placeholder="${t.status === "needs" ? "Odpowiedz" : "Np. spróbuj jeszcze raz"}">${esc(this.drafts[k] || "")}</textarea><div class="h-btns"><button class="h-btn pri" data-h="answer" data-id="${esc(t.id)}">Odpowiedz</button></div></div>`;
      } else if (["new", "taken", "followup"].includes(t.status)) {
        const now = t.status === "taken" ? txt || "Pracuje" : !C.online()[ag] ? `${who} na Macu teraz nie odpowiada. Rolka poczeka, aż wróci.` : "Czeka w kolejce";
        job = `<div class="h-sec"><i>${esc(who)}</i><div class="h-now">${esc(now)}</div></div>`;
      }
    }
    return {
      title: r.title,
      sub: `${STAGE[r.stage] || r.stage}${r.project ? " · " + r.project : ""}${r.worker ? " · " + (AG[r.worker]?.name || r.worker) : ""}`,
      color: "var(--fg)",
      square: true,
      body: `${media ? `<video class="h-video" src="${media}" controls playsinline preload="metadata"${thumb ? ` poster="${thumb}"` : ""}></video>` : thumb ? `<img class="h-video" src="${thumb}" alt="">` : r.preview || r.thumb ? '<div class="h-note">Wczytuję podgląd…</div>' : '<div class="h-note">Podgląd pojawi się, gdy Mac go przygotuje.</div>'}
      ${job}
      ${r.idea ? `<div class="h-sec"><i>Pomysł</i><div class="h-text">${esc(r.idea)}</div></div>` : ""}
      ${fb ? `<div class="h-sec"><i>Twoje uwagi</i>${fb}</div>` : ""}
      ${review ? `<div class="h-sec"><textarea class="h-field" rows="2" data-enter="feedback" data-id="${esc(id)}" data-draft="${key}" placeholder="Co poprawić?">${esc(this.drafts[key] || "")}</textarea>${this.editorPick("Poprawia")}<div class="h-btns">${r.stage === "review" ? `<button class="h-btn pri" data-h="approve" data-id="${esc(id)}">Zatwierdź</button>` : ""}<button class="h-btn" data-h="feedback" data-id="${esc(id)}">Wyślij uwagi</button></div></div>` : ""}
      ${r.file ? `<div class="h-sec h-note">${esc(r.file.replace(/^\/Users\/[^/]+/, "~"))}</div>` : ""}`,
      after: (el) => {
        const v = el.querySelector("video");
        if (v && this.card) this.card.video = v;
      },
    };
  }

  c_pstation(id) {
    const C = this.ctx;
    const esc = this.esc;
    const list = C.projects().filter((p) => p.stage === id);
    return { title: PSTAGE[id], sub: "linia projektów", color: "var(--fg)", square: true, body: `<div class="h-sec">${list.map((p) => this.row(esc(p.name), p.note || "", p.url ? this.link(p.url) : esc(ago(p.ts, C.now())))).join("") || '<div class="h-note">Pusto.</div>'}</div>` };
  }

  c_project(name) {
    const C = this.ctx;
    const esc = this.esc;
    const p = C.projects().find((x) => x.name === name);
    if (!p) return null;
    const ships = (C.data.snap.ships || []).filter((s) => s.project === name).slice(0, 5);
    return { title: p.name, sub: `${PSTAGE[p.stage]} · ${ago(p.ts, C.now())}`, color: "var(--fg)", square: true, body: `${p.note ? `<div class="h-now">${esc(p.note)}</div>` : ""}<div class="h-sec"><i>Commity</i>${ships.map((s) => this.row(esc(s.msg), ago(s.ts, C.now()), "")).join("") || '<div class="h-note">Brak.</div>'}</div><div class="h-btns">${p.url ? `<a class="h-btn pri" style="display:inline-grid;place-items:center;text-decoration:none" href="${esc(p.url)}" target="_blank" rel="noopener">Otwórz</a>` : ""}</div>` };
  }
}

const REEL_IDX = { pomysl: "01", material: "02", montaz: "03", review: "04", odbior: "05", publikacja: "06" };
