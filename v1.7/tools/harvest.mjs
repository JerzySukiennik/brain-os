// Brain OS nightly harvest: reads Jurek's new Claude Code conversations since the last run, finds where an AI got him wrong, made a mistake he had to correct or learned a preference, and files each finding as a lesson for the lesson writer. --dry prints the findings without filing them.
import { readdirSync, statSync, openSync, readSync, closeSync, readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { api, HOME, BRAIN } from "./bridge.mjs";
import { ask, hasKey } from "./lessons.mjs";

const ROOT = join(homedir(), ".claude/projects");
const STATE = join(HOME, process.env.BRAINOS_API ? "harvest-test.json" : "harvest.json");
const LOG = join(HOME, "harvest.log");
const DRY = process.argv.includes("--dry");
const DAYS = Number((process.argv.find((a) => a.startsWith("--dni=")) || "").slice(6)) || 3;
const CHUNK = 60000;
const MAX_TOTAL = 420000;
const MAX_FILE = 96 * 1024 * 1024;
const log = (...a) => (DRY ? console.log(...a) : appendFileSync(LOG, `${new Date().toISOString()} ${a.join(" ")}\n`));

const Found = z.object({
  lessons: z
    .array(
      z.object({
        kind: z.enum(["zasada", "gust", "lekcja", "o-mnie", "projekt"]),
        project: z.string().describe("For kind projekt: the project note name from the list, otherwise empty"),
        text: z.string().describe("The lesson as one Polish sentence that works across projects"),
        why: z.string().describe("What went wrong or what Jurek said, one short Polish sentence"),
        evidence: z.string().describe("Jurek's own words quoted briefly, with the session date and folder"),
      })
    )
    .describe("0 to 6 lessons; an empty list is the normal result for a smooth chunk"),
});

const strip = (s) =>
  String(s || "")
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/<(pasted_content|ide_[a-z_]+|command-[a-z-]+|local-command-[a-z-]+)[^>]*>[\s\S]*?<\/\1>/g, "[wklejone]")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content || []).map((b) => (b.type === "text" ? b.text : b.type === "image" ? "[obrazek]" : "")).join("\n");

const cut = (s, n, tail) => (s.length <= n ? s : tail ? "…" + s.slice(-n) : s.slice(0, n) + "…");

function readNew(file, from) {
  const size = statSync(file).size;
  if (size <= from) return { lines: [], end: from };
  const start = Math.max(from, size - MAX_FILE);
  const fd = openSync(file, "r");
  const buf = Buffer.alloc(size - start);
  readSync(fd, buf, 0, buf.length, start);
  closeSync(fd);
  const last = buf.lastIndexOf(10);
  if (last < 0) return { lines: [], end: from };
  const lines = buf.subarray(0, last).toString("utf8").split("\n");
  if (start > from) lines.shift();
  return { lines, end: start + last + 1 };
}

function session(lines, since) {
  const turns = [];
  let ai = [];
  let cwd = "";
  let day = "";
  for (const line of lines) {
    const human = line.includes('"kind":"human"');
    const answer = line.includes("User has answered your questions");
    const said = line.includes('"type":"assistant"') && line.includes('"type":"text"');
    if (!human && !answer && !said) continue;
    let j;
    try {
      j = JSON.parse(line);
    } catch {
      continue;
    }
    if (j.isSidechain || j.isMeta || j.isCompactSummary || String(j.entrypoint || "").startsWith("sdk")) continue;
    const ts = Date.parse(j.timestamp || "") || 0;
    if (ts < since) continue;
    cwd = j.cwd || cwd;
    if (j.type === "assistant") {
      const t = strip(textOf(j.message?.content));
      if (t) ai.push(t);
      continue;
    }
    if (j.type !== "user") continue;
    if (j.origin?.kind === "human") {
      const t = strip(textOf(j.message?.content));
      if (!t) continue;
      if (ai.length) turns.push(`AI: ${cut(ai.join("\n").replace(/\s+/g, " "), 700, true)}`);
      ai = [];
      turns.push(`J: ${cut(t, 1500)}`);
      day = day || (j.timestamp || "").slice(0, 10);
    } else if (answer) {
      const r = (j.message?.content || []).find((b) => b.type === "tool_result");
      const t = strip(textOf(r?.content));
      const m = t.match(/User has answered your questions:([\s\S]*?)(?:You can now continue|$)/);
      if (m) turns.push(`J (wybór w pytaniu): ${cut(m[1].trim(), 600)}`);
    }
  }
  if (ai.length && turns.length) turns.push(`AI: ${cut(ai.join("\n").replace(/\s+/g, " "), 500, true)}`);
  if (!turns.some((t) => t.startsWith("J"))) return null;
  const folder = cwd.replace(join(homedir(), "Downloads/AI/"), "").replace(homedir(), "~") || "?";
  return `### Rozmowa ${day} · folder ${folder}\n${turns.join("\n")}`;
}

export function collect(state) {
  const since = Date.now() - DAYS * 864e5;
  const out = [];
  const offsets = {};
  for (const dir of existsSync(ROOT) ? readdirSync(ROOT) : []) {
    const d = join(ROOT, dir);
    let files;
    try {
      files = readdirSync(d).filter((f) => f.endsWith(".jsonl"));
    } catch {
      continue;
    }
    for (const f of files) {
      const abs = join(d, f);
      const st = statSync(abs);
      const known = state.files[abs];
      if (known === undefined && st.mtimeMs < since) continue;
      if (known !== undefined && known >= st.size) continue;
      const r = readNew(abs, known || 0);
      offsets[abs] = r.end;
      const s = session(r.lines, known === undefined ? since : 0);
      if (s) out.push({ s, at: st.mtimeMs });
    }
  }
  return { sessions: out.sort((a, b) => a.at - b.at).map((x) => x.s), offsets };
}

