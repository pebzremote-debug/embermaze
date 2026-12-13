// shots.js — deterministic screenshot states and an in-page self-test.
//
//   ?shot=menu|play|map|win&seed=7   freeze the game in a representative
//                                     state so screenshots are reproducible
//   ?test=1                           run logic checks, report in #status
//
// Shot states are produced by actually walking the player through the real
// maze with the real visibility rules — the same code path as playing, just
// driven by the solver instead of a human. Nothing is mocked or painted on.

import { bfs, findPath } from './maze.js';
import { formatTime } from './render.js';

/** Walk the player along `cells`, applying fog, trail, shards and counters. */
function walk(state, updateVisibility, cells) {
  for (const [x, y] of cells) {
    if (x === state.player.x && y === state.player.y) continue;
    state.player.dir = { x: Math.sign(x - state.player.x), y: Math.sign(y - state.player.y) };
    state.player.x = x;
    state.player.y = y;
    state.player.px = x;
    state.player.py = y;
    state.steps++;
    state.trail.push([x, y]);
    if (state.trail.length > 80) state.trail.shift();
    updateVisibility();
    const shard = state.shards.find((s) => !s.taken && s.x === x && s.y === y);
    if (shard) {
      shard.taken = true;
      state.shardsTaken++;
      state.score += 100;
    }
  }
  state.started = state.steps > 0;
  // A believable pace: ~0.46s per cell plus a little hesitation.
  state.elapsed = state.steps * 0.46 + (state.seed % 7) * 0.31;
}

/** Greedy exploration: keep walking to the nearest unmapped cell. */
function explore(state, updateVisibility, coverageTarget, stepBudget) {
  const total = state.maze.cols * state.maze.rows;
  while (state.exploredCount / total < coverageTarget && state.steps < stepBudget) {
    const { dist, prev } = bfs(state.maze, state.player.x, state.player.y);
    let target = -1;
    for (let i = 0; i < dist.length; i++) {
      if (!state.explored[i] && dist[i] > 0 && (target === -1 || dist[i] < dist[target])) target = i;
    }
    if (target === -1) break;
    const path = [];
    for (let cur = target; cur !== -1; cur = prev[cur]) {
      path.push([cur % state.maze.cols, Math.floor(cur / state.maze.cols)]);
    }
    walk(state, updateVisibility, path.reverse());
  }
}

/** Detour to the nearest untaken shards, the way a real player would. */
function collectShards(state, updateVisibility, count) {
  for (let n = 0; n < count; n++) {
    const { dist } = bfs(state.maze, state.player.x, state.player.y);
    let target = null;
    let best = Infinity;
    for (const shard of state.shards) {
      if (shard.taken) continue;
      const d = dist[shard.y * state.maze.cols + shard.x];
      if (d !== -1 && d < best) { best = d; target = shard; }
    }
    if (!target) return;
    const path = findPath(state.maze, state.player.x, state.player.y, target.x, target.y);
    walk(state, updateVisibility, path.slice(1));
  }
}

export function applyShot(state, { newRun, startGame, updateVisibility, finishRun }) {
  const params = new URLSearchParams(location.search);
  if (params.has('test')) return runSelfTest(state, { newRun, updateVisibility });
  const shot = params.get('shot');
  if (!shot) return null;
  const seed = Number(params.get('seed') ?? 7) >>> 0;
  const difficulty = params.get('difficulty') ?? 'blaze';

  if (shot === 'menu') {
    newRun(difficulty, seed);
    explore(state, updateVisibility, 0.5, 260);
    // Clean HUD behind the menu; the explored backdrop stays for looks.
    state.steps = 0;
    state.elapsed = 0;
    state.score = 0;
    state.shardsTaken = 0;
    for (const s of state.shards) s.taken = false;
    state.screen = 'menu';
    return { time: 12.34 };
  }

  startGame(difficulty, seed);

  if (shot === 'play') {
    // Mid-run: a good chunk mapped, two shards gathered, heading for the gate.
    explore(state, updateVisibility, 0.34, 520);
    collectShards(state, updateVisibility, 2);
    const toExit = findPath(state.maze, state.player.x, state.player.y, state.exit.x, state.exit.y);
    walk(state, updateVisibility, toExit.slice(1, 10));
    return { time: 12.34 };
  }
  if (shot === 'map') {
    // Late run: most of the map filled, shards gathered, closing on the gate.
    explore(state, updateVisibility, 0.82, 900);
    collectShards(state, updateVisibility, 4);
    const toExit = findPath(state.maze, state.player.x, state.player.y, state.exit.x, state.exit.y);
    if (toExit && toExit.length > 4) walk(state, updateVisibility, toExit.slice(1, -3));
    return { time: 12.34 };
  }
  if (shot === 'win') {
    // A real completed run: explore, gather most shards, then head home.
    explore(state, updateVisibility, 0.3, 520);
    collectShards(state, updateVisibility, 5);
    const home = findPath(state.maze, state.player.x, state.player.y, state.exit.x, state.exit.y);
    walk(state, updateVisibility, home.slice(1));
    finishRun();
    return { time: 12.34 };
  }
  return null;
}

/** Logic checks in the real game code; results land in #status and title. */
function runSelfTest(state, { newRun, updateVisibility }) {
  const results = [];
  const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);

  for (const [key, seed] of [['ember', 3], ['blaze', 7], ['inferno', 11]]) {
    newRun(key, seed);
    const solution = findPath(state.maze, state.start.x, state.start.y, state.exit.x, state.exit.y);
    check(`${key} solvable`, solution !== null && solution.length - 1 === state.par);
    const { dist } = bfs(state.maze, state.start.x, state.start.y);
    check(`${key} shards reachable`, state.shards.every((s) => dist[s.y * state.maze.cols + s.x] > 0));
    const before = state.exploredCount;
    walk(state, updateVisibility, solution.slice(1, 12));
    check(`${key} map fills`, state.exploredCount > before);
    check(`${key} steps counted`, state.steps === Math.min(11, solution.length - 1));
    const home = findPath(state.maze, state.player.x, state.player.y, state.exit.x, state.exit.y);
    walk(state, updateVisibility, home.slice(1));
    check(`${key} win reachable`, state.player.x === state.exit.x && state.player.y === state.exit.y);
  }
  check('timer format', formatTime(65.25) === '01:05.3' || formatTime(65.25) === '01:05.2');

  const failed = results.filter((r) => r.startsWith('FAIL'));
  const summary = failed.length === 0
    ? `TEST PASS (${results.length} checks)`
    : `TEST FAIL: ${failed.join('; ')}`;
  document.title = summary;
  const el = document.getElementById('status');
  if (el) el.textContent = `${summary} :: ${results.join(' | ')}`;
  state.screen = 'menu';
  return { time: 1 };
}
