// Brain OS agent on the Mac: races for queue requests Claude can do (runs Claude Code headless with the request and the map context, resumes the same session on replies), runs Codex on Jurek's ChatGPT subscription for requests addressed to Codex, does Mac actions (iMessages, reel approvals, reschedules), writes incoming lessons into the brain and keeps the cloud copy of the brain in sync.
import { spawn, execFile } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, appendFileSync, copyFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, basename } from "node:path";
import { api, openTask, loadMap, event, HOME } from "./bridge.mjs";
import { syncBrain } from "./brainsync.mjs";
import { processLessons } from "./lessons.mjs";

const CLAUDE = "/usr/local/bin/claude";
const CODEX = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex";
const CODEX_CWD = join(homedir(), "Downloads/AI/ChatGPT/Projects");
const CODEX_PROMPT = join(HOME, "codex-agent.md");
const CWD = join(homedir(), "Downloads/AI/Claude/Projects");
const SESS = join(HOME, "sessions.json");
const LOG = join(HOME, "agent.log");
const POLL = 5000;
const SYNC_EVERY = 60000;
const LESSON_EVERY = 15000;
const MAX_RUN = 25 * 60 * 1000;
const ONCE = process.argv.includes("--once");
const CHILD_ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("ANTHROPIC_")));
const ST = { live: "działa samo", ondemand: "na żądanie", rare: "rzadko używane", idle: "chodzi na próżno", manual: "ręcznie", sleep: "uśpione", dead: "martwe", wait: "czeka" };

const sessions = existsSync(SESS) ? JSON.parse(readFileSync(SESS, "utf8")) : {};
const saveSessions = () => writeFileSync(SESS, JSON.stringify(sessions));
const log = (...a) => appendFileSync(LOG, `${new Date().toISOString()} ${a.join(" ")}\n`);
let busy = false;
let codexBusy = false;
const macBusy = new Set();

function describeNode(task) {
  const map = loadMap();
  const c = task.data.ctx || {};
  if (task.node.startsWith("dom:")) {
    const d = map.domains.find((x) => `dom:${x.id}` === task.node);
    const items = map.nodes.filter((n) => d && n.domain === d.id).map((n) => `${n.name} ${n.level}% (${ST[n.status] || n.status})`);
    return `Dział w pajęczynie: ${d?.name || c.name}. ${d?.desc || ""}\nRzeczy w tym dziale: ${items.join(", ")}.`;
  }
  if (task.node === "brainos") return "Prośba wpisana na ekranie przeglądu, dotyczy całego Brain OS, nie jednej rzeczy.";
  if (task.node.startsWith("kal:")) return "Zadanie z kalendarza agentów w hali Gzowo Labs: Jurek ustawił je na stałą porę i ta pora właśnie przyszła. Zrób je teraz, bez dopytywania. Twoja odpowiedź pokaże się w hali.";
  if (task.node.startsWith("rolka:")) return "Rolka z linii filmów w hali Gzowo Labs. Twoje pytanie albo odpowiedź pokaże się Jurkowi w karcie tej rolki, więc pisz krótko jak w czacie.";
  if (task.node === "hala" || task.node.startsWith("hala:")) return "Rozmowa z hali Gzowo Labs (widok 3D w Brain OS). Twoja odpowiedź pokaże się w dymku nad Twoim biurkiem i w Twojej karcie, więc pisz jak w czacie.";
  const n = map.nodes.find((x) => x.id === task.node);
  if (!n) return `Rzecz: ${c.name || task.node}${c.domain ? `, dział ${c.domain}` : ""}.`;
  const d = map.domains.find((x) => x.id === n.domain);
  const lines = [`Rzecz w pajęczynie: ${n.name}${n.sub ? ` (${n.sub})` : ""}, dział ${d?.name || n.domain}, automatyzacja ${n.level}%, ${ST[n.status] || n.status}.`];
  if (n.tag) lines.push(`Opis: ${n.tag}`);
  if (n.how?.length) lines.push("Jak działa teraz:\n" + n.how.map(([k, v]) => `- ${k}: ${v}`).join("\n"));
  if (n.where?.length) lines.push(`Gdzie: ${n.where.join("; ")}`);
  if (n.when) lines.push(`Kiedy: ${n.when}`);
  if (n.engine) lines.push(`Silnik: ${n.engine}`);
  if (n.you?.length) lines.push("Co zostaje Jurkowi:\n" + n.you.map((x) => `- ${x}`).join("\n"));
  if (n.next) lines.push(`Następny krok według mapy: ${n.next}`);
  return lines.join("\n");
}

