// Gzowo Labs hall monitors: canvas screens on the agents' desks showing the live action (tool icon, text, project, progress with an estimate), dark when the agent is idle, redrawn only when their content changes.
import * as THREE from "three";
import { canvasTex, ellipsize, wrap, FONT } from "./world.js?v=2";

export function iconFor(a) {
  const s = `${a?.ref || ""} ${a?.label || ""}`;
  if (a?.kind === "commit" || /git (commit|push)|\bcommit\b/i.test(s)) return "git";
  if (a?.kind === "deploy" || /deploy|wrangler|firebase/i.test(s)) return "ship";
  if (a?.kind === "prompt") return "talk";
  if (a?.kind === "idle") return "done";
  if (/calendar|kalendar|schedul|cron/i.test(s)) return "cal";
  if (/send|mail|gmail|imessage|whatsapp|wiadomo/i.test(s)) return "mail";
  if (/^Podagent|Agent|Task\b/.test(s)) return "agent";
  if (/brain|lekcj|\.claude/i.test(s)) return "brain";
  if (/^Czyta|Read\b/i.test(s)) return "read";
  if (/^(Zmienia|Pisze)|Edit|Write|apply_patch/i.test(s)) return "edit";
  if (/^Szuka|Grep|Glob/i.test(s)) return "search";
  if (/Przeglądark|WebFetch|WebSearch|http|sieci/i.test(s)) return "web";
  if (/obrazek|image/i.test(s)) return "image";
  if (/Steruje|computer/i.test(s)) return "mac";
  if (/Skill/i.test(s)) return "skill";
  return "term";
}

export function drawIcon(ctx, key, x, y, s, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 24, s / 24);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const P = (d) => ctx.stroke(new Path2D(d));
  const F = (d) => ctx.fill(new Path2D(d));
  switch (key) {
    case "term":
      P("M3 5h18v14H3z");
      P("M7 10l3 2-3 2M12 15h5");
      break;
    case "read":
      P("M6 3h9l4 4v14H6z");
      P("M15 3v4h4M9 12h7M9 16h7");
      break;
    case "edit":
      P("M4 20l4-1 11-11-3-3L5 16z");
      P("M14 7l3 3");
      break;
    case "search":
      P("M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z");
      P("M15.5 15.5L20 20");
      break;
    case "web":
      P("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z");
      P("M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18");
      break;
    case "agent":
      P("M8 8h8v8H8z");
      P("M12 4v4M4 12h4M16 12h4M12 16v4");
      break;
    case "brain":
      P("M5 4h6v16H5zM13 4h6v16h-6z");
      P("M7 8h2M15 8h2");
      break;
    case "git":
      P("M7 4v11M7 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17 9c0 4-10 2-10 6");
      break;
    case "ship":
      P("M3 8h11v9H3zM14 11h4l3 3v3h-7z");
      P("M7 19a1.6 1.6 0 1 0 0 .1M17 19a1.6 1.6 0 1 0 0 .1");
      break;
    case "mail":
      P("M3 6h18v12H3z");
      P("M3 7l9 6 9-6");
      break;
    case "cal":
      P("M4 6h16v14H4zM4 10h16M8 3v5M16 3v5");
      break;
    case "talk":
      P("M4 5h16v10H9l-5 4z");
      break;
    case "done":
      P("M5 12.5l4.5 4.5L19 7.5");
      break;
    case "image":
      P("M3 5h18v14H3z");
      P("M3 16l5-5 4 4 3-3 6 6");
      F("M16 8.5a1.5 1.5 0 1 0 0 .1");
      break;
    case "mac":
      P("M3 5h18v11H3zM8 20h8M12 16v4");
      break;
    case "skill":
      P("M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.3l6-.7z");
      break;
    default:
      P("M4 4h16v16H4z");
  }
  ctx.restore();
}

const W = 512;
const H = 300;

