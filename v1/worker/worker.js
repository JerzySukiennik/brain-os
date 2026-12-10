// Brain OS status relay: keeps the latest encrypted status blob sent by the Mac collector and hands it to the page. It never sees plaintext.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Cache-Control": "no-store",
};

function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname !== "/s") return new Response("not found", { status: 404, headers: CORS });
    if (req.method === "GET") {
      const v = await env.STATUS.get("s");
      if (!v) return new Response("{}", { status: 404, headers: { ...CORS, "Content-Type": "application/json" } });
      return new Response(v, { headers: { ...CORS, "Content-Type": "application/json" } });
    }
    if (req.method === "PUT") {
      if (!env.PUT_TOKEN || !same(req.headers.get("Authorization") || "", `Bearer ${env.PUT_TOKEN}`)) return new Response("no", { status: 401, headers: CORS });
      const body = await req.text();
      if (body.length > 65536) return new Response("too big", { status: 413, headers: CORS });
      let j;
      try {
        j = JSON.parse(body);
      } catch {
        return new Response("bad json", { status: 400, headers: CORS });
      }
      if (typeof j.iv !== "string" || typeof j.ct !== "string") return new Response("bad shape", { status: 400, headers: CORS });
      await env.STATUS.put("s", JSON.stringify({ iv: j.iv, ct: j.ct }));
      return new Response("ok", { headers: CORS });
    }
    return new Response("method", { status: 405, headers: CORS });
  },
};
