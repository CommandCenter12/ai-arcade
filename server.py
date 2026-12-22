"""
PLAYCRAFT (AI Arcade Generator) - the "brain" of the arcade.

Run it:   python3 server.py          (uses your API key)
          python3 server.py --mock   (no key needed, always serves the backup game)

Then open http://localhost:8000 in a browser.
To let friends anywhere in the world play, double-click "Start Online.command" (see README.md).

It only uses Python's built-in libraries, so there is nothing to pip install.
"""

import base64
import hashlib
import html as htmllib
import json
import os
import re
import secrets
import struct
import sys
import threading
import time
import urllib.request
import urllib.error
from datetime import datetime
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs

# ----------------------------------------------------------------------
# Settings you can change
# ----------------------------------------------------------------------
PORT = int(os.environ.get("PORT", 8000))
MODEL = "claude-sonnet-5-5"   # smarter, ~30-60 s.  Try "claude-haiku-5-5" for faster, cheaper games
MAX_TOKENS = 24000            # room for the AI to think AND write the code (thinking counts too)
MAX_FIX_TRIES = 1             # how many times to ask the AI to repair a crashing game
AI_AT_ONCE = 3                # how many games the AI may build at the same time
GAMES_PER_HOUR_EACH = 10      # per player (by internet address), so strangers can't use up your credit
GAMES_PER_DAY_TOTAL = 100     # for everyone together
OPENVERSE_URL = "https://open-verse-ai.boukeilehm.workers.dev/v1/ask"
OPENVERSE_MODEL = "qwen"      # Open-Verse's strongest model for code. Options: qwen, gemma, llama4, llama, auto

HERE = Path(__file__).parent
GAMES = HERE / "games"
GAMES.mkdir(exist_ok=True)
MOCK = "--mock" in sys.argv

# Read the API key from api_key.txt (just the key on its own line) or from .env
_txt = HERE / "api_key.txt"
if not _txt.exists():
    _txt.write_text("Paste your API key on the line below (an ova_... key or an sk-ant-... key), then save this file.\n\n")
for line in _txt.read_text().splitlines():
    line = line.strip().strip("()\"'")
    if line.startswith("sk-ant-"):
        os.environ.setdefault("ANTHROPIC_API_KEY", line)
    if line.startswith("ova_"):
        os.environ.setdefault("OPENVERSE_API_KEY", line)
_env = HERE / ".env"
if _env.exists():
    for line in _env.read_text().splitlines():
        if "=" in line and not line.strip().startswith("#"):
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"'))
OPENVERSE = os.environ.get("OPENVERSE_API_KEY", "").startswith("ova_")
if os.environ.get("ANTHROPIC_API_KEY", "").startswith("sk-ant-") and not os.environ["ANTHROPIC_API_KEY"].startswith("sk-ant-api"):
    print("WARNING: the key in api_key.txt doesn't start with sk-ant-api03-, so it's probably not an API key.\n"
          "         Make one at console.anthropic.com -> API Keys, or games will fail with 'key isn't accepted'.")
if not MOCK and not (OPENVERSE or os.environ.get("ANTHROPIC_API_KEY", "").startswith("sk-ant-")):
    print("No API key (sk-ant-... or ova_...) found in api_key.txt - running in MOCK mode (backup game only).")
    MOCK = True

