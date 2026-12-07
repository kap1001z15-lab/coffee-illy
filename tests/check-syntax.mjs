import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const jsFiles = [
  'env.js',
  'config.js',
  'config.example.js',
  'version.js',
  'sw.js',
  'gas/Code.gs',
  'js/camera.js',
  'js/cloud-sync.js',
  'js/pos-csv-parser.js',
  'js/time-picker.js',
  'js/custom-select.js',
  'js/dashboard-boot.js',
  'js/sw-register.js',
  'js/theme-boot.js',
  'js/owner-redirect.js',
  'js/app-dashboard.js',
  'js/app-index.js'
];

for (const rel of jsFiles) {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  new vm.Script(src, { filename: rel });
  console.log('✓ JS syntax OK:', rel);
}

for (const htmlRel of ['index.html', 'dashboard.html', 'owner.html']) {
  const html = fs.readFileSync(path.join(root, htmlRel), 'utf8');
  const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
  if ((htmlRel === 'index.html' || htmlRel === 'dashboard.html') && blocks.length > 0) {
    throw new Error(`P1-8 CSP violation: found ${blocks.length} inline <script> block(s) in ${htmlRel}`);
  }
  blocks.forEach((m, idx) => {
    new vm.Script(m[1], { filename: `${htmlRel}#inline-${idx}` });
  });
  console.log(`✓ HTML inline scripts OK: ${htmlRel} (${blocks.length} blocks)`);
}
