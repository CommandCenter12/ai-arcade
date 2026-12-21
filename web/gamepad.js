// Turns game controllers into key presses, so every game and the menu "just work".
// Works with Xbox and PS5 controllers (Bluetooth or USB) and USB arcade encoders.
//   Controller 1 -> player 1: stick / d-pad = arrow keys, A / Cross = Space, B / Circle = Enter
//   Controller 2 -> player 2: stick / d-pad = W A S D,    A / Cross = F,     B / Circle = G
//   Y / Triangle = T (save to Top Games), View / Create = ESC (back to menu), Menu / Options = Enter
// Tip: browsers only notice a controller after you press one of its buttons once.
// If your joystick board already acts like a keyboard (like our ESP32), this file does nothing and that's fine.
(function () {
  const DEADZONE = 0.5;    // how far the stick must move before it counts

  const K = (key, code) => ({ key, code });
  const PLAYER = [
    { up: K("ArrowUp", "ArrowUp"), down: K("ArrowDown", "ArrowDown"), left: K("ArrowLeft", "ArrowLeft"),
      right: K("ArrowRight", "ArrowRight"), a: K(" ", "Space"), b: K("Enter", "Enter"),
      save: K("t", "KeyT"), back: K("Escape", "Escape"), start: K("Enter", "Enter") },
    { up: K("w", "KeyW"), down: K("s", "KeyS"), left: K("a", "KeyA"), right: K("d", "KeyD"),
      a: K("f", "KeyF"), b: K("g", "KeyG") },
  ];
  // Standard button numbers (same for Xbox and PS5 in Chrome, Edge, Safari and Firefox)
  const A = 0, B = 1, X = 2, Y = 3, VIEW = 8, MENU = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
  const held = [{}, {}];

  function send(type, k) {
    const e = new KeyboardEvent(type, { key: k.key, code: k.code, bubbles: true, cancelable: true });
    // older game code reads keyCode / which, so add them too
    const keyCode = { " ": 32, Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[k.key]
      || k.key.toUpperCase().charCodeAt(0);
    Object.defineProperty(e, "keyCode", { get: () => keyCode });
    Object.defineProperty(e, "which", { get: () => keyCode });
    (document.activeElement || document.body || document).dispatchEvent(e);
  }

  function setHeld(p, name, isDown) {
    const k = PLAYER[p][name];
    if (!k) return;
    if (isDown && !held[p][name]) send("keydown", k);
    if (!isDown && held[p][name]) send("keyup", k);
    held[p][name] = isDown;
  }

  function poll() {
    const pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean);
    pads.slice(0, 2).forEach((pad, p) => {
      const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
      const btn = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
      setHeld(p, "left", x < -DEADZONE || btn(LEFT));
      setHeld(p, "right", x > DEADZONE || btn(RIGHT));
      setHeld(p, "up", y < -DEADZONE || btn(UP));
      setHeld(p, "down", y > DEADZONE || btn(DOWN));
      setHeld(p, "a", btn(A) || btn(X));
      setHeld(p, "b", btn(B));
      setHeld(p, "save", btn(Y));
      setHeld(p, "back", btn(VIEW));
      setHeld(p, "start", btn(MENU));
    });
    requestAnimationFrame(poll);
  }
  requestAnimationFrame(poll);
})();
