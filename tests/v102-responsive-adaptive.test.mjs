import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();

function loadSharedUi() {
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
    parseInt
  };
  sbx.window = sbx;
  sbx.globalThis = sbx;
  vm.runInNewContext(code, sbx, { filename: 'js/shared-ui.js' });
  return sbx.CoffeeShared;
}

test('v100.2.0 Unit: detectDeviceEnvironment classifies iOS, Android, iPadOS, Desktop, and locks Telegram Mini App to phone', () => {
  const shared = loadSharedUi();
  assert.equal(typeof shared.detectDeviceEnvironment, 'function');
  assert.equal(typeof shared.initResponsiveEnv, 'function');

  // 1. iOS phone browser
  const iosPhone = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
    maxTouchPoints: 5,
    width: 390,
    coarsePointer: true
  });
  assert.deepEqual({ ...iosPhone }, { isTelegramMiniApp: false, os: 'ios', isTouch: true, isPwa: false, viewport: 'phone' });

  // 2. Android tablet browser (800px)
  const androidTab = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel Tablet)',
    maxTouchPoints: 5,
    width: 800,
    coarsePointer: true
  });
  assert.deepEqual({ ...androidTab }, { isTelegramMiniApp: false, os: 'android', isTouch: true, isPwa: false, viewport: 'tablet' });

  // 3. Desktop PC browser (1440px, non-touch)
  const pc = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0',
    maxTouchPoints: 0,
    width: 1440,
    coarsePointer: false
  });
  assert.deepEqual({ ...pc }, { isTelegramMiniApp: false, os: 'desktop', isTouch: false, isPwa: false, viewport: 'desktop' });

  // 4. iPadOS desktop-UA (Macintosh + maxTouchPoints: 5, 1024px)
  const ipadOs = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
    maxTouchPoints: 5,
    width: 1024,
    coarsePointer: true
  });
  assert.deepEqual({ ...ipadOs }, { isTelegramMiniApp: false, os: 'ios', isTouch: true, isPwa: false, viewport: 'desktop' });

  // 5. Telegram Mini App opened in Telegram Desktop at 1920px -> strictly phone viewport
  const tgDesktop = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    maxTouchPoints: 0,
    width: 1920,
    tgWebApp: { initData: 'user=%7B%22id%22%3A1%7D', platform: 'tdesktop' }
  });
  assert.equal(tgDesktop.isTelegramMiniApp, true);
  assert.equal(tgDesktop.viewport, 'phone');

  // 6. Telegram Mini App early URL hash detection before SDK loads (1280px)
  const tgHash = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (X11; Linux x86_64)',
    width: 1280,
    hash: '#tgWebAppData=query_id%3DAA&tgWebAppPlatform=weba'
  });
  assert.equal(tgHash.isTelegramMiniApp, true);
  assert.equal(tgHash.viewport, 'phone');

  // 7. Telegram Mini App detected via sessionStorage.__telegram__initParams (900px)
  const tgSess = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',
    maxTouchPoints: 5,
    width: 900,
    tgSessionParams: '{"tgWebAppData":"auth_date=123"}'
  });
  assert.equal(tgSess.isTelegramMiniApp, true);
  assert.equal(tgSess.os, 'ios');
  assert.equal(tgSess.viewport, 'phone');
});

test('v100.2.0 Static Checks: adaptive HTML/JS hooks and strict CSS cascade (desktop >=1024px vs TG phone-only)', () => {
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const indexJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'm3-soft.css'), 'utf8');

  assert.ok(!/<header[^>]*terminal-topbar[^>]*max-width:\s*460px/i.test(indexHtml), 'index.html .terminal-topbar must not hardcode inline max-width:460px');
  assert.ok(dashJs.includes("document.body.classList.toggle('dash-locked', !adminUnlocked)"), 'app-dashboard.js must toggle dash-locked');
  assert.ok(indexJs.includes("document.body.classList.toggle('term-locked', !authed)"), 'app-index.js must toggle term-locked');
  assert.ok(indexJs.includes('--term-topbar-h'), 'app-index.js must sync --term-topbar-h');

  const desktopIdx = css.indexOf('html:not(.is-tg-webapp) body:not(.dash-locked) .nav-drawer');
  const termRailIdx = css.indexOf('html:not(.is-tg-webapp) body:not(.term-locked) .bnav');
  const tgOverrideIdx = css.lastIndexOf('html.is-tg-webapp .topbar');
  assert.ok(desktopIdx > 0, 'm3-soft.css must define persistent desktop sidebar for Dashboard');
  assert.ok(termRailIdx > 0, 'm3-soft.css must define desktop left rail for Terminal');
  assert.ok(tgOverrideIdx > desktopIdx && tgOverrideIdx > termRailIdx, 'Strict html.is-tg-webapp phone-only overrides must come AFTER desktop rules in CSS cascade');
  assert.ok(css.includes('html.os-ios input'), 'm3-soft.css must include 16px iOS anti-zoom rule');
  assert.ok(css.includes('html.os-android body'), 'm3-soft.css must include Android overscroll rule');
});
