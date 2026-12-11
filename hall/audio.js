// Sound of the Gzowo Labs hall: positional one-shots for what agents do, quiet beds (room, typing, server hum, belts, clock) that follow the camera, and Jurek's private instrumental playlist streamed from the Worker.
import * as THREE from "three";
import { DESKS, DESK_Z } from "./world.js?v=2";

const ONE = { step: 5, pin: 1, paper: 1, env: 1, box: 1, clack: 1, book: 1, stamp: 1, pop: 1, door: 1, truck: 1, desk: 1 };
const UI = { open: "tap", tap: "tap", close: "close", send: "send", msg: "msg", ok: "ok", err: "err", click: "tap" };
const BEDS = ["room", "typing", "hum", "belt", "clock"];
const RACKS = new THREE.Vector3(18.6, 1, -11.8);
const CLOCK = new THREE.Vector3(12.4, 4.4, -13.86);
const MAX_SHOTS = 2;
const LS = "hall.audio";

export class HallAudio {
  constructor(base, mediaBlob, listMedia) {
    this.base = base;
    this.mediaBlob = mediaBlob;
    this.listMedia = listMedia;
    const saved = JSON.parse(localStorage.getItem(LS) || "{}");
    this.musicOn = saved.music !== false;
    this.sfxOn = saved.sfx !== false;
    this.trackIdx = saved.track || 0;
    this.buffers = new Map();
    this.shots = 0;
    this.lastShot = {};
    this.beds = {};
    this.tracks = null;
    this.trackTitle = null;
    this.paint = null;
    this.suspended = false;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      this.ctx = null;
    }
    if (this.ctx) {
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxOn ? 1 : 0;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0;
      this.musicBus.connect(this.master);
    }
  }

  save() {
    localStorage.setItem(LS, JSON.stringify({ music: this.musicOn, sfx: this.sfxOn, track: this.trackIdx }));
  }

  state() {
    return { music: this.musicOn, track: this.musicOn ? this.trackTitle : null, sfx: this.sfxOn };
  }

  emit() {
    this.paint?.(this.state());
  }

  unlock() {
    if (!this.ctx) return;
    if (this.ctx.state !== "running" && !this.suspended) this.ctx.resume().catch(() => {});
    if (!this.loading) {
      this.loading = this.loadAll();
    }
    if (this.musicOn && !this.audio) this.startMusic();
  }

  async load(name, ext) {
    if (this.buffers.has(name)) return this.buffers.get(name);
    const p = fetch(`${this.base}${name}.${ext}`)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((b) => (b ? new Promise((res) => this.ctx.decodeAudioData(b, res, () => res(null))) : null))
      .catch(() => null);
    this.buffers.set(name, p);
    const buf = await p;
    this.buffers.set(name, buf);
    return buf;
  }

  async loadAll() {
    const jobs = [];
    for (const [n, k] of Object.entries(ONE)) {
      if (k > 1) for (let i = 1; i <= k; i++) jobs.push(this.load(`${n}${i}`, "mp3"));
      else jobs.push(this.load(n, "mp3"));
    }
    for (const n of new Set(Object.values(UI))) jobs.push(this.load(n, "mp3"));
    await Promise.all(jobs);
    for (const n of BEDS) {
      const buf = await this.load(n, "wav");
      if (!buf) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (pan) src.connect(g).connect(pan).connect(this.sfxBus);
      else src.connect(g).connect(this.sfxBus);
      src.start(0, Math.random() * buf.duration);
      this.beds[n] = { src, g, pan, v: 0 };
    }
  }

  buf(name) {
    const b = this.buffers.get(name);
    return b instanceof AudioBuffer ? b : null;
  }

  play(name, gain, pan, rate) {
    if (!this.ctx || !this.sfxOn || this.ctx.state !== "running") return;
    const b = this.buf(name);
    if (!b || gain < 0.02) return;
    if (this.shots >= MAX_SHOTS) return;
    this.shots++;
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate || 1;
    const g = this.ctx.createGain();
    g.gain.value = Math.min(1.2, gain);
    let node = src.connect(g);
    if (this.ctx.createStereoPanner && pan) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      node = node.connect(p);
    }
    node.connect(this.sfxBus);
    src.onended = () => {
      this.shots = Math.max(0, this.shots - 1);
      src.disconnect();
    };
    src.start();
  }

  hear(pos) {
    if (!this.cam || !this.camera) return { g: 0, pan: 0 };
    const c = this.cam;
    const dx = pos.x - c.tx;
    const dz = pos.z - c.tz;
    const d = Math.hypot(dx, dz, c.dist * 0.5);
    const g = Math.pow(Math.min(1, 14 / Math.max(14, d)), 1.6);
    const v = new THREE.Vector3(pos.x, pos.y || 0, pos.z).project(this.camera);
    return { g, pan: v.x * 0.7 };
  }

  at(name, pos, vol = 1) {
    if (!this.sfxOn || !pos) return;
    const now = performance.now();
    const gap = name === "step" ? 140 : 220;
    if (this.lastShot[name] && now - this.lastShot[name] < gap) return;
    this.lastShot[name] = now;
    const { g, pan } = this.hear(pos);
    let key = name;
    if (ONE[name] > 1) key = `${name}${1 + Math.floor(Math.random() * ONE[name])}`;
    const quiet = name === "step" ? 0.22 : 0.75;
    this.play(key, vol * g * quiet, pan, name === "step" ? 0.94 + Math.random() * 0.12 : 0.97 + Math.random() * 0.06);
  }

  ui(name) {
    const key = UI[name];
    if (!key) return;
    this.unlock();
    this.play(key, name === "err" ? 0.7 : 0.5, 0, 1);
  }

  frame(camera, cam, dt, views, moving) {
    this.camera = camera;
    this.cam = cam;
    if (!this.ctx || this.ctx.state !== "running" || !this.sfxOn) return;
    this.bedT = (this.bedT || 0) + dt;
    if (this.bedT < 0.1) return;
    this.bedT = 0;
    const want = {};
    const zoom = Math.min(1, 26 / Math.max(26, cam.dist));
    want.room = { v: 0.55, pan: 0 };
    let typing = 0;
    let tpan = 0;
    for (const [id, v] of Object.entries(views || {})) {
      if (!v?.busy || !DESKS[id]) continue;
      const h = this.hear({ x: DESKS[id].x, y: 0.8, z: DESK_Z });
      typing += h.g;
      tpan += h.pan * h.g;
    }
    want.typing = { v: Math.min(0.5, typing * 0.45), pan: typing ? tpan / typing : 0 };
    const hr = this.hear(RACKS);
    want.hum = { v: 0.25 + hr.g * 0.9, pan: hr.pan };
    const bt = this.hear({ x: 4, y: 0.7, z: 3.6 });
    want.belt = { v: moving ? 0.35 + bt.g * 0.5 : 0, pan: bt.pan * 0.5 };
    const ck = this.hear(CLOCK);
    want.clock = { v: zoom > 0.5 ? ck.g * 0.8 : 0, pan: ck.pan };
    const t = this.ctx.currentTime;
    for (const [n, b] of Object.entries(this.beds)) {
      const w = want[n] || { v: 0, pan: 0 };
      if (Math.abs(w.v - b.v) > 0.005) {
        b.v = w.v;
        b.g.gain.setTargetAtTime(w.v, t, 0.35);
      }
      if (b.pan) b.pan.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, w.pan)), t, 0.3);
    }
  }

  async playlist() {
    if (this.tracks) return this.tracks;
    try {
      const j = await this.listMedia();
      this.tracks = (j.media || [])
        .filter((m) => /^music-.+\.(mp3|m4a)$/.test(m.name))
        .map((m) => ({ name: m.name, title: m.title || m.name.replace(/^music-|\.\w+$/g, "").replace(/-/g, " ") }))
        .sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      this.tracks = [];
    }
    return this.tracks;
  }

  async startMusic() {
    if (!this.ctx || this.musicStarting) return;
    this.musicStarting = true;
    const list = await this.playlist();
    if (!list.length) {
      this.trackTitle = "brak utworów";
      this.musicStarting = false;
      this.emit();
      return;
    }
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preload = "auto";
      this.audio.addEventListener("ended", () => this.nextTrack());
      try {
        this.ctx.createMediaElementSource(this.audio).connect(this.musicBus);
      } catch {}
    }
    await this.loadTrack(this.trackIdx);
    this.musicStarting = false;
  }

  async loadTrack(i) {
    const list = this.tracks || [];
    if (!list.length) return;
    this.trackIdx = ((i % list.length) + list.length) % list.length;
    this.save();
    const tr = list[this.trackIdx];
    this.trackTitle = tr.title;
    this.emit();
    const url = await this.mediaBlob(tr.name);
    if (!url || !this.musicOn) return;
    this.audio.src = url;
    if (this.suspended) return;
    try {
      await this.audio.play();
      this.fadeMusic(0.32);
    } catch {}
  }

  fadeMusic(v) {
    if (!this.ctx) return;
    this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.6);
  }

  nextTrack() {
    if (!this.musicOn) return;
    this.loadTrack(this.trackIdx + 1);
  }

  toggleMusic() {
    this.musicOn = !this.musicOn;
    this.save();
    if (this.musicOn) {
      this.unlock();
      if (this.audio && this.audio.src) {
        this.audio.play().catch(() => {});
        this.fadeMusic(0.32);
      } else this.startMusic();
    } else {
      this.fadeMusic(0);
      setTimeout(() => !this.musicOn && this.audio?.pause(), 900);
    }
    this.emit();
  }

  toggleSfx() {
    this.sfxOn = !this.sfxOn;
    this.save();
    if (this.ctx) this.sfxBus.gain.setTargetAtTime(this.sfxOn ? 1 : 0, this.ctx.currentTime, 0.15);
    if (this.sfxOn) this.unlock();
    this.emit();
  }

  suspend(on) {
    if (!this.ctx || on === this.suspended) return;
    this.suspended = on;
    if (on) {
      this.audio?.pause();
      this.ctx.suspend().catch(() => {});
    } else {
      this.ctx.resume().catch(() => {});
      if (this.musicOn && this.audio?.src) this.audio.play().catch(() => {});
    }
  }

  stop() {
    this.audio?.pause();
    if (this.audio) this.audio.src = "";
    this.ctx?.close().catch(() => {});
  }
}