# ----------------------------------------------------------------------
# What we tell the AI. This text decides game quality more than anything else.
# ----------------------------------------------------------------------
GAME_RULES = """
You write small arcade games that run in a web browser and on a Raspberry Pi arcade cabinet.

Output ONLY one complete HTML file. No explanation, no markdown fences.

Hard rules:
1. Everything in ONE file: HTML, CSS and JavaScript inline. No external scripts, images, fonts,
   and no network code at all (no fetch, no XMLHttpRequest, no WebSocket).
2. Draw the game on a single <canvas> that fills the whole window (resize it on window resize).
   Black page background, no scrollbars. Put the game's name in the <title>.
3. Controls. The page already has a helper object called window.arcade:
   - arcade.keys(1) returns {up, down, left, right, a, b} for player 1. Each is true while held.
     (Arrow keys, Space = a, Enter = b, or game controller 1.)
   - arcade.keys(2) is the same for player 2. (W A S D, F = a, G = b, controller 2, or a friend online.)
   Read arcade.keys(...) every frame for movement. For single presses (start, jump, shoot once)
   compare with last frame's value so holding the button doesn't repeat.
4. Start with a title screen showing the game name and "Press SPACE to start" (player 1's a).
5. Show the score (and lives or a timer if used) during play, big and readable from 1 metre away.
   Also call arcade.setScore(score) every time the score changes, and arcade.setLives(lives) if the
   game has lives, so the arcade's score bar above the game stays up to date.
6. A round must end (win or lose) within about 30-120 seconds.
7. When a round ends, call arcade.gameOver(score) exactly ONCE, then show an end screen with the
   result and final score:
   - a = play the same game again
   - b = go back to the arcade menu with: window.location.href = '/';
8. Use requestAnimationFrame and delta time (cap it at 0.05 s) so speed is the same on every computer.
9. Keep it simple and fun. Bright colours, simple shapes, under 600 lines. Make sure it has no syntax errors.
10. If the player's idea is too big for a small game, make a simple, playable version of its core idea.
11. Keep it kid-friendly: no gore, no bad language. If an idea isn't appropriate, make a fun clean version.
"""

TWO_PLAYER_RULES = """
This is a 2-PLAYER game. Player 1 uses arcade.keys(1), player 2 uses arcade.keys(2).
Both players are on the same screen at the same time (as a team or against each other). Show both scores.
It must ALSO work online, where one computer (the host) runs the game and the other (the guest) only shows it:
- Keep EVERYTHING that changes (which screen: 'title'/'play'/'over', positions, scores, enemies, timers...)
  in ONE plain object called S. Only numbers, strings, booleans, arrays and plain objects in S.
- Every frame do exactly this:
    if (arcade.isGuest) { if (arcade.state) S = arcade.state; draw(); }
    else { update(dt); arcade.sendState(S); draw(); }
- draw() only reads S and never changes it. Everything else happens in update().
- In update(), player 2's controls come from arcade.keys(2), whether they are local or online.
"""

# Open-Verse only accepts questions up to this many characters.
# If you raise the limit in your Worker, raise this number too.
OPENVERSE_MAX_CHARS = 500
SHORT_RULES = ("Output ONLY one complete HTML file with inline JS, no external files. "
               "Full-window canvas game. Arrows move, Space=action. Title screen 'Press SPACE'. "
               "Show score. At game over call arcade.gameOver(score), then Space restarts, "
               "Enter does location.href='/'. Kid-friendly. ")
SHORT_TWO_PLAYER = "2 players: P2 uses W A S D and F. "


def build_prompt(idea, players):
    """Turn the player's typed idea into a request for the AI."""
    text = ("Make this game. The player described it in their own words:\n"
            f"\"{idea[:1000]}\"\n"
            "Fill in anything they didn't say. Give it a short fun name.")
    if players == 2:
        text += "\n" + TWO_PLAYER_RULES
    return text


# ----------------------------------------------------------------------
# Talking to the AI
# ----------------------------------------------------------------------
def ask_ai(messages, meta):
    """Use your Open-Verse key if there is one, otherwise Claude."""
    if OPENVERSE:
        return ask_openverse(meta)
    return ask_claude(messages)


def openverse_question(meta):
    """Fit the request into Open-Verse's character limit: short rules + the player's own words."""
    rules = SHORT_RULES + (SHORT_TWO_PLAYER if meta["players"] == 2 else "") + "Game: "
    text = " ".join(meta["idea"].split())
    if meta.get("changes"):
        text += " Also: " + "; ".join(meta["changes"])
    room = OPENVERSE_MAX_CHARS - len(rules)
    if len(text) > room:
        print(f"Idea shortened from {len(text)} to {room} characters to fit Open-Verse's limit.")
    return rules + text[:room]


def reset_text(data):
    """Say when the free allowance comes back, in this computer's own time zone."""
    try:
        when = datetime.fromisoformat(data["ai_resets_at"].replace("Z", "+00:00")).astimezone()
        return f"It resets at {when.strftime('%I:%M %p').lstrip('0')} on {when.strftime('%A')}."
    except (KeyError, ValueError, AttributeError):
        return "It resets at midnight UTC."


