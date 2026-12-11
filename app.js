// Brain OS: unlocks the encrypted map, lays out the automation spider web, renders the side and detail panels, polls the live status from the Mac collector and runs the request queue shared by Jurek's agents.
const NS = "http://www.w3.org/2000/svg";
const API = ["localhost", "127.0.0.1"].includes(location.hostname) ? "http://127.0.0.1:8799" : "https://brain-os.kalakasanyt.workers.dev";
const STATUS_URL = API + "/s";
const AG = { claude: "Claude", houston: "Houston", codex: "Codex", mac: "Mac", jurek: "Ty", system: "Brain OS" };
const AG_ACC = { claude: "Claude'a", houston: "Houstona", codex: "Codexa", mac: "Maca" };
const AG_NODE = { claude: "claudecode", houston: "houston" };
const OPEN_ST = ["new", "taken", "followup", "needs"];
const te = new TextEncoder();
const hexOf = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const tob64 = (u8) => btoa(String.fromCharCode(...u8));
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(.22,.8,.24,1)";

const ST = { live: "Działa samo", ondemand: "Na żądanie", rare: "Rzadko używane", idle: "Chodzi na próżno", manual: "Ręcznie", sleep: "Uśpione", dead: "Martwe", wait: "Czeka" };
const ACTIVE = (n) => !["sleep", "dead", "idle"].includes(n.status) && n.w > 0;

const GLYPHS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2H4.4z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/>',
  check: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4"/>',
  grade: '<path d="M4 20h16M7 16.5v-4M12 16.5V7.5M17 16.5v-6.5"/>',
  cart: '<path d="M3 4h2.2l2.3 10.3a2 2 0 0 0 2 1.5h7.4a2 2 0 0 0 1.9-1.4L20.6 8H6.1"/><circle cx="9.5" cy="20" r="1.3"/><circle cx="17" cy="20" r="1.3"/>',
  laptop: '<rect x="4.5" y="5" width="15" height="10.5" rx="1.8"/><path d="M2.5 19h19"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r=".9"/><circle cx="15" cy="15" r=".9"/><circle cx="12" cy="12" r=".9"/>',
  film: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7.5 5v14M16.5 5v14M3 9.7h4.5M3 14.3h4.5M16.5 9.7H21M16.5 14.3H21"/>',
  scissors: '<circle cx="6.5" cy="6.5" r="2.6"/><circle cx="6.5" cy="17.5" r="2.6"/><path d="M8.6 8.1 20 17M8.6 15.9 20 7"/>',
  store: '<path d="M4 10h16M5.2 10l1.6-5h10.4l1.6 5M5.5 10v9.5h13V10M10 19.5v-5h4v5"/>',
  rocket: '<path d="M12 2.8c3.2 2.6 4.6 6.2 4.4 10.4l-1.9 3.1h-5l-1.9-3.1C7.4 9 8.8 5.4 12 2.8z"/><circle cx="12" cy="10" r="1.7"/><path d="M7.7 13.2 5 16.6l2.9 1M16.3 13.2l2.7 3.4-2.9 1M10.3 19.5h3.4"/>',
  shield: '<path d="M12 3l7.2 3v5.2c0 4.5-3 8-7.2 9.8-4.2-1.8-7.2-5.3-7.2-9.8V6z"/><path d="M9 12l2.1 2.1L15.2 10"/>',
  brain: '<circle cx="6" cy="7" r="2.2"/><circle cx="18" cy="7" r="2.2"/><circle cx="12" cy="18" r="2.2"/><circle cx="12" cy="10.5" r="1.4"/><path d="M8 8l3 1.7M16 8l-3 1.7M12 12v3.8M7.2 9l3.8 7.3M16.8 9 13 16.3"/>',
  archive: '<rect x="3.5" y="4" width="17" height="5" rx="1.5"/><path d="M5 9v9.2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"/>',
  wheat: '<path d="M12 21V6.5"/><path d="M12 11.5C9.6 11 8 9 8 6.5c2.4.5 4 2.5 4 5zM12 11.5c2.4-.5 4-2.5 4-5-2.4.5-4 2.5-4 5zM12 16.5c-2.4-.5-4-2.5-4-5 2.4.5 4 2.5 4 5zM12 16.5c2.4-.5 4-2.5 4-5-2.4.5-4 2.5-4 5zM12 6.5c-1.2-.9-1.6-2.4-1.1-3.8 1.3.8 1.8 2.3 1.1 3.8z"/>',
  key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M21 12v2.2"/>',
};

const state = {
  sel: null, dom: null, hov: null, hovDom: null, live: null, theme: "grafit", iconMode: "color", geo: null, pos: new Map(),
  tasks: new Map(), taskSince: 0, online: {}, askWho: "", askKey: null, drafts: {}, replyDrafts: {}, showOld: {}, syncing: false, syncAgain: false, mode: "map",
  chat: { conv: localStorage.getItem("brainos.conv"), msgs: [], convs: [], busy: false, loaded: false, loading: false, draft: "" },
  brain: { files: null, stamp: 0, open: null, doc: null, missing: null, q: "", hits: null, focus: "", find: "", closed: new Set(["log"]), loading: null },
  lessons: { list: [], byId: new Map(), loaded: false, filter: "all", src: "", kind: "zasada", project: "", draft: "", t: 0 },
};
let ENC = null;
if (["localhost", "127.0.0.1"].includes(location.hostname)) window.__bos = state;

async function deriveRaw(pw, salt, iter) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base, 256));
}
async function decryptWith(key, iv, ct) {
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct));
}
async function gunzipJSON(u8) {
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text());
}

async function boot() {
  applyPrefs();
  $("#lockForm").addEventListener("submit", onPassword);
  try {
    ENC = await (await fetch("data.enc", { cache: "no-cache" })).json();
  } catch {
    $("#lockErr").textContent = "Nie mogę wczytać danych.";
    return;
  }
  const saved = localStorage.getItem("brainos.k");
  if (saved && localStorage.getItem("brainos.salt") === ENC.salt) {
    try {
      await unlock(b64(saved), true);
      return;
    } catch {
      localStorage.removeItem("brainos.k");
    }
  }
  $("#pw").focus();
}

async function onPassword(e) {
  e.preventDefault();
  const pw = $("#pw").value;
  if (!pw || !ENC || state.key) return;
  $("#lockErr").textContent = "";
  try {
    const raw = await deriveRaw(pw, b64(ENC.salt), ENC.iter);
    await unlock(raw, false);
    localStorage.setItem("brainos.k", tob64(raw));
    localStorage.setItem("brainos.salt", ENC.salt);
  } catch {
    const lock = $("#lock");
    $("#lockErr").textContent = "Złe hasło";
    lock.classList.remove("shake");
    void lock.offsetWidth;
    lock.classList.add("shake");
    $("#pw").select();
  }
}

async function unlock(raw, instant) {
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt", "encrypt"]);
  const plain = await decryptWith(key, b64(ENC.iv), b64(ENC.ct));
  const { data, icons } = await gunzipJSON(plain);
  const hk = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  state.token = hexOf(await crypto.subtle.sign("HMAC", hk, te.encode("brainos-tasks")));
  state.key = key;
  state.data = data;
  state.icons = icons;
  start(instant);
}

function start(instant) {
  const lock = $("#lock");
  if (instant) lock.hidden = true;
  else {
    lock.classList.add("out");
    setTimeout(() => (lock.hidden = true), 600);
  }
  $("#os").hidden = false;
  prepare();
  renderSide();
  layout(true);
  renderPanel(true);
  bind();
  bindViews();
  clock();
  pollLive();
  syncTasks();
  schedulePackets();
  if (!localStorage.getItem("brainos.hall")) {
    localStorage.setItem("brainos.hall", "1");
    localStorage.setItem("brainos.mode", "hala");
  }
  setMode(localStorage.getItem("brainos.mode") || "hala");
  let t;
  new ResizeObserver(() => {
    clearTimeout(t);
    t = setTimeout(() => {
      const st = $("#stage");
      if (state.mode !== "map" || !st.clientWidth) return;
      if (state.geo && st.clientWidth === state.geo.W && st.clientHeight === state.geo.H) return;
      layout(false);
    }, 90);
  }).observe($("#stage"));
}

function wavg(list) {
  const w = list.reduce((s, n) => s + n.w, 0);
  return w ? list.reduce((s, n) => s + n.w * n.level, 0) / w : 0;
}

function prepare() {
  const D = state.data;
  state.byId = new Map(D.nodes.map((n) => [n.id, n]));
  state.domIdx = new Map(D.domains.map((d, i) => [d.id, i]));
  state.rel = new Map(D.nodes.map((n) => [n.id, new Set()]));
  state.links = [];
  const seen = new Set();
  for (const n of D.nodes)
    for (const t of n.links || []) {
      if (!state.byId.has(t) || t === n.id) continue;
      const k = [n.id, t].sort().join("|");
      if (seen.has(k)) continue;
      seen.add(k);
      state.links.push({ a: n.id, b: t, agent: !!(n.agent || state.byId.get(t).agent) });
      state.rel.get(n.id).add(t);
      state.rel.get(t).add(n.id);
    }
  state.domAvg = D.domains.map((d) => wavg(D.nodes.filter((n) => n.domain === d.id && ACTIVE(n))));
  state.active = D.nodes.filter(ACTIVE);
  state.score = wavg(state.active);
  const c = (f) => D.nodes.filter(f).length;
  state.counts = {
    live: c((n) => n.status === "live"),
    ondemand: c((n) => n.status === "ondemand"),
    manual: c((n) => n.status === "manual"),
    idle: c((n) => n.status === "rare" || n.status === "idle"),
    sleep: c((n) => n.status === "sleep" || n.status === "wait"),
    dead: c((n) => n.status === "dead"),
  };
}

function iconHTML(icon) {
  const [kind, name] = icon.split(":");
  const mono = state.iconMode === "mono";
  if (kind === "app") {
    const src = (mono && state.icons.mono[name]) || state.icons.app[name];
    return `<img src="${src}" alt="" draggable="false">`;
  }
  if (kind === "si") {
    const s = state.icons.si[name];
    const bg = mono ? "var(--tile)" : s.bg;
    const fg = mono ? "var(--tileFg)" : s.fg;
    return `<svg class="tile" viewBox="0 0 24 24"><rect x="2.35" y="2.35" width="19.3" height="19.3" rx="4.35" fill="${bg}"/><g transform="translate(7.1 7.1) scale(.408)"><path d="${s.d}" fill="${fg}"/></g></svg>`;
  }
  return `<svg class="tile" viewBox="0 0 24 24"><rect x="2.35" y="2.35" width="19.3" height="19.3" rx="4.35" fill="var(--tile)"/><g transform="translate(6.6 6.6) scale(.45)" fill="none" stroke="var(--tileFg)" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[name] || ""}</g></svg>`;
}

function caption(v) {
  if (v >= 100) return "W pełni samo";
  if (v >= 85) return "Prawie samo";
  if (v >= 60) return "Głównie samo";
  if (v >= 40) return "Pół na pół";
  if (v >= 15) return "Głównie Ty";
  if (v > 0) return "Prawie ręcznie";
  return "Ręcznie";
}

function daysTo(date) {
  const t = new Date(date + "T00:00:00");
  const n = new Date();
  n.setHours(0, 0, 0, 0);
  return Math.round((t - n) / 864e5);
}
function dueText(d) {
  if (d < 0) return "minęło";
  if (d === 0) return "dziś";
  if (d === 1) return "jutro";
  return `za ${d} dni`;
}
function ago(ts) {
  const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (m < 1) return "przed chwilą";
  if (m < 60) return `${m} min temu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h temu`;
  return `${Math.round(h / 24)} d temu`;
}
const fmtDate = (s) => new Date(s + "T12:00:00").toLocaleDateString("pl-PL", { day: "numeric", month: "long" });

function effStatus(n) {
  const chk = n.live && state.live?.checks?.[n.live];
  return chk && chk.s === "err" ? "err" : n.status;
}

