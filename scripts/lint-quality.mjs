#!/usr/bin/env node
/**
 * Zero-dependency static code quality linter (Stage 10).
 * Checks: no-redeclare (duplicate function declarations), no-dupe-keys (in exports/objects),
 * no blocked native dialogs (window.prompt / alert / confirm) in app JS, and no UTC toISOString().slice(0,10) in frontend JS.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const JS_FILES = [
  'config.js',
  'config.example.js',
  'version.js',
  'sw.js',
  'js/shared-ui.js',
  'js/fluid-motion.js',
  'js/owner-redirect.js',
  'js/camera.js',
  'js/cloud-sync.js',
  'js/pos-csv-parser.js',
  'js/time-picker.js',
  'js/custom-select.js',
  'js/sw-register.js',
  'js/ai-advisor.js',
  'js/standards-002.js',
  'js/app-dashboard.js',
  'js/app-index.js',
  'gas/Code.gs',
];

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const PKG_VERSION = String(pkg.version || '').trim();

let errors = 0;

function fail(file, line, rule, msg) {
  console.error(`ERROR [${rule}] ${file}:${line} — ${msg}`);
  errors++;
}

for (const rel of JS_FILES) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) continue;
  const txt = fs.readFileSync(full, 'utf8');
  const lines = txt.split(/\r?\n/);

  // 1. no-redeclare for top-level / module-level function declarations at same indentation
  const fnDecls = new Map();
  lines.forEach((ln, idx) => {
    const m = ln.match(/^(\s{0,2})(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/);
    if (m) {
      const key = `${m[1].length}:${m[2]}`;
      if (fnDecls.has(key)) {
        fail(rel, idx + 1, 'no-redeclare', `Duplicate function declaration '${m[2]}' (first declared at line ${fnDecls.get(key)})`);
      } else {
        fnDecls.set(key, idx + 1);
      }
    }
  });

  // 2. no-dupe-keys in API_OBJ / single-level object literals with identical indentation
  if (rel === 'js/cloud-sync.js') {
    const apiStart = lines.findIndex((l) => l.includes('const API_OBJ = {'));
    if (apiStart >= 0) {
      const seenKeys = new Map();
      for (let i = apiStart + 1; i < lines.length; i++) {
        if (/^\s*\};/.test(lines[i])) break;
        const km = lines[i].match(/^\s{4}([A-Za-z0-9_$]+)\s*:/);
        if (km) {
          if (seenKeys.has(km[1])) {
            fail(rel, i + 1, 'no-dupe-keys', `Duplicate key '${km[1]}' in API_OBJ (first at line ${seenKeys.get(km[1])})`);
          } else {
            seenKeys.set(km[1], i + 1);
          }
        }
      }
    }
  }

  // 3. No native prompt/alert/confirm in frontend JS
  if (rel.startsWith('js/')) {
    lines.forEach((ln, idx) => {
      if (/(?<!\w)(?:window\.)?(?:prompt|alert|confirm)\s*\(/.test(ln) && !/^\s*\/\//.test(ln)) {
        fail(rel, idx + 1, 'no-native-dialog', `Native browser dialog found: ${ln.trim().slice(0, 80)}`);
      }
    });
  }

  // 4. No UTC toISOString().slice(0,10) in frontend JS
  if (rel.startsWith('js/')) {
    lines.forEach((ln, idx) => {
      if (/toISOString\(\)\.slice\(\s*0\s*,\s*10\s*\)/.test(ln)) {
        fail(rel, idx + 1, 'no-utc-date-slice', `Use formatLocalISO() instead of toISOString().slice(0, 10)`);
      }
    });
  }
}

// 5. Client <-> Server action parity check
{
  const cs = fs.readFileSync(path.join(ROOT, 'js/cloud-sync.js'), 'utf8');
  const gs = fs.readFileSync(path.join(ROOT, 'gas/Code.gs'), 'utf8');
  const srvActions = new Set();
  for (const m of gs.matchAll(/case\s+'([a-z0-9_]+)'\s*:/g)) srvActions.add(m[1]);
  for (const m of gs.matchAll(/action\s*===\s*'([a-z0-9_]+)'/g)) srvActions.add(m[1]);
  const csLines = cs.split(/\r?\n/);
  csLines.forEach((ln, idx) => {
    for (const m of ln.matchAll(/(?:gasPost|enqueueOp|gasGet)\(\s*'([a-z0-9_]+)'/g)) {
      if (!srvActions.has(m[1])) {
        fail('js/cloud-sync.js', idx + 1, 'action-parity', `Action '${m[1]}' has no handler in gas/Code.gs`);
      }
    }
  });
}

// 6. Local asset existence & version parity across HTML and sw.js
{
  for (const htmlRel of ['index.html', 'dashboard.html', 'owner.html']) {
    const fullHtml = path.join(ROOT, htmlRel);
    if (!fs.existsSync(fullHtml)) { fail(htmlRel, 1, 'asset-missing', `Missing ${htmlRel}`); continue; }
    const htmlTxt = fs.readFileSync(fullHtml, 'utf8');
    const htmlLines = htmlTxt.split(/\r?\n/);
    htmlLines.forEach((ln, idx) => {
      for (const m of ln.matchAll(/(?:src|href)="(?:\.\/)?([^":]+)"/g)) {
        const rawRef = m[1];
        if (!rawRef || rawRef.startsWith('#') || rawRef.startsWith('http') || rawRef.startsWith('data:')) continue;
        const [assetPath, qs] = rawRef.split('?');
        if (!assetPath) continue;
        if (!fs.existsSync(path.join(ROOT, assetPath))) {
          fail(htmlRel, idx + 1, 'asset-missing', `Referenced local asset '${assetPath}' does not exist`);
        }
        if (/\.(?:js|css)$/i.test(assetPath) && PKG_VERSION) {
          if (qs !== `v=${PKG_VERSION}`) {
            fail(htmlRel, idx + 1, 'version-parity', `Expected '?v=${PKG_VERSION}' on '${assetPath}', got '${rawRef}'`);
          }
        }
      }
    });
  }
  const swTxt = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const swVerMatch = swTxt.match(/const VERSION = '([^']+)';/);
  if (!swVerMatch || swVerMatch[1] !== PKG_VERSION) {
    fail('sw.js', 1, 'version-parity', `Expected const VERSION = '${PKG_VERSION}' in sw.js, got '${swVerMatch ? swVerMatch[1] : 'missing'}'`);
  }
  const swLines = swTxt.split(/\r?\n/);
  swLines.forEach((ln, idx) => {
    for (const m of ln.matchAll(/['"]\.\/([^'"?]+)(?:\?v=)?['"](?:\s*\+\s*VERSION)?/g)) {
      const assetPath = m[1];
      if (!assetPath || assetPath === 'sw.js') continue;
      if (!fs.existsSync(path.join(ROOT, assetPath))) {
        fail('sw.js', idx + 1, 'asset-missing', `SW asset '${assetPath}' does not exist`);
      }
      if (/\.(?:js|css)$/i.test(assetPath) && !ln.includes('?v=')) {
        fail('sw.js', idx + 1, 'version-parity', `Expected version query on SW precache '${assetPath}'`);
      }
    }
  });
}

if (errors > 0) {
  console.error(`\nQuality lint failed with ${errors} error(s).`);
  process.exit(1);
}
console.log(`✓ Quality lint OK (${JS_FILES.length} files + action parity + HTML/SW assets v${PKG_VERSION})`);
