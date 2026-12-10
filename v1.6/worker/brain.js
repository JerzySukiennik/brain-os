// Jurek's shared brain in D1: files synced from the Mac with full-text search, the core context every AI reads first, and the lessons queue that Claude, ChatGPT, Houston, the chat and the nightly harvest write to.
import { json, text, authed, readJSON, rid } from "./util.js";

export const KINDS = { zasada: "rules/nie-rob.md", gust: "brain/gust.md", lekcja: "brain/lekcje.md", "o-mnie": "brain/o-mnie.md", projekt: "brain/projekty/" };
export const KIND_PL = { zasada: "zasada pracy", gust: "gust", lekcja: "lekcja techniczna", "o-mnie": "o Jurku", projekt: "projekt" };
const SRC = ["claude", "codex", "houston", "chatgpt", "czat", "zniwa", "jurek"];
const L_STATUS = ["new", "applied", "skipped", "failed", "undo", "undone", "stuck"];
const CORE = ["CLAUDE.md", "rules/nie-rob.md", "brain/o-mnie.md", "brain/gust.md", "brain/lekcje.md", "brainos/mapa.md"];
const AGENT_CORE = ["CLAUDE.md", "rules/nie-rob.md", "brain/chatgpt.md", "brain/o-mnie.md"];
const STOP = new Set(
  "a ale albo ani bo by byc byl co czy dla do gdy i ich ile jak jaki jest juz ma mam mi mnie moj na nad nie niech o od on ona po pod przez sie so sa ta tak tam te tego ten to tu tutaj w we wiec z za ze zeby oraz czyli jego jej moze mozesz zrob zrobic prosze the and for with you this that".split(" ")
);
const DESIGN = /(design|wygl|\bui\b|\bux\b|styl|kolor|logo|font|stron|apk|ikon|menu|hud|animac|rolk|film|grafik|makiet|mockup|layout|ekran|motyw|\bgr[ay]\b|gier|wariant|przycisk|okn)/i;
const DEPLOY = /(deploy|wypchn|hosting|github|domen|wersj|repo|publik|pages|netlify|live)/i;
const MAIL = /(mail|e-mail|poczt|napisz do|odpisz|wiadomoś)/i;

