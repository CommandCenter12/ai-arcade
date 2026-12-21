# AI Arcade

Describe any game in your own words. An AI writes it in about a minute, and you play it, alone, with a friend on
the same screen, or online with a friend anywhere in the world. Runs on a Mac, any web browser, and a
Raspberry Pi arcade cabinet.

## Start it (Mac)
1. Put your API key on line 2 of `api_key.txt` and save. (An `sk-ant-...` key from console.anthropic.com → API Keys.)
2. Double-click **Start Arcade.command**. The arcade opens in your browser.
   Or double-click **Start Online.command** to also put it on the internet (see below).
3. To stop it, close the Terminal window.

No key? It still runs, but every game is the backup game "Star Dodge".
**Never share `api_key.txt` or upload it anywhere.** It is left out of GitHub on purpose (`.gitignore`).

## What you can do
- **Create game**: type an idea, choose 1 or 2 players, build.
- **Top games**: when a game ends, press **T** (or click ★ Save) to put it in Top Games for everyone.
- **My games**: play your games again, or **change** one ("add a boss", "make it harder").
- **Host online match**: on a 2-player game. You get a 4-letter code.
- **Join online game**: type a friend's code.

Mouse, keyboard, Xbox / PS5 controllers, the arcade joysticks and phone touch screens all work.

| | Move | A | B |
|---|---|---|---|
| Player 1 | Arrow keys / controller 1 | Space | Enter |
| Player 2 | W A S D / controller 2 | F | G |
| Anywhere | T = save to Top Games | Esc = back to menu | |

## Put it online (friends anywhere)
Double-click **Start Online.command**. It downloads a small free program called `cloudflared` the first time,
then prints an address like `https://some-words.trycloudflare.com`. Send that to friends.
The address changes each time you start it. For one that never changes you need a free Cloudflare account
and your own domain name (ask for help with that step).

While it is online, strangers with the link could make games on your key, so:
- `server.py` limits each player to 10 new games an hour and everyone to 100 a day (change them at the top).
- Also set a monthly spending limit at console.anthropic.com → Settings → Limits.

## Files
- `server.py`: makes games with the AI, checks them, saves them, runs online rooms
- `web/index.html`: the menu
- `web/arcade.js`: added to every game: 2-player controls, save button, online play, phone buttons
- `web/gamepad.js`: Xbox / PS5 controllers → keys
- `web/watchdog.js`: spots crashes in a new game and asks the AI to fix them
- `web/fallback.html`: the backup game "Star Dodge"
- `start.sh`: starts everything full screen on the Raspberry Pi
- `WIRING.md`: how to wire the Pi, the ESP32, the joysticks and the buttons
- `esp32/`: the ESP32 program and how to upload and test it
- `games/`: every game made (not uploaded to GitHub)

## Test it
`python3 server.py --mock` runs without a key (only the backup game).
