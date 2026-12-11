// Gzowo Labs hall: the live 3D warehouse view of Brain OS. Agents sit at desks and type while they work, walk to the calendar, shelf, library, mailroom and dock when they act, requests ride a belt as parcels, projects and reels move along their lines, and every object opens a small card.
import * as THREE from "three";
import { World, DESKS, DESK_Z, CHAIR_Z, SPOTS, BELTS, PROJ_ST, REEL_ST, LIB, PAL, AG_NAME, canvasTex, ellipsize, wrap, FONT } from "./world.js?v=2";
import { Bot, Grid } from "./bots.js?v=2";
import { Monitor } from "./screens.js?v=2";
import { HallData, viewOf } from "./data.js?v=2";
import { HallUI, AG, ago, hm } from "./ui.js?v=2";
import { HallAudio } from "./audio.js?v=2";

const AZ = 0.36;
const POLAR = 0.96;
const FOV = 30;
const MAX_PX = 2.6e6;
const HELPER_SPOTS = [
  [-4.35, -6.0, Math.PI * 0.62],
  [0.35, -6.0, -Math.PI * 0.62],
  [-4.35, -6.95, Math.PI * 0.62],
  [0.35, -6.95, -Math.PI * 0.62],
  [-3.4, -7.75, Math.PI * 0.9],
  [-0.6, -7.75, -Math.PI * 0.9],
];
const AGENT_IDS = ["claude", "houston", "codex", "mausbot", "otto"];
const TEST_RE = /test|playwright|zrzut|screenshot|smoke|sprawdz|check|curl|verify/i;
const BUILD_RE = /^(Zmienia|Pisze)|apply_patch|Edit|Write/;

export async function mountHall(el, ctx) {
  const hall = new Hall(el, ctx);
  await hall.init();
  return hall;
}

class Hall {
  constructor(el, ctx) {
    this.el = el;
    this.ctx = ctx;
    this.theme = ctx.theme();
    this.alive = true;
    this.visible = true;
    this.replay = { live: true, at: Date.now(), playing: false, acts: null, speed: 90 };
    this.docs = new Map();
    this.media = new Map();
    this.parcels = new Map();
    this.boxes = new Map();
    this.reelCards = new Map();
    this.seenEvents = new Set();
    this.mountedAt = Date.now();
    this.lastWalk = {};
    this.helperBots = [];
    this.monitors = {};
  }

