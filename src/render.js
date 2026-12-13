// render.js — Embermaze drawing: the stone labyrinth, lantern fog, HUD,
// the filling minimap, and the menu / pause / win screens. Everything is
// drawn with canvas paths at runtime; the game ships no image files.

import { WALL } from './maze.js';

export const PALETTE = {
  bgTop: '#141830',
  bgBottom: '#0a0c18',
  panel: 'rgba(18, 21, 40, 0.92)',
  panelEdge: '#2c3157',
  ink: '#f2ead8',
  inkDim: '#a7a3c0',
  amber: '#ffb347',
  ember: '#ff7a3c',
  gold: '#ffd75e',
  teal: '#2ec4b6',
  floorA: '#2a2647',
  floorB: '#241f3e',
  floorSeenA: '#3d3768',
  floorSeenB: '#352f5c',
  wall: '#4a4f78',
  wallTop: '#6b71a3',
  wallDark: '#33365a',
  fog: '#0d0f20',
  fogAlt: '#0a0c1a',
};

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif';

/**
 * Screen layout for a W x H canvas and a cols x rows maze: HUD bar on top,
 * maze fitted into the left area, map panel on the right. Button rectangles
 * for the current screen are attached by the caller via layoutButtons().
 */
export function computeLayout(W, H, cols, rows) {
  const hudH = 62;
  const panelW = Math.min(308, Math.max(248, W * 0.24));
  const margin = 18;
  const availW = W - panelW - margin * 2;
  const availH = H - hudH - margin * 2;
  const cell = Math.max(12, Math.floor(Math.min(availW / cols, availH / rows)));
  const mazeW = cell * cols;
  const mazeH = cell * rows;
  const mazeX = Math.round(margin + (availW - mazeW) / 2);
  const mazeY = Math.round(hudH + margin + (availH - mazeH) / 2);
  const panelX = W - panelW - margin;
  const mapW = panelW - 36;
  const mapCell = Math.min(mapW / cols, 300 / rows);
  const map = {
    x: panelX + 18,
    y: hudH + margin + 34,
    w: mapCell * cols,
    h: mapCell * rows,
    cell: mapCell,
  };
  return { W, H, hudH, panelW, panelX, margin, cell, mazeX, mazeY, mazeW, mazeH, map };
}

