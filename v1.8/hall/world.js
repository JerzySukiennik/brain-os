// Gzowo Labs hall world: floor plan, merged static props, painted floor, wall boards, library, server racks, belts, stations, dock and truck, built procedurally and recoloured per theme.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const PAL = {
  grafit: {
    bg: "#0b0b0c", floor: "#313135", floorVar: "#36363a", joint: "#202022", rug: "#36363b", line: "rgba(236,236,240,.42)", lineHard: "rgba(236,236,240,.7)", apron: "#19191b", apronLine: "rgba(236,236,240,.28)",
    wall: "#232326", wallLow: "#2b2b2f", column: "#18181b", window: "#1a2230", deskTop: "#d2cdc3", deskLeg: "#2c2c30", chair: "#3c3c43", seat: "#47474f", shelf: "#3a332c", rack: "#121214", rackFace: "#1b1b1e",
    beltFrame: "#44474d", beltTop: "#141416", metal: "#5d6168", station: "#4a4b51", stationTop: "#5a5b62", cabinet: "#3d3d43", wood: "#6b5440", paper: "#efebe3", screenOff: "#0c0c0e",
    text: "#ececef", textDim: "rgba(236,236,239,.5)", board: "#141416", boardLine: "rgba(255,255,255,.08)", ink: "#ececef", inkDim: "rgba(236,236,239,.55)", bulb: "#ffd7a3", truck: "#d9d7d2", truckDark: "#26262a", grass: "#1d2a1f",
    hemiSky: "#d3dbea", hemiGround: "#2e2e33", hemi: 1.5, sun: "#e6ecf7", sunI: 1.8, lamp: "#ffd6a8", lampI: 0.3, exposure: 1.1,
  },
  kreda: {
    bg: "#f3f2ee", floor: "#d6d3ca", floorVar: "#cfccc2", joint: "#bfbbb1", rug: "#c8c4b9", line: "rgba(30,30,34,.38)", lineHard: "rgba(30,30,34,.62)", apron: "#a5a39d", apronLine: "rgba(255,255,255,.7)",
    wall: "#ebe8e1", wallLow: "#dfdbd2", column: "#bcb7ad", window: "#cfe0ef", deskTop: "#f5f3ee", deskLeg: "#3a3a40", chair: "#5b5b63", seat: "#6a6a73", shelf: "#b49c7e", rack: "#2a2a2f", rackFace: "#34343a",
    beltFrame: "#8d9198", beltTop: "#3a3c41", metal: "#9da3ab", station: "#cdcac2", stationTop: "#dedbd4", cabinet: "#c9c5bc", wood: "#a88a68", paper: "#ffffff", screenOff: "#18181b",
    text: "#18181b", textDim: "rgba(24,24,27,.5)", board: "#fbfaf7", boardLine: "rgba(0,0,0,.07)", ink: "#151517", inkDim: "rgba(21,21,23,.52)", bulb: "#fff4e2", truck: "#f2f1ed", truckDark: "#2e2e33", grass: "#a9b89a",
    hemiSky: "#ffffff", hemiGround: "#bdb8ad", hemi: 1.35, sun: "#fff3e0", sunI: 2.1, lamp: "#ffe2bd", lampI: 0, exposure: 1,
  },
};

export const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", system-ui, sans-serif';
export const BOUNDS = { x0: -22, x1: 22, z0: -14, z1: 13, ax1: 30 };
export const DESK_Z = -6.6;
export const CHAIR_Z = -5.45;
export const DESKS = {
  mausbot: { x: -17, w: 2.2, slots: 1, dynamic: true },
  houston: { x: -10, w: 2.4, slots: 1 },
  claude: { x: -2, w: 3.8, slots: 4 },
  codex: { x: 6, w: 3, slots: 3 },
  otto: { x: 12.4, w: 2.2, slots: 1, dynamic: true },
};
export const BELTS = {
  req: { x0: -19, x1: 10.6, z: -1.7, w: 0.86 },
  proj: { x0: -13, x1: 23.1, z: 3.6, w: 1.0 },
  reel: { x0: -13, x1: 18.6, z: 9.3, w: 1.0 },
};
export const PROJ_ST = [
  { id: "pomysl", name: "Pomysł", x: -10.5 },
  { id: "budowa", name: "Budowa", x: -3.6 },
  { id: "test", name: "Test", x: 3.2 },
  { id: "deploy", name: "Deploy", x: 10 },
  { id: "live", name: "W sieci", x: 17.2 },
];
export const REEL_ST = [
  { id: "pomysl", name: "01 Pomysł", x: -10.5 },
  { id: "material", name: "02 Materiał", x: -5.6 },
  { id: "montaz", name: "03 Montaż", x: -0.7 },
  { id: "review", name: "04 Twój review", x: 4.3 },
  { id: "odbior", name: "05 Odbiór", x: 9.3 },
  { id: "publikacja", name: "06 Publikacja", x: 14.4 },
];
export const SPOTS = {
  calendar: { x: -11, z: -12.55, ry: Math.PI },
  shipped: { x: 0, z: -12.55, ry: Math.PI },
  shelf: { x: 7, z: -12.45, ry: Math.PI },
  outbox: { x: 17.15, z: -0.35, ry: Math.PI / 2 },
  mailbox: { x: 16.6, z: -2.05, ry: Math.PI },
  dock: { x: 20.6, z: 2.45, ry: 0 },
  servers: { x: 18.4, z: -4.4, ry: Math.PI },
  library: { x: -20.55, z: -6, ry: -Math.PI / 2 },
  gotowe: { x: 12.2, z: -0.7, ry: Math.PI },
  linkHome: { x: 15.6, z: -0.9, ry: -Math.PI / 2 },
};
export const LIB = { x: -21.62, z0: -13.2, z1: -1.4, shelves: 6, y0: 0.14, gap: 0.37 };

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpC = new THREE.Color();

