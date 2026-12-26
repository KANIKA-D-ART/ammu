(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const globalStateEl = document.getElementById("global-state");
  const timerEl = document.getElementById("timer");
  const alertsEl = document.getElementById("alerts");
  const overlayEl = document.getElementById("overlay");
  const overlayTitleEl = document.getElementById("overlay-title");
  const overlayDescEl = document.getElementById("overlay-desc");
  const overlayStatsEl = document.getElementById("overlay-stats");
  const restartBtn = document.getElementById("restart-btn");

  const TILE = 48;
  const COLS = 20;
  const ROWS = 12;
  const W = COLS * TILE;
  const H = ROWS * TILE;

  // 1 = wall, 0 = floor
  const MAP = [
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [1,0,0,0,0,0,0,1,0,0,0,0,1,0,0,0,0,0,0,1],
    [1,0,0,1,1,0,0,0,0,0,0,0,0,0,0,1,1,0,0,1],
    [1,0,0,1,0,0,0,0,0,1,1,0,0,0,0,0,1,0,0,1],
    [1,0,0,0,0,0,1,0,0,1,1,0,0,1,0,0,0,0,0,1],
    [1,0,0,0,0,0,1,0,0,0,0,0,0,1,0,0,0,0,0,1],
    [1,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,1,1,0,1],
    [1,0,0,0,0,0,0,1,1,0,0,1,1,0,0,0,0,0,0,1],
    [1,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,1],
    [1,0,0,1,1,0,0,0,0,1,1,0,0,0,0,1,1,0,0,1],
    [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  ];

  const EXIT_ZONE = {
    x: 18 * TILE + TILE / 2,
    y: 1 * TILE + TILE / 2,
    radius: 22,
  };

  const PLAYER_START = {
    x: 1 * TILE + TILE / 2,
    y: 10 * TILE + TILE / 2,
  };

  const GUARD_CONFIGS = [
    {
      name: "G-1",
      patrol: [
        [2, 5], [5, 5], [5, 2], [2, 1],
      ],
      speed: 78,
      chaseSpeed: 122,
      visionRange: 195,
      fov: (66 * Math.PI) / 180,
    },
    {
      name: "G-2",
      patrol: [
        [8, 1], [11, 1], [11, 5], [10, 6], [8, 5],
      ],
      speed: 82,
      chaseSpeed: 126,
      visionRange: 205,
      fov: (68 * Math.PI) / 180,
    },
    {
      name: "G-3",
      patrol: [
        [14, 2], [17, 2], [17, 5], [14, 5],
      ],
      speed: 80,
      chaseSpeed: 124,
      visionRange: 190,
      fov: (64 * Math.PI) / 180,
    },
    {
      name: "G-4",
      patrol: [
        [6, 10], [13, 10], [13, 8], [10, 8], [6, 8],
      ],
      speed: 76,
      chaseSpeed: 120,
      visionRange: 200,
      fov: (66 * Math.PI) / 180,
    },
  ];

  const STATES = {
    PATROL: "PATROL",
    DETECT: "DETECT",
    INVESTIGATE: "INVESTIGATE",
    SEARCH: "SEARCH",
    RETURN: "RETURN",
  };

  const STATE_COLORS = {
    PATROL: { body: "#38bdf8", cone: "rgba(56, 189, 248, 0.16)", edge: "rgba(56, 189, 248, 0.45)" },
    DETECT: { body: "#ef4444", cone: "rgba(239, 68, 68, 0.25)", edge: "rgba(239, 68, 68, 0.72)" },
    INVESTIGATE: { body: "#f59e0b", cone: "rgba(245, 158, 11, 0.21)", edge: "rgba(245, 158, 11, 0.62)" },
    SEARCH: { body: "#a855f7", cone: "rgba(168, 85, 247, 0.22)", edge: "rgba(168, 85, 247, 0.65)" },
    RETURN: { body: "#60a5fa", cone: "rgba(96, 165, 250, 0.15)", edge: "rgba(96, 165, 250, 0.42)" },
  };

  // Input
  const keys = new Set();
  let debugMode = false;

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) {
      e.preventDefault();
    }
    keys.add(k);
    if (k === "r") resetGame();
    if (k === "g") debugMode = !debugMode;
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.key.toLowerCase());
  });

  restartBtn.addEventListener("click", resetGame);

  // Game state
  let player;
  let guards;
  let ripples;
  let gameStatus; // "playing" | "won" | "caught"
  let elapsedTime;
  let alertCount;
  let lastTimestamp = 0;

  function tileCenter(col, row) {
    return { x: col * TILE + TILE / 2, y: row * TILE + TILE / 2 };
  }

  function isWallTile(col, row) {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return true;
    return MAP[row][col] === 1;
  }

  function isPointInWall(x, y) {
    return isWallTile(Math.floor(x / TILE), Math.floor(y / TILE));
  }

  function clampAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function moveAngleToward(current, target, maxStep) {
    const diff = clampAngle(target - current);
    if (Math.abs(diff) <= maxStep) return target;
    return current + Math.sign(diff) * maxStep;
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  function resolveCircleWalls(entity) {
    const r = entity.radius;
    const minCol = Math.max(0, Math.floor((entity.x - r) / TILE));
    const maxCol = Math.min(COLS - 1, Math.floor((entity.x + r) / TILE));
    const minRow = Math.max(0, Math.floor((entity.y - r) / TILE));
    const maxRow = Math.min(ROWS - 1, Math.floor((entity.y + r) / TILE));

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        if (MAP[row][col] !== 1) continue;
        const rx = col * TILE;
        const ry = row * TILE;
        const closestX = Math.max(rx, Math.min(entity.x, rx + TILE));
        const closestY = Math.max(ry, Math.min(entity.y, ry + TILE));
        const dx = entity.x - closestX;
        const dy = entity.y - closestY;
        const dSq = dx * dx + dy * dy;
        if (dSq < r * r) {
          const d = Math.sqrt(dSq);
          if (d > 0.0001) {
            const overlap = r - d;
            entity.x += (dx / d) * overlap;
            entity.y += (dy / d) * overlap;
          } else {
            entity.y += r;
          }
        }
      }
    }
  }

  function castRay(ox, oy, angle, maxDist) {
    const step = 4;
    const dx = Math.cos(angle) * step;
    const dy = Math.sin(angle) * step;
    let x = ox;
    let y = oy;
    let traveled = 0;
    while (traveled < maxDist) {
      x += dx;
      y += dy;
      traveled += step;
      if (isPointInWall(x, y)) {
        return { x, y, dist: traveled, hit: true };
      }
    }
    return {
      x: ox + Math.cos(angle) * maxDist,
      y: oy + Math.sin(angle) * maxDist,
      dist: maxDist,
      hit: false,
    };
  }

  function hasLineOfSight(ax, ay, bx, by) {
    const totalDist = dist(ax, ay, bx, by);
    const angle = Math.atan2(by - ay, bx - ax);
    const hit = castRay(ax, ay, angle, totalDist);
    return !hit.hit || hit.dist >= totalDist - 6;
  }

  // Grid A* pathfinding
  function findPath(sx, sy, tx, ty) {
    const startCol = Math.max(0, Math.min(COLS - 1, Math.floor(sx / TILE)));
    const startRow = Math.max(0, Math.min(ROWS - 1, Math.floor(sy / TILE)));
    let goalCol = Math.max(0, Math.min(COLS - 1, Math.floor(tx / TILE)));
    let goalRow = Math.max(0, Math.min(ROWS - 1, Math.floor(ty / TILE)));

    if (isWallTile(goalCol, goalRow)) {
      const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
      for (const [dc, dr] of dirs) {
        if (!isWallTile(goalCol + dc, goalRow + dr)) {
          goalCol += dc;
          goalRow += dr;
          break;
        }
      }
    }

    const key = (c, r) => `${c},${r}`;
    const open = [{ c: startCol, r: startRow, g: 0, f: Math.abs(goalCol - startCol) + Math.abs(goalRow - startRow) }];
    const cameFrom = new Map();
    const gScore = new Map([[key(startCol, startRow), 0]]);
    const closed = new Set();

    while (open.length > 0) {
      open.sort((a, b) => a.f - b.f);
      const current = open.shift();
      const ck = key(current.c, current.r);
      if (current.c === goalCol && current.r === goalRow) {
        const path = [];
        let cur = ck;
        while (cur && cur !== key(startCol, startRow)) {
          const [c, r] = cur.split(",").map(Number);
          path.unshift(tileCenter(c, r));
          cur = cameFrom.get(cur);
        }
        return path;
      }
      closed.add(ck);

      const neighbors = [[1,0],[-1,0],[0,1],[0,-1]];
      for (const [dc, dr] of neighbors) {
        const nc = current.c + dc;
        const nr = current.r + dr;
        const nk = key(nc, nr);
        if (closed.has(nk) || isWallTile(nc, nr)) continue;
        const tentativeG = current.g + 1;
        if (tentativeG < (gScore.get(nk) ?? Infinity)) {
          cameFrom.set(nk, ck);
          gScore.set(nk, tentativeG);
          const h = Math.abs(goalCol - nc) + Math.abs(goalRow - nr);
          open.push({ c: nc, r: nr, g: tentativeG, f: tentativeG + h });
        }
      }
    }
    return [];
  }

  function createGuard(cfg) {
    const start = tileCenter(cfg.patrol[0][0], cfg.patrol[0][1]);
    const next = tileCenter(cfg.patrol[1][0], cfg.patrol[1][1]);
    return {
      ...cfg,
      x: start.x,
      y: start.y,
      radius: 13,
      angle: Math.atan2(next.y - start.y, next.x - start.x),
      state: STATES.PATROL,
      patrolIndex: 1,
      awareness: 0, // 0..1
      lkp: null, // { x, y, age }
      path: [],
      searchTimer: 0,
      searchBaseAngle: 0,
      searchSubTargets: [],
      searchSubIndex: 0,
      alertedThisSighting: false,
      pauseTimer: 0,
      repathTimer: 0,
    };
  }

  function resetGame() {
    player = {
      x: PLAYER_START.x,
      y: PLAYER_START.y,
      radius: 11,
      speed: 145,
      sneakSpeed: 82,
      sneaking: false,
      stepTimer: 0,
      angle: 0,
    };
    guards = GUARD_CONFIGS.map(createGuard);
    ripples = [];
    gameStatus = "playing";
    elapsedTime = 0;
    alertCount = 0;
    overlayEl.classList.add("hidden");
    updateHud();
  }

  function endGame(status) {
    if (gameStatus !== "playing") return;
    gameStatus = status;
    overlayEl.classList.remove("hidden");
    if (status === "won") {
      overlayTitleEl.textContent = "ESCAPED";
      overlayTitleEl.style.color = "#22c55e";
      overlayDescEl.textContent = "You reached the exit without being caught.";
    } else {
      overlayTitleEl.textContent = "CAUGHT";
      overlayTitleEl.style.color = "#ef4444";
      overlayDescEl.textContent = "A guard intercepted you. Use cover and break line of sight.";
    }
    overlayStatsEl.innerHTML =
      `Time: <strong>${elapsedTime.toFixed(1)}s</strong> &nbsp;|&nbsp; Alerts: <strong>${alertCount}</strong>`;
  }

  function updatePlayer(dt) {
    let mx = 0;
    let my = 0;
    if (keys.has("w") || keys.has("arrowup")) my -= 1;
    if (keys.has("s") || keys.has("arrowdown")) my += 1;
    if (keys.has("a") || keys.has("arrowleft")) mx -= 1;
    if (keys.has("d") || keys.has("arrowright")) mx += 1;

    player.sneaking = keys.has("shift");
    const speed = player.sneaking ? player.sneakSpeed : player.speed;

    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      mx /= len;
      my /= len;
      player.x += mx * speed * dt;
      player.y += my * speed * dt;
      player.angle = Math.atan2(my, mx);
      resolveCircleWalls(player);

      if (!player.sneaking) {
        player.stepTimer -= dt;
        if (player.stepTimer <= 0) {
          player.stepTimer = 0.34;
          ripples.push({ x: player.x, y: player.y, r: 8, maxR: 86, alpha: 0.55 });
        }
      }
    }

    if (dist(player.x, player.y, EXIT_ZONE.x, EXIT_ZONE.y) < EXIT_ZONE.radius + player.radius * 0.4) {
      endGame("won");
    }
  }

  function updateRipples(dt) {
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += 150 * dt;
      rp.alpha -= 1.05 * dt;
      if (rp.alpha <= 0 || rp.r >= rp.maxR) {
        ripples.splice(i, 1);
      }
    }
  }

  function canGuardSeePlayer(g) {
    const d = dist(g.x, g.y, player.x, player.y);
    if (d > g.visionRange) return false;
    const angleToPlayer = Math.atan2(player.y - g.y, player.x - g.x);
    const diff = Math.abs(clampAngle(angleToPlayer - g.angle));
    if (diff > g.fov / 2) return false;
    return hasLineOfSight(g.x, g.y, player.x, player.y);
  }

  function canGuardHearPlayer(g) {
    if (player.sneaking) return false;
    for (const rp of ripples) {
      if (rp.r < 30 && dist(g.x, g.y, rp.x, rp.y) < 105) {
        return true;
      }
    }
    return false;
  }

  function followPath(g, speed, dt) {
    if (!g.path.length) return false;
    const target = g.path[0];
    const d = dist(g.x, g.y, target.x, target.y);
    if (d < 8) {
      g.path.shift();
      return g.path.length === 0;
    }
    const desiredAngle = Math.atan2(target.y - g.y, target.x - g.x);
    g.angle = moveAngleToward(g.angle, desiredAngle, 6.2 * dt);
    g.x += (target.x - g.x) / d * speed * dt;
    g.y += (target.y - g.y) / d * speed * dt;
    resolveCircleWalls(g);
    return false;
  }

  function buildSearchTargets(lkp) {
    const targets = [];
    const offsets = [
      [TILE, 0], [-TILE, 0], [0, TILE], [0, -TILE],
    ];
    for (const [ox, oy] of offsets) {
      const tx = lkp.x + ox;
      const ty = lkp.y + oy;
      if (!isPointInWall(tx, ty)) {
        targets.push({ x: tx, y: ty });
      }
      if (targets.length >= 2) break;
    }
    return targets;
  }

  function updateGuard(g, dt) {
    const seesPlayer = canGuardSeePlayer(g);
    const hearsPlayer = canGuardHearPlayer(g);

    if (seesPlayer) {
      const d = dist(g.x, g.y, player.x, player.y);
      const gain = 1.9 + (1 - d / g.visionRange) * 2.2;
      g.awareness = Math.min(1, g.awareness + gain * dt);
      g.lkp = { x: player.x, y: player.y, age: 0 };

      if (g.awareness >= 0.45 || g.state === STATES.DETECT) {
        if (!g.alertedThisSighting) {
          g.alertedThisSighting = true;
          alertCount += 1;
        }
        g.state = STATES.DETECT;
      }
    } else if (hearsPlayer && g.state !== STATES.DETECT) {
      g.lkp = { x: player.x, y: player.y, age: 0 };
      g.awareness = Math.max(g.awareness, 0.5);
      g.state = STATES.INVESTIGATE;
      g.path = findPath(g.x, g.y, g.lkp.x, g.lkp.y);
    } else {
      g.awareness = Math.max(0, g.awareness - 0.55 * dt);
      if (g.lkp) g.lkp.age += dt;
    }

    // Catch check
    if (dist(g.x, g.y, player.x, player.y) < g.radius + player.radius - 2) {
      endGame("caught");
      return;
    }

    switch (g.state) {
      case STATES.PATROL: {
        const wp = tileCenter(g.patrol[g.patrolIndex][0], g.patrol[g.patrolIndex][1]);
        const d = dist(g.x, g.y, wp.x, wp.y);
        if (d < 8) {
          g.pauseTimer += dt;
          if (g.pauseTimer > 0.45) {
            g.pauseTimer = 0;
            g.patrolIndex = (g.patrolIndex + 1) % g.patrol.length;
          }
        } else {
          const desiredAngle = Math.atan2(wp.y - g.y, wp.x - g.x);
          g.angle = moveAngleToward(g.angle, desiredAngle, 4.2 * dt);
          g.x += (wp.x - g.x) / d * g.speed * dt;
          g.y += (wp.y - g.y) / d * g.speed * dt;
          resolveCircleWalls(g);
        }
        break;
      }

      case STATES.DETECT: {
        if (seesPlayer) {
          const desiredAngle = Math.atan2(player.y - g.y, player.x - g.x);
          g.angle = moveAngleToward(g.angle, desiredAngle, 8.5 * dt);
          const d = dist(g.x, g.y, player.x, player.y);
          if (d > 1) {
            g.x += (player.x - g.x) / d * g.chaseSpeed * dt;
            g.y += (player.y - g.y) / d * g.chaseSpeed * dt;
            resolveCircleWalls(g);
          }
        } else {
          // Lost line of sight -> remember last known position and investigate it
          g.state = STATES.INVESTIGATE;
          g.path = g.lkp ? findPath(g.x, g.y, g.lkp.x, g.lkp.y) : [];
        }
        break;
      }

      case STATES.INVESTIGATE: {
        if (!g.lkp) {
          g.state = STATES.RETURN;
          break;
        }
        g.repathTimer -= dt;
        if (g.path.length === 0 && dist(g.x, g.y, g.lkp.x, g.lkp.y) > 16 && g.repathTimer <= 0) {
          g.path = findPath(g.x, g.y, g.lkp.x, g.lkp.y);
          g.repathTimer = 0.5;
        }
        const arrived = followPath(g, g.speed * 1.18, dt) || dist(g.x, g.y, g.lkp.x, g.lkp.y) < 18;
        if (arrived) {
          g.state = STATES.SEARCH;
          g.searchTimer = 4.2;
          g.searchBaseAngle = g.angle;
          g.searchSubTargets = buildSearchTargets(g.lkp);
          g.searchSubIndex = 0;
          g.path = [];
        }
        break;
      }

      case STATES.SEARCH: {
        g.searchTimer -= dt;
        // Sweep vision cone left and right while inspecting nearby area
        const sweep = Math.sin((4.2 - g.searchTimer) * 2.8) * 1.25;
        if (g.path.length === 0 && g.searchSubIndex < g.searchSubTargets.length && g.searchTimer < 3.0) {
          const st = g.searchSubTargets[g.searchSubIndex++];
          g.path = findPath(g.x, g.y, st.x, st.y);
        }
        if (g.path.length > 0) {
          followPath(g, g.speed * 0.72, dt);
        } else {
          g.angle = moveAngleToward(g.angle, g.searchBaseAngle + sweep, 4.0 * dt);
        }

        if (g.searchTimer <= 0) {
          g.state = STATES.RETURN;
          g.lkp = null;
          g.alertedThisSighting = false;
          const wp = tileCenter(g.patrol[g.patrolIndex][0], g.patrol[g.patrolIndex][1]);
          g.path = findPath(g.x, g.y, wp.x, wp.y);
        }
        break;
      }

      case STATES.RETURN: {
        const wp = tileCenter(g.patrol[g.patrolIndex][0], g.patrol[g.patrolIndex][1]);
        const done = followPath(g, g.speed * 0.95, dt) || dist(g.x, g.y, wp.x, wp.y) < 14;
        if (done) {
          g.state = STATES.PATROL;
          g.path = [];
        }
        break;
      }
    }
  }

  function updateHud() {
    timerEl.textContent = `${elapsedTime.toFixed(1)}s`;
    alertsEl.textContent = String(alertCount);

    let highest = "INFILTRATE";
    let color = "#22c55e";
    if (guards.some((g) => g.state === STATES.DETECT)) {
      highest = "DETECTED";
      color = "#ef4444";
    } else if (guards.some((g) => g.state === STATES.INVESTIGATE)) {
      highest = "INVESTIGATING";
      color = "#f59e0b";
    } else if (guards.some((g) => g.state === STATES.SEARCH)) {
      highest = "SEARCHING";
      color = "#a855f7";
    }
    globalStateEl.textContent = highest;
    globalStateEl.style.color = color;
  }

  function drawMap() {
    // Floor
    ctx.fillStyle = "#10161f";
    ctx.fillRect(0, 0, W, H);

    // Subtle grid
    ctx.strokeStyle = "rgba(148, 163, 184, 0.06)";
    ctx.lineWidth = 1;
    for (let c = 0; c <= COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * TILE, 0);
      ctx.lineTo(c * TILE, H);
      ctx.stroke();
    }
    for (let r = 0; r <= ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * TILE);
      ctx.lineTo(W, r * TILE);
      ctx.stroke();
    }

    // Walls
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (MAP[r][c] !== 1) continue;
        const x = c * TILE;
        const y = r * TILE;
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(x, y, TILE, TILE);
        ctx.fillStyle = "#283548";
        ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 8);
        ctx.strokeStyle = "#334155";
        ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
      }
    }

    // Exit beacon
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.005);
    ctx.save();
    ctx.beginPath();
    ctx.arc(EXIT_ZONE.x, EXIT_ZONE.y, EXIT_ZONE.radius + pulse * 6, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(34, 197, 94, ${0.14 + pulse * 0.1})`;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(EXIT_ZONE.x, EXIT_ZONE.y, EXIT_ZONE.radius - 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(34, 197, 94, 0.25)";
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#86efac";
    ctx.font = "bold 10px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EXIT", EXIT_ZONE.x, EXIT_ZONE.y);
    ctx.restore();
  }

  function drawRipples() {
    for (const rp of ripples) {
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(56, 189, 248, ${rp.alpha * 0.5})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  function drawVisionCone(g) {
    const colors = STATE_COLORS[g.state];
    const rays = 28;
    const startAngle = g.angle - g.fov / 2;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(g.x, g.y);
    for (let i = 0; i <= rays; i++) {
      const a = startAngle + (g.fov * i) / rays;
      const hit = castRay(g.x, g.y, a, g.visionRange);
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

  function drawGuardMemory(g) {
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
    ctx.arc(g.lkp.x, g.lkp.y, 9 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(g.lkp.x - 13, g.lkp.y);
    ctx.lineTo(g.lkp.x + 13, g.lkp.y);
    ctx.moveTo(g.lkp.x, g.lkp.y - 13);
    ctx.lineTo(g.lkp.x, g.lkp.y + 13);
    ctx.stroke();

    ctx.fillStyle = "#fecdd3";
    ctx.font = "bold 9px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("LKP", g.lkp.x, g.lkp.y - 16);
    ctx.restore();
  }

  function drawDebug(g) {
    if (!debugMode) return;
    // Patrol route
    ctx.save();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    g.patrol.forEach(([c, r], idx) => {
      const p = tileCenter(c, r);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.stroke();

    // Active A* path
    if (g.path.length) {
      ctx.strokeStyle = "rgba(250, 204, 21, 0.65)";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(g.x, g.y);
      for (const p of g.path) ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawGuards() {
    for (const g of guards) {
      drawDebug(g);
      drawVisionCone(g);
      if (g.lkp) drawGuardMemory(g);

      const colors = STATE_COLORS[g.state];
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.angle);

      // Guard body
      ctx.fillStyle = colors.body;
      ctx.beginPath();
      ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0b0f14";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Visor indicator
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(4, -5, 7, 10);
      ctx.restore();

      // State badge above guard
      let icon = "";
      if (g.state === STATES.DETECT) icon = "!";
      else if (g.state === STATES.INVESTIGATE) icon = "?";
      else if (g.state === STATES.SEARCH) icon = "...";
      else if (g.state === STATES.RETURN) icon = "↩";

      if (icon) {
        ctx.fillStyle = colors.body;
        ctx.font = "bold 14px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(icon, g.x, g.y - 20);
      }

      if (g.awareness > 0.05 && g.awareness < 1 && g.state !== STATES.DETECT) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fillRect(g.x - 14, g.y + 16, 28, 4);
        ctx.fillStyle = colors.body;
        ctx.fillRect(g.x - 14, g.y + 16, 28 * g.awareness, 4);
      }
    }
  }

  function drawPlayer() {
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

    // Direction dot
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(5, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function render() {
    drawMap();
    drawRipples();
    drawGuards();
    drawPlayer();
  }

  function tick(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;

    if (gameStatus === "playing") {
      elapsedTime += dt;
      updatePlayer(dt);
      updateRipples(dt);
      for (const g of guards) {
        updateGuard(g, dt);
      }
      updateHud();
    }

    render();
    requestAnimationFrame(tick);
  }

  resetGame();
  requestAnimationFrame(tick);
})();
