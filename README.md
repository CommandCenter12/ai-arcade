# PLAYCRAFT

Describe any game in your own words. An AI writes it in about a minute, and you play it, alone, with a friend on
the same keyboard, or online with a friend anywhere in the world using a 6-digit lobby code. Runs on a Mac,
any web browser, and a Raspberry Pi arcade cabinet.

## Start it (Mac)
1. Put your API key on line 2 of `api_key.txt` and save. (An `sk-ant-...` key from console.anthropic.com → API Keys.)
2. Double-click **Start Arcade.command**. The arcade opens in your browser.
   Or double-click **Start Online.command** to also put it on the internet (see below).
3. To stop it, close the Terminal window.

No key? It still runs, but every game is the backup game "Star Dodge".
**Never share `api_key.txt` or upload it anywhere.** It is left out of GitHub on purpose (`.gitignore`).

## What's in it
Three tabs at the top (press **1**, **2**, **3** to switch):
- **Create**: type an idea, press **Build & Play**. Turn on **2-Player** and you get a 6-digit lobby code right away,
  so your friend can join while the game is still being built. What you typed is kept if you close the tab.
- **My Library**: **Recent Games** (every game played on this device, with the date and how many times) and
  **Top Games** (games players saved, most played first, with star ratings and average score). **Change** makes a new
  version of a game ("add a boss"); the original stays.
- **Multiplayer**: your lobby code, **Copy Invite Link**, whether Player 2 has joined, which 2-player game to start,
  and **Join Active Lobby** for a friend's code. **Join Lobby** in the top bar works from every page, and pasting a
  whole invite link into it works too.

The game page has a score bar on top (Score, High Score, Lives, lobby code, Pause) and Quit underneath.
When a round ends: rate it 1 to 5 stars, **Save to Top Games**, or **Play Again**.
Footer: **Terms of Service** (`web/terms.html`) and **Privacy Policy** (`web/privacy.html`).

Mouse, keyboard, Xbox / PS5 controllers, the arcade joysticks and phone touch screens all work.

| | Move | A | B |
|---|---|---|---|
| Player 1 | Arrow keys / controller 1 | Space | Enter |
| Player 2 | W A S D / controller 2 | F | G |
| In a game | Esc = pause (controller View) | T = save to Top Games | 1-5 = rate, after a round |

## Put it online (friends anywhere)
Double-click **Start Online.command**. It downloads a small free program called `cloudflared` the first time,
then prints an address like `https://some-words.trycloudflare.com`. Send that to friends.
The address changes each time you start it. For one that never changes you need a free Cloudflare account
and your own domain name (ask for help with that step).

While it is online, strangers with the link could make games on your key, so:
- `server.py` limits each player to 10 new games an hour and everyone to 100 a day (change them at the top).
- Also set a monthly spending limit at console.anthropic.com → Settings → Limits.

## Files
- `server.py`: makes games with the AI, checks them, saves them, runs online lobbies
- `web/index.html`: the menu (Create, My Library, Multiplayer)
- `web/play.html`: the game page (score bar, the game in a frame, players, Quit)
- `web/style.css`: colours, buttons, fonts for every page. `web/ui.js`: top bar, icons, Join Lobby, arrow-key moving
- `web/arcade.js`: added to every game: controls, pause, score bar, Game Over card, online play, phone buttons
- `web/gamepad.js`: Xbox / PS5 controllers → keys
- `web/watchdog.js`: spots crashes in a new game and asks the AI to fix them
- `web/fallback.html`: the backup game "Star Dodge"
- `web/logo.svg` (joystick logo, also the tab icon), `web/og.png` (picture shown when the link is shared),
  `web/fonts/figtree.woff2` (the Figtree font, open license in `web/fonts/OFL.txt`)
- `web/terms.html`, `web/privacy.html`
- `start.sh`: starts everything full screen on the Raspberry Pi
- `WIRING.md`: how to wire the Pi, the ESP32, the joysticks and the buttons
- `esp32/`: the ESP32 program and how to upload and test it
- `games/`: every game made (not uploaded to GitHub)

## Test it
`python3 server.py --mock` runs without a key (only the backup game).
