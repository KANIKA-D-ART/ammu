(() => {
  "use strict";

  const G = (window.Game = window.Game || {});

  const STATES = {
    PATROL: "PATROL",
    DETECT: "DETECT",
    INVESTIGATE: "INVESTIGATE",
    SEARCH: "SEARCH",
    RETURN: "RETURN",
  };

  function findPath(map, sx, sy, tx, ty) {
    const { TILE, COLS, ROWS, tileCenter } = G.LEVEL_CONFIG;
    const { isWallTile } = G.Physics;

    const startCol = Math.max(0, Math.min(COLS - 1, Math.floor(sx / TILE)));
    const startRow = Math.max(0, Math.min(ROWS - 1, Math.floor(sy / TILE)));
    let goalCol = Math.max(0, Math.min(COLS - 1, Math.floor(tx / TILE)));
    let goalRow = Math.max(0, Math.min(ROWS - 1, Math.floor(ty / TILE)));

    if (isWallTile(map, goalCol, goalRow)) {
      const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
      for (const [dc, dr] of dirs) {
        if (!isWallTile(map, goalCol + dc, goalRow + dr)) {
          goalCol += dc;
          goalRow += dr;
          break;
        }
      }
    }

    const key = (c, r) => `${c},${r}`;
    const open = [{
      c: startCol,
      r: startRow,
      g: 0,
      f: Math.abs(goalCol - startCol) + Math.abs(goalRow - startRow),
    }];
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
        if (closed.has(nk) || isWallTile(map, nc, nr)) continue;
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
    const { tileCenter } = G.LEVEL_CONFIG;
    const start = tileCenter(cfg.patrol[0][0], cfg.patrol[0][1]);
    const next = tileCenter(cfg.patrol[1][0], cfg.patrol[1][1]);
    return {
      ...cfg,
      x: start.x,
      y: start.y,
      radius: 10,
      angle: Math.atan2(next.y - start.y, next.x - start.x),
      state: STATES.PATROL,
      patrolIndex: 1,
      awareness: 0,
      lkp: null,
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

  function canSeePlayer(map, g, player) {
    const { dist, clampAngle, hasLineOfSight } = G.Physics;
    const d = dist(g.x, g.y, player.x, player.y);
    if (d > g.visionRange) return false;
    const angleToPlayer = Math.atan2(player.y - g.y, player.x - g.x);
    const diff = Math.abs(clampAngle(angleToPlayer - g.angle));
    if (diff > g.fov / 2) return false;
    return hasLineOfSight(map, g.x, g.y, player.x, player.y);
  }

  function canHearPlayer(g, player, ripples) {
    if (player.sneaking) return false;
    const { dist } = G.Physics;
    for (const rp of ripples) {
      if (rp.r < 28 && dist(g.x, g.y, rp.x, rp.y) < 96) {
        return true;
      }
    }
    return false;
  }

  function followPath(map, g, speed, dt) {
    const { dist, moveAngleToward, resolveCircleWalls } = G.Physics;
    if (!g.path.length) return false;
    const target = g.path[0];
    const d = dist(g.x, g.y, target.x, target.y);
    if (d < 6) {
      g.path.shift();
      return g.path.length === 0;
    }
    const desiredAngle = Math.atan2(target.y - g.y, target.x - g.x);
    g.angle = moveAngleToward(g.angle, desiredAngle, 6.2 * dt);
    g.x += ((target.x - g.x) / d) * speed * dt;
    g.y += ((target.y - g.y) / d) * speed * dt;
    resolveCircleWalls(map, g);
    return false;
  }

  function buildSearchTargets(map, lkp) {
    const { TILE } = G.LEVEL_CONFIG;
    const { isPointInWall } = G.Physics;
    const targets = [];
    const offsets = [[TILE, 0], [-TILE, 0], [0, TILE], [0, -TILE]];
    for (const [ox, oy] of offsets) {
      const tx = lkp.x + ox;
      const ty = lkp.y + oy;
      if (!isPointInWall(map, tx, ty)) {
        targets.push({ x: tx, y: ty });
      }
      if (targets.length >= 2) break;
    }
    return targets;
  }

  function updateGuard(g, ctxState, dt) {
    const { map, player, ripples, onAlert, onCatch } = ctxState;
    const { tileCenter } = G.LEVEL_CONFIG;
    const { dist, moveAngleToward, resolveCircleWalls } = G.Physics;

    const seesPlayer = canSeePlayer(map, g, player);
    const hearsPlayer = canHearPlayer(g, player, ripples);

    if (seesPlayer) {
      const d = dist(g.x, g.y, player.x, player.y);
      const gain = 1.9 + (1 - d / g.visionRange) * 2.2;
      g.awareness = Math.min(1, g.awareness + gain * dt);
      g.lkp = { x: player.x, y: player.y, age: 0 };

      if (g.awareness >= 0.45 || g.state === STATES.DETECT) {
        if (!g.alertedThisSighting) {
          g.alertedThisSighting = true;
          onAlert();
        }
        g.state = STATES.DETECT;
      }
    } else if (hearsPlayer && g.state !== STATES.DETECT) {
      g.lkp = { x: player.x, y: player.y, age: 0 };
      g.awareness = Math.max(g.awareness, 0.5);
      g.state = STATES.INVESTIGATE;
      g.path = findPath(map, g.x, g.y, g.lkp.x, g.lkp.y);
    } else {
      g.awareness = Math.max(0, g.awareness - 0.55 * dt);
      if (g.lkp) g.lkp.age += dt;
    }

    if (dist(g.x, g.y, player.x, player.y) < g.radius + player.radius - 2) {
      onCatch();
      return;
    }

    switch (g.state) {
      case STATES.PATROL: {
        const wp = tileCenter(g.patrol[g.patrolIndex][0], g.patrol[g.patrolIndex][1]);
        const d = dist(g.x, g.y, wp.x, wp.y);
        if (d < 6) {
          g.pauseTimer += dt;
          if (g.pauseTimer > 0.45) {
            g.pauseTimer = 0;
            g.patrolIndex = (g.patrolIndex + 1) % g.patrol.length;
          }
        } else {
          const desiredAngle = Math.atan2(wp.y - g.y, wp.x - g.x);
          g.angle = moveAngleToward(g.angle, desiredAngle, 4.2 * dt);
          g.x += ((wp.x - g.x) / d) * g.speed * dt;
          g.y += ((wp.y - g.y) / d) * g.speed * dt;
          resolveCircleWalls(map, g);
        }
        break;
      }

      case STATES.DETECT: {
        if (seesPlayer) {
          const desiredAngle = Math.atan2(player.y - g.y, player.x - g.x);
          g.angle = moveAngleToward(g.angle, desiredAngle, 8.5 * dt);
          const d = dist(g.x, g.y, player.x, player.y);
          if (d > 1) {
            g.x += ((player.x - g.x) / d) * g.chaseSpeed * dt;
            g.y += ((player.y - g.y) / d) * g.chaseSpeed * dt;
            resolveCircleWalls(map, g);
          }
        } else {
          g.state = STATES.INVESTIGATE;
          g.path = g.lkp ? findPath(map, g.x, g.y, g.lkp.x, g.lkp.y) : [];
        }
        break;
      }

      case STATES.INVESTIGATE: {
        if (!g.lkp) {
          g.state = STATES.RETURN;
          break;
        }
        g.repathTimer -= dt;
        if (g.path.length === 0 && dist(g.x, g.y, g.lkp.x, g.lkp.y) > 14 && g.repathTimer <= 0) {
          g.path = findPath(map, g.x, g.y, g.lkp.x, g.lkp.y);
          g.repathTimer = 0.5;
        }
        const arrived = followPath(map, g, g.speed * 1.18, dt) || dist(g.x, g.y, g.lkp.x, g.lkp.y) < 15;
        if (arrived) {
          g.state = STATES.SEARCH;
          g.searchTimer = 4.2;
          g.searchBaseAngle = g.angle;
          g.searchSubTargets = buildSearchTargets(map, g.lkp);
          g.searchSubIndex = 0;
          g.path = [];
        }
        break;
      }

      case STATES.SEARCH: {
        g.searchTimer -= dt;
        const sweep = Math.sin((4.2 - g.searchTimer) * 2.8) * 1.25;
        if (g.path.length === 0 && g.searchSubIndex < g.searchSubTargets.length && g.searchTimer < 3.0) {
          const st = g.searchSubTargets[g.searchSubIndex++];
          g.path = findPath(map, g.x, g.y, st.x, st.y);
        }
        if (g.path.length > 0) {
          followPath(map, g, g.speed * 0.72, dt);
        } else {
          g.angle = moveAngleToward(g.angle, g.searchBaseAngle + sweep, 4.0 * dt);
        }

        if (g.searchTimer <= 0) {
          g.state = STATES.RETURN;
          g.lkp = null;
          g.alertedThisSighting = false;
          const wp = tileCenter(g.patrol[g.patrolIndex][0], g.patrol[g.patrolIndex][1]);
          g.path = findPath(map, g.x, g.y, wp.x, wp.y);
        }
        break;
      }

      case STATES.RETURN: {
        const wp = tileCenter(g.patrol[g.patrolIndex][0], g.patrol[g.patrolIndex][1]);
        const done = followPath(map, g, g.speed * 0.95, dt) || dist(g.x, g.y, wp.x, wp.y) < 12;
        if (done) {
          g.state = STATES.PATROL;
          g.path = [];
        }
        break;
      }
    }
  }

  G.AI = {
    STATES,
    createGuard,
    updateGuard,
  };
})();
