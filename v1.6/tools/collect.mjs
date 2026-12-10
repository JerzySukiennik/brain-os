// Brain OS collector: checks what runs on the Mac, the HP, the websites and the training chain, encrypts the result with the map key and sends it to the brain-os Worker. Runs every 10 min from launchd (fun.gzowo.brainos.collect).
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { webcrypto as crypto, randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

const HOME = homedir();
const KEY_HEX = readFileSync(join(HOME, ".brain-os", "key"), "utf8").trim();
const TOKEN = process.env.BRAINOS_API_KEY;
const URL_PUT = "https://brain-os.kalakasanyt.workers.dev/s";
const KEYS = join(HOME, ".claude/brain/bin/keys");
const RELAY = join(HOME, ".claude/brain/hp-relay/client.mjs");
const DRY = process.argv.includes("--dry");

const checks = {};
const set = (id, s, t) => (checks[id] = { s, t });

function run(cmd, args, timeout = 15000) {
  return new Promise((res) => {
    execFile(cmd, args, { timeout, maxBuffer: 4 << 20 }, (err, stdout, stderr) => res({ ok: !err, out: String(stdout || ""), err: String(stderr || ""), code: err?.code }));
  });
}

function port(host, p, timeout = 1500) {
  return new Promise((res) => {
    const s = createConnection({ host, port: p });
    const done = (v) => {
      s.destroy();
      res(v);
    };
    s.setTimeout(timeout, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}

async function http(url, timeout = 8000) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(Math.round(timeout)), redirect: "follow" });
    return r.status;
  } catch {
    return 0;
  }
}

async function mac() {
  const { out } = await run("/bin/launchctl", ["list"]);
  const agents = new Map(
    out
      .split("\n")
      .slice(1)
      .map((l) => l.trim().split(/\s+/))
      .filter((p) => p.length === 3)
      .map(([pid, code, label]) => [label, { pid: pid === "-" ? null : pid, code: Number(code) }])
  );
  const concierge = agents.get("fun.gzowo.concierge");
  const island = agents.get("fun.gzowo.concierge.mac");
  if (concierge?.pid) set("concierge", "ok", `Host chodzi${island?.pid ? ", wyspa otwarta" : ", wyspa zamknięta"}`);
  else set("concierge", "err", "Host Concierge nie chodzi");
  const pilot = agents.get("fun.gzowo.valet.pilot");
  set("valet", pilot?.pid ? "warn" : "off", pilot?.pid ? "Hub pilota dalej chodzi na Macu" : "Hub pilota wyłączony");
  const keeper = (name, file) => {
    let last = "";
    try {
      last = readFileSync(join(HOME, file), "utf8").split("\n").filter((l) => /^\d{4}-\d\d-\d\d \d\d:\d\d /.test(l)).pop() || "";
    } catch {}
    const m = last.match(/^(\S+ \S+) (.+?), (\d+) h left/);
    if (!m) return { name, s: "warn", t: `${name}: brak dziennika` };
    const ageH = (Date.now() - Date.parse(m[1].replace(" ", "T"))) / 36e5;
    const left = Math.round(Number(m[3]) - ageH);
    const failed = /failed/.test(m[2]) || left <= 0;
    const why = /failed/.test(m[2]) ? "odnowienie nieudane" : m[2].replace("phone locked", "telefon zablokowany").replace("phone not in reach", "telefon poza zasięgiem").replace("renewed", "odnowiony");
    return { name, s: failed ? "err" : left < 24 ? "warn" : "ok", t: `${name}: ${why}, ${left > 0 ? `profil jeszcze ${left} h` : "profil wygasł"}` };
  };
  const ks = [keeper("Helix", ".helix-ios/renew.log"), keeper("OTTO", ".otto-ios/refresh.log")];
  const xcodeAcct = /No Accounts/.test((() => { try { return readFileSync(join(HOME, ".helix-ios/renew.log"), "utf8").slice(-4000); } catch { return ""; } })());
  const worst = ks.some((k) => k.s === "err") ? "err" : ks.some((k) => k.s === "warn") ? "warn" : "ok";
  set("ioskeepers", worst, ks.map((k) => k.t).join("; ") + (xcodeAcct ? ". Xcode nie ma zalogowanego konta Apple" : ""));
  const radarr = await port("127.0.0.1", 7878);
  const prowlarr = await port("127.0.0.1", 9696);
  set("radarr", radarr ? "ok" : "off", radarr ? `Radarr otwarty${prowlarr ? ", Prowlarr też" : ""}` : "Wyłączone, trzeba odpalić ręcznie");
  const { out: log } = await run("/usr/bin/git", ["-C", join(HOME, ".claude"), "log", "-1", "--format=%ct"]);
  const ts = Number(log.trim()) * 1000;
  if (ts) set("brain", "ok", `Ostatni zapis brainu ${new Date(ts).toLocaleString("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`);
}

