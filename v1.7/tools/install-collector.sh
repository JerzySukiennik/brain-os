#!/bin/bash
# Brain OS: installs the status collector as a LaunchAgent (every 10 min, low priority). Copies the script to ~/.brain-os because launchd cannot read ~/Downloads.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="$HOME/.brain-os"
LABEL="fun.gzowo.brainos.collect"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
mkdir -p "$DIR"
chmod 700 "$DIR"
cp "$HERE/collect.mjs" "$DIR/collect.mjs"
test -f "$DIR/key" || { echo "missing $DIR/key, run node tools/build.mjs first"; exit 1; }
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$HOME/.claude/brain/bin/keys</string>
    <string>run</string>
    <string>brainos</string>
    <string>--</string>
    <string>/usr/local/bin/node</string>
    <string>$DIR/collect.mjs</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
  <key>StartInterval</key><integer>600</integer>
  <key>RunAtLoad</key><true/>
  <key>Nice</key><integer>10</integer>
  <key>LowPriorityIO</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$DIR/collect.log</string>
  <key>StandardErrorPath</key><string>$DIR/collect.log</string>
</dict>
</plist>
EOF
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed $LABEL"