export class Monitor {
  constructor(parent, accent) {
    this.group = new THREE.Group();
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.035), new THREE.MeshStandardMaterial({ color: "#151517", roughness: 0.5 }));
    bezel.position.y = 0.37;
    bezel.castShadow = true;
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.04), bezel.material);
    neck.position.set(0, 0.1, -0.04);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 0.16), bezel.material);
    foot.position.set(0, 0.008, -0.03);
    const { canvas, ctx, tex } = canvasTex(W, H);
    this.canvas = canvas;
    this.ctx = ctx;
    this.tex = tex;
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.445), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    this.screen.position.set(0, 0.37, 0.0185);
    this.group.add(bezel, neck, foot, this.screen);
    parent.add(this.group);
    this.accent = accent;
    this.sig = "";
    this.on = null;
    this.flash = 0;
    this.group.visible = false;
    this.data = null;
  }

  set(data, theme, now) {
    const on = !!data?.on;
    const sec = data?.since ? Math.floor((now - data.since) / 1000) : 0;
    const sig = on ? JSON.stringify([data.icon, data.label, data.project, data.title, data.log, Math.floor(sec / (sec > 120 ? 10 : 1)), data.eta, theme, data.color]) : `off${theme}`;
    if (sig === this.sig) return;
    if (on && !this.on) this.flash = 1;
    this.sig = sig;
    this.on = on;
    this.data = data;
    this.draw(theme, now);
  }

  draw(theme, now) {
    const c = this.ctx;
    const d = this.data;
    c.clearRect(0, 0, W, H);
    if (!this.on) {
      c.fillStyle = theme === "kreda" ? "#1a1a1d" : "#0b0b0d";
      c.fillRect(0, 0, W, H);
      c.fillStyle = "rgba(255,255,255,.035)";
      c.beginPath();
      c.moveTo(W * 0.55, 0);
      c.lineTo(W * 0.75, 0);
      c.lineTo(W * 0.35, H);
      c.lineTo(W * 0.15, H);
      c.fill();
      this.tex.needsUpdate = true;
      return;
    }
    const acc = this.accent;
    c.fillStyle = "#101013";
    c.fillRect(0, 0, W, H);
    c.fillStyle = d.color || "#d97757";
    c.fillRect(0, 0, W, 5);
    c.font = `600 21px ${FONT}`;
    c.textBaseline = "alphabetic";
    c.fillStyle = "rgba(240,240,244,.5)";
    c.fillText(ellipsize(c, [d.project, d.title].filter(Boolean).join("  ·  ") || "Brain OS", W - 44), 22, 40);
    drawIcon(c, d.icon, 22, 62, 46, "#f2f2f4");
    c.fillStyle = "#f4f4f6";
    c.font = `600 31px ${FONT}`;
    const lines = wrap(c, d.label || "Pracuje", W - 110, 2);
    lines.forEach((l, i) => c.fillText(l, 86, 92 + i * 38));
    c.font = `400 19px ${FONT}`;
    c.fillStyle = "rgba(240,240,244,.38)";
    (d.log || []).slice(0, 3).forEach((l, i) => c.fillText(ellipsize(c, l, W - 44), 22, 190 + i * 25));
    const sec = d.since ? Math.max(0, Math.floor((now - d.since) / 1000)) : 0;
    const prog = d.progress ?? 0;
    c.fillStyle = "rgba(255,255,255,.1)";
    c.fillRect(22, H - 34, W - 44, 8);
    c.fillStyle = acc;
    c.fillRect(22, H - 34, (W - 44) * Math.max(0.04, Math.min(1, prog)), 8);
    c.font = `500 18px ${FONT}`;
    c.fillStyle = "rgba(240,240,244,.55)";
    const el = sec >= 3600 ? `${Math.floor(sec / 3600)} h ${Math.floor((sec % 3600) / 60)} min` : sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : `${sec} s`;
    c.fillText(el, 22, H - 44);
    if (d.eta) {
      c.textAlign = "right";
      c.fillText(d.eta, W - 22, H - 44);
      c.textAlign = "left";
    }
    this.tex.needsUpdate = true;
  }

  tick(dt) {
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3);
      const s = 1 - this.flash;
      this.screen.scale.set(1, Math.max(0.02, s), 1);
    }
  }
}
