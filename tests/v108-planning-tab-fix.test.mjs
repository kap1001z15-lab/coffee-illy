import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('no bare todayISO() calls remain in js/*.js (must use getTodayISO)', () => {
  const jsDir = path.join(ROOT, 'js');
  for (const fn of fs.readdirSync(jsDir)) {
    if (!fn.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(jsDir, fn), 'utf8');
    const bare = src.match(/(?<![A-Za-z0-9_$.])todayISO\s*\(/g) || [];
    assert.equal(bare.length, 0, `Found bare todayISO() call in js/${fn}`);
  }
});

test('planning tab uses getTodayISO() and renders all shift/plan controls', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const start = src.indexOf("if (tab === 'planning') {");
  assert.ok(start > 0, 'planning tab branch must exist');
  const end = src.indexOf("if (tab === 'import') {", start);
  assert.ok(end > start, 'planning tab branch must terminate before import tab');
  const block = src.slice(start, end);

  assert.match(block, /getTodayISO\(\)/, 'planning tab must call getTodayISO()');
  assert.match(block, /id="btn-save-today-roster"/, 'must render save today roster button');
  assert.match(block, /id="btn-edit-week-plans"/, 'must render edit week plans button');
  assert.match(block, /class="ov-blk-sel"/, 'must render per-block assignee select');
  assert.match(block, /data-ep="\$\{i\}"/, 'must render per-day edit buttons');
  assert.match(block, /applyTabLayout\(root, 'planning'\)/, 'must apply tab layout for planning');
});

test('s-open-plans and team-open-schedule scroll to top after switching to planning tab', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  assert.match(
    src,
    /s-open-plans[\s\S]{0,120}tab = 'planning';\s*render\(\);\s*window\.scrollTo\(0,\s*0\);/,
    's-open-plans should scroll to top after opening planning tab'
  );
  assert.match(
    src,
    /team-open-schedule[\s\S]{0,120}tab = 'planning';\s*render\(\);\s*window\.scrollTo\(0,\s*0\);/,
    'team-open-schedule should scroll to top after opening planning tab'
  );
});
