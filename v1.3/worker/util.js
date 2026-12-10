// Shared helpers for the Brain OS Worker: responses, encoding, auth and the AES seal used by the page, the Mac and the Worker.
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Cache-Control": "no-store",
};
export const JSONH = { ...CORS, "Content-Type": "application/json" };
export const te = new TextEncoder();
let AES = null;

export const json = (v, status = 200, extra = {}) => new Response(JSON.stringify(v), { status, headers: { ...JSONH, ...extra } });
export const text = (t, status = 200) => new Response(t, { status, headers: CORS });
export const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const unhex = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16)));
export const b64e = (u8) => {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
export const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (u8) => b64e(u8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const rid = (n = 16) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", te.encode(s)));
export const fail = (code, message, data) => Object.assign(new Error(message), { code, data });

export function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export const authed = (req, env) => !!env.TASK_TOKEN && same(req.headers.get("Authorization") || "", `Bearer ${env.TASK_TOKEN}`);

export async function readJSON(req, max = 131072) {
  try {
    const t = await req.text();
    if (t.length > max) return null;
    return JSON.parse(t);
  } catch {
    return null;
  }
}

async function aesKey(env) {
  if (!AES) AES = await crypto.subtle.importKey("raw", unhex(env.BRAIN_KEY), "AES-GCM", false, ["encrypt", "decrypt"]);
  return AES;
}
export async function seal(env, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(env), te.encode(JSON.stringify(obj))));
  return JSON.stringify({ iv: b64e(iv), ct: b64e(ct) });
}
export async function unseal(env, s) {
  try {
    const j = typeof s === "string" ? JSON.parse(s) : s;
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(j.iv) }, await aesKey(env), b64d(j.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch {
    return null;
  }
}
export function sealedShape(s) {
  if (typeof s !== "string" || s.length > 65536) return false;
  try {
    const j = JSON.parse(s);
    return typeof j.iv === "string" && typeof j.ct === "string";
  } catch {
    return false;
  }
}

export async function setMeta(env, k, v) {
  await env.DB.prepare("INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(k, v).run();
}
export async function getMeta(env, k) {
  const r = await env.DB.prepare("SELECT v FROM meta WHERE k = ?1").bind(k).first();
  return r ? r.v : 0;
}
