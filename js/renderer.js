(() => {
  "use strict";

  const G = (window.Game = window.Game || {});

  const STATE_COLORS = {
    PATROL: { body: "#38bdf8", cone: "rgba(56, 189, 248, 0.16)", edge: "rgba(56, 189, 248, 0.45)" },
    DETECT: { body: "#ef4444", cone: "rgba(239, 68, 68, 0.25)", edge: "rgba(239, 68, 68, 0.72)" },
    INVESTIGATE: { body: "#f59e0b", cone: "rgba(245, 158, 11, 0.21)", edge: "rgba(245, 158, 11, 0.62)" },
    SEARCH: { body: "#a855f7", cone: "rgba(168, 85, 247, 0.22)", edge: "rgba(168, 85, 247, 0.65)" },
    RETURN: { body: "#60a5fa", cone: "rgba(96, 165, 250, 0.15)", edge: "rgba(96, 165, 250, 0.42)" },
  };

  function drawMap(ctx, level) {
    const { WIDTH, HEIGHT, TILE, COLS, ROWS } = G.LEVEL_CONFIG;
    const { map, exitZone } = level;

    ctx.fillStyle = "#10161f";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
    ctx.lineWidth = 1;
    for (let c = 0; c <= COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * TILE, 0);
      ctx.lineTo(c * TILE, HEIGHT);
      ctx.stroke();
    }
    for (let r = 0; r <= ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * TILE);
      ctx.lineTo(WIDTH, r * TILE);
      ctx.stroke();
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (map[r][c] !== 1) continue;
        const x = c * TILE;
        const y = r * TILE;
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(x, y, TILE, TILE);
        ctx.fillStyle = "#283548";
        ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 6);
        ctx.strokeStyle = "#334155";
        ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
      }
    }

    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.005);
    ctx.save();
    ctx.beginPath();
    ctx.arc(exitZone.x, exitZone.y, exitZone.radius + pulse * 5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(34, 197, 94, ${0.14 + pulse * 0.1})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(exitZone.x, exitZone.y, exitZone.radius - 3, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(34, 197, 94, 0.25)";
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#86efac";
    ctx.font = "bold 9px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EXIT", exitZone.x, exitZone.y);
    ctx.restore();
  }

  function drawRipples(ctx, ripples) {
    for (const rp of ripples) {
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(56, 189, 248, ${rp.alpha * 0.5})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawVisionCone(ctx, map, g) {
    const colors = STATE_COLORS[g.state];
    const rays = 28;
    const startAngle = g.angle - g.fov / 2;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    for (let i = 0; i <= rays; i++) {
      const a = startAngle + (g.fov * i) / rays;
      const hit = G.Physics.castRay(map, g.x, g.y, a, g.visionRange);
      ctx.lineTo(hit.x, hit.y);
    }
    ctx.closePath();
    ctx.fillStyle = colors.cone;
    ctx.fill();
    ctx.strokeStyle = colors.edge;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function drawGuardMemory(ctx, g) {
    if (!g.lkp) return;
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.008);
    ctx.save();
    ctx.strokeStyle = "rgba(251, 113, 133, 0.45)";
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    ctx.lineTo(g.lkp.x, g.lkp.y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = "#fb7185";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(g.lkp.x, g.lkp.y, 7 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(g.lkp.x - 11, g.lkp.y);
    ctx.lineTo(g.lkp.x + 11, g.lkp.y);
    ctx.moveTo(g.lkp.x, g.lkp.y - 11);
    ctx.lineTo(g.lkp.x, g.lkp.y + 11);
    ctx.stroke();

    ctx.fillStyle = "#fecdd3";
    ctx.font = "bold 9px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("LKP", g.lkp.x, g.lkp.y - 14);
    ctx.restore();
  }

  function drawDebug(ctx, g) {
    const { tileCenter } = G.LEVEL_CONFIG;
    ctx.save();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    g.patrol.forEach(([c, r], idx) => {
      const p = tileCenter(c, r);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.stroke();

    if (g.path.length) {
      ctx.strokeStyle = "rgba(250, 204, 21, 0.7)";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(g.x, g.y);
      for (const p of g.path) ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawGuards(ctx, map, guards, debugMode) {
    const { STATES } = G.AI;
    for (const g of guards) {
      if (debugMode) drawDebug(ctx, g);
      drawVisionCone(ctx, map, g);
      if (g.lkp) drawGuardMemory(ctx, g);

      const colors = STATE_COLORS[g.state];
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);

      ctx.fillStyle = colors.body;
      ctx.beginPath();
      ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0b0f14";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(3, -4, 6, 8);
      ctx.restore();

      let icon = "";
      if (g.state === STATES.DETECT) icon = "!";
      else if (g.state === STATES.INVESTIGATE) icon = "?";
      else if (g.state === STATES.SEARCH) icon = "...";
      else if (g.state === STATES.RETURN) icon = "↩";

      if (icon) {
        ctx.fillStyle = colors.body;
        ctx.font = "bold 12px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(icon, g.x, g.y - 16);
      }

      if (g.awareness > 0.05 && g.awareness < 1 && g.state !== STATES.DETECT) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fillRect(g.x - 12, g.y + 13, 24, 3);
        ctx.fillStyle = colors.body;
        ctx.fillRect(g.x - 12, g.y + 13, 24 * g.awareness, 3);
      }
    }
  }

  function drawPlayer(ctx, player) {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);

    ctx.fillStyle = player.sneaking ? "#94a3b8" : "#e2e8f0";
    ctx.beginPath();
    ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = player.sneaking ? "#38bdf8" : "#0b0f14";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(4, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function render(ctx, state) {
    drawMap(ctx, state.level);
    drawRipples(ctx, state.ripples);
    drawGuards(ctx, state.level.map, state.guards, state.debugMode);
    drawPlayer(ctx, state.player);
  }

  G.Renderer = { render };
})();