class Kit {
  constructor() {
    this.parts = [];
  }
  add(geo, x, y, z, color, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    tmpE.set(rx, ry, rz);
    tmpQ.setFromEuler(tmpE);
    tmpM.compose(new THREE.Vector3(x, y, z), tmpQ, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(tmpM);
    tmpC.set(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }
  box(w, h, d, x, y, z, color, ry = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, color, 0, ry, 0);
  }
  rbox(w, h, d, x, y, z, color, ry = 0) {
    return this.box(w, h, d, x, y, z, color, ry);
  }
  cyl(r, h, x, y, z, color, seg = 14, rb = r) {
    return this.add(new THREE.CylinderGeometry(r, rb, h, seg), x, y + h / 2, z, color);
  }
  cylX(r, len, x, y, z, color, seg = 12) {
    return this.add(new THREE.CylinderGeometry(r, r, len, seg), x, y, z, color, 0, 0, Math.PI / 2);
  }
  cylZ(r, len, x, y, z, color, seg = 12) {
    return this.add(new THREE.CylinderGeometry(r, r, len, seg), x, y, z, color, Math.PI / 2, 0, 0);
  }
  sphere(r, x, y, z, color, seg = 14) {
    return this.add(new THREE.SphereGeometry(r, seg, Math.max(8, seg >> 1)), x, y, z, color);
  }
  build(mat) {
    const parts = this.parts.map((g) => {
      for (const k of Object.keys(g.attributes)) if (!["position", "normal", "color"].includes(k)) g.deleteAttribute(k);
      return g;
    });
    const geo = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    return m;
  }
}

export function canvasTex(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { canvas, ctx, tex };
}

export function ellipsize(ctx, text, max) {
  let s = String(text ?? "");
  if (ctx.measureText(s).width <= max) return s;
  while (s.length > 1 && ctx.measureText(s + "…").width > max) s = s.slice(0, -1);
  return s + "…";
}

export function wrap(ctx, text, max, lines) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const out = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (ctx.measureText(t).width <= max) cur = t;
    else {
      if (cur) out.push(cur);
      cur = w;
      if (out.length === lines) break;
    }
  }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && words.join(" ").length > out.join(" ").length) out[lines - 1] = ellipsize(ctx, out[lines - 1] + "…", max);
  return out.slice(0, lines);
}

function plane(w, h, tex, basic = false) {
  const mat = basic ? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }) : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.receiveShadow = !basic;
  return m;
}