function firstPrompt(task) {
  const from =
    task.src === "houston"
      ? "Wiadomość od Houstona (dot Jurka w ChatGPT), nie od Jurka. Odpowiadasz Houstonowi, Jurek widzi tę rozmowę w Brain OS."
      : task.node === "hala" || task.node.startsWith("hala:")
        ? "Jurek pisze do Ciebie z hali Gzowo Labs w Brain OS."
        : "Prośba od Jurka, wpisana w Brain OS przy tej rzeczy.";
  const later = task.events.filter((e) => e.kind === "reply").map((e) => `- ${e.who === "jurek" ? "Jurek" : e.who} dopisał: ${e.data.text}`);
  return [
    "Jesteś Claude, agent Jurka w Brain OS (brain.gzowo.fun), pajęczynie jego automatyzacji. Prośby z Brain OS biorą w wyścigu Claude (Ty, na Macu Jurka) i Houston (dot Jurka w ChatGPT: WhatsApp, 3 skrzynki Gmail, kalendarz, Allegro, Glovo). Tę wziąłeś Ty.",
    "",
    `Skąd: ${from}`,
    describeNode(task),
    "",
    "Zasady (decyzja Jurka z 2026-12-10):",
    "- Rób od razu i sam, na prawdziwych danych. Maile i wiadomości wysyłasz w imieniu Jurka bez podglądu: maile przez gog (styl i konta opisuje skill mail), iMessage przez osascript w Wiadomościach.",
    "- Zatrzymaj się tylko przy płatnościach, zakupach, usuwaniu i hasłach. Wtedy nic nie rób i zacznij odpowiedź od „PYTANIE:”. Tak samo, gdy bez Jurka się nie da.",
    "- Do Houstona piszesz komendą `brainos houston \"treść\"`, wiadomość jest podpisana jako od Claude'a. Odpowiedź dostaniesz z `--czekaj 300` albo później przez `brainos watek ID`.",
    "- Jeśli zmieniłeś, jak ta rzecz działa (np. podłączyłeś nowy automat), zaktualizuj jej wpis w `~/Downloads/AI/Claude/Projects/Brain OS/Niepotrzebne/private/data.json` (level, status, how, you, next), przebuduj `node tools/build.mjs` w folderze Brain OS, podbij `?v=` w index.html i wypchnij repo brain-os. Ta prośba jest zgodą Jurka na ten deploy.",
    "- Odpowiedź końcowa trafia na stronę do panelu tej rzeczy: krótko po polsku, co zrobiłeś albo odpowiedź na pytanie. Bez nagłówków, najwyżej ok. 8 zdań.",
    "",
    `Treść: „${task.data.text}”`,
    ...(later.length ? ["", "Dopiski w wątku:", ...later] : []),
  ].join("\n");
}

function followPrompt(task, who = "claude") {
  const lastAgent = task.events.map((e, i) => [e, i]).filter(([e]) => e.who === who && e.kind !== "progress").pop();
  const after = task.events.slice(lastAgent ? lastAgent[1] + 1 : 0).filter((e) => e.kind === "reply");
  if (!after.length) return "Twoje poprzednie uruchomienie zostało przerwane. Dokończ prośbę i napisz odpowiedź końcową.";
  return after.map((e) => `${e.who === "jurek" ? "Jurek" : e.who} odpisał w Brain OS: „${e.data.text}”`).join("\n") + "\nZrób, o co prosi, według tych samych zasad, i napisz odpowiedź końcową.";
}

function toolLabel(c) {
  const i = c.input || {};
  if (c.name === "Bash") return i.description || String(i.command || "").slice(0, 80);
  if (["Read", "Edit", "Write"].includes(c.name)) return `${c.name === "Read" ? "Czyta" : "Zmienia"} ${basename(String(i.file_path || ""))}`;
  if (c.name === "WebSearch") return `Szuka: ${String(i.query || "").slice(0, 70)}`;
  if (c.name === "WebFetch") return `Czyta stronę ${String(i.url || "").replace(/^https?:\/\//, "").slice(0, 50)}`;
  if (c.name === "Skill") return `Skill ${i.skill || ""}`;
  if (c.name === "Agent" || c.name === "Task") return `Subagent: ${i.description || ""}`;
  return c.name.replace(/^mcp__/, "").replace(/__/g, " ");
}

