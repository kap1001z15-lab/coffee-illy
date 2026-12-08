import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const baseDir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(baseDir, '..');
const gasPath = path.join(ROOT, 'gas', 'Code.gs');
const cloudPath = path.join(ROOT, 'js', 'cloud-sync.js');
const sharedPath = path.join(ROOT, 'js', 'shared-ui.js');
const hasGas = fs.existsSync(gasPath);

function loadSharedUi() {
  const code = fs.readFileSync(sharedPath, 'utf8');
  const sbx = {
    window: {},
    Date, Intl, Math, Number, String, Array, Object, RegExp, Boolean, parseInt
  };
  sbx.window = sbx;
  sbx.globalThis = sbx;
  vm.runInNewContext(code, sbx, { filename: 'js/shared-ui.js' });
  return sbx.CoffeeShared;
}

function createLiveGasCluster() {
  const propsStore = new Map();
  const cacheStore = new Map();
  const sheets = new Map();

  function makeSheet(name, initialRows = []) {
    const data = initialRows.map((r) => r.slice());
    return {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 0),
      clearContents: () => { data.length = 0; },
      appendRow: (row) => { data.push(row.slice()); },
      deleteRow: (rIdx) => { data.splice(rIdx - 1, 1); },
      getDataRange: () => ({ getValues: () => data.map((r) => r.slice()) }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        setValue: (v) => {
          while (data.length < r) data.push([]);
          while (data[r - 1].length < c) data[r - 1].push('');
          data[r - 1][c - 1] = v;
        },
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            while (data.length < r + i) data.push([]);
            for (let j = 0; j < vals[i].length; j++) {
              while (data[r + i - 1].length < c + j) data[r + i - 1].push('');
              data[r + i - 1][c + j - 1] = vals[i][j];
            }
          }
        },
        getValues: () => Array.from({ length: nr }, (_, i) => (data[r + i - 1] || []).slice(c - 1, c - 1 + nc)),
        setFontWeight: function () { return this; },
        setBackground: function () { return this; },
        setFontColor: function () { return this; }
      }),
      setFrozenRows: () => {},
      _rows: data
    };
  }

  const mockSs = {
    getSheets: () => Array.from(sheets.values()),
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => { const s = makeSheet(n, []); sheets.set(n, s); return s; },
    toast: () => {}
  };

  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, isNaN, isFinite, parseInt, parseFloat,
    Logger: { log: () => {} },
    Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
    SpreadsheetApp: { getActiveSpreadsheet: () => mockSs, openById: () => mockSs },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (propsStore.has(k) ? propsStore.get(k) : null),
        setProperty: (k, v) => { propsStore.set(k, String(v)); },
        deleteProperty: (k) => { propsStore.delete(k); },
        getProperties: () => Object.fromEntries(propsStore.entries())
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => { cacheStore.set(k, String(v)); },
        remove: (k) => { cacheStore.delete(k); }
      })
    },
    LockService: { getScriptLock: () => ({ waitLock: () => true, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({ _t: txt, setMimeType: function () { return this; }, getContent: function () { return this._t; } })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str), 'utf8').digest()),
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, _tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        const pad = (n) => String(n).padStart(2, '0');
        if (fmt === 'yyyy-MM-dd') return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
        if (fmt === 'HH:mm:ss') return `${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
        if (fmt === 'HH:mm') return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
        return dt.toISOString();
      }
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }), atHour: () => ({ everyDays: () => ({ create: () => {} }) }) }) })
    },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{"ok":true}' }) }
  };

  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(gasPath, 'utf8'), sandbox, { filename: 'Code.gs' });
  const _sr = sandbox.INITIAL_SETUP_WITH_RANDOM_PIN('TEST_SHEET_ID');
  const _l0 = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'auth_login', role: 'admin', pin: _sr.initialAdminPin }) } }).getContent());
  JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'change_admin_pin', sessionToken: _l0.sessionToken, oldPin: _sr.initialAdminPin, newPin: '849271' }) } }).getContent());
  return { sandbox, sheets };
}

function createOsDeviceClient(gasSandbox, { mode, osLabel, userAgent }) {
  const store = new Map();
  let online = true;
  const fetchMock = async (url, init = {}) => {
    if (!online) throw new Error('NETWORK_OFFLINE');
    if (!init.method || init.method === 'GET') {
      const u = new URL(url);
      const parameter = Object.fromEntries(u.searchParams.entries());
      const out = gasSandbox.doGet({ parameter });
      return { ok: true, status: 200, json: async () => JSON.parse(out.getContent()) };
    }
    const out = gasSandbox.doPost({ postData: { contents: init.body } });
    return { ok: true, status: 200, json: async () => JSON.parse(out.getContent()) };
  };

  const ctx = {
    window: { COFFEE_CONFIG: { API_URL: 'https://script.google.com/macros/s/LIVE_3DEV_TEST/exec', SYNC_ACTIVE_MS: 500 }, addEventListener: () => {} },
    document: { hidden: false, visibilityState: 'visible', addEventListener: () => {} },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    navigator: {
      userAgent,
      get onLine() { return online; }
    },
    fetch: fetchMock,
    Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map, Promise,
    setTimeout: () => 0,
    clearTimeout: () => {},
    encodeURIComponent,
    module: { exports: {} }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(cloudPath, 'utf8'), ctx);
  const api = ctx.window.CoffeeCloudV94;
  const state = {
    osLabel,
    blocks: [], tasks: [], cash: [], expenses: [], incidents: [], checklists: [],
    staff: [], ttk: [], plans: [], extensions: {}, announcements: [],
    salesLog: [], inventory: [], inventoryMoves: [], expiryItems: [],
    liveProgress: {}, staffPresence: {}
  };
  const loop = api.startCloudLoop({ mode, getState: () => state, onSynced: () => {} });
  return { api, state, loop, setOnline: (v) => { online = v; } };
}

test('v100.4.0 Cross-OS Profiles: PC (Desktop), iOS (Telegram Mini App), Android (Telegram Mini App) classify cleanly', () => {
  const shared = loadSharedUi();

  const pc = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0',
    maxTouchPoints: 0,
    width: 1440,
    coarsePointer: false
  });
  assert.deepEqual({ ...pc }, { isTelegramMiniApp: false, os: 'desktop', isTouch: false, isPwa: false, viewport: 'desktop' });

  const iosTg = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
    maxTouchPoints: 5,
    width: 390,
    coarsePointer: true,
    tgWebApp: { initData: 'user=%7B%22id%22%3A101%7D', platform: 'ios' }
  });
  assert.deepEqual({ ...iosTg }, { isTelegramMiniApp: true, os: 'ios', isTouch: true, isPwa: false, viewport: 'phone' });

  const androidTg = shared.detectDeviceEnvironment({
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36',
    maxTouchPoints: 5,
    width: 360,
    coarsePointer: true,
    tgWebApp: { initData: 'user=%7B%22id%22%3A202%7D', platform: 'android' }
  });
  assert.deepEqual({ ...androidTg }, { isTelegramMiniApp: true, os: 'android', isTouch: true, isPwa: false, viewport: 'phone' });
});

test('v100.4.0 E2E 3-Device Sync: PC (Windows) <-> GAS <-> iOS (iPhone) <-> Android (Pixel) propagate all mutations via DATA_REV', { skip: !hasGas }, async () => {
  const { sandbox } = createLiveGasCluster();
  const pcOwner = createOsDeviceClient(sandbox, {
    mode: 'owner',
    osLabel: 'Windows PC',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0'
  });
  const iosBarista = createOsDeviceClient(sandbox, {
    mode: 'terminal',
    osLabel: 'iOS iPhone',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)'
  });
  const androidBarista = createOsDeviceClient(sandbox, {
    mode: 'terminal',
    osLabel: 'Android Pixel',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)'
  });

  // Seed two active staff members & authenticate all 3 devices
  sandbox.saveStaff_(sandbox.getTargetSpreadsheet_(), { name: 'Алина', role: 'Бариста', pin: '849271', active: 'да' });
  sandbox.saveStaff_(sandbox.getTargetSpreadsheet_(), { name: 'Соня', role: 'Бариста', pin: '849271', active: 'да' });

  assert.equal((await pcOwner.api.authLogin('admin', { pin: '849271' })).ok, true, 'PC Owner auth');
  assert.equal((await iosBarista.api.authLogin('staff', { name: 'Алина', pin: '849271' })).ok, true, 'iOS Barista auth');
  assert.equal((await androidBarista.api.authLogin('staff', { name: 'Соня', pin: '849271' })).ok, true, 'Android Barista auth');

  await pcOwner.loop.pullNow(true);
  await iosBarista.loop.pullNow(true);
  await androidBarista.loop.pullNow(true);

  const today = pcOwner.api.localISO();

  // ROUND 1: PC Owner -> iOS & Android
  // Edit block window, unlock Лайн Чек 1, add TTK drink, add announcement
  const editedBlocks = pcOwner.state.blocks.map((b) =>
    b.name === 'Закрытие' ? Object.assign({}, b, { openTime: '20:30', deadline: '23:45' }) : b
  );
  assert.equal((await pcOwner.api.saveChecklistBlocks(editedBlocks, {})).ok, true, 'PC saveChecklistBlocks');
  assert.equal((await pcOwner.api.extendDeadline('Лайн Чек 1', false)).ok, true, 'PC extendDeadline');
  pcOwner.api.dispatchOperation({
    type: 'ttk.update',
    payload: {
      name: 'Раф Солёная Карамель',
      vol: '350 мл (L)',
      cat: 'Сезонное',
      price: 290,
      cost: 78,
      recipe: 'Эспрессо 18г, сливки 100мл, сироп 20мл',
      serve: 'Подавать в тёплом стакане'
    }
  });
  pcOwner.api.dispatchOperation({
    type: 'announcement.create',
    payload: { title: 'Собрание в 19:00', text: 'Всем быть', target: 'Алина' }
  });
  const pcFlush1 = await pcOwner.api.flushOutbox(true);
  assert.equal(pcFlush1.flushed, 2, 'PC flushed TTK and announcement');

  // Automatic DATA_REV polling (pullNow(false) — NO forceFull) on iOS and Android
  const iosPull1 = await iosBarista.loop.pullNow(false);
  const andPull1 = await androidBarista.loop.pullNow(false);
  assert.equal(iosPull1?.changed, true, 'iOS must detect DATA_REV bump from PC');
  assert.equal(andPull1?.changed, true, 'Android must detect DATA_REV bump from PC');

  for (const dev of [iosBarista, androidBarista]) {
    const closeBlk = dev.state.blocks.find((b) => b.name === 'Закрытие');
    assert.equal(closeBlk?.openTime, '20:30', `${dev.state.osLabel} received block openTime from PC`);
    assert.equal(closeBlk?.deadline, '23:45', `${dev.state.osLabel} received block deadline from PC`);
    assert.equal(dev.state.extensions['Лайн Чек 1']?.forceOpen, true, `${dev.state.osLabel} received block unlock from PC`);
    assert.ok(dev.state.ttk.some((t) => t.name === 'Раф Солёная Карамель'), `${dev.state.osLabel} received new TTK from PC`);
    assert.ok(dev.state.announcements.some((a) => a.title === 'Собрание в 19:00'), `${dev.state.osLabel} received announcement from PC`);
  }

  // ROUND 2: iOS Barista (offline -> online) -> PC & Android
  iosBarista.setOnline(false);
  iosBarista.state.incidents.unshift({
    id: 'INC-IOS-1',
    date: today,
    time: '15:20',
    block: 'Лайн Чек 1',
    step: 'Гриндер',
    text: 'Гриндер шум при помоле',
    priority: 'Критично',
    status: 'Новая проблема',
    who: 'Алина',
    photoUrl: 'https://drive.google.com/file/d/ios_test'
  });
  iosBarista.api.dispatchStateChange(iosBarista.state, 'Алина', 'Проблема: Гриндер');
  iosBarista.state.cash.unshift({
    date: today,
    cash: 1850,
    card: 2400,
    revenue: 4250,
    checks: 105,
    writeoff: 0,
    barista: 'Алина'
  });
  iosBarista.api.dispatchStateChange(iosBarista.state, 'Алина', 'Закрыта касса: 4 250 ₽');
  assert.equal(iosBarista.api.getPendingCount(), 2, 'iOS offline mutations must queue safely');

  iosBarista.setOnline(true);
  const iosFlush = await iosBarista.api.flushOutbox(true);
  assert.equal(iosFlush.flushed, 2, 'iOS flushed 2 offline ops on reconnect');
  assert.equal(iosFlush.pending, 0);

  // Automatic DATA_REV polling on PC & Android
  const pcPull2 = await pcOwner.loop.pullNow(false);
  const andPull2 = await androidBarista.loop.pullNow(false);
  assert.equal(pcPull2?.changed, true, 'PC must detect DATA_REV bump from iOS');
  assert.equal(andPull2?.changed, true, 'Android must detect DATA_REV bump from iOS');

  assert.ok(pcOwner.state.cash.some((c) => c.date === today && c.revenue === 4250), 'PC received 4250₽ cash shift from iOS');
  assert.ok(pcOwner.state.incidents.some((i) => i.text === 'Гриндер шум при помоле'), 'PC received iOS incident');
  assert.ok(androidBarista.state.incidents.some((i) => i.text === 'Гриндер шум при помоле'), 'Android received iOS incident');

  // ROUND 3: Android Barista -> PC & iOS
  androidBarista.api.dispatchOperation({
    type: 'incident.create',
    actor: 'Соня',
    payload: {
      step: 'Кассовая лента',
      text: 'Закончилась кассовая лента',
      priority: 'Критично',
      who: 'Соня',
      date: today,
      time: '16:05'
    }
  });
  const andFlush3 = await androidBarista.api.flushOutbox(true);
  assert.equal(andFlush3.flushed, 1, 'Android flushed standalone incident');
  const andExpRes = await androidBarista.api.addExpiryItem({
    title: 'Сливки 10%',
    category: 'Молоко',
    hours: 48,
    who: 'Соня'
  });
  assert.equal(andExpRes.ok, true, 'Android addExpiryItem succeeded');

  // Automatic DATA_REV polling on PC & iOS
  const pcPull3 = await pcOwner.loop.pullNow(false);
  const iosPull3 = await iosBarista.loop.pullNow(false);
  assert.equal(pcPull3?.changed, true, 'PC must detect DATA_REV bump from Android');
  assert.equal(iosPull3?.changed, true, 'iOS must detect DATA_REV bump from Android');

  for (const dev of [pcOwner, iosBarista]) {
    assert.ok(dev.state.incidents.some((i) => i.text === 'Закончилась кассовая лента'), `${dev.state.osLabel} received incident from Android`);
    assert.ok(dev.state.expiryItems.some((e) => e.title === 'Сливки 10%'), `${dev.state.osLabel} received expiry item from Android`);
  }

  // Convergence: all 3 devices converge on the exact same cloudRev
  await androidBarista.loop.pullNow(false);
  assert.ok(pcOwner.state.cloudRev, 'cloudRev populated');
  assert.equal(iosBarista.state.cloudRev, pcOwner.state.cloudRev, 'iOS cloudRev matches PC');
  assert.equal(androidBarista.state.cloudRev, pcOwner.state.cloudRev, 'Android cloudRev matches PC');
});

test('v100.4.0 CSS & Modal Sync Guard: no glare spotlights, no bnav overlap on login/search/action, single-window login fit', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'm3-soft.css'), 'utf8');
  assert.ok(css.includes('--lg-glass-canvas: linear-gradient('), 'Canvas must use band-free linear-gradient');
  assert.ok(css.includes('.bnav::before,\n.dash-sticky-dock::before {\n  content: none !important;'), 'Radial glare ::before spotlights must be disabled');
  assert.ok(css.includes('#staff-login-card'), 'Missing single-window #staff-login-card responsive sizing');
  assert.ok(css.includes('bottom: calc(82px + max(env(safe-area-inset-bottom), var(--tg-safe-bottom, 0px))) !important;'), 'Bottom search/action bars must sit cleanly above floating .bnav');

  const tgBnavIdx = css.lastIndexOf('html.is-tg-webapp .bnav {');
  const hideLockedIdx = css.indexOf('html.is-tg-webapp body.term-locked .bnav');
  assert.ok(tgBnavIdx > 0 && hideLockedIdx > tgBnavIdx, 'Hiding .bnav on term-locked/kb-open must come AFTER html.is-tg-webapp .bnav');

  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  assert.ok(idxJs.includes('_pendingSyncRender'), 'app-index.js must flush deferred sync render on closeModal');
  assert.ok(dashJs.includes('_pendingSyncRender'), 'app-dashboard.js must flush deferred sync render on closeModal');
});