/* Side column */
function renderSide() {
  const D = state.data;
  const k = state.counts;
  const stat = (v, cls, txt) => `<div class="stat"><b>${v}</b><span><i class="sd ${cls}"></i>${txt}</span></div>`;
  $("#side").innerHTML = `
    <div class="side-head">
      <h2>Poziom automatyzacji życia</h2>
      <div class="score"><b id="scoreNum">${reduced ? Math.round(state.score) : 0}</b><span>%</span></div>
      <p class="score-sub">${state.active.length} aktywnych rzeczy, ${k.live} z nich działa całkiem samo</p>
    </div>
    <div class="stats">
      ${stat(k.live, "live", "działa samo")}${stat(k.ondemand, "ondemand", "na żądanie")}
      ${stat(k.manual, "manual", "ręcznie")}${stat(k.idle, "rare", "rzadko")}
      ${stat(k.sleep, "sleep", "uśpione")}${stat(k.dead, "dead", "martwe")}
    </div>
    <div class="doms">
      <h3>Dziedziny</h3>
      ${D.domains.map((d, i) => `<button class="dom-row" data-dom="${d.id}" style="--v:${state.domAvg[i].toFixed(1)};--d:${(0.5 + i * 0.05).toFixed(2)}s"><span>${esc(d.name)}</span><i></i><em>${Math.round(state.domAvg[i])}%</em></button>`).join("")}
    </div>
    <div class="legend">
      <p><kbd>P</kbd> mapa · <kbd>C</kbd> czat · <kbd>B</kbd> brain · <kbd>L</kbd> lekcje</p>
      <p><kbd>F</kbd> pełny ekran · <kbd>T</kbd> motyw · <kbd>M</kbd> ikony · <kbd>Esc</kbd> przegląd</p>
    </div>`;
  if (!reduced) countUp($("#scoreNum"), Math.round(state.score), 1300, 350);
}