async function web() {
  const [site, zakupy, dropcut, board, pupka, otto] = await Promise.all(
    ["https://gzowo.fun", "https://zakupy.gzowo.fun", "https://dropcut.gzowo.fun", "https://board.gzowo.fun", "https://pupka.gzowo.fun", "https://otto-brain.kalakasanyt.workers.dev/"].map((u) => http(u))
  );
  set("site", site === 200 ? "ok" : "err", site === 200 ? "gzowo.fun odpowiada" : `gzowo.fun: ${site || "brak odpowiedzi"}`);
  set("zakupy", zakupy === 200 ? "ok" : "err", zakupy === 200 ? "Strona odpowiada" : `Strona: ${zakupy || "brak odpowiedzi"}`);
  const pagesOk = [board, pupka, site].filter((c) => c === 200).length;
  set("pages", pagesOk === 3 ? "ok" : "err", `${pagesOk} z 3 sprawdzanych subdomen odpowiada`);
  checks._dropcutWeb = dropcut;
  checks._otto = otto;
  const home = await http("http://10.69.5.4:2090/", 2500);
  set("gzowohome", home ? "ok" : "off", home ? "Dashboard odpowiada" : "Poza zasięgiem (Mac nie jest w sieci w Gzowie)");
  const petite = await port("MacPetite.local", 22, 2000);
  set("macpetite", petite ? "ok" : "off", petite ? "Odpowiada w sieci" : "Nie odpowiada w sieci");
}

async function lanIp() {
  const { out } = await run("/usr/bin/dscacheutil", ["-q", "host", "-a", "name", "MACNOTBOOK.local"], 4000);
  const m = out.match(/ip_address:\s*(\S+)/);
  if (!m) return null;
  return (await port(m[1], 22, 1500)) ? m[1] : null;
}

