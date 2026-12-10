// Brain OS brain sync: pushes Jurek's shared brain (core rules, lessons, taste, project notes, journals, skills and the Brain OS map) from ~/.claude to the Worker, so the brain chat, Houston and ChatGPT read the same brain as Claude. Secrets are redacted before upload.
import { readdirSync, readFileSync, statSync, existsSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { api, HOME, BRAIN, DATA, loadMap } from "./bridge.mjs";

const STATE = join(HOME, process.env.BRAINOS_API ? "sync-test.json" : "sync.json");
const PW_ENV = join(dirname(DATA), ".env");
const MAX_STMTS = 44;
const MAX_BYTES = 1500000;
const SECRETS = [
  /sk-ant-[A-Za-z0-9_-]{20,}/g,
  /sk-(?:proj-)?[A-Za-z0-9_-]{32,}/g,
  /gh[pousr]_[A-Za-z0-9]{30,}/g,
  /github_pat_[A-Za-z0-9_]{40,}/g,
  /AIza[0-9A-Za-z_-]{30,}/g,
  /AQ\.[A-Za-z0-9_-]{40,}/g,
  /xox[abpr]-[A-Za-z0-9-]{20,}/g,
  /hf_[A-Za-z0-9]{30,}/g,
  /whsec_[A-Za-z0-9+/=]{20,}/g,
  /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
];

function password() {
  if (!existsSync(PW_ENV)) return null;
  const m = readFileSync(PW_ENV, "utf8").match(/^BRAIN_OS_PASSWORD=(.+)$/m);
  return m ? m[1].trim().replace(/^"(.*)"$/, "$1") : null;
}

function redact(s, pw) {
  let out = s;
  for (const re of SECRETS) out = out.replace(re, "[ukryte]");
  if (pw && pw.length >= 6) out = out.split(pw).join("[ukryte]");
  return out;
}

const mdIn = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".md")).sort() : []);

function sources() {
  const list = [["CLAUDE.md", join(BRAIN, "CLAUDE.md")]];
  for (const f of mdIn(join(BRAIN, "rules"))) list.push([`rules/${f}`, join(BRAIN, "rules", f)]);
  for (const f of mdIn(join(BRAIN, "brain"))) list.push([`brain/${f}`, join(BRAIN, "brain", f)]);
  for (const f of mdIn(join(BRAIN, "brain/projekty"))) list.push([`brain/projekty/${f}`, join(BRAIN, "brain/projekty", f)]);
  for (const f of mdIn(join(BRAIN, "brain/projekty/dziennik"))) list.push([`brain/projekty/dziennik/${f}`, join(BRAIN, "brain/projekty/dziennik", f)]);
  const sk = join(BRAIN, "skills");
  if (existsSync(sk))
    for (const d of readdirSync(sk).sort()) {
      const f = join(sk, d, "SKILL.md");
      if (existsSync(f)) list.push([`skills/${d}/SKILL.md`, f]);
    }
  return list;
}

function mapFile() {
  const m = loadMap();
  if (!m.nodes?.length) return null;
  const dom = new Map(m.domains.map((d) => [d.id, d.name]));
  const lines = [
    "# Mapa Brain OS",
    "",
    "Wszystkie rzeczy z pajęczyny automatyzacji Jurka (brain.gzowo.fun). Format: id: nazwa (dział) · poziom automatyzacji · stan · agenci, którzy biorą prośby · opis.",
    "",
  ];
  for (const d of m.domains) {
    lines.push(`## ${d.name}`, "");
    for (const n of m.nodes.filter((x) => x.domain === d.id)) lines.push(`- ${n.id}: ${n.name}${n.sub ? ` (${n.sub})` : ""} · ${n.level}% · ${n.status} · ${(n.agents || ["claude"]).join("/")} · ${n.tag || ""}${n.next ? ` Następny krok: ${n.next}` : ""}`);
    lines.push("");
  }
  return { body: lines.join("\n"), mtime: statSync(DATA).mtimeMs };
}

