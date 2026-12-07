import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('UI/UX Wave 1 (P0): No fake prefilled cash defaults, CSV draft preserved on manual check, offline clientMediaRef & refund rows preserved', async () => {
  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const csSrc = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');

  // 1. No fake prefilled cash numbers in terminal
  assert.ok(!idxJs.includes('value="1500"') && !idxJs.includes('value="950"') && !idxJs.includes('value="72"'), 'Cash inputs must not prefill fake sample numbers');

  // 2. #csv-modal-fill must NOT discard cashDraft.parsedBatch
  const fillIdx = idxJs.indexOf("document.getElementById('csv-modal-fill').onclick");
  assert.ok(fillIdx > 0);
  const fillSnippet = idxJs.slice(fillIdx, fillIdx + 180);
  assert.ok(!fillSnippet.includes('= null'), 'csv-modal-fill must preserve attached parsedBatch');

  // 3. Persistent stepPhotos & cashDraft + existing preview/dataUri check in #b-is
  assert.ok(idxJs.includes('STEP_PHOTOS_KEY') && idxJs.includes('CASH_DRAFT_KEY'), 'Terminal must persist stepPhotos and cashDraft across reloads/tabs');
  assert.ok(idxJs.includes('existingPh.url || existingPh.dataUri || existingPh.preview'), 'Incident modal must detect offline step photo previews');

  // 4. uploadPhotoToDrive chains clientMediaRef & mergeServerIntoState keeps Option A refund rows (qty < 0) and translates review
  const upFnStart = csSrc.indexOf('async function uploadPhotoToDrive');
  assert.ok(csSrc.slice(upFnStart, upFnStart + 350).includes('clientMediaRef'), 'uploadPhotoToDrive must include clientMediaRef in payload');
  assert.ok(!csSrc.includes('x.qty > 0'), 'salesLog merge must not filter out negative Option A refund rows');
  assert.ok(csSrc.includes("kLow === 'review' ? 'На проверку'"), 'salesLog merge must localize review kind');

  // 5. Fractional warehouse units (kg/l) supported in warehouse modals
  assert.ok(dashJs.includes('id="wh-st" type="number" min="0" step="any"'), 'Warehouse item modal must allow decimal stock via step="any"');
  assert.ok(dashJs.includes('id="wm-qty" type="number" min="0.001" step="any"'), 'Warehouse move modal must allow decimal moves via step="any"');
  assert.ok(dashJs.includes('roundQty3'), 'Warehouse modals must preserve 3 decimals instead of Math.round');
});

