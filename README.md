# Brain OS

Jurek's shared brain and control room. A password-locked page with four views:

- **Mapa**: a spider web of how automated his life is. The closer to the edge, the more runs on its own. Click a node for how it works, what still needs a human and the next step, or ask the agents to do something there.
- **Czat**: Claude Opus 5.5 that knows the whole brain (rules, taste, lessons, every project note, skills). It answers from the brain and hands real actions to the agents (Claude on the Mac, Houston in ChatGPT). Correct it and it files a lesson.
- **Brain**: every brain file, searchable, rendered as documents.
- **Lekcje**: what all of Jurek's AIs learned from their mistakes, where it went in the brain, with undo.

Live: https://brain.gzowo.fun

## How it works

- `index.html`, `app.js`, `app.css`: static page, no build step, no dependencies.
- `data.enc`: map content and app icons, gzipped and encrypted with AES-GCM 256. The key is derived from the password with PBKDF2-SHA256 (310k iterations) in the browser. Nothing readable is in this repo.
- `worker/`: Cloudflare Worker with D1 and KV. Live status (sealed), the request queue for the agents (sealed), the brain copy with full-text search, lessons, the chat (Claude API, streamed as SSE) and the Gzowo Bridge MCP server that ChatGPT and Houston connect to.
- `tools/`: everything that runs on the Mac.
  - `collect.mjs`: live status every 10 minutes (`install-collector.sh`).
  - `agent.mjs`: always-on agent (`install-agent.sh`). Takes queue requests for Claude Code and iMessage, writes incoming lessons into the brain (`lessons.mjs`) and syncs the brain to the Worker every minute (`brainsync.mjs`, secrets redacted).
  - `harvest.mjs`: nightly at 04:20, reads the day's Claude Code conversations and files lessons where an AI got Jurek wrong. `--dry` prints them instead.
  - `brainos.mjs`: the `brainos` command (`houston`, `imessage`, `watek`, `lista`, `lekcja`, `lekcje`).

## One brain for every AI

The brain lives in `~/.claude` (git). The Mac agent mirrors it into D1, so:

- Claude Code reads it directly, plus a `UserPromptSubmit` hook (`~/.claude/brain/bin/przypomnij.py`) that injects the lessons and taste lines matching each prompt.
- ChatGPT and Houston call `brain_context` on Gzowo Bridge at the start of every task, and `brain_search` / `brain_read` for more.
- Codex reads `~/.codex/AGENTS.md`, rebuilt after every lesson.

Lessons come from `brain_learn` (ChatGPT, Houston), `brainos lekcja` (Claude, Codex), the chat and the nightly harvest. The Mac agent asks Claude where each one belongs, merges it with what the file already says, commits it on its own, and undoes that commit's change on request.

The brain copy and chat history in D1 are plaintext behind the Worker token, so search and Claude can read them. Map data, live status and queue requests stay end-to-end encrypted.

## Rebuild the map data

The plaintext source lives outside the repo in `Niepotrzebne/private/` (`data.json`, `.env` with `BRAIN_OS_PASSWORD`, `salt.txt`).

```bash
node tools/build.mjs
```

Keep `salt.txt` stable, otherwise saved browser sessions and the Mac key stop matching.

## Keyboard

`P` map, `C` chat, `B` brain, `L` lessons, `/` search the brain, `F` fullscreen, `T` theme (Grafit / Kreda), `M` icons (colour / mono), `Esc` overview.