def ask_openverse(meta):
    body = json.dumps({
        "question": openverse_question(meta),
        "model": OPENVERSE_MODEL,
        "style": "original",      # "simple" would rewrite the code into plain English
        "sources_only": False,
    }).encode()
    req = urllib.request.Request(OPENVERSE_URL, data=body, headers={
        "Authorization": "Bearer " + os.environ["OPENVERSE_API_KEY"],
        "Content-Type": "application/json",
        "Accept": "application/json",
        # Cloudflare blocks Python's default "Python-urllib" identity with 403, so name ourselves
        "User-Agent": "Mozilla/5.0 (Macintosh) AI-Arcade/1.0",
    })
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Open-Verse HTTP {e.code}: {e.read()[:400].decode('utf-8', 'replace')}")
    if not data.get("answer"):
        if data.get("general_unavailable") == "ai_daily_limit":
            raise RuntimeError("Open-Verse's free AI allowance for today is used up. " + reset_text(data))
        raise RuntimeError(f"Open-Verse gave no answer: {data.get('message') or str(data)[:300]}")
    return data["answer"]


def ask_claude(messages):
    """Send messages to the Claude API and return the text it writes back."""
    body = json.dumps({
        "model": MODEL,
        "max_tokens": MAX_TOKENS,
        "system": GAME_RULES,
        "messages": messages,
    }).encode()
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=body, headers={
        "x-api-key": os.environ["ANTHROPIC_API_KEY"],
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=400) as resp:   # big games can take a few minutes
            data = json.loads(resp.read())
    except urllib.error.HTTPError as e:
        said = e.read()[:400].decode("utf-8", "replace")
        print(f"Claude HTTP {e.code}: {said}")   # the full answer, for the Terminal
        if e.code == 401:
            raise RuntimeError("The AI key in api_key.txt isn't accepted. Make a new API key (it starts with "
                               "sk-ant-api03-) at console.anthropic.com, put it in api_key.txt, and restart the arcade.")
        if "credit balance" in said:
            raise RuntimeError("The AI account is out of credit. Add some under Billing at console.anthropic.com.")
        if e.code in (429, 529):
            raise RuntimeError("The AI is busy right now. Wait a minute and try again.")
        raise RuntimeError(f"The AI said no (error {e.code}). Check the Terminal window for details.")
    return "".join(part.get("text", "") for part in data["content"])


def clean_html(text):
    """Pull the HTML out of the AI's answer, even if it added ``` fences."""
    m = re.search(r"```(?:html)?\s*(.*?)```", text, re.S)
    if m:
        text = m.group(1)
    start = text.lower().find("<!doctype")
    if start == -1:
        start = text.lower().find("<html")
    return text[start:].strip() if start != -1 else text.strip()


def quick_check(html, meta):
    """Cheap checks before we even try to run the game. Returns a problem or None."""
    low = html.lower()
    if "<canvas" not in low:
        return "no <canvas> element"
    if "keydown" not in low and "arcade.keys" not in low:
        return "no controls (use arcade.keys)"
    if "</html>" not in low:
        return "file is cut off (no </html>) - the AI probably ran out of space"
    if re.search(r"<script[^>]+src=", low) or "fetch(" in low or "websocket" in low or "xmlhttprequest" in low:
        return "tries to use the internet"
    if meta["players"] == 2 and not OPENVERSE and "arcade.sendstate" not in low:
        return "2-player game doesn't call arcade.sendState(S), so online play won't work"
    return None


def build(messages, meta):
    """Ask the AI for a game and check it. One retry. Returns (html, problem)."""
    problem = None
    for attempt in range(2):
        with ai_slots:
            html = clean_html(ask_ai(messages, meta))
        problem = quick_check(html, meta)
        if not problem:
            return html, None
        print(f"Attempt {attempt + 1} failed quick check: {problem}")
        messages = messages + [{"role": "assistant", "content": html}, {"role": "user", "content":
                               f"That file has a problem: {problem}. Send the full fixed HTML file only."}]
    return None, problem