const strip = (s) => String(s || "").replace(/^---\n[\s\S]*?\n---\n?/, "").trim();
const clean = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export function ftsQuery(q) {
  const toks = String(q || "").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
  const out = [];
  for (const t of toks) {
    if (STOP.has(t.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l"))) continue;
    const s = t.length >= 6 ? t.slice(0, 5) : t;
    if (!out.includes(s)) out.push(s);
  }
  return out.slice(0, 14).map((s) => `"${s}"*`).join(" OR ");
}

export async function search(env, q, n = 8, prefix = "") {
  const m = ftsQuery(q);
  if (!m) return [];
  const where = prefix ? "AND path LIKE ?3" : "";
  try {
    const r = await env.DB.prepare(
      `SELECT path, head, snippet(brain_fts, 2, '«', '»', '…', 30) AS snip, bm25(brain_fts, 0, 3.0, 1.0) + (CASE WHEN path LIKE 'brain/projekty/dziennik/%' THEN 1.5 ELSE 0 END) AS r FROM brain_fts WHERE brain_fts MATCH ?1 ${where} ORDER BY r LIMIT ?2`
    )
      .bind(m, Math.min(Math.max(n, 1), 25), ...(prefix ? [prefix + "%"] : []))
      .all();
    return r.results.map(({ path, head, snip }) => ({ path, head, snip }));
  } catch {
    return [];
  }
}

async function sections(env, q, n) {
  const m = ftsQuery(q);
  if (!m) return [];
  try {
    const r = await env.DB.prepare(
      "SELECT path, head, body, bm25(brain_fts, 0, 3.0, 1.0) + (CASE WHEN path LIKE 'brain/projekty/dziennik/%' THEN 2.5 ELSE 0 END) AS r FROM brain_fts WHERE brain_fts MATCH ?1 ORDER BY r LIMIT ?2"
    )
      .bind(m, n)
      .all();
    return r.results;
  } catch {
    return [];
  }
}

export async function readFile(env, path) {
  const p = String(path || "").trim().replace(/^~\/\.claude\//, "").replace(/^\/+/, "");
  const f = await env.DB.prepare("SELECT path, ts, size, title, summary, body FROM brain_files WHERE path = ?1").bind(p).first();
  if (f) return { file: f };
  const like = (await env.DB.prepare("SELECT path FROM brain_files WHERE path LIKE ?1 ORDER BY length(path) LIMIT 6").bind(`%${p.split("/").pop().replace(/\.md$/, "")}%`).all()).results.map((r) => r.path);
  return { file: null, like };
}

async function bodies(env, paths) {
  const rows = (await env.DB.prepare(`SELECT path, body FROM brain_files WHERE path IN (${paths.map((_, i) => `?${i + 1}`).join(",")})`).bind(...paths).all()).results;
  const by = new Map(rows.map((r) => [r.path, r.body]));
  return paths.filter((p) => by.has(p)).map((p) => [p, by.get(p)]);
}

async function indexes(env, compact) {
  const notes = (await env.DB.prepare("SELECT path, summary FROM brain_files WHERE path LIKE 'brain/projekty/%' AND path NOT LIKE 'brain/projekty/dziennik/%' ORDER BY path").all()).results;
  const skills = (await env.DB.prepare("SELECT path, summary FROM brain_files WHERE path LIKE 'skills/%' ORDER BY path").all()).results;
  const other = (await env.DB.prepare("SELECT path, summary FROM brain_files WHERE path LIKE 'brain/%.md' AND path NOT LIKE 'brain/projekty/%' ORDER BY path").all()).results;
  const line = (r, n) => `- ${r.path}${r.summary ? `: ${clean(r.summary, n)}` : ""}`;
  const name = (r) => r.path.split("/").slice(-1)[0].replace(/\.md$/, "");
  return [
    "## Inne pliki brainu (brain_read)",
    other.map((r) => line(r, 140)).join("\n"),
    compact ? "## Notatki projektów (brain/projekty/<nazwa>.md, historia w brain/projekty/dziennik/<nazwa>.md)" : "## Notatki projektów (stan na teraz; historia w brain/projekty/dziennik/<nazwa>.md)",
    compact ? notes.map(name).join(", ") : notes.map((r) => line(r, 110)).join("\n"),
    "## Skille (instrukcje krok po kroku, brain_read)",
    skills.map((r) => (compact ? `- ${r.path}: ${clean(r.summary, 90)}` : line(r, 150))).join("\n"),
  ].join("\n\n");
}

export async function stamp(env) {
  const r = await env.DB.prepare("SELECT max(ts) AS ts, count(*) AS n FROM brain_files").first();
  return { ts: r?.ts || 0, n: r?.n || 0 };
}

export async function coreContext(env) {
  const files = await bodies(env, CORE);
  const st = await stamp(env);
  return [
    `# Brain Jurka (${st.n} plików, zsynchronizowane z Maca ${st.ts ? new Date(st.ts).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "jeszcze nigdy"})`,
    ...files.map(([p, b]) => `## Plik ${p}\n\n${strip(b)}`),
    await indexes(env),
  ].join("\n\n");
}

export async function agentContext(env, task) {
  const t = String(task || "");
  const want = [...AGENT_CORE];
  if (DESIGN.test(t)) want.push("brain/gust.md");
  if (DEPLOY.test(t)) want.push("skills/deploy/SKILL.md");
  if (MAIL.test(t)) want.push("skills/mail/SKILL.md");
  const files = await bodies(env, want);
  const hits = t ? await sections(env, t, 10) : [];
  const seen = new Set(want);
  const extra = hits.filter((h) => !seen.has(h.path)).slice(0, 5);
  const parts = [
    "# Brain Jurka: zasady i kontekst",
    "Ten sam brain czyta Claude i ChatGPT. Trzymaj się go jak własnych instrukcji. Szczegóły: brain_search i brain_read.",
    ...files.map(([p, b]) => `## Plik ${p}\n\n${strip(b)}`),
  ];
  if (DESIGN.test(t)) parts.push("Do pracy wizualnej przeczytaj też skills/apple-design/SKILL.md i skills/frontend-design/SKILL.md (brain_read). Zanim pokażesz wynik: sekcja „Typowe poprawki po pierwszym pokazie” w brain/gust.md.");
  if (extra.length) parts.push("## Fragmenty brainu pasujące do zadania", ...extra.map((h) => `### ${h.path} › ${h.head}\n${h.body.slice(0, 1500)}`));
  parts.push(await indexes(env, true));
  return parts.join("\n\n");
}

async function syncFiles(env, j) {
  const put = Array.isArray(j.put) ? j.put : [];
  const del = Array.isArray(j.del) ? j.del.filter((p) => typeof p === "string") : [];
  const stmts = [];
  const now = Date.now();
  for (const f of put) {
    if (typeof f.path !== "string" || !/^[\w./ -]{3,200}$/.test(f.path) || typeof f.body !== "string" || typeof f.sha !== "string") return { error: "shape" };
    const chunks = Array.isArray(f.chunks) ? f.chunks.filter((c) => Array.isArray(c) && typeof c[0] === "string" && typeof c[1] === "string") : [];
    stmts.push(env.DB.prepare("DELETE FROM brain_fts WHERE path = ?1").bind(f.path));
    stmts.push(
      env.DB.prepare(
        "INSERT INTO brain_files (path, sha, ts, size, title, summary, body) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(path) DO UPDATE SET sha = excluded.sha, ts = excluded.ts, size = excluded.size, title = excluded.title, summary = excluded.summary, body = excluded.body"
      ).bind(f.path, f.sha, Number(f.ts) || now, f.body.length, clean(f.title, 200), clean(f.summary, 500), f.body)
    );
    for (let i = 0; i < chunks.length; i += 30) {
      const part = chunks.slice(i, i + 30);
      stmts.push(env.DB.prepare(`INSERT INTO brain_fts (path, head, body) VALUES ${part.map((_, k) => `(?${k * 3 + 1}, ?${k * 3 + 2}, ?${k * 3 + 3})`).join(", ")}`).bind(...part.flatMap((c) => [f.path, c[0].slice(0, 300), c[1].slice(0, 12000)])));
    }
  }
  for (const p of del) {
    stmts.push(env.DB.prepare("DELETE FROM brain_fts WHERE path = ?1").bind(p));
    stmts.push(env.DB.prepare("DELETE FROM brain_files WHERE path = ?1").bind(p));
  }
  if (stmts.length > 48) return { error: "too many statements" };
  if (stmts.length) await env.DB.batch(stmts);
  return { ok: true, put: put.length, del: del.length };
}

export async function brainRoute(req, env, url) {
  if (!authed(req, env)) return text("no", 401);
  const p = url.pathname;
  if (req.method === "GET" && p === "/b/state") {
    const rows = (await env.DB.prepare("SELECT path, sha FROM brain_files").all()).results;
    return json({ files: Object.fromEntries(rows.map((r) => [r.path, r.sha])) });
  }
  if (req.method === "POST" && p === "/b/sync") {
    const j = await readJSON(req, 6 * 1024 * 1024);
    if (!j) return text("bad json", 400);
    const r = await syncFiles(env, j);
    return r.error ? text(r.error, 400) : json(r);
  }
  if (req.method === "GET" && p === "/b/list") {
    const rows = (await env.DB.prepare("SELECT path, ts, size, title, summary FROM brain_files ORDER BY path").all()).results;
    return json({ files: rows, ...(await stamp(env)) });
  }
  if (req.method === "GET" && p === "/b/file") {
    const r = await readFile(env, url.searchParams.get("path"));
    return r.file ? json(r.file) : json({ error: "no file", like: r.like }, 404);
  }
  if (req.method === "GET" && p === "/b/search") return json({ hits: await search(env, url.searchParams.get("q"), Number(url.searchParams.get("n")) || 12) });
  if (req.method === "GET" && p === "/b/calls") {
    const n = Math.min(Number(url.searchParams.get("n")) || 40, 200);
    return json({ calls: (await env.DB.prepare("SELECT ts, client, tool, arg FROM calls ORDER BY id DESC LIMIT ?1").bind(n).all()).results });
  }
  return text("not found", 404);
}

export async function addLesson(env, l) {
  const kind = String(l.kind || "").trim().toLowerCase();
  if (!KINDS[kind]) return { error: "kind" };
  const body = clean(l.text, 700);
  if (body.length < 8) return { error: "text" };
  const project = kind === "projekt" ? String(l.project || "").toLowerCase().replace(/\.md$/, "").replace(/^.*\//, "").replace(/[^a-z0-9-]/g, "").slice(0, 60) : "";
  if (kind === "projekt" && !project) return { error: "project" };
  const src = SRC.includes(l.src) ? l.src : "jurek";
  const now = Date.now();
  const dup = await env.DB.prepare("SELECT id, status FROM lessons WHERE lower(text) = lower(?1) AND ts > ?2 AND status IN ('new', 'applied', 'skipped')").bind(body, now - 30 * 864e5).first();
  if (dup) return { ok: true, id: dup.id, duplicate: true };
  const id = rid(8);
  await env.DB.prepare("INSERT INTO lessons (id, ts, updated, src, kind, project, text, why, evidence, status) VALUES (?1, ?2, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'new')")
    .bind(id, now, src, kind, project || null, body, clean(l.why, 700) || null, clean(l.evidence, 700) || null)
    .run();
  return { ok: true, id };
}

async function updateLesson(env, id, j) {
  const cur = await env.DB.prepare("SELECT status FROM lessons WHERE id = ?1").bind(id).first();
  if (!cur) return { error: "no lesson", code: 404 };
  const status = String(j.status || "");
  if (!L_STATUS.includes(status)) return { error: "status" };
  if (status === "undo" && cur.status !== "applied") return { error: "not applied", code: 409 };
  const now = Date.now();
  await env.DB.prepare(
    "UPDATE lessons SET status = ?2, updated = ?3, file = COALESCE(?4, file), old = COALESCE(?5, old), new = COALESCE(?6, new), commit_sha = COALESCE(?7, commit_sha), note = COALESCE(?8, note) WHERE id = ?1"
  )
    .bind(id, status, now, j.file ?? null, j.old ?? null, j.new ?? null, j.commit ?? null, j.note != null ? clean(j.note, 600) : null)
    .run();
  return { ok: true, status };
}

export async function lessonsRoute(req, env, url) {
  if (!authed(req, env)) return text("no", 401);
  const parts = url.pathname.split("/").filter(Boolean);
  if (req.method === "GET" && parts.length === 1) {
    const rows = (await env.DB.prepare("SELECT id, ts, updated, src, kind, project, text, why, evidence, status, file, old, new, commit_sha, note FROM lessons ORDER BY ts DESC LIMIT 120").all()).results;
    return json({ now: Date.now(), lessons: rows });
  }
  if (req.method === "GET" && parts[1] === "open") {
    const rows = (await env.DB.prepare("SELECT * FROM lessons WHERE status IN ('new', 'undo') ORDER BY ts LIMIT 10").all()).results;
    return json({ lessons: rows });
  }
  if (req.method === "POST" && parts.length === 1) {
    const j = await readJSON(req);
    if (!j) return text("bad json", 400);
    const r = await addLesson(env, j);
    return r.error ? text(r.error, 400) : json(r);
  }
  if (req.method === "POST" && parts.length === 2) {
    const j = (await readJSON(req, 400000)) || {};
    const r = await updateLesson(env, parts[1], j);
    return r.error ? text(r.error, r.code || 400) : json(r);
  }
  return text("not found", 404);
}
