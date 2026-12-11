// Brain OS lesson writer: puts each lesson from Claude, ChatGPT, Houston, the brain chat and the nightly harvest into the right brain file as its own git commit (Claude picks the spot and merges it with what is already there), and undoes it when Jurek asks in Brain OS.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync, execFile } from "node:child_process";
import { join } from "node:path";
import { api, BRAIN } from "./bridge.mjs";

const MODEL = "claude-opus-5-5";
const FILES = { zasada: "rules/nie-rob.md", gust: "brain/gust.md", lekcja: "brain/lekcje.md", "o-mnie": "brain/o-mnie.md" };
const SRC = { claude: "Claude", codex: "ChatGPT (Codex)", houston: "Houston", chatgpt: "ChatGPT", czat: "czat Brain OS", zniwa: "nocne żniwa z rozmów", jurek: "Jurek" };
const RULES = {
  "rules/nie-rob.md": "Zasady, których każde AI Jurka pilnuje w każdej sesji (plik ładuje się zawsze). Format punktu: „- Nie X → zamiast tego Y (bo Z).” Wpisz do pasującej sekcji. Plik ma maks ok. 40 pozycji: zamiast dopisywać podobną, zamień istniejącą na pełniejszą.",
  "brain/gust.md": "Gust Jurka. Wybór z jednej dziedziny dopisz do linii „Wygrywa:” albo „Odpada:” w pasującej sekcji (dowód w nawiasie: projekt i data MM-DD), regułę ogólną do „Stałe”. Nie twórz nowej sekcji, gdy pasuje istniejąca.",
  "brain/lekcje.md": "Twarde lekcje techniczne. Jedna lekcja = jeden punkt w pasującej sekcji, zwięźle, na końcu w nawiasie projekt albo źródło.",
  "brain/o-mnie.md": "Profil Jurka. Krótki punkt w pasującej sekcji; sprzeczny stary zapis zamień.",
  project: "Notatka stanu projektu (do 3 KB, drugie AI ma z niej ruszyć bez dopytywania). Wpisz do sekcji pułapek albo obowiązujących decyzji (albo najbliższej pasującej), krótko.",
};

const Plan = z.object({
  action: z.enum(["append", "replace", "skip"]),
  section: z.string().describe("append: the exact heading line from the file to add under, e.g. '## Rozmowa'; empty means end of file"),
  old: z.string().describe("replace: the exact existing text copied from the file, whole lines; otherwise empty"),
  new: z.string().describe("append or replace: the new text, whole markdown lines; skip: empty"),
  note: z.string().describe("One short Polish sentence for Jurek: what changed and where, or why nothing changed"),
});

const keys = () => String(process.env.ANTHROPIC_API_KEYS || process.env.ANTHROPIC_API_KEY || "").split(/[\s,]+/).filter(Boolean);
export const hasKey = () => keys().length > 0;
const swap = (e) => e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.RateLimitError || (e instanceof Anthropic.APIError && (e.status === 402 || /credit balance/i.test(e.message)));
export const later = (e) => swap(e) || e instanceof Anthropic.APIConnectionError || (e instanceof Anthropic.APIError && (!e.status || e.status >= 500));