/** Clickable rectangles for a screen; main.js hit-tests mouse against these. */
export function layoutButtons(layout, screen) {
  const { W, H, hudH, panelX, panelW, margin } = layout;
  const buttons = [];
  if (screen === 'play' || screen === 'pause') {
    const labels = [
      ['pause', screen === 'pause' ? '▶ Resume' : '❚❚ Pause'],
      ['restart', '↻ Restart'],
      ['new', '✦ New maze'],
      ['mute', '♪ Sound'],
      ['menu', '☰ Menu'],
    ];
    let x = panelX;
    const y = H - margin - 40;
    const w = (panelW - 8) / 2;
    labels.forEach(([id, label], i) => {
      buttons.push({ id, label, x: x + (i % 2) * (w + 8), y: y - Math.floor(i / 2) * 48, w, h: 40 });
    });
  }
  if (screen === 'menu') {
    const bw = 400;
    const bx = (W - bw) / 2;
    let by = H * 0.52;
    for (const key of ['ember', 'blaze', 'inferno']) {
      buttons.push({ id: `diff:${key}`, x: bx, y: by, w: bw, h: 54 });
      by += 66;
    }
  }
  if (screen === 'win') {
    const bw = 210;
    const by = H * 0.72;
    buttons.push({ id: 'next', label: '✦ Next maze', x: W / 2 - bw - 10, y: by, w: bw, h: 52 });
    buttons.push({ id: 'menu', label: '☰ Menu', x: W / 2 + 10, y: by, w: bw, h: 52 });
  }
  return buttons;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, { size = 16, color = PALETTE.ink, align = 'left', weight = 600, spacing = 0 } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(str, x, y);
  if (spacing && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

/** Deterministic pseudo-random from an integer, for stable decoration. */
function hash(n) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >> 13;
  x = Math.imul(x, 0x5bd1e995);
  return ((x ^ (x >> 15)) >>> 0) / 4294967296;
}

export function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

/** Draw one full frame. `t` is seconds since boot (frozen in shot mode). */
export function draw(ctx, state, layout, t) {
  drawBackground(ctx, layout, t);
  drawMaze(ctx, state, layout, t);
  drawPanel(ctx, state, layout, t);
  drawHUD(ctx, state, layout);
  if (state.screen === 'menu') drawMenu(ctx, state, layout, t);
  if (state.screen === 'win') drawWin(ctx, state, layout, t);
  if (state.screen === 'pause') drawPause(ctx, state, layout);
  drawButtons(ctx, state, layout);
}

function drawBackground(ctx, { W, H }, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, PALETTE.bgTop);
  g.addColorStop(1, PALETTE.bgBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Drifting ember motes, placed by hash so they never jump between frames.
  for (let i = 0; i < 46; i++) {
    const x = (hash(i * 3 + 1) * W + Math.sin(t * 0.24 + i) * 14 + W) % W;
    const y = (hash(i * 3 + 2) * H - t * (6 + hash(i) * 10)) % H;
    const yy = y < 0 ? y + H : y;
    const r = 1 + hash(i * 7) * 2;
    ctx.globalAlpha = 0.12 + 0.2 * (0.5 + 0.5 * Math.sin(t * 1.7 + i * 2.3));
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(x, yy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawMaze(ctx, state, layout, t) {
  const { maze, explored, visible, player, exit, shards, trail } = state;
  const { cell, mazeX, mazeY, mazeW, mazeH } = layout;
  const { cols, rows, walls } = maze;

  // Stone frame around the labyrinth.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#10122200';
  roundRect(ctx, mazeX - 10, mazeY - 10, mazeW + 20, mazeH + 20, 14);
  ctx.fillStyle = '#191c33';
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, mazeX - 10, mazeY - 10, mazeW + 20, mazeH + 20, 14);
  ctx.stroke();

  // Floors: bright where the lantern reaches, dim where explored, fog beyond.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const px = mazeX + x * cell;
      const py = mazeY + y * cell;
      if (visible[i]) {
        ctx.fillStyle = (x + y) % 2 ? PALETTE.floorSeenA : PALETTE.floorSeenB;
      } else if (explored[i]) {
        ctx.fillStyle = (x + y) % 2 ? PALETTE.floorA : PALETTE.floorB;
      } else {
        ctx.fillStyle = (x + y) % 2 ? PALETTE.fog : PALETTE.fogAlt;
      }
      ctx.fillRect(px, py, cell, cell);
      if (!explored[i] && hash(i * 13) > 0.72) {
        // Faint stone speckle so the fog still reads as a place, not a void.
        ctx.fillStyle = 'rgba(90, 96, 150, 0.16)';
        ctx.beginPath();
        ctx.arc(px + cell * (0.25 + hash(i) * 0.5), py + cell * (0.25 + hash(i + 5) * 0.5), 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Breadcrumb trail of visited cells.
  ctx.fillStyle = 'rgba(255, 179, 71, 0.26)';
  for (const [tx, ty] of trail) {
    ctx.beginPath();
    ctx.arc(mazeX + (tx + 0.5) * cell, mazeY + (ty + 0.5) * cell, Math.max(1.6, cell * 0.055), 0, Math.PI * 2);
    ctx.fill();
  }

  // Hover target for click-to-walk.
  if (state.hover && state.screen === 'play') {
    const { x, y } = state.hover;
    ctx.strokeStyle = 'rgba(255, 215, 94, 0.85)';
    ctx.lineWidth = 2;
    roundRect(ctx, mazeX + x * cell + 2, mazeY + y * cell + 2, cell - 4, cell - 4, 6);
    ctx.stroke();
  }

  drawExit(ctx, state, layout, t);
  for (const shard of shards) {
    if (!shard.taken && visible[shard.y * cols + shard.x]) {
      drawShard(ctx, mazeX + (shard.x + 0.5) * cell, mazeY + (shard.y + 0.5) * cell, cell, t, shard.x * 31 + shard.y);
    }
  }

  drawWalls(ctx, state, layout);
  drawPlayer(ctx, state, layout, t);
  drawLanternLight(ctx, state, layout, t);
  drawFloaters(ctx, state, layout);
}

/** Stone wall blocks with a lit top edge; brightness falls with distance. */
function drawWalls(ctx, state, layout) {
  const { maze, explored, visible, player } = state;
  const { cell, mazeX, mazeY } = layout;
  const { cols, rows, walls } = maze;
  const thick = Math.max(4, cell * 0.22);

  const segments = [];
  const ghost = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const w = walls[i];
      const list = explored[i] ? segments : ghost;
      if (w & WALL.N) list.push([x, y, x + 1, y]);
      if (w & WALL.W) list.push([x, y, x, y + 1]);
      if (y === rows - 1 && (w & WALL.S)) list.push([x, y + 1, x + 1, y + 1]);
      if (x === cols - 1 && (w & WALL.E)) list.push([x + 1, y, x + 1, y + 1]);
    }
  }
  // Unexplored walls show as faint ghosts: the labyrinth's shape is hinted,
  // but only explored stone is solid. The map still fills as you go.
  ctx.strokeStyle = 'rgba(110, 118, 175, 0.14)';
  ctx.lineWidth = thick * 0.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of ghost) {
    ctx.moveTo(mazeX + x1 * cell, mazeY + y1 * cell);
    ctx.lineTo(mazeX + x2 * cell, mazeY + y2 * cell);
  }
  ctx.stroke();

  for (const [x1, y1, x2, y2] of segments) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const d = Math.hypot(mx - (player.px + 0.5), my - (player.py + 0.5));
    const lit = Math.max(0, 1 - d / 5.2);
    const px1 = mazeX + x1 * cell;
    const py1 = mazeY + y1 * cell;
    const px2 = mazeX + x2 * cell;
    const py2 = mazeY + y2 * cell;
    const horiz = y1 === y2;
    const x = Math.min(px1, px2) - (horiz ? 0 : thick / 2);
    const y = Math.min(py1, py2) - (horiz ? thick / 2 : 0);
    const w = horiz ? cell : thick;
    const h = horiz ? thick : cell;

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ctx, x + 1.5, y + thick * 0.42, w, h, thick * 0.32);
    ctx.fill();
    ctx.fillStyle = shade(PALETTE.wall, 0.55 + lit * 0.75);
    roundRect(ctx, x, y, w, h, thick * 0.32);
    ctx.fill();
    ctx.fillStyle = shade(PALETTE.wallTop, 0.5 + lit * 0.85);
    if (horiz) roundRect(ctx, x, y, w, thick * 0.42, thick * 0.2);
    else roundRect(ctx, x, y, thick * 0.42, h, thick * 0.2);
    ctx.fill();
    if (lit > 0.55) {
      ctx.fillStyle = `rgba(255, 179, 71, ${(lit - 0.55) * 0.5})`;
      roundRect(ctx, x, y, w, h, thick * 0.32);
      ctx.fill();
    }
  }
  void visible;
}

