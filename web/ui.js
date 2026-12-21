// Shared by the menu (index.html) and the game page (play.html):
// icons, the top bar with its Join Lobby box, the footer, things saved in this browser,
// and moving between buttons with arrow keys / joystick / controller.
(function () {
  // ---------- Icons (simple line drawings, 24 x 24) ----------
  const PATHS = {
    create: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.4 2.6a1 1 0 0 1 3 3l-9 9a2 2 0 0 1-.85.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.85z"/>',
    library: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    join: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    play: '<path d="M6 3.5v17a.5.5 0 0 0 .77.42l13.2-8.5a.5.5 0 0 0 0-.84L6.77 3.08A.5.5 0 0 0 6 3.5z"/>',
    pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
    quit: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    star: '<path d="M11.52 2.3a.53.53 0 0 1 .95 0l2.31 4.68a2.12 2.12 0 0 0 1.6 1.16l5.16.76a.53.53 0 0 1 .3.9l-3.74 3.64a2.12 2.12 0 0 0-.61 1.88l.88 5.14a.53.53 0 0 1-.77.56l-4.62-2.43a2.12 2.12 0 0 0-1.97 0L6.4 21.02a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.88L2.16 9.8a.53.53 0 0 1 .3-.9l5.16-.76a2.12 2.12 0 0 0 1.6-1.16z"/>',
  };
  const FILLED = { play: 1, star: 1 };
  function icon(name, size = 18) {
    const fill = FILLED[name] ? "currentColor" : "none";
    return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
  }

  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (id) => document.getElementById(id);
  const post = (path, body, signal) => fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal })
    .then(async (r) => { const d = await r.json(); if (!r.ok && d.error) throw new Error(d.error); return d; });

  // ---------- Saved in this browser (still there after closing the tab, or tomorrow) ----------
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const recentGames = () => load("recentGames", []);
  const myRating = (id) => Number(localStorage.getItem("rated:" + id)) || 0;
  function voterId() {
    let v = localStorage.getItem("voter");
    if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("voter", v); }
    return v;
  }

  // ---------- Words and numbers ----------
  const num = (n) => Math.round(Number(n) || 0).toLocaleString();
  const plural = (n, word) => `${num(n)} ${word}${n === 1 ? "" : "s"}`;
  const longDate = (t) => new Date(t).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  // "Just now", "12 min ago", "Today, 3:42 PM", "Yesterday, 9:10 AM", "Monday, 4:05 PM", "Dec 14, 2026"
  function when(t) {
    const d = new Date(t), now = new Date(), mins = Math.round((now - d) / 60000);
    const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const dayStart = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((dayStart(now) - dayStart(d)) / 86400000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins} min ago`;
    if (days === 0) return `Today, ${time}`;
    if (days === 1) return `Yesterday, ${time}`;
    if (days < 7) return `${d.toLocaleDateString([], { weekday: "long" })}, ${time}`;
    return longDate(t);
  }
  function stars(rating, size = 15) {
    const full = Math.round(rating || 0);
    return `<span class="stars" aria-label="${rating ? rating + " out of 5 stars" : "No ratings yet"}">${[1, 2, 3, 4, 5]
      .map((n) => `<span class="${n <= full ? "" : "off"}">${icon("star", size)}</span>`).join("")}</span>`;
  }

  // ---------- Lobby codes: always 6 digits, shown as "508 392" ----------
  const digits = (text) => { const d = String(text || "").replace(/\D/g, ""); return d.length > 6 ? d.slice(-6) : d; };
  const showCode = (code) => (code.length > 3 ? code.slice(0, 3) + " " + code.slice(3) : code);
  function codeInput(input, onPaste) {
    input.addEventListener("input", () => { input.value = showCode(digits(input.value)); });
    input.addEventListener("paste", (e) => {
      const text = (e.clipboardData || window.clipboardData).getData("text");
      e.preventDefault();
      // works for "508392", "508 - 392" and whole invite links (...?join=508392)
      const m = text.match(/join=(\d{6})/);
      input.value = showCode(digits(m ? m[1] : text).slice(0, 6));
      if (onPaste) onPaste(digits(input.value));
    });
  }
  function inviteLink(code, publicUrl) {
    return `${(publicUrl || location.origin).replace(/\/$/, "")}/?join=${code}`;
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      // plain http (not https or localhost) has no clipboard API: use the old way
      const t = document.createElement("textarea");
      t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (err) {}
      t.remove();
      return ok;
    }
  }
  // Swap a button's words for "Copied" for 2 seconds
  function copiedFeedback(btn, label = "Copied") {
    if (!btn) return;
    if (!btn.dataset.html) btn.dataset.html = btn.innerHTML;
    btn.innerHTML = `${icon("check")}<span>${label}</span>`;
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.innerHTML = btn.dataset.html; delete btn.dataset.html; }, 2000);
  }

  let toastTimer = 0;
  function toast(text, ok = true) {
    let t = $("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.innerHTML = (ok ? icon("check", 16) : "") + `<span>${esc(text)}</span>`;
    requestAnimationFrame(() => t.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
  }

  // ---------- Top bar ----------
  const TABS = [["create", "Create", "create"], ["library", "My Library", "library"], ["multiplayer", "Multiplayer", "users"]];
  function topbar(active) {
    $("topbar").innerHTML = `<div class="topbar-in">
      <a class="brand nav" href="/#create" aria-label="PLAYCRAFT home"><img src="/logo.svg" alt="" width="30" height="30"><span>PLAYCRAFT</span></a>
      <nav class="tabs" role="tablist" aria-label="Sections">${TABS.map(([id, label, ic], i) =>
        `<a class="tab nav" role="tab" id="tab-${id}" href="/#${id}" data-tab="${id}" aria-selected="${id === active}"
            aria-controls="panel-${id}" title="${label} (key ${i + 1})">${icon(ic, 17)}<span>${label}</span></a>`).join("")}</nav>
      <form class="join" id="joinForm" autocomplete="off">
        <label class="sr-only" for="joinCode">Lobby code</label>
        <input class="code-input nav" id="joinCode" inputmode="numeric" placeholder="000 000" maxlength="7" spellcheck="false">
        <span class="pasted" id="pasted" aria-live="polite"></span>
        <button class="btn btn-join nav" id="joinBtn" type="submit" aria-expanded="false" aria-controls="joinPop">${icon("join", 17)}<span>Join Lobby</span>${icon("chevron", 16)}</button>
        <div class="popover card" id="joinPop" hidden role="dialog" aria-label="Join a lobby">
          <h3>Join a lobby</h3>
          <label for="joinCode2">Enter the 6-digit code or paste an invite link</label>
          <input class="code-input nav" id="joinCode2" inputmode="numeric" placeholder="000 000" spellcheck="false">
          <button class="btn btn-join btn-wide nav" id="joinBtn2" type="button">Join Game Lobby</button>
          <p class="err" id="joinErr"></p>
        </div>
      </form></div>`;
    const form = $("joinForm"), pop = $("joinPop");
    const pasted = (code) => {
      const p = $("pasted");
      p.textContent = code.length === 6 ? "Code pasted. Press Join." : "That paste had no 6-digit code";
      p.classList.add("show");
      setTimeout(() => p.classList.remove("show"), 2200);
      if (code.length === 6) $("joinBtn").focus();
    };
    codeInput($("joinCode"), pasted);
    codeInput($("joinCode2"), (code) => { if (code.length === 6) $("joinBtn2").focus(); });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const code = digits($("joinCode").value);
      if (code.length === 6 && getComputedStyle($("joinCode")).display !== "none") return PC.join(code, (msg) => { openPop(); $("joinCode2").value = showCode(code); $("joinErr").textContent = msg; });
      pop.hidden ? openPop() : closePop();
    });
    $("joinBtn2").onclick = () => {
      const code = digits($("joinCode2").value);
      if (code.length !== 6) { $("joinErr").textContent = "A lobby code has 6 digits."; return $("joinCode2").focus(); }
      PC.join(code, (msg) => ($("joinErr").textContent = msg));
    };
    $("joinCode2").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("joinBtn2").click(); } });
    document.addEventListener("click", (e) => { if (!pop.hidden && !form.contains(e.target)) closePop(); });
  }
  function openPop() {
    const pop = $("joinPop");
    pop.hidden = false; $("joinBtn").setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => pop.classList.add("open"));
    $("joinCode2").focus();
  }
  function closePop() {
    const pop = $("joinPop");
    if (!pop || pop.hidden) return false;
    pop.classList.remove("open"); pop.hidden = true; $("joinErr").textContent = "";
    $("joinBtn").setAttribute("aria-expanded", "false");
    return true;
  }

  // Join a friend's lobby. If their game isn't built yet, wait on the Multiplayer tab.
  async function join(code, onError) {
    try {
      const r = await fetch(`/room/${code}?as=guest`);
      const d = await r.json();
      if (!r.ok) return onError(d.error || "No lobby with that code.");
      if (d.game) location.href = `/play/${d.game}?room=${code}`;
      else location.href = `/?wait=${code}#multiplayer`;
    } catch (e) { onError("Can't reach the arcade. Check your internet and try again."); }
  }

  function footer() {
    $("footer").innerHTML = `<div class="footer-in">
      <span>PLAYCRAFT, a student arcade project. Games are written by AI and may have bugs.</span>
      <span class="keys-help"><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> switch tabs &nbsp; <kbd>Arrows</kbd> move &nbsp; <kbd>Enter</kbd> pick</span>
      <nav aria-label="Legal"><a class="nav" href="/terms.html">Terms of Service</a><a class="nav" href="/privacy.html">Privacy Policy</a></nav></div>`;
  }

  // ---------- Arrow keys / joystick / controller move between everything with the class "nav" ----------
  function moveFocus(dx, dy) {
    const items = [...document.querySelectorAll(".nav")].filter((el) => el.offsetParent && !el.disabled && !el.closest("[hidden]"));
    const cur = document.activeElement;
    if (!items.includes(cur)) return items[0]?.focus();
    const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const along = (bx - ax) * dx + (by - ay) * dy;                       // how far in the direction we want
      const across = Math.abs((bx - ax) * dy) + Math.abs((by - ay) * dx); // how far off to the side
      if (along <= 1) continue;
      const score = along + across * 2;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: "nearest" }); }
  }

  // Show the focus ring after keys (and controllers, which send keys), not after mouse clicks
  addEventListener("keydown", () => (document.documentElement.dataset.input = "keys"), true);
  addEventListener("mousedown", () => (document.documentElement.dataset.input = "mouse"), true);

  function keyboard(opts) {
    addEventListener("keydown", (e) => {
      if (e.defaultPrevented || (opts.busy && opts.busy())) return;   // already handled (e.g. Enter in the idea box)
      const el = document.activeElement;
      const typing = el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT");
      if (e.key === "Escape") { e.preventDefault(); if (!closePop() && opts.onEscape) opts.onEscape(); return; }
      if (typing) {
        if (e.key === "ArrowDown" && el.tagName === "INPUT") { e.preventDefault(); moveFocus(0, 1); }
        if (e.key === "ArrowUp" && el.tagName === "INPUT") { e.preventDefault(); moveFocus(0, -1); }
        return;   // every other key types into the box
      }
      if (/^[123]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && opts.onTab) {
        e.preventDefault(); return opts.onTab(TABS[Number(e.key) - 1][0]);
      }
      const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (dir) { e.preventDefault(); moveFocus(...dir); }
      else if ((e.key === " " || e.key === "Enter") && !e.repeat && el?.closest?.(".nav")) {
        e.preventDefault();   // our own click, so controllers and the joystick work too
        el.closest(".nav").click();
      }
    });
  }

  window.PC = { icon, esc, $, post, load, keep, recentGames, myRating, voterId, num, plural, when, longDate, stars,
    digits, showCode, codeInput, inviteLink, copyText, copiedFeedback, toast, topbar, footer, join, keyboard,
    moveFocus, closePop, TABS };
})();