# ----------------------------------------------------------------------
# Saved games. Every game is two files in games/: <id>.html (the game) and <id>.json (its details)
# ----------------------------------------------------------------------
GAME_ID = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
files_lock = threading.Lock()   # one change to a game's details at a time
ai_slots = threading.Semaphore(AI_AT_ONCE)


def game_file(gid, ext):
    if not GAME_ID.match(gid or ""):
        raise KeyError(gid)
    return GAMES / f"{gid}.{ext}"


def load_meta(gid):
    path = game_file(gid, "json")
    if not path.exists():
        raise KeyError(gid)
    return json.loads(path.read_text(encoding="utf-8"))


def write_meta(meta):
    game_file(meta["id"], "json").write_text(json.dumps(meta, indent=1), encoding="utf-8")


def update_meta(gid, change):
    """Load a game's details, change them with change(meta), save. Safe when many players do it at once."""
    with files_lock:
        meta = load_meta(gid)
        change(meta)
        write_meta(meta)
        return meta


def title_of(html):
    m = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    title = htmllib.unescape(m.group(1)).strip() if m else ""
    return (title or "Untitled game")[:40]


def new_meta(idea, players, prompt, **extra):
    meta = {"id": time.strftime("%Y%m%d") + "-" + secrets.token_hex(3), "title": "", "idea": idea,
            "players": players, "changes": [], "prompt": prompt, "created": int(time.time()),
            "top": False, "plays": 0, "best": None, "fix_tries": 0}
    meta.update(extra)
    return meta


def store(meta, html):
    meta["title"] = title_of(html)
    game_file(meta["id"], "html").write_text(html, encoding="utf-8")
    with files_lock:
        write_meta(meta)


def summary(meta):
    out = {k: meta.get(k) for k in ("id", "title", "idea", "players", "plays", "best", "top", "created")}
    out["idea"] = (out["idea"] or "")[:160]
    stars = list((meta.get("ratings") or {}).values())
    out["rating"] = round(sum(stars) / len(stars), 1) if stars else None
    out["votes"] = len(stars)
    out["avg"] = round(meta["score_sum"] / meta["score_n"]) if meta.get("score_n") else None
    return out


