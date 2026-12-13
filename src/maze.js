// maze.js — Embermaze core logic: seeded RNG, maze generation, pathfinding.
// Pure logic with no DOM access, so the same module runs in the browser game
// and in the Node test script (test/maze.test.mjs).

/** Wall bits for one cell. A set bit means the wall is present. */
export const WALL = { N: 1, E: 2, S: 4, W: 8 };

/** The four directions: name, dx, dy, wall bit here, wall bit on the neighbour. */
export const DIRS = [
  { name: 'N', dx: 0, dy: -1, bit: WALL.N, opp: WALL.S },
  { name: 'E', dx: 1, dy: 0, bit: WALL.E, opp: WALL.W },
  { name: 'S', dx: 0, dy: 1, bit: WALL.S, opp: WALL.N },
  { name: 'W', dx: -1, dy: 0, bit: WALL.W, opp: WALL.E },
];

/** Deterministic PRNG (mulberry32): same seed, same maze, every machine. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a maze with the recursive-backtracker algorithm, then "braid" it:
 * knock down a few extra walls at dead ends so the labyrinth has loops and
 * route choices instead of one forced corridor.
 *
 * Returns { cols, rows, walls } where walls[y * cols + x] is a WALL bitmask.
 */
export function generateMaze(cols, rows, seed, braid = 0.35) {
  const rand = mulberry32(seed);
  const walls = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const at = (x, y) => y * cols + x;

  // Carve passages with an explicit stack (iterative DFS).
  const stack = [[0, 0]];
  visited[at(0, 0)] = 1;
  while (stack.length > 0) {
    const [x, y] = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = x + d.dx;
      const ny = y + d.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited[at(nx, ny)];
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const d = options[Math.floor(rand() * options.length)];
    const nx = x + d.dx;
    const ny = y + d.dy;
    walls[at(x, y)] &= ~d.bit;
    walls[at(nx, ny)] &= ~d.opp;
    visited[at(nx, ny)] = 1;
    stack.push([nx, ny]);
  }

  // Braid: open some dead ends into loops.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const w = walls[at(x, y)];
      const open = DIRS.filter((d) => !(w & d.bit)).length;
      if (open !== 1 || rand() > braid) continue;
      const closed = DIRS.filter((d) => {
        const nx = x + d.dx;
        const ny = y + d.dy;
        return (w & d.bit) && nx >= 0 && ny >= 0 && nx < cols && ny < rows;
      });
      if (closed.length === 0) continue;
      const d = closed[Math.floor(rand() * closed.length)];
      walls[at(x, y)] &= ~d.bit;
      walls[at(x + d.dx, y + d.dy)] &= ~d.opp;
    }
  }

  return { cols, rows, walls };
}

/** True when the player may step from (x, y) in direction `dir`. */
export function canMove(maze, x, y, dir) {
  return !(maze.walls[y * maze.cols + x] & dir.bit);
}

/**
 * Breadth-first distances from (sx, sy) through open passages.
 * `allowed(x, y)` optionally restricts which cells may be entered
 * (used for click-to-walk through already-explored cells only).
 * Returns { dist, prev } with -1 for unreachable cells.
 */
export function bfs(maze, sx, sy, allowed = null) {
  const { cols, rows } = maze;
  const dist = new Int32Array(cols * rows).fill(-1);
  const prev = new Int32Array(cols * rows).fill(-1);
  const queue = [sy * cols + sx];
  dist[sy * cols + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const x = cur % cols;
    const y = Math.floor(cur / cols);
    for (const d of DIRS) {
      if (!canMove(maze, x, y, d)) continue;
      const nx = x + d.dx;
      const ny = y + d.dy;
      const ni = ny * cols + nx;
      if (dist[ni] !== -1) continue;
      if (allowed && !allowed(nx, ny)) continue;
      dist[ni] = dist[cur] + 1;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  return { dist, prev };
}

/** Shortest path from (sx, sy) to (tx, ty) as a list of [x, y], or null. */
export function findPath(maze, sx, sy, tx, ty, allowed = null) {
  const { cols } = maze;
  const { dist, prev } = bfs(maze, sx, sy, allowed);
  const target = ty * cols + tx;
  if (dist[target] === -1) return null;
  const path = [];
  for (let cur = target; cur !== -1; cur = prev[cur]) {
    path.push([cur % cols, Math.floor(cur / cols)]);
  }
  return path.reverse();
}

/** The reachable cell farthest (by corridor distance) from (sx, sy). */
export function farthestCell(maze, sx, sy) {
  const { cols } = maze;
  const { dist } = bfs(maze, sx, sy);
  let best = sy * cols + sx;
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] > dist[best]) best = i;
  }
  return { x: best % cols, y: Math.floor(best / cols), distance: dist[best] };
}

/**
 * Pick `count` ember-shard cells: dead ends and far corners first, spread out
 * by corridor distance from the start, never on the start or the exit.
 */
export function placeShards(maze, start, exit, count, seed) {
  const { cols, rows, walls } = maze;
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const { dist } = bfs(maze, start.x, start.y);
  const candidates = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if ((x === start.x && y === start.y) || (x === exit.x && y === exit.y)) continue;
      const open = DIRS.filter((d) => !(walls[y * cols + x] & d.bit)).length;
      // Dead ends score highest; distance breaks ties; jitter keeps variety.
      const score = (open === 1 ? 1000 : 0) + dist[y * cols + x] + rand() * 6;
      candidates.push({ x, y, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= count) break;
    // Keep shards apart so collecting them means exploring, not one detour.
    if (picked.some((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) < 4)) continue;
    picked.push({ x: c.x, y: c.y, taken: false });
  }
  return picked;
}
