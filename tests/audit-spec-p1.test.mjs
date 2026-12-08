import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

function createSandbox() {
  const propsStore = new Map();
  const cacheStore = new Map();
  const sheets = new Map();
  let propReads = 0;

  function makeSheet(name) {
    const data = [];
    return {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => data.reduce((m, r) => Math.max(m, r.length), 0),
      getMaxRows: () => Math.max(data.length, 100),
      getFrozenRows: () => 1,
      setFrozenRows: () => {},
      autoResizeColumns: () => {},
      clear: () => { data.length = 0; },
      clearContents: () => { data.length = 0; },
      appendRow: (row) => { data.push([...row]); },
      deleteRow: (idx) => { if (idx >= 1 && idx <= data.length) data.splice(idx - 1, 1); },
      getDataRange: () => ({
        getValues: () => (data.length ? data.map((r) => [...r]) : [['']]),
        getDisplayValues: () => (data.length ? data.map((r) => r.map((c) => String(c ?? ''))) : [['']]),
      }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        getValue: () => (data[r - 1] && data[r - 1][c - 1] !== undefined ? data[r - 1][c - 1] : ''),
        getValues: () => Array.from({ length: nr }, (_, ri) =>
          Array.from({ length: nc }, (_, ci) => (data[r - 1 + ri] && data[r - 1 + ri][c - 1 + ci] !== undefined ? data[r - 1 + ri][c - 1 + ci] : ''))
        ),
        setValue: (v) => { while (data.length < r) data.push([]); data[r - 1][c - 1] = v; },
        setValues: (vals) => {
          for (let ri = 0; ri < vals.length; ri++) {
            while (data.length < r + ri) data.push([]);
            for (let ci = 0; ci < vals[ri].length; ci++) data[r - 1 + ri][c - 1 + ci] = vals[ri][ci];
          }
        },
        setFontWeight: () => ({ setBackground: () => {} }),
        setBackground: () => ({ setFontWeight: () => {} }),
        setNumberFormat: () => {},
      }),
      createTextFinder: (q) => ({
        matchEntireCell: () => ({
          findNext: () => {
            for (let ri = 0; ri < data.length; ri++) {
              for (let ci = 0; ci < data[ri].length; ci++) {
                if (String(data[ri][ci]) === String(q)) return { getRow: () => ri + 1, getColumn: () => ci + 1 };
              }
            }
            return null;
          }
        })
      }),
    };
  }

  const ss = {
    getId: () => 'P1_TEST_SHEET',
    getName: () => 'Coffee_illy_P1',
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => { const s = makeSheet(n); sheets.set(n, s); return s; },
    getSheets: () => Array.from(sheets.values()),
  };

  const ctx = {
    console,
    Logger: { log: () => {} },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => { propReads++; return propsStore.has(k) ? propsStore.get(k) : null; },
        setProperty: (k, v) => { propsStore.set(String(k), String(v)); },
        deleteProperty: (k) => { propsStore.delete(String(k)); },
        getProperties: () => Object.fromEntries(propsStore.entries()),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => { cacheStore.set(String(k), String(v)); },
        remove: (k) => { cacheStore.delete(String(k)); },
      }),
    },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({ setMimeType() { return this; }, getContent: () => txt }),
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }), everyHours: () => ({ create: () => {} }) }) }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str)).digest(), (b) => (b > 127 ? b - 256 : b)),
      computeHmacSha256Signature: (msg, key) => {
        const keyBuf = Array.isArray(key) ? Buffer.from(key.map((b) => (b < 0 ? b + 256 : b))) : Buffer.from(String(key), 'utf8');
        const msgBuf = Array.isArray(msg) ? Buffer.from(msg.map((b) => (b < 0 ? b + 256 : b))) : Buffer.from(String(msg), 'utf8');
        return Array.from(crypto.createHmac('sha256', keyBuf).update(msgBuf).digest(), (b) => (b > 127 ? b - 256 : b));
      },
      formatDate: (d, _tz, fmt) => {
        const dt = new Date(d);
        if (fmt === 'yyyy-MM-dd') return dt.toISOString().slice(0, 10);
        if (fmt === 'HH:mm') return dt.toISOString().slice(11, 16);
        return dt.toISOString();
      },
      newBlob: (s) => ({ getBytes: () => Buffer.from(String(s), 'utf8') }),
    },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{"ok":true}' }) },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.resolve('gas', 'Code.gs'), 'utf8'), ctx);
  const post = (payload) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(payload) } }).getContent());
  return { ctx, post, propsStore, cacheStore, getPropReads: () => propReads, resetPropReads: () => { propReads = 0; } };
}