/** Multiply a #rrggbb colour's brightness. */
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return `rgb(${r},${g},${b})`;
}

/** The golden gate: arch, glowing doorway, light pillar, EXIT sign. */
function drawExit(ctx, state, layout, t) {
  const { exit, explored, visible, maze } = state;
  const { cell, mazeX, mazeY } = layout;
  const i = exit.y * maze.cols + exit.x;
  if (!explored[i]) return;
  const cx = mazeX + (exit.x + 0.5) * cell;
  const cy = mazeY + (exit.y + 0.5) * cell;
  const dim = visible[i] ? 1 : 0.45;
  const pulse = 0.82 + 0.18 * Math.sin(t * 2.6);

  ctx.save();
  ctx.globalAlpha = dim;
  // Light pillar.
  const pillar = ctx.createLinearGradient(0, cy - cell * 2.1, 0, cy + cell * 0.5);
  pillar.addColorStop(0, 'rgba(255, 215, 94, 0)');
  pillar.addColorStop(1, `rgba(255, 215, 94, ${0.34 * pulse})`);
  ctx.fillStyle = pillar;
  ctx.fillRect(cx - cell * 0.34, Math.max(layout.mazeY, cy - cell * 2.1), cell * 0.68, cy + cell * 0.5 - Math.max(layout.mazeY, cy - cell * 2.1));
  // Halo.
  const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, cell * 1.15);
  halo.addColorStop(0, `rgba(255, 215, 94, ${0.5 * pulse})`);
  halo.addColorStop(1, 'rgba(255, 215, 94, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, cell * 1.15, 0, Math.PI * 2);
  ctx.fill();
  // Arch + door.
  const dw = cell * 0.62;
  const dh = cell * 0.86;
  ctx.fillStyle = '#8a6a2f';
  ctx.beginPath();
  ctx.moveTo(cx - dw / 2 - 3, cy + dh / 2);
  ctx.lineTo(cx - dw / 2 - 3, cy - dh / 2 + dw / 2);
  ctx.arc(cx, cy - dh / 2 + dw / 2, dw / 2 + 3, Math.PI, 0);
  ctx.lineTo(cx + dw / 2 + 3, cy + dh / 2);
  ctx.closePath();
  ctx.fill();
  const door = ctx.createLinearGradient(0, cy - dh / 2, 0, cy + dh / 2);
  door.addColorStop(0, '#ffe9a3');
  door.addColorStop(0.55, PALETTE.gold);
  door.addColorStop(1, '#e08a2e');
  ctx.fillStyle = door;
  ctx.beginPath();
  ctx.moveTo(cx - dw / 2, cy + dh / 2);
  ctx.lineTo(cx - dw / 2, cy - dh / 2 + dw / 2);
  ctx.arc(cx, cy - dh / 2 + dw / 2, dw / 2, Math.PI, 0);
  ctx.lineTo(cx + dw / 2, cy + dh / 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(122, 78, 18, 0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy - dh / 2 + 2);
  ctx.lineTo(cx, cy + dh / 2);
  ctx.stroke();
  // Sign.
  const signW = cell * 1.06;
  const signY = Math.max(layout.mazeY + 3, cy - dh / 2 - cell * 0.34);
  ctx.fillStyle = '#2a1f0d';
  roundRect(ctx, cx - signW / 2, signY, signW, cell * 0.3, 4);
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  text(ctx, 'EXIT', cx, signY + cell * 0.155, {
    size: Math.max(10, cell * 0.21), color: PALETTE.gold, align: 'center', weight: 800, spacing: 2,
  });
  ctx.restore();
}

/** A rotating ember crystal with a sparkle. */
function drawShard(ctx, cx, cy, cell, t, seed) {
  const bob = Math.sin(t * 2.4 + seed) * cell * 0.05;
  const s = cell * 0.3;
  ctx.save();
  ctx.translate(cx, cy + bob);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, s * 2.1);
  glow.addColorStop(0, 'rgba(255, 122, 60, 0.5)');
  glow.addColorStop(1, 'rgba(255, 122, 60, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, s * 2.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(Math.sin(t * 1.8 + seed) * 0.35);
  const body = ctx.createLinearGradient(0, -s, 0, s);
  body.addColorStop(0, '#ffd75e');
  body.addColorStop(0.5, PALETTE.ember);
  body.addColorStop(1, '#c93a1e');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.62, -s * 0.15);
  ctx.lineTo(0, s);
  ctx.lineTo(-s * 0.62, -s * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.3, -s * 0.15);
  ctx.lineTo(0, s * 0.35);
  ctx.lineTo(-s * 0.12, -s * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** The lantern-bearer: teal cloak, hood, glowing lantern, soft shadow. */
function drawPlayer(ctx, state, layout, t) {
  const { player } = state;
  const { cell, mazeX, mazeY } = layout;
  const cx = mazeX + (player.px + 0.5) * cell;
  const moving = state.moving ? 1 : 0;
  const bob = Math.sin(t * (moving ? 11 : 2.6)) * cell * (moving ? 0.045 : 0.02);
  const cy = mazeY + (player.py + 0.5) * cell + bob;
  const s = cell;

  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath();
  ctx.ellipse(cx, mazeY + (player.py + 0.86) * cell, s * 0.3, s * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  const face = player.dir.x < 0 ? -1 : 1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(face, 1);
  // Cloak.
  const cloak = ctx.createLinearGradient(0, -s * 0.42, 0, s * 0.42);
  cloak.addColorStop(0, '#35d0ba');
  cloak.addColorStop(1, '#177e74');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.44);
  ctx.quadraticCurveTo(s * 0.34, -s * 0.3, s * 0.3, s * 0.36);
  ctx.quadraticCurveTo(s * 0.15, s * 0.28, 0, s * 0.38);
  ctx.quadraticCurveTo(-s * 0.15, s * 0.28, -s * 0.3, s * 0.36);
  ctx.quadraticCurveTo(-s * 0.34, -s * 0.3, 0, -s * 0.44);
  ctx.fill();
  // Hood opening + face.
  ctx.fillStyle = '#0e4f49';
  ctx.beginPath();
  ctx.arc(s * 0.05, -s * 0.24, s * 0.19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f6c99b';
  ctx.beginPath();
  ctx.arc(s * 0.07, -s * 0.22, s * 0.145, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26303e';
  for (const ex of [0.02, 0.13]) {
    ctx.beginPath();
    ctx.arc(s * ex, -s * 0.24, s * 0.022 + 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Scarf.
  ctx.fillStyle = PALETTE.ember;
  roundRect(ctx, -s * 0.16, -s * 0.1, s * 0.36, s * 0.11, s * 0.05);
  ctx.fill();
  // Arm + lantern.
  const lx = s * 0.42;
  const ly = s * 0.08 + Math.sin(t * 3.1) * s * 0.02;
  ctx.strokeStyle = '#177e74';
  ctx.lineWidth = s * 0.11;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(s * 0.16, s * 0.02);
  ctx.lineTo(lx, ly - s * 0.14);
  ctx.stroke();
  const lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, s * 0.62);
  lampGlow.addColorStop(0, 'rgba(255, 205, 110, 0.85)');
  lampGlow.addColorStop(1, 'rgba(255, 160, 60, 0)');
  ctx.fillStyle = lampGlow;
  ctx.beginPath();
  ctx.arc(lx, ly, s * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3a2c14';
  roundRect(ctx, lx - s * 0.11, ly - s * 0.16, s * 0.22, s * 0.05, 2);
  ctx.fill();
  roundRect(ctx, lx - s * 0.11, ly + s * 0.11, s * 0.22, s * 0.05, 2);
  ctx.fill();
  const flame = ctx.createRadialGradient(lx, ly, 0.5, lx, ly, s * 0.13);
  flame.addColorStop(0, '#fff6d8');
  flame.addColorStop(0.6, PALETTE.amber);
  flame.addColorStop(1, PALETTE.ember);
  ctx.fillStyle = flame;
  roundRect(ctx, lx - s * 0.085, ly - s * 0.11, s * 0.17, s * 0.22, s * 0.05);
  ctx.fill();
  ctx.restore();
}

/** Warm light pool around the player, gently flickering. */
function drawLanternLight(ctx, state, layout, t) {
  const { player } = state;
  const { cell, mazeX, mazeY } = layout;
  const cx = mazeX + (player.px + 0.5) * cell;
  const cy = mazeY + (player.py + 0.5) * cell;
  const flicker = 1 + Math.sin(t * 7.3) * 0.02 + Math.sin(t * 13.7) * 0.014;
  const r = cell * 3.4 * flicker;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(cx, cy, cell * 0.2, cx, cy, r);
  g.addColorStop(0, 'rgba(255, 183, 92, 0.20)');
  g.addColorStop(0.55, 'rgba(255, 150, 64, 0.07)');
  g.addColorStop(1, 'rgba(255, 140, 60, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Rising "+100" score popups. */
function drawFloaters(ctx, state, layout) {
  const { cell, mazeX, mazeY } = layout;
  for (const f of state.floaters) {
    const a = Math.max(0, 1 - f.age / 1.1);
    ctx.globalAlpha = a;
    text(ctx, f.text, mazeX + (f.x + 0.5) * cell, mazeY + (f.y + 0.2 - f.age * 0.55) * cell, {
      size: Math.max(14, cell * 0.42), color: PALETTE.gold, align: 'center', weight: 800,
    });
  }
  ctx.globalAlpha = 1;
}

function drawHUD(ctx, state, layout) {
  const { W, hudH, margin } = layout;
  ctx.fillStyle = 'rgba(13, 15, 30, 0.88)';
  ctx.fillRect(0, 0, W, hudH);
  ctx.fillStyle = PALETTE.panelEdge;
  ctx.fillRect(0, hudH - 2, W, 2);

  text(ctx, '◆ EMBERMAZE', margin + 2, hudH / 2, { size: 21, color: PALETTE.amber, weight: 800, spacing: 2 });
  const stats = [
    ['TIME', formatTime(state.elapsed)],
    ['STEPS', String(state.steps)],
    ['PAR', String(state.par)],
    ['SHARDS', `${state.shardsTaken}/${state.shards.length}`],
    ['SCORE', String(state.score)],
  ];
  let x = margin + 215;
  for (const [label, value] of stats) {
    text(ctx, label, x, hudH / 2 - 13, { size: 11, color: PALETTE.inkDim, weight: 700, spacing: 2 });
    text(ctx, value, x, hudH / 2 + 13, { size: 22, color: PALETTE.ink, weight: 800 });
    x += label === 'SHARDS' ? 128 : 112;
  }
  text(ctx, state.difficulty.label.toUpperCase(), W - margin - 2, hudH / 2, {
    size: 15, color: PALETTE.teal, align: 'right', weight: 800, spacing: 2,
  });
}

function drawPanel(ctx, state, layout, t) {
  const { panelX, panelW, hudH, margin, H, map } = layout;
  const y0 = hudH + margin;
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, panelX, y0, panelW, H - y0 - margin, 14);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  text(ctx, 'MAP — fills as you explore', panelX + 18, y0 + 18, { size: 13, color: PALETTE.inkDim, weight: 700, spacing: 1 });
  drawMinimap(ctx, state, layout, t);

  const exploredPct = Math.round((state.exploredCount / (state.maze.cols * state.maze.rows)) * 100);
  let y = map.y + map.h + 26;
  text(ctx, `Explored  ${exploredPct}%`, panelX + 18, y, { size: 16, weight: 700 });
  // Progress bar.
  ctx.fillStyle = '#23264a';
  roundRect(ctx, panelX + 18, y + 14, panelW - 36, 10, 5);
  ctx.fill();
  const grad = ctx.createLinearGradient(panelX + 18, 0, panelX + panelW - 18, 0);
  grad.addColorStop(0, PALETTE.ember);
  grad.addColorStop(1, PALETTE.gold);
  ctx.fillStyle = grad;
  if (exploredPct > 0) {
    roundRect(ctx, panelX + 18, y + 14, Math.max(10, (panelW - 36) * exploredPct / 100), 10, 5);
    ctx.fill();
  }
  y += 52;

  // Compass toward the gate.
  const dx = state.exit.x - state.player.x;
  const dy = state.exit.y - state.player.y;
  const angle = Math.atan2(dy, dx);
  const dist = Math.abs(dx) + Math.abs(dy);
  ctx.save();
  ctx.translate(panelX + 34, y + 4);
  ctx.rotate(angle);
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(-8, -8);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-8, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  text(ctx, `Golden gate · ${dist} cells ${compassWord(dx, dy)}`, panelX + 58, y + 4, { size: 15, weight: 700, color: PALETTE.gold });
  y += 40;

  const lines = [
    ['Move', 'WASD / arrow keys'],
    ['Walk to', 'click a mapped cell'],
    ['Pause', 'P or Esc'],
    ['Restart', 'R  ·  New maze N'],
    ['Sound', 'M'],
  ];
  for (const [k, v] of lines) {
    text(ctx, k, panelX + 18, y, { size: 13.5, color: PALETTE.inkDim, weight: 700 });
    text(ctx, v, panelX + panelW - 18, y, { size: 13.5, align: 'right' });
    y += 23;
  }
  if (state.best) {
    y += 8;
    text(ctx, `Best ${state.difficulty.label}: ${formatTime(state.best.time)} · ${state.best.steps} steps`, panelX + 18, y, {
      size: 13.5, color: PALETTE.teal, weight: 700,
    });
  }
}

function compassWord(dx, dy) {
  if (dx === 0 && dy === 0) return '— here!';
  const ns = dy < 0 ? 'north' : dy > 0 ? 'south' : '';
  const ew = dx < 0 ? 'west' : dx > 0 ? 'east' : '';
  return [ns, ew].filter(Boolean).join('-') || 'here';
}

/** The minimap: explored corridors light up; the rest stays dark. */
function drawMinimap(ctx, state, layout, t) {
  const { map } = layout;
  const { maze, explored, player, exit, shards } = state;
  const { cols, rows, walls } = maze;
  const c = map.cell;

  ctx.fillStyle = '#0b0d1d';
  roundRect(ctx, map.x - 6, map.y - 6, map.w + 12, map.h + 12, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (!explored[i]) continue;
      ctx.fillStyle = '#3d4170';
      ctx.fillRect(map.x + x * c, map.y + y * c, c + 0.5, c + 0.5);
    }
  }
  // Walls of explored cells, as bright lines.
  ctx.strokeStyle = '#9aa1d6';
  ctx.lineWidth = Math.max(1.2, c * 0.14);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (!explored[i]) continue;
      const w = walls[i];
      const px = map.x + x * c;
      const py = map.y + y * c;
      if (w & WALL.N) { ctx.moveTo(px, py); ctx.lineTo(px + c, py); }
      if (w & WALL.W) { ctx.moveTo(px, py); ctx.lineTo(px, py + c); }
      if (y === rows - 1 && (w & WALL.S)) { ctx.moveTo(px, py + c); ctx.lineTo(px + c, py + c); }
      if (x === cols - 1 && (w & WALL.E)) { ctx.moveTo(px + c, py); ctx.lineTo(px + c, py + c); }
    }
  }
  ctx.stroke();

  // Seen shards.
  for (const s of shards) {
    if (s.taken || !explored[s.y * cols + s.x]) continue;
    ctx.fillStyle = PALETTE.ember;
    ctx.beginPath();
    ctx.arc(map.x + (s.x + 0.5) * c, map.y + (s.y + 0.5) * c, Math.max(2, c * 0.2), 0, Math.PI * 2);
    ctx.fill();
  }
  // Exit marker once explored.
  if (explored[exit.y * cols + exit.x]) {
    const ex = map.x + (exit.x + 0.5) * c;
    const ey = map.y + (exit.y + 0.5) * c;
    ctx.fillStyle = PALETTE.gold;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(Math.PI / 4);
    const s = Math.max(3.4, c * 0.34);
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.restore();
  }
  // Player dot with pulse ring.
  const px = map.x + (player.px + 0.5) * c;
  const py = map.y + (player.py + 0.5) * c;
  ctx.strokeStyle = 'rgba(46, 196, 182, 0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(4, c * 0.42) + Math.sin(t * 4) * 1.4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.teal;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(2.6, c * 0.26), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#eafffb';
  ctx.beginPath();
  ctx.arc(px, py, Math.max(1.2, c * 0.11), 0, Math.PI * 2);
  ctx.fill();
}

function drawButtons(ctx, state, layout) {
  for (const b of state.buttons) {
    const hover = state.hoverButton === b.id;
    const active = b.id === `diff:${state.difficulty.key}`;
    ctx.fillStyle = hover ? '#2b3060' : active ? '#262a52' : 'rgba(28, 31, 58, 0.95)';
    roundRect(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fill();
    ctx.strokeStyle = hover || active ? PALETTE.amber : PALETTE.panelEdge;
    ctx.lineWidth = hover || active ? 2 : 1.4;
    ctx.stroke();
    if (b.id.startsWith('diff:')) {
      const d = state.difficulties[b.id.slice(5)];
      text(ctx, d.label, b.x + 22, b.y + b.h / 2, { size: 20, weight: 800, color: PALETTE.ink });
      text(ctx, `${d.cols} × ${d.rows} maze · ${d.shards} ember shards`, b.x + b.w - 22, b.y + b.h / 2, {
        size: 15, align: 'right', color: PALETTE.inkDim,
      });
    } else {
      text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, { size: 15.5, align: 'center', weight: 700 });
    }
  }
}

function overlay(ctx, layout, alpha = 0.62) {
  ctx.fillStyle = `rgba(6, 7, 16, ${alpha})`;
  ctx.fillRect(0, 0, layout.W, layout.H);
}

function drawMenu(ctx, state, layout, t) {
  overlay(ctx, layout, 0.55);
  const { W, H } = layout;
  const cx = W / 2;
  // Title with ember glow.
  ctx.save();
  ctx.shadowColor = 'rgba(255, 122, 60, 0.65)';
  ctx.shadowBlur = 34 + Math.sin(t * 2.2) * 7;
  text(ctx, 'EMBERMAZE', cx, H * 0.2, { size: 86, color: '#ffd9a0', align: 'center', weight: 900, spacing: 6 });
  ctx.restore();
  text(ctx, 'THE LANTERN LABYRINTH', cx, H * 0.2 + 58, { size: 19, color: PALETTE.teal, align: 'center', weight: 700, spacing: 7 });
  text(ctx, 'Carry your lantern through the dark. Fill the map, gather ember shards,', cx, H * 0.2 + 102, {
    size: 17.5, color: PALETTE.ink, align: 'center', weight: 500,
  });
  text(ctx, 'and reach the golden gate — timed, counted, and scored.', cx, H * 0.2 + 128, {
    size: 17.5, color: PALETTE.ink, align: 'center', weight: 500,
  });
  text(ctx, 'CHOOSE YOUR LABYRINTH', cx, H * 0.52 - 30, { size: 13, color: PALETTE.inkDim, align: 'center', weight: 700, spacing: 3 });
  const helpY = H * 0.52 + 3 * 66 + 26;
  text(ctx, 'Move with WASD or arrow keys · click a mapped cell to walk there', cx, helpY, {
    size: 15.5, color: PALETTE.inkDim, align: 'center', weight: 500,
  });
  text(ctx, 'P pause · R restart · N new maze · M sound', cx, helpY + 26, {
    size: 15.5, color: PALETTE.inkDim, align: 'center', weight: 500,
  });
  if (state.best) {
    text(ctx, `Best ${state.difficulty.label} run: ${formatTime(state.best.time)} · ${state.best.steps} steps · ${state.best.score} pts`, cx, helpY + 58, {
      size: 15.5, color: PALETTE.teal, align: 'center', weight: 700,
    });
  }
}

function drawStar(ctx, cx, cy, r, filled) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.46;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = PALETTE.gold;
    ctx.shadowColor = 'rgba(255, 215, 94, 0.8)';
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;
  } else {
    ctx.strokeStyle = '#565b8c';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
}

function drawWin(ctx, state, layout, t) {
  overlay(ctx, layout, 0.58);
  const { W, H } = layout;
  const cx = W / 2;
  const stats = state.winStats;
  // Rising ember confetti.
  for (let i = 0; i < 70; i++) {
    const speed = 26 + hash(i * 3) * 46;
    const x = hash(i * 5 + 1) * W + Math.sin(t * 1.6 + i) * 18;
    const y = H - ((t * speed + hash(i * 7) * H) % (H + 40));
    ctx.globalAlpha = 0.35 + hash(i) * 0.55;
    ctx.fillStyle = i % 3 ? PALETTE.amber : PALETTE.gold;
    ctx.beginPath();
    ctx.arc(x, y, 1.6 + hash(i * 11) * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const pw = 560;
  const ph = 430;
  const px = cx - pw / 2;
  const py = H * 0.14;
  ctx.fillStyle = 'rgba(17, 19, 38, 0.96)';
  roundRect(ctx, px, py, pw, ph, 18);
  ctx.fill();
  ctx.strokeStyle = PALETTE.amber;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.save();
  ctx.shadowColor = 'rgba(255, 215, 94, 0.7)';
  ctx.shadowBlur = 26;
  text(ctx, 'YOU FOUND THE GATE!', cx, py + 58, { size: 40, color: '#ffe9a3', align: 'center', weight: 900, spacing: 2 });
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    drawStar(ctx, cx + (i - 1) * 74, py + 128, 30, i < stats.stars);
  }
  const rows = [
    ['Time', formatTime(stats.time)],
    ['Steps', `${stats.steps}  (par ${stats.par})`],
    ['Ember shards', `${stats.shards} / ${stats.shardsTotal}`],
    ['Map explored', `${stats.exploredPct}%`],
    ['Score', String(stats.score)],
  ];
  let y = py + 196;
  for (const [k, v] of rows) {
    text(ctx, k, px + 70, y, { size: 18, color: PALETTE.inkDim, weight: 600 });
    text(ctx, v, px + pw - 70, y, { size: 20, align: 'right', weight: 800 });
    y += 42;
  }
  if (stats.newBest) {
    text(ctx, '★ New best run!', cx, y + 6, { size: 17, color: PALETTE.teal, align: 'center', weight: 800 });
  }
}

function drawPause(ctx, state, layout) {
  overlay(ctx, layout, 0.55);
  const { W, H } = layout;
  text(ctx, 'PAUSED', W / 2, H * 0.42, { size: 54, color: PALETTE.ink, align: 'center', weight: 900, spacing: 8 });
  text(ctx, 'Press P or Esc to keep exploring', W / 2, H * 0.42 + 52, {
    size: 17, color: PALETTE.inkDim, align: 'center', weight: 500,
  });
  void state;
}
