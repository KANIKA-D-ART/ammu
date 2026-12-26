(() => {
  "use strict";

  const G = (window.Game = window.Game || {});

  const SCROLL_KEYS = new Set([
    "arrowup",
    "arrowdown",
    "arrowleft",
    "arrowright",
    " ",
    "space",
    "pageup",
    "pagedown",
    "home",
    "end",
  ]);

  const keys = new Set();
  const listeners = {
    restart: [],
    toggleDebug: [],
  };

  function handleKeyDown(e) {
    const k = e.key.toLowerCase();
    if (SCROLL_KEYS.has(k)) {
      e.preventDefault();
    }
    if (!keys.has(k)) {
      if (k === "r") listeners.restart.forEach((fn) => fn());
      if (k === "g") listeners.toggleDebug.forEach((fn) => fn());
    }
    keys.add(k);
  }

  function handleKeyUp(e) {
    keys.delete(e.key.toLowerCase());
  }

  function handleBlur() {
    keys.clear();
  }

  function init() {
    window.addEventListener("keydown", handleKeyDown, { passive: false });
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
  }

  function getMoveVector() {
    let x = 0;
    let y = 0;
    if (keys.has("w") || keys.has("arrowup")) y -= 1;
    if (keys.has("s") || keys.has("arrowdown")) y += 1;
    if (keys.has("a") || keys.has("arrowleft")) x -= 1;
    if (keys.has("d") || keys.has("arrowright")) x += 1;
    if (x !== 0 || y !== 0) {
      const len = Math.hypot(x, y);
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  function isSneaking() {
    return keys.has("shift");
  }

  function on(eventName, fn) {
    if (listeners[eventName]) listeners[eventName].push(fn);
  }

  G.Input = {
    init,
    getMoveVector,
    isSneaking,
    on,
  };
})();
