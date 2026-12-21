// The helper every game gets (the server adds it to the top of each game page).
// It gives games:  arcade.keys(1) / arcade.keys(2)  -> {up, down, left, right, a, b}
//                  arcade.gameOver(score)           -> saves the best score, offers Save + star rating
//                  arcade.isGuest, arcade.state, arcade.sendState(S)  -> online 2-player lobby
// It also remembers the game in "Recent games", and draws the small Menu / Save buttons,
// the lobby code bar and touch buttons on phones on top of the game.
(function () {
  const info = window.ARCADE_GAME || {};
  const q = new URLSearchParams(location.search);
  const room = q.get("room");
  const isHost = !!room && q.get("host") === "1";
  const isGuest = !!room && !isHost;

  // ---------- Recent games (kept in this browser, so it's still there tomorrow) ----------
  if (info.id) {
    try {
      const recent = JSON.parse(localStorage.getItem("recentGames") || "[]").filter((g) => g.id !== info.id);
      recent.unshift({ id: info.id, title: info.title, players: info.players, at: Date.now() });
      localStorage.setItem("recentGames", JSON.stringify(recent.slice(0, 60)));
    } catch (e) {}
  }
  function voterId() {   // a random name for this browser, so each device gets one vote per game
    let v = localStorage.getItem("voter");
    if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("voter", v); }
    return v;
  }

  // ---------- Keys: which buttons are held right now ----------
  const held = {};
  addEventListener("keydown", (e) => { held[e.code || e.key] = true; }, true);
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
      else if (m.t === "state") state = m.s;
      else if (m.t === "keys") friendKeys = Object.assign({}, NONE, m.k);
      else if (m.t === "error") problem = m.msg;
      drawBar();
    };
    ws.onclose = () => { if (!problem) setTimeout(connect, 2000); players = 1; drawBar(); };
  }

  // The host sends the whole game (the S object) about 30 times a second
  function sendState(S) {
    const now = performance.now();
    if (!isHost || now - lastSent < 33) return;
    lastSent = now;
    send({ t: "state", s: S });
  }

  // The guest sends its keys whenever they change (arrows OR W A S D both work for the guest)
  let lastKeys = "";
  function guestLoop() {
    const a = read(P1), b = read(P2), k = {};
    for (const name in NONE) k[name] = a[name] || b[name];
    const text = JSON.stringify(k);
    if (text !== lastKeys) { lastKeys = text; send({ t: "keys", k }); }
    if (state && cover) { cover.remove(); cover = null; }
    requestAnimationFrame(guestLoop);
  }

  // ---------- Game over: save to Top games + rate ----------
  let saved = !!info.top, ended = false;

  function post(path, body) {
    return fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then((r) => r.json());
  }

  function gameOver(score) {
    if (isGuest || !info.id) return;
    score = Number(score) || 0;
    post("/score", { id: info.id, score }).catch(() => {});
    ended = true;
    showEndCard(Math.round(score));
  }

  function save() {
    if (saved || !info.id || isGuest) return;
    saved = true;
    post("/publish", { id: info.id }).catch(() => {});
    const top = document.getElementById("arc-save");
    if (top) top.remove();
    const b = document.getElementById("arc-end-save");
    if (b) { b.textContent = "✓ In Top games"; b.classList.add("done"); }
    else toast("✓ Saved to Top games");
  }

  function rate(stars) {
    if (!info.id) return;
    localStorage.setItem("rated:" + info.id, stars);
    post("/rate", { id: info.id, stars, voter: voterId() }).catch(() => {});
    document.querySelectorAll("#arc-end .arc-star").forEach((s, i) => s.classList.toggle("on", i < stars));
    const t = document.getElementById("arc-end-thanks");
    if (t) t.textContent = "Thanks!";
  }

  addEventListener("keydown", (e) => {
    if (e.code === "KeyT" && !isGuest) save();                    // T (or controller Y / Triangle) = save
    if (e.code === "Escape") location.href = "/";                 // Esc (or controller View / Create) = menu
    if (ended && /^Digit[1-5]$/.test(e.code)) rate(Number(e.code[5]));   // 1-5 = star rating after a game
  });

  // ---------- Things drawn on top of the game ----------
  const css = `
  .arc-ui{position:fixed;z-index:99999;font:600 15px/1.3 ui-rounded,"SF Pro Rounded","Nunito",system-ui,-apple-system,"Segoe UI",sans-serif;
    color:#2b2a33;user-select:none}
  .arc-btn{background:#fff;border-radius:999px;padding:9px 16px;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25)}
  .arc-btn:hover{background:#ffe9e4}
  #arc-menu{top:12px;left:12px} #arc-save{top:12px;right:12px}
  #arc-bar{top:12px;left:50%;transform:translateX(-50%);background:#fff;border-radius:16px;padding:10px 18px;
    text-align:center;box-shadow:0 4px 20px rgba(0,0,0,.3);max-width:80vw;transition:opacity .5s}
  #arc-bar b{color:#ff6a4d;font-size:22px;letter-spacing:.15em}
  #arc-bar small{display:block;color:#6d6a78;font-weight:500}
  #arc-toast{bottom:6vh;left:50%;transform:translateX(-50%);background:#fff;border-radius:999px;padding:12px 22px;
    box-shadow:0 4px 20px rgba(0,0,0,.3)}
  #arc-end{bottom:5vh;left:50%;transform:translateX(-50%);background:#fff;border-radius:20px;padding:16px 22px;
    box-shadow:0 6px 30px rgba(0,0,0,.35);display:flex;align-items:center;gap:18px;white-space:nowrap}
  #arc-end .score{font-size:22px;font-weight:800}
  #arc-end-save{background:#ff6a4d;color:#fff;border-radius:999px;padding:10px 16px;cursor:pointer}
  #arc-end-save.done{background:#e3f6ef;color:#178a63;cursor:default}
  .arc-star{font-size:28px;color:#d9d6e0;cursor:pointer;line-height:1} .arc-star.on,.arc-star:hover{color:#ffb020}
  #arc-end-x{color:#9a97a5;cursor:pointer;font-size:20px;padding:0 4px}
  #arc-cover{inset:0;background:#fbf7f2;display:flex;align-items:center;justify-content:center;flex-direction:column;
    font-size:26px;gap:12px;text-align:center;padding:0 10vw}
  #arc-cover small{font-size:16px;color:#6d6a78;font-weight:500}
  #arc-touch{inset:auto 0 0 0;height:0;touch-action:none}
  #arc-touch span{position:fixed;display:flex;align-items:center;justify-content:center;width:64px;height:64px;
    background:rgba(255,255,255,.22);border:2px solid rgba(255,255,255,.6);color:#fff;font-size:22px;border-radius:16px}
  #arc-touch span.on{background:rgba(255,106,77,.8)}
  .arc-dpad span[data-code=ArrowUp]{left:84px;bottom:156px} .arc-dpad span[data-code=ArrowDown]{left:84px;bottom:20px}
  .arc-dpad span[data-code=ArrowLeft]{left:16px;bottom:88px} .arc-dpad span[data-code=ArrowRight]{left:152px;bottom:88px}
  .arc-ab span{border-radius:50%!important;width:80px!important;height:80px!important;font-size:28px!important}
  .arc-ab span[data-code=Space]{right:20px;bottom:70px} .arc-ab span[data-code=Enter]{right:116px;bottom:24px}`;

  let cover = null, toastTimer = 0;

  function el(id, html, cls) {
    let d = document.getElementById(id);
    if (!d) { d = document.createElement("div"); d.id = id; document.body.appendChild(d); }
    d.className = "arc-ui " + (cls || "");
    d.innerHTML = html;
    d.onmousedown = (e) => e.preventDefault();   // don't steal the keyboard from the game
    return d;
  }

  function toast(text) {
    const d = el("arc-toast", text);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => d.remove(), 2500);
  }

  function showEndCard(score) {
    const mine = Number(localStorage.getItem("rated:" + info.id)) || 0;
    const d = el("arc-end", `<span class="score">Score ${score}</span>
      <span id="arc-end-save" class="${saved ? "done" : ""}">${saved ? "✓ In Top games" : "★ Save to Top games (T)"}</span>
      <span>${[1, 2, 3, 4, 5].map((n) => `<span class="arc-star ${n <= mine ? "on" : ""}" data-n="${n}">★</span>`).join("")}</span>
      <span id="arc-end-thanks" style="color:#6d6a78;font-weight:500">${mine ? "Thanks!" : "Rate it (1-5)"}</span>
      <span id="arc-end-x" title="Close">✕</span>`);
    d.querySelector("#arc-end-save").onclick = save;
    d.querySelectorAll(".arc-star").forEach((s) => (s.onclick = () => rate(Number(s.dataset.n))));
    d.querySelector("#arc-end-x").onclick = () => d.remove();
  }

  function drawBar() {
    if (!room || !document.body) return;
    const where = (info.public_url || location.origin).replace(/^https?:\/\//, "");
    let html;
    if (problem) html = problem;
    else if (isHost && players < 2)
      html = `Lobby code <b>${room}</b><small>A friend opens ${where} → Join lobby → types the code. Or play here with W A S D.</small>`;
    else if (isHost) html = `Lobby <b>${room}</b> · your friend joined!`;
    else html = players < 2 ? `Lobby <b>${room}</b> · the host left` : `Lobby <b>${room}</b> · you are player 2`;
    const bar = el("arc-bar", html);
    bar.style.opacity = "1";
    if (players >= 2) setTimeout(() => { if (players >= 2) bar.style.opacity = "0"; }, 3000);
    if (cover && problem) cover.innerHTML = `${problem}<small>Press Esc for the menu</small>`;
  }

  // Phones and tablets have no keyboard: show a d-pad and A / B buttons that press the same keys
  function touchControls() {
    const pad = el("arc-touch", `
      <div class="arc-dpad">${["ArrowUp", "ArrowLeft", "ArrowRight", "ArrowDown"].map((c) =>
        `<span data-code="${c}">${{ ArrowUp: "▲", ArrowLeft: "◀", ArrowRight: "▶", ArrowDown: "▼" }[c]}</span>`).join("")}</div>
      <div class="arc-ab"><span data-code="Enter">B</span><span data-code="Space">A</span></div>`);
    const KEY = { ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight", Space: " ", Enter: "Enter" };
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
    el("arc-menu", "← Menu", "arc-btn").onclick = () => (location.href = "/");
    if (info.id && !saved && !isGuest) el("arc-save", "★ Save (T)", "arc-btn").onclick = save;
    if (matchMedia("(pointer: coarse)").matches) touchControls();
    if (isGuest) cover = el("arc-cover", `Joining lobby ${room}…<small>The game appears here when the host is ready</small>`);
    drawBar();
  }
  if (document.body) setup(); else addEventListener("DOMContentLoaded", setup);

  if (room) {
    connect();
    setInterval(() => send({ t: "ping" }), 20000);   // keeps the connection open through the internet
    if (isGuest) requestAnimationFrame(guestLoop);
  }

  window.arcade = {
    keys, gameOver, sendState, save,
    isGuest, isHost, online: !!room,
    get state() { return state; },
    get players() { return room ? players : info.players || 1; },
  };
})();
