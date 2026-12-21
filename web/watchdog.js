// Safety check: watches a brand-new AI game for the first few seconds.
// If it crashes or stays blank, it asks the server to repair it (or load the backup game).
(function () {
  const info = window.ARCADE_GAME || {};
  if (!info.id || !info.check) return;   // only new games; never the backup game (no loops)
  const q = new URLSearchParams(location.search);
  if (q.get("room") && q.get("host") !== "1") return;   // an online guest only shows the host's game
  let reported = false;

  function report(error) {
    if (reported) return;
    reported = true;
    document.title = "Fixing game...";
    fetch("/repair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: info.id, error: String(error).slice(0, 1500), room: q.get("room") }),
    })
      .then((r) => r.json())
      .then((d) => (top.location.href = d.play))          // reload the whole game page (score bar + game)
      .catch(() => (top.location.href = "/play/fallback"));
  }

  // 1. Any JavaScript error in the first 10 seconds counts as a crash
  const start = Date.now();
  window.addEventListener("error", (e) => {
    if (Date.now() - start < 10000) {
      report(`${e.message} (line ${e.lineno}, column ${e.colno})`);
    }
  });

  // 2. After 3 seconds the screen should show something (the title screen).
  //    A hidden tab doesn't draw, so only check once the page is actually on screen.
  function checkBlank() {
    if (document.hidden) {
      document.addEventListener("visibilitychange", () => setTimeout(checkBlank, 3000), { once: true });
      return;
    }
    const canvases = [...document.querySelectorAll("canvas")];
    if (!canvases.length) return report("No canvas on the page after 3 seconds.");
    const c = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0];
    let ctx;
    try { ctx = c.getContext("2d"); } catch (e) { return; }
    if (!ctx || !c.width || !c.height) return report("Canvas has no size after 3 seconds.");
    const img = ctx.getImageData(0, 0, c.width, c.height).data;
    const first = img[0] + "," + img[1] + "," + img[2];
    const step = 4 * 97; // sample pixels across the screen
    for (let i = 0; i < img.length; i += step) {
      if (img[i] + "," + img[i + 1] + "," + img[i + 2] !== first) return; // found something drawn
    }
    report("The screen is completely blank after 3 seconds. The title screen should be drawn.");
  }
  setTimeout(checkBlank, 3000);
})();
