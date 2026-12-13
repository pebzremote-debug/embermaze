// main.js — Embermaze game state, input, and the frame loop.
// Screens: menu -> play <-> pause -> win. The player glides cell to cell;
// keyboard (WASD/arrows) steers directly, mouse click pathfinds through
// already-explored cells. Timer starts on the first step; every cell entered
// counts as a step; ember shards and efficiency make the score.

import { DIRS, bfs, canMove, farthestCell, findPath, generateMaze, placeShards } from './maze.js';
import { computeLayout, draw, layoutButtons } from './render.js';
import { bumpSound, clickSound, isMuted, shardSound, stepSound, toggleMute, unlockAudio, winSound } from './audio.js';
import { applyShot } from './shots.js';

export const DIFFICULTIES = {
  ember: { key: 'ember', label: 'Ember', cols: 15, rows: 11, shards: 5 },
  blaze: { key: 'blaze', label: 'Blaze', cols: 21, rows: 15, shards: 8 },
  inferno: { key: 'inferno', label: 'Inferno', cols: 29, rows: 19, shards: 12 },
};

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

export const state = {
  screen: 'menu',
  difficulties: DIFFICULTIES,
  difficulty: DIFFICULTIES.blaze,
  maze: null,
  start: { x: 0, y: 0 },
  exit: { x: 0, y: 0 },
  par: 0,
  seed: 1,
  player: { x: 0, y: 0, px: 0, py: 0, dir: { x: 1, y: 0 } },
  explored: new Uint8Array(0),
  visible: new Uint8Array(0),
  exploredCount: 0,
  shards: [],
  shardsTaken: 0,
  trail: [],
  steps: 0,
  elapsed: 0,
  started: false,
  moving: false,
  score: 0,
  hover: null,
  hoverButton: null,
  buttons: [],
  floaters: [],
  best: null,
  winStats: null,
};

let layout = null;
let pathQueue = []; // cells still to walk for click-to-walk
let glideFrom = null; // {x, y} cell the current glide started from
let glideTo = null; // {x, y} cell the current glide is entering
let glideT = 1; // 0..1 progress of the current glide
const GLIDE_SPEED = 7.2; // cells per second
const keysDown = new Set();
let lastDirKey = null;
let shotTime = null; // frozen clock in screenshot mode

