#!/bin/sh
# Starts the factory at login and keeps it running. Undo with: npm run autostart -- off
set -e
label=local.wurstcase
root=$(cd "$(dirname "$0")/.." && pwd)
entry="$root/server/index.ts"; [ -f "$entry" ] || entry="$root/lib/index.js"
data=${FACTORY_DATA:-$root/data}; [ -n "$FACTORY_DATA" ] || [ -f "$data/factory.db" ] || data="$HOME/.wurstcase"
port=${FACTORY_PORT:-4400}

if [ "$(uname)" = Darwin ]; then
  plist="$HOME/Library/LaunchAgents/$label.plist"
  [ -n "$UNIT_OUT" ] || launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
  if [ "$1" = off ]; then rm -f "$plist"; echo "Autostart is off."; exit 0; fi
  mkdir -p "$data"
  cat > "${UNIT_OUT:-$plist}" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array><string>$(command -v node)</string><string>$entry</string></array>
  <key>WorkingDirectory</key><string>$root</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$PATH</string><key>FACTORY_DATA</key><string>$data</string><key>FACTORY_PORT</key><string>$port</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>StandardOutPath</key><string>$data/server.log</string>
  <key>StandardErrorPath</key><string>$data/server.log</string>
</dict></plist>
P
  [ -n "$UNIT_OUT" ] && exit 0
  launchctl bootstrap "gui/$(id -u)" "$plist"
else
  unit="$HOME/.config/systemd/user/wurstcase.service"
  if [ "$1" = off ]; then systemctl --user disable --now wurstcase 2>/dev/null || true; rm -f "$unit"; echo "Autostart is off."; exit 0; fi
  mkdir -p "$data" "$(dirname "$unit")"
  cat > "${UNIT_OUT:-$unit}" <<P
[Unit]
Description=Wurstcase

[Service]
ExecStart="$(command -v node)" "$entry"
WorkingDirectory=$root
Environment="PATH=$PATH" "FACTORY_DATA=$data" "FACTORY_PORT=$port"
Restart=on-failure

[Install]
WantedBy=default.target
P
  [ -n "$UNIT_OUT" ] && exit 0
  systemctl --user daemon-reload
  systemctl --user enable --now wurstcase
fi
echo "The factory now starts at login: http://localhost:$port"
