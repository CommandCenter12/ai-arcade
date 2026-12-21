# PLAYCRAFT (AI Arcade Generator): project context

Aqeel is building this with a student he mentors. A Raspberry Pi arcade box: the player types a game idea,
an AI writes a one-file HTML5 canvas game, and the box (or any browser, online too) plays it full screen.
Explain things simply, no jargon. Push back on decisions that look wrong.

## How it works (rebuilt Dec 21, 2026)
- `server.py`: Python standard library only (no pip installs, on purpose). Serves http://localhost:8000.
  - Every game is `games/<id>.html` + `games/<id>.json` (title, idea, players, prompt, plays, best, top, fix_tries).
    Old `game_*.html` files are imported once as Top Games (`import_old_games`).
  - POST `/generate {idea, players}`, `/rate {id, stars, voter}`, `/remix {id, change}` (makes a NEW id, old stays), `/repair {id, error}`,
    `/publish {id}` (Top Games), `/score {id, score}`, `/room {id}` (online room code).
    GET `/play/<id>` (`?check=1` = watchdog on; `?room=X&host=1` host; `?room=X` guest), `/games/top`,
    `/games?ids=a,b`, `/room/<CODE>`, `/status`, `/ws` (WebSocket, hand-written in `WebSocket` class).
  - `GAME_RULES` (system prompt) + `TWO_PLAYER_RULES` (added to the user prompt for 2-player games).
    Games must read controls with `arcade.keys(1|2)` and call `arcade.gameOver(score)`.
  - Online 2-player: the host's browser runs the game and calls `arcade.sendState(S)` (~30/s); the server only
    relays; the guest draws `arcade.state` and sends its keys, which become `arcade.keys(2)` on the host.
  - Limits: `GAMES_PER_HOUR_EACH` per player (CF-Connecting-IP), `GAMES_PER_DAY_TOTAL`; `AI_AT_ONCE` semaphore.
  - `quick_check()` also rejects WebSocket/XMLHttpRequest, and 2P games without `arcade.sendState`.
- Named **PLAYCRAFT** (Dec 21: student's own design brief, after disliking "AI Arcade", the dark military theme and
  then "Wishplay"). Design rules from that brief, keep them: warm off-white #FAF9F6, white cards with 1px #E5E7EB
  borders, amber #F59E0B = primary actions ONLY, blue (#3B82F6 / #2563EB) = joining a lobby ONLY, navy #0F172A text,
  warm-tinted shadows, crisp 8-10px corners, Figtree font (bundled in web/fonts, no Inter/Geist/Space Grotesk),
  SVG line icons, NO emojis, no gradients/glass/neon/bouncy hover, no em dashes in UI text, labels on one line,
  visible focus rings, skeleton loaders. Tokens live in `web/style.css`.
- `web/index.html`: three tabs (Create / My Library / Multiplayer) + Change, Building and Notice views. Keys 1-3 switch
  tabs; every pickable thing has class `nav` (arrows = spatial focus, Space/Enter clicks, `ui.js`). Restores tab
  (`lastTab`), typed idea + 2-Player switch (`draft`), lobby code (`lobby`). `?join=CODE` = invite link (auto-joins),
  `?wait=CODE` = waiting in a friend's lobby before their game exists (polls `/room/CODE?as=guest`).
- `web/play.html`: `/play/<id>` (no `embed`) is this page with `window.PLAY` injected; the game itself loads in an
  iframe from `/play/<id>?embed=1` (plays are counted there). It reads `arcade.hud/players/paused` from the frame
  every 200 ms. If the game navigates the frame away (e.g. `location.href='/'`), the whole page follows.
- `web/arcade.js`: keys API, Recent Games (`recentGames` [{id,title,players,at,count}]), pause (wraps
  requestAnimationFrame; Esc), `arcade.setScore/setLives` for the score bar (in GAME_RULES rule 5; older games don't
  call it), Game Over card (rate 1-5, Save to Top Games = T, Play Again), online lobby. Host's `arcade.keys(2)` = local
  W A S D OR the online friend. The host sends the score bar along with the state, so the guest sees it too.
- Lobbies: 6-digit codes (`room_code()` keeps digits only, so "508 392" and pasted links work). POST `/room {}` makes
  an empty lobby (the 2-Player switch does this before the game exists), `/room {id, code}` puts a game in it,
  `/room {old}` drops one. `/generate` and `/repair` take `room` so the code stays the same. GET `/room/CODE` gives
  game, players, guest_online, guest_waiting. Ratings: POST `/rate {id, stars, voter}`; `/score` keeps best + average.
- `web/gamepad.js`: 2 controllers (Xbox/PS5 standard mapping) → P1 arrows/Space/Enter, P2 WASD/F/G, Y → T, View → Esc.
- `web/watchdog.js`: only for `?check=1` games, never for guests. Crash/blank → `/repair` → else backup.
- `Start Online.command`: downloads cloudflared once, starts a quick tunnel, writes `public_url.txt`
  (shown in the menu and the room bar). `start.sh` (Pi) does the same if cloudflared is installed.
- `WIRING.md`: Pi + ESP32 + joystick + button wiring, controller pairing.
- `esp32/`: ESP32 Bluetooth-keyboard program + upload/test steps (`esp32/README.md`).