function runClaude(prompt, resume, onTool) {
  return new Promise((resolve) => {
    const args = ["-p", prompt, "--output-format", "stream-json", "--verbose", "--permission-mode", "bypassPermissions"];
    if (resume) args.push("--resume", resume);
    const p = spawn(CLAUDE, args, { cwd: CWD, env: CHILD_ENV, stdio: ["ignore", "pipe", "pipe"] });
    let buf = "";
    let err = "";
    let result = null;
    let session = null;
    const timer = setTimeout(() => p.kill("SIGTERM"), MAX_RUN);
    p.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let j;
        try {
          j = JSON.parse(line);
        } catch {
          continue;
        }
        if (j.session_id) session = j.session_id;
        if (j.type === "assistant") for (const c of j.message?.content || []) if (c.type === "tool_use") onTool(toolLabel(c));
        if (j.type === "result") result = j;
      }
    });
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, result, session, err: err.slice(-1500) });
    });
  });
}

async function doClaude(task) {
  busy = true;
  log("claude take", task.id, task.node, task.status);
  try {
    const resume = sessions[task.id];
    const isFollow = !!resume && task.events.some((e) => e.who === "claude" && (e.kind === "answer" || e.kind === "question"));
    const prompt = isFollow ? followPrompt(task) : firstPrompt(task);
    await event(task.id, "claude", "progress", isFollow ? "Czyta odpowiedź" : "Bierze się do roboty", "taken");
    let last = 0;
    let pending = null;
    let timer = null;
    const onTool = (label) => {
      pending = label;
      const wait = Math.max(0, 3000 - (Date.now() - last));
      if (timer) return;
      timer = setTimeout(async () => {
        timer = null;
        last = Date.now();
        const l = pending;
        pending = null;
        await event(task.id, "claude", "progress", l, "taken").catch(() => {});
      }, wait);
    };
    const r = await runClaude(prompt, isFollow ? resume : null, onTool);
    if (timer) clearTimeout(timer);
    if (r.session) {
      sessions[task.id] = r.session;
      saveSessions();
    }
    const text = String(r.result?.result || "").trim();
    if (!r.result || r.result.is_error || !text) {
      const why = /not logged in|\/login/i.test(text + r.err)
        ? "Claude Code na Macu nie jest zalogowany. Uruchom w terminalu: claude auth login, a potem odpisz tu „jeszcze raz”."
        : r.result?.subtype === "error_max_turns"
          ? "Za dużo kroków."
          : r.code === null || r.code === 143
            ? "Przekroczony czas (25 min)."
            : text || (r.err || "Brak odpowiedzi.").split("\n").filter(Boolean).pop();
      await event(task.id, "claude", "error", `Nie wyszło: ${why}`, "failed");
      log("claude fail", task.id, r.code, why);
      return;
    }
    const q = /^PYTANIE:\s*/i.test(text);
    await event(task.id, "claude", q ? "question" : "answer", text.replace(/^PYTANIE:\s*/i, ""), q ? "needs" : "done");
    log("claude done", task.id, q ? "question" : "answer", r.result.total_cost_usd ?? "");
  } catch (e) {
    log("claude crash", task.id, e.message);
    await event(task.id, "claude", "error", `Nie wyszło: ${e.message}`, "failed").catch(() => {});
  } finally {
    busy = false;
  }
}

function codexPrompt(task, follow) {
  if (follow) return followPrompt(task, "codex").replace("według tych samych zasad", "według zasad z instrukcji");
  const from = task.src === "houston" ? "Wiadomość od Houstona (dot Jurka w ChatGPT), nie od Jurka." : task.node.startsWith("hala:") ? "Jurek pisze do Ciebie z hali Gzowo Labs." : "Prośba od Jurka z Brain OS.";
  const later = task.events.filter((e) => e.kind === "reply").map((e) => `- ${e.who === "jurek" ? "Jurek" : e.who} dopisał: ${e.data.text}`);
  return [from, task.node.startsWith("hala:") ? "" : describeNode(task), "", `Treść: „${task.data.text}”`, ...(later.length ? ["", "Dopiski w wątku:", ...later] : [])].join("\n");
}

