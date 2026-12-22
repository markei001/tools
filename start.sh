#!/usr/bin/env bash
# Starts every tool with one command. A new tool that needs its own program
# running should be started from here too.
set -euo pipefail
here=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)
cd "$here"
port=${PORT:-8000}
url=http://127.0.0.1:$port/

open_page() { command -v xdg-open >/dev/null && xdg-open "$url" >/dev/null 2>&1 || true; }

if curl -s "$url" 2>/dev/null | grep -q '<title>Tools</title>'; then
  echo "Already running at $url"
  open_page
  exit 0
fi

# A git worktree shares the main folder's libraries instead of installing again.
venv=$here/.venv
if [ ! -x "$venv/bin/python" ] && common=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null); then
  [ -x "${common%/.git}/.venv/bin/python" ] && venv=${common%/.git}/.venv
fi

if [ ! -x "$venv/bin/python" ] || ! "$venv/bin/python" -c 'import faster_whisper' 2>/dev/null; then
  echo "First-time setup: installing libraries (a few GB)..."
  python3 -m venv "$venv"
  "$venv/bin/pip" install -r requirements.txt
fi
command -v yt-dlp >/dev/null || echo "Warning: yt-dlp is not installed, so reel links will not work."

# Open the browser once the server answers.
( for _ in $(seq 50); do
    sleep 0.2
    if curl -s -o /dev/null "$url"; then open_page; break; fi
  done ) &

PORT=$port exec "$venv/bin/python" server.py