export function chunks(sessions) {
  const out = [];
  let cur = "";
  let total = 0;
  for (let s of sessions) {
    s = cut(s, CHUNK);
    if (total + s.length > MAX_TOTAL) break;
    total += s.length;
    if (cur && cur.length + s.length > CHUNK) {
      out.push(cur);
      cur = "";
    }
    cur += (cur ? "\n\n" : "") + s;
  }
  if (cur) out.push(cur);
  return out;
}

function system() {
  const read = (p) => (existsSync(join(BRAIN, p)) ? readFileSync(join(BRAIN, p), "utf8") : "");
  const notes = readdirSync(join(BRAIN, "brain/projekty")).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
  return [
    "Jesteś nocnym żniwiarzem lekcji w brainie Jurka (vibecoder: nie dotyka kodu, AI robi wszystko, on ocenia wynik). Brain jest wspólny dla jego AI: Claude'a, ChatGPT i dota Houston. Dostajesz wyciąg z jego wczorajszych rozmów z Claude'em: J to Jurek, AI to końcówka odpowiedzi Claude'a przed jego wiadomością.",
    "",
    "Szukasz momentów, z których AI ma się nauczyć, żeby ten sam błąd nie powtórzył się w żadnym projekcie:",
    "- Jurek poprawia AI, jest zirytowany, powtarza prośbę, mówi „nie o to chodziło”, „znowu”, „mówiłem”, „zapamiętaj”.",
    "- AI źle zrozumiało prośbę, zrobiło coś, czego nie chciał, albo pytało o oczywistość.",
    "- Jurek wybiera wariant albo ocenia wygląd, ruch czy dźwięk (gust).",
    "- Twarda lekcja techniczna, która kosztowała dużo czasu i powtórzy się w innych projektach.",
    "",
    "Nie zapisuj: zwykłych poleceń zadania, szczegółów jednorazowej roboty, rzeczy, które obecne zasady poniżej już mówią wprost, domysłów bez śladu w słowach Jurka. Gdy rozmowa szła gładko, zwróć pustą listę. Lepiej 0 niż słaba lekcja.",
    "",
    "Rodzaje: zasada = jak AI ma się zachowywać i pracować dla Jurka (trafia do rules/nie-rob.md, format „Nie X → zamiast Y (bo Z)”); gust = wybór wizualny, ruchu albo dźwięku; lekcja = powtarzalna lekcja techniczna; o-mnie = fakt albo preferencja o Jurku; projekt = fakt o jednym projekcie (project = nazwa notatki z listy).",
    "Każda lekcja po polsku, jednym zdaniem, ogólnie (działa w innych projektach), bez em-dash. Dowód: krótki cytat słów Jurka z datą i folderem.",
    "",
    "<obecne_zasady file=\"rules/nie-rob.md\">",
    read("rules/nie-rob.md"),
    "</obecne_zasady>",
    "<obecny_gust file=\"brain/gust.md\">",
    read("brain/gust.md"),
    "</obecny_gust>",
    "<obecne_lekcje file=\"brain/lekcje.md\">",
    read("brain/lekcje.md"),
    "</obecne_lekcje>",
    `<notatki_projektow>${notes.join(", ")}</notatki_projektow>`,
  ].join("\n");
}

export async function harvest() {
  if (!hasKey()) throw new Error("brak klucza Anthropic w ~/.brain-os/.env");
  const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { files: {} };
  const { sessions, offsets } = collect(state);
  const parts = chunks(sessions);
  log("harvest", `${sessions.length} rozmów`, `${parts.length} części`, `${parts.reduce((a, p) => a + p.length, 0)} znaków`);
  const sys = [{ type: "text", text: system(), cache_control: { type: "ephemeral" } }];
  let filed = 0;
  let cost = { in: 0, cached: 0, out: 0 };
  for (const part of parts) {
    const r = await ask({ max_tokens: 8000, system: sys, output_config: { effort: "medium", format: betaZodOutputFormat(Found) }, messages: [{ role: "user", content: `<rozmowy>\n${part}\n</rozmowy>\n\nWypisz lekcje (0-6).` }] });
    cost.in += r.usage.input_tokens + (r.usage.cache_creation_input_tokens || 0);
    cost.cached += r.usage.cache_read_input_tokens || 0;
    cost.out += r.usage.output_tokens;
    const found = r.parsed_output?.lessons || [];
    for (const l of found) {
      if (DRY) {
        console.log(`\n[${l.kind}${l.project ? `:${l.project}` : ""}] ${l.text}\n  dlaczego: ${l.why}\n  dowód: ${l.evidence}`);
        continue;
      }
      const p = await api("/l", { method: "POST", body: { ...l, src: "zniwa" } });
      if (p.ok && !p.data.duplicate) filed++;
    }
  }
  if (!DRY) {
    Object.assign(state.files, offsets);
    writeFileSync(STATE, JSON.stringify(state));
  }
  log("harvest done", `${filed} lekcji`, `tokeny: ${cost.in} in, ${cost.cached} cache, ${cost.out} out`);
  return filed;
}

if (process.argv[1] && process.argv[1].endsWith("harvest.mjs")) await harvest();
