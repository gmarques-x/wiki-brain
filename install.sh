#!/usr/bin/env bash
# Standalone installer for wiki-brain with shared Zen TUI, LaunchAgent,
# /wiki skill symlinks, and dotfiles theme.d/doctor.d bonding seams.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${WIKI_BRAIN_PORT:-4747}"
PLIST_LABEL="com.gmarques.wiki-brain"
PLIST_PATH="$HOME/Library/LaunchAgents/${PLIST_LABEL}.plist"
CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"
STATE_HOME="${XDG_STATE_HOME:-$HOME/.local/state}"

WORKER_FLAG=0
PLAIN_FLAG=0
NONINTERACTIVE="${WIKI_BRAIN_NONINTERACTIVE:-0}"
UNINSTALL_FLAG=0
SKIP_LAUNCHD="${WIKI_BRAIN_SKIP_LAUNCHD:-0}"
VAULT_ARG="${WIKI_BRAIN_VAULT:-}"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --worker) WORKER_FLAG=1 ;;
    --plain) PLAIN_FLAG=1 ;;
    --non-interactive) NONINTERACTIVE=1; PLAIN_FLAG=1 ;;
    --uninstall) UNINSTALL_FLAG=1 ;;
    --skip-launchd) SKIP_LAUNCHD=1 ;;
    --port) shift; PORT="${1:-4747}" ;;
    --vault) shift; VAULT_ARG="${1:-}" ;;
    --demo)
      exec python3 "$REPO_DIR/bin/install-tui.py" --demo --title "wiki-brain" --subtitle "Personal Knowledge Encyclopedia"
      ;;
    -h|--help)
      cat <<'HELP'
Usage: ./install.sh [options]
  --plain            Run without full-screen TUI
  --non-interactive  Skip prompts (uses detected vault and defaults)
  --port <N>         Localhost port (default: 4747)
  --vault <path>     Override Second Brain vault path
  --skip-launchd     Skip installing/loading the macOS LaunchAgent
  --uninstall        Remove LaunchAgent, /wiki skill links, and bonding hooks
  --demo             Preview Zen TUI safely
HELP
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
  shift
done

# Auto-launch shared Zen TUI when interactive and not already in worker mode
if [ "$WORKER_FLAG" = 0 ] && [ "$PLAIN_FLAG" = 0 ] && [ "$UNINSTALL_FLAG" = 0 ] && [ -t 1 ] && [ -t 0 ] && command -v python3 >/dev/null 2>&1; then
  exec python3 "$REPO_DIR/bin/install-tui.py" \
    --title "wiki-brain" \
    --subtitle "Personal Knowledge Encyclopedia" \
    --log-name "wiki-brain" \
    --worker "$REPO_DIR/install.sh" \
    ${VAULT_ARG:+--vault "$VAULT_ARG"} \
    --port "$PORT"
fi

TUI_MODE=0
EVENT_FD="${TUI_EVENT_FD:-${DOTFILES_EVENT_FD:-}}"
REPLY_FD="${TUI_REPLY_FD:-${DOTFILES_REPLY_FD:-}}"
if [ "$WORKER_FLAG" = 1 ] && [ -n "$EVENT_FD" ] && [ -n "$REPLY_FD" ]; then
  TUI_MODE=1
fi

json_esc() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\t'/\\t}"
  s="${s//$'\r'/\\r}"
  s="${s//$'\n'/\\n}"
  printf '%s' "$s"
}

emit() {
  [ "$TUI_MODE" = 1 ] || return 0
  eval "printf '%s\n' \"\$1\" >&$EVENT_FD"
}

MANUAL_TITLES=()
MANUAL_STEPS=()

add_manual() {
  local title="$1" step_text="$2" verify="${3:-}"
  MANUAL_TITLES+=("$title")
  MANUAL_STEPS+=("$step_text")
  if [ "$TUI_MODE" = 1 ]; then
    emit "{\"type\":\"manual_action\",\"title\":\"$(json_esc "$title")\",\"steps\":[\"$(json_esc "$step_text")\"],\"verify\":\"$(json_esc "$verify")\"}"
  fi
}

