# AGENTS.md — `wiki-brain`

## Purpose & Architecture
- Code-only local personal Wikipedia web app (`http://127.0.0.1:4747`) for browsing and searching your Second Brain Markdown vault (`VAULT_DIR`). **Zero personal vault data is ever stored in this repository.**
- `server/`: Zero-framework Node.js HTTP server (`node:http`) + live vault indexer (`gray-matter`, `minisearch`, `marked`) with server-side HTML sanitization, `[[wikilink]]` resolution, backlinks, graph data, and live `dotfiles` theme JSON endpoint.
- `src/`: Svelte 5 + Vite + TypeScript Wikipedia-style reader UI (instant `⌘K` native `<dialog>` search, topic sidebar, readable prose canvas, one-click command copy, Infobox, TOC, backlinks, and interactive Knowledge Graph).
- `integrations/skills/wiki/`: Portable `/wiki` skill that distills chats into evergreen topic articles in `<vault>/05-Wiki/`.
- `install.sh` + `bin/install-tui.py`: Shared Zen TUI installer that builds the app, registers a local `launchd` LaunchAgent (`com.gmarques.wiki-brain.plist`), links `/wiki` into installed AI agents, and registers `theme.d/wiki-brain-theme` + `doctor.d/wiki-brain`.

## Safe Commands
- `npm run check` — Type-check Svelte frontend and TypeScript server
- `npm test` — Run automated Vitest suite (indexer, search, wikilinks, sanitization, API)
- `npm run build` — Build frontend (`dist/`) and server (`dist-server/`)
- `npm start` — Run local server on `http://127.0.0.1:4747`
- `./install.sh --non-interactive --plain` — Install locally without prompts
- `./install.sh --uninstall` — Cleanly remove LaunchAgent, skill links, and hooks

## Never-Rules
- **Never** commit personal vault notes, secrets, tokens, or real private LAN IPs into this repository.
- **Never** bind the local HTTP server to `0.0.0.0` by default; bind strictly to `127.0.0.1`.
- **Never** modify files inside `VAULT_DIR` from the read-only HTTP server.