export class World {
  constructor(scene, theme) {
    this.scene = scene;
    this.theme = theme;
    this.pal = PAL[theme];
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, metalness: 0 });
    this.root = new THREE.Group();
    scene.add(this.root);
    this.labels = [];
    this.picks = [];
    this.obstacles = [];
    this.dynamicDesks = {};
    this.beltTex = null;
    this.belts = [];
    this.loadLogo();
    this.buildStatic();
    this.buildBelts();
    this.buildLibrary();
    this.buildLeds();
    this.buildBoards();
    this.buildSigns();
    this.buildMoving();
    this.buildObstacles();
  }

  loadLogo() {
    this.logoImg = new Image();
    this.logoImg.onload = () => this.paintLogo();
    this.logoImg.src = new URL("./logo.svg", import.meta.url).href;
  }

  buildStatic() {
    for (const m of [this.wallBack, this.wallLeft]) {
      if (!m) continue;
      this.root.remove(m);
      m.geometry.dispose();
    }
    if (this.lampMesh) {
      this.root.remove(this.lampMesh);
      this.lampMesh.geometry.dispose();
    }
    if (this.static) {
      this.root.remove(this.static);
      this.static.geometry.dispose();
    }
    const p = this.pal;
    const k = new Kit();
    const kb = new Kit();
    const kw = new Kit();
    k.box(52.4, 0.3, 27.8, 4, -0.3, -0.5, p.floor);
    kb.box(44.4, 7.2, 0.4, 0, 0, -14.2, p.wall);
    kw.box(0.4, 7.2, 27.8, -22.2, 0, -0.5, p.wall);
    kb.box(44.4, 0.22, 0.12, 0, 7.2, -14.04, p.column);
    kw.box(0.12, 0.22, 27.8, -22.04, 7.2, -0.5, p.column);
    for (let z = -13; z <= 12; z += 2.5) kw.box(0.06, 2.6, 2.1, -21.98, 3.7, z + 0.05, p.window);
    for (const z of [-13.95, 1.05, 6.05, 11.05]) kw.box(0.36, 7.2, 0.36, -21.82, 0, z, p.column);
    for (const x of [-4.4, 3.95, 10.2, 14.6, 21.8]) kb.box(0.36, 7.2, 0.36, x, 0, -13.82, p.column);
    k.box(0.3, 0.5, 9.9, 22.15, 0, -8.85, p.wallLow);
    k.box(0.3, 0.5, 2.0, 22.15, 0, 0.1, p.wallLow);
    k.box(0.3, 0.5, 8.3, 22.15, 0, 9.15, p.wallLow);
    k.box(44.6, 0.32, 0.3, 0, 0, 13.25, p.wallLow);
    for (const [id, d] of Object.entries(DESKS)) if (!d.dynamic) this.desk(k, d.x, d.w, id);
    this.buildShelvesFrames(k);
    this.buildServers(k);
    this.buildMailroom(k);
    this.buildStations(k);
    this.buildDockArea(k);
    this.buildWallClock(kb);
    this.static = k.build(this.mat);
    this.root.add(this.static);
    this.wallBack = kb.build(this.mat);
    this.wallLeft = kw.build(this.mat);
    this.root.add(this.wallBack, this.wallLeft);
    const kl = new Kit();
    this.buildLamps(kl);
    this.lampMesh = kl.build(this.mat);
    this.lampMesh.castShadow = false;
    this.root.add(this.lampMesh);
  }

  desk(k, x, w, id, y0 = 0) {
    const p = this.pal;
    k.box(w, 0.05, 1.05, x, y0 + 0.72, DESK_Z, p.deskTop);
    k.box(0.06, 0.72, 0.95, x - w / 2 + 0.06, y0, DESK_Z, p.deskLeg);
    k.box(0.06, 0.72, 0.95, x + w / 2 - 0.06, y0, DESK_Z, p.deskLeg);
    k.box(w - 0.14, 0.4, 0.03, x, y0 + 0.3, DESK_Z - 0.4, p.deskLeg);
    k.box(0.5, 0.025, 0.17, x, y0 + 0.77, DESK_Z + 0.36, p.deskLeg);
    k.cyl(0.045, 0.1, x + w / 2 - 0.35, y0 + 0.77, DESK_Z + 0.15, id === "claude" ? "#d97757" : id === "codex" ? "#f2f2f2" : "#e9e5de");
    k.box(0.36, 0.05, 0.26, x - w / 2 + 0.32, y0 + 0.77, DESK_Z + 0.05, p.paper);
    k.box(0.36, 0.08, 0.02, x - w / 2 + 0.32, y0 + 0.77, DESK_Z - 0.08, p.deskLeg);
    this.chair(k, x, CHAIR_Z, y0);
  }

  chair(k, x, z, y0 = 0) {
    const p = this.pal;
    k.cyl(0.3, 0.04, x, y0 + 0.04, z, p.deskLeg, 10);
    k.cyl(0.03, 0.4, x, y0 + 0.06, z, p.metal, 8);
    k.box(0.52, 0.08, 0.5, x, y0 + 0.45, z, p.seat);
    k.box(0.5, 0.56, 0.07, x, y0 + 0.62, z + 0.26, p.chair);
  }

  buildShelvesFrames(k) {
    const p = this.pal;
    const units = 5;
    const len = (LIB.z1 - LIB.z0) / units;
    for (let u = 0; u <= units; u++) k.box(0.42, 2.42, 0.05, LIB.x + 0.04, 0, LIB.z0 + u * len, p.shelf);
    for (let s = 0; s <= LIB.shelves; s++) k.box(0.42, 0.035, LIB.z1 - LIB.z0, LIB.x + 0.04, LIB.y0 - 0.035 + s * LIB.gap, (LIB.z0 + LIB.z1) / 2, p.shelf);
    k.box(0.04, 2.42, LIB.z1 - LIB.z0, LIB.x - 0.19, 0, (LIB.z0 + LIB.z1) / 2, p.shelf);
    k.box(0.7, 0.42, 0.7, -19.6, 0, -12.6, p.seat);
    k.box(0.7, 0.5, 0.14, -19.6, 0.42, -12.95, p.chair);
    k.cyl(0.015, 1.5, -18.95, 0, -13.1, p.metal, 6);
    k.cyl(0.12, 0.18, -18.95, 1.48, -13.1, p.paper, 12, 0.18);
    k.box(4.6, 0.04, 0.7, 7, 0, -13.6, p.shelf);
    for (let s = 0; s < 4; s++) k.box(4.8, 0.035, 0.66, 7, 0.4 + s * 0.5, -13.6, p.shelf);
    for (const dx of [-2.38, 0, 2.38]) k.box(0.05, 2.0, 0.66, 7 + dx, 0, -13.6, p.shelf);
  }

  buildServers(k) {
    const p = this.pal;
    this.racks = [
      { id: "mac", name: "MacBook Pro", x: 16.3, z: -13.1, ry: 0 },
      { id: "petite", name: "MacPetite", x: 17.8, z: -13.1, ry: 0 },
      { id: "hp", name: "Laptop HP", x: 19.3, z: -13.1, ry: 0 },
      { id: "kaggle", name: "Kaggle GPU", x: 21.05, z: -9.6, ry: -Math.PI / 2 },
    ];
    for (const r of this.racks) {
      const along = r.ry === 0;
      k.box(along ? 1.2 : 0.9, 2.3, along ? 0.9 : 1.2, r.x, 0, r.z, p.rack);
      k.box(along ? 1.08 : 0.04, 2.12, along ? 0.04 : 1.08, r.x + (along ? 0 : -0.46), 0.09, r.z + (along ? 0.46 : 0), p.rackFace);
      for (let i = 0; i < 7; i++) k.box(along ? 0.98 : 0.03, 0.03, along ? 0.03 : 0.98, r.x + (along ? 0 : -0.485), 0.3 + i * 0.28, r.z + (along ? 0.485 : 0), p.rack);
    }
    k.box(0.9, 2.3, 1.2, 21.05, 0, -7.6, p.rack);
    k.box(0.04, 2.12, 1.08, 20.59, 0.09, -7.6, p.rackFace);
    k.box(6.4, 0.06, 0.18, 18.3, 2.42, -12.9, p.metal);
    k.cylX(0.06, 6.2, 18.3, 2.5, -12.75, p.metal);
  }

  buildMailroom(k) {
    const p = this.pal;
    k.box(3.2, 1.9, 0.5, 16.6, 0, -2.95, p.cabinet);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) k.box(0.44, 0.34, 0.06, 15.35 + c * 0.5, 0.22 + r * 0.42, -2.68, p.rackFace);
    k.box(0.7, 1.05, 0.7, 18.3, 0, -0.35, p.metal);
    k.box(0.5, 0.06, 0.4, 18.3, 1.05, -0.35, p.rackFace);
    k.box(1.4, 0.75, 0.7, 15.2, 0, 0.55, p.wood);
  }

  buildStations(k) {
    const p = this.pal;
    const arch = (x, z, w = 1.6, h = 2.2) => {
      k.box(0.12, h, 0.12, x - w / 2, 0, z, p.station);
      k.box(0.12, h, 0.12, x + w / 2, 0, z, p.station);
      k.box(w + 0.12, 0.14, 0.14, x, h, z, p.stationTop);
    };
    for (const s of PROJ_ST.slice(0, 4)) arch(s.x, BELTS.proj.z, 1.7);
    k.box(1.4, 1.1, 0.06, PROJ_ST[0].x, 0.9, BELTS.proj.z - 1.05, p.paper);
    k.box(0.06, 0.9, 0.06, PROJ_ST[0].x - 0.5, 0, BELTS.proj.z - 1.05, p.station);
    k.box(0.06, 0.9, 0.06, PROJ_ST[0].x + 0.5, 0, BELTS.proj.z - 1.05, p.station);
    k.box(1.8, 0.85, 0.7, PROJ_ST[1].x, 0, BELTS.proj.z - 1.05, p.wood);
    k.box(0.5, 0.12, 0.25, PROJ_ST[1].x - 0.4, 0.85, BELTS.proj.z - 1.05, p.metal);
    k.box(1.7, 0.18, 0.9, PROJ_ST[2].x, 1.35, BELTS.proj.z, p.station);
    k.box(1.4, 0.85, 0.7, PROJ_ST[3].x, 0, BELTS.proj.z - 1.05, p.station);
    k.cylZ(0.12, 0.16, PROJ_ST[3].x + 0.35, 0.95, BELTS.proj.z - 1.05, p.paper);
    for (const s of REEL_ST) arch(s.x, BELTS.reel.z, 1.7, 2.0);
    k.box(1.0, 1.05, 0.55, REEL_ST[0].x, 0, BELTS.reel.z - 1.0, p.station);
    k.box(0.9, 0.06, 0.5, REEL_ST[0].x, 1.05, BELTS.reel.z - 1.0, p.stationTop);
    k.box(1.9, 1.6, 0.5, REEL_ST[1].x, 0, BELTS.reel.z - 1.05, p.shelf);
    for (let i = 0; i < 4; i++) k.cyl(0.16, 0.05, REEL_ST[1].x - 0.6 + i * 0.4, 1.6, BELTS.reel.z - 1.05, p.metal, 14);
    k.box(2.2, 0.05, 0.9, REEL_ST[2].x, 0.72, BELTS.reel.z + 1.6, p.deskTop);
    k.box(0.06, 0.72, 0.8, REEL_ST[2].x - 1.04, 0, BELTS.reel.z + 1.6, p.deskLeg);
    k.box(0.06, 0.72, 0.8, REEL_ST[2].x + 1.04, 0, BELTS.reel.z + 1.6, p.deskLeg);
    k.box(1.6, 0.95, 0.06, REEL_ST[2].x, 0.95, BELTS.reel.z + 1.3, p.rack);
    k.box(0.08, 0.2, 0.08, REEL_ST[2].x, 0.77, BELTS.reel.z + 1.33, p.rack);
    this.chair(k, REEL_ST[2].x, BELTS.reel.z + 2.45);
    k.box(1.9, 1.15, 0.08, REEL_ST[3].x, 0.75, BELTS.reel.z + 1.45, p.rack);
    k.box(0.5, 0.75, 0.3, REEL_ST[3].x, 0, BELTS.reel.z + 1.45, p.rack);
    k.box(1.1, 0.42, 0.95, REEL_ST[3].x, 0, BELTS.reel.z + 2.85, p.seat);
    k.box(1.1, 0.6, 0.22, REEL_ST[3].x, 0.42, BELTS.reel.z + 3.22, p.chair);
    k.box(0.22, 0.3, 0.95, REEL_ST[3].x - 0.55, 0.42, BELTS.reel.z + 2.85, p.chair);
    k.box(0.22, 0.3, 0.95, REEL_ST[3].x + 0.55, 0.42, BELTS.reel.z + 2.85, p.chair);
    k.box(1.3, 0.85, 0.7, REEL_ST[4].x, 0, BELTS.reel.z - 1.05, p.station);
    k.box(0.22, 0.2, 0.22, REEL_ST[4].x + 0.35, 0.85, BELTS.reel.z - 1.05, p.rack);
    k.box(1.6, 1.6, 0.08, REEL_ST[5].x, 0.4, BELTS.reel.z - 1.1, p.board);
    k.box(0.08, 0.4, 0.08, REEL_ST[5].x - 0.6, 0, BELTS.reel.z - 1.1, p.station);
    k.box(0.08, 0.4, 0.08, REEL_ST[5].x + 0.6, 0, BELTS.reel.z - 1.1, p.station);
    k.box(1.8, 0.55, 0.9, BELTS.req.x0 - 0.75, 0, BELTS.req.z, p.station);
    k.box(1.6, 0.9, 0.8, BELTS.req.x0 - 0.75, 0.55, BELTS.req.z, p.stationTop);
    k.box(2.6, 0.05, 1.1, SPOTS.gotowe.x, 0.0, BELTS.req.z, p.shelf);
    k.box(2.6, 0.04, 1.1, SPOTS.gotowe.x, 0.5, BELTS.req.z, p.shelf);
    for (const dx of [-1.28, 1.28]) k.box(0.05, 1.0, 1.1, SPOTS.gotowe.x + dx, 0, BELTS.req.z, p.shelf);
  }

  buildDockArea(k) {
    const p = this.pal;
    k.box(8.6, 0.01, 15.6, 26.6, 0, 5.3, p.apron);
    for (let z = -1.5; z <= 12.5; z += 3.5) k.box(4.2, 0.01, 0.1, 27.8, 0, z, p.metal);
    k.box(1.3, 0.5, 2.4, 22.45, 0, 3.6, p.station);
  }

  buildLamps(k) {
    const p = this.pal;
    this.lampSpots = [];
    const lamp = (x, z, y = 3.9) => {
      k.cyl(0.008, 3.4, x, y + 0.28, z, p.metal, 4);
      k.cyl(0.08, 0.28, x, y, z, p.column, 14, 0.34);
      this.lampSpots.push([x, y, z]);
    };
    for (const d of Object.values(DESKS)) if (!d.dynamic) lamp(d.x, DESK_Z + 0.35);
    lamp(-6, 6.4);
    lamp(4, 6.4);
    lamp(13.5, 6.4);
    lamp(18.4, -10.4);
    lamp(-20, -7);
  }

  buildWallClock(k) {
    const p = this.pal;
    k.cylZ(0.62, 0.08, 12.4, 4.4, -13.96, p.board, 32);
    k.cylZ(0.66, 0.05, 12.4, 4.4, -13.99, p.column, 32);
  }

  buildBelts() {
    const p = this.pal;
    if (!this.beltTex) {
      const { canvas, ctx, tex } = canvasTex(64, 64);
      this.beltCanvas = { canvas, ctx };
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      this.beltTex = tex;
      this.beltMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 });
      const frame = new Kit();
      for (const b of Object.values(BELTS)) {
        const len = b.x1 - b.x0;
        const cx = (b.x0 + b.x1) / 2;
        frame.box(len, 0.12, 0.08, cx, 0.58, b.z - b.w / 2 - 0.04, "#ffffff");
        frame.box(len, 0.12, 0.08, cx, 0.58, b.z + b.w / 2 + 0.04, "#ffffff");
        for (let x = b.x0 + 0.4; x < b.x1; x += 2.2) {
          frame.box(0.08, 0.6, 0.08, x, 0, b.z - b.w / 2, "#ffffff");
          frame.box(0.08, 0.6, 0.08, x, 0, b.z + b.w / 2, "#ffffff");
        }
        const top = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, b.w), this.beltMat);
        top.position.set(cx, 0.64, b.z);
        top.receiveShadow = true;
        top.geometry.attributes.uv.array.forEach((v, i, a) => {
          if (i % 2 === 0) a[i] = v * len * 1.6;
        });
        this.root.add(top);
        this.belts.push(top);
      }
      this.beltFrameMat = new THREE.MeshStandardMaterial({ color: p.beltFrame, roughness: 0.6, metalness: 0.2 });
      this.beltFrame = frame.build(this.beltFrameMat);
      this.root.add(this.beltFrame);
    }
    this.beltFrameMat.color.set(p.beltFrame);
    const { ctx } = this.beltCanvas;
    ctx.fillStyle = p.beltTop;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "rgba(255,255,255,.07)";
    ctx.fillRect(0, 0, 6, 64);
    this.beltTex.needsUpdate = true;
  }

  buildLibrary() {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
    this.books = new THREE.InstancedMesh(geo, mat, 520);
    this.books.castShadow = true;
    this.books.receiveShadow = true;
    this.books.count = 0;
    this.bookFiles = [];
    this.root.add(this.books);
  }

  setBooks(files, lessons) {
    const cat = (p) => (p === "CLAUDE.md" || p.startsWith("rules/") ? 0 : p.startsWith("brain/projekty/dziennik/") ? 3 : p.startsWith("brain/projekty/") ? 2 : p.startsWith("brain/") ? 1 : p.startsWith("skills/") ? 4 : 5);
    const COLORS = [["#f4f2ee", "#1d1d20"], ["#8c8f96", "#6c7078", "#a3a6ac"], ["#3f6fb5", "#c4703f", "#4e9a6a", "#b5a03f", "#7d5fb2", "#3f9ba5", "#b55f7d", "#6f8f3f"], ["#4a3f36", "#3b4450", "#41493d"], ["#2f2f35", "#55555e"], ["#777"]];
    const list = [...(files || [])].sort((a, b) => cat(a.path) - cat(b.path) || a.path.localeCompare(b.path));
    const lessonBooks = (lessons || []).filter((l) => l.status === "applied" || l.status === "new").slice(0, 24);
    const all = [...list.map((f) => ({ kind: "file", f, c: cat(f.path) })), ...lessonBooks.map((l) => ({ kind: "lesson", f: l, c: 6 }))];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const v = new THREE.Vector3();
    const col = new THREE.Color();
    const usable = LIB.z1 - LIB.z0 - 0.1;
    let shelf = 0;
    let z = LIB.z0 + 0.06;
    let prevCat = all[0]?.c;
    this.bookFiles = [];
    this.bookPos = [];
    const hash = (str) => [...str].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
    let i = 0;
    for (const b of all) {
      if (b.c !== prevCat) {
        z += 0.22;
        prevCat = b.c;
      }
      const size = b.kind === "file" ? b.f.size || 2000 : 1500;
      const th = Math.min(0.11, 0.028 + Math.log10(Math.max(300, size)) * 0.012);
      if (z + th > LIB.z0 + usable) {
        shelf++;
        z = LIB.z0 + 0.06;
        if (shelf >= LIB.shelves) break;
      }
      const hgt = 0.24 + (hash(b.kind === "file" ? b.f.path : b.f.id) % 7) * 0.012;
      const depth = 0.26 + (hash(String(size)) % 4) * 0.012;
      const lean = 0;
      v.set(LIB.x + 0.04, LIB.y0 + shelf * LIB.gap, z + th / 2);
      q.setFromEuler(new THREE.Euler(lean, 0, 0));
      s.set(depth, hgt, th * 0.94);
      m.compose(v, q, s);
      this.books.setMatrixAt(i, m);
      const pal = b.kind === "lesson" ? ["#30d158"] : COLORS[b.c];
      col.set(b.kind === "lesson" ? (this.theme === "kreda" ? "#1d9a46" : "#30d158") : pal[hash(b.kind === "file" ? b.f.path.split("/").slice(0, 3).join("/") : "l") % pal.length]);
      this.books.setColorAt(i, col);
      this.bookFiles.push(b);
      this.bookPos.push({ z: z + th / 2, y: LIB.y0 + shelf * LIB.gap + hgt / 2 });
      z += th;
      i++;
    }
    this.books.count = i;
    this.books.instanceMatrix.needsUpdate = true;
    if (this.books.instanceColor) this.books.instanceColor.needsUpdate = true;
    this.books.computeBoundingSphere();
    this.books.computeBoundingBox?.();
  }

  buildLeds() {
    const geo = new THREE.BoxGeometry(0.05, 0.025, 0.02);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.leds = new THREE.InstancedMesh(geo, mat, 4 * 7 * 6);
    this.ledMeta = [];
    const m = new THREE.Matrix4();
    let i = 0;
    for (const r of this.racks) {
      const along = r.ry === 0;
      for (let row = 0; row < 7; row++)
        for (let c = 0; c < 6; c++) {
          const off = -0.4 + c * 0.07;
          const x = r.x + (along ? off : -0.49);
          const z = r.z + (along ? 0.49 : off);
          m.makeRotationY(along ? 0 : Math.PI / 2);
          m.setPosition(x, 0.42 + row * 0.28, z);
          this.leds.setMatrixAt(i, m);
          this.leds.setColorAt(i, new THREE.Color("#222"));
          this.ledMeta.push({ rack: r.id, row, c, seed: Math.random() * 10 });
          i++;
        }
    }
    this.leds.count = i;
    this.root.add(this.leds);
    const fanGeo = new THREE.BoxGeometry(0.02, 0.36, 0.06);
    const fanMat = new THREE.MeshStandardMaterial({ color: "#77787d", roughness: 0.6 });
    this.fans = [];
    for (let f = 0; f < 3; f++) {
      const g = new THREE.Group();
      for (let b = 0; b < 4; b++) {
        const blade = new THREE.Mesh(fanGeo, fanMat);
        blade.rotation.x = (b * Math.PI) / 4;
        g.add(blade);
      }
      g.position.set(20.57, 0.6 + f * 0.6, -9.6);
      this.root.add(g);
      this.fans.push(g);
    }
  }

  setLeds(states, t) {
    const col = new THREE.Color();
    const on = this.theme === "kreda" ? "#1d9a46" : "#30d158";
    for (let i = 0; i < this.ledMeta.length; i++) {
      const L = this.ledMeta[i];
      const s = states[L.rack] || { on: false };
      let c = "#1f1f22";
      if (s.err && L.c === 0 && L.row === 6) c = this.theme === "kreda" ? "#d70015" : "#ff453a";
      else if (s.on) {
        const busy = s.load || 0.2;
        const blink = Math.sin(t * (2 + L.seed) + L.seed * 7) > 1 - busy * 1.4;
        c = L.c === 0 ? on : blink ? on : "#26302a";
      }
      this.leds.setColorAt(i, col.set(c));
    }
    this.leds.instanceColor.needsUpdate = true;
  }

  buildBoards() {
    const mk = (w, h, ppm, x, y, z, ry = 0) => {
      const { canvas, ctx, tex } = canvasTex(Math.round(w * ppm), Math.round(h * ppm));
      const m = plane(w, h, tex);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      this.root.add(m);
      return { canvas, ctx, tex, mesh: m, w, h };
    };
    this.cal = mk(11.4, 3.4, 150, -11.2, 2.75, -13.97);
    this.shipped = mk(6.6, 2.5, 150, 0, 2.55, -13.97);
    this.limits = mk(4.6, 2.0, 160, 7, 3.4, -13.97);
    this.logo = mk(7.4, 1.3, 140, 0, 5.15, -13.975);
    this.logo.mesh.material.transparent = true;
    this.review = mk(1.78, 1.0, 220, REEL_ST[3].x, 1.33, BELTS.reel.z + 1.495);
    this.review.mesh.material = new THREE.MeshBasicMaterial({ map: this.review.tex, toneMapped: false });
    this.edit = mk(1.5, 0.85, 220, REEL_ST[2].x, 1.42, BELTS.reel.z + 1.335);
    this.edit.mesh.material = new THREE.MeshBasicMaterial({ map: this.edit.tex, toneMapped: false });
    this.pub = mk(1.5, 1.5, 200, REEL_ST[5].x, 1.2, BELTS.reel.z - 1.05);
    this.kiosk = mk(0.8, 0.5, 260, REEL_ST[0].x, 1.36, BELTS.reel.z - 0.95);
    this.kiosk.mesh.rotation.x = -0.55;
    this.kiosk.mesh.material = new THREE.MeshBasicMaterial({ map: this.kiosk.tex, toneMapped: false });
    this.whiteboard = mk(1.36, 1.06, 200, PROJ_ST[0].x, 1.45, BELTS.proj.z - 1.01);
    this.picks.push(
      { kind: "calendar", box: new THREE.Box3(new THREE.Vector3(-17, 1, -14.1), new THREE.Vector3(-5.4, 4.6, -13.5)) },
      { kind: "shipped", box: new THREE.Box3(new THREE.Vector3(-3.4, 1.2, -14.1), new THREE.Vector3(3.4, 3.9, -13.5)) },
      { kind: "limits", box: new THREE.Box3(new THREE.Vector3(4.6, 2.3, -14.1), new THREE.Vector3(9.4, 4.5, -13.5)) },
      { kind: "shelf", box: new THREE.Box3(new THREE.Vector3(4.6, 0, -14), new THREE.Vector3(9.4, 2.1, -13.2)) },
      { kind: "logo", box: new THREE.Box3(new THREE.Vector3(-3.8, 4.4, -14.1), new THREE.Vector3(3.8, 5.9, -13.6)) },
      { kind: "station", id: "pomysl", box: new THREE.Box3(new THREE.Vector3(REEL_ST[0].x - 0.9, 0, BELTS.reel.z - 1.4), new THREE.Vector3(REEL_ST[0].x + 0.9, 2.1, BELTS.reel.z - 0.4)) },
      { kind: "station", id: "material", box: new THREE.Box3(new THREE.Vector3(REEL_ST[1].x - 1, 0, BELTS.reel.z - 1.4), new THREE.Vector3(REEL_ST[1].x + 1, 2.1, BELTS.reel.z - 0.6)) },
      { kind: "station", id: "montaz", box: new THREE.Box3(new THREE.Vector3(REEL_ST[2].x - 1.1, 0, BELTS.reel.z + 1.1), new THREE.Vector3(REEL_ST[2].x + 1.1, 1.9, BELTS.reel.z + 2.8)) },
      { kind: "station", id: "review", box: new THREE.Box3(new THREE.Vector3(REEL_ST[3].x - 1, 0, BELTS.reel.z + 1.2), new THREE.Vector3(REEL_ST[3].x + 1, 1.95, BELTS.reel.z + 3.4)) },
      { kind: "station", id: "odbior", box: new THREE.Box3(new THREE.Vector3(REEL_ST[4].x - 0.7, 0, BELTS.reel.z - 1.4), new THREE.Vector3(REEL_ST[4].x + 0.7, 1.1, BELTS.reel.z - 0.6)) },
      { kind: "station", id: "publikacja", box: new THREE.Box3(new THREE.Vector3(REEL_ST[5].x - 0.85, 0, BELTS.reel.z - 1.3), new THREE.Vector3(REEL_ST[5].x + 0.85, 2.05, BELTS.reel.z - 0.9)) },
      { kind: "reserved", box: new THREE.Box3(new THREE.Vector3(-21.6, 0, 0.6), new THREE.Vector3(-14.2, 0.2, 12.8)) },
      { kind: "mailroom", box: new THREE.Box3(new THREE.Vector3(14.9, 0, -3.3), new THREE.Vector3(18.7, 2, 0.95)) },
      { kind: "intake", box: new THREE.Box3(new THREE.Vector3(BELTS.req.x0 - 1.7, 0, BELTS.req.z - 0.5), new THREE.Vector3(BELTS.req.x0 + 0.1, 1.5, BELTS.req.z + 0.5)) },
      { kind: "gotowe", box: new THREE.Box3(new THREE.Vector3(SPOTS.gotowe.x - 1.3, 0, BELTS.req.z - 0.55), new THREE.Vector3(SPOTS.gotowe.x + 1.3, 1.05, BELTS.req.z + 0.55)) },
      { kind: "truck", box: new THREE.Box3(new THREE.Vector3(23.6, 0, 1.6), new THREE.Vector3(29.6, 2.9, 5.6)) },
      ...this.racks.map((r) => ({ kind: "rack", id: r.id, box: new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(r.x, 1.15, r.z), new THREE.Vector3(r.ry === 0 ? 1.2 : 0.9, 2.3, r.ry === 0 ? 0.9 : 1.2)) })),
      { kind: "library", box: new THREE.Box3(new THREE.Vector3(LIB.x - 0.25, 0, LIB.z0), new THREE.Vector3(LIB.x + 0.3, 2.45, LIB.z1)) }
    );
    for (const s of PROJ_ST) this.picks.push({ kind: "pstation", id: s.id, box: new THREE.Box3(new THREE.Vector3(s.x - 0.95, 0.55, BELTS.proj.z - 1.5), new THREE.Vector3(s.x + 0.95, 2.4, BELTS.proj.z + 0.55)) });
  }

  paintLogo() {
    const L = this.logo;
    if (!L || !this.logoImg.complete) return;
    const { ctx, canvas } = L;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const ar = this.logoImg.naturalWidth / this.logoImg.naturalHeight || 5.72;
    const h = canvas.height * 0.86;
    const w = h * ar;
    ctx.drawImage(this.logoImg, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = this.theme === "kreda" ? "#151517" : "#ececef";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = "source-over";
    L.tex.needsUpdate = true;
  }

  buildSigns() {
    for (const l of this.labels) {
      this.root.remove(l.mesh);
      l.mesh.geometry.dispose();
      l.mesh.material.map.dispose();
      l.mesh.material.dispose();
    }
    this.labels = [];
    const p = this.pal;
    const floorText = (text, x, z, size, opts = {}) => {
      const ctx0 = document.createElement("canvas").getContext("2d");
      const px = 120;
      ctx0.font = `800 ${px}px ${FONT}`;
      const tw = ctx0.measureText(text).width + px * 0.6 + text.length * 6;
      const { canvas, ctx, tex } = canvasTex(Math.ceil(tw), Math.ceil(px * 1.3));
      ctx.font = `800 ${px}px ${FONT}`;
      ctx.letterSpacing = "6px";
      ctx.fillStyle = opts.color || p.line;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);
      const h = size;
      const w = (canvas.width / canvas.height) * h;
      const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = opts.rz || 0;
      m.position.set(x + (opts.left ? w / 2 : 0), 0.012, z);
      m.receiveShadow = true;
      this.root.add(m);
      this.labels.push({ mesh: m });
    };
    const sign = (text, x, y, z, w, h, opts = {}) => {
      const ppm = 220;
      const { canvas, ctx, tex } = canvasTex(Math.round(w * ppm), Math.round(h * ppm));
      ctx.fillStyle = opts.bg || p.board;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = opts.color || p.ink;
      ctx.font = `700 ${Math.round(canvas.height * 0.5)}px ${FONT}`;
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      ctx.fillText(ellipsize(ctx, text, canvas.width * 0.9), canvas.width / 2, canvas.height * 0.54);
      const m = plane(w, h, tex);
      m.position.set(x, y, z);
      m.rotation.y = opts.ry || 0;
      this.root.add(m);
      this.labels.push({ mesh: m });
      return m;
    };
    floorText("STUDIO", -2, -3.1, 0.62);
    floorText("PROŚBY", BELTS.req.x0 - 0.1, BELTS.req.z + 0.95, 0.42, { left: true });
    floorText("LINIA PROJEKTÓW", BELTS.proj.x0, BELTS.proj.z + 1.0, 0.5, { left: true });
    floorText("LINIA FILMÓW", BELTS.reel.x0, BELTS.reel.z - 1.75, 0.5, { left: true });
    floorText("BIBLIOTEKA", -19.4, -0.6, 0.46, { rz: Math.PI / 2 });
    floorText("SERWEROWNIA", 18.3, -5.0, 0.44);
    floorText("POCZTA", 16.6, 1.35, 0.42);
    floorText("RAMPA", 26.6, 0.4, 0.6, { color: p.apronLine });
    floorText("MIEJSCE NA PRZYSZŁOŚĆ", -17.9, 0.95, 0.4);
    floorText("DRUKARKA 3D", -19.55, 3.7, 0.34);
    floorText("MODELE G", -16.05, 3.7, 0.34);
    floorText("RENDER FARM", -17.9, 9.7, 0.4);
    for (const s of PROJ_ST.slice(0, 4)) sign(s.name, s.x, 2.52, BELTS.proj.z + 0.08, 1.7, 0.36);
    sign("W sieci", PROJ_ST[4].x + 0.4, 1.55, BELTS.proj.z + 1.3, 1.6, 0.36);
    for (const s of REEL_ST) sign(s.name, s.x, 2.32, BELTS.reel.z + 0.08, 1.7, 0.34);
    sign("Gotowe", SPOTS.gotowe.x, 1.25, BELTS.req.z + 0.56, 1.2, 0.3);
    sign("Prośby", BELTS.req.x0 - 0.75, 1.82, BELTS.req.z + 0.42, 1.2, 0.3);
    for (const r of this.racks) sign(r.name, r.x + (r.ry === 0 ? 0 : -0.47), 2.48, r.z + (r.ry === 0 ? 0.47 : 0), 1.1, 0.2, { ry: r.ry });
    const chairName = (id, x, z) => sign(AG_NAME[id], x, 0.86, z + 0.3, 0.46, 0.13, { bg: p.chair, color: "#f2f2f4", ry: 0 });
    for (const [id, d] of Object.entries(DESKS)) if (!d.dynamic) chairName(id, d.x, CHAIR_Z);
    chairName("editor", REEL_ST[2].x, BELTS.reel.z + 2.45);
    this.paintFloor();
  }

  paintFloor() {
    const p = this.pal;
    if (!this.floor) {
      const { canvas, ctx, tex } = canvasTex(2048, 1084);
      this.floor = { canvas, ctx, tex };
      const m = new THREE.Mesh(new THREE.PlaneGeometry(44, 27.6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, 0.002, -0.6);
      m.receiveShadow = true;
      this.root.add(m);
      this.floorMesh = m;
    }
    const { ctx, canvas, tex } = this.floor;
    const sx = canvas.width / 44;
    const sz = canvas.height / 27.6;
    const X = (x) => (x + 22) * sx;
    const Z = (z) => (z + 14.4) * sz;
    const rect = (x0, z0, x1, z1) => [X(x0), Z(z0), (x1 - x0) * sx, (z1 - z0) * sz];
    ctx.fillStyle = p.floor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = p.floorVar;
      ctx.globalAlpha = 0.22 + rnd() * 0.25;
      ctx.beginPath();
      ctx.ellipse(rnd() * canvas.width, rnd() * canvas.height, 20 + rnd() * 120, 14 + rnd() * 70, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.joint;
    for (let x = -16; x < 22; x += 6) ctx.fillRect(X(x), 0, 2, canvas.height);
    for (let z = -8; z < 13; z += 6) ctx.fillRect(0, Z(z), canvas.width, 2);
    ctx.fillStyle = p.rug;
    ctx.fillRect(...rect(-18.8, -8.3, 14.2, -3.6));
    ctx.fillRect(...rect(-21.9, -13.6, -19.2, -1.0));
    ctx.fillRect(...rect(14.9, -13.8, 21.9, -5.4));
    ctx.fillRect(...rect(14.7, -3.4, 18.9, 1.0));
    ctx.strokeStyle = p.line;
    ctx.lineWidth = 3;
    ctx.setLineDash([22, 16]);
    ctx.strokeRect(...rect(-21.6, 0.5, -14.2, 12.8));
    ctx.strokeRect(...rect(-21.2, 1.3, -17.9, 6.3));
    ctx.strokeRect(...rect(-17.5, 1.3, -14.6, 6.3));
    ctx.strokeRect(...rect(-21.2, 7.0, -14.6, 12.4));
    ctx.setLineDash([]);
    ctx.fillStyle = p.lineHard;
    for (const b of Object.values(BELTS)) {
      ctx.fillRect(X(b.x0 - 0.4), Z(b.z - b.w / 2 - 0.55), (Math.min(b.x1, 22) - b.x0 + 0.8) * sx, 3);
      ctx.fillRect(X(b.x0 - 0.4), Z(b.z + b.w / 2 + 0.55), (Math.min(b.x1, 22) - b.x0 + 0.8) * sx, 3);
    }
    ctx.fillStyle = p.line;
    for (let x = -18.5; x < 21; x += 1.4) ctx.fillRect(X(x), Z(-9.2), 0.7 * sx, 3);
    for (let z = -9; z < 12.5; z += 1.4) ctx.fillRect(X(19.7), Z(z), 3, 0.7 * sz);
    tex.needsUpdate = true;
  }

  buildMoving() {
    const p = this.pal;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    this.movingMat = mat;
    const tk = new Kit();
    tk.box(4.0, 2.3, 2.3, 2.2, 0.55, 0, "#efeee9");
    tk.box(1.6, 1.55, 2.2, -0.65, 0.55, 0, "#efeee9");
    tk.box(0.06, 0.62, 1.9, -1.46, 1.32, 0, "#2c3340");
    tk.box(5.6, 0.3, 2.0, 1.4, 0.3, 0, "#2a2a2e");
    for (const [x, z] of [[-0.6, -1.05], [-0.6, 1.05], [3.0, -1.05], [3.0, 1.05], [3.7, -1.05], [3.7, 1.05]]) tk.cylZ(0.36, 0.26, x, 0.36, z, "#1b1b1d", 16);
    tk.box(0.04, 0.5, 1.4, 4.21, 1.4, 0, "#d97757");
    this.truck = tk.build(mat);
    this.truck.matrixAutoUpdate = true;
    this.truckBase = new THREE.Vector3(27.4, 0, BELTS.proj.z);
    this.truck.position.copy(this.truckBase);
    this.truck.rotation.y = Math.PI;
    this.root.add(this.truck);
    const hands = new THREE.Group();
    const hm = new THREE.MeshStandardMaterial({ color: "#2b2b30", roughness: 0.5 });
    const hourH = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.02), hm);
    hourH.geometry.translate(0, 0.16, 0);
    const minH = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.52, 0.02), hm);
    minH.geometry.translate(0, 0.24, 0);
    hands.add(hourH, minH);
    hands.position.set(12.4, 4.4, -13.86);
    this.root.add(hands);
    this.clock = { hourH, minH, hands, mat: hm };
    const gm = new THREE.MeshStandardMaterial({ color: "#e8e6e1", roughness: 0.5 });
    const rail = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.08, 0.1), new THREE.MeshStandardMaterial({ color: "#6d7178", roughness: 0.5, metalness: 0.3 }));
    rail.position.set(-11.2, 4.58, -13.85);
    this.root.add(rail);
    const car = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.3), gm);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1, 0.05), new THREE.MeshStandardMaterial({ color: "#6d7178", roughness: 0.5 }));
    arm.geometry.translate(0, -0.5, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.16), gm);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.025, 0.01), new THREE.MeshBasicMaterial({ color: "#30d158", toneMapped: false }));
    eye.position.set(0, 0.02, 0.085);
    head.add(eye);
    car.position.set(-11.2, 4.58, -13.72);
    arm.position.set(0, -0.14, 0.02);
    car.add(arm);
    head.position.set(0, -1.1, 0.05);
    car.add(head);
    this.root.add(car);
    this.gantry = { car, arm, head, eye, x: -11.2, y: 3.4, tx: -11.2, ty: 3.4, stamp: 0 };
    const bulbGeo = new THREE.SphereGeometry(0.07, 10, 6);
    this.bulbMat = new THREE.MeshBasicMaterial({ color: p.bulb, toneMapped: false });
    for (const [x, y, z] of this.lampSpots) {
      const b = new THREE.Mesh(bulbGeo, this.bulbMat);
      b.position.set(x, y - 0.02, z);
      this.root.add(b);
    }
    for (let i = 0; i < 12; i++) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(i % 3 ? 0.03 : 0.05, i % 3 ? 0.08 : 0.13, 0.01), hm);
      const a = (i / 12) * Math.PI * 2;
      tick.position.set(12.4 + Math.sin(a) * 0.52, 4.4 + Math.cos(a) * 0.52, -13.915);
      tick.rotation.z = -a;
      this.root.add(tick);
    }
  }

  buildObstacles() {
    const o = (x0, z0, x1, z1) => this.obstacles.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
    o(-22.6, -14.6, 22.6, -13.85);
    o(-22.6, -14.6, -21.85, 13.6);
    o(22.0, -14.6, 22.6, -3.8);
    o(22.0, 1.1, 22.6, 13.6);
    o(-22.6, 13.1, 22.6, 13.6);
    o(LIB.x - 0.2, LIB.z0 - 0.1, LIB.x + 0.3, LIB.z1 + 0.1);
    o(-20.0, -13.0, -19.2, -12.2);
    for (const [id, d] of Object.entries(DESKS)) if (!d.dynamic) o(d.x - d.w / 2, DESK_Z - 0.55, d.x + d.w / 2, DESK_Z + 0.5);
    o(4.6, -14, 9.4, -13.25);
    for (const r of this.racks) o(r.x - 0.65, r.z - 0.65, r.x + 0.65, r.z + 0.65);
    o(20.55, -8.3, 21.6, -6.9);
    o(15.0, -3.25, 18.25, -2.7);
    o(17.9, -0.75, 18.7, 0.05);
    o(14.5, 0.2, 15.95, 0.95);
    for (const b of Object.values(BELTS)) o(b.x0 - 0.1, b.z - b.w / 2 - 0.12, b.x1 + 0.1, b.z + b.w / 2 + 0.12);
    o(BELTS.req.x0 - 1.7, BELTS.req.z - 0.5, BELTS.req.x0, BELTS.req.z + 0.5);
    o(SPOTS.gotowe.x - 1.32, BELTS.req.z - 0.58, SPOTS.gotowe.x + 1.32, BELTS.req.z + 0.58);
    o(PROJ_ST[0].x - 0.75, BELTS.proj.z - 1.15, PROJ_ST[0].x + 0.75, BELTS.proj.z - 0.95);
    o(PROJ_ST[1].x - 0.95, BELTS.proj.z - 1.45, PROJ_ST[1].x + 0.95, BELTS.proj.z - 0.65);
    o(PROJ_ST[3].x - 0.75, BELTS.proj.z - 1.45, PROJ_ST[3].x + 0.75, BELTS.proj.z - 0.65);
    o(21.7, 2.3, 23.2, 4.9);
  }

  addDynamicDesk(id) {
    const d = DESKS[id];
    if (this.dynamicDesks[id]) return this.dynamicDesks[id];
    const k = new Kit();
    this.desk(k, d.x, d.w, id);
    const mesh = k.build(this.mat);
    mesh.matrixAutoUpdate = true;
    const g = new THREE.Group();
    g.add(mesh);
    g.position.y = -1.0;
    this.root.add(g);
    const box = [d.x - d.w / 2, DESK_Z - 0.55, d.x + d.w / 2, DESK_Z + 0.5];
    this.dynamicDesks[id] = { group: g, mesh, up: 0, target: 1, box };
    return this.dynamicDesks[id];
  }

  setTheme(theme) {
    this.theme = theme;
    this.pal = PAL[theme];
    this.buildStatic();
    this.buildBelts();
    this.buildSigns();
    this.paintLogo();
    this.bulbMat.color.set(this.pal.bulb);
    this.gantry.eye.material.color.set(theme === "kreda" ? "#1d9a46" : "#30d158");
    for (const [id, dd] of Object.entries(this.dynamicDesks)) {
      const k = new Kit();
      this.desk(k, DESKS[id].x, DESKS[id].w, id);
      dd.mesh.geometry.dispose();
      dd.mesh.geometry = k.build(this.mat).geometry;
    }
  }
}

export const AG_NAME = { claude: "Claude", houston: "Houston", codex: "Codex", mausbot: "MausBot", otto: "Otto", link: "Gzowo Link", editor: "Montażysta", jurek: "Ty", mac: "Mac", system: "Brain OS" };