test('UI/UX Wave 2 (P1): CustomSelect .open + keyboard nav, Escape overlay stack, incremental search, checklist back/dots, PIN keyboard, Camera crop/bitrate, Print & Unified CSV', () => {
  const cselSrc = fs.readFileSync(path.join(ROOT, 'js', 'custom-select.js'), 'utf8');
  const tpSrc = fs.readFileSync(path.join(ROOT, 'js', 'time-picker.js'), 'utf8');
  const camSrc = fs.readFileSync(path.join(ROOT, 'js', 'camera.js'), 'utf8');
  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  // CustomSelect adds .open so ArrowUp/Down/Home/End/Enter query works, and stops Escape propagation
  assert.ok(cselSrc.includes("overlay.className = 'm3-sel-overlay open'"), 'openSheet must set .open class on .m3-sel-overlay');
  assert.ok(cselSrc.includes('stopImmediatePropagation'), 'custom-select must stop Escape propagation to underlying modals');
  assert.ok(tpSrc.includes('stopImmediatePropagation'), 'time-picker must stop Escape propagation to underlying modals');

  // Overlay stack guard & focus restore
  assert.ok(idxJs.includes('hasTopOverlay()') && idxJs.includes('_lastModalFocus'), 'Terminal modal must respect top overlays and restore focus');
  assert.ok(dashJs.includes('hasTopOverlay()') && dashJs.includes('_lastModalFocus'), 'Dashboard modal must respect top overlays and restore focus');

  // Dead #kb-done-btn removed and enterkeyhint="next" supported
  assert.ok(!idxJs.includes('kb-done-btn') && !idxHtml.includes('.kb-done-bar'), 'Dead kb-done-bar / #kb-done-btn must be removed');
  assert.ok(idxJs.includes("hint === 'next'"), 'Enter key must advance focus when enterkeyhint="next"');

  // Checklist prev/jump & PIN physical keyboard & incremental search
  assert.ok(idxJs.includes('id="b-prev"') && idxJs.includes('data-jump-step'), 'Checklist card must include Back button and step pills');
  assert.ok(idxJs.includes("e.key === 'Backspace'") && idxJs.includes('tryLogin()'), 'PIN screen must support physical keyboard input');
  assert.ok(idxJs.includes('updateTtkResultsView') && !idxJs.slice(idxJs.indexOf('tq.oninput'), idxJs.indexOf('tq.oninput') + 180).includes('render();'), 'TTK search must update results container without recreating #tq');
  assert.ok(dashJs.includes('updateSalesResultsOnly') && dashJs.includes('updateWhResultsOnly'), 'Dashboard Sales and Warehouse searches must update incrementally');

  // Camera WYSIWYG crop, video bitrate cap, muted hint, Safari mp4 fallback
  assert.ok(camSrc.includes('videoEl.clientWidth') && camSrc.includes('videoBitsPerSecond: 1500000'), 'Camera must align photo crop to viewfinder and cap video bitrate');
  assert.ok(camSrc.includes('data-cam="mutedhint"') && camSrc.includes("isTypeSupported('video/mp4')"), 'Camera must show muted video notice and support MP4 Safari fallback');

  // Unified CSV import + Print modal support + Honest foodCost error handling + Block keyboard arrows
  assert.ok(dashJs.includes('function openUnifiedCsvImportModal') && !dashJs.includes('id="csv-imp-preview"'), 'Dashboard must use single unified POS CSV import modal');
  assert.ok(dashJs.includes("printing-modal") && dashJs.includes('saveFoodCostMetaChecked'), 'Dashboard must toggle printing-modal class and handle saveFoodCostMeta errors');
  assert.ok(dashJs.includes('data-blk-up') && dashJs.includes('data-blk-dn'), 'Checklist blocks must have keyboard-accessible up/down buttons');
});

