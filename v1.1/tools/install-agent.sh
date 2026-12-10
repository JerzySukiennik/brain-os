#!/bin/bash
# Brain OS: installs the Mac agent (Claude and iMessage lane of the request queue) as a KeepAlive LaunchAgent and the brainos command in the brain bin folder.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="$HOME/.brain-os"
LABEL="fun.gzowo.brainos.agent"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
BIN="$HOME/.claude/brain/bin/brainos"
mkdir -p "$DIR"
chmod 700 "$DIR"
test -f "$DIR/key" || { echo "missing $DIR/key, run node tools/build.mjs first"; exit 1; }
cp "$HERE/bridge.mjs" "$HERE/agent.mjs" "$HERE/brainos.mjs" "$DIR/"
cat > "$BIN" <<'EOF'
#!/bin/sh
# brainos: Brain OS queue from the terminal (messages to Houston signed as Claude, iMessage via the Mac, threads).
exec /usr/local/bin/node "$HOME/.brain-os/brainos.mjs" "$@"
EOF
chmod +x "$BIN"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/local/bin/node</string>
    <string>$DIR/agent.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$HOME/.claude/brain/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key><string>$HOME</string>
    <key>LANG</key><string>pl_PL.UTF-8</string>
  </dict>
  <key>KeepAlive</key><true/>
  <key>RunAtLoad</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>Nice</key><integer>10</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$DIR/agent.out</string>
  <key>StandardErrorPath</key><string>$DIR/agent.out</string>
</dict>
</plist>
EOF
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed $LABEL and $BIN"
