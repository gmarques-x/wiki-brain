---
name: wiki
description: >-
  Distills durable how-tos, workflows, commands, or concepts from a conversation
  into evergreen Wikipedia-style articles in <vault>/05-Wiki/ for wiki-brain.
  Use when the user invokes /wiki or asks to save a reusable guide or reference
  into their personal Wikipedia.
---

# Distill Knowledge into `05-Wiki/` (`wiki-brain`)

Turn verified technical findings, setup steps, commands, and workflows into concise, human-first evergreen articles inside `<vault>/05-Wiki/` (`~/Developer/second-brain/vault/05-Wiki/`, or `VAULT_DIR` from `~/.config/second-brain/config`).

Unlike dated session logs (`04-Sessions/`), **`05-Wiki/` articles are organized by topic** and updated in place so searching natural phrases like `mac vm`, `godot`, or `network-share` in `wiki-brain` lands directly on the exact current answer.

## Steps

1. **Check for an existing article first:**
   - Search `<vault>/05-Wiki/` for an existing topic page covering this subject.
   - If one exists, **update it in place** (updating `updated: YYYY-MM-DD`) rather than creating duplicates.
2. **Create or update `<vault>/05-Wiki/<topic-slug>.md`** using lowercase `kebab-case.md` and this YAML frontmatter:
   ```yaml
   ---
   title: "Clear Human-Readable Topic Title"
   type: wiki
   category: "macOS | Homelab | GameDev | AI & Agents | Dev Tools"
   status: active
   aliases:
     - "short phrase a human would search (e.g. mac vm)"
     - "tool or command name"
   created: YYYY-MM-DD
   updated: YYYY-MM-DD
   tags:
     - wiki
     - topic-tag
   ---
   ```
3. **Structure for 5-second human scanning:**
   - Open with a `> [!TIP]` **TL;DR** callout (1–2 sentences answering the core question).
   - Provide **copy-pasteable command blocks** with exact language tags (`bash`, `json`, `ini`).
   - Include a short **Gotchas / Caveats** section if anything can trip you up later.
   - Link related vault notes with `[[wikilinks]]` so backlinks and the `wiki-brain` Knowledge Graph stay connected.
4. **Safety & grounding:**
   - Never write secrets, API keys, tokens, passwords, or private keys.
   - Only record commands and facts directly verified in the session (mark anything untested as `unverified`).
   - Report the exact created/updated file path and note that `wiki-brain` (`http://127.0.0.1:4747`) indexes it automatically on refresh.