function countUp(el, to, dur, delay) {
  const t0 = performance.now() + delay;
  const step = (t) => {
    const p = Math.min(1, Math.max(0, (t - t0) / dur));
    el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* Web layout */
function svgEl(tag, attrs, parent) {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(el);
  return el;
}

function layout(first) {
  const stage = $("#stage");
  const W = stage.clientWidth;
  const H = stage.clientHeight;
  if (!W || !H) return;
  const n = state.data.domains.length;
  const lblFs = Math.max(9.5, Math.min(13, H * 0.0125));
  let R = (H / 2) * 0.83;
  state.data.domains.forEach((d, i) => {
    const c = Math.abs(Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n));
    if (c < 0.3) return;
    const lw = d.name.length * lblFs * 0.74 + 8;
    R = Math.min(R, (W / 2 - lw) / (1.1 * c));
  });
  const g = { W, H, cx: W / 2, cy: H / 2 + H * 0.005, R, n, r0: R * 0.27, hub: R * 0.13 };
  g.ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  g.rad = (l) => g.r0 + ((R - g.r0) * l) / 100;
  g.pt = (a, r) => ({ x: g.cx + Math.cos(a) * r, y: g.cy + Math.sin(a) * r });
  g.s = Math.max(24, Math.min(58, R * 0.088));
  g.fs = Math.max(9.5, Math.min(13.5, g.s * 0.31));
  state.geo = g;
  const web = $("#web");
  Object.assign(web.style, { left: "0px", top: "0px", width: W + "px", height: H + "px" });
  web.style.setProperty("--R", R + "px");
  for (const id of ["#webSvg", "#linkSvg", "#fxSvg"]) $(id).setAttribute("viewBox", `0 0 ${W} ${H}`);
  drawWeb(first);
  placeNodes(first);
  drawLinks(first);
  placeLabels(first);
  placeHub(first);
  updateClasses();
}

function sagPath(a1, a2, r, sag) {
  const g = state.geo;
  const p1 = g.pt(a1, r);
  const p2 = g.pt(a2, r);
  const c = g.pt((a1 + a2) / 2, r * sag);
  return `M${p1.x.toFixed(1)},${p1.y.toFixed(1)}Q${c.x.toFixed(1)},${c.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
}

function drawWeb(first) {
  const g = state.geo;
  const svg = $("#webSvg");
  svg.innerHTML = "";
  const half = Math.PI / g.n;
  const wedges = svgEl("g", {}, svg);
  state.data.domains.forEach((d, i) => {
    const a1 = g.ang(i) - half;
    const a2 = g.ang(i) + half;
    const p1 = g.pt(a1, g.hub);
    const p2 = g.pt(a1, g.R * 1.06);
    const p3 = g.pt(a2, g.R * 1.06);
    const p4 = g.pt(a2, g.hub);
    svgEl("path", { class: "wedge", "data-dom": d.id, d: `M${p1.x},${p1.y}L${p2.x},${p2.y}A${g.R * 1.06},${g.R * 1.06} 0 0 1 ${p3.x},${p3.y}L${p4.x},${p4.y}A${g.hub},${g.hub} 0 0 0 ${p1.x},${p1.y}z` }, wedges);
  });
  const threads = svgEl("g", {}, svg);
  const levels = [0, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100];
  const sagBase = Math.cos(half);
  levels.forEach((l, k) => {
    const r = g.rad(l);
    const main = l % 25 === 0;
    const grp = svgEl("g", {}, threads);
    let d = "";
    for (let i = 0; i < g.n; i++) d += sagPath(g.ang(i), g.ang(i + 1), r, sagBase - 0.055 - (l / 100) * 0.03);
    svgEl("path", { class: "thread" + (main ? " main" : ""), d }, grp);
    if (first && !reduced) grp.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 650, delay: 260 + k * 70, easing: EASE, fill: "backwards" });
  });
  const spokes = svgEl("g", {}, svg);
  for (let i = 0; i < g.n; i++) {
    const a = g.ang(i);
    const p1 = g.pt(a, g.hub);
    const p2 = g.pt(a, g.R * 1.045);
    const line = svgEl("line", { class: "spoke", x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }, spokes);
    if (first && !reduced) {
      const len = g.R * 1.045 - g.hub;
      line.style.strokeDasharray = len;
      line.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 760, delay: i * 32, easing: EASE, fill: "backwards" });
    }
  }
  const lblA = g.ang(0) - half;
  const rl = svgEl("g", {}, svg);
  [0, 25, 50, 75, 100].forEach((l) => {
    const p = g.pt(lblA, g.rad(l));
    const t = svgEl("text", { class: "ringlbl", x: p.x, y: p.y + 3, "text-anchor": "middle" }, rl);
    t.textContent = l === 100 ? "100%" : String(l);
  });
  if (first && !reduced) rl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, delay: 900, fill: "backwards" });
  const radarG = svgEl("g", { transform: `translate(${g.cx},${g.cy})` }, svg);
  const pts = state.domAvg.map((v, i) => {
    const a = g.ang(i);
    const r = g.rad(v);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, a, r };
  });
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const am = p.a + half;
    const rm = ((p.r + q.r) / 2) * (sagBase - 0.03);
    d += `Q${(Math.cos(am) * rm).toFixed(1)},${(Math.sin(am) * rm).toFixed(1)} ${q.x.toFixed(1)},${q.y.toFixed(1)}`;
  }
  const radar = svgEl("path", { class: "radar", d: d + "z" }, radarG);
  const dots = svgEl("g", {}, radarG);
  pts.forEach((p) => svgEl("circle", { class: "radar-dot", cx: p.x, cy: p.y, r: Math.max(1.6, g.R * 0.0055) }, dots));
  if (first && !reduced) {
    radar.animate([{ transform: "scale(.12)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 1100, delay: 620, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
    dots.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 1500, fill: "backwards" });
  }
}

function placeNodes(first) {
  const g = state.geo;
  const D = state.data;
  const half = Math.PI / g.n;
  const spread = half * 0.95;
  const label = (n) => n.short || n.name;
  const items = D.nodes.map((n) => {
    const i = state.domIdx.get(n.domain);
    const lw = label(n).length * g.fs * 0.55 + 4;
    const rt = g.rad(n.level);
    const low = n.level <= 10;
    return { n, i, base: g.ang(i), rt, lo: rt - g.R * (low ? 0.03 : 0.1), hi: rt + g.R * (low ? 0.2 : 0.1), w: Math.max(g.s, lw), h: g.s + g.fs * 1.3 + 2, a: 0, r: rt };
  });
  const byDom = new Map();
  for (const it of items) (byDom.get(it.i) || byDom.set(it.i, []).get(it.i)).push(it);
  for (const list of byDom.values()) {
    list.sort((a, b) => a.rt - b.rt || b.n.w - a.n.w);
    list.forEach((it, k) => {
      const m = list.length;
      const t = m === 1 ? 0 : (k / (m - 1)) * 2 - 1;
      it.a = it.base + t * spread * 0.7 * (k % 2 ? -1 : 1);
    });
  }
  const minR = g.hub + g.s * 0.72 + 4;
  const maxR = g.R * 1.03;
  const xy = (it) => {
    it.x = g.cx + Math.cos(it.a) * it.r;
    it.y = g.cy + Math.sin(it.a) * it.r;
    it.by = it.y + (it.h - g.s) / 2;
  };
  items.forEach(xy);
  const gap = Math.max(3, g.s * 0.12);
  for (let iter = 0; iter < 420; iter++) {
    let worst = 0;
    for (let p = 0; p < items.length; p++)
      for (let q = p + 1; q < items.length; q++) {
        const A = items[p];
        const B = items[q];
        const ox = (A.w + B.w) / 2 + gap - Math.abs(A.x - B.x);
        const oy = (A.h + B.h) / 2 + gap - Math.abs(A.by - B.by);
        if (ox <= 0 || oy <= 0) continue;
        worst = Math.max(worst, Math.min(ox, oy));
        let dx = 0;
        let dy = 0;
        if (ox < oy) dx = (A.x < B.x ? -1 : 1) * ox * 0.5;
        else dy = (A.by < B.by ? -1 : 1) * oy * 0.5;
        for (const [it, sx, sy] of [[A, dx, dy], [B, -dx, -dy]]) {
          const ca = Math.cos(it.a);
          const sa = Math.sin(it.a);
          it.a += (sx * -sa + sy * ca) / Math.max(it.r, 1);
          it.r += (sx * ca + sy * sa) * 0.85;
        }
      }
    for (const it of items) {
      it.r += (it.rt - it.r) * 0.012;
      it.a += (it.base - it.a) * 0.002;
      it.a = Math.max(it.base - spread, Math.min(it.base + spread, it.a));
      it.r = Math.max(Math.max(minR, it.lo), Math.min(it.hi, maxR, it.r));
      xy(it);
    }
    if (worst < 0.5 && iter > 40) break;
  }
  const box = $("#nodes");
  if (first) box.innerHTML = "";
  const order = [...items].sort((a, b) => a.i - b.i || a.r - b.r);
  order.forEach((it, k) => {
    const n = it.n;
    state.pos.set(n.id, { x: it.x, y: it.y });
    let el = box.querySelector(`[data-id="${n.id}"]`);
    if (!el) {
      el = document.createElement("button");
      el.className = `node st-${n.status}`;
      el.dataset.id = n.id;
      el.setAttribute("aria-label", n.name);
      el.innerHTML = `<span class="ico">${iconHTML(n.icon)}</span><span class="dot"></span><span class="tq" hidden></span><span class="lbl">${esc(label(n))}</span>`;
      if (first && !reduced) {
        el.classList.add("in");
        el.style.setProperty("--d", 700 + k * 16 + "ms");
        el.addEventListener("animationend", () => el.classList.remove("in"), { once: true });
      }
      box.appendChild(el);
    }
    el.style.setProperty("--s", g.s.toFixed(1) + "px");
    el.style.setProperty("--fs", g.fs.toFixed(1) + "px");
    el.style.left = it.x.toFixed(1) + "px";
    el.style.top = it.y.toFixed(1) + "px";
  });
  paintDots();
  paintBadges();
}

function paintDots() {
  for (const el of document.querySelectorAll(".node")) {
    const n = state.byId.get(el.dataset.id);
    const st = effStatus(n);
    const dot = el.querySelector(".dot");
    const show = st === "err" || ["live", "ondemand", "rare", "idle", "wait"].includes(st);
    dot.className = "dot" + (show ? ` sd ${st}` : "");
    dot.hidden = !show;
  }
}

function linkPath(fromId, toId) {
  const g = state.geo;
  const A = state.pos.get(fromId);
  const B = state.pos.get(toId);
  const mx = (A.x + B.x) / 2 - g.cx;
  const my = (A.y + B.y) / 2 - g.cy;
  const sameDom = state.byId.get(fromId).domain === state.byId.get(toId).domain;
  const f = sameDom ? 1.18 : 0.5;
  return `M${A.x.toFixed(1)},${A.y.toFixed(1)}Q${(g.cx + mx * f).toFixed(1)},${(g.cy + my * f).toFixed(1)} ${B.x.toFixed(1)},${B.y.toFixed(1)}`;
}

function drawLinks(first) {
  const svg = $("#linkSvg");
  svg.innerHTML = "";
  for (const l of state.links) {
    const A = state.byId.get(l.a);
    const from = A.agent ? l.a : state.byId.get(l.b).agent ? l.b : l.a;
    const to = from === l.a ? l.b : l.a;
    l.from = from;
    l.to = to;
    l.d = linkPath(from, to);
    l.el = svgEl("path", { class: "link" + (l.agent ? " agent" : ""), d: l.d }, svg);
  }
  if (first && !reduced) svg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, delay: 1500, fill: "backwards" });
}

function placeLabels(first) {
  const g = state.geo;
  const box = $("#labels");
  box.innerHTML = "";
  state.data.domains.forEach((d, i) => {
    const a = g.ang(i);
    const p = g.pt(a, g.R * 1.1);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const el = document.createElement("button");
    el.className = "dlbl";
    el.dataset.dom = d.id;
    el.innerHTML = `<b>${esc(d.name)}</b><em>${Math.round(state.domAvg[i])}%</em>`;
    let tx = "-50%";
    let ty = "-50%";
    if (c > 0.3) {
      tx = "0%";
      el.style.textAlign = "left";
    } else if (c < -0.3) {
      tx = "-100%";
      el.style.textAlign = "right";
    } else ty = s < 0 ? "-100%" : "0%";
    el.style.left = p.x + "px";
    el.style.top = p.y + "px";
    el.style.transform = `translate(${tx},${ty})`;
    box.appendChild(el);
    if (first && !reduced) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, delay: 500 + i * 40, fill: "backwards" });
  });
}

function placeHub(first) {
  const g = state.geo;
  const hub = $("#hub");
  const d = g.hub * 2;
  Object.assign(hub.style, { width: d + "px", height: d + "px", left: g.cx - g.hub + "px", top: g.cy - g.hub + "px" });
  hub.innerHTML = `<div><b style="font-size:${(g.hub * 0.42).toFixed(1)}px">${esc(state.data.owner)}</b><small style="font-size:${Math.max(8, g.hub * 0.13).toFixed(1)}px">środek = Ty</small></div>`;
  hub.title = "Przegląd";
  if (first && !reduced) hub.animate([{ opacity: 0, transform: "scale(.7)" }, { opacity: 1, transform: "scale(1)" }], { duration: 700, delay: 150, easing: "cubic-bezier(.2,1.25,.32,1)", fill: "backwards" });
}

/* State and classes */
function updateClasses() {
  const sel = state.sel;
  const rel = sel ? state.rel.get(sel) : null;
  const hov = !sel && state.hov;
  const hrel = hov ? state.rel.get(hov) : null;
  const body = document.body;
  body.classList.toggle("has-sel", !!sel);
  body.classList.toggle("has-dom", !!state.dom);
  body.classList.toggle("has-hov", !!hov);
  for (const el of document.querySelectorAll(".node")) {
    const id = el.dataset.id;
    const n = state.byId.get(id);
    el.classList.toggle("is-sel", id === sel);
    el.classList.toggle("is-rel", !!rel?.has(id));
    el.classList.toggle("is-hov", id === hov);
    el.classList.toggle("is-hrel", !!hrel?.has(id));
    el.classList.toggle("in-dom", !!state.dom && n.domain === state.dom);
  }
  for (const l of state.links) {
    l.el.classList.toggle("on", !!sel && (l.a === sel || l.b === sel));
    l.el.classList.toggle("hov", !!hov && (l.a === hov || l.b === hov));
  }
  const domOn = state.dom || state.hovDom;
  for (const el of document.querySelectorAll(".wedge")) el.classList.toggle("on", el.dataset.dom === domOn);
  for (const el of document.querySelectorAll(".dlbl, .dom-row")) el.classList.toggle("on", el.dataset.dom === domOn);
}

function select(id) {
  state.sel = id;
  state.dom = null;
  updateClasses();
  renderPanel(true);
}
function selectDom(id) {
  state.dom = state.dom === id ? null : id;
  state.sel = null;
  updateClasses();
  renderPanel(true);
}

/* Panel */
function renderPanel(animate) {
  const box = $("#panelIn");
  const focus = focusState();
  const top = box.scrollTop;
  state.askKey = askCtx().key;
  let html;
  if (state.sel) html = nodePanel(state.byId.get(state.sel));
  else if (state.dom) html = domPanel(state.data.domains[state.domIdx.get(state.dom)]);
  else html = overviewPanel();
  box.innerHTML = `<div class="${animate && !reduced ? "p-enter" : ""}">${html}</div>`;
  restoreDrafts(animate ? null : focus);
  box.scrollTop = animate ? 0 : top;
}

function row(n, right) {
  return `<button class="row" data-go="${n.id}"><span class="ri">${iconHTML(n.icon)}</span><span class="rt"><b>${esc(n.name)}</b><span>${esc(right.sub)}</span></span><span class="rv">${right.v}</span></button>`;
}
const lvlBar = (v) => `<i style="--v:${v}"></i>${Math.round(v)}%`;
const firstSentence = (s) => (s || "").split(/(?<=[.:!?])\s/)[0];

function overviewPanel() {
  const D = state.data;
  const k = state.counts;
  const dec = D.decisions
    .map((x) => {
      const due = x.date ? `<em>${dueText(daysTo(x.date))}</em>` : "";
      const tag = x.node ? "button" : "div";
      return `<${tag} class="dec-item"${x.node ? ` data-go="${x.node}"` : ""}><b>${esc(x.title)}${due}</b><span>${esc(x.text)}</span></${tag}>`;
    })
    .join("");
  const gaps = [...state.active]
    .filter((n) => n.status !== "live")
    .sort((a, b) => (100 - b.level) * b.w - (100 - a.level) * a.w)
    .slice(0, 6)
    .map((n) => row(n, { sub: firstSentence(n.next) || n.tag, v: lvlBar(n.level) }))
    .join("");
  const best = D.nodes
    .filter((n) => n.status === "live" && n.w > 0)
    .sort((a, b) => b.level * b.w - a.level * a.w || b.w - a.w)
    .slice(0, 5)
    .map((n) => row(n, { sub: n.when || "", v: lvlBar(n.level) }))
    .join("");
  const grave = D.graveyard.map((x) => `<div><b>${esc(x.name)}</b>${esc(x.when)}, ${esc(x.why)}</div>`).join("");
  return `
    <p class="p-kicker">Przegląd</p>
    <h2 class="p-title">Stan na ${fmtDate(D.updated)}</h2>
    <p class="p-sub">${k.live} rzeczy działa całkiem samo, ${k.manual} wciąż robisz ręcznie. Kliknij ikonę, żeby zobaczyć, jak działa, albo poproś agentów o coś.</p>
    ${askBox(askCtx())}
    <div class="sec"><h4>Do decyzji</h4><div class="dec">${dec}</div></div>
    <div class="sec"><h4>Najwięcej ręcznej roboty</h4><div class="rows">${gaps}</div></div>
    <div class="sec"><h4>Najmocniejsze automaty</h4><div class="rows">${best}</div></div>
    <div class="sec"><h4>Cmentarz asystentów</h4><div class="grave">${grave}</div></div>
    <div class="sec howto"><h4>Jak czytać</h4>
      <p>Środek pajęczyny to Ty. Im dalej od środka leży ikona, tym więcej dzieje się bez Ciebie. Jasny kształt to zasięg automatyzacji w każdej dziedzinie, a cienkie nitki łączą rzeczy, które ze sobą współpracują.</p>
      <p><i class="sd live"></i>działa samo &nbsp; <i class="sd ondemand"></i>na żądanie &nbsp; <i class="sd rare"></i>rzadko &nbsp; <i class="sd idle"></i>chodzi na próżno &nbsp; <i class="sd err"></i>awaria</p>
      <p>Zielone kropki na nitkach pokazują, kto komu przekazuje sprawy. To ilustracja przepływu, a nie zdarzenia na żywo; stan na żywo pokazują kropki przy ikonach i pasek u góry.</p>
      <p>Prośbę wpisujesz w panelu dowolnej rzeczy. Biorą ją w wyścigu agenci, którzy to umieją: Claude na Macu i Houston w ChatGPT. Białe kropki biegną od agenta do rzeczy, nad którą właśnie pracuje, a liczba na ikonie to otwarte prośby.</p>
    </div>`;
}

function nodePanel(n) {
  const dom = state.data.domains[state.domIdx.get(n.domain)];
  const st = n.status;
  const pills = [`<span class="pill"><i class="sd ${st}"></i>${ST[st]}</span>`, `<button class="pill" data-dom="${dom.id}">${esc(dom.name)}</button>`];
  if (n.agent) pills.push(`<span class="pill">Agent</span>`);
  if (n.opens) pills.push(`<span class="pill">${n.opens} otwarć na Macu</span>`);
  const how = (n.how || []).map(([b, s]) => `<li><b>${esc(b)}</b><span>${esc(s)}</span></li>`).join("");
  const facts = [];
  if (n.where?.length) facts.push(["Gdzie", esc(n.where.join(", "))]);
  if (n.when) facts.push(["Kiedy", esc(n.when)]);
  if (n.engine) facts.push(["Silnik", esc(n.engine)]);
  if (n.since) facts.push(["Od kiedy", esc(n.since)]);
  let liveRow = "";
  if (n.live) {
    const chk = state.live?.checks?.[n.live];
    if (chk) {
      const cls = chk.s === "err" ? "live-err" : chk.s === "ok" ? "live-ok" : "";
      liveRow = `<dt>Na żywo</dt><dd class="${cls}">${esc(chk.t)}<br><span style="color:var(--fg3)">sprawdzone ${ago(state.live.ts)}</span></dd>`;
    } else liveRow = `<dt>Na żywo</dt><dd style="color:var(--fg3)">brak odczytu z Maca</dd>`;
  }
  const dl = n.deadline ? `<div class="deadline"><b>${new Date(n.deadline.date + "T12:00:00").toLocaleDateString("pl-PL", { day: "numeric", month: "short" })} · ${esc(n.deadline.text)}</b><span>${dueText(daysTo(n.deadline.date))}</span></div>` : "";
  const chips = (n.links || [])
    .filter((id) => state.byId.has(id))
    .map((id) => {
      const m = state.byId.get(id);
      return `<button class="chip" data-go="${id}"><span class="ci">${iconHTML(m.icon)}</span>${esc(m.name)}</button>`;
    })
    .join("");
  const backlinks = [...state.rel.get(n.id)]
    .filter((id) => !(n.links || []).includes(id))
    .map((id) => {
      const m = state.byId.get(id);
      return `<button class="chip" data-go="${id}"><span class="ci">${iconHTML(m.icon)}</span>${esc(m.name)}</button>`;
    })
    .join("");
  return `
    <div class="p-head"><div class="ic">${iconHTML(n.icon)}</div><div><p class="p-kicker">${esc(dom.name)}</p><h2 class="p-title">${esc(n.name)}</h2>${n.sub ? `<p class="p-sub">${esc(n.sub)}</p>` : ""}</div></div>
    <div class="pills">${pills.join("")}</div>
    ${askBox(askCtx())}
    <div class="lvl"><b>${n.level}<small>%</small></b><span class="cap">${caption(n.level)}</span>
      <div class="bar2" style="--v:${n.level}"><i></i><s style="left:25%"></s><s style="left:50%"></s><s style="left:75%"></s></div>
      <div class="ends"><span>robisz Ty</span><span>dzieje się samo</span></div></div>
    <p class="tag">${esc(n.tag)}</p>
    ${dl}
    ${how ? `<div class="sec"><h4>Jak to działa</h4><ol class="flow">${how}</ol></div>` : ""}
    ${facts.length || liveRow ? `<div class="sec"><h4>Szczegóły</h4><dl class="facts">${facts.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}${liveRow}</dl></div>` : ""}
    ${n.you?.length ? `<div class="sec"><h4>Zostaje dla Ciebie</h4><ul class="you">${n.you.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
    ${n.next ? `<div class="sec"><h4>Następny krok</h4><p class="next">${esc(n.next)}</p></div>` : ""}
    ${chips || backlinks ? `<div class="sec"><h4>Połączone</h4><div class="chips">${chips}${backlinks}</div></div>` : ""}`;
}

function domPanel(d) {
  const i = state.domIdx.get(d.id);
  const v = Math.round(state.domAvg[i]);
  const list = state.data.nodes
    .filter((n) => n.domain === d.id)
    .sort((a, b) => ACTIVE(b) - ACTIVE(a) || b.level - a.level)
    .map((n) => row(n, { sub: ST[n.status], v: lvlBar(n.level) }))
    .join("");
  return `
    <p class="p-kicker">Dziedzina</p>
    <h2 class="p-title">${esc(d.name)}</h2>
    <div class="lvl"><b>${v}<small>%</small></b><span class="cap">${caption(v)}</span>
      <div class="bar2" style="--v:${v}"><i></i><s style="left:25%"></s><s style="left:50%"></s><s style="left:75%"></s></div>
      <div class="ends"><span>robisz Ty</span><span>dzieje się samo</span></div></div>
    <p class="tag">${esc(d.desc)}</p>
    ${askBox(askCtx())}
    <div class="sec"><h4>W tej dziedzinie</h4><div class="rows">${list}</div></div>`;
}

/* Request queue shared by the agents */
async function sealObj(obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, state.key, te.encode(JSON.stringify(obj))));
  return JSON.stringify({ iv: tob64(iv), ct: tob64(ct) });
}
async function unsealObj(s) {
  try {
    const j = JSON.parse(s);
    return JSON.parse(new TextDecoder().decode(await decryptWith(state.key, b64(j.iv), b64(j.ct))));
  } catch {
    return {};
  }
}
async function tapi(path, body) {
  const r = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${state.token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

function askCtx() {
  if (state.sel) {
    const n = state.byId.get(state.sel);
    const d = state.data.domains[state.domIdx.get(n.domain)];
    return { key: n.id, node: n.id, agents: n.agents || ["claude"], name: n.name, ctx: { name: n.name, sub: n.sub || "", domain: d.name, about: n.tag || "" } };
  }
  if (state.dom) {
    const d = state.data.domains[state.domIdx.get(state.dom)];
    const agents = [...new Set(state.data.nodes.filter((n) => n.domain === d.id).flatMap((n) => n.agents || ["claude"]))];
    return { key: `dom:${d.id}`, node: `dom:${d.id}`, agents, name: d.name, ctx: { name: d.name, domain: d.name, about: d.desc } };
  }
  return { key: "brainos", node: "brainos", agents: ["claude", "houston"], name: "Brain OS", ctx: { name: "Brain OS", domain: "całość", about: "Prośba ogólna, nie przy jednej rzeczy." } };
}

function agentHint(pool) {
  const o = state.online;
  return pool
    .map((a) => {
      if (a === "claude") return o.claude ? "Claude na Macu" : o.mac ? "Claude czeka na zalogowanie na Macu" : "Mac śpi, Claude weźmie po obudzeniu";
      if (a === "houston") return o.houston ? "Houston budzi się sam" : "Houston jeszcze niepodłączony";
      return "";
    })
    .filter(Boolean)
    .join(" · ");
}

function askBox(c) {
  const pool = c.agents.filter((a) => AG_NODE[a]);
  const who = pool.includes(state.askWho) ? state.askWho : "";
  const chips =
    pool.length > 1
      ? `<button class="who${who === "" ? " on" : ""}" data-tact="who" data-who="">Kto pierwszy</button>` + pool.map((a) => `<button class="who${who === a ? " on" : ""}" data-tact="who" data-who="${a}">${AG[a]}</button>`).join("")
      : `<span class="who on solo">${AG[pool[0]]}</span>`;
  const ph = c.key === "brainos" ? "Poproś agentów o cokolwiek…" : `Poproś o coś przy: ${c.name}`;
  return `<div class="ask"><div class="ask-box"><textarea id="ask" rows="1" maxlength="4000" placeholder="${esc(ph)}" aria-label="${esc(ph)}"></textarea><button class="ask-send" data-tact="send" aria-label="Wyślij"><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></div><div class="ask-who"><span class="ask-l">Weźmie</span>${chips}<span class="ask-hint" id="askHint">${esc(agentHint(pool))}</span></div></div><div class="tasks" id="tasks">${tasksHTML(c.key)}</div>`;
}

function md(s) {
  const lines = esc(s).split("\n");
  let html = "";
  let list = false;
  let para = [];
  const flush = () => {
    if (para.length) html += `<p>${para.join("<br>")}</p>`;
    para = [];
  };
  for (const raw of lines) {
    const m = raw.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (m) {
      flush();
      if (!list) html += "<ul>";
      list = true;
      html += `<li>${m[1]}</li>`;
      continue;
    }
    if (list) html += "</ul>";
    list = false;
    if (!raw.trim()) flush();
    else para.push(raw);
  }
  flush();
  if (list) html += "</ul>";
  return html
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
}

function nodeName(key) {
  if (state.byId.has(key)) return state.byId.get(key).name;
  if (key.startsWith("dom:")) return state.data.domains[state.domIdx.get(key.slice(4))]?.name || key;
  if (key === "imessage") return "Wiadomości";
  return "Brain OS";
}

function taskCard(t, showNode) {
  const pool = t.agents.split(",");
  const a = t.agent;
  const st = t.status;
  let label;
  let dot;
  if (st === "new") {
    label = pool.length === 1 ? `Czeka na ${AG_ACC[pool[0]]}` : "Czeka, kto pierwszy weźmie";
    if (pool.length === 1 && pool[0] === "houston" && !state.online.houston) label += " (niepodłączony)";
    dot = "wait";
  } else if (st === "taken") [label, dot] = [`${AG[a]} pracuje`, "live"];
  else if (st === "followup") [label, dot] = [`${AG[a]} czyta odpowiedź`, "live"];
  else if (st === "needs") [label, dot] = [`${AG[a]} pyta Cię`, "ondemand"];
  else if (st === "done") [label, dot] = [`Gotowe · ${AG[a]}`, "done"];
  else if (st === "failed") [label, dot] = [`Nie wyszło${a ? ` · ${AG[a]}` : ""}`, "err"];
  else [label, dot] = ["Anulowane", "sleep"];
  const src = t.src !== "jurek" ? `<span class="task-src">${AG[t.src]} → ${pool.map((x) => AG[x]).join(" / ")}</span>` : "";
  const where = showNode ? (state.byId.has(t.node) ? `<button class="task-node" data-go="${t.node}">${esc(nodeName(t.node))}</button>` : t.node.startsWith("dom:") ? `<button class="task-node" data-dom="${t.node.slice(4)}">${esc(nodeName(t.node))}</button>` : `<span class="task-node">${esc(nodeName(t.node))}</span>`) : "";
  const cancel = st === "new" && t.src === "jurek" && !t.local ? `<button class="t-x" data-tact="cancel" data-id="${t.id}">Anuluj</button>` : "";
  let evs = "";
  let prog = null;
  for (const e of t.events) {
    const txt = e.data?.text || "";
    if (e.kind === "progress") {
      prog = txt;
      continue;
    }
    if (e.kind === "reply") evs += `<div class="ev ev-reply"><b>${e.who === "jurek" ? "Ty" : AG[e.who]}</b><p>${esc(txt)}</p></div>`;
    else evs += `<div class="ev ev-${e.kind}"><b>${AG[e.who] || e.who}${e.kind === "question" ? " pyta" : e.kind === "error" ? ": błąd" : ""}</b><div class="md">${md(txt)}</div></div>`;
  }
  const working = st === "taken" || st === "followup";
  const progLine = working ? `<p class="task-prog"><i></i>${esc(prog || "Zaczyna")}</p>` : "";
  const canReply = ["needs", "done", "failed"].includes(st) && a && a !== "mac";
  const reply = canReply ? `<div class="t-reply"><input data-reply="${t.id}" maxlength="4000" placeholder="${st === "needs" ? "Odpowiedz…" : "Dopisz coś albo poproś o więcej…"}"><button data-tact="reply" data-id="${t.id}">Wyślij</button></div>` : "";
  return `<div class="task st-${st}" data-task="${t.id}"><div class="task-top"><i class="sd ${dot}"></i><b>${label}</b>${src}${where}<span class="tt">${ago(t.created)}</span>${cancel}</div><p class="task-q">${esc(t.data?.text || "")}</p>${evs}${progLine}${reply}</div>`;
}

function tasksHTML(key) {
  const all = [...state.tasks.values()].filter((t) => key === "brainos" || t.node === key).sort((x, y) => y.created - x.created);
  if (!all.length) return "";
  const shown = state.showOld[key] ? all : all.filter((t, i) => i < 3 || OPEN_ST.includes(t.status));
  const rest = all.length - shown.length;
  return shown.map((t) => taskCard(t, key === "brainos")).join("") + (rest > 0 ? `<button class="t-older" data-tact="older" data-key="${esc(key)}">Starsze prośby: ${rest}</button>` : state.showOld[key] && all.length > 3 ? `<button class="t-older" data-tact="older" data-key="${esc(key)}">Zwiń</button>` : "");
}

function focusState() {
  const a = document.activeElement;
  if (!a || !$("#panelIn").contains(a)) return null;
  return { id: a.id, reply: a.dataset?.reply, pos: a.selectionStart };
}

function grow(ta) {
  ta.style.height = "auto";
  ta.style.height = Math.min(ta.scrollHeight, 168) + "px";
  ta.closest(".ask-box")?.classList.toggle("has", !!ta.value.trim());
}

function restoreDrafts(focus) {
  const ask = $("#ask");
  if (ask && state.drafts[state.askKey]) {
    ask.value = state.drafts[state.askKey];
    grow(ask);
  }
  for (const inp of document.querySelectorAll("#tasks input[data-reply]")) if (state.replyDrafts[inp.dataset.reply]) inp.value = state.replyDrafts[inp.dataset.reply];
  if (!focus) return;
  const el = focus.reply ? $(`#tasks input[data-reply="${focus.reply}"]`) : focus.id === "ask" ? ask : null;
  if (el) {
    el.focus();
    if (focus.pos != null) el.setSelectionRange(focus.pos, focus.pos);
  }
}

function renderTasks() {
  const box = $("#tasks");
  if (box) {
    const focus = focusState();
    box.innerHTML = tasksHTML(state.askKey);
    restoreDrafts(focus && focus.id !== "ask" ? focus : null);
    const c = askCtx();
    const hint = $("#askHint");
    if (hint) hint.textContent = agentHint(c.agents.filter((a) => AG_NODE[a]));
  }
  paintChatTasks();
  paintBadges();
}

function paintBadges() {
  const open = new Map();
  for (const t of state.tasks.values()) {
    if (!OPEN_ST.includes(t.status)) continue;
    const o = open.get(t.node) || { n: 0, work: false, needs: false };
    o.n++;
    if (t.status === "taken" || t.status === "followup") o.work = true;
    if (t.status === "needs") o.needs = true;
    open.set(t.node, o);
  }
  for (const el of document.querySelectorAll(".node")) {
    const tq = el.querySelector(".tq");
    const o = open.get(el.dataset.id);
    tq.hidden = !o;
    if (!o) continue;
    tq.textContent = o.needs ? "?" : o.n;
    tq.className = "tq" + (o.work ? " work" : "") + (o.needs ? " needs" : "");
  }
}

async function syncTasks() {
  if (state.syncing) {
    state.syncAgain = true;
    return;
  }
  state.syncing = true;
  clearTimeout(state.taskT);
  try {
    const j = await tapi(`/t?since=${state.taskSince}`);
    const seen = j.seen || {};
    const online = { claude: j.now - (seen.claude || 0) < 90000, houston: j.now - (seen.houston || 0) < 4 * 864e5, mac: j.now - (seen.mac || 0) < 90000, codex: j.now - (seen.codex || 0) < 90000 };
    let changed = JSON.stringify(online) !== JSON.stringify(state.online);
    state.online = online;
    for (const t of j.tasks) {
      const old = state.tasks.get(t.id);
      if (old && !old.local && old.updated === t.updated && old.events.length === t.events.length) continue;
      t.data = old?.data && !old.local ? old.data : await unsealObj(t.body);
      const cache = new Map((old?.events || []).map((e) => [e.id, e.data]));
      for (const e of t.events) e.data = cache.get(e.id) || (await unsealObj(e.body));
      state.tasks.set(t.id, t);
      changed = true;
    }
    state.taskSince = Math.max(state.taskSince, j.now - 4000);
    if (changed) renderTasks();
  } catch {}
  state.syncing = false;
  const busy = [...state.tasks.values()].some((t) => ["new", "taken", "followup"].includes(t.status));
  if (state.syncAgain) {
    state.syncAgain = false;
    return syncTasks();
  }
  state.taskT = setTimeout(syncTasks, document.hidden ? 60000 : busy ? 2500 : 15000);
}

async function sendAsk() {
  const ta = $("#ask");
  const text = ta?.value.trim();
  if (!text) return;
  const c = askCtx();
  const pool = c.agents.filter((a) => AG_NODE[a]);
  const agents = pool.includes(state.askWho) ? [state.askWho] : pool;
  const id = hexOf(crypto.getRandomValues(new Uint8Array(8)));
  const t = { id, node: c.node, agents: agents.join(","), status: "new", agent: null, src: "jurek", created: Date.now(), updated: 0, data: { text, ctx: c.ctx }, events: [], local: true };
  state.tasks.set(id, t);
  ta.value = "";
  state.drafts[c.key] = "";
  grow(ta);
  renderTasks();
  try {
    await tapi("/t", { id, node: c.node, agents, src: "jurek", body: await sealObj({ text, ctx: c.ctx }) });
    t.local = false;
  } catch {
    t.status = "failed";
    t.events.push({ id: "x" + id, who: "system", kind: "error", data: { text: "Nie wysłało się. Sprawdź internet i spróbuj jeszcze raz." } });
    renderTasks();
    return;
  }
  syncTasks();
}

async function newTaskFor(node, agents, text, ctx) {
  const id = hexOf(crypto.getRandomValues(new Uint8Array(8)));
  const t = { id, node, agents: agents.join(","), status: "new", agent: null, src: "jurek", created: Date.now(), updated: 0, data: { text, ctx }, events: [], local: true };
  state.tasks.set(id, t);
  renderTasks();
  try {
    await tapi("/t", { id, node, agents, src: "jurek", body: await sealObj({ text, ctx }) });
    t.local = false;
  } catch {
    t.status = "failed";
    t.events.push({ id: "x" + id, who: "system", kind: "error", data: { text: "Nie wysłało się. Sprawdź internet i spróbuj jeszcze raz." } });
    renderTasks();
    return t;
  }
  syncTasks();
  return t;
}

async function sendReply(id) {
  const inp = [...document.querySelectorAll(`input[data-reply="${id}"]`)].find((x) => x.value.trim());
  const text = inp?.value.trim();
  if (!text || !state.tasks.get(id)) return;
  return replyTask(id, text);
}

async function replyTask(id, text) {
  const t = state.tasks.get(id);
  if (!text || !t) return;
  t.events.push({ id: "r" + Date.now(), who: "jurek", kind: "reply", data: { text } });
  if (t.agent && ["needs", "done", "failed"].includes(t.status)) t.status = "followup";
  state.replyDrafts[id] = "";
  renderTasks();
  try {
    await tapi(`/t/${id}/ev`, { who: "jurek", kind: "reply", body: await sealObj({ text }) });
  } catch {}
  syncTasks();
}

async function cancelTask(id) {
  const t = state.tasks.get(id);
  if (!t) return;
  try {
    await tapi(`/t/${id}/ev`, { who: "jurek", kind: "cancel" });
    t.status = "cancelled";
  } catch {}
  renderTasks();
  syncTasks();
}

/* Live status */
async function pollLive() {
  if (!document.hidden) {
    try {
      const r = await fetch(STATUS_URL, { cache: "no-store" });
      if (r.ok) {
        const j = await r.json();
        const plain = await decryptWith(state.key, b64(j.iv), b64(j.ct));
        state.live = JSON.parse(new TextDecoder().decode(plain));
        paintDots();
        liveBadge();
        if (state.sel) renderPanel(false);
      }
    } catch {}
  }
  setTimeout(pollLive, document.hidden ? 30000 : 120000);
}

function liveBadge() {
  const el = $("#liveBadge");
  const txt = el.querySelector("span");
  const L = state.live;
  el.classList.remove("on", "err");
  if (!L) {
    txt.textContent = "brak odczytu z Maca";
    return;
  }
  const errs = Object.values(L.checks || {}).filter((c) => c.s === "err").length;
  const fresh = Date.now() - L.ts < 25 * 60000;
  if (errs) el.classList.add("err");
  else if (fresh) el.classList.add("on");
  txt.textContent = `${fresh ? "na żywo" : "ostatni odczyt"} · ${ago(L.ts)}${errs ? ` · ${errs} ${errs === 1 ? "problem" : errs < 5 ? "problemy" : "problemów"}` : ""}`;
}

function clock() {
  const d = new Date();
  $("#clockDate").textContent = d.toLocaleDateString("pl-PL", { weekday: "short", day: "numeric", month: "short" });
  $("#clockTime").textContent = d.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
  liveBadge();
  setTimeout(clock, 60000 - d.getSeconds() * 1000 - d.getMilliseconds() + 40);
}

/* Packets travelling along live threads */
function schedulePackets() {
  if (reduced) return;
  const tick = () => {
    if (!document.hidden && state.mode === "map") packet();
    setTimeout(tick, 1500 + Math.random() * 1700);
  };
  setTimeout(tick, 2800);
  const work = () => {
    if (!document.hidden && state.mode === "map") taskPackets();
    setTimeout(work, 1100);
  };
  setTimeout(work, 1600);
}

function shoot(d, cls, r, dur) {
  const fx = $("#fxSvg");
  const c = svgEl("circle", { class: cls, r }, fx);
  const m = svgEl("animateMotion", { dur: dur + "s", fill: "freeze", begin: "indefinite", path: d, calcMode: "spline", keyTimes: "0;1", keyPoints: "0;1", keySplines: ".45 0 .25 1" }, c);
  m.beginElement();
  setTimeout(() => c.remove(), dur * 1000 + 100);
}

function taskPackets() {
  for (const t of state.tasks.values()) {
    if (t.status !== "taken" && t.status !== "followup") continue;
    const from = AG_NODE[t.agent];
    if (!from || from === t.node || !state.pos.has(from) || !state.pos.has(t.node)) continue;
    shoot(linkPath(from, t.node), "pkt pkt-task", Math.max(2.4, state.geo.R * 0.0085), 1.6);
  }
}

function packet() {
  const okEnd = (n) => ["live", "ondemand", "rare"].includes(n.status);
  let pool = state.links.filter((l) => {
    const F = state.byId.get(l.from);
    const T = state.byId.get(l.to);
    return F.status === "live" && okEnd(T);
  });
  if (state.sel) pool = pool.filter((l) => l.a === state.sel || l.b === state.sel);
  if (!pool.length) return;
  const l = pool[Math.floor(Math.random() * pool.length)];
  shoot(l.d, "pkt", Math.max(1.8, state.geo.R * 0.0062), 1.9);
}

/* Prefs, keys, binding */
function applyPrefs() {
  state.theme = localStorage.getItem("brainos.theme") || "grafit";
  state.iconMode = localStorage.getItem("brainos.icons") || "color";
  document.body.dataset.theme = state.theme;
  document.body.dataset.icons = state.iconMode;
  $("#btnTheme").textContent = "Motyw: " + (state.theme === "grafit" ? "Grafit" : "Kreda");
  $("#btnIcons").textContent = "Ikony: " + (state.iconMode === "color" ? "Kolor" : "Mono");
  $('meta[name="theme-color"]').content = state.theme === "grafit" ? "#0b0b0c" : "#f3f2ee";
}
function toggleTheme() {
  localStorage.setItem("brainos.theme", state.theme === "grafit" ? "kreda" : "grafit");
  applyPrefs();
  state.hall?.setTheme(state.theme);
}
function toggleIcons() {
  localStorage.setItem("brainos.icons", state.iconMode === "color" ? "mono" : "color");
  applyPrefs();
  for (const el of document.querySelectorAll(".node")) el.querySelector(".ico").innerHTML = iconHTML(state.byId.get(el.dataset.id).icon);
  renderPanel(false);
}
function toggleFull() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

function bind() {
  const nodes = $("#nodes");
  nodes.addEventListener("pointerover", (e) => {
    const el = e.target.closest(".node");
    if (!el || state.hov === el.dataset.id) return;
    state.hov = el.dataset.id;
    updateClasses();
  });
  nodes.addEventListener("pointerout", (e) => {
    const el = e.target.closest(".node");
    if (!el || el.contains(e.relatedTarget)) return;
    state.hov = null;
    updateClasses();
  });
  const panel = $("#panel");
  panel.addEventListener("input", (e) => {
    if (e.target.id === "ask") {
      state.drafts[state.askKey] = e.target.value;
      grow(e.target);
    } else if (e.target.dataset.reply) state.replyDrafts[e.target.dataset.reply] = e.target.value;
  });
  panel.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter" && e.target.id === "ask" && !e.shiftKey) {
      e.preventDefault();
      sendAsk();
    } else if (e.key === "Enter" && e.target.dataset.reply) {
      e.preventDefault();
      sendReply(e.target.dataset.reply);
    } else if (e.key === "Escape" && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.target.blur();
  });
  document.addEventListener("click", (e) => {
    if (viewClick(e)) return;
    const ta = e.target.closest("[data-tact]");
    if (ta) {
      const a = ta.dataset.tact;
      if (a === "send") sendAsk();
      if (a === "reply") sendReply(ta.dataset.id);
      if (a === "cancel") cancelTask(ta.dataset.id);
      if (a === "who") {
        state.askWho = ta.dataset.who;
        for (const b of document.querySelectorAll(".who[data-tact]")) b.classList.toggle("on", b === ta);
        $("#ask")?.focus();
      }
      if (a === "older") {
        state.showOld[ta.dataset.key] = !state.showOld[ta.dataset.key];
        renderTasks();
      }
      return;
    }
    const go = e.target.closest("[data-go]");
    if (go) {
      if (state.mode !== "map") setMode("map");
      return select(go.dataset.go);
    }
    const node = e.target.closest(".node");
    if (node) return select(state.sel === node.dataset.id ? null : node.dataset.id);
    const dom = e.target.closest("[data-dom]");
    if (dom && !dom.classList.contains("wedge")) return selectDom(dom.dataset.dom);
    const act = e.target.closest("[data-act]");
    if (act) {
      const a = act.dataset.act;
      if (a === "overview") select(null);
      if (a === "theme") toggleTheme();
      if (a === "icons") toggleIcons();
      if (a === "full") toggleFull();
      if (a === "lock") {
        localStorage.removeItem("brainos.k");
        location.reload();
      }
      return;
    }
    if (e.target.closest("#hub") || (e.target.closest("#stage") && (state.sel || state.dom))) select(null);
  });
  for (const sel of ["#side", "#labels"])
    $(sel).addEventListener("pointerover", (e) => {
      const el = e.target.closest("[data-dom]");
      const id = el ? el.dataset.dom : null;
      if (id !== state.hovDom) {
        state.hovDom = id;
        updateClasses();
      }
    });
  for (const sel of ["#side", "#labels"])
    $(sel).addEventListener("pointerleave", () => {
      state.hovDom = null;
      updateClasses();
    });
  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === "escape") {
      document.activeElement?.blur();
      if (state.mode === "brain" && state.brain.open) closeDoc();
      else if (state.mode === "map") select(null);
    } else if (k === "/" && state.mode === "brain") {
      e.preventDefault();
      $("#bq")?.focus();
    } else if (k === "h") setMode("hala");
    else if (k === "p") setMode("map");
    else if (k === "c") setMode("chat");
    else if (k === "b") setMode("brain");
    else if (k === "l") setMode("lessons");
    else if (k === "f") toggleFull();
    else if (k === "t") toggleTheme();
    else if (k === "m") toggleIcons();
  });
  let idleT;
  document.addEventListener("pointermove", () => {
    document.body.classList.remove("idle");
    clearTimeout(idleT);
    if (document.fullscreenElement) idleT = setTimeout(() => document.body.classList.add("idle"), 3000);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    liveBadge();
    syncTasks();
    if (state.mode === "lessons" || state.mode === "chat") loadLessons();
  });
}

