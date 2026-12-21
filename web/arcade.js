// The helper every game gets (the server adds it to the top of each game page).
// Games use:  arcade.keys(1) / arcade.keys(2)  -> {up, down, left, right, a, b}
//             arcade.setScore(n), arcade.setLives(n) -> the score bar above the game
//             arcade.gameOver(score)           -> Game Over card: save to Top Games, rate 1-5 stars, play again
//             arcade.isGuest, arcade.state, arcade.sendState(S) -> online 2-player lobby
// It also pauses the game (Esc), remembers it in Recent Games, and shows touch buttons on phones.
// The game page (play.html) shows this game in a frame and reads arcade.hud / arcade.players / arcade.paused.
(function () {
  const info = window.ARCADE_GAME || {};
  const q = new URLSearchParams(location.search);
  const room = q.get("room");
  const isHost = !!room && q.get("host") === "1";
  const isGuest = !!room && !isHost;
  const embedded = window.parent !== window;
  const goMenu = (where = "/#library") => ((embedded ? window.parent : window).location.href = where);

  // ---------- Recent Games (kept in this browser, so it's still there tomorrow) ----------
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  if (info.id) {
    const recent = load("recentGames", []);
    const old = recent.find((g) => g.id === info.id);
    const list = recent.filter((g) => g.id !== info.id);
    list.unshift({ id: info.id, title: info.title, players: info.players, at: Date.now(), count: ((old && old.count) || 0) + 1 });
    keep("recentGames", list.slice(0, 60));
  }
  function voterId() {   // a random name for this browser, so each device gets one vote per game
    let v = localStorage.getItem("voter");
    if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("voter", v); }
    return v;
  }

  // ---------- Pause: the game's animation frames wait while paused ----------
  const raf = window.requestAnimationFrame.bind(window);
  let paused = false, waiting = [], pausedAt = 0, lost = 0;
  window.requestAnimationFrame = (cb) => {
    if (paused) { waiting.push(cb); return 0; }
    return raf((t) => cb(t - lost));   // time stands still while paused, so the game doesn't jump ahead
  };
  function setPaused(on) {
    if (on === paused || isGuest) return;
    paused = on;
    if (on) { pausedAt = performance.now(); showPause(); }
    else {
      lost += performance.now() - pausedAt;
      for (const k in held) held[k] = false;
      const run = waiting; waiting = [];
      run.forEach((cb) => raf((t) => cb(t - lost)));
      closeCard();
    }
  }

  // ---------- Keys: which buttons are held right now ----------
  const held = {};
  let card = null;   // the Pause or Game Over card, when one is open it gets the keys instead of the game
  addEventListener("keydown", (e) => { if (!card) held[e.code || e.key] = true; }, true);
  addEventListener("keyup", (e) => { held[e.code || e.key] = false; }, true);
  addEventListener("blur", () => { for (const k in held) held[k] = false; });

  const P1 = { up: ["ArrowUp"], down: ["ArrowDown"], left: ["ArrowLeft"], right: ["ArrowRight"],
               a: ["Space"], b: ["Enter", "NumpadEnter"] };
  const P2 = { up: ["KeyW"], down: ["KeyS"], left: ["KeyA"], right: ["KeyD"], a: ["KeyF"], b: ["KeyG"] };
  const NONE = { up: false, down: false, left: false, right: false, a: false, b: false };
  function read(map) {
    const k = {};
    for (const name in map) k[name] = map[name].some((code) => held[code]);
    return k;
  }
  let friendKeys = Object.assign({}, NONE);   // player 2's keys when they join the lobby online
  function keys(n) {
    if (n !== 2) return read(P1);
    const local = read(P2), k = {};
    // Player 2 can be on this keyboard (W A S D) or a friend online: both work
    for (const name in NONE) k[name] = local[name] || (isHost && friendKeys[name]);
    return k;
  }

  // ---------- Score bar ----------
  const hud = { score: null, lives: null, best: info.best ?? null };
  const setScore = (n) => { n = Number(n); if (isFinite(n)) hud.score = n; };
  const setLives = (n) => { n = Number(n); if (isFinite(n)) hud.lives = Math.max(0, Math.round(n)); };

  // ---------- Online lobby ----------
  let ws = null, players = 1, state = null, lastSent = 0, problem = "";
  function send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
  function connect() {
    const proto = location.protocol === "https:" ? "wss://" : "ws://";
    ws = new WebSocket(`${proto}${location.host}/ws?room=${encodeURIComponent(room)}&role=${isHost ? "host" : "guest"}`);
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.t === "players") { players = m.n; if (players < 2) friendKeys = Object.assign({}, NONE); }
      else if (m.t === "state") { state = m.s; if (m.h) Object.assign(hud, m.h); }
      else if (m.t === "keys") friendKeys = Object.assign({}, NONE, m.k);
      else if (m.t === "error") { problem = m.msg; showCover(); }
    };
    ws.onclose = () => { players = 1; if (!problem) setTimeout(connect, 2000); };
  }
  // The host sends the whole game (the S object) about 30 times a second, plus the score bar
  function sendState(S) {
    const now = performance.now();
    if (!isHost || now - lastSent < 33) return;
    lastSent = now;
    send({ t: "state", s: S, h: { score: hud.score, lives: hud.lives } });
  }
  // The guest sends its keys whenever they change (arrows OR W A S D both work for the guest)
  let lastKeys = "";
  function guestLoop() {
    const a = read(P1), b = read(P2), k = {};
    for (const name in NONE) k[name] = a[name] || b[name];
    const text = JSON.stringify(k);
    if (text !== lastKeys) { lastKeys = text; send({ t: "keys", k }); }
    if (state && cover) { cover.remove(); cover = null; }
    raf(guestLoop);
  }

  // ---------- Game over: score, rate, save to Top Games, play again ----------
  let saved = !!info.top, roundStart = Date.now();
  const post = (path, body) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());

  function gameOver(score) {
    if (isGuest || card?.id === "pc-over") return;
    score = Number(score) || 0;
    hud.score = score;
    const secs = Math.round((Date.now() - roundStart) / 1000);
    roundStart = Date.now();
    hud.best = Math.max(hud.best ?? score, score);
    if (info.id) post("/score", { id: info.id, score }).then((d) => { if (d.best != null) hud.best = d.best; }).catch(() => {});
    showOver(Math.round(score), secs);
  }
  function save() {
    if (saved || !info.id || isGuest) return;
    saved = true;
    post("/publish", { id: info.id }).catch(() => {});
    const mine = load("savedGames", []);
    if (!mine.includes(info.id)) keep("savedGames", [info.id, ...mine].slice(0, 200));
    const b = document.getElementById("pc-save");
    if (b) { b.innerHTML = ICON.check + "<span>Saved to Top Games</span>"; b.classList.add("done"); b.disabled = true; }
  }
  function rate(stars) {
    if (!info.id) return;
    localStorage.setItem("rated:" + info.id, stars);
    post("/rate", { id: info.id, stars, voter: voterId() }).catch(() => {});
    document.querySelectorAll(".pc-star").forEach((s, i) => { s.classList.toggle("on", i < stars); s.setAttribute("aria-pressed", i + 1 === stars); });
    const t = document.getElementById("pc-thanks");
    if (t) t.textContent = `Thanks. You gave it ${stars} star${stars === 1 ? "" : "s"}.`;
  }

  // ---------- Cards drawn over the game (Pause, Game Over, joining) ----------
  const ICON = {
    star: '<svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.52 2.3a.53.53 0 0 1 .95 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.16.76a.53.53 0 0 1 .3.9l-3.74 3.64a2.12 2.12 0 0 0-.61 1.88l.88 5.14a.53.53 0 0 1-.77.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.02a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .3-.9l5.16-.76a2.12 2.12 0 0 0 1.6-1.16z"/></svg>',
    check: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    play: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3.5v17a.5.5 0 0 0 .77.42l13.2-8.5a.5.5 0 0 0 0-.84L6.77 3.08A.5.5 0 0 0 6 3.5z"/></svg>',
    arrow: (d) => `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="transform:rotate(${d}deg)"><path d="m6 15 6-6 6 6"/></svg>`,
  };
  const css = `
  @font-face{font-family:"Figtree";font-weight:400 800;font-display:swap;src:url("/fonts/figtree.woff2") format("woff2")}
  .pc{position:fixed;z-index:2147483000;font:500 16px/1.5 "Figtree","Avenir Next",Avenir,"Segoe UI",system-ui,-apple-system,Roboto,sans-serif;color:#0F172A;-webkit-font-smoothing:antialiased}
  .pc-back{inset:0;background:rgba(15,23,42,.45);display:grid;place-items:center;padding:16px;animation:pcIn .2s cubic-bezier(.2,.7,.2,1) both}
  .pc-card{background:#fff;border:1px solid #E5E7EB;border-radius:10px;width:min(420px,100%);padding:24px;display:grid;gap:14px;text-align:center;
    box-shadow:0 1px 2px rgba(120,80,20,.05),0 18px 40px -18px rgba(60,40,10,.45);max-height:calc(100vh - 32px);overflow:auto}
  .pc-card{align-content:start;height:auto}.pc-card p,.pc-card h2{margin:0}
  .pc-card h2{font-size:24px;line-height:1.2}
  .pc-card .t{font-weight:700;font-size:17px;margin-top:-6px}
  .pc-card .big{font-size:20px;font-weight:600}.pc-card .big b{font-size:30px;font-variant-numeric:tabular-nums}
  .pc-card .s{font-size:14px;color:#475569}
  .pc-card hr{border:0;border-top:1px solid #E5E7EB;margin:2px 0;width:100%}
  .pc-stars{display:flex;justify-content:center;gap:4px}
  .pc-star{background:none;border:0;padding:2px;color:#D6D3D1;cursor:pointer;border-radius:6px}
  .pc-star.on,.pc-star:hover{color:#F59E0B}
  .pc-row{display:flex;gap:10px}.pc-row>*{flex:1}
  .pc-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:44px;padding:0 14px;border-radius:8px;border:1px solid #E5E7EB;
    background:#fff;font:inherit;font-weight:600;white-space:nowrap;cursor:pointer;color:#0F172A}
  .pc-btn:hover{background:#F3F1EC}
  .pc-btn.main{background:#F59E0B;border-color:#D97706}.pc-btn.main:hover{background:#D97706}
  .pc-btn.done{background:#F0FDF4;border-color:#BBF7D0;color:#15803D;cursor:default}
  .pc :focus{outline:none}.pc :focus-visible,.pc .pc-btn:focus,.pc .pc-star:focus{outline:3px solid #0F172A;outline-offset:2px}
  .pc-chip{justify-self:center;display:inline-flex;gap:6px;align-items:center;height:28px;padding:0 10px;border-radius:6px;background:#FFFBEB;
    border:1px solid #FEF3C7;color:#92400E;font-size:14px;font-weight:600}
  .pc-chip b{font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace}
  .pc-cover{inset:0;background:#FAF9F6;display:grid;place-items:center;text-align:center;padding:24px}
  .pc-cover div{display:grid;gap:8px;max-width:420px}.pc-cover b{font-size:22px}.pc-cover span{color:#475569}
  .pc-touch span{position:fixed;display:grid;place-items:center;width:62px;height:62px;background:rgba(255,255,255,.18);
    border:2px solid rgba(255,255,255,.55);color:#fff;border-radius:12px;touch-action:none;font-weight:700;font-size:22px;user-select:none;-webkit-user-select:none}
  .pc-touch span.on{background:rgba(245,158,11,.85);border-color:#F59E0B}
  .pc-touch [data-code=ArrowUp]{left:82px;bottom:152px}.pc-touch [data-code=ArrowDown]{left:82px;bottom:20px}
  .pc-touch [data-code=ArrowLeft]{left:16px;bottom:86px}.pc-touch [data-code=ArrowRight]{left:148px;bottom:86px}
  .pc-touch [data-code=Space],.pc-touch [data-code=Enter]{border-radius:50%;width:76px;height:76px}
  .pc-touch [data-code=Space]{right:18px;bottom:40px}.pc-touch [data-code=Enter]{right:18px;bottom:130px}
  @keyframes pcIn{from{opacity:0}to{opacity:1}}
  @media (prefers-reduced-motion:reduce){.pc-back{animation:none}}`;

  function el(id, cls, html) {
    let d = document.getElementById(id);
    if (!d) { d = document.createElement("div"); d.id = id; document.body.appendChild(d); }
    d.className = "pc " + cls;
    d.innerHTML = html;
    return d;
  }
  function openCard(id, html, onKey) {
    closeCard();
    const d = el(id, "pc-back", `<div class="pc-card" role="dialog" aria-modal="true">${html}</div>`);
    card = { id, el: d, onKey };
    for (const k in held) held[k] = false;
    (d.querySelector("[data-first]") || d.querySelector("button"))?.focus();
    return d;
  }
  function closeCard() {
    if (!card) return;
    card.el.remove();
    card = null;
    window.focus();
  }

  // While a card is open it gets the keys, not the game. Arrows move between its buttons.
  addEventListener("keydown", (e) => {
    if (!card) {
      if (e.code === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); isGuest ? showPause() : setPaused(true); }
      return;
    }
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;
    const btns = [...card.el.querySelectorAll("button:not(:disabled)")];
    const i = btns.indexOf(document.activeElement);
    if (/^Arrow(Right|Down)$/.test(e.code)) return btns[(i + 1) % btns.length]?.focus();
    if (/^Arrow(Left|Up)$/.test(e.code)) return btns[(i - 1 + btns.length) % btns.length]?.focus();
    if (e.code === "Space" || e.code === "Enter" || e.code === "NumpadEnter") return (btns[i] || btns[0])?.click();
    card.onKey(e.code);
  }, true);

  function showPause() {
    if (isGuest) {   // only the host can pause; the guest gets a small menu instead
      const g = openCard("pc-pause", `<h2>Menu</h2><p class="s">The host's game keeps running while this is open.</p>
        <div class="pc-row"><button class="pc-btn main" data-first id="pc-res">Back to Game</button><button class="pc-btn" id="pc-quit">Leave Lobby</button></div>`,
        (code) => { if (code === "Escape") closeCard(); });
      g.querySelector("#pc-res").onclick = closeCard;
      g.querySelector("#pc-quit").onclick = () => goMenu("/#multiplayer");
      return;
    }
    const d = openCard("pc-pause", `<h2>Paused</h2><p class="t">${esc(info.title || "Game")}</p>
      <p class="s">Esc, Space or Enter goes back to the game.</p>
      <div class="pc-row"><button class="pc-btn main" data-first id="pc-res">${ICON.play}<span>Resume</span></button>
      <button class="pc-btn" id="pc-quit">Quit Game</button></div>`,
      (code) => { if (code === "Escape") setPaused(false); if (code === "KeyQ") goMenu(); });
    d.querySelector("#pc-res").onclick = () => setPaused(false);
    d.querySelector("#pc-quit").onclick = () => goMenu();
  }

  function showOver(score, secs) {
    const mine = Number(localStorage.getItem("rated:" + info.id)) || 0;
    const time = secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`;
    const today = new Date().toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
    const d = openCard("pc-over", `<h2>Game Over</h2><p class="t">${esc(info.title || "Game")}</p>
      <p class="big">Your score: <b>${score.toLocaleString()}</b></p>
      <p class="s">Time played ${time} · High score ${Math.round(Math.max(hud.best ?? 0, score)).toLocaleString()}${info.plays ? ` · ${info.plays.toLocaleString()} play${info.plays === 1 ? "" : "s"}` : ""}</p>
      ${info.id ? `<hr><p style="font-weight:600;margin:0">How was it? Rate it so others find the good games.</p>
      <div class="pc-stars" role="group" aria-label="Rate from 1 to 5 stars">${[1, 2, 3, 4, 5].map((n) =>
        `<button class="pc-star ${n <= mine ? "on" : ""}" data-n="${n}" aria-label="${n} star${n === 1 ? "" : "s"}" aria-pressed="${n === mine}">${ICON.star}</button>`).join("")}</div>
      <p class="s" id="pc-thanks">${mine ? `You gave it ${mine} star${mine === 1 ? "" : "s"}. Press 1 to 5 to change.` : "Click a star or press 1 to 5"}</p>` : ""}
      <div class="pc-row">${info.id ? `<button class="pc-btn ${saved ? "done" : ""}" id="pc-save" ${saved ? "disabled" : ""}>${saved ? ICON.check + "<span>Saved to Top Games</span>" : "<span>Save to Top Games</span>"}</button>` : ""}
        <button class="pc-btn main" data-first id="pc-again">${ICON.play}<span>Play Again</span></button></div>
      ${room ? `<span class="pc-chip">Lobby <b>${room.slice(0, 3)} ${room.slice(3)}</b> · ${players >= 2 ? "2 players" : "Player 2 not here"}</span>` : ""}
      ${info.id ? `<p class="s" style="margin:0">Saved to Recent Games on ${today}. Esc closes this card.</p>` : ""}`,
      (code) => {
        if (code === "Escape") closeCard();
        if (code === "KeyT") save();
        if (/^Digit[1-5]$/.test(code)) rate(Number(code[5]));
      });
    d.querySelectorAll(".pc-star").forEach((s) => (s.onclick = () => rate(Number(s.dataset.n))));
    if (d.querySelector("#pc-save")) d.querySelector("#pc-save").onclick = save;
    d.querySelector("#pc-again").onclick = () => location.reload();
  }

  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let cover = null;
  function showCover() {
    if (!document.body) return;
    const code = room ? room.slice(0, 3) + " " + room.slice(3) : "";
    if (!cover && !problem && !isGuest) return;
    cover = el("pc-cover", "pc-cover", problem
      ? `<div><b>Can't join this lobby</b><span>${esc(problem)}</span><button class="pc-btn main" onclick="(parent!==window?parent:window).location.href='/#multiplayer'">Back to Multiplayer</button></div>`
      : `<div><b>Joining lobby ${code}...</b><span>The game appears here when the host is playing.</span></div>`);
  }

  // Phones and tablets have no keyboard: a d-pad and A / B buttons that press the same keys
  function touchControls() {
    const names = { ArrowUp: ICON.arrow(0), ArrowDown: ICON.arrow(180), ArrowLeft: ICON.arrow(-90), ArrowRight: ICON.arrow(90), Space: "A", Enter: "B" };
    const KEY = { ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", Space: " ", Enter: "Enter" };
    const pad = el("pc-touch", "pc-touch", Object.keys(names).map((c) => `<span data-code="${c}">${names[c]}</span>`).join(""));
    pad.querySelectorAll("[data-code]").forEach((b) => {
      const fire = (type) => (e) => {
        e.preventDefault();
        b.classList.toggle("on", type === "keydown");
        dispatchEvent(new KeyboardEvent(type, { key: KEY[b.dataset.code], code: b.dataset.code, bubbles: true }));
      };
      b.addEventListener("touchstart", fire("keydown"), { passive: false });
      b.addEventListener("touchend", fire("keyup"), { passive: false });
      b.addEventListener("touchcancel", fire("keyup"), { passive: false });
    });
  }

  function setup() {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    if (matchMedia("(pointer: coarse)").matches) touchControls();
    if (isGuest) { cover = true; showCover(); }
    // Without the game page around it (someone opened the bare game), Esc still pauses and Quit still works
  }
  if (document.body) setup(); else addEventListener("DOMContentLoaded", setup);

  if (room) {
    connect();
    setInterval(() => send({ t: "ping" }), 20000);   // keeps the connection open through the internet
    if (isGuest) raf(guestLoop);
  }

  window.arcade = {
    keys, gameOver, sendState, save, setScore, setLives,
    pause: () => setPaused(true), resume: () => setPaused(false),
    togglePause: () => (isGuest ? showPause() : setPaused(!paused)),
    isGuest, isHost, online: !!room,
    get paused() { return paused; },
    get hud() { return { score: hud.score, lives: hud.lives, best: hud.best }; },
    get state() { return state; },
    get players() { return room ? players : info.players || 1; },
  };
})();