test('UI/UX Design System: Apple Liquid Glass restored, Unified System Default Theme (auto) with theme-boot.js, Print CSS & WCAG contrast', () => {
  const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const dashHtml = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
  const ownerHtml = fs.readFileSync(path.join(ROOT, 'owner.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'm3-soft.css'), 'utf8');
  const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const bootJs = fs.readFileSync(path.join(ROOT, 'js', 'theme-boot.js'), 'utf8');

  // Unified system default theme across all entry HTMLs + theme-boot.js pre-cached in SW
  for (const [name, html] of [['index.html', idxHtml], ['dashboard.html', dashHtml], ['owner.html', ownerHtml]]) {
    assert.ok(html.includes('data-theme="auto"'), `${name} must default to data-theme="auto"`);
    assert.ok(html.includes('js/theme-boot.js'), `${name} must load theme-boot.js in <head>`);
    assert.ok(html.includes('prefers-color-scheme: dark'), `${name} must define system dark fallback CSS`);
    assert.ok(!html.includes('>#171311') && !html.includes('background:#171311'), `${name} must not hardcode dark #171311 flash`);
  }
  assert.ok(swJs.includes("'./js/theme-boot.js'"), 'sw.js must precache theme-boot.js');
  assert.ok(bootJs.includes('coffee_illy_v90_theme') && bootJs.includes('prefers-color-scheme: dark'), 'theme-boot.js must resolve system/saved theme cleanly');

  // A11y HTML attributes
  for (const [name, html] of [['index.html', idxHtml], ['dashboard.html', dashHtml]]) {
    assert.ok(html.includes('id="modal-close" aria-label="Закрыть окно"'), `${name} modal close button needs aria-label`);
    assert.ok(html.includes('<button type="button" class="live-pill is-online" id="hdr-sync-pill"'), `${name} #hdr-sync-pill must be native button`);
    assert.ok(!html.includes('>🌓</button>'), `${name} theme button must render crisp SVG instead of raw emoji flash`);
  }

  // Liquid Glass cards, @media print, .btn-sm, .empty-note, no low-opacity AA text dimming on nav/date pills
  assert.ok(css.includes('--lg-card-bg') && css.includes('background: var(--lg-card-bg);'), 'm3-soft.css must restore Liquid Glass card surfaces');
  assert.ok(!css.includes('background: var(--unslop-surface);'), 'Opaque Unslop card background override must be removed in favor of Liquid Glass');
  assert.ok(css.includes('@media print') && css.includes('printing-modal'), 'm3-soft.css must style @media print without modal clipping');
  assert.ok(css.includes('.btn-sm {') && css.includes('.empty-note {'), 'm3-soft.css must style .btn-sm on desktop and .empty-note');
  const adminNavBlock = css.match(/\.admin-nav button\s*\{[^}]*\}/)?.[0] || '';
  const datePillBlock = css.match(/\.date-pill\s*\{[^}]*\}/)?.[0] || '';
  const bnavBtnBlock = css.match(/\.bnav button\s*\{[^}]*\}/)?.[0] || '';
  assert.ok(!/opacity:\s*0\./.test(adminNavBlock + datePillBlock + bnavBtnBlock), 'Nav and date pills must not dim text below WCAG AA contrast via opacity < 1');

  // Runtime VM test: theme-boot.js resolves auto (system dark vs light) & saved preference cleanly
  for (const [saved, sysDark, tgScheme, expected] of [
    ['', true, '', 'dark'],
    ['', false, '', 'light'],
    ['auto', false, 'dark', 'dark'],
    ['light', true, 'dark', 'light'],
  ]) {
    let appliedAttr = '';
    const ctx = {
      localStorage: { getItem: () => saved || null },
      window: {
        Telegram: tgScheme ? { WebApp: { colorScheme: tgScheme } } : undefined,
        matchMedia: () => ({ matches: sysDark })
      },
      document: { documentElement: { setAttribute: (_k, v) => { appliedAttr = v; } } }
    };
    vm.createContext(ctx);
    vm.runInContext(bootJs, ctx);
    assert.equal(appliedAttr, expected, `theme-boot resolved mismatch for saved=${saved}, sysDark=${sysDark}, tg=${tgScheme}`);
  }

  // Runtime VM test: cloud-sync mergeServerIntoState keeps negative refund rows and translates review -> На проверку
  const csSrc = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const csCtx = {
    window: { COFFEE_CONFIG: {} },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    navigator: { onLine: true },
    Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map, Promise, setTimeout, clearTimeout, encodeURIComponent,
    module: { exports: {} }
  };
  vm.createContext(csCtx);
  vm.runInContext(csSrc, csCtx);
  const st = { rev: 1, blocks: [], tasks: [], staff: [], cash: [], expenses: [], checklists: [], incidents: [], salesLog: [] };
  csCtx.window.CoffeeCloudV94.mergeServerIntoState(st, {
    rev: 2,
    salesLog: [
      { date: '2026-12-06', barista: 'Соня', name: 'Капучино', kind: 'coffee', price: 150, qty: 2, sum: 300 },
      { date: '2026-12-06', barista: 'Соня', name: 'Круассан [ВОЗВРАТ]', kind: 'non_coffee', price: 180, qty: -1, sum: -180 },
      { date: '2026-12-06', barista: 'Соня', name: 'Позиция Х', kind: 'review', price: 100, qty: 1, sum: 100 }
    ]
  });
  assert.equal(st.salesLog.length, 3, 'mergeServerIntoState must keep negative Option A refund row');
  assert.equal(st.salesLog[1].qty, -1);
  assert.equal(st.salesLog[1].sum, -180);
  assert.equal(st.salesLog[2].kind, 'На проверку');
});

