#!/usr/bin/env node
/**
 * Single Source of Truth version stamper (P2-6).
 * Reads package.json.version and propagates it to all runtime, SW, GAS, and doc files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = String(pkg.version || '').trim();
if (!/^\d+\.\d+\.\d+$/.test(VERSION)) {
  console.error('Invalid semver in package.json:', VERSION);
  process.exit(1);
}
const BUILD_DATE = new Date().toISOString().slice(0, 10);

function updateFile(relPath, replacer) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return false;
  const orig = fs.readFileSync(full, 'utf8');
  const next = replacer(orig);
  if (next !== orig) {
    fs.writeFileSync(full, next, 'utf8');
    console.log(`stamped ${relPath} -> ${VERSION}`);
    return true;
  }
  return false;
}

// 1. version.js
updateFile('version.js', (s) =>
  s
    .replace(/v\d+\.\d+\.\d+/g, `v${VERSION}`)
    .replace(/APP_VERSION:\s*'[^']+'/g, `APP_VERSION: '${VERSION}'`)
    .replace(/(?:COFFEE_BUILD_DATE\s*=\s*|BUILD_DATE:\s*)'[^']+'/g, (m) => m.replace(/'[^']+'/, `'${BUILD_DATE}'`))
);

// 2. sw.js
updateFile('sw.js', (s) =>
  s
    .replace(/Service Worker v\d+\.\d+\.\d+/g, `Service Worker v${VERSION}`)
    .replace(/const VERSION = '[^']+';/g, `const VERSION = '${VERSION}';`)
    .replace(/\?v=\d+\.\d+\.\d+/g, `?v=${VERSION}`)
);

// 3. gas/Code.gs
updateFile('gas/Code.gs', (s) =>
  s
    .replace(/(var SERVER_VERSION\s*=\s*')v\d+\.\d+\.\d+(';)/g, `$1v${VERSION}$2`)
    .replace(/(\* Coffee Illy ERP & Checklist — Backend )v\d+\.\d+\.\d+/g, `$1v${VERSION}`)
);

// 4. HTML, CSS & JS version query strings / display badges
for (const rel of [
  'index.html', 'dashboard.html', 'owner.html',
  'config.js', 'config.example.js',
  'js/shared-ui.js', 'js/fluid-motion.js', 'js/standards-002.js', 'js/app-index.js', 'js/ai-advisor.js', 'js/app-dashboard.js',
  'js/cloud-sync.js', 'js/sw-register.js', 'js/camera.js',
  'js/pos-csv-parser.js', 'js/custom-select.js', 'js/time-picker.js',
  'js/owner-redirect.js', 'css/m3-soft.css'
]) {
  updateFile(rel, (s) =>
    s
      .replace(/v=\d+\.\d+\.\d+/g, `v=${VERSION}`)
      .replace(/\bv(?:99|100|101)\.\d+\.\d+/g, `v${VERSION}`)
      .replace(/APP_VERSION\s*=\s*'(?:99|100|101)\.\d+\.\d+'/g, `APP_VERSION = '${VERSION}'`)
  );
}

// 5. Docs
for (const rel of ['gas/DEPLOY_GAS.md', 'DEPLOY_GAS.md', 'README.md', 'SECURITY.md', 'HUMAN_CHECKLIST.md', '.env.example']) {
  updateFile(rel, (s) => s.replace(/\bv(?:99|100|101)\.\d+\.\d+/g, `v${VERSION}`));
}

console.log(`Version stamping complete: v${VERSION} (${BUILD_DATE})`);