function meta(path, body) {
  const fm = body.match(/^---\n([\s\S]*?)\n---/);
  const get = (k) => (fm ? (fm[1].match(new RegExp(`^${k}:\\s*(.+)$`, "m")) || [])[1] : null);
  const title = (body.match(/^# (.+)$/m) || [])[1] || path.split("/").slice(-1)[0].replace(/\.md$/, "");
  let summary = get("summary") || get("description") || "";
  summary = summary.replace(/^["']|["']$/g, "");
  return { title: title.trim(), summary: summary.trim() };
}

export function chunk(path, body, title) {
  const text = body.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const out = [];
  let head = title;
  let buf = [];
  const flush = () => {
    const t = buf.join("\n").trim();
    buf = [];
    if (!t) return;
    for (let i = 0; i < t.length; i += 3500) out.push([head, t.slice(i, i + 3600)]);
  };
  for (const line of text.split("\n")) {
    const m = line.match(/^#{1,4} (.+)$/);
    if (m) {
      flush();
      head = m[1].trim() === title ? title : `${title} › ${m[1].trim()}`;
      continue;
    }
    buf.push(line);
  }
  flush();
  return out;
}

const sha = (s) => createHash("sha256").update(s).digest("hex");

function collect(state) {
  const pw = password();
  const files = [];
  for (const [path, abs] of sources()) {
    const st = statSync(abs);
    const prev = state.files[path];
    if (prev && prev.mtime === st.mtimeMs && prev.size === st.size) {
      files.push({ path, sha: prev.sha, mtime: st.mtimeMs, size: st.size, cached: true, abs });
      continue;
    }
    const body = redact(readFileSync(abs, "utf8"), pw);
    files.push({ path, sha: sha(body), mtime: st.mtimeMs, size: st.size, body, ts: Math.round(st.mtimeMs) });
  }
  const map = mapFile();
  if (map) {
    const body = redact(map.body, pw);
    files.push({ path: "brainos/mapa.md", sha: sha(body), mtime: map.mtime, size: body.length, body, ts: Math.round(map.mtime) });
  }
  return files;
}

export async function syncBrain(log = () => {}, opts = {}) {
  const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { files: {}, server: null };
  if (opts.full || !state.server) {
    const r = await api("/b/state", { timeout: 30000 });
    if (!r.ok) throw new Error(`state ${r.status}`);
    state.server = r.data.files;
    state.files = {};
  }
  const files = collect(state);
  const want = new Set(files.map((f) => f.path));
  const put = files.filter((f) => state.server[f.path] !== f.sha);
  const del = Object.keys(state.server).filter((p) => !want.has(p));
  for (const f of put)
    if (f.cached) {
      f.body = redact(readFileSync(f.abs, "utf8"), password());
      f.sha = sha(f.body);
      f.ts = Math.round(f.mtime);
    }
  let sent = 0;
  let batch = [];
  let stmts = 0;
  let bytes = 0;
  const flush = async (dels = []) => {
    if (!batch.length && !dels.length) return;
    const r = await api("/b/sync", { method: "POST", body: { put: batch.map(({ path, sha, ts, body, title, summary, chunks }) => ({ path, sha, ts, body, title, summary, chunks })), del: dels }, timeout: 60000 });
    if (!r.ok) throw new Error(`sync ${r.status} ${r.text.slice(0, 120)}`);
    for (const f of batch) state.server[f.path] = f.sha;
    for (const p of dels) delete state.server[p];
    sent += batch.length;
    batch = [];
    stmts = 0;
    bytes = 0;
  };
  for (const f of put) {
    const m = meta(f.path, f.body);
    f.title = m.title;
    f.summary = m.summary;
    f.chunks = chunk(f.path, f.body, m.title);
    const cost = 2 + Math.ceil(f.chunks.length / 30);
    const size = f.body.length * 2 + 2000;
    if (batch.length && (stmts + cost > MAX_STMTS || bytes + size > MAX_BYTES)) await flush();
    batch.push(f);
    stmts += cost;
    bytes += size;
  }
  await flush();
  for (let i = 0; i < del.length; i += 20) await flush(del.slice(i, i + 20));
  state.files = Object.fromEntries(files.map((f) => [f.path, { sha: state.server[f.path] || f.sha, mtime: f.mtime, size: f.size }]));
  writeFileSync(STATE, JSON.stringify(state));
  if (sent || del.length) log("brain sync", `${sent} up`, `${del.length} del`);
  return { sent, deleted: del.length, total: files.length };
}

if (process.argv[1] && process.argv[1].endsWith("brainsync.mjs")) {
  const r = await syncBrain(console.log, { full: process.argv.includes("--full") });
  console.log(JSON.stringify(r));
}
