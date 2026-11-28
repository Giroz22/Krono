#!/usr/bin/env bash
# Abre Chromium con el protocolo de DevTools habilitado sobre la app local.
#
# El MCP `chrome-devtools` (.pi/mcp.json) se conecta a esta instancia por
# http://127.0.0.1:9222, así que la ventana que ves es exactamente la que el
# agente inspecciona: consola, red, capturas y auditorías.
#
# Uso:
#   pnpm browser                 # http://localhost:5173/
#   pnpm browser -- <url>        # otra URL
set -euo pipefail

URL="${1:-http://localhost:5173/}"
PORT="${KRONO_CDP_PORT:-9222}"
PROFILE="${KRONO_CHROME_PROFILE:-$HOME/.cache/krono/chrome-profile}"
BIN="${KRONO_CHROME_BIN:-chromium}"

if ! command -v "$BIN" >/dev/null 2>&1; then
  echo "No encontré '$BIN'. Instalá Chromium o definí KRONO_CHROME_BIN." >&2
  exit 1
fi

if curl -sf "http://127.0.0.1:${PORT}/json/version" >/dev/null 2>&1; then
  echo "Ya hay una instancia escuchando en 127.0.0.1:${PORT}. Abriendo pestaña nueva."
  setsid "$BIN" --user-data-dir="$PROFILE" --remote-debugging-port="$PORT" \
    --remote-allow-origins='*' "$URL" >/tmp/krono-browser.log 2>&1 &
else
  mkdir -p "$PROFILE"
  setsid "$BIN" \
    --user-data-dir="$PROFILE" \
    --remote-debugging-port="$PORT" \
    --remote-allow-origins='*' \
    --no-first-run \
    --no-default-browser-check \
    "$URL" >/tmp/krono-browser.log 2>&1 &
fi

for _ in $(seq 1 40); do
  if curl -sf "http://127.0.0.1:${PORT}/json/version" >/dev/null 2>&1; then
    echo "Chromium listo: $URL"
    echo "DevTools MCP: http://127.0.0.1:${PORT}"
    exit 0
  fi
  sleep 0.25
done

echo "Chromium no respondió en 127.0.0.1:${PORT}. Ver /tmp/krono-browser.log" >&2
exit 1
