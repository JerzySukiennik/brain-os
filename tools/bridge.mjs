// Brain OS client for the Mac: key, auth token, sealing, local .env and the Worker API shared by the agent daemon, the brain sync, the lesson writer, the nightly harvest and the brainos command.
import { readFileSync, existsSync } from "node:fs";
import { createHmac, randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

export const HOME = join(homedir(), ".brain-os");
export const API = process.env.BRAINOS_API || "https://brain-os.kalakasanyt.workers.dev";
export const BRAIN = process.env.BRAINOS_BRAIN || join(homedir(), ".claude");

if (existsSync(join(HOME, ".env")))
  for (const line of readFileSync(join(HOME, ".env"), "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"(.*)"$/, "$1");
  }
export const DATA = join(homedir(), "Downloads/AI/Claude/Projects/Brain OS/Niepotrzebne/private/data.json");

const keyHex = readFileSync(join(HOME, "key"), "utf8").trim();
const TOKEN = createHmac("sha256", Buffer.from(keyHex, "hex")).update("brainos-tasks").digest("hex");
const KEY = await crypto.subtle.importKey("raw", Buffer.from(keyHex, "hex"), "AES-GCM", false, ["encrypt", "decrypt"]);

export const newId = () => randomBytes(8).toString("hex");

export async function seal(obj) {
  const iv = randomBytes(12);
  const ct = Buffer.from(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, KEY, Buffer.from(JSON.stringify(obj))));
  return JSON.stringify({ iv: iv.toString("base64"), ct: ct.toString("base64") });
}

export async function unseal(s) {
  try {
    const j = typeof s === "string" ? JSON.parse(s) : s;
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(j.iv, "base64") }, KEY, Buffer.from(j.ct, "base64"));
    return JSON.parse(Buffer.from(pt).toString("utf8"));
  } catch {
    return null;
  }
}

export async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    method: opts.method || "GET",
    headers: { Authorization: `Bearer ${TOKEN}`, ...(opts.body ? { "Content-Type": "application/json" } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(opts.timeout || 20000),
  });
  const t = await res.text();
  let j = null;
  try {
    j = JSON.parse(t);
  } catch {}
  return { ok: res.ok, status: res.status, data: j, text: t };
}

export async function openTask(t) {
  const body = (await unseal(t.body)) || {};
  const events = [];
  for (const e of t.events || []) events.push({ ...e, data: (await unseal(e.body)) || {} });
  return { ...t, data: body, events };
}

export function loadMap() {
  if (!existsSync(DATA)) return { nodes: [], domains: [] };
  return JSON.parse(readFileSync(DATA, "utf8"));
}

export async function event(id, who, kind, text, status) {
  return api(`/t/${id}/ev`, { method: "POST", body: { who, kind, body: await seal({ text }), ...(status ? { status } : {}) } });
}