test('Dashboard Security & UX: immediate PIN gate before rendering tabs/metrics or pulling pre-auth data', async () => {
  const bootJs = fs.readFileSync(path.join(ROOT, 'js', 'theme-boot.js'), 'utf8');
  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const csSrc = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'm3-soft.css'), 'utf8');

  // 1. Static & CSS checks: dock & reset hidden when locked, gate card renders before tabs/KPIs
  assert.ok(css.includes('html[data-dash-locked="1"] #dash-sticky-dock') && css.includes('.dash-auth-gate'), 'CSS must hide dock/reset and style auth gate while locked');
  assert.ok(dashJs.includes("document.documentElement.setAttribute('data-dash-locked', adminUnlocked ? '0' : '1')"), 'render() must sync data-dash-locked');
  assert.ok(dashJs.includes('id="dash-gate-pin"') && dashJs.includes('id="dash-gate-submit"'), 'Locked dashboard render() must display inline PIN gate');
  const lockBranchIdx = dashJs.indexOf('if (!adminUnlocked) {');
  const overviewBranchIdx = dashJs.indexOf("if (tab === 'overview') {");
  assert.ok(lockBranchIdx > 0 && overviewBranchIdx > lockBranchIdx, 'Locked auth gate must return before rendering KPI overview or tabs');

  // 2. Runtime VM test: theme-boot.js sets data-dash-locked immediately for /dashboard.html
  for (const [sessJson, expectedLock] of [
    ['', '1'],
    [JSON.stringify({ staffToken: 'st_only' }), '1'],
    [JSON.stringify({ adminToken: 'adm_tok_123' }), '0']
  ]) {
    const attrs = {};
    const ctx = {
      location: { pathname: '/dashboard.html' },
      localStorage: { getItem: (k) => (k === 'coffee_illy_v93_session' ? sessJson : null) },
      window: { matchMedia: () => ({ matches: false }) },
      document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } }
    };
    vm.createContext(ctx);
    vm.runInContext(bootJs, ctx);
    assert.equal(attrs['data-dash-locked'], expectedLock, `theme-boot data-dash-locked mismatch for session=${sessJson}`);
  }

  // 3. Runtime VM test: cloud-sync owner mode skips get_checklists and fires onAuthRequired when unauthenticated or rejected
  const fetchedActions = [];
  let authReqCount = 0;
  const store = new Map();
  const csCtx = {
    window: { COFFEE_CONFIG: { API_URL: 'https://script.google.com/macros/s/test/exec' }, addEventListener: () => {} },
    document: { hidden: false, visibilityState: 'visible', addEventListener: () => {} },
    localStorage: { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    navigator: { onLine: true },
    fetch: async (url, opts) => {
      let action = '';
      if (opts && opts.body) action = JSON.parse(opts.body).action;
      else action = new URL(url).searchParams.get('action') || '';
      fetchedActions.push(action);
      if (action === 'get_rev') return { ok: true, json: async () => ({ ok: true, rev: 10, serverVersion: 'v99.13.0' }) };
      if (action === 'admin') return { ok: true, json: async () => ({ ok: false, error: 'INVALID_SESSION: expired' }) };
      return { ok: true, json: async () => ({ ok: true }) };
    },
    Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map, Promise,
    setTimeout: () => 0,
    clearTimeout: () => {},
    encodeURIComponent,
    module: { exports: {} }
  };
  vm.createContext(csCtx);
  vm.runInContext(csSrc, csCtx);
  const st = { checklists: [], cash: [], salesLog: [] };
  const loop = csCtx.window.CoffeeCloudV94.startCloudLoop({
    mode: 'owner',
    getState: () => st,
    onAuthRequired: () => { authReqCount++; },
    onSynced: () => {}
  });
  await loop.pullNow(true);
  assert.equal(authReqCount >= 1, true, 'Owner mode without adminToken must invoke onAuthRequired');
  assert.equal(fetchedActions.includes('get_checklists'), false, 'Owner mode must NOT fetch get_checklists while unauthenticated');

  // Also test stale/expired adminToken gets cleared and does not fall back to get_checklists
  store.set('coffee_illy_v93_session', JSON.stringify({ adminToken: 'expired_tok' }));
  fetchedActions.length = 0;
  authReqCount = 0;
  await loop.pullNow(true);
  assert.equal(authReqCount, 1, 'Rejected adminToken must clear session and invoke onAuthRequired');
  assert.equal(JSON.parse(store.get('coffee_illy_v93_session') || '{}').adminToken || '', '');
  assert.equal(fetchedActions.includes('get_checklists'), false, 'Rejected adminToken must NOT fetch get_checklists');
});
