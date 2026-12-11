// Gzowo Labs hall characters: toy figures with caps and thin limbs, procedural poses (typing, idle, walking, pinning, carrying), job queues and A* walking on a floor grid.
import * as THREE from "three";

export const LOOKS = {
  claude: { body: "#d97757", cap: "#b9583a", legs: "#34343a", shoes: "#f1efe9", skin: "#efd6c0", name: "Claude" },
  houston: { body: "#2d4f8f", cap: null, helmet: "#f3f2ee", visor: "#16181d", legs: "#263552", shoes: "#2a2a2f", skin: "#efd6c0", name: "Houston" },
  codex: { body: "#17171a", cap: "#f6f6f4", legs: "#e9e9e6", shoes: "#151517", skin: "#efd6c0", name: "Codex" },
  mausbot: { body: "#8a6cc8", cap: "#6b4fa6", ears: true, legs: "#34343a", shoes: "#f1efe9", skin: "#efd6c0", name: "MausBot" },
  otto: { body: "#2aa197", cap: "#1d7d75", bow: "#151517", legs: "#2f2f35", shoes: "#151517", skin: "#efd6c0", name: "Otto" },
  link: { body: "#7b7f87", cap: "#e0ae3a", bag: "#c8962c", legs: "#3a3d44", shoes: "#1c1c20", skin: "#efd6c0", name: "Gzowo Link" },
  editor: { body: "#5e7c5a", cap: "#40573d", legs: "#2f2f35", shoes: "#f1efe9", skin: "#efd6c0", name: "Montażysta" },
  helper: { body: "#eea07f", cap: "#d97757", legs: "#55555c", shoes: "#f1efe9", skin: "#efd6c0", name: "Podagent" },
};

const matCache = new Map();
const mat = (c, rough = 0.62) => {
  const k = c + rough;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 }));
  return matCache.get(k);
};