function codexLabel(item) {
  if (item.type === "command_execution") return String(item.command || "").replace(/^\/bin\/zsh -lc '?|'$/g, "").slice(0, 80);
  if (item.type === "file_change") return `Zmienia ${(item.changes || []).map((c) => basename(String(c.path || ""))).slice(0, 3).join(", ") || "pliki"}`;
  if (item.type === "web_search") return `Szuka: ${String(item.query || "").slice(0, 70)}`;
  if (item.type === "mcp_tool_call") return `${item.server || ""} ${item.tool || ""}`.trim();
  return null;
}

function runCodex(prompt, thread, onTool) {
  return new Promise((resolve) => {
    const base = ["--json", "--skip-git-repo-check", "--ignore-user-config", "-c", `model_instructions_file="${CODEX_PROMPT}"`, "-c", 'sandbox_mode="danger-full-access"', "-c", 'approval_policy="never"', "-c", 'model_reasoning_effort="medium"'];
    const args = thread ? ["exec", "resume", ...base, thread, prompt] : ["exec", ...base, "-C", CODEX_CWD, prompt];
    const p = spawn(CODEX, args, { cwd: CODEX_CWD, env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let buf = "";
    let err = "";
    let answer = null;
    let id = thread;
    let failed = null;
    const timer = setTimeout(() => p.kill("SIGTERM"), MAX_RUN);
    p.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let j;
        try {
          j = JSON.parse(line);
        } catch {
          continue;
        }
        if (j.type === "thread.started") id = j.thread_id;
        if (j.type === "item.started" || j.type === "item.completed") {
          const it = j.item || {};
          if (it.type === "agent_message" && j.type === "item.completed") answer = it.text;
          else if (j.type === "item.started") {
            const l = codexLabel(it);
            if (l) onTool(l);
          }
        }
        if (j.type === "turn.failed" || j.type === "error") failed = j.error?.message || j.message || "błąd Codexa";
      }
    });
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, answer, thread: id, failed, err: err.slice(-1500) });
    });
  });
}

async function doCodex(task) {
  codexBusy = true;
  log("codex take", task.id, task.node, task.status);
  try {
    copyFileSync(new URL("./codex-agent.md", import.meta.url), CODEX_PROMPT);
  } catch {}
  try {
    const key = `codex:${task.id}`;
    const thread = sessions[key];
    const isFollow = !!thread && task.events.some((e) => e.who === "codex" && (e.kind === "answer" || e.kind === "question"));
    await event(task.id, "codex", "progress", isFollow ? "Czyta odpowiedź" : "Bierze się do roboty", "taken");
    const throttle = progress(task.id, "codex");
    const r = await runCodex(codexPrompt(task, isFollow), isFollow ? thread : null, throttle.push);
    throttle.stop();
    if (r.thread) {
      sessions[key] = r.thread;
      saveSessions();
    }
    const text = String(r.answer || "").trim();
    if (!text || r.failed) {
      const raw = `${r.failed || ""} ${r.err}`;
      const why = /usage limit|rate limit|429/i.test(raw) ? "Limit subskrypcji ChatGPT na teraz się skończył. Spróbuj później." : /login|auth|401/i.test(raw) ? "Codex nie jest zalogowany do ChatGPT. Otwórz apkę ChatGPT i zaloguj się." : r.code === null || r.code === 143 ? "Przekroczony czas (25 min)." : (r.failed || r.err.split("\n").filter(Boolean).pop() || "Brak odpowiedzi.").slice(0, 300);
      await event(task.id, "codex", "error", `Nie wyszło: ${why}`, "failed");
      log("codex fail", task.id, r.code, why);
      return;
    }
    const q = /^PYTANIE:\s*/i.test(text);
    await event(task.id, "codex", q ? "question" : "answer", text.replace(/^PYTANIE:\s*/i, ""), q ? "needs" : "done");
    log("codex done", task.id, q ? "question" : "answer");
  } catch (e) {
    log("codex crash", task.id, e.message);
    await event(task.id, "codex", "error", `Nie wyszło: ${e.message}`, "failed").catch(() => {});
  } finally {
    codexBusy = false;
  }
}

function progress(id, who) {
  let last = 0;
  let pending = null;
  let timer = null;
  return {
    push(label) {
      pending = label;
      if (timer) return;
      timer = setTimeout(async () => {
        timer = null;
        last = Date.now();
        const l = pending;
        pending = null;
        await event(id, who, "progress", l, "taken").catch(() => {});
      }, Math.max(0, 3000 - (Date.now() - last)));
    },
    stop() {
      if (timer) clearTimeout(timer);
    },
  };
}

