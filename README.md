# Brain OS

A fullscreen, password-locked map of how automated Jurek's life is. Every app, assistant and pipeline sits on a spider web: the closer to the edge, the more it runs on its own. Click a node for how it works, what still needs a human, and the next step.

Live: https://brain.gzowo.fun

## How it works

- `index.html`, `app.js`, `app.css`: static page, no build step, no dependencies.
- `data.enc`: all content and app icons, gzipped and encrypted with AES-GCM 256. The key is derived from the password with PBKDF2-SHA256 (310k iterations) in the browser. Nothing readable is in this repo.
- Live status: `tools/collect.mjs` runs every 10 minutes on the Mac (LaunchAgent from `tools/install-collector.sh`), checks the services, encrypts the result with the same key and stores it in a Cloudflare Worker (`worker/`). The page fetches and decrypts it every 2 minutes.

## Rebuild the data

The plaintext source lives outside the repo in `Niepotrzebne/private/` (`data.json`, `.env` with `BRAIN_OS_PASSWORD`, `salt.txt`).

```bash
node tools/build.mjs
```

Keep `salt.txt` stable, otherwise saved browser sessions and the collector key stop matching.

## Keyboard

`F` fullscreen, `T` theme (Grafit / Kreda), `M` icons (colour / mono), `Esc` overview.