## AI providers (chosen by the key in api_key.txt)
- `ova_...` → Aqeel's own Open-Verse API (`POST https://open-verse-ai.boukeilehm.workers.dev/v1/ask`,
  Bearer auth, body `{"question","model","style","sources_only"}`, answer in `answer`).
  - Uses `model: "qwen"` (Nemotron, its coding model, was listed unavailable; "auto" routes to Llama 4 Scout).
  - Must send `style: "original"` — "simple" rewrites answers in plain English and breaks code.
  - Needs a browser-like `User-Agent`; Cloudflare returned 403 for Python's default one.
  - **Hard limit: question ≤ 500 characters.** So the server sends `SHORT_RULES` (242 chars) + the idea
    cut to fit (`OPENVERSE_MAX_CHARS`). Remix regenerates from idea + changes; repair goes straight to backup.
- `sk-ant-...` → Claude API (`claude-sonnet-5-5`; `claude-haiku-5-5` is faster/cheaper). Full rules,
  real remix (sends original idea + latest version only, to keep cost flat), real repair.
- No key → MOCK mode (always Star Dodge). `python3 server.py --mock` forces it.

## History
- Tested in a cloud workspace with Playwright: menu, typing, quick pick, remix, joystick mapping,
  crash → backup, blank screen → backup. All passed with a fake AI.
- Running on Aqeel's Mac (folder on Desktop). Open-Verse connection works (403 fixed); the 500-char limit
  was hit and short mode was just added. **Not yet confirmed:** a real AI-made game loading end to end.
- Not done yet: Raspberry Pi setup (Phase 4), joystick wiring (Phase 5), cabinet (Phase 6).

- Found Dec 12: every game became Star Dodge because Open-Verse's free daily AI allowance (Cloudflare Workers AI)
  was used up. It answers HTTP 200 with no `answer` and `general_unavailable: "ai_daily_limit"`; resets 00:00 UTC.
  The menu now shows the reason (`notice` in the /generate and /remix replies) before loading another game.
- Server is now threaded: one idle browser connection used to freeze the whole arcade.
- Found Dec 21: "Change my last game" sometimes came back cut off. Cause: Sonnet 5.5 thinks before writing, and thinking
  tokens count toward MAX_TOKENS (one change used 3,006 thinking + ~9,000 code = hit 12,000). Raised MAX_TOKENS to 24000
  and the Claude request timeout to 400 s. Same change then finished (12,220 tokens, 67 s, passed quick_check).
- Dec 21 real-key tests passed: new game, "Change my last game", and crash repair (deleted a `}` -> AI fixed it).
  watchdog.js now skips the blank-screen check while the tab is hidden (hidden tabs don't draw = false "blank").

- Dec 21 rebuild tested in a cloud workspace with Playwright and a fake AI: menu (mouse + keys), create 2P game,
  local P2 keys, game over → save → Top Games, My games, host room + guest in a second browser (keys and state
  both ways), bad room code, remix, crash → repair, phone layout + touch buttons. Not yet run with a real key
  or through a real Cloudflare tunnel.

- Dec 21 PLAYCRAFT rebuild tested with Playwright + fake AI (47 checks): tabs + keys, draft restore, 6-digit lobby
  before the game exists, guest waiting then auto-joining, score bar + lives, pause freezes the game, Game Over rate +
  save, library sorting/avg score, change, cancel build, crash repair keeping the page, paste invite link, phone layout.
  Found and fixed: Enter in the idea box also clicked Cancel (ui.js now ignores keys already handled).

## Known issues / next steps
0. ESP32 program written (`esp32/arcade_controls/arcade_controls.ino`): BLE HID keyboard using the ESP32 core's built-in
   BLE library (BLEHIDDevice), report ID 1, 6-key boot-style report; serial test mode at 115200. NOT yet compiled
   with the real ESP32 core (the cloud session could not download it) - only a plain C++ check with stand-in headers.
   If the student's compile fails, the likely spots are BLEHIDDevice::manufacturer(...) and
   BLESecurity::setAuthenticationMode(...), whose signatures changed between ESP32 core versions.
1. Run one real game with Open-Verse short mode. Watch the Terminal: if answers come back cut off
   ("file is cut off"), Open-Verse also limits answer length.
2. Better fix: raise Open-Verse's 500-char question limit to ~20,000 and its max output to ~8,000 tokens
   (in the Worker), then set `OPENVERSE_MAX_CHARS` to match — full rules, remix and repair come back.
   Or use a Claude key for game generation.
3. Typing ideas needs a keyboard on the arcade box (joystick can't type). Planned: small wireless keyboard.
4. The live Claude API path works for new games (Dec 12, real key, 46 s). Remix and repair not yet run with a real key.

## Rules for working on this
- Never put API keys in code, commits, or chat. They live only in `api_key.txt` (git-ignored).
- Keep it dependency-free and simple enough for a student to read.
- Test after every change: `python3 server.py --mock`, then a real game.

The step-by-step build guide (shopping list, phases 1–6, who does what) is a Claude Doc:
https://claude.ai/artifact/EGpMsyvTAvf8N8YKWwDGF5
