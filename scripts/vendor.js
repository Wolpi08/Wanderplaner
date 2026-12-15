// Kopiert Browser-Bibliotheken in den Renderer-Ordner (kein Bundler nötig).
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'src/renderer/vendor');
mkdirSync(out, { recursive: true });
const files = [
  ['node_modules/maplibre-gl/dist/maplibre-gl.js', 'maplibre-gl.js'],
  ['node_modules/maplibre-gl/dist/maplibre-gl.css', 'maplibre-gl.css'],
  ['node_modules/maplibre-gl/LICENSE.txt', 'maplibre-LICENSE.txt'],
  ['node_modules/suncalc/suncalc.js', 'suncalc.js'],
];
for (const [src, dst] of files) copyFileSync(join(root, src), join(out, dst));
console.log('Vendor-Dateien kopiert nach', out);