def list_games(top=False, ids=None):
    out = []
    for path in GAMES.glob("*.json"):
        try:
            meta = json.loads(path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            continue
        if top and not meta.get("top"):
            continue
        if ids is not None and meta.get("id") not in ids:
            continue
        out.append(summary(meta))
    if top:
        out.sort(key=lambda g: (-(g["plays"] or 0), -(g["created"] or 0)))
    else:
        out.sort(key=lambda g: -(g["created"] or 0))
    return out[:50]


def import_old_games():
    """Games made by the first version (game_123.html) become Top Games, newest version of each name only."""
    newest = {}
    for path in sorted(GAMES.glob("game_*.html")):
        newest[title_of(path.read_text(encoding="utf-8"))] = path
    for title, path in newest.items():
        gid = "old-" + path.stem.split("_", 1)[1]
        if not game_file(gid, "json").exists():
            meta = new_meta("", 1, "Make a fun arcade game.", id=gid, top=True,
                            created=int(path.stat().st_mtime))
            store(meta, path.read_text(encoding="utf-8"))
            print("Added old game to Top Games:", title)


# ----------------------------------------------------------------------
# Making, changing and repairing games
# ----------------------------------------------------------------------
FALLBACK = "/play/fallback"


def make_game(idea, players, room=None):
    if MOCK:
        return {"play": FALLBACK, "notice": "No API key found in api_key.txt, so only the backup game works."}
    meta = new_meta(idea, players, build_prompt(idea, players))
    try:
        html, problem = build([{"role": "user", "content": meta["prompt"]}], meta)
    except Exception as e:  # no internet, bad key, API down...
        print("AI request failed:", e)
        return {"play": FALLBACK, "notice": str(e)}
    if problem:
        return {"play": FALLBACK, "notice": f"The AI's game was broken twice ({problem})."}
    store(meta, html)
    return {"play": play_url(meta, check=True, room=room), "id": meta["id"], "title": meta["title"]}


def play_url(meta, check=False, room=None):
    """Where to play a game. 2-player games always open in a lobby with a code a friend can join."""
    url = f"/play/{meta['id']}?" + ("check=1&" if check else "")
    if meta["players"] == 2:
        url += f"room={attach_room(room, meta['id'])}&host=1&"
    return url.rstrip("?&")


def remix_game(gid, change):
    """Make a NEW version of a game: "add a boss", "make it harder"... The old one stays as it was."""
    old = load_meta(gid)
    keep = {"play": f"/play/{gid}"}
    if MOCK:
        return dict(keep, notice="No API key found in api_key.txt, so games can't be changed.")
    meta = new_meta(old["idea"], old["players"], old["prompt"], changes=old["changes"] + [change[:1000]],
                    parent=gid)
    # Only send the original idea + the latest version, so each change costs about the same
    messages = [{"role": "user", "content": old["prompt"]},
                {"role": "assistant", "content": game_file(gid, "html").read_text(encoding="utf-8")},
                {"role": "user", "content": f"Change the game like this: {change[:1000]}\n"
                                            "Keep everything else that works. Send the full updated HTML file only."}]
    try:
        html, problem = build(messages, meta)
    except Exception as e:
        print("Change request failed:", e)
        return dict(keep, notice=str(e))
    if problem:
        return dict(keep, notice=f"That change broke the game ({problem}), so here is the last working version.")
    store(meta, html)
    return {"play": play_url(meta, check=True), "id": meta["id"], "title": meta["title"]}


def repair_game(gid, error, room=None):
    """A new game crashed in the browser. Ask the AI to fix it once, then give up."""
    if MOCK or (OPENVERSE and OPENVERSE_MAX_CHARS < 20000):
        return {"play": FALLBACK}   # Open-Verse: the game's code doesn't fit in its question limit
    meta = load_meta(gid)
    if meta["fix_tries"] >= MAX_FIX_TRIES:
        return {"play": FALLBACK}
    meta = update_meta(gid, lambda m: m.update(fix_tries=m["fix_tries"] + 1))
    messages = [{"role": "user", "content": meta["prompt"]},
                {"role": "assistant", "content": game_file(gid, "html").read_text(encoding="utf-8")},
                {"role": "user", "content": f"The game crashed in the browser with this error:\n{error}\n"
                                            "Fix it. Send the full fixed HTML file only."}]
    try:
        html, problem = build(messages, meta)
    except Exception as e:
        print("Repair request failed:", e)
        return {"play": FALLBACK}
    if problem:
        return {"play": FALLBACK}
    store(meta, html)
    return {"play": play_url(meta, check=True, room=room)}


# Limits, so a stranger with your link can't spend all your AI credit
usage = {"day": "", "total": 0, "by_player": {}}
usage_lock = threading.Lock()


def over_limit(who):
    with usage_lock:
        today = time.strftime("%Y-%m-%d")
        if usage["day"] != today:
            usage.update(day=today, total=0)
        if usage["total"] >= GAMES_PER_DAY_TOTAL:
            return f"The arcade has already built {GAMES_PER_DAY_TOTAL} games today. Play some Top Games and come back tomorrow!"
        recent = [t for t in usage["by_player"].get(who, []) if t > time.time() - 3600]
        if len(recent) >= GAMES_PER_HOUR_EACH:
            return f"You've built {GAMES_PER_HOUR_EACH} games this hour. Play some Top Games and try again later!"
        usage["by_player"][who] = recent + [time.time()]
        usage["total"] += 1
    return None


# ----------------------------------------------------------------------
# Online 2-player rooms. The host's browser runs the game; the server just passes messages along.
# ----------------------------------------------------------------------
# "508392" -> {"game": id or None, "host": WebSocket, "guest": WebSocket, "created": time, "guest_seen": time}
# A lobby can exist before its game does: the 2-player switch makes a code first, the game is added when it's built.
rooms = {}
rooms_lock = threading.Lock()


def room_code(text):
    """Friends may type "508 392", "508-392" or paste a whole invite link: keep only the 6 digits."""
    digits = re.sub(r"\D", "", str(text or ""))
    return digits[-6:] if len(digits) >= 6 else digits


def new_room(gid=None):
    with rooms_lock:
        for code in [c for c, r in rooms.items() if r["created"] < time.time() - 6 * 3600]:
            del rooms[code]   # forget rooms older than 6 hours
        while True:
            code = f"{secrets.randbelow(1_000_000):06d}"
            if code not in rooms:
                rooms[code] = {"game": gid, "host": None, "guest": None, "created": time.time(), "guest_seen": 0}
                return code


def attach_room(code, gid):
    """Put a game into an existing lobby (same code, so the friend doesn't need a new one), or make a new lobby."""
    with rooms_lock:
        room = rooms.get(room_code(code))
        if room:
            room["game"] = gid
            return room_code(code)
    return new_room(gid)


def room_info(code, as_guest=False):
    with rooms_lock:
        room = rooms.get(code)
        if not room:
            return None
        if as_guest:
            room["guest_seen"] = time.time()
        connected = sum(1 for r in ("host", "guest") if room[r] and room[r].open)
        return {"code": code, "game": room["game"], "players": connected,
                "guest_online": bool(room["guest"] and room["guest"].open),
                "guest_waiting": room["guest_seen"] > time.time() - 6}


class WebSocket:
    """A tiny WebSocket (a connection that stays open so both sides can send any time)."""
    MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"   # fixed by the WebSocket standard

    def __init__(self, handler):
        key = handler.headers.get("Sec-WebSocket-Key", "")
        accept = base64.b64encode(hashlib.sha1((key + self.MAGIC).encode()).digest()).decode()
        handler.wfile.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n"
                             f"Connection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n").encode())
        self.rfile, self.wfile = handler.rfile, handler.wfile
        self.lock = threading.Lock()
        self.open = True

    def send(self, text, opcode=0x81):
        data = text.encode() if isinstance(text, str) else text
        n = len(data)
        if n < 126:
            head = bytes([opcode, n])
        elif n < 65536:
            head = bytes([opcode, 126]) + struct.pack(">H", n)
        else:
            head = bytes([opcode, 127]) + struct.pack(">Q", n)
        with self.lock:
            try:
                self.wfile.write(head + data)
            except OSError:
                self.open = False

    def recv(self):
        """Wait for the next text message. Returns None when the connection closes."""
        while True:
            head = self.rfile.read(2)
            if len(head) < 2:
                return None
            opcode, n = head[0] & 0x0F, head[1] & 0x7F
            if n == 126:
                n = struct.unpack(">H", self.rfile.read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self.rfile.read(8))[0]
            if n > 2_000_000:
                return None
            mask = self.rfile.read(4) if head[1] & 0x80 else b"\0\0\0\0"
            raw = self.rfile.read(n)
            if len(raw) < n:
                return None
            # browsers scramble ("mask") what they send; undo it
            data = (int.from_bytes(raw, "big") ^ int.from_bytes((mask * (n // 4 + 1))[:n], "big")).to_bytes(n, "big") if n else b""
            if opcode == 8:      # close
                return None
            if opcode == 9:      # ping -> pong
                self.send(data, 0x8A)
            elif opcode in (0, 1):
                return data.decode("utf-8", "replace")


def tell_players(room):
    n = sum(1 for r in ("host", "guest") if room[r] and room[r].open)
    for r in ("host", "guest"):
        if room[r] and room[r].open:
            room[r].send(json.dumps({"t": "players", "n": n}))


def online_session(handler, code, role):
    ws = WebSocket(handler)
    handler.close_connection = True
    with rooms_lock:
        room = rooms.get(code)
        problem = None
        if not room:
            problem = "That room doesn't exist anymore. Ask your friend for a new code."
        elif role == "guest" and room["guest"] and room["guest"].open:
            problem = "That room is full (2 players already)."
        else:
            room[role] = ws
    if problem:
        ws.send(json.dumps({"t": "error", "msg": problem}))
        return
    tell_players(room)
    try:
        while True:
            msg = ws.recv()
            if msg is None:
                break
            other = room["guest" if role == "host" else "host"]
            if other and other.open:
                other.send(msg)   # pass it on: host -> guest (the game), guest -> host (the keys)
    except OSError:
        pass
    finally:
        ws.open = False
        with rooms_lock:
            if room[role] is ws:
                room[role] = None
        tell_players(room)


# ----------------------------------------------------------------------
# The web server
# ----------------------------------------------------------------------
def public_url():
    """The internet address friends use (written by "Start Online.command"), if there is one."""
    path = HERE / "public_url.txt"
    url = os.environ.get("PUBLIC_URL") or (path.read_text().strip() if path.exists() else "")
    return url if url.startswith("https://") else ""


def with_helpers(html, info):
    """Add our helper scripts (controls, save button, online play, crash watchdog) to the top of a game page."""
    tags = (f"<script>window.ARCADE_GAME = {json.dumps(info)};</script>"
            '<script src="/arcade.js"></script><script src="/gamepad.js"></script><script src="/watchdog.js"></script>')
    m = re.search(r"<head[^>]*>", html, re.I)
    if m:
        return html[:m.end()] + tags + html[m.end():]
    return tags + html


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(HERE / "web"), **kw)

    def who(self):
        # Through the Cloudflare tunnel every visitor looks like "localhost"; Cloudflare tells us the real address
        return self.headers.get("CF-Connecting-IP") or self.client_address[0]

    def send_text(self, text, ctype="text/html", code=200):
        data = text.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, obj, code=200):
        self.send_text(json.dumps(obj), "application/json", code)

    def do_GET(self):
        url = urlparse(self.path)
        q = parse_qs(url.query)
        path = url.path
        try:
            if path == "/status":
                return self.send_json({
                    "mode": "mock" if MOCK else ("openverse" if OPENVERSE else "claude"),
                    "max_idea": (OPENVERSE_MAX_CHARS - len(SHORT_RULES) - len(SHORT_TWO_PLAYER) - 6) if OPENVERSE else 1000,
                    "public_url": public_url()})
            if path == "/games/top":
                return self.send_json(list_games(top=True))
            if path == "/games":
                ids = set((q.get("ids") or [""])[0].split(",")) - {""}
                return self.send_json(list_games(ids=ids))
            if path.startswith("/room/"):
                info = room_info(room_code(path[6:]), as_guest=q.get("as") == ["guest"])
                if not info:
                    return self.send_json({"error": "No lobby with that code. Check the 6 digits and try again."}, 404)
                if info["game"]:
                    meta = load_meta(info["game"])
                    info.update(title=meta["title"], idea=meta["idea"][:160], players_needed=meta["players"])
                return self.send_json(info)
            if path == "/ws":
                code, role = room_code((q.get("room") or [""])[0]), (q.get("role") or [""])[0]
                return online_session(self, code, "host" if role == "host" else "guest")
            if path.startswith("/play/"):
                return self.play(path[6:], q)
            if path in ("/", "/index.html"):
                # fill in this arcade's own address, so shared links show the preview picture
                origin = public_url() or ("http://" + self.headers.get("Host", f"localhost:{PORT}"))
                page = (HERE / "web" / "index.html").read_text(encoding="utf-8")
                return self.send_text(page.replace("%ORIGIN%", origin))
        except KeyError:
            return self.send_json({"error": "No such game."}, 404)
        return super().do_GET()

    def play(self, gid, q):
        """/play/<id> is the game page (score bar on top, the game below). The game itself loads inside it
        from /play/<id>?embed=1, which is the AI's HTML with our helper scripts added."""
        is_guest = "room" in q and q.get("host") != ["1"]
        if gid == "fallback":
            meta = {"id": None, "title": "Star Dodge", "players": 1, "top": False, "plays": 0, "best": None}
        else:
            meta = load_meta(gid)
        if "embed" not in q:
            info = dict(summary(meta) if meta["id"] else meta, public_url=public_url())
            page = (HERE / "web" / "play.html").read_text(encoding="utf-8")
            return self.send_text(page.replace("/*PLAY*/", "window.PLAY = " + json.dumps(info).replace("<", "\\u003c") + ";"))
        if gid == "fallback":
            html = (HERE / "web" / "fallback.html").read_text(encoding="utf-8")
        else:
            html = game_file(gid, "html").read_text(encoding="utf-8")
            if not is_guest:
                meta = update_meta(gid, lambda m: m.update(plays=m["plays"] + 1))
        info = {"id": meta["id"], "title": meta["title"], "players": meta["players"], "top": meta["top"],
                "plays": meta["plays"], "best": meta["best"], "check": "check" in q, "public_url": public_url()}
        self.send_text(with_helpers(html, info))

    def do_POST(self):
        length = min(int(self.headers.get("Content-Length", 0)), 200_000)
        try:
            p = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            return self.send_json({"error": "bad request"}, 400)
        path = urlparse(self.path).path
        try:
            if path == "/generate":
                idea = str(p.get("idea", "")).strip()
                if not idea:
                    return self.send_json({"error": "Type an idea first."}, 400)
                limit = over_limit(self.who())
                if limit:
                    return self.send_json({"play": FALLBACK, "notice": limit})
                print("Making game:", idea[:200], f"({p.get('players', 1)} player)")
                result = make_game(idea, 2 if p.get("players") == 2 else 1, p.get("room"))
            elif path == "/remix":
                limit = over_limit(self.who())
                if limit:
                    return self.send_json({"play": f"/play/{p.get('id')}", "notice": limit})
                print("Changing game:", p.get("id"), str(p.get("change", ""))[:200])
                result = remix_game(str(p.get("id")), str(p.get("change", "")))
            elif path == "/repair":
                print("Game crashed:", p.get("id"), str(p.get("error"))[:300])
                result = repair_game(str(p.get("id")), str(p.get("error", "unknown error"))[:1500], p.get("room"))
            elif path == "/publish":
                meta = update_meta(str(p.get("id")), lambda m: m.update(top=True))
                print("Saved to Top Games:", meta["title"])
                result = {"ok": True}
            elif path == "/rate":
                stars, voter = p.get("stars"), str(p.get("voter", ""))[:40]
                if stars not in (1, 2, 3, 4, 5) or not voter:
                    return self.send_json({"error": "Rate from 1 to 5 stars."}, 400)
                # one vote per device; rating again changes your vote
                meta = update_meta(str(p.get("id")), lambda m: m.setdefault("ratings", {}).update({voter: stars}))
                result = summary(meta)
            elif path == "/score":
                score = p.get("score")
                if isinstance(score, (int, float)) and abs(score) < 1e12:
                    meta = update_meta(str(p.get("id")), lambda m: m.update(
                        best=score if m["best"] is None else max(m["best"], score),
                        score_sum=m.get("score_sum", 0) + score, score_n=m.get("score_n", 0) + 1))
                    result = summary(meta)
                else:
                    result = {"ok": True}
            elif path == "/room":
                # {} = a new empty lobby; {"id"} = a lobby for that game; "code" = reuse that lobby; "old" = drop it
                old = room_code(p.get("old"))
                with rooms_lock:
                    r = rooms.get(old)
                    if r and not (r["host"] and r["host"].open) and not (r["guest"] and r["guest"].open):
                        del rooms[old]
                if p.get("id"):
                    meta = load_meta(str(p.get("id")))
                    if meta["players"] != 2:
                        return self.send_json({"error": "That is a 1-player game. Pick a 2-player game for a lobby."}, 400)
                    url = play_url(meta, room=p.get("code"))
                    result = {"code": parse_qs(urlparse(url).query)["room"][0], "play": url}
                else:
                    code = room_code(p.get("code"))
                    result = {"code": code if room_info(code) else new_room()}
            else:
                return self.send_error(404)
        except KeyError:
            return self.send_json({"error": "No such game.", "play": FALLBACK}, 404)
        if "play" in result:
            print("->", result["play"], result.get("notice", ""))
        self.send_json(result)

    def log_message(self, *args):
        pass  # keep the terminal quiet


if __name__ == "__main__":
    import_old_games()
    print(f"PLAYCRAFT running at http://localhost:{PORT}  {'(MOCK MODE)' if MOCK else ''}")
    if public_url():
        print(f"Friends anywhere can play at {public_url()}")
    # "Threading" = each connection gets its own helper, so one player can't freeze the arcade for others
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