/* Views: chat with the brain, brain files, lessons */
const MODES = ["hala", "map", "chat", "brain", "lessons"];
const LST = { new: ["Czeka na wpis", "wait"], applied: ["W brainie", "live"], skipped: ["Już było w brainie", "done"], failed: ["Nie wyszło", "err"], undo: ["Cofa się", "wait"], undone: ["Cofnięta", "sleep"], stuck: ["Nie da się cofnąć", "err"] };
const LSRC = { claude: "od Claude'a", chatgpt: "od ChatGPT", houston: "od Houstona", codex: "od Codexa", czat: "z czatu", zniwa: "z nocnych żniw", jurek: "od Ciebie" };
const LSRC_NAME = { claude: "Claude", chatgpt: "ChatGPT", houston: "Houston", codex: "Codex", czat: "Czat Brain OS", zniwa: "Nocne żniwa", jurek: "Ty" };
const LKIND = { zasada: "Zasada", gust: "Gust", lekcja: "Lekcja techniczna", "o-mnie": "O Tobie", projekt: "Projekt" };
const LFILTER = [["all", "Wszystkie", () => true], ["open", "Czekają", (l) => l.status === "new" || l.status === "undo"], ["applied", "W brainie", (l) => l.status === "applied"], ["skipped", "Już były", (l) => l.status === "skipped"], ["undone", "Cofnięte", (l) => l.status === "undone"], ["failed", "Nie wyszły", (l) => l.status === "failed" || l.status === "stuck"]];
const SUGGEST = ["Co mam teraz do decyzji?", "Na jakim etapie są moje projekty?", "Jakie mam zasady co do designu?", "Czego ostatnio nauczyły się moje AI?"];
const GROUPS = [
  ["core", "Rdzeń", (p) => p === "CLAUDE.md" || p.startsWith("rules/")],
  ["brain", "Brain", (p) => /^brain\/[^/]+\.md$/.test(p) || p === "brainos/mapa.md"],
  ["proj", "Projekty", (p) => /^brain\/projekty\/[^/]+\.md$/.test(p)],
  ["skills", "Skille", (p) => p.startsWith("skills/")],
  ["log", "Dzienniki projektów", (p) => p.startsWith("brain/projekty/dziennik/")],
];
const CARDS = [
  ["CLAUDE.md", "Rdzeń", "Kim jesteś, jak z Tobą rozmawiać, uprawnienia, deploy"],
  ["rules/nie-rob.md", "Czego nie znosisz", "Zasady, których pilnuje każde AI"],
  ["brain/gust.md", "Gust", "Co wygrywa i co odpada w wyglądzie"],
  ["brain/lekcje.md", "Lekcje techniczne", "Błędy, których już nie powtarzamy"],
  ["brain/o-mnie.md", "O mnie", "Profil, sposób pracy, konta"],
  ["brain/infrastruktura.md", "Infrastruktura", "Firebase, Kaggle, sprzęt, usługi"],
];
const MARK = '<svg class="c-mark" viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M32 6v52M9.5 19l45 26M9.5 45l45-26"/><path d="M32 18l12.1 7v14L32 46l-12.1-7V25z"/><path d="M32 26l5.2 3v6L32 38l-5.2-3v-6z"/></g></svg>';
const SEND_SVG = '<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>';
const mobile = () => matchMedia("(max-width: 760px)").matches;
const plural = (n, a, b, c) => (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);
const foldTxt = (s) => String(s || "").toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[*`_]/g, "").replace(/\s+/g, " ").trim();
const kb = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1).replace(".", ",")} KB`);