function loadBest(key) {
  try {
    const raw = localStorage.getItem(`embermaze-best-${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveBest(key, best) {
  try {
    localStorage.setItem(`embermaze-best-${key}`, JSON.stringify(best));
  } catch {
    /* storage unavailable (some file:// setups): best run just won't persist */
  }
}

/** Build a fresh run: maze, exit at the farthest cell, shards, fog reset. */
export function newRun(difficultyKey, seed) {
  const difficulty = DIFFICULTIES[difficultyKey];
  state.difficulty = difficulty;
  state.seed = seed >>> 0;
  state.maze = generateMaze(difficulty.cols, difficulty.rows, state.seed);
  state.start = { x: 0, y: difficulty.rows - 1 };
  const far = farthestCell(state.maze, state.start.x, state.start.y);
  state.exit = { x: far.x, y: far.y };
  state.par = far.distance;
  state.shards = placeShards(state.maze, state.start, state.exit, difficulty.shards, state.seed);
  state.shardsTaken = 0;
  state.player = { x: state.start.x, y: state.start.y, px: state.start.x, py: state.start.y, dir: { x: 1, y: 0 } };
  state.explored = new Uint8Array(difficulty.cols * difficulty.rows);
  state.visible = new Uint8Array(difficulty.cols * difficulty.rows);
  state.exploredCount = 0;
  state.trail = [[state.start.x, state.start.y]];
  state.steps = 0;
  state.elapsed = 0;
  state.started = false;
  state.moving = false;
  state.score = 0;
  state.floaters = [];
  state.winStats = null;
  state.best = loadBest(difficultyKey);
  pathQueue = [];
  glideFrom = glideTo = null;
  glideT = 1;
  updateVisibility();
  announce(`New ${difficulty.label} labyrinth. Reach the golden gate.`);
}

export function startGame(difficultyKey, seed = (Math.random() * 2 ** 31) >>> 0) {
  newRun(difficultyKey, seed);
  state.screen = 'play';
}

/** Lantern sight: cells within 4 corridor steps are visible; explored sticks. */
export function updateVisibility() {
  const { maze, player } = state;
  const { dist } = bfs(maze, player.x, player.y);
  state.visible.fill(0);
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] !== -1 && dist[i] <= 4) {
      state.visible[i] = 1;
      if (!state.explored[i]) {
        state.explored[i] = 1;
        state.exploredCount++;
      }
    }
  }
}

function announce(msg) {
  if (statusEl) statusEl.textContent = msg;
}

/** Begin gliding into the neighbouring cell in `dir`, if open. */
function tryStep(dir) {
  const { maze, player } = state;
  if (!canMove(maze, player.x, player.y, dir)) {
    bumpSound();
    return false;
  }
  glideFrom = { x: player.x, y: player.y };
  glideTo = { x: player.x + dir.dx, y: player.y + dir.dy };
  glideT = 0;
  player.dir = { x: dir.dx, y: dir.dy };
  state.moving = true;
  state.started = true;
  return true;
}

/** Arrival in a new cell: count the step, reveal fog, collect, maybe win. */
function arrive() {
  const { player, maze } = state;
  player.x = glideTo.x;
  player.y = glideTo.y;
  player.px = player.x;
  player.py = player.y;
  glideFrom = glideTo = null;
  state.moving = false;
  state.steps++;
  state.trail.push([player.x, player.y]);
  if (state.trail.length > 80) state.trail.shift();
  updateVisibility();
  stepSound();

  const shard = state.shards.find((s) => !s.taken && s.x === player.x && s.y === player.y);
  if (shard) {
    shard.taken = true;
    state.shardsTaken++;
    state.score += 100;
    state.floaters.push({ x: player.x, y: player.y, text: '+100', age: 0 });
    shardSound();
    announce(`Ember shard collected, ${state.shardsTaken} of ${state.shards.length}.`);
  }

  if (player.x === state.exit.x && player.y === state.exit.y) {
    finishRun();
    return;
  }
  void maze;
  // Continue a click-to-walk path, if one is queued.
  if (pathQueue.length > 0) {
    const [nx, ny] = pathQueue.shift();
    const dir = DIRS.find((d) => player.x + d.dx === nx && player.y + d.dy === ny);
    if (dir) tryStep(dir);
  }
}

function finishRun() {
  const exploredPct = Math.round((state.exploredCount / (state.maze.cols * state.maze.rows)) * 100);
  const timeBonus = Math.max(0, Math.round(600 - state.elapsed * 2));
  const efficiency = Math.max(0, Math.round((state.par * 1.6 - state.steps) * 5));
  const score = 1000 + state.shardsTaken * 150 + timeBonus + efficiency;
  let stars = 1;
  if (state.shardsTaken >= Math.ceil(state.shards.length * 0.6)) stars++;
  if (state.steps <= state.par * 1.35) stars++;
  state.score = score;
  const prevBest = state.best;
  const newBest = !prevBest || score > prevBest.score;
  if (newBest) {
    state.best = { time: state.elapsed, steps: state.steps, score };
    saveBest(state.difficulty.key, state.best);
  }
  state.winStats = {
    time: state.elapsed,
    steps: state.steps,
    par: state.par,
    shards: state.shardsTaken,
    shardsTotal: state.shards.length,
    exploredPct,
    score,
    stars,
    newBest,
  };
  state.screen = 'win';
  winSound();
  announce(`You found the golden gate in ${state.steps} steps. Score ${score}.`);
}

function update(dt) {
  for (const f of state.floaters) f.age += dt;
  state.floaters = state.floaters.filter((f) => f.age < 1.1);
  if (state.screen !== 'play') return;
  if (state.started) state.elapsed += dt;

  if (glideTo) {
    glideT += dt * GLIDE_SPEED;
    if (glideT >= 1) {
      arrive();
    } else {
      const e = glideT * glideT * (3 - 2 * glideT); // smoothstep glide
      state.player.px = glideFrom.x + (glideTo.x - glideFrom.x) * e;
      state.player.py = glideFrom.y + (glideTo.y - glideFrom.y) * e;
    }
    return;
  }

  // Idle at a cell centre: keyboard steering wins over a queued path.
  const dir = heldDirection();
  if (dir) {
    pathQueue = [];
    tryStep(dir);
  }
}

const KEY_DIRS = {
  arrowup: 'N', w: 'N',
  arrowright: 'E', d: 'E',
  arrowdown: 'S', s: 'S',
  arrowleft: 'W', a: 'W',
};

function heldDirection() {
  if (lastDirKey && keysDown.has(lastDirKey)) {
    return DIRS.find((d) => d.name === KEY_DIRS[lastDirKey]);
  }
  for (const key of keysDown) {
    if (KEY_DIRS[key]) return DIRS.find((d) => d.name === KEY_DIRS[key]);
  }
  return null;
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  layout = computeLayout(window.innerWidth, window.innerHeight, state.maze.cols, state.maze.rows);
  state.buttons = layoutButtons(layout, state.screen);
}

function frame(now) {
  const t = shotTime !== null ? shotTime : now / 1000;
  if (shotTime === null) {
    const dt = Math.min(0.05, frame.last ? (now - frame.last) / 1000 : 0.016);
    frame.last = now;
    update(dt);
  }
  layout = computeLayout(window.innerWidth, window.innerHeight, state.maze.cols, state.maze.rows);
  state.buttons = layoutButtons(layout, state.screen);
  draw(ctx, state, layout, t);
  requestAnimationFrame(frame);
}

function cellAt(mx, my) {
  const x = Math.floor((mx - layout.mazeX) / layout.cell);
  const y = Math.floor((my - layout.mazeY) / layout.cell);
  if (x < 0 || y < 0 || x >= state.maze.cols || y >= state.maze.rows) return null;
  return { x, y };
}

function buttonAt(mx, my) {
  return state.buttons.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) ?? null;
}

function pressButton(id) {
  clickSound();
  if (id.startsWith('diff:')) startGame(id.slice(5));
  else if (id === 'pause') state.screen = state.screen === 'pause' ? 'play' : 'pause';
  else if (id === 'restart') { newRun(state.difficulty.key, state.seed); state.screen = 'play'; }
  else if (id === 'new' || id === 'next') startGame(state.difficulty.key);
  else if (id === 'mute') announce(toggleMute() ? 'Sound off.' : 'Sound on.');
  else if (id === 'menu') { state.screen = 'menu'; state.best = loadBest(state.difficulty.key); }
}

canvas.addEventListener('pointermove', (e) => {
  state.hover = state.screen === 'play' ? cellAt(e.clientX, e.clientY) : null;
  state.hoverButton = buttonAt(e.clientX, e.clientY)?.id ?? null;
  canvas.style.cursor = state.hoverButton ? 'pointer' : 'default';
});

canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  const button = buttonAt(e.clientX, e.clientY);
  if (button) {
    pressButton(button.id);
    return;
  }
  if (state.screen !== 'play' || glideTo) return;
  const target = cellAt(e.clientX, e.clientY);
  if (!target) return;
  // Click-to-walk only through cells the lantern has already mapped.
  const path = findPath(
    state.maze, state.player.x, state.player.y, target.x, target.y,
    (x, y) => state.explored[y * state.maze.cols + x] === 1,
  );
  if (path && path.length > 1) {
    pathQueue = path.slice(1);
    const [nx, ny] = pathQueue.shift();
    const dir = DIRS.find((d) => state.player.x + d.dx === nx && state.player.y + d.dy === ny);
    if (dir) tryStep(dir);
  }
});

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (KEY_DIRS[key]) {
    e.preventDefault();
    keysDown.add(key);
    lastDirKey = key;
    unlockAudio();
    if (state.screen === 'menu') startGame(state.difficulty.key);
    return;
  }
  unlockAudio();
  if (key === 'p' || key === 'escape') {
    if (state.screen === 'play') state.screen = 'pause';
    else if (state.screen === 'pause') state.screen = 'play';
  } else if (key === 'r' && (state.screen === 'play' || state.screen === 'pause')) {
    newRun(state.difficulty.key, state.seed);
    state.screen = 'play';
  } else if (key === 'n' && state.screen !== 'menu') {
    startGame(state.difficulty.key);
  } else if (key === 'm') {
    announce(toggleMute() ? 'Sound off.' : 'Sound on.');
  } else if (key === 'enter' && state.screen === 'menu') {
    startGame(state.difficulty.key);
  } else if (key === 'enter' && state.screen === 'win') {
    startGame(state.difficulty.key);
  }
});

window.addEventListener('keyup', (e) => keysDown.delete(e.key.toLowerCase()));
window.addEventListener('resize', resize);

// Boot: a backdrop maze for the menu, then screenshot mode if requested.
newRun('blaze', 7);
state.screen = 'menu';
const shot = applyShot(state, { newRun, startGame, updateVisibility, finishRun });
if (shot) shotTime = shot.time;
resize();
requestAnimationFrame(frame);

// Small handle for automated checks; harmless in normal play.
window.__embermaze = { state, startGame, newRun, isMuted };