step_idx=-1
step() {
  step_idx=$((step_idx + 1))
  if [ "$TUI_MODE" = 1 ]; then
    emit "{\"type\":\"step\",\"index\":$step_idx,\"title\":\"$(json_esc "$1")\"}"
  else
    printf '\n==> %s\n' "$1"
  fi
}

task_start() { [ "$TUI_MODE" = 1 ] && emit "{\"type\":\"task_start\",\"name\":\"$(json_esc "$1")\"}" || printf '  • %s...\n' "$1"; }
task_done()  { [ "$TUI_MODE" = 1 ] && emit "{\"type\":\"task_done\",\"name\":\"$(json_esc "$1")\",\"note\":\"$(json_esc "${2:-}")\"}" || printf '  ✓ %s%s\n' "$1" "${2:+ ($2)}"; }
task_warn()  { [ "$TUI_MODE" = 1 ] && emit "{\"type\":\"task_warn\",\"name\":\"$(json_esc "$1")\",\"note\":\"$(json_esc "${2:-}")\"}" || printf '  ! %s%s\n' "$1" "${2:+ ($2)}"; }

resolve_vault() {
  if [ -n "$VAULT_ARG" ]; then
    printf '%s' "$VAULT_ARG"
    return 0
  fi
  if [ -f "$CONFIG_HOME/second-brain/config" ]; then
    local v
    v="$(sed -n 's/^[[:space:]]*VAULT_DIR[[:space:]]*=[[:space:]]*["'\'']\{0,1\}\([^"'\'']*\)["'\'']\{0,1\}$/\1/p' "$CONFIG_HOME/second-brain/config" | head -n 1)"
    if [ -n "$v" ]; then
      printf '%s' "${v/#\~/$HOME}"
      return 0
    fi
  fi
  if [ -d "$HOME/Developer/second-brain/vault" ]; then
    printf '%s' "$HOME/Developer/second-brain/vault"
    return 0
  fi
  if [ -d "$HOME/My Drive/second-brain" ]; then
    printf '%s' "$HOME/My Drive/second-brain"
    return 0
  fi
  printf '%s' "$HOME/Developer/second-brain/vault"
}