async function hp() {
  const ip = await lanIp();
  const direct = ip ? ["-o", `HostName=${ip}`, "-o", "HostKeyAlias=macnotbook.local"] : [];
  const routes = [
    { via: "domowe Wi-Fi", args: ["-o", "ConnectTimeout=7", "-o", "BatchMode=yes", ...direct] },
    { via: "przekaźnik", args: ["-o", "ConnectTimeout=25", "-o", "BatchMode=yes", "-o", "HostKeyAlias=macnotbook.local", "-o", `ProxyCommand=${KEYS} run hprelay -- node ${RELAY}`] },
  ];
  const script = `$ProgressPreference='SilentlyContinue'
$t = @{}; foreach ($n in 'mausbot','mauscal','mausmedia','mauswa','dropcut-studio','hp-relay') { $x = Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue; $t[$n] = if ($x) { [string]$x.State } else { 'missing' } }
$ports = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -in 21440,21441,8799 } | ForEach-Object { $_.LocalPort })
$rb = @(Get-Process -Name RobloxPlayerBeta -ErrorAction SilentlyContinue).Count
$ram = [math]::Round((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1024)
$disk = [math]::Round((Get-PSDrive C).Free / 1GB)
@{ tasks = $t; ports = $ports; roblox = $rb; ram = $ram; disk = $disk } | ConvertTo-Json -Compress`;
  const enc = Buffer.from(script, "utf16le").toString("base64");
  let line;
  let via;
  for (const route of routes) {
    const r = await run("/usr/bin/ssh", [...route.args, "MACNOTBOOK.local", `powershell -NoProfile -NonInteractive -EncodedCommand ${enc}`], 60000);
    line = r.out.split("\n").find((l) => l.trim().startsWith("{"));
    via = route.via;
    if (line) break;
  }
  if (!line) {
    set("hp", "err", "Nie odpowiada ani w Wi-Fi, ani przez przekaźnik: wyłączony albo bez internetu");
    for (const id of ["relay", "mausbot", "roblox", "dropcut"]) set(id, "warn", "Nie wiadomo, HP nie odpowiada");
    const ottoBrain = [200, 401, 404].includes(checks._otto);
    set("otto", ottoBrain ? "warn" : "err", `Mózg ${ottoBrain ? "odpowiada" : "nie odpowiada"}, łącze na HP nieosiągalne`);
    return;
  }
  const j = JSON.parse(line);
  set("hp", j.ram < 300 ? "warn" : "ok", `Odpowiada (${via}), wolny RAM ${j.ram} MB, dysk ${j.disk} GB`);
  set("relay", j.tasks["hp-relay"] === "Running" ? "ok" : "err", j.tasks["hp-relay"] === "Running" ? "Zadanie hp-relay chodzi" : `hp-relay: ${j.tasks["hp-relay"]}`);
  const maus = ["mausbot", "mauscal", "mausmedia"].filter((n) => j.tasks[n] === "Running");
  set("mausbot", maus.length ? "warn" : "off", maus.length ? `Chodzi ${maus.length} z 3 zadań (${maus.join(", ")}), choć nieużywany` : "Zadania MausBota zatrzymane");
  set("roblox", j.roblox ? "ok" : "off", j.roblox ? "Roblox farmi na HP" : "Roblox nie chodzi");
  const ottoLink = (j.ports || []).includes(21440);
  const ottoBrain = checks._otto === 200 || checks._otto === 401 || checks._otto === 404;
  set("otto", ottoBrain && ottoLink ? "ok" : ottoBrain ? "warn" : "err", `Mózg ${ottoBrain ? "odpowiada" : "nie odpowiada"}, łącze na HP ${ottoLink ? "chodzi" : "nie chodzi"}`);
  const studio = j.tasks["dropcut-studio"] === "Running";
  const dweb = checks._dropcutWeb === 200;
  set("dropcut", studio && dweb ? "ok" : "err", `Studio na HP ${studio ? "chodzi" : "nie chodzi"}, apka ${dweb ? "odpowiada" : "nie odpowiada"}`);
}

async function gdream() {
  const r = await run("/usr/local/bin/gh", ["run", "list", "-R", "JerzySukiennik/g-dream", "-L", "1", "--json", "status,conclusion,createdAt"], 20000);
  try {
    const [x] = JSON.parse(r.out);
    const age = Math.round((Date.now() - Date.parse(x.createdAt)) / 60000);
    if (x.conclusion === "failure") set("gdream", "err", `Ostatni przebieg łańcucha nieudany (${age} min temu)`);
    else if (age > 90) set("gdream", "warn", `Łańcuch stoi, ostatni przebieg ${Math.round(age / 60)} h temu`);
    else set("gdream", "ok", `Łańcuch chodzi, ostatni przebieg ${age} min temu`);
  } catch {
    set("gdream", "warn", "Brak odczytu z GitHuba");
  }
}

await Promise.all([mac(), web().then(hp), gdream()]);
delete checks._dropcutWeb;
delete checks._otto;

const status = { ts: Date.now(), host: "MacBook", checks };
if (DRY) {
  console.log(JSON.stringify(status, null, 2));
  process.exit(0);
}
const key = await crypto.subtle.importKey("raw", Buffer.from(KEY_HEX, "hex"), "AES-GCM", false, ["encrypt"]);
const iv = randomBytes(12);
const ct = Buffer.from(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, Buffer.from(JSON.stringify(status))));
const res = await fetch(URL_PUT, { method: "PUT", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify({ iv: iv.toString("base64"), ct: ct.toString("base64") }), signal: AbortSignal.timeout(20000) });
console.log(new Date().toISOString(), "put", res.status, Object.keys(checks).length, "checks");
