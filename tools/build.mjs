// Brain OS build: packs Niepotrzebne/private/data.json and the icons, gzips and encrypts them with AES-GCM (key from the password via PBKDF2) into data.enc, and saves the key for the status collector in ~/.brain-os/key.
import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { webcrypto as crypto, randomBytes } from "node:crypto";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const priv = join(root, "Niepotrzebne", "private");
const ITER = 310000;

const env = Object.fromEntries(
  readFileSync(join(priv, ".env"), "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])
);
const password = env.BRAIN_OS_PASSWORD;
if (!password) throw new Error("BRAIN_OS_PASSWORD missing in Niepotrzebne/private/.env");

const saltFile = join(priv, "salt.txt");
if (!existsSync(saltFile)) writeFileSync(saltFile, randomBytes(16).toString("base64"), { mode: 0o600 });
const salt = Buffer.from(readFileSync(saltFile, "utf8").trim(), "base64");

const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
const raw = Buffer.from(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, base, 256));
const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);

const data = JSON.parse(readFileSync(join(priv, "data.json"), "utf8"));
const icons = JSON.parse(execFileSync("python3", ["-I", join(root, "tools", "icons.py"), root], { maxBuffer: 64 << 20 }).toString());
const plain = gzipSync(Buffer.from(JSON.stringify({ data, icons })), { level: 9 });
const iv = randomBytes(12);
const ct = Buffer.from(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));

writeFileSync(join(root, "data.enc"), JSON.stringify({ v: 1, kdf: "PBKDF2-SHA256", iter: ITER, salt: salt.toString("base64"), iv: iv.toString("base64"), ct: ct.toString("base64") }));

const home = join(homedir(), ".brain-os");
mkdirSync(home, { recursive: true, mode: 0o700 });
writeFileSync(join(home, "key"), raw.toString("hex"), { mode: 0o600 });
chmodSync(join(home, "key"), 0o600);

console.log(`data.enc: ${(ct.length / 1024).toFixed(0)} KB, ${data.nodes.length} nodes, ${Object.keys(icons.app).length} app icons, ${Object.keys(icons.si).length} brand icons`);