if [ "$UNINSTALL_FLAG" = 1 ]; then
  printf '==> Uninstalling wiki-brain integrations\n'
  if [ -f "$PLIST_PATH" ]; then
    launchctl bootout "gui/$(id -u)" "$PLIST_PATH" 2>/dev/null || true
    rm -f "$PLIST_PATH"
    printf '  ✓ Removed LaunchAgent %s\n' "$PLIST_LABEL"
  fi
  for link in \
    "$HOME/.gemini/config/skills/wiki" \
    "$HOME/.claude/skills/wiki" \
    "$HOME/.agents/skills/wiki" \
    "$CONFIG_HOME/dotfiles/theme.d/wiki-brain-theme" \
    "$CONFIG_HOME/dotfiles/doctor.d/wiki-brain"; do
    if [ -L "$link" ]; then
      target="$(readlink "$link")"
      case "$target" in
        "$REPO_DIR"/*) rm -f "$link"; printf '  ✓ Removed %s\n' "$link" ;;
      esac
    fi
  done
  printf 'Done.\n'
  exit 0
fi

if [ "$TUI_MODE" = 1 ]; then
  emit '{"type":"init","title":"wiki-brain","subtitle":"Personal Knowledge Encyclopedia","steps":["Vault & Dependencies","Build Web App","Agent Skill & Bonding Hooks","Local Background Service"]}'
fi

# ---------------------------------------------------------------- 1. Vault & Dependencies
step "Vault & Dependencies"
VAULT_DIR="$(resolve_vault)"
task_start "Detect Second Brain vault"
if [ -d "$VAULT_DIR" ]; then
  mkdir -p "$VAULT_DIR/05-Wiki"
  task_done "Detect Second Brain vault" "$VAULT_DIR"
else
  task_warn "Detect Second Brain vault" "Not found yet ($VAULT_DIR); set WIKI_BRAIN_VAULT or install second-brain"
fi

task_start "Check Node.js runtime"
NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] || { task_warn "Check Node.js runtime" "node not found in PATH"; exit 1; }
task_done "Check Node.js runtime" "$("$NODE_BIN" --version)"

# ---------------------------------------------------------------- 2. Build Web App
step "Build Web App"
task_start "Install dependencies & build"
(
  cd "$REPO_DIR"
  if [ ! -d node_modules ]; then
    npm ci --silent >/dev/null 2>&1 || npm install --silent >/dev/null 2>&1
  fi
  npm run build >/dev/null
)
task_done "Install dependencies & build" "dist/ + dist-server/"

# ---------------------------------------------------------------- 3. Agent Skill & Bonding Hooks
step "Agent Skill & Bonding Hooks"
task_start "Link /wiki skill into installed agents"
linked=0
for dir in "$HOME/.gemini/config/skills" "$HOME/.claude/skills" "$HOME/.agents/skills"; do
  parent="$(dirname "$dir")"
  if [ -d "$parent" ] || [ "$dir" = "$HOME/.gemini/config/skills" ]; then
    mkdir -p "$dir"
    ln -sfn "$REPO_DIR/integrations/skills/wiki" "$dir/wiki"
    linked=$((linked + 1))
  fi
done
task_done "Link /wiki skill into installed agents" "$linked agent(s)"

task_start "Register dotfiles theme.d & doctor.d hooks"
chmod +x "$REPO_DIR/bin/wiki-brain-theme" "$REPO_DIR/bin/wiki-brain-doctor"
mkdir -p "$CONFIG_HOME/dotfiles/theme.d" "$CONFIG_HOME/dotfiles/doctor.d"
ln -sfn "$REPO_DIR/bin/wiki-brain-theme" "$CONFIG_HOME/dotfiles/theme.d/wiki-brain-theme"
ln -sfn "$REPO_DIR/bin/wiki-brain-doctor" "$CONFIG_HOME/dotfiles/doctor.d/wiki-brain"
task_done "Register dotfiles theme.d & doctor.d hooks" "theme.d + doctor.d"

# ---------------------------------------------------------------- 4. Local Background Service
step "Local Background Service"
if [ "$SKIP_LAUNCHD" = 1 ]; then
  task_done "LaunchAgent" "skipped (--skip-launchd)"
else
  task_start "Install & start LaunchAgent (127.0.0.1:$PORT)"
  mkdir -p "$HOME/Library/LaunchAgents" "$STATE_HOME/wiki-brain"
  cat > "$PLIST_PATH" <<PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${PLIST_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${REPO_DIR}/dist-server/index.js</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${REPO_DIR}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>WIKI_BRAIN_PORT</key>
    <string>${PORT}</string>
    <key>WIKI_BRAIN_VAULT</key>
    <string>${VAULT_DIR}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${STATE_HOME}/wiki-brain/stdout.log</string>
  <key>StandardErrorPath</key>
  <string>${STATE_HOME}/wiki-brain/stderr.log</string>
</dict>
</plist>
PLISTEOF
  launchctl bootout "gui/$(id -u)" "$PLIST_PATH" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST_PATH"
  sleep 1
  if curl -fsS --max-time 3 "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
    task_done "Install & start LaunchAgent (127.0.0.1:$PORT)" "running"
  else
    task_warn "Install & start LaunchAgent (127.0.0.1:$PORT)" "check $STATE_HOME/wiki-brain/stderr.log"
  fi
fi

add_manual "Bookmark wiki-brain in your browser" "Open http://127.0.0.1:${PORT} and bookmark it for instant ⌘K knowledge lookup" "curl -fsS http://127.0.0.1:${PORT}/api/health"
add_manual "Restart open AI agent sessions" "Restart Antigravity / Claude Code / Codex to pick up the new /wiki skill" "dots-doctor"

if [ "$TUI_MODE" = 1 ]; then
  emit '{"type":"done","message":"wiki-brain installed and running on http://127.0.0.1:'"$PORT"'"}'
else
  printf '\n=== MANUAL STEPS REMAINING ===\n'
  for i in "${!MANUAL_TITLES[@]}"; do
    printf '  [!] %s\n      %s\n' "${MANUAL_TITLES[$i]}" "${MANUAL_STEPS[$i]}"
  done
  printf '\nwiki-brain ready at http://127.0.0.1:%s\n' "$PORT"
fi