function setMode(m) {
  if (!MODES.includes(m)) m = "hala";
  const prev = state.mode;
  state.mode = m;
  localStorage.setItem("brainos.mode", m);
  document.body.dataset.mode = m;
  document.body.classList.remove("m-convs");
  paintSeg();
  state.hall?.setVisible(m === "hala");
  if (m === "hala") {
    document.body.classList.remove("m-nav");
    mountHall();
    return;
  }
  if (m === "map") {
    document.body.classList.remove("m-nav");
    requestAnimationFrame(() => {
      const st = $("#stage");
      if (st.clientWidth && (!state.geo || st.clientWidth !== state.geo.W || st.clientHeight !== state.geo.H)) layout(false);
    });
    return;
  }
  if (m === "brain" && !state.brain.files) loadBrainList();
  if (m === "lessons") {
    loadLessons();
    if (!state.brain.files) loadBrainList();
  }
  renderNav();
  renderView(prev !== m);
  if (m === "chat") {
    if (!state.chat.loaded) openConv(state.chat.conv);
    loadConvs();
  }
}

async function mountHall() {
  if (state.hall || state.hallLoading) return;
  state.hallLoading = true;
  try {
    const { mountHall: mount } = await import("./hall/index.js?v=1");
    state.hall = await mount($("#hall"), {
      API,
      token: state.token,
      theme: () => state.theme,
      esc,
      md,
      online: () => state.online,
      tasks: () => [...state.tasks.values()],
      createTask: newTaskFor,
      reply: replyTask, cancel: cancelTask,
      syncTasks,
      loadBrainList,
      loadLessons,
      brainFiles: () => state.brain.files,
      lessons: () => state.lessons.list,
      openBrain: (path) => openDoc(path),
      undoLesson,
    });
    state.hall.setVisible(state.mode === "hala");
  } catch (e) {
    console.error(e);
    $("#hall").innerHTML = `<p class="hall-fail">Hala się nie wczytała. Odśwież stronę.</p>`;
  }
  state.hallLoading = false;
}

