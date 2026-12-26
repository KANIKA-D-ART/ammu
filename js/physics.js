(() => {
  "use strict";

  const G = (window.Game = window.Game || {});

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

  function isWallTile(map, col, row) {
    const { COLS, ROWS } = G.LEVEL_CONFIG;
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return true;
    return map[row][col] === 1;
  }

  function isPointInWall(map, x, y) {
    const { TILE } = G.LEVEL_CONFIG;
    return isWallTile(map, Math.floor(x / TILE), Math.floor(y / TILE));
  }

  function resolveCircleWalls(map, entity) {
    const { TILE, COLS, ROWS } = G.LEVEL_CONFIG;
    const r = entity.radius;
    const minCol = Math.max(0, Math.floor((entity.x - r) / TILE));
    const maxCol = Math.min(COLS - 1, Math.floor((entity.x + r) / TILE));
    const minRow = Math.max(0, Math.floor((entity.y - r) / TILE));
    const maxRow = Math.min(ROWS - 1, Math.floor((entity.y + r) / TILE));

    for (let row = minRow; row <= maxRow; row++) {
      for (let col = minCol; col <= maxCol; col++) {
        if (map[row][col] !== 1) continue;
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

  function castRay(map, ox, oy, angle, maxDist) {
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
      if (isPointInWall(map, x, y)) {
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

  function hasLineOfSight(map, ax, ay, bx, by) {
    const totalDist = dist(ax, ay, bx, by);
    const angle = Math.atan2(by - ay, bx - ax);
    const hit = castRay(map, ax, ay, angle, totalDist);
    return !hit.hit || hit.dist >= totalDist - 6;
  }

  G.Physics = {
    clampAngle,
    moveAngleToward,
    dist,
    isWallTile,
    isPointInWall,
    resolveCircleWalls,
    castRay,
    hasLineOfSight,
  };
})();