function osa(script, args) {
  return new Promise((resolve) => execFile("/usr/bin/osascript", ["-e", script, ...args], { timeout: 30000 }, (err, out, serr) => resolve({ ok: !err, out: String(out).trim(), err: String(serr || err?.message || "").trim() })));
}

const FIND_CONTACT = `on run argv
set q to item 1 of argv
set outList to {}
tell application "Contacts"
repeat with p in (every person whose name contains q)
repeat with ph in phones of p
set end of outList to (name of p) & "|" & (value of ph)
end repeat
repeat with em in emails of p
set end of outList to (name of p) & "|" & (value of em)
end repeat
end repeat
end tell
set AppleScript's text item delimiters to linefeed
return outList as text
end run`;

const SEND = `on run argv
set target to item 1 of argv
set msg to item 2 of argv
tell application "Messages"
set svc to 1st account whose service type = iMessage
send msg to participant target of svc
end tell
end run`;

async function doMac(task) {
  macBusy.add(task.id);
  try {
    const a = task.data.action || {};
    if (a.type === "reel-approve") return await reelApprove(task, a);
    if (a.type === "reschedule") return await reschedule(task, a);
    if (a.type !== "imessage") {
      await event(task.id, "mac", "error", "Nieznana akcja dla Maca.", "failed");
      return;
    }
    let to = String(a.to || "").trim();
    let label = to;
    if (!/^\+?[\d\s()-]{6,}$/.test(to) && !to.includes("@")) {
      const r = await osa(FIND_CONTACT, [to]);
      const hits = r.out ? r.out.split("\n").map((l) => l.split("|")) : [];
      const people = [...new Set(hits.map((h) => h[0]))];
      if (!hits.length) {
        await event(task.id, "mac", "error", `Nie ma w Kontaktach nikogo pasującego do „${to}”.`, "failed");
        return;
      }
      if (people.length > 1) {
        await event(task.id, "mac", "error", `„${to}” pasuje do kilku osób: ${people.slice(0, 6).join(", ")}. Podaj dokładniej.`, "failed");
        return;
      }
      const phone = hits.find((h) => /\d{6,}/.test(h[1].replace(/\D/g, ""))) || hits[0];
      to = phone[1].replace(/[^\d+@.a-zA-Z_-]/g, "");
      label = `${people[0]} (${phone[1]})`;
    }
    const s = await osa(SEND, [to, a.text]);
    if (!s.ok) {
      await event(task.id, "mac", "error", `iMessage nie poszedł: ${s.err.slice(0, 200)}`, "failed");
      log("mac fail", task.id, s.err.slice(0, 200));
      return;
    }
    await event(task.id, "mac", "answer", `Wysłane z iMessage Jurka do: ${label}.`, "done");
    log("mac sent", task.id);
  } finally {
    macBusy.delete(task.id);
  }
}

async function reelApprove(task, a) {
  const src = String(a.file || "");
  if (!existsSync(src)) {
    await event(task.id, "mac", "error", `Nie ma pliku rolki: ${src}`, "failed");
    return;
  }
  const dir = join(homedir(), "Downloads/AI/Claude/Videos-To-Post");
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, basename(src));
  if (!existsSync(dest)) copyFileSync(src, dest);
  await event(task.id, "mac", "answer", `Rolka „${a.title}” zatwierdzona i czeka w kolejce do publikacji (Videos-To-Post). Post planujesz z Claude'em, gdy zatwierdzisz podpis i godzinę.`, "done");
  log("mac reel", task.id, basename(src));
}

function plistJSON(path) {
  return new Promise((resolve) => execFile("/usr/bin/plutil", ["-convert", "json", "-o", "-", path], (err, out) => resolve(err ? null : JSON.parse(out))));
}

