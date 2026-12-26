(() => {
  "use strict";

  const G = (window.Game = window.Game || {});

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  // Fixed internal resolution (960 x 540)
  canvas.width = G.LEVEL_CONFIG.WIDTH;
  canvas.height = G.LEVEL_CONFIG.HEIGHT;

  let currentLevel = G.LEVELS[0];
  let player = null;
  let guards = [];
  let ripples = [];
  let gameStatus = "playing"; // "playing" | "won" | "caught"
  let elapsedTime = 0;
  let alertCount = 0;
  let debugMode = false;
  let lastTimestamp = 0;

  function resetGame() {
    currentLevel = G.LEVELS[0];
    player = {
      x: currentLevel.playerStart.x,
      y: currentLevel.playerStart.y,
      radius: 9,
      speed: 140,
      sneakSpeed: 78,
      sneaking: false,
      stepTimer: 0,
      angle: 0,
    };
    guards = currentLevel.guards.map(G.AI.createGuard);
    ripples = [];
    gameStatus = "playing";
    elapsedTime = 0;
    alertCount = 0;
    G.UI.hideOverlay();
    G.UI.updateHud(elapsedTime, alertCount, guards);
  }

  function endGame(status) {
    if (gameStatus !== "playing") return;
    gameStatus = status;
    G.UI.showOverlay(status, elapsedTime, alertCount);
  }

  function updatePlayer(dt) {
    const move = G.Input.getMoveVector();
    player.sneaking = G.Input.isSneaking();
    const speed = player.sneaking ? player.sneakSpeed : player.speed;

    if (move.x !== 0 || move.y !== 0) {
      player.x += move.x * speed * dt;
      player.y += move.y * speed * dt;
      player.angle = Math.atan2(move.y, move.x);
      G.Physics.resolveCircleWalls(currentLevel.map, player);

      if (!player.sneaking) {
        player.stepTimer -= dt;
        if (player.stepTimer <= 0) {
          player.stepTimer = 0.34;
          ripples.push({ x: player.x, y: player.y, r: 6, maxR: 78, alpha: 0.55 });
        }
      }
    }

    const exit = currentLevel.exitZone;
    if (G.Physics.dist(player.x, player.y, exit.x, exit.y) < exit.radius + player.radius * 0.4) {
      endGame("won");
    }
  }

  function updateRipples(dt) {
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += 140 * dt;
      rp.alpha -= 1.05 * dt;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        ripples.splice(i, 1);
      }
    }
  }

  function tick(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;

    if (gameStatus === "playing") {
      elapsedTime += dt;
      updatePlayer(dt);
      updateRipples(dt);
      const aiContext = {
        map: currentLevel.map,
        player,
        ripples,
        onAlert: () => { alertCount += 1; },
        onCatch: () => endGame("caught"),
      };
      for (const g of guards) {
        G.AI.updateGuard(g, aiContext, dt);
      }
      G.UI.updateHud(elapsedTime, alertCount, guards);
    }

    G.Renderer.render(ctx, {
      level: currentLevel,
      player,
      guards,
      ripples,
      debugMode,
    });

    requestAnimationFrame(tick);
  }

  G.Input.init();
  G.Input.on("restart", resetGame);
  G.Input.on("toggleDebug", () => { debugMode = !debugMode; });
  G.UI.init(resetGame);

  resetGame();
  requestAnimationFrame(tick);
})();
