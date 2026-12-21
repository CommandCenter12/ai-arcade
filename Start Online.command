#!/bin/bash
# Double-click to start the arcade AND put it on the internet, so friends anywhere can play.
# It uses a free Cloudflare "quick tunnel": you get a web address like https://some-words.trycloudflare.com
# The address changes every time you start. Close this window to stop everything.
cd "$(dirname "$0")"

# Get cloudflared (the tunnel program) the first time
if ! command -v cloudflared >/dev/null && [ ! -x ./cloudflared ]; then
  echo "Downloading cloudflared (only the first time)..."
  if [ "$(uname -m)" = "arm64" ]; then ARCH=arm64; else ARCH=amd64; fi
  curl -sL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-$ARCH.tgz" | tar xz \
    || { echo "Download failed. Check your internet."; read -p "Press Enter to close."; exit 1; }
fi
TUNNEL=$(command -v cloudflared || echo ./cloudflared)

# Stop an old arcade if one is still running
lsof -ti tcp:8000 -sTCP:LISTEN | xargs kill 2>/dev/null
rm -f public_url.txt

"$TUNNEL" tunnel --no-autoupdate --url http://localhost:8000 > tunnel.log 2>&1 &
TUNNEL_PID=$!
trap 'kill $TUNNEL_PID 2>/dev/null; rm -f public_url.txt' EXIT

echo "Getting a public address..."
for i in $(seq 1 30); do
  URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' tunnel.log | head -1)
  [ -n "$URL" ] && break
  sleep 1
done

if [ -n "$URL" ]; then
  echo "$URL" > public_url.txt
  echo
  echo "  ================================================"
  echo "   Friends anywhere play at:  $URL"
  echo "  ================================================"
  echo
else
  echo "Couldn't get a public address (see tunnel.log). The arcade still works on this computer."
fi
(sleep 3 && open "${URL:-http://localhost:8000}") &
python3 server.py