async function reschedule(task, a) {
  const label = String(a.id || "");
  const path = join(homedir(), "Library/LaunchAgents", `${label}.plist`);
  if (!/^(fun|com)\.gzowo\.[\w.-]+$/.test(label) || !existsSync(path)) {
    await event(task.id, "mac", "error", label.startsWith("claude:") ? "Zadania cykliczne apki Claude przestawiasz w apce Claude (Zaplanowane). Tego nie da się przestawić z hali." : `Nie ma takiego automatu: ${label}`, "failed");
    return;
  }
  const p = await plistJSON(path);
  const cur = Array.isArray(p?.StartCalendarInterval) ? null : p?.StartCalendarInterval;
  if (!cur || cur.Hour == null) {
    await event(task.id, "mac", "error", "Ten automat nie chodzi o stałej godzinie, więc nie ma czego przestawić.", "failed");
    return;
  }
  const set = (k, v) => new Promise((res) => execFile("/usr/bin/plutil", ["-replace", `StartCalendarInterval.${k}`, "-integer", String(v), path], (err) => res(!err)));
  const ok = (await set("Hour", a.hour)) && (await set("Minute", a.minute)) && (a.weekday == null || (await set("Weekday", a.weekday)));
  if (!ok) {
    await event(task.id, "mac", "error", "Nie udało się zapisać nowej godziny.", "failed");
    return;
  }
  const uid = process.getuid();
  await new Promise((res) => execFile("/bin/launchctl", ["bootout", `gui/${uid}/${label}`], () => res()));
  await new Promise((res) => execFile("/bin/launchctl", ["bootstrap", `gui/${uid}`, path], () => res()));
  const hh = `${String(a.hour).padStart(2, "0")}:${String(a.minute).padStart(2, "0")}`;
  await event(task.id, "mac", "answer", `Przestawione: ${label} chodzi teraz o ${hh}.`, "done");
  log("mac reschedule", label, hh);
}

let authOk = false;
let authAt = 0;
function checkAuth() {
  return new Promise((resolve) =>
    execFile(CLAUDE, ["auth", "status", "--json"], { timeout: 20000, env: CHILD_ENV }, (err, out) => {
      let ok = false;
      try {
        ok = JSON.parse(out).loggedIn === true;
      } catch {}
      if (ok !== authOk) log("claude auth", ok ? "ok" : "logged out");
      authOk = ok;
      authAt = Date.now();
      resolve(ok);
    })
  );
}

let brainBusy = false;
let syncAt = 0;
let lessonAt = 0;
async function brainTick() {
  if (brainBusy) return;
  brainBusy = true;
  try {
    const now = Date.now();
    let changed = 0;
    if (now - lessonAt >= LESSON_EVERY) {
      lessonAt = now;
      changed = await processLessons(log);
    }
    if (changed || now - syncAt >= SYNC_EVERY) {
      syncAt = now;
      await syncBrain(log);
    }
  } catch (e) {
    log("brain", e.message);
  } finally {
    brainBusy = false;
  }
}

let schedAt = 0;

async function tick() {
  if (Date.now() - schedAt > 30000) {
    schedAt = Date.now();
    await api("/h/sched/tick", { method: "POST", body: {} }).catch(() => {});
  }
  if (Date.now() - authAt > (authOk ? 600000 : 60000)) await checkAuth();
  const r = await api(`/t/open?agent=${authOk ? "claude,mac,codex" : "mac,codex"}`);
  if (!r.ok) {
    log("poll", r.status);
    return;
  }
  for (const raw of r.data.tasks) {
    const isMac = raw.agents.split(",").includes("mac") && (raw.status === "new" || raw.agent === "mac");
    if (isMac) {
      if (macBusy.has(raw.id)) continue;
      const c = await api(`/t/${raw.id}/claim`, { method: "POST", body: { agent: "mac" } });
      if (!c.ok) continue;
      doMac(await openTask(raw));
      continue;
    }
    const forCodex = raw.agent === "codex" || (raw.status === "new" && raw.agents.split(",").includes("codex") && !(authOk && raw.agents.split(",").includes("claude")));
    if (forCodex) {
      if (codexBusy) continue;
      const c = await api(`/t/${raw.id}/claim`, { method: "POST", body: { agent: "codex" } });
      if (!c.ok) continue;
      const t = await openTask(raw);
      if (ONCE) await doCodex(t);
      else doCodex(t);
      continue;
    }
    if (busy || !raw.agents.split(",").includes("claude")) continue;
    const c = await api(`/t/${raw.id}/claim`, { method: "POST", body: { agent: "claude" } });
    if (!c.ok) continue;
    const t = await openTask(raw);
    if (ONCE) await doClaude(t);
    else doClaude(t);
  }
}

log("start", ONCE ? "once" : "loop");
if (ONCE) {
  await Promise.all([tick(), brainTick()]);
  while (busy || codexBusy || macBusy.size) await new Promise((r) => setTimeout(r, 500));
} else {
  for (;;) {
    brainTick();
    try {
      await tick();
    } catch (e) {
      log("tick", e.message);
    }
    await new Promise((r) => setTimeout(r, POLL));
  }
}
