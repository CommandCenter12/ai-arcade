#!/bin/bash
# Starts the arcade on the Raspberry Pi: the Python server, then Chromium full screen.
# Used by the Pi's autostart, but you can also run it by hand: ./start.sh
# If cloudflared is installed (see README), the arcade also goes online for friends anywhere.

cd "$(dirname "$0")"
rm -f public_url.txt

if command -v cloudflared >/dev/null; then
  cloudflared tunnel --no-autoupdate --url http://localhost:8000 > tunnel.log 2>&1 &
  ( for i in $(seq 1 30); do
      URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' tunnel.log | head -1)
      [ -n "$URL" ] && echo "$URL" > public_url.txt && break
      sleep 1
    done ) &
fi

# Start the server in the background and log to arcade.log
python3 server.py "$@" > arcade.log 2>&1 &

# Wait until the server answers
for i in $(seq 1 30); do
  curl -s http://localhost:8000 > /dev/null && break
  sleep 1
done

# Newer Raspberry Pi OS calls it "chromium", older ones "chromium-browser"
BROWSER=$(command -v chromium || command -v chromium-browser)

$BROWSER --kiosk --noerrdialogs --disable-infobars --incognito \
  --autoplay-policy=no-user-gesture-required \
  --check-for-update-interval=31536000 \
  http://localhost:8000