const G = {
  torso: new THREE.CapsuleGeometry(0.19, 0.24, 6, 14),
  head: new THREE.SphereGeometry(0.17, 18, 12),
  capTop: new THREE.SphereGeometry(0.178, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  brim: new THREE.CylinderGeometry(0.15, 0.15, 0.022, 18),
  helmet: new THREE.SphereGeometry(0.205, 18, 14),
  visor: new THREE.SphereGeometry(0.208, 18, 10, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.3, Math.PI * 0.32),
  neck: new THREE.CylinderGeometry(0.05, 0.055, 0.09, 10),
  upper: new THREE.CylinderGeometry(0.046, 0.042, 0.27, 10).translate(0, -0.135, 0),
  fore: new THREE.CylinderGeometry(0.04, 0.036, 0.25, 10).translate(0, -0.125, 0),
  hand: new THREE.SphereGeometry(0.056, 10, 8),
  thigh: new THREE.CylinderGeometry(0.058, 0.052, 0.42, 10).translate(0, -0.21, 0),
  shin: new THREE.CylinderGeometry(0.05, 0.046, 0.4, 10).translate(0, -0.2, 0),
  foot: new THREE.BoxGeometry(0.1, 0.06, 0.2).translate(0, -0.03, 0.045),
  ear: new THREE.CylinderGeometry(0.075, 0.075, 0.025, 16),
  antenna: new THREE.CylinderGeometry(0.008, 0.008, 0.18, 6).translate(0, 0.09, 0),
  bow: new THREE.BoxGeometry(0.14, 0.06, 0.03),
  bag: new THREE.BoxGeometry(0.1, 0.24, 0.3),
  tablet: new THREE.BoxGeometry(0.2, 0.015, 0.15),
};

let shadowTex = null;
function blobTex() {
  if (shadowTex) return shadowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
  g.addColorStop(0, "rgba(0,0,0,.55)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

const POSE_KEYS = ["y", "torso", "headP", "headY", "aL", "aR", "eL", "eR", "sL", "sR", "hL", "hR", "kL", "kR"];
const STAND = { y: 0.86, torso: 0.02, headP: 0, headY: 0, aL: 0.05, aR: 0.05, eL: 0.18, eR: 0.18, sL: 0.08, sR: 0.08, hL: 0, hR: 0, kL: 0.04, kR: 0.04 };

export class Bot {
  constructor(id, kind, scene, opts = {}) {
    this.id = id;
    this.kind = kind;
    const L = LOOKS[kind] || LOOKS.helper;
    this.look = L;
    this.scale = opts.scale || 1;
    this.root = new THREE.Group();
    this.root.scale.setScalar(this.scale);
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.torsoG = new THREE.Group();
    this.body.add(this.torsoG);
    const torso = new THREE.Mesh(G.torso, mat(L.body));
    torso.position.y = 0.33;
    torso.scale.set(1, 1, 0.82);
    this.torsoG.add(torso);
    const neck = new THREE.Mesh(G.neck, mat(L.skin));
    neck.position.y = 0.62;
    this.torsoG.add(neck);
    this.headG = new THREE.Group();
    this.headG.position.y = 0.66;
    this.torsoG.add(this.headG);
    const head = new THREE.Mesh(G.head, mat(L.skin, 0.7));
    head.position.y = 0.16;
    this.headG.add(head);
    if (L.helmet) {
      const h = new THREE.Mesh(G.helmet, mat(L.helmet, 0.35));
      h.position.y = 0.17;
      this.headG.add(h);
      const v = new THREE.Mesh(G.visor, mat(L.visor, 0.25));
      v.position.y = 0.17;
      this.headG.add(v);
      const a = new THREE.Mesh(G.antenna, mat("#9a9da4"));
      a.position.set(0.12, 0.33, -0.04);
      a.rotation.z = -0.3;
      this.headG.add(a);
    } else {
      const cap = new THREE.Mesh(G.capTop, mat(L.cap));
      cap.position.y = 0.19;
      this.headG.add(cap);
      const brim = new THREE.Mesh(G.brim, mat(L.cap));
      brim.position.set(0, 0.2, 0.12);
      brim.scale.set(0.95, 1, 0.85);
      this.headG.add(brim);
      if (L.ears)
        for (const s of [-1, 1]) {
          const e = new THREE.Mesh(G.ear, mat(L.cap));
          e.position.set(0.13 * s, 0.37, -0.02);
          e.rotation.x = Math.PI / 2;
          this.headG.add(e);
        }
    }
    if (L.bow) {
      const b = new THREE.Mesh(G.bow, mat(L.bow));
      b.position.set(0, 0.55, 0.15);
      this.torsoG.add(b);
    }
    if (L.bag) {
      const b = new THREE.Mesh(G.bag, mat(L.bag));
      b.position.set(0.25, 0.16, 0);
      this.torsoG.add(b);
    }
    this.arm = {};
    for (const s of ["L", "R"]) {
      const sh = new THREE.Group();
      sh.position.set(s === "L" ? -0.235 : 0.235, 0.5, 0);
      this.torsoG.add(sh);
      const up = new THREE.Mesh(G.upper, mat(L.body));
      sh.add(up);
      const el = new THREE.Group();
      el.position.y = -0.27;
      sh.add(el);
      const fo = new THREE.Mesh(G.fore, mat(L.body));
      el.add(fo);
      const hand = new THREE.Mesh(G.hand, mat(L.skin, 0.7));
      hand.position.y = -0.27;
      el.add(hand);
      this.arm[s] = { sh, el, hand };
    }
    this.leg = {};
    for (const s of ["L", "R"]) {
      const hip = new THREE.Group();
      hip.position.set(s === "L" ? -0.1 : 0.1, 0, 0);
      this.body.add(hip);
      hip.add(new THREE.Mesh(G.thigh, mat(L.legs)));
      const knee = new THREE.Group();
      knee.position.y = -0.42;
      hip.add(knee);
      knee.add(new THREE.Mesh(G.shin, mat(L.legs)));
      const foot = new THREE.Mesh(G.foot, mat(L.shoes));
      foot.position.y = -0.4;
      knee.add(foot);
      this.leg[s] = { hip, knee, foot };
    }
    this.root.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    this.carryAnchor = new THREE.Group();
    this.carryAnchor.position.set(0, 0.3, 0.36);
    this.torsoG.add(this.carryAnchor);
    if (opts.tablet) {
      const t = new THREE.Mesh(G.tablet, mat("#1c1c20", 0.4));
      t.position.set(0, 0.28, 0.3);
      t.rotation.x = -0.9;
      this.torsoG.add(t);
      this.tablet = t;
    }
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, opacity: 0.6 }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.006;
    this.blob.renderOrder = 1;
    scene.add(this.blob);
    scene.add(this.root);
    for (const o of [this.root]) o.traverse((m) => m.isMesh && (m.userData.bot = id));
    this.pose = { ...STAND };
    this.mode = "stand";
    this.work = false;
    this.jobs = [];
    this.job = null;
    this.path = null;
    this.phase = Math.random() * 6;
    this.seed = Math.random() * 100;
    this.home = null;
    this.speed = 1.45;
    this.t = 0;
    this.visible = true;
    this.pop = 1;
    this.popT = 1;
    this.onStep = null;
  }

  place(x, z, ry) {
    this.root.position.set(x, 0, z);
    this.root.rotation.y = ry;
  }

  setHome(h) {
    this.home = h;
    if (h.seat) this.mode = "sit";
  }

  get pos() {
    return this.root.position;
  }

  queue(...steps) {
    this.jobs.push(...steps);
  }

  idle() {
    return !this.job && !this.jobs.length;
  }

  carry(mesh) {
    if (this.carried) this.carryAnchor.remove(this.carried);
    this.carried = mesh;
    if (mesh) {
      mesh.position.set(0, 0, 0);
      mesh.rotation.set(0, 0, 0);
      this.carryAnchor.add(mesh);
    }
  }

  release() {
    const m = this.carried;
    if (!m) return null;
    const wp = new THREE.Vector3();
    m.getWorldPosition(wp);
    this.carryAnchor.remove(m);
    this.carried = null;
    m.position.copy(wp);
    return m;
  }

  target(t) {
    const p = { ...STAND };
    const ph = this.phase;
    if (this.mode === "walk") {
      const s = Math.sin(ph);
      const c = Math.cos(ph);
      p.y = 0.86 - 0.035 * Math.abs(s) + 0.01;
      p.torso = 0.07;
      p.hL = 0.48 * s;
      p.hR = -0.48 * s;
      p.kL = 0.08 + 0.75 * Math.max(0, c);
      p.kR = 0.08 + 0.75 * Math.max(0, -c);
      p.aL = this.carried ? 0.95 : -0.42 * s;
      p.aR = this.carried ? 0.95 : 0.42 * s;
      p.eL = p.eR = this.carried ? 0.75 : 0.32;
      p.headP = -0.04;
    } else if (this.mode === "sit") {
      p.y = 0.58;
      p.hL = p.hR = 1.52;
      p.kL = p.kR = 1.5;
      if (this.work) {
        const b = t * 15 + this.seed;
        p.torso = 0.16;
        p.aL = 0.92 + 0.05 * Math.sin(b);
        p.aR = 0.92 + 0.05 * Math.sin(b * 1.13 + 2);
        p.eL = 0.62 + 0.07 * Math.max(0, Math.sin(b * 0.9 + 1));
        p.eR = 0.62 + 0.07 * Math.max(0, Math.sin(b * 1.07 + 3));
        p.sL = p.sR = 0.16;
        p.headP = 0.1 + 0.03 * Math.sin(t * 0.7 + this.seed);
        p.headY = 0.12 * Math.sin(t * 0.23 + this.seed);
      } else {
        p.torso = -0.14;
        p.aL = p.aR = 0.42;
        p.eL = p.eR = 0.95;
        p.sL = p.sR = 0.12;
        const look = Math.sin(t * 0.17 + this.seed) * Math.sin(t * 0.05 + this.seed * 2);
        p.headY = look * 0.7;
        p.headP = -0.05 + 0.04 * Math.sin(t * 0.3 + this.seed);
      }
    } else if (this.mode === "pin") {
      p.aR = 2.55;
      p.eR = 0.25;
      p.sR = 0.12;
      p.headP = -0.32;
      p.torso = -0.04;
    } else if (this.mode === "place") {
      p.torso = 0.32;
      p.aL = p.aR = 1.15;
      p.eL = p.eR = 0.35;
      p.headP = 0.3;
      p.kL = p.kR = 0.2;
      p.hL = p.hR = 0.12;
      p.y = 0.83;
    } else if (this.mode === "tap") {
      p.aL = 0.9;
      p.aR = 0.75 + 0.12 * Math.max(0, Math.sin(t * 7 + this.seed));
      p.eL = 1.25;
      p.eR = 1.3;
      p.headP = 0.3;
    } else {
      p.headY = Math.sin(t * 0.21 + this.seed) * Math.sin(t * 0.07 + this.seed) * 0.6;
      if (this.carried) {
        p.aL = p.aR = 0.95;
        p.eL = p.eR = 0.75;
      }
      p.y = 0.86 + 0.004 * Math.sin(t * 1.6 + this.seed);
    }
    return p;
  }

  apply() {
    const p = this.pose;
    this.body.position.y = p.y;
    this.torsoG.rotation.x = p.torso;
    this.headG.rotation.x = p.headP;
    this.headG.rotation.y = p.headY;
    this.arm.L.sh.rotation.x = -p.aL;
    this.arm.R.sh.rotation.x = -p.aR;
    this.arm.L.sh.rotation.z = -p.sL;
    this.arm.R.sh.rotation.z = p.sR;
    this.arm.L.el.rotation.x = -p.eL;
    this.arm.R.el.rotation.x = -p.eR;
    this.leg.L.hip.rotation.x = -p.hL;
    this.leg.R.hip.rotation.x = -p.hR;
    this.leg.L.knee.rotation.x = p.kL;
    this.leg.R.knee.rotation.x = p.kR;
    this.leg.L.foot.rotation.x = p.kL > 1 ? -p.kL + p.hL - 0.02 : -0.3 * p.kL;
    this.leg.R.foot.rotation.x = p.kR > 1 ? -p.kR + p.hR - 0.02 : -0.3 * p.kR;
  }

  startJob(j) {
    this.job = j;
    j.t = 0;
    if (j.type === "walk") {
      if (this.mode === "sit") {
        this.mode = "stand";
        j.standUp = 0.45;
      }
      this.path = j.path && j.path.length ? j.path.slice() : [{ x: j.to.x, z: j.to.z }];
    } else if (j.type === "sit") {
      this.mode = "sit";
      this.root.position.set(j.at.x, 0, j.at.z);
    } else if (j.type === "pose") this.mode = j.pose;
    else if (j.type === "do") {
      j.fn?.(this);
      this.job = null;
    }
  }

  update(dt, t) {
    this.t = t;
    if (!this.job && this.jobs.length) this.startJob(this.jobs.shift());
    const j = this.job;
    if (j) {
      j.t += dt;
      if (j.type === "walk") {
        if (j.standUp > 0) j.standUp -= dt;
        else this.walk(dt, j);
      } else if (j.type === "pose") {
        if (j.mid && !j.midDone && j.t > j.dur * 0.55) {
          j.midDone = true;
          j.mid(this);
        }
        if (j.t >= j.dur) {
          this.mode = j.after || "stand";
          this.job = null;
        }
      } else if (j.type === "sit") {
        this.turnTo(j.at.ry, dt, 8);
        if (j.t > 0.4) this.job = null;
      } else if (j.type === "wait") {
        if (j.t >= j.dur) this.job = null;
      }
    }
    if (this.mode === "walk" || (j && j.type === "walk" && !(j.standUp > 0))) this.phase += dt * this.speed * 5.4;
    const tgt = this.target(t);
    const k = 1 - Math.exp(-dt * (this.mode === "walk" ? 16 : 7));
    for (const key of POSE_KEYS) this.pose[key] += (tgt[key] - this.pose[key]) * k;
    this.apply();
    if (this.popT < 1) {
      this.popT = Math.min(1, this.popT + dt * 2.2);
      const e = this.pop > 0 ? 1 - Math.pow(1 - this.popT, 3) : 1 - this.popT;
      this.root.scale.setScalar(this.scale * Math.max(0.0001, this.pop > 0 ? e * (1 + 0.12 * Math.sin(this.popT * Math.PI)) : e));
      if (this.pop <= 0 && this.popT >= 1) this.root.visible = this.blob.visible = false;
    }
    this.blob.position.x = this.root.position.x;
    this.blob.position.z = this.root.position.z;
    const sc = this.scale * (this.mode === "sit" ? 1.1 : 1);
    this.blob.scale.set(sc, sc, sc);
  }

  appear(on) {
    this.pop = on ? 1 : 0;
    this.popT = 0;
    if (on) this.root.visible = this.blob.visible = true;
  }

  turnTo(ry, dt, rate = 7) {
    let d = ry - this.root.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.root.rotation.y += d * Math.min(1, dt * rate);
    return Math.abs(d);
  }

  walk(dt, j) {
    this.mode = "walk";
    const p = this.root.position;
    const next = this.path[0];
    if (!next) {
      const off = this.turnTo(j.to.ry ?? this.root.rotation.y, dt, 9);
      if (off < 0.05) {
        this.mode = "stand";
        this.job = null;
        j.done?.(this);
      }
      return;
    }
    const dx = next.x - p.x;
    const dz = next.z - p.z;
    const d = Math.hypot(dx, dz);
    const step = this.speed * this.scale * dt;
    const heading = Math.atan2(dx, dz);
    const off = this.turnTo(heading, dt, 10);
    const go = off > 1.2 ? step * 0.25 : step;
    if (d <= go) {
      p.x = next.x;
      p.z = next.z;
      this.path.shift();
    } else {
      p.x += (dx / d) * go;
      p.z += (dz / d) * go;
    }
    const before = Math.floor((this.phase - dt * this.speed * 5.4) / Math.PI);
    if (Math.floor(this.phase / Math.PI) !== before) this.onStep?.(this);
  }
}

export class Grid {
  constructor(obstacles, x0 = -22.6, z0 = -14.6, x1 = 30.4, z1 = 13.6, cell = 0.4, pad = 0.32) {
    this.x0 = x0;
    this.z0 = z0;
    this.cell = cell;
    this.w = Math.ceil((x1 - x0) / cell);
    this.h = Math.ceil((z1 - z0) / cell);
    this.block = new Uint8Array(this.w * this.h);
    this.pad = pad;
    for (const o of obstacles) this.mark(o, 1);
  }
  mark(o, v) {
    const [a, b, c, d] = o;
    const i0 = Math.max(0, Math.floor((a - this.pad - this.x0) / this.cell));
    const i1 = Math.min(this.w - 1, Math.floor((c + this.pad - this.x0) / this.cell));
    const j0 = Math.max(0, Math.floor((b - this.pad - this.z0) / this.cell));
    const j1 = Math.min(this.h - 1, Math.floor((d + this.pad - this.z0) / this.cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.block[j * this.w + i] = v;
  }
  idx(x, z) {
    const i = Math.min(this.w - 1, Math.max(0, Math.floor((x - this.x0) / this.cell)));
    const j = Math.min(this.h - 1, Math.max(0, Math.floor((z - this.z0) / this.cell)));
    return [i, j];
  }
  free(i, j) {
    return i >= 0 && j >= 0 && i < this.w && j < this.h && !this.block[j * this.w + i];
  }
  nearestFree(i, j) {
    if (this.free(i, j)) return [i, j];
    for (let r = 1; r < 12; r++)
      for (let dj = -r; dj <= r; dj++)
        for (let di = -r; di <= r; di++) if (Math.max(Math.abs(di), Math.abs(dj)) === r && this.free(i + di, j + dj)) return [i + di, j + dj];
    return [i, j];
  }
  center(i, j) {
    return { x: this.x0 + (i + 0.5) * this.cell, z: this.z0 + (j + 0.5) * this.cell };
  }
  path(from, to) {
    const [si, sj] = this.nearestFree(...this.idx(from.x, from.z));
    const [ti, tj] = this.nearestFree(...this.idx(to.x, to.z));
    const W = this.w;
    const N = W * this.h;
    const g = new Float32Array(N).fill(Infinity);
    const came = new Int32Array(N).fill(-1);
    const closed = new Uint8Array(N);
    const heap = [];
    const push = (n, f) => {
      heap.push([f, n]);
      let k = heap.length - 1;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heap[p][0] <= heap[k][0]) break;
        [heap[p], heap[k]] = [heap[k], heap[p]];
        k = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1;
          const r = l + 1;
          let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]];
          k = m;
        }
      }
      return top;
    };
    const s = sj * W + si;
    const goal = tj * W + ti;
    const hfn = (i, j) => {
      const dx = Math.abs(i - ti);
      const dz = Math.abs(j - tj);
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    g[s] = 0;
    push(s, hfn(si, sj));
    const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    let found = false;
    let guard = 0;
    while (heap.length && guard++ < 40000) {
      const [, n] = pop();
      if (closed[n]) continue;
      if (n === goal) {
        found = true;
        break;
      }
      closed[n] = 1;
      const i = n % W;
      const j = (n / W) | 0;
      for (const [di, dj, c] of D) {
        const ni = i + di;
        const nj = j + dj;
        if (!this.free(ni, nj)) continue;
        if (di && dj && (!this.free(i + di, j) || !this.free(i, j + dj))) continue;
        const m = nj * W + ni;
        const ng = g[n] + c;
        if (ng < g[m]) {
          g[m] = ng;
          came[m] = n;
          push(m, ng + hfn(ni, nj));
        }
      }
    }
    if (!found) return [{ x: to.x, z: to.z }];
    const cells = [];
    for (let n = goal; n !== -1; n = came[n]) cells.push(n);
    cells.reverse();
    const pts = cells.map((n) => this.center(n % W, (n / W) | 0));
    const out = [];
    let a = { x: from.x, z: from.z };
    let k = 0;
    while (k < pts.length) {
      let far = k;
      for (let m = pts.length - 1; m > k; m--)
        if (this.clear(a, pts[m])) {
          far = m;
          break;
        }
      out.push(pts[far]);
      a = pts[far];
      k = far + 1;
    }
    out.push({ x: to.x, z: to.z });
    return out;
  }
  clear(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.ceil(d / (this.cell * 0.5));
    for (let s = 1; s < n; s++) {
      const x = a.x + ((b.x - a.x) * s) / n;
      const z = a.z + ((b.z - a.z) * s) / n;
      const [i, j] = this.idx(x, z);
      if (!this.free(i, j)) return false;
    }
    return true;
  }
}
