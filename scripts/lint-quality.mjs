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
  'js/camera.js',
  'js/cloud-sync.js',
  'js/pos-csv-parser.js',
  'js/time-picker.js',
  'js/custom-select.js',
  'js/dashboard-boot.js',
  'js/sw-register.js',
  'js/theme-boot.js',
  'js/app-dashboard.js',
  'js/app-index.js',
  'gas/Code.gs',
];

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

  // 2. no-dupe-keys in API_OBJ, ADMIN_ONLY_ACTIONS, STAFF_ONLY_ACTIONS
  if (rel === 'js/cloud-sync.js') {
    for (const dictMarker of ['const API_OBJ = {', 'const ADMIN_ONLY_ACTIONS = {', 'const STAFF_ONLY_ACTIONS = {']) {
      const apiStart = lines.findIndex((l) => l.includes(dictMarker));
      if (apiStart >= 0) {
        const seenKeys = new Map();
        for (let i = apiStart + 1; i < lines.length; i++) {
          if (/^\s*\};/.test(lines[i])) break;
          if (dictMarker.indexOf('API_OBJ') >= 0) {
            const km = lines[i].match(/^\s{4}([A-Za-z0-9_$]+)\s*:/);
            if (km) {
              if (seenKeys.has(km[1])) {
                fail(rel, i + 1, 'no-dupe-keys', `Duplicate key '${km[1]}' in API_OBJ (first at line ${seenKeys.get(km[1])})`);
              } else {
                seenKeys.set(km[1], i + 1);
              }
            }
          } else {
            for (const m of lines[i].matchAll(/([A-Za-z0-9_]+)\s*:/g)) {
              if (seenKeys.has(m[1])) {
                fail(rel, i + 1, 'no-dupe-keys', `Duplicate action key '${m[1]}' in ${dictMarker}`);
              } else {
                seenKeys.set(m[1], i + 1);
              }
            }
          }
        }
      }
    }
  }

  // 2b. Guard against known undefined identifier regressions (todayISO, STORE_KEY in cloud-sync, syncInventorySheet_)
  if (rel === 'js/app-dashboard.js') {
    lines.forEach((ln, idx) => {
      if (/(?<![.\w])todayISO\s*\(/.test(ln) && !/function\s+todayISO/.test(ln) && !/^\s*\/\//.test(ln)) {
        fail(rel, idx + 1, 'no-undef', `Undefined helper 'todayISO()' — use getTodayISO()`);
      }
    });
  }
  if (rel === 'js/cloud-sync.js' && !/\b(?:const|let|var)\s+STORE_KEY\b/.test(txt)) {
    lines.forEach((ln, idx) => {
      if (/\bSTORE_KEY\b/.test(ln) && !/^\s*\/\//.test(ln)) {
        fail(rel, idx + 1, 'no-undef', `STORE_KEY referenced without declaration in js/cloud-sync.js`);
      }
    });
  }
  if (rel === 'gas/Code.gs') {
    lines.forEach((ln, idx) => {
      if (/\bsyncInventorySheet_\b/.test(ln) && !/function\s+syncInventorySheet_/.test(ln) && !/^\s*\/\//.test(ln)) {
        fail(rel, idx + 1, 'no-undef', `Undefined function 'syncInventorySheet_' — use syncInventoryToSheetV97_()`);
      }
    });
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

if (errors > 0) {
  console.error(`\nQuality lint failed with ${errors} error(s).`);
  process.exit(1);
}
console.log(`✓ Quality lint OK (${JS_FILES.length} files checked: no-redeclare, no-dupe-keys, no-native-dialog, no-utc-date-slice)`);