function paintSeg() {
  const seg = $("#seg");
  let on = null;
  for (const b of seg.querySelectorAll("button")) {
    const is = b.dataset.view === state.mode;
    b.classList.toggle("on", is);
    if (is) on = b;
  }
  if (on) {
    seg.style.setProperty("--x", on.offsetLeft - 2 + "px");
    seg.style.setProperty("--w", on.offsetWidth + "px");
  }
}

function renderNav() {
  const el = $("#nav");
  if (state.mode === "chat") el.innerHTML = chatNav();
  else if (state.mode === "brain") el.innerHTML = brainNav();
  else if (state.mode === "lessons") el.innerHTML = lessonsNav();
}

function renderView(animate) {
  const el = $("#view");
  const html = state.mode === "chat" ? chatView() : state.mode === "brain" ? brainView() : lessonsView();
  el.innerHTML = `<div class="v-in${animate && !reduced ? " p-enter" : ""}">${html}</div>`;
  if (state.mode === "chat") afterChatRender();
  if (state.mode === "brain") afterDocRender();
  if (state.mode === "lessons") restoreLessonDraft();
  document.body.classList.toggle("m-nav", state.mode === "brain" && !state.brain.open);
}

/* Markdown for brain files and chat answers */
function inl(raw) {
  return esc(raw)
    .split(/(`[^`]+`)/)
    .map((part, i) => {
      if (i % 2) return `<code>${part.slice(1, -1)}</code>`;
      return part
        .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
        .replace(/(^|[\s(„])\*([^*\s][^*]*?)\*(?=[\s).,:;!?”]|$)/g, "$1<i>$2</i>")
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, l) => `<button class="wl" data-open="${t.trim()}">${l || t}</button>`)
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1")
        .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    })
    .join("");
}

function mdDoc(src, title) {
  const lines = String(src || "").replace(/^---\n[\s\S]*?\n---\n?/, "").split("\n");
  let html = "";
  let para = [];
  let list = null;
  let i = 0;
  let skipTitle = !!title;
  const flushP = () => {
    if (para.length) html += `<p>${inl(para.join(" "))}</p>`;
    para = [];
  };
  const closeL = () => {
    if (list) html += `</${list}>`;
    list = null;
  };
  const cells = (r) => r.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*```/.test(l)) {
      flushP();
      closeL();
      const buf = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      html += `<pre><code>${esc(buf.join("\n"))}</code></pre>`;
      continue;
    }
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushP();
      closeL();
      i++;
      if (skipTitle && h[1].length === 1 && foldTxt(h[2]) === foldTxt(title)) {
        skipTitle = false;
        continue;
      }
      skipTitle = false;
      const lv = Math.min(h[1].length + 1, 5);
      html += `<h${lv} data-h="${esc(foldTxt(h[2]))}">${inl(h[2])}</h${lv}>`;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flushP();
      closeL();
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      html += `<div class="tbl"><table><thead><tr>${cells(rows[0]).map((c) => `<th>${inl(c)}</th>`).join("")}</tr></thead><tbody>${rows
        .slice(2)
        .map((r) => `<tr>${cells(r).map((c) => `<td>${inl(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></div>`;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) {
      flushP();
      closeL();
      html += "<hr>";
      i++;
      continue;
    }
    if (/^>\s?/.test(l)) {
      flushP();
      closeL();
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      html += `<blockquote>${inl(buf.join(" "))}</blockquote>`;
      continue;
    }
    const li = l.match(/^(\s*)(?:[-*•+]|(\d+)[.)])\s+(.*)$/);
    if (li) {
      flushP();
      const kind = li[2] ? "ol" : "ul";
      if (list !== kind) {
        closeL();
        html += `<${kind}>`;
        list = kind;
      }
      const depth = Math.min(3, Math.floor(li[1].replace(/\t/g, "  ").length / 2));
      html += `<li${depth ? ` class="d${depth}"` : ""}>${inl(li[3])}</li>`;
      i++;
      continue;
    }
    if (!l.trim()) {
      flushP();
      closeL();
      i++;
      continue;
    }
    if (list && /^\s{2,}\S/.test(l)) {
      html = html.replace(/<\/li>$/, ` ${inl(l.trim())}</li>`);
      i++;
      continue;
    }
    closeL();
    para.push(l.trim());
    i++;
  }
  flushP();
  closeL();
  return html;
}

/* Chat */
function chatNav() {
  const c = state.chat;
  const list = c.convs.map((v) => `<button class="conv${v.conv === c.conv ? " on" : ""}" data-conv="${v.conv}"><b>${esc(v.title || "Rozmowa")}</b><span>${ago(v.ts)}</span></button>`).join("");
  const n = state.brain.files ? state.brain.files.filter((f) => GROUPS[2][2](f.path)).length : 0;
  return `<button class="nav-new" data-cact="new"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Nowa rozmowa</button>
    ${list ? `<h3 class="nav-h">Ostatnie rozmowy</h3><div class="convs">${list}</div>` : ""}
    <div class="nav-note"><p>Czat zna cały Twój brain: zasady, gust, lekcje${n ? ` i ${n} notatek projektów` : " i notatki projektów"}. Gdy trzeba coś zrobić na Macu, w poczcie albo na WhatsAppie, przekazuje to Claude'owi albo Houstonowi.</p><p>Poprawisz go, a sam zapisze lekcję dla wszystkich Twoich AI.</p></div>`;
}

function chatView() {
  return `<div class="chat">
    <div class="chat-top m-only"><button data-cact="convs">Rozmowy</button><button data-cact="new">Nowa rozmowa</button></div>
    <div class="chat-log" id="chatLog"><div class="chat-col" id="chatCol">${chatLogHTML()}</div></div>
    <div class="chat-foot"><div class="chat-col"><div class="ask-box chat-box"><textarea id="chatIn" rows="1" maxlength="12000" placeholder="Zapytaj o cokolwiek albo poproś o coś" aria-label="Wiadomość"></textarea><button class="ask-send" data-cact="send" aria-label="Wyślij">${SEND_SVG}</button></div><p class="chat-note">Claude Opus 5.5 z Twoim brainem · akcje robią agenci</p></div></div>
  </div>`;
}

function chatLogHTML() {
  const c = state.chat;
  if (!c.msgs.length) {
    if (c.loading) return `<p class="chat-load">Wczytuję rozmowę</p>`;
    return `<div class="chat-empty">${MARK}<h2>Zapytaj swój brain</h2><p>Claude zna Twoje zasady, gust, lekcje i projekty. Pytaj o cokolwiek, a gdy trzeba coś zrobić, przekaże to agentom.</p><div class="sugg">${SUGGEST.map((s) => `<button data-sugg="${esc(s)}">${esc(s)}</button>`).join("")}</div></div>`;
  }
  return c.msgs.map((m, i) => msgHTML(m, i === c.msgs.length - 1)).join("");
}

function toolsHTML(m) {
  if (!m.tools?.length || (m.live && !m.text)) return "";
  const n = m.tools.length;
  return `<details class="c-tools"><summary>${n === 1 ? esc(m.tools[0]) : `${n} ${plural(n, "krok", "kroki", "kroków")} · ${esc(m.tools[n - 1])}`}</summary><ul>${m.tools.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></details>`;
}

function postHTML(m) {
  const step = m.live && (m.step || !m.text) ? `<p class="c-step"><i></i>${esc(m.step || "Myśli")}</p>` : "";
  return step + (m.err ? `<p class="c-err">Nie wyszło: ${esc(m.err)}</p>` : "");
}

function msgHTML(m, last) {
  if (m.who === "jurek") return `<div class="msg me"><div class="bubble">${esc(m.text)}</div></div>`;
  return `<div class="msg ai"${last ? ' id="lastMsg"' : ""}><div class="c-pre">${toolsHTML(m)}</div><div class="c-text doc-md">${mdDoc(m.text)}</div><div class="c-post">${postHTML(m)}</div><div class="tasks c-tasks" data-ctasks="${(m.tasks || []).join(",")}">${chatTasksHTML(m.tasks || [])}</div><div class="c-lessons" data-clessons="${(m.lessons || []).join(",")}">${(m.lessons || []).map(lessonMini).join("")}</div></div>`;
}

function chatTasksHTML(ids) {
  return ids.map((id) => (state.tasks.has(id) ? taskCard(state.tasks.get(id), true) : `<div class="task st-new"><div class="task-top"><i class="sd wait"></i><b>Przekazane agentom</b></div></div>`)).join("");
}

function lessonMini(id) {
  const l = state.lessons.byId.get(id);
  if (!l) return `<div class="c-lesson"><i class="sd wait"></i><span><b>Lekcja zapisana</b> wpisuje się do brainu</span></div>`;
  const [label, dot] = LST[l.status] || [l.status, "wait"];
  return `<div class="c-lesson"><i class="sd ${dot}"></i><span><b>${label}</b> ${esc(l.text)}</span>${l.status === "applied" ? `<button data-lact="undo" data-id="${l.id}">Cofnij</button>` : ""}</div>`;
}

function afterChatRender() {
  const ta = $("#chatIn");
  if (ta) {
    ta.value = state.chat.draft || "";
    grow(ta);
    if (!mobile()) ta.focus();
  }
  paintSend();
  scrollChat(true);
}

