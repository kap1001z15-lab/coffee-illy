import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CoffeeFluid = require(path.join(ROOT, 'js', 'fluid-motion.js'));
const CoffeeShared = require(path.join(ROOT, 'js', 'shared-ui.js'));

test('CoffeeFluid.project computes WWDC flick deceleration distance accurately', () => {
  // (1000 / 1000) * 0.998 / (1 - 0.998) = 499 px
  const dist = CoffeeFluid.project(1000, 0.998);
  assert.ok(Math.abs(dist - 499) < 0.01, `Expected ~499, got ${dist}`);
  assert.equal(CoffeeFluid.project(0, 0.998), 0);
  assert.equal(CoffeeFluid.project(NaN, 0.998), 0);
});

test('CoffeeFluid.springStep converges cleanly for critical (1.0) and underdamped (0.82) springs', () => {
  let s1 = { value: 0, velocity: 0 };
  for (let i = 0; i < 60; i++) s1 = CoffeeFluid.springStep(s1, 100, { response: 0.34, damping: 1.0 }, 0.016);
  assert.ok(Math.abs(s1.value - 100) < 0.5, `Critical spring should settle near 100, got ${s1.value}`);

  let s2 = { value: 0, velocity: 500 };
  for (let i = 0; i < 90; i++) s2 = CoffeeFluid.springStep(s2, 100, { response: 0.32, damping: 0.82 }, 0.016);
  assert.ok(Math.abs(s2.value - 100) < 0.5, `Underdamped spring should settle near 100, got ${s2.value}`);
});

test('CoffeeFluid.createVelocityTracker measures px/s over recent samples', () => {
  const tr = CoffeeFluid.createVelocityTracker();
  tr.add(0, 100);
  tr.add(50, 150);
  tr.add(120, 200);
  const v = tr.getVelocity();
  assert.ok(v > 1000 && v < 1500, `Expected ~1200 px/s, got ${v}`);
});

test('CoffeeShared.showToast supports Undo action button while remaining backward-compatible', () => {
  let undone = false;
  const createdChildren = [];
  const toastEl = {
    id: 'toast',
    className: 'toast',
    style: {},
    children: createdChildren,
    classList: {
      add: () => {},
      remove: () => {}
    },
    setAttribute: () => {},
    appendChild: (c) => { createdChildren.push(c); },
    set innerHTML(_v) { createdChildren.length = 0; }
  };
  const prevDoc = globalThis.document;
  globalThis.document = {
    getElementById: (id) => (id === 'toast' ? toastEl : null),
    querySelector: () => toastEl,
    createElement: (tag) => ({
      tagName: tag.toUpperCase(),
      className: '',
      style: {},
      textContent: '',
      onclick: null
    })
  };
  try {
    CoffeeShared.showToast('Удалён расход «Молоко»', {
      actionLabel: 'Отменить',
      ms: 5200,
      onAction: () => { undone = true; }
    });
    const undoBtn = createdChildren.find((c) => c.className === 'toast-undo-btn');
    assert.ok(undoBtn, 'Undo button must be rendered inside toast');
    assert.equal(undoBtn.textContent, 'Отменить');
    undoBtn.onclick();
    assert.equal(undone, true, 'Clicking Undo button must invoke onAction');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Apple Design Craft CSS & HTML/JS wiring contracts', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'm3-soft.css'), 'utf8');
  const dashHtml = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
  const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');

  assert.match(css, /--r-sheet:\s*24px/);
  assert.match(css, /--r-card:\s*18px/);
  assert.match(css, /--r-inner:\s*12px/);
  assert.match(css, /font-variant-numeric:\s*tabular-nums/);
  assert.match(css, /\.apple-status-dot/);
  assert.match(css, /\.bnav-fluid-pill/);
  assert.match(css, /\.toast-undo-btn/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);

  assert.match(dashHtml, /js\/fluid-motion\.js\?v=/);
  assert.match(idxHtml, /js\/fluid-motion\.js\?v=/);
  assert.match(sw, /js\/fluid-motion\.js\?v=/);

  assert.equal(/border-left:\s*4px\s+solid/.test(dashJs), false, 'app-dashboard.js must not use AI-slop 4px left stripes');
  assert.match(dashJs, /CoffeeFluid\.bindFluidSheet/);
  assert.match(dashJs, /CoffeeFluid\.bindFluidDrawer/);
  assert.match(idxJs, /CoffeeFluid\.syncFluidTabbar/);
  assert.match(idxJs, /CoffeeFluid\.bindFluidSheet/);
});
