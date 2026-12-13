// build-index.mjs — regenerate game/index.html from the modules in src/.
//
// Why: ES modules loaded from file:// are blocked by Chrome's CORS policy,
// so a multi-file game only plays when served over http. Inlining every
// module into one self-contained index.html makes the game open and play
// straight from disk, still with zero network requests. src/ stays the
// readable source; run `node tools/build-index.mjs` after editing it.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const ORDER = ['maze.js', 'audio.js', 'render.js', 'shots.js', 'main.js'];

const sections = ORDER.map((name) => {
  const code = readFileSync(join(root, 'src', name), 'utf8')
    .split('\n')
    .filter((line) => !line.startsWith('import '))
    .map((line) => line.replace(/^export /, ''))
    .join('\n')
    .trim();
  return `// ============================== src/${name} ==============================\n\n${code}`;
});

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Embermaze — The Lantern Labyrinth</title>
<meta name="description" content="Embermaze: carry your lantern through a procedural stone labyrinth. Fill the map, gather ember shards, and reach the golden gate — timed, counted, and scored. Plays offline from static files.">
<style>
  html, body {
    margin: 0;
    height: 100%;
    overflow: hidden;
    background: #0a0c18;
    font-family: "Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif;
  }
  #game {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  /* Read aloud, never shown: the status line screen readers announce. */
  #status {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
</head>
<body>
<canvas id="game" aria-label="Embermaze: explore the lantern labyrinth with WASD or arrow keys, or click a mapped cell to walk there. Reach the golden gate."></canvas>
<p id="status" role="status" aria-live="polite"></p>
<noscript><p style="color:#f2ead8;padding:2rem">Embermaze needs JavaScript enabled to play.</p></noscript>
<script type="module">
'use strict';

// Embermaze — one self-contained file: no libraries, no assets, no network
// requests. Generated from the readable modules in ../src by
// tools/build-index.mjs; edit those, then rebuild.

${sections.join('\n\n')}
</script>
</body>
</html>
`;

writeFileSync(join(root, 'game', 'index.html'), html);
console.log(`game/index.html written (${html.length} bytes)`);