export async function ask(params) {
  const list = keys();
  if (!list.length) throw new Error("brak klucza Anthropic w ~/.brain-os/.env");
  let last;
  for (const k of list) {
    try {
      const client = new Anthropic({ apiKey: k, maxRetries: 3 });
      return await client.beta.messages.parse({ model: MODEL, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", ...params });
    } catch (e) {
      last = e;
      if (!swap(e)) throw e;
    }
  }
  throw last;
}

function target(l) {
  if (l.kind === "projekt") {
    const rel = `brain/projekty/${l.project}.md`;
    return existsSync(join(BRAIN, rel)) ? rel : null;
  }
  return FILES[l.kind] || null;
}

function place(content, plan) {
  if (plan.action === "replace") {
    if (!plan.old.trim() || content.split(plan.old).length !== 2) throw new Error("fragment do zamiany nie występuje dokładnie raz");
    return { content: content.replace(plan.old, plan.new), old: plan.old, new: plan.new };
  }
  const add = plan.new.replace(/\s+$/, "");
  if (!add.trim()) throw new Error("pusty wpis");
  const lines = content.split("\n");
  let at = lines.length;
  while (at > 0 && !lines[at - 1].trim()) at--;
  const h = plan.section.trim();
  if (h) {
    const i = lines.findIndex((x) => x.trim() === h);
    if (i >= 0) {
      const lvl = (h.match(/^#+/) || ["##"])[0].length;
      let j = i + 1;
      while (j < lines.length && !((lines[j].match(/^(#+) /) || [])[1]?.length <= lvl)) j++;
      while (j > i + 1 && !lines[j - 1].trim()) j--;
      at = j;
    }
  }
  lines.splice(at, 0, add);
  return { content: lines.join("\n"), old: "", new: add };
}

function unplace(content, l) {
  if (!l.new || content.split(l.new).length !== 2) throw new Error("wpis zmienił się od zapisu");
  if (l.old) return content.replace(l.new, l.old);
  return content.includes(l.new + "\n") ? content.replace(l.new + "\n", "") : content.replace("\n" + l.new, "");
}

function commit(rel, msg) {
  execFileSync("git", ["-C", BRAIN, "add", "--", rel]);
  execFileSync("git", ["-C", BRAIN, "commit", "-q", "-m", msg, "--", rel]);
  const sha = execFileSync("git", ["-C", BRAIN, "rev-parse", "--short", "HEAD"]).toString().trim();
  if (!process.env.BRAINOS_NOPUSH) execFile(join(BRAIN, "brain/bin/agents"), ["--quiet"], () => execFile("git", ["-C", BRAIN, "push", "-q"], () => {}));
  return sha;
}

const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

async function write(l, log) {
  const rel = target(l);
  if (!rel) return { status: "failed", note: `Nie ma notatki projektu „${l.project}” w brainie.` };
  const abs = join(BRAIN, rel);
  const content = readFileSync(abs, "utf8");
  const rules = RULES[rel] || RULES.project;
  const prompt = [
    `Wpisujesz lekcję do brainu Jurka, wspólnego dla Claude'a, ChatGPT i jego dota. Plik: ${rel}.`,
    `Zasady tego pliku: ${rules}`,
    "",
    `Lekcja (rodzaj: ${l.kind}, od: ${SRC[l.src] || l.src}): ${l.text}`,
    l.why ? `Dlaczego: ${l.why}` : "",
    l.evidence ? `Dowód: ${l.evidence}` : "",
    "",
    "Co zrobić:",
    "- Plik już mówi to samo wystarczająco wprost: action=skip.",
    "- Jest punkt sprzeczny albo o tym samym: action=replace, old = dokładnie ten punkt skopiowany z pliku (całe linie, bez zmian), new = poprawiony punkt, który łączy stare z nowym.",
    "- Inaczej: action=append, section = dokładna linia nagłówka pasującej sekcji z pliku, new = jeden nowy punkt w formacie pliku.",
    "- Po polsku, zwięźle, w stylu pliku. Reguła ma działać w każdym projekcie, nie tylko w tym, z którego pochodzi. Nie ruszaj frontmattera. Bez em-dash.",
    "",
    "<plik>",
    content,
    "</plik>",
  ]
    .filter((x) => x !== "")
    .join("\n");
  let plan;
  let err = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await ask({ max_tokens: 8000, output_config: { effort: "medium", format: betaZodOutputFormat(Plan) }, messages: [{ role: "user", content: err ? `${prompt}\n\nPoprzednia próba nie dała się zastosować: ${err}. Popraw.` : prompt }] });
    if (r.stop_reason === "refusal" || !r.parsed_output) {
      err = "brak poprawnej odpowiedzi";
      continue;
    }
    plan = r.parsed_output;
    if (plan.action === "skip") return { status: "skipped", file: rel, note: plan.note };
    try {
      const done = place(content, plan);
      if (!/^---\n/.test(content) || /^---\n/.test(done.content)) {
        writeFileSync(abs, done.content);
        const sha = commit(rel, `lekcja: ${short(l.text, 70)}`);
        log("lesson", l.id, plan.action, rel, sha);
        return { status: "applied", file: rel, old: done.old, new: done.new, commit: sha, note: plan.note };
      }
      err = "zepsuty frontmatter";
    } catch (e) {
      err = e.message;
    }
  }
  return { status: "failed", file: rel, note: `Nie udało się wpisać: ${err}` };
}

async function undo(l, log) {
  const abs = join(BRAIN, l.file || "");
  if (!l.file || !existsSync(abs)) return { status: "stuck", note: "Plik lekcji zniknął." };
  try {
    writeFileSync(abs, unplace(readFileSync(abs, "utf8"), l));
    const sha = commit(l.file, `cofnięta lekcja: ${short(l.text, 60)}`);
    log("lesson undo", l.id, sha);
    return { status: "undone", commit: sha, note: "Cofnięte: wpis usunięty z brainu." };
  } catch (e) {
    return { status: "stuck", note: `Nie da się cofnąć automatycznie: ${e.message}. Wpis zostaje.` };
  }
}

export async function processLessons(log = () => {}) {
  if (!hasKey()) return 0;
  const r = await api("/l/open");
  if (!r.ok) throw new Error(`lessons ${r.status}`);
  let changed = 0;
  for (const l of r.data.lessons) {
    let res;
    try {
      res = l.status === "undo" ? await undo(l, log) : await write(l, log);
    } catch (e) {
      if (later(e)) {
        log("lesson later", l.id, e.message);
        break;
      }
      log("lesson error", l.id, e.message);
      res = { status: l.status === "undo" ? "stuck" : "failed", note: `Błąd: ${String(e.message).slice(0, 200)}` };
    }
    await api(`/l/${l.id}`, { method: "POST", body: res });
    if (res.status === "applied" || res.status === "undone") changed++;
  }
  return changed;
}

if (process.argv[1] && process.argv[1].endsWith("lessons.mjs")) console.log(`changed ${await processLessons(console.log)}`);
