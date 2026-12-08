import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();

function loadSharedUiWithEnv(extraGlobals = {}) {
  const code = fs.readFileSync(path.join(ROOT, 'js', 'shared-ui.js'), 'utf8');
  const sbx = {
    window: {},
    Date,
    Intl,
    Math,
    Number,
    String,
    Array,
    Object,
    RegExp,
    Boolean,
    parseInt,
    ...extraGlobals
  };
  sbx.window = sbx;
  sbx.globalThis = sbx;
  vm.runInNewContext(code, sbx, { filename: 'js/shared-ui.js' });
  return sbx.CoffeeShared;
}

test('v100.3.0 CSS: Unified Apple iOS 26 Liquid Glass system across light/dark, circular PIN, floating bnav & TG cascade', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'm3-soft.css'), 'utf8');

  assert.ok(css.includes('--lg-glass-card:'), 'Missing --lg-glass-card token');
  assert.ok(css.includes('--lg-glass-chrome:'), 'Missing --lg-glass-chrome token');
  assert.ok(css.includes('--lg-glass-sheet:'), 'Missing --lg-glass-sheet token');
  assert.ok(css.includes('--ios-spring:'), 'Missing --ios-spring timing curve');
  assert.ok(css.includes('-webkit-backdrop-filter:'), 'Missing Safari -webkit-backdrop-filter prefix');
  assert.ok(css.includes('backdrop-filter:'), 'Missing standard backdrop-filter');
  assert.ok(css.includes('prefers-reduced-transparency: reduce'), 'Missing prefers-reduced-transparency fallback');
  assert.ok(css.includes('border-radius: 50% !important;') && css.includes('.pin-key'), 'Missing circular iPhone PIN key styling');
  assert.ok(css.includes('.modal-card::before'), 'Missing iOS bottom-sheet grabber indicator');

  // Cascade safety: Telegram Mini App overrides must stay AFTER desktop >=1024px rules
  const desktopIdx = css.indexOf('html:not(.is-tg-webapp) body:not(.dash-locked) .nav-drawer');
  const termRailIdx = css.indexOf('html:not(.is-tg-webapp) body:not(.term-locked) .bnav');
  const tgBnavIdx = css.lastIndexOf('html.is-tg-webapp .bnav');
  assert.ok(desktopIdx > 0 && termRailIdx > 0, 'Desktop sidebar/rail rules missing');
  assert.ok(tgBnavIdx > desktopIdx && tgBnavIdx > termRailIdx, 'Telegram Mini App floating .bnav must follow desktop rules in CSS cascade');
});

test('v100.3.0 HTML: index.html and dashboard.html share Apple-first SF Pro font stack', () => {
  for (const file of ['index.html', 'dashboard.html']) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(html.includes("-apple-system, BlinkMacSystemFont, 'SF Pro Text'"), `${file} missing unified Apple SF Pro Text stack`);
    assert.ok(html.includes("-apple-system, BlinkMacSystemFont, 'SF Pro Display'"), `${file} missing unified Apple SF Pro Display stack`);
  }
});

test('v100.3.0 Unit: CoffeeShared.haptic triggers Telegram HapticFeedback, falls back to navigator.vibrate, and is safe without APIs', () => {
  const calls = [];
  const sharedTg = loadSharedUiWithEnv({
    Telegram: {
      WebApp: {
        HapticFeedback: {
          impactOccurred: (t) => calls.push(['impact', t]),
          selectionChanged: () => calls.push(['select']),
          notificationOccurred: (t) => calls.push(['notify', t])
        }
      }
    }
  });
  assert.equal(typeof sharedTg.haptic, 'function');
  assert.equal(sharedTg.haptic('light'), true);
  assert.equal(sharedTg.haptic('select'), true);
  assert.equal(sharedTg.haptic('success'), true);
  assert.deepEqual(calls, [['impact', 'light'], ['select'], ['notify', 'success']]);

  let vibrated = 0;
  const sharedVib = loadSharedUiWithEnv({
    navigator: {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
      maxTouchPoints: 5,
      vibrate: (ms) => { vibrated = ms; }
    }
  });
  assert.equal(sharedVib.haptic('medium'), true);
  assert.equal(vibrated, 12);

  const sharedNoop = loadSharedUiWithEnv({});
  assert.equal(sharedNoop.haptic('light'), false);
});