test('P1-1: 100 calls to doGet(get_rev) hit PropertiesService at most once & bumpSessionEpoch_ revokes immediately', () => {
  const { ctx, post, cacheStore, getPropReads, resetPropReads } = createSandbox();
  const sr = ctx.INITIAL_SETUP_WITH_RANDOM_PIN('P1_TEST_SHEET');
  const l0 = post({ action: 'auth_login', role: 'admin', pin: sr.initialAdminPin });
  const ch = post({ action: 'change_admin_pin', sessionToken: l0.sessionToken, oldPin: sr.initialAdminPin, newPin: '739284' });

  // Simulate cold cache then 100 get_rev calls
  cacheStore.delete('DATA_REV');
  resetPropReads();
  for (let i = 0; i < 100; i++) {
    const res = JSON.parse(ctx.doGet({ parameter: { action: 'get_rev' } }).getContent());
    assert.equal(res.ok, true);
  }
  assert.ok(getPropReads() <= 1, `Expected <= 1 PropertiesService reads, got ${getPropReads()}`);

  // Epoch revocation must be immediate even when cached
  assert.ok(ctx.getServerSession_(ch.sessionToken));
  ctx.bumpSessionEpoch_('Администратор');
  assert.equal(ctx.getServerSession_(ch.sessionToken), null, 'Old session must be revoked immediately after bumpSessionEpoch_');
});

test('P1-2: Owner lockout caps at 15 min (10 attempts) and resetRateLimits_ clears it immediately', () => {
  const { ctx, post } = createSandbox();
  const sr = ctx.INITIAL_SETUP_WITH_RANDOM_PIN('P1_TEST_SHEET');
  const l0 = post({ action: 'auth_login', role: 'admin', pin: sr.initialAdminPin });
  post({ action: 'change_admin_pin', sessionToken: l0.sessionToken, oldPin: sr.initialAdminPin, newPin: '739284' });

  let lockedErr = '';
  for (let i = 0; i < 10; i++) {
    const r = post({ action: 'auth_login', role: 'admin', pin: '000001' });
    if (String(r.error || '').includes('RATE_LIMIT')) lockedErr = String(r.error);
  }
  assert.match(lockedErr, /RATE_LIMIT:/);
  assert.doesNotMatch(lockedErr, /60 мин/);

  ctx.resetRateLimits_();
  const okLogin = post({ action: 'auth_login', role: 'admin', pin: '739284' });
  assert.equal(okLogin.ok, true);
});

test('P1-3: Telegram initData older than 86400s rejected with EXPIRED_INIT_DATA & 6th login evicts oldest session', () => {
  const { ctx, post, propsStore } = createSandbox();
  const sr = ctx.INITIAL_SETUP_WITH_RANDOM_PIN('P1_TEST_SHEET');
  const l0 = post({ action: 'auth_login', role: 'admin', pin: sr.initialAdminPin });
  const ch = post({ action: 'change_admin_pin', sessionToken: l0.sessionToken, oldPin: sr.initialAdminPin, newPin: '739284' });
  post({ action: 'save_staff', sessionToken: ch.sessionToken, name: 'Соня', role: 'Бариста', pin: '4829', tgId: 'TG-555111', active: true });

  const botToken = '123456:TEST_BOT_TOKEN_FAKE';
  propsStore.set('TG_BOT_TOKEN_SECRET', botToken);
  const makeInit = (authDateSec) => {
    const userStr = JSON.stringify({ id: 555111 });
    const dataCheck = `auth_date=${authDateSec}\nuser=${userStr}`;
    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const hash = crypto.createHmac('sha256', secretKey).update(dataCheck).digest('hex');
    return `auth_date=${authDateSec}&user=${encodeURIComponent(userStr)}&hash=${hash}`;
  };

  // Expired (>86400s) rejected
  const oldInit = makeInit(Math.floor(Date.now() / 1000) - 86500);
  const expRes = post({ action: 'auth_login', role: 'staff', autoLogin: true, tgId: '555111', initData: oldInit });
  assert.equal(expRes.ok, false);
  assert.match(String(expRes.error), /EXPIRED_INIT_DATA/);

  // Fresh initData: 6 logins -> 1st token evicted, 6th active
  const freshInit = makeInit(Math.floor(Date.now() / 1000));
  const tokens = [];
  for (let i = 0; i < 6; i++) {
    const lr = post({ action: 'auth_login', role: 'staff', autoLogin: true, tgId: '555111', initData: freshInit });
    assert.equal(lr.ok, true);
    tokens.push(lr.sessionToken);
  }
  assert.equal(ctx.getServerSession_(tokens[0]), null, 'Oldest 1st session must be evicted on 6th TG login');
  assert.ok(ctx.getServerSession_(tokens[5]), 'Newest 6th session must remain valid');
});

