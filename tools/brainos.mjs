// brainos: talk to Jurek's agents through the Brain OS queue from any Claude session. Messages to Houston are signed as coming from Claude.
import { api, seal, openTask, newId } from "./bridge.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const WHO = { jurek: "Jurek", claude: "Claude", houston: "Houston", mac: "Mac" };
const STATUS = { new: "czeka", taken: "w toku", followup: "odpisano", needs: "pyta", done: "zrobione", failed: "nie wyszło", cancelled: "anulowane" };

function flag(name) {
  const i = rest.indexOf(name);
  if (i < 0) return null;
  const v = rest[i + 1];
  rest.splice(i, 2);
  return v;
}

function show(t) {
  const lines = [`#${t.id} · ${WHO[t.src]} → ${t.agent ? WHO[t.agent] : t.agents.split(",").map((a) => WHO[a]).join(" / ")} · ${STATUS[t.status] || t.status} · ${t.node}`, `  ${t.data.text || ""}`];
  for (const e of t.events) if (e.kind !== "progress" || e === t.events[t.events.length - 1]) lines.push(`  ${WHO[e.who] || e.who}${e.kind === "progress" ? " (teraz)" : e.kind === "question" ? " pyta" : ""}: ${e.data.text || ""}`);
  return lines.join("\n");
}

async function wait(id, secs) {
  const end = Date.now() + secs * 1000;
  while (Date.now() < end) {
    const r = await api(`/t/${id}`);
    if (r.ok && ["done", "needs", "failed", "cancelled"].includes(r.data.task.status)) return openTask(r.data.task);
    await new Promise((res) => setTimeout(res, 10000));
  }
  return null;
}

async function send(target, text, extra = {}) {
  const id = newId();
  const node = extra.node || (target === "houston" ? "houston" : "claudecode");
  const ctx = target === "houston" ? { name: "Houston", domain: "Asystenci", from: "claude" } : { name: "Claude Code", domain: "Kod i deploy" };
  const r = await api("/t", { method: "POST", body: { id, node, agents: extra.agents || [target], src: extra.src || "claude", body: await seal({ text, ctx, ...(extra.action ? { action: extra.action } : {}) }) } });
  if (!r.ok) throw new Error(`queue ${r.status} ${r.text}`);
  return id;
}

if (cmd === "houston") {
  const secs = Number(flag("--czekaj") || 0);
  const text = rest.join(" ").trim();
  if (!text) throw new Error('usage: brainos houston "treść" [--czekaj SEK]');
  const id = await send("houston", text);
  console.log(`#${id} wysłane do Houstona (podpisane: od Claude'a). Houston zagląda przy zdarzeniu albo przeglądzie.`);
  if (secs) {
    const t = await wait(id, secs);
    console.log(t ? show(t) : `Brak odpowiedzi w ${secs} s. Sprawdź później: brainos watek ${id}`);
  }
} else if (cmd === "imessage") {
  const [to, ...words] = rest;
  const text = words.join(" ").trim();
  if (!to || !text) throw new Error('usage: brainos imessage "odbiorca" "treść"');
  const id = await send("mac", `iMessage do ${to}: ${text}`, { node: "imessage", agents: ["mac"], action: { type: "imessage", to, text } });
  console.log(`#${id} w kolejce Maca.`);
} else if (cmd === "watek") {
  const r = await api(`/t/${String(rest[0] || "").replace(/^#/, "")}`);
  if (!r.ok) throw new Error(`nie ma takiego wątku (${r.status})`);
  console.log(show(await openTask(r.data.task)));
} else if (cmd === "lista" || !cmd) {
  const r = await api("/t?since=0");
  if (!r.ok) throw new Error(`queue ${r.status}`);
  const tasks = await Promise.all(r.data.tasks.slice(0, Number(rest[0]) || 12).map(openTask));
  console.log(tasks.length ? tasks.map(show).join("\n\n") : "Pusto.");
  const seen = r.data.seen || {};
  const ago = (k) => (seen[k] ? `${Math.round((r.data.now - seen[k]) / 60000)} min temu` : "nigdy");
  console.log(`\nOstatnio widziani: Claude ${ago("claude")}, Houston ${ago("houston")}, Mac ${ago("mac")}.`);
} else {
  console.log('brainos houston "treść" [--czekaj SEK] | brainos imessage "odbiorca" "treść" | brainos watek ID | brainos lista [N]');
}
