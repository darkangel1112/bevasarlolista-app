#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v python3 >/dev/null 2>&1; then
  echo "Hiba: A python3 nincs telepítve. Telepítsd (pl. sudo apt install python3), majd próbáld újra."
  exit 1
fi

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp ".env.example" ".env"
  echo "Létrejött a .env fájl a .env.example alapján. Igény szerint szerkeszd (pl. HOST, PORT, AI_*)."
fi

mkdir -p data

echo "Bevásárlólista szerver indítása..."
exec python3 server.py
