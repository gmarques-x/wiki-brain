# wiki-brain

A local, human-first personal Wikipedia web app for browsing and searching your Second Brain Markdown vault (`http://127.0.0.1:4747`).

**Code-only repository:** zero personal notes or vault data ever live in Git. `wiki-brain` reads your local Second Brain vault live (auto-detecting `~/.config/second-brain/config`, `~/Developer/second-brain/vault`, or `WIKI_BRAIN_VAULT`) and refreshes automatically whenever Obsidian or an AI agent writes a note.

## Features
- **Instant `⌘K` search:** Fuzzy + prefix BM25 search across titles, search aliases (`mac vm`, `godot`, `smb`), tags, headings, and fenced shell commands.
- **Wikipedia-style reading layout:** Topic sidebar (`05-Wiki` evergreen guides first, followed by Projects, Resources, Areas, Sessions), readable prose canvas, one-click **Copy** buttons on every code block, right-hand **Infobox**, Table of Contents, and **Backlinks**.
- **Interactive Knowledge Graph:** Visual map of notes and `[[wikilinks]]` with one-click navigation.
- **`/wiki` distiller skill:** Teaches Antigravity, Claude Code, and Codex to distill chats into concise evergreen guides in `<vault>/05-Wiki/`.
- **Auto-bonding seams:** Ships the shared Zen TUI (`install.sh`), registers `~/.config/dotfiles/theme.d/wiki-brain-theme` (live theme sync with `dotfiles`), and `~/.config/dotfiles/doctor.d/wiki-brain`.

## Quick Start
```bash
./install.sh            # Launches Zen TUI, builds app, wires /wiki + LaunchAgent
./install.sh --plain    # Plain CLI mode
./install.sh --uninstall
```

## Development & Tests
```bash
npm run check
npm test
npm run build
npm start
```