function paintSend() {
  $(".chat-box")?.classList.toggle("busy", state.chat.busy);
}

function scrollChat(force) {
  const log = $("#chatLog");
  if (log && (force || log.scrollHeight - log.scrollTop - log.clientHeight < 140)) log.scrollTop = log.scrollHeight;
}

function paintChat(bottom) {
  const col = $("#chatCol");
  if (!col) return;
  col.innerHTML = chatLogHTML();
  scrollChat(bottom);
}

let chatRaf = 0;
function paintLast() {
  if (chatRaf) return;
  chatRaf = requestAnimationFrame(() => {
    chatRaf = 0;
    const el = $("#lastMsg");
    const m = state.chat.msgs[state.chat.msgs.length - 1];
    if (!el || !m) return paintChat(true);
    const log = $("#chatLog");
    const near = log.scrollHeight - log.scrollTop - log.clientHeight < 140;
    el.querySelector(".c-pre").innerHTML = toolsHTML(m);
    el.querySelector(".c-text").innerHTML = mdDoc(m.text);
    el.querySelector(".c-post").innerHTML = postHTML(m);
    if (near) log.scrollTop = log.scrollHeight;
  });
}

function paintMsgBoxes() {
  const el = $("#lastMsg");
  const m = state.chat.msgs[state.chat.msgs.length - 1];
  if (!el || !m) return;
  const t = el.querySelector(".c-tasks");
  t.dataset.ctasks = m.tasks.join(",");
  t.innerHTML = chatTasksHTML(m.tasks);
  const l = el.querySelector(".c-lessons");
  l.dataset.clessons = m.lessons.join(",");
  l.innerHTML = m.lessons.map(lessonMini).join("");
  scrollChat();
}

function paintChatTasks() {
  if (state.mode !== "chat") return;
  const focus = document.activeElement?.dataset?.reply;
  for (const box of document.querySelectorAll("#chatCol [data-ctasks]")) if (box.dataset.ctasks) box.innerHTML = chatTasksHTML(box.dataset.ctasks.split(","));
  for (const inp of document.querySelectorAll("#chatCol input[data-reply]")) if (state.replyDrafts[inp.dataset.reply]) inp.value = state.replyDrafts[inp.dataset.reply];
  if (focus) $(`#chatCol input[data-reply="${focus}"]`)?.focus();
}

function paintChatLessons() {
  for (const box of document.querySelectorAll("#chatCol [data-clessons]")) if (box.dataset.clessons) box.innerHTML = box.dataset.clessons.split(",").map(lessonMini).join("");
}

function newConv() {
  if (state.chat.busy) return;
  Object.assign(state.chat, { conv: null, msgs: [], loading: false, loaded: true });
  localStorage.removeItem("brainos.conv");
  document.body.classList.remove("m-convs");
  if (state.mode !== "chat") return;
  renderNav();
  paintChat();
  $("#chatIn")?.focus();
}

async function loadConvs() {
  try {
    state.chat.convs = (await tapi("/c/list")).convs;
  } catch {}
  if (state.mode === "chat") renderNav();
}

async function openConv(conv) {
  const c = state.chat;
  if (c.busy) return;
  Object.assign(c, { conv, msgs: [], loading: !!conv, loaded: true });
  if (conv) localStorage.setItem("brainos.conv", conv);
  document.body.classList.remove("m-convs");
  if (state.mode === "chat") {
    renderNav();
    paintChat();
  }
  if (!conv) return;
  try {
    c.msgs = (await tapi(`/c?conv=${conv}`)).msgs;
  } catch {
    c.msgs = [];
  }
  if (c.conv !== conv) return;
  c.loading = false;
  if (c.msgs.some((m) => m.lessons?.length)) loadLessons();
  if (state.mode === "chat") paintChat(true);
}