  async init() {
    const el = this.el;
    el.classList.add("hall");
    el.innerHTML = "";
    if (!document.querySelector('link[data-hall-css]')) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = new URL("./hall.css?v=2", import.meta.url).href;
      l.dataset.hallCss = "1";
      document.head.appendChild(l);
    }
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default", alpha: false, stencil: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    this.renderer = renderer;
    el.appendChild(renderer.domElement);
    const fade = document.createElement("div");
    fade.className = "h-fade";
    el.appendChild(fade);
    this.fadeEl = fade;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 400);
    this.cam = { tx: 3, tz: -0.5, dist: 70, ttx: 3, ttz: -0.5, tdist: 70, fit: 70, az: AZ, taz: AZ, pol: POLAR, tpol: POLAR };
    this.setupLights();
    this.world = new World(this.scene, this.theme);
    this.grid = new Grid(this.world.obstacles);
    this.data = new HallData(this.ctx.API, this.ctx.token);
    this.audio = new HallAudio(new URL("./sfx/", import.meta.url).href, (name) => this.mediaBlob(name), () => this.data.get("/h/medialist"));
    this.ui = new HallUI(el, this.uiCtx());
    this.buildBots();
    this.buildMonitors();
    this.buildItemsShared();
    this.applyTheme();
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.bindInput();
    this.data.on("act", (a) => this.onAct(a, true));
    this.data.on("snap", () => this.onSnap());
    this.data.on("reel", (r) => this.onReel(r));
    this.data.on("conn", (on) => this.ui.setConn(on));
    this.data.on("load", () => this.onSnap());
    try {
      await this.data.start();
    } catch (e) {
      const d = document.createElement("div");
      d.className = "h-err";
      d.textContent = "Hala nie dostała danych z Brain OS. Sprawdź internet, odświeżę za chwilę.";
      el.appendChild(d);
      setTimeout(() => d.remove(), 8000);
    }
    this.ctx.loadBrainList?.();
    this.ctx.loadLessons?.();
    this.lessonIds = new Set((this.ctx.lessons() || []).map((l) => l.id));
    this.booksSig = "";
    this.syncBooks();
    this.syncAll(true);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.shadowMap.needsUpdate = true;
    this.clock = new THREE.Clock();
    this.lastFrame = 0;
    this.slowT = 0;
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    requestAnimationFrame(() => fade.classList.add("out"));
    setTimeout(() => fade.remove(), 1200);
    this.audio.paint = (s) => this.ui.paintSound(s);
    this.audio.paint(this.audio.state());
    this.visHandler = () => {
      if (!document.hidden) this.clock.getDelta();
      this.audio.suspend(document.hidden || !this.visible);
    };
    document.addEventListener("visibilitychange", this.visHandler);
  }

  setupLights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight("#fff", "#444", 1);
    s.add(this.hemi);
    const sun = new THREE.DirectionalLight("#fff", 1);
    sun.position.set(-14, 26, -6);
    sun.target.position.set(4, 0, 2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -34;
    sc.right = 34;
    sc.top = 26;
    sc.bottom = -26;
    sc.near = 1;
    sc.far = 80;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    s.add(sun, sun.target);
    this.sun = sun;
    this.lamps = [];
    for (const [x, z, dist] of [[-2, -6.2, 16], [-12.5, -6.2, 12], [3, 6.4, 22], [18.4, -9.5, 9], [-20, -7, 9]]) {
      const l = new THREE.PointLight("#ffc98f", 0, dist, 1.4);
      l.position.set(x, 3.7, z);
      s.add(l);
      this.lamps.push(l);
    }
  }

  applyTheme() {
    const p = PAL[this.theme];
    this.scene.background = new THREE.Color(p.bg);
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemi;
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunI;
    for (const l of this.lamps) {
      l.color.set(p.lamp);
      l.intensity = p.lampI * 26;
    }
    this.renderer.toneMappingExposure = p.exposure;
    for (const b of this.allBots()) b.blob.material.opacity = this.theme === "kreda" ? 0.42 : 0.7;
    this.renderer.shadowMap.needsUpdate = true;
  }

  setTheme(t) {
    if (t === this.theme) return;
    this.theme = t;
    this.world.setTheme(t);
    this.applyTheme();
    for (const m of Object.values(this.monitors).flat()) m.sig = "";
    this.paintBoards(true);
    this.syncBooks(true);
    for (const b of this.boxes.values()) this.paintBox(b);
    this.syncAll(true);
  }

  allBots() {
    return [...Object.values(this.bots || {}), ...this.helperBots].filter(Boolean);
  }

  buildBots() {
    this.bots = {};
    const seat = (id, kind) => {
      const d = DESKS[id];
      const b = new Bot(id, kind || id, this.scene);
      const home = { x: d.x, z: CHAIR_Z + 0.08, ry: Math.PI, seat: true, stand: { x: d.x + Math.min(0.95, d.w / 2), z: CHAIR_Z + 0.35 } };
      b.place(home.x, home.z, home.ry);
      b.setHome(home);
      b.onStep = (bot) => this.audio.at("step", bot.pos, 0.35);
      this.bots[id] = b;
      return b;
    };
    seat("claude");
    seat("houston");
    seat("codex");
    const link = new Bot("link", "link", this.scene);
    link.place(SPOTS.linkHome.x, SPOTS.linkHome.z, SPOTS.linkHome.ry);
    link.setHome({ x: SPOTS.linkHome.x, z: SPOTS.linkHome.z, ry: SPOTS.linkHome.ry, seat: false });
    link.onStep = (bot) => this.audio.at("step", bot.pos, 0.3);
    this.bots.link = link;
    const ed = new Bot("editor", "editor", this.scene);
    const ez = BELTS.reel.z + 2.45 + 0.08;
    ed.place(REEL_ST[2].x, ez, Math.PI);
    ed.setHome({ x: REEL_ST[2].x, z: ez, ry: Math.PI, seat: true });
    this.bots.editor = ed;
    for (let i = 0; i < HELPER_SPOTS.length; i++) {
      const h = new Bot(`h${i}`, "helper", this.scene, { scale: 0.6, tablet: true });
      const [x, z, ry] = HELPER_SPOTS[i];
      h.place(x, z, ry);
      h.mode = "tap";
      h.root.visible = h.blob.visible = false;
      h.slot = null;
      this.helperBots.push(h);
    }
  }

  ensureDynamic(id, on) {
    const dd = this.world.dynamicDesks[id];
    if (on && !this.bots[id]) {
      const desk = this.world.addDynamicDesk(id);
      desk.target = 1;
      this.audio.at("desk", new THREE.Vector3(DESKS[id].x, 0, DESK_Z), 0.8);
      const d = DESKS[id];
      const b = new Bot(id, id, this.scene);
      const home = { x: d.x, z: CHAIR_Z + 0.08, ry: Math.PI, seat: true, stand: { x: d.x + d.w / 2, z: CHAIR_Z + 0.35 } };
      b.place(home.x, home.z, home.ry);
      b.setHome(home);
      b.root.visible = b.blob.visible = false;
      setTimeout(() => b.appear(true), 900);
      b.onStep = (bot) => this.audio.at("step", bot.pos, 0.35);
      this.bots[id] = b;
      this.grid.mark(desk.box, 1);
      if (!this.monitors[id]) this.buildMonitorsFor(id, desk.group);
    } else if (!on && this.bots[id] && dd) {
      const b = this.bots[id];
      b.appear(false);
      dd.target = 0;
      this.grid.mark(dd.box, 0);
      setTimeout(() => {
        if (dd.target === 0) {
          b.root.parent?.remove(b.root);
          b.blob.parent?.remove(b.blob);
          delete this.bots[id];
        }
      }, 1400);
    }
  }

  buildMonitors() {
    for (const id of ["claude", "houston", "codex"]) this.buildMonitorsFor(id, this.world.root);
  }

  buildMonitorsFor(id, parent) {
    const d = DESKS[id];
    const acc = this.theme === "kreda" ? "#1d9a46" : "#30d158";
    this.monitors[id] = [];
    for (let i = 0; i < d.slots; i++) {
      const m = new Monitor(parent, acc);
      m.group.position.set(d.x, 0.745, DESK_Z - 0.16);
      this.monitors[id].push(m);
    }
    this.layoutMonitors(id, 1);
  }

  layoutMonitors(id, n) {
    const d = DESKS[id];
    const list = this.monitors[id];
    if (!list) return;
    n = Math.max(1, Math.min(list.length, n));
    const sp = Math.min(0.86, (d.w - 0.4) / n);
    list.forEach((m, i) => {
      const on = i < n;
      if (on && !m.group.visible) {
        m.group.visible = true;
        m.flash = 1;
      }
      if (!on) m.group.visible = false;
      const off = i - (n - 1) / 2;
      m.tx = d.x + off * sp;
      m.tz = DESK_Z - 0.16 + Math.abs(off) * 0.05;
      m.tr = -off * 0.24;
      if (m.px == null) {
        m.px = m.tx;
        m.group.position.x = m.tx;
      }
    });
  }

  buildItemsShared() {
    this.itemGeo = {
      parcel: new THREE.BoxGeometry(0.36, 0.26, 0.3).translate(0, 0.13, 0),
      sticker: new THREE.PlaneGeometry(0.16, 0.12).rotateX(-Math.PI / 2),
      box: new THREE.BoxGeometry(0.56, 0.44, 0.5).translate(0, 0.22, 0),
      small: new THREE.BoxGeometry(0.3, 0.22, 0.26).translate(0, 0.11, 0),
      env: new THREE.BoxGeometry(0.26, 0.012, 0.17),
      card: new THREE.PlaneGeometry(0.36, 0.64).translate(0, 0.32, 0),
      book: new THREE.BoxGeometry(0.05, 0.26, 0.2),
    };
    this.itemMat = {
      cardboard: new THREE.MeshStandardMaterial({ color: "#b48d5f", roughness: 0.85 }),
      paper: new THREE.MeshStandardMaterial({ color: "#f3f0ea", roughness: 0.9 }),
      cardBack: new THREE.MeshStandardMaterial({ color: "#1b1b1e", roughness: 0.6 }),
    };
    this.stickerMat = {};
    this.shelfBoxes = [];
    this.shelfGroup = new THREE.Group();
    this.scene.add(this.shelfGroup);
    this.itemsRoot = new THREE.Group();
    this.scene.add(this.itemsRoot);
  }

  sticker(color) {
    if (!this.stickerMat[color]) this.stickerMat[color] = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
    return this.stickerMat[color];
  }

  uiCtx() {
    const self = this;
    return {
      esc: this.ctx.esc,
      md: this.ctx.md,
      get data() {
        return self.data;
      },
      now: () => (self.replay.live ? Date.now() : self.replay.at),
      isLive: () => self.replay.live,
      view: (id) => self.view(id),
      thread: (id) => self.thread(id),
      online: () => self.ctx.online() || {},
      tasks: () => self.ctx.tasks(),
      task: (id) => self.ctx.tasks().find((t) => t.id === id),
      send: (id, text) => self.send(id, text),
      newThread: (id) => {
        self.fresh = { ...(self.fresh || {}), [id]: Date.now() };
      },
      request: (agents, text) => self.request(agents, text),
      shipped: (n) => self.shipped(n),
      mail: (n) => self.mailActs(n),
      brainFiles: () => self.ctx.brainFiles(),
      lessons: () => self.ctx.lessons(),
      book: (i) => self.world.bookFiles[i],
      doc: (path) => self.doc(path),
      openBook: (i) => self.openPick({ kind: "book", id: i }),
      openBrain: (path) => self.ctx.openBrain(path),
      undoLesson: (id) => self.ctx.undoLesson(id),
      openAgent: (id) => self.openPick({ kind: "agent", id }),
      openReel: (id) => self.openPick({ kind: "reel", id }),
      reels: () => [...self.data.reels.values()].sort((a, b) => b.updated - a.updated),
      reel: (id) => self.data.reels.get(id),
      mediaUrl: (name) => self.mediaUrl(name),
      reelReview: (id, action, text, agent) => self.data.post(`/h/reel/${id}/review`, { action, text, agent }).then((j) => (j.reel && self.onReel(j.reel), self.ctx.syncTasks?.())),
      handTo: async (id, who) => {
        const t = self.ctx.tasks().find((x) => x.id === id);
        if (!t || t.status !== "new") return;
        await self.ctx.cancel(id);
        await self.ctx.createTask(t.node, [who], t.data?.text || "", t.data?.ctx || {});
        self.audio.ui("send");
      },
      replyTask: (id, text) => self.ctx.reply(id, text).then(() => self.ctx.syncTasks?.()),
      newIdea: (text, agent) => self.data.post("/h/idea", { text, agent }).then((j) => (j.reel && self.onReel(j.reel), self.ctx.syncTasks?.())),
      calItems: () => self.calItems(),
      schedSave: (e) => self.data.post("/h/sched", e).then((j) => {
        if (j.sched) self.data.sched = j.sched;
        self.onSnap();
      }),
      schedDelete: (id) => self.data.post(`/h/sched/${id}/delete`, {}).then((j) => {
        if (j.sched) self.data.sched = j.sched;
        self.onSnap();
      }),
      calChange: (item, text, who, how) => self.ctx.createTask("hala:kalendarz", [who], `Zmiana w kalendarzu agentów. Automat „${item.title}” (${how}; ${item.kind === "launchd" ? `LaunchAgent ${item.id}, plik ~/Library/LaunchAgents/${item.id}.plist` : item.kind === "cron" ? `zadanie zaplanowane w apce Claude, ${item.id}` : item.id}). Jurek chce: ${text}`, { name: "Kalendarz agentów", domain: "Hala Gzowo Labs" }).then(() => self.audio.ui("send")),
      calMove: (item, h, m) => self.data.post("/h/cal/move", { id: item.id, title: item.title, hour: h, minute: m }).then(() => self.ctx.syncTasks?.()),
      projects: () => self.projects(),
      home: () => self.home(),
      replay: {
        seek: (at) => self.seek(at),
        live: () => self.goLive(),
        toggle: () => self.togglePlay(),
      },
      toggleMusic: () => self.audio.toggleMusic(),
      toggleSfx: () => self.audio.toggleSfx(),
      nextTrack: () => self.audio.nextTrack(),
      sound: (n) => self.audio.ui(n),
      onClose: () => (self.openKey = null),
    };
  }

  view(id) {
    const live = this.replay.live;
    const at = live ? Date.now() : this.replay.at;
    return viewOf(id, this.data, live ? this.ctx.tasks() : [], at, live, live ? null : this.replay.acts);
  }

  thread(id) {
    const since = this.fresh?.[id] || 0;
    return this.ctx
      .tasks()
      .filter((t) => t.node === `hala:${id}` && t.status !== "cancelled" && t.created >= since)
      .sort((a, b) => b.created - a.created)[0];
  }

  async send(id, text) {
    const t = this.thread(id);
    if (t && ["done", "needs", "failed"].includes(t.status)) await this.ctx.reply(t.id, text);
    else await this.ctx.createTask(`hala:${id}`, [id], text, { name: AG_NAME[id], domain: "Hala Gzowo Labs" });
    this.audio.ui("send");
  }

  async request(agents, text) {
    await this.ctx.createTask("hala", agents, text, { name: "Hala", domain: "Hala Gzowo Labs" });
    this.audio.ui("send");
  }

  shipped(n) {
    const seen = new Set();
    const out = [];
    const acts = this.replay.live ? this.data.acts : this.replay.acts || [];
    for (let i = acts.length - 1; i >= 0; i--) {
      const a = acts[i];
      if (a.kind !== "deploy" && a.kind !== "commit") continue;
      const k = `${a.project}:${a.label}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ kind: a.kind, project: a.project, msg: a.label, url: a.url, ts: a.ts, agent: a.agent });
    }
    for (const s of this.data.snap.ships || []) {
      const k = `${s.project}:${s.msg}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ kind: "commit", project: s.project, msg: s.msg, url: s.url, ts: s.ts, agent: s.by });
    }
    return out.sort((a, b) => b.ts - a.ts).slice(0, n);
  }

  mailActs(n) {
    const out = [];
    for (let i = this.data.acts.length - 1; i >= 0 && out.length < n; i--) {
      const a = this.data.acts[i];
      if (a.kind === "mail-in" || a.kind === "mail-out" || (a.kind === "tool" && /send|whatsapp|imessage|gmail/i.test(a.ref || ""))) out.push(a);
    }
    return out;
  }

  projects() {
    const now = this.replay.live ? Date.now() : this.replay.at;
    const acts = this.replay.live ? this.data.acts : this.replay.acts || [];
    const P = new Map();
    const get = (name) => {
      if (!P.has(name)) P.set(name, { name, build: 0, test: 0, deploy: 0, commit: 0, url: null, note: "" });
      return P.get(name);
    };
    for (const a of acts) {
      if (!a.project || a.ts > now || a.project === "brain" || a.project === "Projects") continue;
      const p = get(a.project);
      if (a.kind === "deploy") {
        p.deploy = Math.max(p.deploy, a.ts);
        if (a.url) p.url = a.url;
      } else if (a.kind === "commit") {
        p.commit = Math.max(p.commit, a.ts);
        if (a.url) p.url ||= a.url;
        p.note = a.label;
      } else if (a.kind === "tool") {
        if (TEST_RE.test(a.label || "")) p.test = Math.max(p.test, a.ts);
        else if (BUILD_RE.test(a.label || "")) {
          p.build = Math.max(p.build, a.ts);
          p.note = p.note || a.label;
        }
      }
    }
    if (this.replay.live)
      for (const s of this.data.snap.ships || []) {
        if (now - s.ts > 3 * 864e5) continue;
        const p = get(s.project);
        p.commit = Math.max(p.commit, s.ts);
        p.url ||= s.url;
        if (!p.note) p.note = s.msg;
      }
    const files = this.ctx.brainFiles() || [];
    const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const known = new Set([...P.keys()].map(norm));
    const ideas = files.filter((f) => /^brain\/projekty\/[^/]+\.md$/.test(f.path) && now - f.ts < 3 * 864e5 && !known.has(norm(f.path.split("/").pop().replace(/\.md$/, ""))));
    const out = [];
    for (const p of P.values()) {
      const last = Math.max(p.build, p.test, p.deploy, p.commit);
      if (!last || now - last > 3 * 864e5) continue;
      let stage;
      if (p.deploy && now - p.deploy < 15 * 60e3) stage = "deploy";
      else if (p.deploy && p.deploy >= p.build - 60e3) stage = "live";
      else if (p.test && now - p.test < 30 * 60e3 && p.test >= p.build - 90e3) stage = "test";
      else if (p.build && now - p.build < 8 * 3600e3) stage = "budowa";
      else if (p.url && /gzowo\.fun|github\.io|workers\.dev/.test(p.url)) stage = "live";
      else stage = "budowa";
      out.push({ name: p.name, stage, ts: last, url: p.url, note: p.note });
    }
    for (const f of ideas.slice(0, 3)) out.push({ name: f.title || f.path.split("/").pop().replace(/\.md$/, ""), stage: "pomysl", ts: f.ts, url: null, note: "notatka w brainie" });
    out.sort((a, b) => b.ts - a.ts);
    const per = {};
    return out.filter((p) => (per[p.stage] = (per[p.stage] || 0) + 1) <= (p.stage === "live" ? 4 : 3));
  }

  doc(path) {
    if (this.docs.has(path)) return this.docs.get(path);
    this.docs.set(path, undefined);
    fetch(`${this.ctx.API}/b/file?path=${encodeURIComponent(path)}`, { headers: { Authorization: `Bearer ${this.ctx.token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        this.docs.set(path, j?.text ?? j?.content ?? j?.body ?? null);
        this.ui.refresh();
      })
      .catch(() => this.docs.set(path, null));
    return undefined;
  }

  async mediaBlob(name) {
    if (!name) return null;
    if (this.media.has(name)) return this.media.get(name);
    const p = fetch(`${this.ctx.API}/h/media/${name}`, { headers: { Authorization: `Bearer ${this.ctx.token}` } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null);
    this.media.set(name, p);
    const url = await p;
    this.media.set(name, url);
    return url;
  }

  mediaUrl(name) {
    if (!name) return null;
    const v = this.media.get(name);
    if (typeof v === "string") return v;
    if (!v)
      this.mediaBlob(name).then((u) => {
        if (u) this.ui.refresh();
      });
    return null;
  }

  resize() {
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PX / (w * h)), 2);
    this.renderer.setPixelRatio(Math.max(0.75, dpr));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.polar = w / h < 1 ? 0.74 : POLAR;
    this.fitHome(w / h);
    this.dirty = true;
  }

  fitDist(aspect, cx, cz, pts, top) {
    let lo = 6;
    let hi = 200;
    const cam = this.camera.clone();
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    for (let k = 0; k < 24; k++) {
      const d = (lo + hi) / 2;
      this.placeCam(cam, cx, cz, d);
      cam.updateMatrixWorld();
      const ok = pts.every((p) => {
        const v = p.clone().project(cam);
        return Math.abs(v.x) <= 0.98 && v.y <= top && v.y >= -0.82;
      });
      if (ok) hi = d;
      else lo = d;
    }
    return hi;
  }

  fitHome(aspect) {
    const all = [];
    for (const x of [-22.4, 29]) all.push(new THREE.Vector3(x, 6.4, -14.4), new THREE.Vector3(x, 0, -14.4), new THREE.Vector3(x, 0.6, 13.4));
    const cx = 3.3;
    const cz = -0.6;
    const fit = this.fitDist(aspect, cx, cz, all, 0.9);
    const first = !this.cam.fitted;
    this.cam.fitted = true;
    this.cam.fit = fit;
    this.cam.homeX = cx;
    this.cam.homeZ = cz;
    const pol = this.polar || POLAR;
    if (first) Object.assign(this.cam, { tx: cx, tz: cz, ttx: cx, ttz: cz, dist: fit * 1.12, tdist: fit, az: AZ, taz: AZ, pol, tpol: pol });
    else this.cam.tdist = Math.min(this.cam.tdist, fit * 1.3);
  }

  placeCam(cam, tx, tz, dist, az = AZ, pol = this.polar || POLAR) {
    const sp = Math.sin(pol);
    cam.position.set(tx + dist * sp * Math.sin(az), dist * Math.cos(pol), tz + dist * sp * Math.cos(az));
    cam.lookAt(tx, 0, tz);
  }

  home() {
    const turns = Math.round((this.cam.taz - AZ) / (2 * Math.PI));
    Object.assign(this.cam, { ttx: this.cam.homeX, ttz: this.cam.homeZ, tdist: this.cam.fit, taz: AZ + turns * 2 * Math.PI, tpol: this.polar || POLAR });
    this.ui.close();
  }

  flyTo(x, z, dist) {
    Object.assign(this.cam, { ttx: x, ttz: z, tdist: Math.max(9, Math.min(this.cam.fit * 1.2, dist)) });
  }

  bindInput() {
    const cv = this.renderer.domElement;
    const pointers = new Map();
    let downAt = null;
    let moved = 0;
    let pinch = null;
    const groundAt = (cx, cy) => {
      const r = cv.getBoundingClientRect();
      const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      this.ray.setFromCamera(ndc, this.camera);
      const t = -this.ray.ray.origin.y / this.ray.ray.direction.y;
      return this.ray.ray.origin.clone().addScaledVector(this.ray.ray.direction, t);
    };
    this.ray = new THREE.Raycaster();
    cv.addEventListener("pointerdown", (e) => {
      this.audio.unlock();
      cv.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        const pan = e.button === 1 || e.button === 2 || e.shiftKey || e.metaKey || e.ctrlKey;
        downAt = { x: e.clientX, y: e.clientY, g: groundAt(e.clientX, e.clientY), tx: this.cam.ttx, tz: this.cam.ttz, az: this.cam.taz, pol: this.cam.tpol, pan };
        moved = 0;
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: this.cam.tdist };
        downAt = null;
      }
    });
    cv.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId)) {
        this.hoverAt = { x: e.clientX, y: e.clientY };
        return;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.cam.tdist = Math.max(9, Math.min(this.cam.fit * 1.3, (pinch.dist * pinch.d) / Math.max(20, d)));
        return;
      }
      if (!downAt) return;
      moved = Math.max(moved, Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y));
      if (moved < 4) return;
      this.el.classList.add("grab");
      if (!downAt.pan) {
        const h = cv.clientHeight || 600;
        this.cam.taz = downAt.az - ((e.clientX - downAt.x) / h) * 4.4;
        this.cam.tpol = Math.max(0.3, Math.min(1.25, downAt.pol - ((e.clientY - downAt.y) / h) * 2.4));
        return;
      }
      const saved = [this.cam.tx, this.cam.tz];
      [this.cam.tx, this.cam.tz] = [downAt.tx, downAt.tz];
      this.placeCam(this.camera, this.cam.tx, this.cam.tz, this.cam.dist, this.cam.az, this.cam.pol);
      this.camera.updateMatrixWorld();
      const g = groundAt(e.clientX, e.clientY);
      [this.cam.tx, this.cam.tz] = saved;
      this.cam.ttx = this.clampX(downAt.tx + (downAt.g.x - g.x));
      this.cam.ttz = this.clampZ(downAt.tz + (downAt.g.z - g.z));
      this.cam.tx = this.cam.ttx;
      this.cam.tz = this.cam.ttz;
    });
    const up = (e) => {
      pointers.delete(e.pointerId);
      this.el.classList.remove("grab");
      if (pointers.size < 2) pinch = null;
      if (downAt && moved < 5 && e.type === "pointerup") this.clickAt(e.clientX, e.clientY);
      downAt = null;
    };
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    cv.addEventListener("pointerleave", () => {
      this.hoverAt = null;
      this.ui.showTip(null);
      this.el.classList.remove("hover");
    });
    cv.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const f = Math.exp((e.ctrlKey ? e.deltaY * 3 : e.deltaY) * 0.0012);
        const nd = Math.max(9, Math.min(this.cam.fit * 1.3, this.cam.tdist * f));
        const g = groundAt(e.clientX, e.clientY);
        const k = 1 - nd / this.cam.tdist;
        this.cam.ttx = this.clampX(this.cam.ttx + (g.x - this.cam.ttx) * k);
        this.cam.ttz = this.clampZ(this.cam.ttz + (g.z - this.cam.ttz) * k);
        this.cam.tdist = nd;
      },
      { passive: false }
    );
    cv.addEventListener("dblclick", (e) => {
      const g = groundAt(e.clientX, e.clientY);
      this.flyTo(this.clampX(g.x), this.clampZ(g.z), this.cam.tdist > 30 ? 22 : this.cam.fit);
    });
    this.keyHandler = (e) => {
      if (!this.visible || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.key === "Escape") this.ui.close();
      if (e.key === "0") this.home();
    };
    document.addEventListener("keydown", this.keyHandler);
  }

  clampX(x) {
    return Math.max(-20, Math.min(28, x));
  }
  clampZ(z) {
    return Math.max(-13, Math.min(12, z));
  }

  pick(cx, cy) {
    const cv = this.renderer.domElement;
    const r = cv.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const ray = this.ray.ray;
    let best = null;
    const consider = (d, hit) => {
      if (d != null && (!best || d < best.d)) best = { d, ...hit };
    };
    const v = new THREE.Vector3();
    for (const b of this.allBots()) {
      if (!b.root.visible) continue;
      const c = b.root.position.clone();
      c.y += (b.mode === "sit" ? 0.95 : 1.05) * b.scale;
      const rad = 0.5 * b.scale;
      if (ray.distanceSqToPoint(c) < rad * rad) consider(ray.origin.distanceTo(c) - 0.5, b.id.startsWith("h") && b.kind === "helper" ? { kind: "agent", id: "claude" } : { kind: "agent", id: b.id });
    }
    const meshes = [...this.parcels.values(), ...this.boxes.values(), ...this.reelCards.values()].map((p) => p.mesh).filter((m) => m.visible);
    for (const hit of this.ray.intersectObjects(meshes, true)) {
      let o = hit.object;
      while (o && !o.userData.pick) o = o.parent;
      if (o) consider(hit.distance, o.userData.pick);
      break;
    }
    const bh = this.ray.intersectObject(this.world.books, false)[0];
    if (bh) consider(bh.distance, { kind: "book", id: bh.instanceId });
    for (const p of this.world.picks) if (ray.intersectBox(p.box, v)) consider(ray.origin.distanceTo(v) + (p.kind === "library" || p.kind === "reserved" ? 0.6 : 0), { kind: p.kind, id: p.id });
    for (const id of Object.keys(DESKS)) {
      if (!this.bots[id]) continue;
      const d = DESKS[id];
      const box = new THREE.Box3(new THREE.Vector3(d.x - d.w / 2, 0, DESK_Z - 0.55), new THREE.Vector3(d.x + d.w / 2, 1.3, DESK_Z + 0.55));
      if (ray.intersectBox(box, v)) consider(ray.origin.distanceTo(v) + 0.3, { kind: "agent", id });
    }
    return best;
  }

  label(p) {
    if (!p) return null;
    const k = p.kind;
    if (k === "agent") return AG[p.id]?.name || AG_NAME[p.id] || p.id;
    if (k === "book") {
      const b = this.world.bookFiles[p.id];
      return b ? (b.kind === "lesson" ? "Lekcja" : b.f.title || b.f.path) : null;
    }
    if (k === "parcel") return (this.ctx.tasks().find((t) => t.id === p.id)?.data?.text || "Prośba").slice(0, 60);
    if (k === "box") return p.id;
    if (k === "reelcard") return this.data.reels.get(p.id)?.title;
    if (k === "rack") return this.world.racks.find((r) => r.id === p.id)?.name;
    if (k === "station") return REEL_ST.find((s) => s.id === p.id)?.name;
    if (k === "pstation") return PROJ_ST.find((s) => s.id === p.id)?.name;
    return { calendar: "Kalendarz agentów", shipped: "Właśnie wydane", limits: "Limity i klucze", shelf: "Półka projektów", logo: "Gzowo Labs", reserved: "Miejsce na przyszłość", mailroom: "Poczta", intake: "Nowa prośba", gotowe: "Gotowe", truck: "Rampa", library: "Biblioteka brainu" }[k];
  }

  clickAt(cx, cy) {
    const p = this.pick(cx, cy);
    if (!p) return this.ui.close();
    this.openPick(p);
  }

  openPick(p) {
    let kind = p.kind;
    let id = p.id;
    if (kind === "reelcard") kind = "reel";
    if (kind === "box") {
      kind = "project";
    }
    if (kind === "station" && id === "review") {
      const r = [...this.data.reels.values()].filter((x) => x.stage === "review");
      if (r.length === 1) {
        kind = "reel";
        id = r[0].id;
      }
    }
    const key = `${kind}:${id}`;
    if (this.openKey === key && this.ui.card) return this.ui.close();
    this.openKey = key;
    this.ui.open(kind, id, this.anchorFor(p));
  }

  anchorFor(p) {
    const k = p.kind;
    if (k === "agent") {
      const b = this.bots[p.id];
      return b ? b.root.position : new THREE.Vector3(DESKS[p.id]?.x || 0, 1.2, DESK_Z);
    }
    if (k === "book") {
      const bp = this.world.bookPos[p.id];
      return new THREE.Vector3(LIB.x + 0.2, bp?.y || 1, bp?.z || -6);
    }
    if (k === "parcel") return this.parcels.get(p.id)?.mesh.position || new THREE.Vector3();
    if (k === "box") return this.boxes.get(p.id)?.mesh.position || new THREE.Vector3();
    if (k === "reelcard" || k === "reel") return this.reelCards.get(p.id)?.mesh.position || new THREE.Vector3(REEL_ST[3].x, 1, BELTS.reel.z);
    const pk = this.world.picks.find((x) => x.kind === k && (x.id == null || x.id === p.id));
    if (pk) return pk.box.getCenter(new THREE.Vector3());
    return new THREE.Vector3();
  }

  project(v) {
    const p = v.clone();
    if (v === this.bots.claude?.root.position || Object.values(this.bots).some((b) => b.root.position === v)) p.y += 1.85;
    p.project(this.camera);
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, visible: p.z < 1 };
  }

  onSnap() {
    this.paintBoards();
    this.syncAll(false);
    this.ui.refresh();
  }

  onReel(r) {
    this.data.reels.set(r.id, r);
    this.syncReels();
    this.paintBoards();
    this.ui.refresh();
  }

  syncBooks(force) {
    const files = this.ctx.brainFiles();
    const lessons = this.ctx.lessons() || [];
    const sig = `${files?.length}:${lessons.map((l) => l.id + l.status).join(",")}:${this.theme}`;
    if (!force && sig === this.booksSig) return;
    this.booksSig = sig;
    if (files) this.world.setBooks(files, lessons);
    const fresh = lessons.filter((l) => !this.lessonIds?.has(l.id));
    if (this.lessonIds && fresh.length && this.replay.live) {
      this.audio.at("book", new THREE.Vector3(LIB.x, 1, -6), 0.9);
      this.walkTo(fresh[0].src === "codex" ? "codex" : "claude", "library", null, "lesson");
    }
    this.lessonIds = new Set(lessons.map((l) => l.id));
    this.renderer.shadowMap.needsUpdate = true;
  }

  syncAll(first) {
    this.syncAgents();
    this.syncParcels(first);
    this.syncProjects();
    this.syncReels();
    this.syncThreads(first);
    this.syncLeds();
  }

  syncAgents() {
    const live = this.replay.live;
    const at = live ? Date.now() : this.replay.at;
    this.views = {};
    for (const id of AGENT_IDS) {
      const v = this.view(id);
      this.views[id] = v;
      if (DESKS[id]?.dynamic) {
        const on = v.active && at - v.active < 3600e3;
        this.ensureDynamic(id, !!on);
      }
      const bot = this.bots[id];
      if (!bot) continue;
      bot.work = v.busy;
      const mons = this.monitors[id];
      if (!mons) continue;
      const sess = id === "houston" ? v.sessions.slice(0, 1) : v.sessions.filter((s) => at - s.last < 20 * 60e3);
      const n = Math.max(1, Math.min(mons.length, sess.length));
      this.layoutMonitors(id, n);
      mons.forEach((m, i) => {
        if (i >= n) return;
        const s = sess[i];
        const on = !!(s && s.busy) || (i === 0 && v.busy && !sess.length);
        m.set(on ? { on: true, icon: s?.icon || "term", label: s?.label || "Pracuje", project: s?.project, title: s?.title, since: s?.since, progress: s?.progress, eta: s?.eta, log: s?.log, color: AG[id]?.color === "#17171a" ? "#f2f2f2" : AG[id]?.color } : { on: false }, this.theme, at);
      });
    }
    const link = this.bots.link;
    if (link) link.work = false;
    const ed = this.bots.editor;
    const montaz = [...this.data.reels.values()].some((r) => r.stage === "montaz");
    const cs = this.views.claude?.sessions.find((s) => s.busy && /createanimation|rolk|ffmpeg|render/i.test(`${s.label} ${(s.log || []).join(" ")}`));
    if (ed) ed.work = montaz || !!cs;
    this.syncHelpers();
  }

  syncHelpers() {
    const hs = (this.views.claude?.helpers || []).slice(0, HELPER_SPOTS.length);
    const want = new Set(hs.map((h) => h.id));
    for (const b of this.helperBots) {
      if (b.slot && !want.has(b.slot)) {
        b.slot = null;
        b.appear(false);
      }
    }
    for (const h of hs) {
      if (this.helperBots.some((b) => b.slot === h.id)) continue;
      const free = this.helperBots.find((b) => !b.slot && !b.root.visible);
      if (!free) break;
      free.slot = h.id;
      free.appear(true);
      this.audio.at("pop", free.pos, 0.6);
    }
  }

  syncLeds() {
    const s = this.data.snap;
    this.rackState = {
      mac: { on: true, load: Math.min(1, (s.mac?.load || 1) / 8) },
      petite: { on: !!this.data.link?.online, load: 0.25 },
      hp: { on: !!s.hp?.online, load: 0.2 },
      kaggle: { on: false },
    };
  }

  syncParcels(first) {
    const tasks = this.ctx
      .tasks()
      .filter((t) => Date.now() - t.created < 24 * 3600e3 && t.status !== "cancelled")
      .sort((a, b) => a.created - b.created)
      .slice(-14);
    const keep = new Set(tasks.map((t) => t.id));
    for (const [id, p] of this.parcels) {
      if (!keep.has(id)) {
        this.itemsRoot.remove(p.mesh);
        this.parcels.delete(id);
      }
    }
    let waiting = 0;
    let doneN = 0;
    const doneList = tasks.filter((t) => t.status === "done");
    for (const t of tasks) {
      let p = this.parcels.get(t.id);
      const agentCol = AG[t.agent || t.agents.split(",")[0]]?.color || "#8d8d93";
      if (!p) {
        const mesh = new THREE.Mesh(this.itemGeo.parcel, this.itemMat.cardboard);
        mesh.castShadow = true;
        const st = new THREE.Mesh(this.itemGeo.sticker, this.sticker(agentCol));
        st.position.y = 0.262;
        mesh.add(st);
        mesh.userData.pick = { kind: "parcel", id: t.id };
        mesh.position.set(BELTS.req.x0 + 0.1, 0.67, BELTS.req.z);
        if (!first) {
          mesh.position.y = 1.7;
          p = { mesh, vy: 0 };
        } else p = { mesh };
        this.itemsRoot.add(mesh);
        this.parcels.set(t.id, p);
        if (!first) this.audio.at("clack", mesh.position, 0.6);
      }
      p.mesh.children[0].material = this.sticker(t.status === "failed" ? (this.theme === "kreda" ? "#d70015" : "#ff453a") : agentCol);
      let tx;
      let onShelf = false;
      if (t.status === "new") {
        tx = BELTS.req.x0 + 0.35 + waiting * 0.42;
        waiting++;
      } else if (t.status === "done") {
        onShelf = true;
        const i = doneList.indexOf(t);
        const slot = doneList.length - 1 - i;
        if (slot > 9) {
          p.mesh.visible = false;
          continue;
        }
        p.mesh.visible = true;
        const col = slot % 5;
        const row = Math.floor(slot / 5);
        p.shelf = { x: SPOTS.gotowe.x - 1.0 + col * 0.5, y: row ? 0.545 : 0.05, z: BELTS.req.z };
        doneN++;
      } else {
        const d = DESKS[t.agent] || DESKS[t.agents.split(",")[0]] || DESKS.claude;
        tx = Math.min(BELTS.req.x1 - 0.3, d.x + 0.6);
      }
      p.target = onShelf ? null : { x: tx, y: 0.67, z: BELTS.req.z };
      p.toShelf = onShelf;
    }
  }

  syncProjects() {
    const list = this.projects();
    const keep = new Set(list.map((p) => p.name));
    for (const [name, b] of this.boxes) {
      if (!keep.has(name)) {
        this.itemsRoot.remove(b.mesh);
        this.boxes.delete(name);
      }
    }
    const count = {};
    for (const p of list) {
      let b = this.boxes.get(p.name);
      const st = PROJ_ST.find((s) => s.id === p.stage);
      if (!b) {
        const { canvas, ctx, tex } = canvasTex(256, 200);
        const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
        const mats = [this.itemMat.cardboard, this.itemMat.cardboard, this.itemMat.cardboard, this.itemMat.cardboard, front, this.itemMat.cardboard];
        const mesh = new THREE.Mesh(this.itemGeo.box, mats);
        mesh.castShadow = true;
        mesh.userData.pick = { kind: "box", id: p.name };
        mesh.position.set(st.x, 0.67, BELTS.proj.z);
        this.itemsRoot.add(mesh);
        b = { mesh, canvas, ctx, tex, name: p.name };
        this.boxes.set(p.name, b);
        this.paintBox(b);
      }
      const i = (count[p.stage] = (count[p.stage] || 0) + 1) - 1;
      b.stage = p.stage;
      const x = p.stage === "live" ? st.x + 1.0 + i * 0.7 : st.x - 0.35 + i * 0.66;
      b.target = { x: Math.min(BELTS.proj.x1 - 0.5, x), y: 0.67, z: BELTS.proj.z };
    }
  }

  paintBox(b) {
    const { ctx, canvas, tex } = b;
    ctx.fillStyle = "#b48d5f";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f4f1ea";
    ctx.fillRect(18, 46, canvas.width - 36, 108);
    ctx.fillStyle = "#1b1b1e";
    ctx.font = `700 34px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lines = wrap(ctx, b.name, canvas.width - 56, 2);
    lines.forEach((l, i) => ctx.fillText(l, canvas.width / 2, 100 + (i - (lines.length - 1) / 2) * 38));
    ctx.fillStyle = "rgba(0,0,0,.18)";
    ctx.fillRect(canvas.width / 2 - 14, 0, 28, 30);
    tex.needsUpdate = true;
  }

  syncReels() {
    const reels = [...this.data.reels.values()].sort((a, b) => b.updated - a.updated);
    const per = {};
    const keep = new Set();
    for (const r of reels) {
      const n = (per[r.stage] = (per[r.stage] || 0) + 1);
      if (n > (r.stage === "publikacja" ? 7 : 4)) continue;
      keep.add(r.id);
      let c = this.reelCards.get(r.id);
      const st = REEL_ST.find((s) => s.id === r.stage) || REEL_ST[0];
      if (!c) {
        const { canvas, ctx, tex } = canvasTex(144, 256);
        const mesh = new THREE.Mesh(this.itemGeo.card, [new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })]);
        const back = new THREE.Mesh(this.itemGeo.card, this.itemMat.cardBack);
        back.rotation.y = Math.PI;
        back.position.z = -0.004;
        mesh.add(back);
        mesh.material = mesh.material[0];
        mesh.userData.pick = { kind: "reelcard", id: r.id };
        mesh.position.set(st.x, 0.68, BELTS.reel.z);
        this.itemsRoot.add(mesh);
        c = { mesh, canvas, ctx, tex, id: r.id, img: null, thumb: null };
        this.reelCards.set(r.id, c);
      }
      if (c.thumb !== r.thumb) {
        c.thumb = r.thumb;
        this.paintReel(c, r);
        if (r.thumb)
          this.mediaBlob(r.thumb).then((url) => {
            if (!url) return;
            const img = new Image();
            img.onload = () => {
              c.img = img;
              this.paintReel(c, this.data.reels.get(r.id) || r);
              this.paintBoards();
            };
            img.src = url;
          });
      }
      const i = n - 1;
      const x = r.stage === "publikacja" ? st.x - 1.2 + i * 0.42 : st.x - 0.45 + i * 0.42;
      if (c.stage && c.stage !== r.stage && this.replay.live) this.audio.at("clack", c.mesh.position, 0.7);
      c.stage = r.stage;
      c.target = { x, y: 0.68, z: BELTS.reel.z + (r.stage === "publikacja" ? (i % 2 ? 0.12 : -0.12) : 0) };
    }
    for (const [id, c] of this.reelCards) {
      if (!keep.has(id)) {
        this.itemsRoot.remove(c.mesh);
        this.reelCards.delete(id);
      }
    }
  }

  paintReel(c, r) {
    const { ctx, canvas, tex } = c;
    ctx.fillStyle = "#121214";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (c.img) {
      const s = Math.max(canvas.width / c.img.width, canvas.height / c.img.height);
      ctx.drawImage(c.img, (canvas.width - c.img.width * s) / 2, (canvas.height - c.img.height * s) / 2, c.img.width * s, c.img.height * s);
    } else {
      ctx.fillStyle = "#f2f2f4";
      ctx.font = `600 17px ${FONT}`;
      wrap(ctx, r.title, canvas.width - 20, 4).forEach((l, i) => ctx.fillText(l, 10, 40 + i * 22));
    }
    ctx.strokeStyle = "rgba(255,255,255,.85)";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
    tex.needsUpdate = true;
  }

  syncThreads(first) {
    for (const t of this.ctx.tasks()) {
      for (const e of t.events || []) {
        if (this.seenEvents.has(e.id)) continue;
        this.seenEvents.add(e.id);
        if (first || (e.ts && e.ts < this.mountedAt)) continue;
        if ((e.kind === "answer" || e.kind === "question") && this.bots[e.who]) {
          const b = this.bots[e.who];
          this.ui.bubble(e.who, e.who, e.data?.text || "", b.root.position);
          this.audio.ui("msg");
        }
      }
    }
  }

  onAct(a, live) {
    if (live && !this.replay.live) return;
    this.syncAgents();
    if (live) this.ui.refresh();
    const s = `${a.ref || ""} ${a.label || ""}`;
    const agent = a.agent;
    if (a.kind === "tool" && /calendar|kalendarz|schedul|cron/i.test(s) && this.bots[agent]) this.walkTo(agent, "calendar", "pin", "cal");
    else if (a.kind === "tool" && /whatsapp_send|send_imessage|im\.send|send_photo|gmail.*send|send_?mail|gog .*send|osascript.*send/i.test(s)) this.mailOut(agent);
    else if (a.kind === "commit" && this.bots[agent]) this.walkTo(agent, "shelf", "place", "commit", a.project);
    else if (a.kind === "deploy" && this.bots[agent]) this.walkTo(agent, "dock", "place", "deploy", a.project);
    else if (a.kind === "tool" && /zapisz|brainos lekcja/i.test(s) && this.bots[agent]) this.walkTo(agent, "library", "place", "brain");
    else if (a.kind === "mail-in") this.mailIn(a);
    else if (a.kind === "mail-out") this.mailOut("houston");
    else if (a.kind === "cal") this.gantryTo(null, true);
    else if (a.kind === "prompt" && this.bots[agent]) {
      const m = this.monitors[agent]?.[0];
      if (m) m.flash = 1;
    } else if (a.kind === "idle" && this.bots[agent] && this.bots[agent].idle()) {
      this.bots[agent].queue({ type: "wait", dur: 0.01 });
    }
    if (["commit", "deploy", "task", "task-done", "reel"].includes(a.kind)) {
      this.paintBoards();
      this.syncProjects();
    }
    if (a.kind.startsWith("task")) this.ctx.syncTasks?.();
  }

  walkTo(agent, spotName, action, tag, project) {
    const b = this.bots[agent];
    if (!b) return;
    const now = performance.now();
    const k = `${agent}:${tag}`;
    if (this.lastWalk[k] && now - this.lastWalk[k] < 25000) return;
    if (b.jobs.length > 6) return;
    this.lastWalk[k] = now;
    let spot = SPOTS[spotName];
    if (spotName === "library") {
      const files = this.world.bookFiles;
      const idx = Math.max(0, files.length - 1);
      const bp = this.world.bookPos[idx] || { z: -6 };
      spot = { x: SPOTS.library.x, z: Math.max(LIB.z0 + 0.6, Math.min(LIB.z1 - 0.6, bp.z)), ry: SPOTS.library.ry };
    }
    if (spotName === "calendar") spot = { ...spot, x: -15.5 + Math.random() * 9 };
    const from = b.home.seat ? b.home.stand : b.home;
    const itemMesh = tag === "commit" || tag === "deploy" ? this.makeBox(project) : tag === "cal" ? this.makeNote() : tag === "brain" || tag === "lesson" ? this.makeBook() : null;
    b.queue(
      { type: "do", fn: () => itemMesh && b.carry(itemMesh) },
      { type: "walk", to: from, path: [from] },
      { type: "walk", to: spot, path: this.grid.path(from, spot) },
      {
        type: "pose",
        pose: action || "place",
        dur: action === "pin" ? 1.3 : 1.0,
        mid: () => {
          if (tag === "cal") {
            b.carry(null);
            this.audio.at("pin", b.pos, 0.9);
            this.gantryTo(spot.x, true);
          } else if (tag === "commit") this.placeOnShelf(b.release(), project);
          else if (tag === "deploy") this.placeOnDock(b.release());
          else if (tag === "brain" || tag === "lesson") {
            const m = b.release();
            if (m) this.slideBook(m, spot);
          }
        },
      },
      { type: "walk", to: from, path: this.grid.path(spot, from) },
      { type: "walk", to: b.home, path: [b.home] },
      { type: "sit", at: b.home }
    );
  }

  makeBox(project) {
    const m = new THREE.Mesh(this.itemGeo.small, this.itemMat.cardboard);
    m.castShadow = true;
    m.userData.project = project;
    return m;
  }
  makeNote() {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.01, 0.13), this.itemMat.paper);
    return m;
  }
  makeBook() {
    const m = new THREE.Mesh(this.itemGeo.book, this.sticker(this.theme === "kreda" ? "#1d9a46" : "#30d158"));
    return m;
  }
  makeEnvelope() {
    return new THREE.Mesh(this.itemGeo.env, this.itemMat.paper);
  }

  placeOnShelf(m, project) {
    if (!m) return;
    this.scene.add(m);
    const i = this.shelfBoxes.length;
    const slot = i % 24;
    const row = Math.floor(slot / 8);
    const col = slot % 8;
    const target = new THREE.Vector3(7 - 2.1 + col * 0.6, 0.435 + row * 0.5, -13.55);
    if (this.shelfBoxes.length >= 24) {
      const old = this.shelfBoxes.shift();
      this.scene.remove(old.mesh);
    }
    this.shelfBoxes.push({ mesh: m, from: m.position.clone(), to: target, t: 0 });
    this.audio.at("box", target, 0.8);
  }

  placeOnDock(m) {
    if (!m) return;
    this.scene.add(m);
    m.position.set(SPOTS.dock.x, 0.67, BELTS.proj.z);
    this.dockBox = { mesh: m, t: 0 };
    this.audio.at("box", m.position, 0.8);
  }

  slideBook(m, spot) {
    this.scene.add(m);
    m.position.set(spot.x - 0.3, 1.2, spot.z);
    this.bookAnim = { mesh: m, t: 0, from: m.position.clone(), to: new THREE.Vector3(LIB.x + 0.04, 1.2, spot.z) };
    this.audio.at("book", m.position, 0.7);
  }

  mailIn(a) {
    const link = this.bots.link;
    const env = this.makeEnvelope();
    this.scene.add(env);
    env.position.set(SPOTS.mailbox.x + (Math.random() - 0.5) * 1.6, 2.3, -2.75);
    this.envDrops = this.envDrops || [];
    this.envDrops.push({ mesh: env, vy: 0, floor: 1.95 });
    this.audio.at("paper", env.position, 0.8);
    if (!link || link.jobs.length > 4) return;
    const h = this.bots.houston;
    const desk = { x: DESKS.houston.x + 1.3, z: CHAIR_Z + 0.6, ry: Math.PI };
    link.queue(
      { type: "walk", to: SPOTS.mailbox, path: this.grid.path(link.home, SPOTS.mailbox) },
      { type: "pose", pose: "place", dur: 0.8, mid: () => {
        const e = this.envDrops.find((x) => x.mesh === env);
        if (e) this.envDrops.splice(this.envDrops.indexOf(e), 1);
        link.carry(env);
      } },
      { type: "walk", to: desk, path: this.grid.path(SPOTS.mailbox, desk) },
      { type: "pose", pose: "place", dur: 0.9, mid: () => {
        const m = link.release();
        if (m) {
          m.position.set(DESKS.houston.x - 0.7, 0.78, DESK_Z + 0.05);
          this.scene.add(m);
          setTimeout(() => this.scene.remove(m), 20000);
        }
        this.audio.at("paper", link.pos, 0.6);
        if (h) h.work = true;
      } },
      { type: "walk", to: link.home, path: this.grid.path(desk, link.home) }
    );
  }

  mailOut(agent) {
    const link = this.bots.link;
    const from = this.bots[agent] ? agent : "houston";
    if (!link || link.jobs.length > 4) return;
    const now = performance.now();
    if (this.lastWalk.mailout && now - this.lastWalk.mailout < 20000) return;
    this.lastWalk.mailout = now;
    const d = DESKS[from];
    const desk = { x: d.x + d.w / 2 + 0.45, z: CHAIR_Z + 0.4, ry: -Math.PI / 2 };
    const env = this.makeEnvelope();
    link.queue(
      { type: "walk", to: desk, path: this.grid.path(link.home, desk) },
      { type: "pose", pose: "place", dur: 0.8, mid: () => link.carry(env) },
      { type: "walk", to: SPOTS.outbox, path: this.grid.path(desk, SPOTS.outbox) },
      { type: "pose", pose: "place", dur: 0.9, mid: () => {
        link.carry(null);
        this.audio.at("paper", SPOTS.outbox, 0.9);
      } },
      { type: "walk", to: link.home, path: this.grid.path(SPOTS.outbox, link.home) }
    );
  }

  gantryTo(x, stamp) {
    const g = this.world.gantry;
    const cards = this.calCards || [];
    if (x == null && cards.length) {
      const c = cards[Math.floor(Math.random() * cards.length)];
      g.tx = c.x;
      g.ty = c.y;
    } else {
      g.tx = Math.max(-16.6, Math.min(-5.8, x ?? -11));
      g.ty = 2.4 + Math.random() * 1.2;
    }
    g.wantStamp = stamp;
  }

  paintBoards(force) {
    const sig = JSON.stringify([this.theme, this.data.snap.calendar, this.data.sched, (this.data.snap.ships || []).slice(0, 8), this.data.snap.limits, [...this.data.reels.values()].map((r) => [r.id, r.stage, !!this.reelCards.get(r.id)?.img]), this.shipped(6).map((s) => s.ts), new Date().getHours(), new Date().getDate()]);
    if (!force && sig === this.boardSig) return;
    this.boardSig = sig;
    this.paintCalendar();
    this.paintShipped();
    this.paintLimits();
    this.paintStations();
  }

  boardBase(B, title, sub) {
    const p = PAL[this.theme];
    const { ctx, canvas } = B;
    ctx.fillStyle = p.board;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = this.theme === "kreda" ? "rgba(0,0,0,.12)" : "rgba(255,255,255,.1)";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
    const u = canvas.height / 100;
    ctx.fillStyle = p.ink;
    ctx.font = `700 ${7.5 * u}px ${FONT}`;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillText(title, 4 * u, 12 * u);
    if (sub) {
      ctx.fillStyle = p.inkDim;
      ctx.font = `500 ${4.6 * u}px ${FONT}`;
      ctx.textAlign = "right";
      ctx.fillText(sub, canvas.width - 4 * u, 12 * u);
      ctx.textAlign = "left";
    }
    return { p, ctx, canvas, u };
  }

  calItems() {
    const own = (this.data.sched || []).map((e) => {
      const t = e.lastTask ? this.ctx.tasks().find((x) => x.id === e.lastTask) : null;
      return { id: `plan:${e.id}`, plan: e, title: e.text, agent: e.agent, kind: "plan", next: e.next || [], lastRun: e.last || null, exit: t?.status === "failed" ? 1 : null, task: t || null };
    });
    return [...(this.data.snap.calendar || []), ...own];
  }

  paintCalendar() {
    const B = this.world.cal;
    const { p, ctx, canvas, u } = this.boardBase(B, "Kalendarz agentów", "robot sprawdza, czy poszło");
    const items = this.calItems();
    const W = canvas.width;
    const H = canvas.height;
    const left = 4 * u;
    const top = 18 * u;
    const stale = items.filter((c) => c.kind === "interval");
    const sched = items.filter((c) => c.kind !== "interval");
    const colW = (W - left * 2 - 26 * u) / 7;
    const now = Date.now();
    const d0 = new Date();
    d0.setHours(0, 0, 0, 0);
    const DN = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
    ctx.strokeStyle = p.boardLine;
    ctx.lineWidth = 2;
    this.calCards = [];
    const toWorld = (cx, cy) => ({ x: B.mesh.position.x - B.w / 2 + (cx / W) * B.w, y: B.mesh.position.y + B.h / 2 - (cy / H) * B.h });
    for (let d = 0; d < 7; d++) {
      const x = left + 26 * u + d * colW;
      const day = new Date(d0.getTime() + d * 864e5);
      ctx.fillStyle = d === 0 ? p.ink : p.inkDim;
      ctx.font = `${d === 0 ? 700 : 500} ${4.6 * u}px ${FONT}`;
      ctx.fillText(d === 0 ? "Dziś" : d === 1 ? "Jutro" : `${DN[day.getDay()]} ${day.getDate()}`, x + 1.5 * u, top + 3 * u);
      ctx.beginPath();
      ctx.moveTo(x, top - 1 * u);
      ctx.lineTo(x, H - 4 * u);
      ctx.stroke();
      const occ = [];
      for (const c of sched) {
        for (const t of c.next || []) if (t >= day.getTime() && t < day.getTime() + 864e5) occ.push({ c, t, done: false });
        if (d === 0 && c.lastRun && c.lastRun >= d0.getTime()) occ.push({ c, t: c.lastRun, done: true });
      }
      occ.sort((a, b) => a.t - b.t);
      occ.slice(0, 5).forEach((o, i) => {
        const cy = top + 7 * u + i * 14 * u;
        const cw = colW - 3 * u;
        const cx = x + 1.5 * u;
        ctx.fillStyle = p.paper;
        ctx.fillRect(cx, cy, cw, 12 * u);
        ctx.fillStyle = AG[o.c.agent]?.color || "#8d8d93";
        ctx.fillRect(cx, cy, 1.2 * u, 12 * u);
        ctx.fillStyle = "#1b1b1e";
        ctx.font = `700 ${4 * u}px ${FONT}`;
        ctx.fillText(hm(o.t), cx + 3 * u, cy + 5 * u);
        ctx.font = `500 ${3.6 * u}px ${FONT}`;
        ctx.fillText(ellipsize(ctx, o.c.title, cw - 5 * u), cx + 3 * u, cy + 10 * u);
        const bad = o.done && o.c.exit != null && o.c.exit !== 0;
        if (o.done || (o.t < now && o.c.lastRun >= o.t)) {
          ctx.strokeStyle = bad ? (this.theme === "kreda" ? "#d70015" : "#ff453a") : this.theme === "kreda" ? "#1d9a46" : "#30d158";
          ctx.lineWidth = 0.9 * u;
          ctx.beginPath();
          if (bad) {
            ctx.moveTo(cx + cw - 5 * u, cy + 2.5 * u);
            ctx.lineTo(cx + cw - 5 * u, cy + 7 * u);
            ctx.moveTo(cx + cw - 5 * u, cy + 9 * u);
            ctx.lineTo(cx + cw - 5 * u, cy + 9.4 * u);
          } else {
            ctx.moveTo(cx + cw - 7 * u, cy + 6 * u);
            ctx.lineTo(cx + cw - 5 * u, cy + 8 * u);
            ctx.lineTo(cx + cw - 2 * u, cy + 3.5 * u);
          }
          ctx.stroke();
          ctx.strokeStyle = p.boardLine;
          ctx.lineWidth = 2;
        }
        this.calCards.push(toWorld(cx + cw / 2, cy + 6 * u));
      });
    }
    ctx.fillStyle = p.inkDim;
    ctx.font = `600 ${4.2 * u}px ${FONT}`;
    ctx.fillText("Stale", left, top + 3 * u);
    stale.slice(0, 5).forEach((c, i) => {
      const cy = top + 7 * u + i * 14 * u;
      ctx.fillStyle = p.paper;
      ctx.fillRect(left, cy, 23 * u, 12 * u);
      ctx.fillStyle = AG[c.agent]?.color || "#8d8d93";
      ctx.fillRect(left, cy, 1.2 * u, 12 * u);
      ctx.fillStyle = "#1b1b1e";
      ctx.font = `700 ${3.7 * u}px ${FONT}`;
      const every = c.every >= 3600 ? `co ${c.every / 3600} h` : `co ${Math.round(c.every / 60)} min`;
      ctx.fillText(every, left + 3 * u, cy + 5 * u);
      ctx.font = `500 ${3.4 * u}px ${FONT}`;
      ctx.fillText(ellipsize(ctx, c.title, 19 * u), left + 3 * u, cy + 10 * u);
      const bad = c.exit != null && c.exit !== 0;
      ctx.fillStyle = bad ? (this.theme === "kreda" ? "#d70015" : "#ff453a") : this.theme === "kreda" ? "#1d9a46" : "#30d158";
      ctx.beginPath();
      ctx.arc(left + 20.5 * u, cy + 4 * u, 1 * u, 0, Math.PI * 2);
      ctx.fill();
      this.calCards.push(toWorld(left + 11 * u, cy + 6 * u));
    });
    if (!items.length) {
      ctx.fillStyle = p.inkDim;
      ctx.font = `500 ${5 * u}px ${FONT}`;
      ctx.fillText("Czekam na harmonogram z Maca", left, top + 20 * u);
    }
    B.tex.needsUpdate = true;
  }

  paintShipped() {
    const B = this.world.shipped;
    const { p, ctx, canvas, u } = this.boardBase(B, "Właśnie wydane", "");
    const list = this.shipped(6);
    list.forEach((s, i) => {
      const y = 22 * u + i * 13 * u;
      ctx.fillStyle = s.kind === "deploy" ? (this.theme === "kreda" ? "#1d9a46" : "#30d158") : p.inkDim;
      ctx.fillRect(4 * u, y - 4.2 * u, 1.2 * u, 9 * u);
      ctx.fillStyle = p.ink;
      ctx.font = `700 ${4.6 * u}px ${FONT}`;
      ctx.fillText(ellipsize(ctx, s.project || "", canvas.width * 0.32), 8 * u, y);
      ctx.fillStyle = p.inkDim;
      ctx.font = `500 ${4 * u}px ${FONT}`;
      ctx.fillText(ellipsize(ctx, s.msg || "", canvas.width - 40 * u), 8 * u, y + 5 * u);
      ctx.textAlign = "right";
      ctx.fillText(ago(s.ts), canvas.width - 4 * u, y);
      ctx.textAlign = "left";
    });
    if (!list.length) {
      ctx.fillStyle = p.inkDim;
      ctx.font = `500 ${5 * u}px ${FONT}`;
      ctx.fillText("Na razie nic", 4 * u, 30 * u);
    }
    B.tex.needsUpdate = true;
  }

  paintLimits() {
    const B = this.world.limits;
    const { p, ctx, canvas, u } = this.boardBase(B, "Limity i klucze", "");
    const L = this.data.snap.limits || {};
    const t = L.tokens || {};
    const fmt = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} mln` : n >= 1e3 ? `${Math.round(n / 1e3)} tys.` : String(n || 0));
    const big = (label, val, x, y) => {
      ctx.fillStyle = p.ink;
      ctx.font = `700 ${11 * u}px ${FONT}`;
      ctx.fillText(val, x, y);
      ctx.fillStyle = p.inkDim;
      ctx.font = `500 ${4.4 * u}px ${FONT}`;
      ctx.fillText(label, x, y + 6 * u);
    };
    big("Claude dziś, tokeny", fmt(t.claude), 4 * u, 34 * u);
    big("Codex dziś, tokeny", fmt(t.codex), canvas.width / 2 + 2 * u, 34 * u);
    const cx = L.codex;
    const bar = (label, used, y) => {
      ctx.fillStyle = p.inkDim;
      ctx.font = `500 ${4.2 * u}px ${FONT}`;
      ctx.fillText(label, 4 * u, y);
      ctx.textAlign = "right";
      ctx.fillText(`${Math.round(used)}%`, canvas.width - 4 * u, y);
      ctx.textAlign = "left";
      ctx.fillStyle = p.boardLine;
      ctx.fillRect(4 * u, y + 2 * u, canvas.width - 8 * u, 2.4 * u);
      ctx.fillStyle = used > 90 ? (this.theme === "kreda" ? "#d70015" : "#ff453a") : p.ink;
      ctx.fillRect(4 * u, y + 2 * u, ((canvas.width - 8 * u) * Math.min(100, used)) / 100, 2.4 * u);
    };
    if (cx?.primary) bar("ChatGPT, okno 5 h", cx.primary.used_percent ?? 0, 56 * u);
    if (cx?.secondary) bar("ChatGPT, tydzień", cx.secondary.used_percent ?? 0, 70 * u);
    const keys = Object.values(L.keys || {});
    const ok = keys.reduce((s, k) => s + k.ok, 0);
    const all = keys.reduce((s, k) => s + k.all, 0);
    ctx.fillStyle = p.inkDim;
    ctx.font = `500 ${4.4 * u}px ${FONT}`;
    ctx.fillText(all ? `Klucze API: ${ok} z ${all} działa` : "Klucze API: brak odczytu", 4 * u, 92 * u);
    B.tex.needsUpdate = true;
  }

  paintStations() {
    const W = this.world;
    const p = PAL[this.theme];
    const reels = [...this.data.reels.values()];
    const rev = reels.filter((r) => r.stage === "review").sort((a, b) => b.updated - a.updated)[0];
    const mont = reels.filter((r) => r.stage === "montaz").sort((a, b) => b.updated - a.updated)[0];
    const screen = (B, r, title, empty) => {
      const { ctx, canvas } = B;
      ctx.fillStyle = "#0e0e10";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const img = r ? this.reelCards.get(r.id)?.img : null;
      if (img) {
        const h = canvas.height * 0.86;
        const w = (h * 9) / 16;
        ctx.drawImage(img, 0, 0, img.width, img.height, canvas.width * 0.08, (canvas.height - h) / 2, w, h);
      }
      ctx.fillStyle = r ? "#f2f2f4" : "rgba(242,242,244,.35)";
      ctx.font = `600 ${canvas.height * 0.085}px ${FONT}`;
      const x = img ? canvas.width * 0.08 + ((canvas.height * 0.86 * 9) / 16) + canvas.width * 0.05 : canvas.width * 0.08;
      const lines = r ? [title, ...wrap(ctx, r.title, canvas.width - x - 20, 3)] : [empty];
      lines.forEach((l, i) => {
        ctx.fillStyle = i === 0 && r ? "rgba(242,242,244,.5)" : r ? "#f2f2f4" : "rgba(242,242,244,.35)";
        ctx.fillText(l, x, canvas.height * 0.28 + i * canvas.height * 0.13);
      });
      B.tex.needsUpdate = true;
    };
    screen(W.review, rev, "Czeka na Twoją ocenę", "Nic do oceny");
    screen(W.edit, mont, "Montaż", "Wolne");
    const K = W.kiosk;
    K.ctx.fillStyle = "#0e0e10";
    K.ctx.fillRect(0, 0, K.canvas.width, K.canvas.height);
    K.ctx.fillStyle = "#f2f2f4";
    K.ctx.font = `600 ${K.canvas.height * 0.16}px ${FONT}`;
    K.ctx.fillText("Opisz pomysł", K.canvas.width * 0.08, K.canvas.height * 0.4);
    K.ctx.fillStyle = "rgba(242,242,244,.45)";
    K.ctx.font = `500 ${K.canvas.height * 0.11}px ${FONT}`;
    K.ctx.fillText("kliknij, Claude zrobi rolkę", K.canvas.width * 0.08, K.canvas.height * 0.66);
    K.tex.needsUpdate = true;
    const P = W.pub;
    const pub = reels.filter((r) => r.stage === "publikacja");
    P.ctx.fillStyle = p.board;
    P.ctx.fillRect(0, 0, P.canvas.width, P.canvas.height);
    P.ctx.fillStyle = p.ink;
    P.ctx.font = `700 ${P.canvas.height * 0.3}px ${FONT}`;
    P.ctx.fillText(String(pub.length), P.canvas.width * 0.1, P.canvas.height * 0.42);
    P.ctx.fillStyle = p.inkDim;
    P.ctx.font = `500 ${P.canvas.height * 0.075}px ${FONT}`;
    P.ctx.fillText("gotowych rolek", P.canvas.width * 0.1, P.canvas.height * 0.54);
    const odb = reels.filter((r) => r.stage === "odbior").length;
    P.ctx.fillText(odb ? `${odb} czeka na publikację` : "kolejka pusta", P.canvas.width * 0.1, P.canvas.height * 0.68);
    P.tex.needsUpdate = true;
    const WB = W.whiteboard;
    WB.ctx.fillStyle = "#f6f4ef";
    WB.ctx.fillRect(0, 0, WB.canvas.width, WB.canvas.height);
    WB.ctx.fillStyle = "#1b1b1e";
    WB.ctx.font = `700 ${WB.canvas.height * 0.1}px ${FONT}`;
    WB.ctx.fillText("Pomysły", WB.canvas.width * 0.07, WB.canvas.height * 0.16);
    WB.ctx.font = `500 ${WB.canvas.height * 0.075}px ${FONT}`;
    const ideas = this.projects().filter((x) => x.stage === "pomysl");
    (ideas.length ? ideas.map((x) => `· ${x.name}`) : ["· pusto"]).slice(0, 6).forEach((l, i) => WB.ctx.fillText(ellipsize(WB.ctx, l, WB.canvas.width * 0.86), WB.canvas.width * 0.07, WB.canvas.height * (0.32 + i * 0.12)));
    WB.tex.needsUpdate = true;
  }

  async loadReplay() {
    if (!this.replay.acts) {
      try {
        this.replay.acts = await this.data.day();
      } catch {
        this.replay.acts = this.data.acts.slice();
      }
    }
  }

  async seek(at) {
    await this.loadReplay();
    const was = this.replay.live;
    this.replay.live = false;
    this.replay.at = at;
    this.replay.lastProcessed = at;
    if (was) this.ui.close();
    this.syncAll(false);
    this.paintBoards(true);
    if (at >= Date.now() - 4000) this.goLive();
  }

  async togglePlay() {
    await this.loadReplay();
    if (this.replay.playing) {
      this.replay.playing = false;
      return;
    }
    if (this.replay.live) {
      const d0 = new Date();
      d0.setHours(0, 0, 0, 0);
      const first = this.replay.acts.find((a) => a.ts >= d0.getTime());
      this.replay.at = Math.max(d0.getTime(), (first?.ts || Date.now() - 3600e3) - 60e3);
      this.replay.live = false;
    }
    this.replay.lastProcessed = this.replay.at;
    this.replay.playing = true;
  }

  goLive() {
    this.replay.live = true;
    this.replay.playing = false;
    this.replay.at = Date.now();
    this.syncAll(false);
    this.paintBoards(true);
  }

  stepReplay(dt) {
    const R = this.replay;
    if (R.live || !R.playing) return;
    const prev = R.at;
    R.at = Math.min(Date.now(), R.at + dt * 1000 * R.speed);
    const acts = R.acts || [];
    for (const a of acts) if (a.ts > prev && a.ts <= R.at) this.onAct(a, false);
    if (R.at >= Date.now() - 1000) this.goLive();
  }

  loop(tms) {
    this.raf = requestAnimationFrame(this.loop);
    if (!this.alive || !this.visible || document.hidden) return;
    const busyMotion = this.allBots().some((b) => b.job && b.job.type === "walk") || Math.abs(this.cam.dist - this.cam.tdist) > 0.05 || Math.abs(this.cam.tx - this.cam.ttx) > 0.01 || Math.abs(this.cam.tz - this.cam.ttz) > 0.01 || Math.abs(this.cam.az - this.cam.taz) > 0.001 || Math.abs(this.cam.pol - this.cam.tpol) > 0.001 || this.movingItems;
    const minGap = busyMotion ? 0 : 1000 / 30 - 2;
    if (tms - this.lastFrame < minGap) return;
    this.lastFrame = tms;
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    this.stepReplay(dt);
    const c = this.cam;
    const k = 1 - Math.exp(-dt * 7);
    c.tx += (c.ttx - c.tx) * k;
    c.tz += (c.ttz - c.tz) * k;
    c.dist += (c.tdist - c.dist) * k;
    const ka = 1 - Math.exp(-dt * 14);
    c.az += (c.taz - c.az) * ka;
    c.pol += (c.tpol - c.pol) * ka;
    this.placeCam(this.camera, c.tx, c.tz, c.dist, c.az, c.pol);
    if (this.world.wallBack) {
      const cp = this.camera.position;
      this.world.wallBack.visible = cp.z > -13.4;
      this.world.wallLeft.visible = cp.x > -21.4;
    }
    for (const b of this.allBots()) if (b.root.visible || b.popT < 1) b.update(dt, t);
    this.animateItems(dt, t);
    this.animateWorld(dt, t);
    for (const list of Object.values(this.monitors)) for (const m of list) m.tick(dt);
    this.slowT += dt;
    if (this.slowT > 0.5) {
      this.slowT = 0;
      this.slowTick(t);
    }
    if (this.hoverAt && !this.hoverBusy) {
      this.hoverBusy = true;
      const h = this.hoverAt;
      const p = this.pick(h.x, h.y);
      const r = this.el.getBoundingClientRect();
      this.ui.showTip(this.label(p), h.x - r.left, h.y - r.top);
      this.el.classList.toggle("hover", !!p);
      setTimeout(() => (this.hoverBusy = false), 80);
    }
    this.renderer.render(this.scene, this.camera);
    this.ui.frame((v) => this.project(v), performance.now());
    this.audio.frame(this.camera, c, dt, this.views, this.movingItems);
  }

  slowTick(t) {
    const tasksSig = this.ctx
      .tasks()
      .map((x) => x.id + x.status + x.events.length)
      .join();
    if (tasksSig !== this.tasksSig) {
      this.tasksSig = tasksSig;
      this.syncParcels(false);
      this.syncThreads(false);
      this.ui.refresh();
    }
    this.syncAgents();
    this.syncBooks();
    this.slowN = (this.slowN || 0) + 1;
    if (this.slowN % 4 === 0) this.ui.refresh();
    if (this.slowN % 40 === 0) {
      this.syncProjects();
      this.paintBoards();
      if (this.replay.live) this.ctx.loadLessons?.();
    }
    if (this.slowN % 24 === 0 && !this.world.gantry.busy) this.gantryTo(null, false);
    this.ui.paintReplay(this.replay.acts || this.data.acts, this.replay.live ? Date.now() : this.replay.at, this.replay.live, this.replay.playing);
  }

  animateItems(dt, t) {
    let moving = false;
    const step = (mesh, target, speed) => {
      const p = mesh.position;
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.01) {
        p.x = target.x;
        p.z = target.z;
        return false;
      }
      const s = Math.min(d, speed * dt);
      p.x += (dx / d) * s;
      p.z += (dz / d) * s;
      return true;
    };
    for (const p of this.parcels.values()) {
      const m = p.mesh;
      if (p.vy != null) {
        p.vy -= 9.8 * dt;
        m.position.y += p.vy * dt;
        if (m.position.y <= 0.67) {
          m.position.y = 0.67;
          p.vy = null;
          this.audio.at("clack", m.position, 0.5);
        }
        moving = true;
        continue;
      }
      if (p.toShelf && p.shelf) {
        if (m.position.x < BELTS.req.x1 - 0.2 && Math.abs(m.position.y - 0.67) < 0.01) {
          moving = step(m, { x: BELTS.req.x1 - 0.2, z: BELTS.req.z }, 1.6) || moving;
        } else {
          const tgt = p.shelf;
          const dx = tgt.x - m.position.x;
          const dy = tgt.y - m.position.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.01) {
            const s = Math.min(d, 1.4 * dt);
            m.position.x += (dx / d) * s;
            m.position.y += (dy / d) * s;
            moving = true;
          }
        }
      } else if (p.target) {
        if (m.position.y > 0.68) m.position.y = Math.max(0.67, m.position.y - dt * 2);
        moving = step(m, p.target, 1.6) || moving;
      }
    }
    for (const b of this.boxes.values()) if (b.target) moving = step(b.mesh, b.target, 1.3) || moving;
    for (const c of this.reelCards.values()) if (c.target) moving = step(c.mesh, c.target, 1.3) || moving;
    for (const s of this.shelfBoxes) {
      if (s.t >= 1) continue;
      s.t = Math.min(1, s.t + dt * 1.6);
      const e = 1 - Math.pow(1 - s.t, 3);
      s.mesh.position.lerpVectors(s.from, s.to, e);
      s.mesh.position.y += Math.sin(s.t * Math.PI) * 0.25;
    }
    if (this.dockBox) {
      const d = this.dockBox;
      d.mesh.position.x += dt * 1.6;
      moving = true;
      if (d.mesh.position.x > BELTS.proj.x1 - 0.1) {
        this.scene.remove(d.mesh);
        this.dockBox = null;
        this.truckRun = { t: 0 };
        this.audio.at("door", this.world.truck.position, 0.9);
        setTimeout(() => this.audio.at("truck", this.world.truck.position, 1), 500);
      }
    }
    if (this.bookAnim) {
      const a = this.bookAnim;
      a.t = Math.min(1, a.t + dt * 1.4);
      a.mesh.position.lerpVectors(a.from, a.to, 1 - Math.pow(1 - a.t, 3));
      if (a.t >= 1) {
        this.scene.remove(a.mesh);
        this.bookAnim = null;
      }
    }
    for (const e of this.envDrops || []) {
      if (e.mesh.position.y > e.floor) {
        e.vy -= 9.8 * dt;
        e.mesh.position.y = Math.max(e.floor, e.mesh.position.y + e.vy * dt);
        e.mesh.rotation.z = Math.sin(t * 9) * 0.3;
      } else e.mesh.rotation.z = 0;
    }
    this.movingItems = moving;
    this.beltMoving = moving;
  }

  animateWorld(dt, t) {
    const W = this.world;
    if (this.beltMoving) W.beltTex.offset.x -= dt * 0.8;
    const now = new Date();
    const hrs = (now.getHours() % 12) + now.getMinutes() / 60;
    W.clock.hourH.rotation.z = -(hrs / 12) * Math.PI * 2;
    W.clock.minH.rotation.z = -((now.getMinutes() + now.getSeconds() / 60) / 60) * Math.PI * 2;
    const g = W.gantry;
    const k = 1 - Math.exp(-dt * 2.2);
    g.x += (g.tx - g.x) * k;
    g.car.position.x = g.x;
    const arrived = Math.abs(g.tx - g.x) < 0.05;
    const wantY = arrived ? g.ty : 3.9;
    g.y += (wantY - g.y) * (1 - Math.exp(-dt * 4));
    g.head.position.y = g.y - 4.58;
    g.arm.scale.y = Math.max(0.05, 4.44 - g.y);
    g.busy = !arrived || Math.abs(g.y - wantY) > 0.05;
    if (arrived && Math.abs(g.y - g.ty) < 0.04 && g.wantStamp) {
      g.wantStamp = false;
      g.stamp = 1;
      this.audio.at("stamp", g.car.position, 0.8);
    }
    if (g.stamp > 0) {
      g.stamp = Math.max(0, g.stamp - dt * 4);
      g.head.position.z = 0.05 + Math.sin(g.stamp * Math.PI) * 0.12;
    }
    g.eye.scale.x = 0.6 + 0.4 * Math.abs(Math.sin(t * 2));
    for (const [id, dd] of Object.entries(W.dynamicDesks)) {
      dd.up += (dd.target - dd.up) * (1 - Math.exp(-dt * 2.4));
      dd.group.position.y = -1.0 * (1 - dd.up);
      dd.group.visible = dd.up > 0.01 || dd.target > 0;
      if (Math.abs(dd.target - dd.up) < 0.003 && !dd.settled) {
        dd.settled = true;
        this.renderer.shadowMap.needsUpdate = true;
      } else if (Math.abs(dd.target - dd.up) > 0.01) dd.settled = false;
      for (const m of this.monitors[id] || []) m.group.position.y = 0.745;
    }
    for (const list of Object.values(this.monitors))
      for (const m of list) {
        if (m.tx == null) continue;
        const kk = 1 - Math.exp(-dt * 6);
        m.group.position.x += (m.tx - m.group.position.x) * kk;
        m.group.position.z += (m.tz - m.group.position.z) * kk;
        m.group.rotation.y += (m.tr - m.group.rotation.y) * kk;
      }
    const tr = this.truckRun;
    const T = W.truck;
    if (tr) {
      tr.t += dt;
      const base = W.truckBase.x;
      if (tr.t < 1.2) T.position.x = base;
      else if (tr.t < 4.6) {
        const e = (tr.t - 1.2) / 3.4;
        T.position.x = base + e * e * 26;
      } else if (tr.t < 7.5) T.position.x = base + 26;
      else if (tr.t < 11) {
        const e = 1 - (tr.t - 7.5) / 3.5;
        T.position.x = base + e * e * 26;
      } else {
        T.position.x = base;
        this.truckRun = null;
      }
      T.position.y = Math.abs(Math.sin(tr.t * 14)) * 0.01;
    }
    if (this.rackState) {
      this.ledT = (this.ledT || 0) + dt;
      if (this.ledT > 0.12) {
        this.ledT = 0;
        W.setLeds(this.rackState, t);
      }
    }
    if (this.rackState?.kaggle?.on) for (const f of W.fans) f.rotation.x += dt * 22;
  }

  setVisible(v) {
    this.visible = v;
    if (v) {
      this.clock?.getDelta();
      this.resize();
    } else this.ui?.close(true);
    this.audio?.suspend(!v || document.hidden);
  }

  unmount() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.data.stop();
    this.ro?.disconnect();
    this.audio.stop();
    document.removeEventListener("keydown", this.keyHandler);
    document.removeEventListener("visibilitychange", this.visHandler);
    this.renderer.dispose();
    this.el.innerHTML = "";
  }
}
