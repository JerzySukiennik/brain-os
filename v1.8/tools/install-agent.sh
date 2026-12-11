#!/bin/bash
# Brain OS: installs the Mac agent (Claude, Codex and iMessage lanes of the request queue, lesson writer, brain sync) and the hall collector as KeepAlive LaunchAgents, the nightly lesson harvest at 04:20 and the brainos command in the brain bin folder.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="$HOME/.brain-os"
LABEL="fun.gzowo.brainos.agent"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
HLABEL="fun.gzowo.brainos.harvest"
CLABEL="fun.gzowo.brainos.hall"
CPLIST="$HOME/Library/LaunchAgents/$CLABEL.plist"
HPLIST="$HOME/Library/LaunchAgents/$HLABEL.plist"
BIN="$HOME/.claude/brain/bin/brainos"
mkdir -p "$DIR"
chmod 700 "$DIR"
test -f "$DIR/key" || { echo "missing $DIR/key, run node tools/build.mjs first"; exit 1; }
cp "$HERE/bridge.mjs" "$HERE/agent.mjs" "$HERE/brainos.mjs" "$HERE/brainsync.mjs" "$HERE/lessons.mjs" "$HERE/harvest.mjs" "$HERE/hall.mjs" "$HERE/codex-agent.md" "$HERE/package.json" "$DIR/"
(cd "$DIR" && npm install --omit=dev --no-audit --no-fund --silent)
grep -q '^ANTHROPIC_API_KEYS=' "$DIR/.env" 2>/dev/null || "$HOME/.claude/brain/bin/keys" write "$DIR" anthropic >/dev/null
chmod 600 "$DIR/.env"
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
cat > "$HPLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$HLABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/local/bin/node</string>
    <string>$DIR/harvest.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>$HOME/.claude/brain/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key><string>$HOME</string>
    <key>LANG</key><string>pl_PL.UTF-8</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key><integer>4</integer>
    <key>Minute</key><integer>20</integer>
  </dict>
  <key>Nice</key><integer>15</integer>
  <key>LowPriorityIO</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$DIR/harvest.out</string>
  <key>StandardErrorPath</key><string>$DIR/harvest.out</string>
</dict>
</plist>
EOF
cat > "$CPLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$CLABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/local/bin/node</string>
    <string>$DIR/hall.mjs</string>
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
  <key>LowPriorityIO</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$DIR/hall.out</string>
  <key>StandardErrorPath</key><string>$DIR/hall.out</string>
</dict>
</plist>
EOF
for L in "$LABEL:$PLIST" "$HLABEL:$HPLIST" "$CLABEL:$CPLIST"; do
  launchctl bootout "gui/$(id -u)/${L%%:*}" 2>/dev/null || true
  for i in 1 2 3 4 5 6; do launchctl bootstrap "gui/$(id -u)" "${L#*:}" 2>/dev/null && break; sleep 1; done
  launchctl print "gui/$(id -u)/${L%%:*}" >/dev/null 2>&1 || { echo "could not load ${L%%:*}"; exit 1; }
done
echo "installed $LABEL, $HLABEL, $CLABEL and $BIN"
