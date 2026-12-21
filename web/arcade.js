// The helper every game gets (the server adds it to the top of each game page).
// It gives games:  arcade.keys(1) / arcade.keys(2)  -> {up, down, left, right, a, b}
//                  arcade.gameOver(score)           -> saves the best score, offers "Save to Top Games"
//                  arcade.isGuest, arcade.state, arcade.sendState(S)  -> online 2-player
// It also draws the small MENU / SAVE buttons and the online room bar on top of the game.
(function () {
  const info = window.ARCADE_GAME || {};
  const q = new URLSearchParams(location.search);
  const room = q.get("room");
  const isHost = !!room && q.get("host") === "1";
  const isGuest = !!room && !isHost;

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
  let friendKeys = Object.assign({}, NONE);   // player 2's keys when they play online

  function keys(n) {
    if (n === 2 && isHost) return Object.assign({}, friendKeys);
    return read(n === 2 ? P2 : P1);
  }

  // ---------- Online 2-player ----------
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

  // ---------- Game over + saving to Top Games ----------
  let saved = !!info.top;

  function post(path, body) {
    return fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then((r) => r.json());
  }

  function gameOver(score) {
    if (isGuest || !info.id) return;
    score = Number(score) || 0;
    post("/score", { id: info.id, score }).catch(() => {});
    if (!saved) toast(`GAME OVER &nbsp;·&nbsp; SCORE ${Math.round(score)}`, true);
  }

  function save() {
    if (saved || !info.id) return;
    saved = true;
    post("/publish", { id: info.id }).catch(() => {});
    const btn = document.getElementById("arc-save");
    if (btn) btn.remove();
    toast("✓ SAVED TO TOP GAMES", false);
  }

  addEventListener("keydown", (e) => {
    if (e.code === "KeyT" && !isGuest) save();          // T (or controller Y / Triangle) = save to Top Games
    if (e.code === "Escape") location.href = "/";       // ESC (or controller View / Create) = back to menu
  });

  // ---------- Things drawn on top of the game ----------
  const css = `
  .arc-ui{position:fixed;z-index:99999;font:700 14px/1 "DIN Condensed","Bahnschrift","Arial Narrow",Impact,sans-serif;
    letter-spacing:.12em;text-transform:uppercase;color:#e8ebe4;user-select:none}
  .arc-btn{background:rgba(10,12,11,.72);border:1px solid rgba(255,138,0,.55);padding:9px 14px;cursor:pointer;
    clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}
  .arc-btn:hover{background:rgba(255,138,0,.9);color:#000}
  #arc-menu{top:10px;left:10px} #arc-save{top:10px;right:10px}
  #arc-bar{top:10px;left:50%;transform:translateX(-50%);background:rgba(10,12,11,.85);border:1px solid #ff8a00;
    padding:10px 18px;text-align:center;line-height:1.5;max-width:70vw}
  #arc-bar b{color:#ff8a00;font-size:20px;letter-spacing:.25em}
  #arc-toast{bottom:6vh;left:50%;transform:translateX(-50%);background:rgba(10,12,11,.92);border-left:6px solid #ff8a00;
    padding:16px 22px;font-size:20px;display:flex;gap:18px;align-items:center;white-space:nowrap}
  #arc-cover{inset:0;background:#07090a;display:flex;align-items:center;justify-content:center;flex-direction:column;
    font-size:28px;gap:16px;text-align:center;padding:0 10vw}
  #arc-cover small{font-size:16px;color:#8d968f}
  #arc-touch{inset:auto 0 0 0;height:0;touch-action:none}
  #arc-touch span{position:fixed;display:flex;align-items:center;justify-content:center;width:64px;height:64px;
    background:rgba(255,255,255,.12);border:2px solid rgba(255,138,0,.6);color:#fff;font-size:22px;border-radius:12px}
  #arc-touch span.on{background:rgba(255,138,0,.7)}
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
    d.addEventListener("mousedown", (e) => e.preventDefault());   // don't steal the keyboard from the game
    return d;
  }

  function toast(text, offerSave) {
    const d = el("arc-toast", `<span>${text}</span>` +
      (offerSave ? `<span class="arc-btn" id="arc-toast-save">★ Save to Top Games (T)</span>` : ""));
    const b = document.getElementById("arc-toast-save");
    if (b) b.onclick = save;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => d.remove(), offerSave ? 9000 : 2500);
  }

  function drawBar() {
    if (!room || !document.body) return;
    const where = info.public_url || location.origin;
    let html;
    if (problem) html = `${problem}`;
    else if (isHost && players < 2)
      html = `Online room <b>${room}</b><br>Waiting for player 2… they open <span style="text-transform:none">${where}</span> → Join online game`;
    else if (isHost) html = `Room <b>${room}</b> · 2 players ✓`;
    else html = players < 2 ? `Room <b>${room}</b> · host left` : `Room <b>${room}</b> · you are player 2`;
    const bar = el("arc-bar", html);
    if (isHost && players >= 2) setTimeout(() => { if (players >= 2) bar.style.opacity = ".35"; }, 3000);
    if (cover && problem) cover.innerHTML = `${problem}<small>Press ESC for the menu</small>`;
  }

  function setup() {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    el("arc-menu", "◀ Menu", "arc-btn").onclick = () => (location.href = "/");
    if (info.id && !saved && !isGuest) el("arc-save", "★ Save (T)", "arc-btn").onclick = save;
    if (matchMedia("(pointer: coarse)").matches) touchControls();
    if (isGuest) cover = el("arc-cover", `Connecting to room ${room}…<small>The host's game appears here</small>`);
    drawBar();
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