test('P1-4: setJsonProp_ rejects >78KB with PROPERTY_TOO_LARGE, supports atomic versioned chunks & legacy chunks', () => {
  const { ctx, propsStore } = createSandbox();
  // > 100 KB payload must throw PROPERTY_TOO_LARGE instead of silently truncating
  const huge = Array.from({ length: 2000 }, (_, i) => ({ id: i, text: 'x'.repeat(60) }));
  assert.throws(() => ctx.setJsonProp_('TEST_HUGE', huge), /PROPERTY_TOO_LARGE/);

  // Medium chunked payload (~20 KB) uses versioned atomic keys and reads back intact
  const med = Array.from({ length: 300 }, (_, i) => ({ id: i, name: 'Item_' + i + '_' + 'a'.repeat(40) }));
  ctx.setJsonProp_('TEST_MED', med);
  const ptr = JSON.parse(propsStore.get('TEST_MED'));
  assert.ok(ptr.__chunked > 1 && ptr.__v, 'Pointer must include __chunked and __v');
  const readBack = ctx.getJsonProp_('TEST_MED', null);
  assert.equal(readBack.length, 300);

  // Legacy non-versioned chunk format still reads cleanly
  propsStore.set('LEGACY_KEY__0', '[{"ok":');
  propsStore.set('LEGACY_KEY__1', 'true}]');
  propsStore.set('LEGACY_KEY', JSON.stringify({ __chunked: 2 }));
  assert.equal(JSON.stringify(ctx.getJsonProp_('LEGACY_KEY', null)), JSON.stringify([{ ok: true }]));
});

test('P1-8: Strict CSP removes unsafe-inline from script-src and leaves zero inline scripts or onclick handlers in HTML', () => {
  for (const fn of ['index.html', 'dashboard.html']) {
    const html = fs.readFileSync(path.resolve(fn), 'utf8');
    const cspMatch = html.match(/Content-Security-Policy[^>]*content="([^"]+)"/i);
    assert.ok(cspMatch, `${fn} must have CSP meta`);
    const scriptSrc = cspMatch[1].match(/script-src[^;]+/i)?.[0] || '';
    assert.doesNotMatch(scriptSrc, /unsafe-inline/i, `${fn} script-src must NOT contain unsafe-inline`);
    assert.match(cspMatch[1], /object-src 'none'/i, `${fn} CSP must set object-src 'none'`);

    const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
      .filter((m) => !/\bsrc\s*=/i.test(m[1]));
    assert.equal(inlineScripts.length, 0, `${fn} must have 0 inline <script> blocks`);
    assert.doesNotMatch(html, /\bonclick=/i, `${fn} must have 0 inline onclick= attributes`);
  }
});

test('P1-7: scrubSensitiveState очищает PIN и финансовые поля, а save_staff_pins затирает s.pin в локальном STORE_KEY', () => {
  const csPath = path.resolve(process.cwd(), 'js', 'cloud-sync.js');
  const csCode = fs.readFileSync(csPath, 'utf8');
  assert.ok(csCode.includes("enqueueOp('save_staff_pins'") && csCode.includes("s.pin = ''"), 'cloud-sync.js must scrub s.pin immediately after enqueueOp save_staff_pins');
  const store = {};
  const sandbox = {
    window: {
      COFFEE_API_URL: '',
      COFFEE_CONFIG: { API_URL: '' },
      location: { origin: 'https://example.com', href: 'https://example.com/' }
    },
    localStorage: {
      getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    },
    sessionStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {}
    },
    document: { hidden: false, addEventListener: () => {} },
    navigator: { onLine: true },
    fetch: async () => { throw new Error('offline'); },
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, Promise, setTimeout, clearTimeout, setInterval, clearInterval
  };
  vm.createContext(sandbox);
  vm.runInContext(csCode, sandbox, { filename: 'cloud-sync.js' });
  const api = sandbox.window.CoffeeCloudV93;
  assert.equal(typeof api.scrubSensitiveState, 'function', 'CoffeeCloudV93.scrubSensitiveState must exist');
  const dirty = {
    staff: [{ name: 'Соня', pin: '4829', tgId: '123', tgUsername: '@sonya' }],
    expenses: [{ id: 'e1', amount: 100 }],
    cash: [{ id: 'c1', total: 500 }],
    payrollRates: { 'Соня': 300 },
    payrollPayouts: [{ id: 'p1', amount: 300 }]
  };
  const clean = JSON.parse(JSON.stringify(api.scrubSensitiveState(dirty)));
  assert.equal(clean.staff[0].pin, undefined, 'PIN must be scrubbed');
  assert.equal(clean.staff[0].tgId, undefined, 'tgId must be scrubbed');
  assert.deepEqual(clean.expenses, [], 'expenses must be cleared');
  assert.deepEqual(clean.cash, [], 'cash must be cleared');
  assert.deepEqual(clean.payrollRates, {}, 'payrollRates must be cleared');
  assert.deepEqual(clean.payrollPayouts, [], 'payrollPayouts must be cleared');
});
