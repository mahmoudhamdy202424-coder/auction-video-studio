#!/usr/bin/env bash
# Starts the site in the background each time the Codespace starts.
# Keys and password come from Codespaces secrets (GEMINI_API_KEY, APP_PASSWORD, ...).
cd "$(dirname "$0")/.."
export RENDER_CONCURRENCY="${RENDER_CONCURRENCY:-2}"
pkill -f "tsx server/index.ts" 2>/dev/null || true
# setsid: keep the server alive after this start script exits
setsid nohup npm start > /tmp/site.log 2>&1 < /dev/null &
# try to make the link public so friends can open it (otherwise do it from the Ports tab)
if [ -n "$CODESPACE_NAME" ]; then
  (sleep 15 && gh codespace ports visibility 3000:public -c "$CODESPACE_NAME" >/dev/null 2>&1) &
fi
echo "Site starting on port 3000 (log: /tmp/site.log)"