async function chatSend(preset) {
  const c = state.chat;
  const ta = $("#chatIn");
  const text = String(preset ?? ta?.value ?? "").trim();
  if (!text || c.busy) return;
  if (!c.conv) {
    c.conv = hexOf(crypto.getRandomValues(new Uint8Array(8)));
    localStorage.setItem("brainos.conv", c.conv);
  }
  c.draft = "";
  if (ta) {
    ta.value = "";
    grow(ta);
  }
  const m = { who: "claude", text: "", tools: [], tasks: [], lessons: [], live: true, step: "" };
  c.msgs.push({ who: "jurek", text }, m);
  c.busy = true;
  paintChat(true);
  paintSend();
  try {
    const r = await fetch(API + "/c", { method: "POST", headers: { Authorization: `Bearer ${state.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ conv: c.conv, text }) });
    if (!r.ok || !r.body) throw new Error(r.status === 401 ? "brak dostępu" : `serwer odpowiedział ${r.status}`);
    const rd = r.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let k;
      while ((k = buf.indexOf("\n\n")) >= 0) {
        const line = buf.slice(0, k);
        buf = buf.slice(k + 2);
        if (!line.startsWith("data: ")) continue;
        try {
          chatEvent(m, JSON.parse(line.slice(6)));
        } catch {}
      }
    }
  } catch (e) {
    m.err = e.message || "brak połączenia";
  }
  m.live = false;
  m.step = "";
  c.busy = false;
  if (!m.text && !m.err && !m.tasks.length && !m.lessons.length) m.err = "pusta odpowiedź";
  paintLast();
  paintSend();
  loadConvs();
}

function chatEvent(m, ev) {
  if (ev.t === "d") {
    m.text += ev.x;
    m.step = "";
    paintLast();
  } else if (ev.t === "tool") {
    if (m.text && !m.text.endsWith("\n\n")) m.text += "\n\n";
    m.tools.push(ev.l);
    m.step = ev.l;
    paintLast();
  } else if (ev.t === "task") {
    m.tasks.push(ev.id);
    paintMsgBoxes();
    syncTasks();
  } else if (ev.t === "lesson") {
    m.lessons.push(ev.id);
    paintMsgBoxes();
    setTimeout(loadLessons, 1200);
  } else if (ev.t === "err") {
    m.err = ev.x;
    paintLast();
  }
}

/* Brain files */
async function loadBrainList() {
  if (state.brain.loading) return state.brain.loading;
  state.brain.loading = (async () => {
    try {
      const j = await tapi("/b/list");
      state.brain.files = j.files;
      state.brain.stamp = j.ts;
    } catch {
      state.brain.files = null;
    }
    state.brain.loading = null;
    if (state.mode === "brain") {
      paintFileList();
      if (!state.brain.open) renderView(false);
    }
    if (state.mode === "chat") renderNav();
  })();
  return state.brain.loading;
}

function fileLabel(f) {
  if (f.path === "CLAUDE.md") return "Rdzeń";
  if (f.path === "brainos/mapa.md") return "Mapa Brain OS";
  if (f.path.startsWith("skills/")) return f.path.split("/")[1];
  return f.title || f.path.split("/").pop().replace(/\.md$/, "");
}

function brainNav() {
  return `<div class="b-search"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg><input id="bq" type="search" placeholder="Szukaj w brainie" value="${esc(state.brain.q)}" autocomplete="off" spellcheck="false" aria-label="Szukaj w brainie"><kbd>/</kbd></div><div id="fileList" class="f-list">${fileListHTML()}</div>`;
}

function fileListHTML() {
  const b = state.brain;
  if (b.q.trim()) {
    if (!b.hits) return `<p class="f-empty">Szukam</p>`;
    if (!b.hits.length) return `<p class="f-empty">Nic nie pasuje. Spróbuj innych słów.</p>`;
    return b.hits
      .map((h) => {
        const parts = h.head.split(" › ");
        return `<button class="hit" data-open="${esc(h.path)}" data-focus="${esc(parts.length > 1 ? parts[parts.length - 1] : "")}"><b>${esc(h.head)}</b><span>${esc(h.snip).replace(/«/g, "<mark>").replace(/»/g, "</mark>")}</span><em>${esc(h.path)}</em></button>`;
      })
      .join("");
  }
  if (!b.files) return `<p class="f-empty">Wczytuję brain</p>`;
  return GROUPS.map(([key, name, test]) => {
    const files = b.files.filter((f) => test(f.path)).sort((x, y) => fileLabel(x).localeCompare(fileLabel(y), "pl"));
    if (!files.length) return "";
    const items = files.map((f) => `<button class="f-item${f.path === b.open ? " on" : ""}" data-open="${esc(f.path)}" title="${esc(f.summary || f.path)}">${esc(fileLabel(f))}</button>`).join("");
    return `<details class="f-group"${b.closed.has(key) ? "" : " open"}><summary data-grp="${key}">${name}<em>${files.length}</em></summary><div class="f-items">${items}</div></details>`;
  }).join("");
}

function paintFileList() {
  const el = $("#fileList");
  if (el) el.innerHTML = fileListHTML();
}

let searchT = 0;
function brainSearchInput(q) {
  state.brain.q = q;
  state.brain.hits = null;
  clearTimeout(searchT);
  paintFileList();
  if (!q.trim()) return;
  searchT = setTimeout(async () => {
    try {
      const j = await tapi(`/b/search?q=${encodeURIComponent(q)}&n=20`);
      if (state.brain.q !== q) return;
      state.brain.hits = j.hits;
    } catch {
      state.brain.hits = [];
    }
    paintFileList();
  }, 220);
}

function resolvePath(raw) {
  const p = String(raw || "").trim();
  if (p.includes("/") || p === "CLAUDE.md") return p;
  const name = p.replace(/\.md$/, "").toLowerCase();
  const files = state.brain.files || [];
  const hit = files.find((f) => f.path === `brain/projekty/${name}.md`) || files.find((f) => f.path === `brain/${name}.md`) || files.find((f) => f.path.endsWith(`/${name}.md`));
  return hit ? hit.path : `brain/projekty/${name}.md`;
}

async function openDoc(raw, focus, find) {
  if (!state.brain.files) await loadBrainList();
  const path = resolvePath(raw);
  const b = state.brain;
  Object.assign(b, { open: path, doc: null, missing: null, focus: focus || "", find: find || "" });
  if (state.mode !== "brain") setMode("brain");
  else {
    paintFileList();
    renderView(false);
  }
  try {
    const r = await fetch(`${API}/b/file?path=${encodeURIComponent(path)}`, { headers: { Authorization: `Bearer ${state.token}` }, cache: "no-store" });
    const j = await r.json();
    if (b.open !== path) return;
    if (r.ok) b.doc = j;
    else b.missing = j.like || [];
  } catch {
    if (b.open === path) b.missing = [];
  }
  if (state.mode === "brain" && b.open === path) renderView(false);
}

function closeDoc() {
  Object.assign(state.brain, { open: null, doc: null, missing: null });
  paintFileList();
  renderView(false);
}

function brainHome() {
  const files = state.brain.files || [];
  const by = new Map(files.map((f) => [f.path, f]));
  const recent = [...files].sort((a, b) => b.ts - a.ts).slice(0, 8);
  return `<div class="docv"><div class="doc-col">
    <p class="p-kicker">Brain</p><h1 class="doc-title">Wspólny brain Twoich AI</h1>
    <p class="doc-sub">${files.length ? `${files.length} ${plural(files.length, "plik", "pliki", "plików")}${state.brain.stamp ? `, ostatnia zmiana ${ago(state.brain.stamp)}` : ""}. ` : ""}Ten sam brain czytają Claude na Macu, ChatGPT i Houston, a lekcja zapisana przez jednego trafia do wszystkich.</p>
    <div class="b-cards">${CARDS.map(([p, t, s]) => `<button class="b-card" data-open="${p}"><b>${t}</b><span>${s}</span>${by.get(p) ? `<em>${ago(by.get(p).ts)}</em>` : ""}</button>`).join("")}</div>
    ${recent.length ? `<div class="sec"><h4>Ostatnio zmienione</h4><div class="rows">${recent.map((f) => `<button class="row b-row" data-open="${esc(f.path)}"><span class="rt"><b>${esc(fileLabel(f))}</b><span>${esc(f.summary || f.path)}</span></span><span class="rv">${ago(f.ts)}</span></button>`).join("")}</div></div>` : ""}
  </div></div>`;
}

function brainView() {
  const b = state.brain;
  if (!b.open) return brainHome();
  const top = `<div class="doc-top"><button class="m-only back" data-bact="back">Pliki</button><span class="doc-path">${esc(b.open)}</span>${b.doc ? `<button class="doc-ask" data-bact="ask">Zapytaj w czacie</button>` : ""}</div>`;
  if (b.missing) return `<div class="docv"><div class="doc-col">${top}<h1 class="doc-title">Nie ma takiego pliku</h1>${b.missing.length ? `<p class="doc-sub">Może chodzi o:</p><div class="chips">${b.missing.map((p) => `<button class="chip plain" data-open="${esc(p)}">${esc(p)}</button>`).join("")}</div>` : ""}</div></div>`;
  if (!b.doc) return `<div class="docv"><div class="doc-col">${top}<p class="chat-load">Wczytuję</p></div></div>`;
  const f = b.doc;
  return `<div class="docv" id="docv"><div class="doc-col">${top}<h1 class="doc-title">${esc(f.title || fileLabel(f))}</h1>${f.summary ? `<p class="doc-sub">${inl(f.summary)}</p>` : ""}<p class="doc-meta">zmienione ${ago(f.ts)} · ${kb(f.size)}</p><div class="doc-md">${mdDoc(f.body, f.title)}</div></div></div>`;
}

function afterDocRender() {
  const b = state.brain;
  const box = $("#docv");
  if (!box || !b.doc) return;
  let el = null;
  if (b.find) {
    const key = foldTxt(b.find.replace(/^\s*[-*]\s+/, "")).slice(0, 48);
    el = [...box.querySelectorAll(".doc-md li, .doc-md p, .doc-md td")].find((x) => foldTxt(x.textContent).includes(key)) || null;
  }
  if (!el && b.focus) {
    const key = foldTxt(b.focus);
    el = [...box.querySelectorAll(".doc-md [data-h]")].find((x) => x.dataset.h === key) || null;
  }
  b.focus = b.find = "";
  if (!el) return;
  el.classList.add("flash");
  requestAnimationFrame(() => el.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" }));
}

function askAboutDoc() {
  const f = state.brain.doc;
  if (!f) return;
  state.chat.draft = `${f.title || fileLabel(f)} (${f.path}): `;
  setMode("chat");
  const ta = $("#chatIn");
  if (ta) {
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }
}

/* Lessons */
async function loadLessons() {
  const L = state.lessons;
  try {
    const j = await tapi("/l");
    L.list = j.lessons;
    L.byId = new Map(j.lessons.map((l) => [l.id, l]));
    L.loaded = true;
  } catch {}
  paintLessons();
  clearTimeout(L.t);
  const pending = L.list.some((l) => l.status === "new" || l.status === "undo");
  if (!document.hidden && (state.mode === "lessons" || (state.mode === "chat" && pending))) L.t = setTimeout(loadLessons, pending ? 5000 : 30000);
}

function paintLessons() {
  if (state.mode === "lessons") {
    const el = $("#lessonList");
    if (el) el.innerHTML = lessonListHTML();
    const f = $("#lFilters");
    if (f) f.innerHTML = filtersHTML();
    renderNav();
  }
  if (state.mode === "chat") paintChatLessons();
}

function lessonsNav() {
  const L = state.lessons.list;
  const cnt = (f) => L.filter(f).length;
  const by = {};
  for (const l of L) by[l.src] = (by[l.src] || 0) + 1;
  const rows = Object.keys(LSRC_NAME)
    .map((k) => `<button class="conv src${state.lessons.src === k ? " on" : ""}" data-lsrc="${k}"><b>${LSRC_NAME[k]}</b><span>${by[k] || 0}</span></button>`)
    .join("");
  return `<div class="l-big"><div><b>${cnt((l) => l.status === "applied")}</b><span>w brainie</span></div><div><b>${cnt((l) => l.status === "new" || l.status === "undo")}</b><span>czeka</span></div><div><b>${cnt((l) => l.status === "skipped")}</b><span>już było</span></div></div>
    <h3 class="nav-h">Skąd</h3><div class="convs">${rows}</div>
    <div class="nav-note"><p>Claude zapisuje lekcje komendą brainos lekcja, ChatGPT i Houston narzędziem brain_learn w Gzowo Bridge, a czat sam, gdy go poprawisz.</p><p>Co noc o 4:20 żniwa czytają rozmowy z Claude'em i wyłapują, co poszło nie tak.</p><p>Każda lekcja to osobny commit w brainie, Cofnij usuwa wpis.</p></div>`;
}

function filtersHTML() {
  const L = state.lessons;
  return LFILTER.map(([k, name, f]) => `<button class="who${L.filter === k ? " on" : ""}" data-lfilter="${k}">${name} <em>${L.list.filter(f).length}</em></button>`).join("");
}

function lessonsView() {
  const L = state.lessons;
  const projects = (state.brain.files || []).filter((f) => GROUPS[2][2](f.path)).map((f) => f.path.split("/").pop().replace(/\.md$/, ""));
  const kinds = Object.entries(LKIND)
    .map(([k, n]) => `<button class="who${L.kind === k ? " on" : ""}" data-lkind="${k}">${k === "o-mnie" ? "O mnie" : n}</button>`)
    .join("");
  return `<div class="docv"><div class="doc-col">
    <p class="p-kicker">Lekcje</p><h1 class="doc-title">Czego uczą się Twoje AI</h1>
    <p class="doc-sub">Gdy Claude, ChatGPT albo Houston coś pomylą albo ich poprawisz, zapisują lekcję. Agent na Macu wpisuje ją do brainu w kilkanaście sekund, osobnym commitem, i od tej chwili pilnują jej wszystkie.</p>
    <div class="l-add"><div class="ask-box lesson-box"><textarea id="lIn" rows="1" maxlength="700" placeholder="Czego mają się nauczyć? Np. przy UI ciemny Apple, nigdy pomarańczowy" aria-label="Nowa lekcja"></textarea><button class="ask-send" data-lact="add" aria-label="Zapisz lekcję">${SEND_SVG}</button></div>
      <div class="ask-who"><span class="ask-l">Rodzaj</span>${kinds}${L.kind === "projekt" ? `<input id="lProj" class="l-proj" list="projList" placeholder="nazwa projektu" value="${esc(L.project)}" autocomplete="off"><datalist id="projList">${projects.map((p) => `<option value="${esc(p)}">`).join("")}</datalist>` : ""}</div></div>
    <div class="l-filters" id="lFilters">${filtersHTML()}</div>
    <div class="lessons" id="lessonList">${lessonListHTML()}</div>
  </div></div>`;
}

function lessonListHTML() {
  const L = state.lessons;
  if (!L.loaded) return `<p class="chat-load">Wczytuję lekcje</p>`;
  const f = (LFILTER.find((x) => x[0] === L.filter) || LFILTER[0])[2];
  const list = L.list.filter((l) => f(l) && (!L.src || l.src === L.src));
  if (!list.length) return `<p class="l-empty">${L.list.length ? "Nic w tym filtrze." : "Jeszcze nic. Lekcje pojawią się, gdy któreś AI coś pomyli albo je poprawisz, a co noc o 4:20 żniwa przejrzą rozmowy z Claude'em."}</p>`;
  return list.map(lessonCard).join("");
}

function lessonCard(l) {
  const [label, dot] = LST[l.status] || [l.status, "wait"];
  const diff = l.status === "applied" && l.new ? `<div class="l-diff">${l.old ? `<del>${esc(l.old)}</del>` : ""}<ins>${esc(l.new)}</ins></div>` : "";
  const acts = [l.file ? `<button class="l-file" data-open="${esc(l.file)}" data-find="${esc(l.status === "applied" ? l.new || "" : "")}">${esc(l.file)}</button>` : "", l.status === "applied" ? `<button class="l-undo" data-lact="undo" data-id="${l.id}">Cofnij</button>` : ""].join("");
  return `<div class="lesson st-${l.status}"><div class="task-top"><i class="sd ${dot}"></i><b>${label}</b><span class="task-src">${LKIND[l.kind] || l.kind}${l.project ? ` · ${esc(l.project)}` : ""} · ${LSRC[l.src] || l.src}</span><span class="tt">${ago(l.ts)}</span></div><p class="l-text">${esc(l.text)}</p>${l.why ? `<p class="l-why">${esc(l.why)}</p>` : ""}${diff}${l.note ? `<p class="l-note">${esc(l.note)}</p>` : ""}${acts ? `<div class="l-act">${acts}</div>` : ""}</div>`;
}

function restoreLessonDraft() {
  const ta = $("#lIn");
  if (!ta) return;
  ta.value = state.lessons.draft || "";
  grow(ta);
}

async function addLessonUI() {
  const L = state.lessons;
  const ta = $("#lIn");
  const text = ta?.value.trim();
  if (!text) return;
  const project = L.kind === "projekt" ? ($("#lProj")?.value || "").trim() : "";
  if (L.kind === "projekt" && !project) return $("#lProj")?.focus();
  ta.value = "";
  L.draft = "";
  grow(ta);
  try {
    await tapi("/l", { kind: L.kind, text, project, src: "jurek" });
  } catch {}
  loadLessons();
}

async function undoLesson(id) {
  const l = state.lessons.byId.get(id);
  if (l) l.status = "undo";
  paintLessons();
  try {
    await tapi(`/l/${id}`, { status: "undo" });
  } catch {}
  loadLessons();
}

function viewClick(e) {
  const v = e.target.closest("[data-view]");
  if (v) {
    if (v.dataset.view === "map" && state.mode === "map") select(null);
    setMode(v.dataset.view);
    return true;
  }
  const ca = e.target.closest("[data-cact]");
  if (ca) {
    const a = ca.dataset.cact;
    if (a === "send") chatSend();
    if (a === "new") newConv();
    if (a === "convs") document.body.classList.toggle("m-convs");
    return true;
  }
  const cv = e.target.closest("[data-conv]");
  if (cv) return openConv(cv.dataset.conv), true;
  const sg = e.target.closest("[data-sugg]");
  if (sg) return chatSend(sg.dataset.sugg), true;
  const op = e.target.closest("[data-open]");
  if (op) return openDoc(op.dataset.open, op.dataset.focus, op.dataset.find), true;
  const ba = e.target.closest("[data-bact]");
  if (ba) {
    if (ba.dataset.bact === "back") closeDoc();
    if (ba.dataset.bact === "ask") askAboutDoc();
    return true;
  }
  const gr = e.target.closest("summary[data-grp]");
  if (gr) {
    const k = gr.dataset.grp;
    if (gr.parentElement.open) state.brain.closed.add(k);
    else state.brain.closed.delete(k);
    return true;
  }
  const la = e.target.closest("[data-lact]");
  if (la) {
    if (la.dataset.lact === "add") addLessonUI();
    if (la.dataset.lact === "undo") undoLesson(la.dataset.id);
    return true;
  }
  const lk = e.target.closest("[data-lkind]");
  if (lk) {
    state.lessons.project = $("#lProj")?.value || state.lessons.project;
    state.lessons.kind = lk.dataset.lkind;
    renderView(false);
    $("#lIn")?.focus();
    return true;
  }
  const lf = e.target.closest("[data-lfilter]");
  if (lf) {
    state.lessons.filter = lf.dataset.lfilter;
    paintLessons();
    return true;
  }
  const ls = e.target.closest("[data-lsrc]");
  if (ls) {
    state.lessons.src = state.lessons.src === ls.dataset.lsrc ? "" : ls.dataset.lsrc;
    paintLessons();
    return true;
  }
  return false;
}

function bindViews() {
  const view = $("#view");
  const nav = $("#nav");
  view.addEventListener("input", (e) => {
    if (e.target.id === "chatIn") {
      state.chat.draft = e.target.value;
      grow(e.target);
    } else if (e.target.id === "lIn") {
      state.lessons.draft = e.target.value;
      grow(e.target);
    } else if (e.target.id === "lProj") state.lessons.project = e.target.value;
    else if (e.target.dataset.reply) state.replyDrafts[e.target.dataset.reply] = e.target.value;
  });
  view.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey && e.target.id === "chatIn") {
      e.preventDefault();
      chatSend();
    } else if (e.key === "Enter" && !e.shiftKey && (e.target.id === "lIn" || e.target.id === "lProj")) {
      e.preventDefault();
      addLessonUI();
    } else if (e.key === "Enter" && e.target.dataset.reply) {
      e.preventDefault();
      sendReply(e.target.dataset.reply);
    } else if (e.key === "Escape" && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.target.blur();
  });
  nav.addEventListener("input", (e) => {
    if (e.target.id === "bq") brainSearchInput(e.target.value);
  });
  nav.addEventListener("keydown", (e) => {
    if (e.target.id !== "bq") return;
    if (e.key === "Escape") {
      e.target.value = "";
      brainSearchInput("");
      e.target.blur();
    } else if (e.key === "Enter") $("#fileList .hit")?.click();
  });
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const fit = () => {
      document.documentElement.style.setProperty("--vh", vv.height + "px");
      document.documentElement.style.setProperty("--vt", vv.offsetTop + "px");
    };
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    fit();
  }
  addEventListener("resize", paintSeg);
}

boot();
