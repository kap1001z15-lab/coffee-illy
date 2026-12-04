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
  const logs = [];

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
    getId: () => 'P0_TEST_SHEET',
    getName: () => 'Coffee_illy_P0',
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => { const s = makeSheet(n); sheets.set(n, s); return s; },
    getSheets: () => Array.from(sheets.values()),
  };

  let propReads = 0;
  const ctx = {
    console,
    Logger: { log: (m) => logs.push(String(m)) },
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
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      openById: () => ss,
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        waitLock: () => {},
        releaseLock: () => {},
      }),
    },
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
  return { ctx, post, propsStore, cacheStore, logs, getPropReads: () => propReads, resetPropReads: () => { propReads = 0; } };
}

test('P0-1: INITIAL_SETUP_WITH_RANDOM_PIN blocks 1234, enforces PIN_CHANGE_REQUIRED until change_admin_pin, and removes old function', () => {
  const { ctx, post, propsStore } = createSandbox();
  assert.equal(typeof ctx['УСТАНОВИТЬ_ПАРОЛЬ_1234_И_ЗАПУСТИТЬ'], 'undefined');
  const setupRes = ctx.INITIAL_SETUP_WITH_RANDOM_PIN('P0_TEST_SHEET');
  assert.equal(setupRes.ok, true);
  assert.match(setupRes.initialAdminPin, /^\d{8}$/);
  assert.equal(setupRes.pinChangeRequired, true);
  assert.equal(propsStore.get('ADMIN_PIN_CHANGE_REQUIRED'), '1');

  // 1234 must be rejected
  const bad1234 = post({ action: 'auth_login', role: 'admin', pin: '1234' });
  assert.equal(bad1234.ok, false);

  // Login with generated PIN succeeds with pinChangeRequired: true
  const login = post({ action: 'auth_login', role: 'admin', pin: setupRes.initialAdminPin });
  assert.equal(login.ok, true);
  assert.equal(login.pinChangeRequired, true);

  // Admin action blocked until PIN changed
  const blockedAdm = post({ action: 'admin', sessionToken: login.sessionToken });
  assert.equal(blockedAdm.ok, false);
  assert.match(String(blockedAdm.error || ''), /PIN_CHANGE_REQUIRED/);

  // change_admin_pin clears flag and issues fresh session
  const changed = post({
    action: 'change_admin_pin',
    sessionToken: login.sessionToken,
    oldPin: setupRes.initialAdminPin,
    newPin: '739284',
  });
  assert.equal(changed.ok, true);
  assert.equal(changed.pinChangeRequired, false);
  assert.equal(propsStore.get('ADMIN_PIN_CHANGE_REQUIRED'), '0');

  // Now admin action succeeds
  const okAdm = post({ action: 'admin', sessionToken: changed.sessionToken });
  assert.equal(okAdm.ok, true);
});

test('P0-2: Raw PIN in non-login actions (admin / staff) is rejected without sessionToken', () => {
  const { ctx, post } = createSandbox();
  const setupRes = ctx.INITIAL_SETUP_WITH_RANDOM_PIN('P0_TEST_SHEET');
  const l0 = post({ action: 'auth_login', role: 'admin', pin: setupRes.initialAdminPin });
  const ch = post({ action: 'change_admin_pin', sessionToken: l0.sessionToken, oldPin: setupRes.initialAdminPin, newPin: '739284' });

  // Raw admin PIN on action=admin without sessionToken MUST fail with PIN_REQUIRED
  const rawAdmin = post({ action: 'admin', pin: '739284' });
  assert.equal(rawAdmin.ok, false);
  assert.match(String(rawAdmin.error || ''), /PIN_REQUIRED/);

  // With valid sessionToken it succeeds
  const tokAdmin = post({ action: 'admin', sessionToken: ch.sessionToken });
  assert.equal(tokAdmin.ok, true);

  // Create barista and verify raw staff PIN on submit_checklist without sessionToken fails
  const addBar = post({ action: 'save_staff', sessionToken: ch.sessionToken, name: 'Соня', role: 'Бариста', pin: '4829', active: true });
  assert.equal(addBar.ok, true);
  const rawStaff = post({ action: 'submit_checklist', userName: 'Соня', pin: '4829', block: 'Открытие', done: 1, total: 1 });
  assert.equal(rawStaff.ok, false);
  assert.match(String(rawStaff.error || ''), /STAFF_AUTH_REQUIRED/);
});

test('P0-3: recordFailedAttempt_ returns exact numeric remaining attempts (never undefined)', () => {
  const { ctx, post } = createSandbox();
  const setupRes = ctx.INITIAL_SETUP_WITH_RANDOM_PIN('P0_TEST_SHEET');
  const l0 = post({ action: 'auth_login', role: 'admin', pin: setupRes.initialAdminPin });
  const ch = post({ action: 'change_admin_pin', sessionToken: l0.sessionToken, oldPin: setupRes.initialAdminPin, newPin: '739284' });
  post({ action: 'save_staff', sessionToken: ch.sessionToken, name: 'Соня', role: 'Бариста', pin: '4829', active: true });

  const r1 = post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '0001' });
  assert.equal(r1.ok, false);
  assert.match(String(r1.error), /осталось попыток: 4/);
  assert.doesNotMatch(String(r1.error), /undefined/);

  post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '0002' });
  post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '0003' });
  const r4 = post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '0004' });
  assert.match(String(r4.error), /осталось попыток: 1/);

  const r5 = post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '0005' });
  assert.match(String(r5.error), /RATE_LIMIT:/);
});

test('P2-1 & P2-7: validateNewPin_ enforces role-aware weak PIN policy & verifyTelegramInitDataHmac_ rejects tampered HMAC', () => {
  const { ctx, propsStore } = createSandbox();
  // Admin requires 6-12 digits and rejects weak patterns
  assert.equal(ctx.validateNewPin_('4829', 'admin').ok, false);
  assert.equal(ctx.validateNewPin_('123456', 'admin').ok, false);
  assert.equal(ctx.validateNewPin_('654321', 'admin').ok, false);
  assert.equal(ctx.validateNewPin_('111111', 'admin').ok, false);
  assert.equal(ctx.validateNewPin_('739284', 'admin').ok, true);

  // Staff allows 4-12 digits but rejects weak/palindrome/sequence
  assert.equal(ctx.validateNewPin_('1234', 'staff').ok, false);
  assert.equal(ctx.validateNewPin_('4321', 'staff').ok, false);
  assert.equal(ctx.validateNewPin_('1221', 'staff').ok, false);
  assert.equal(ctx.validateNewPin_('2580', 'staff').ok, false);
  assert.equal(ctx.validateNewPin_('4829', 'staff').ok, true);

  // P2-7: Constant-time HMAC verification
  const botToken = '123456:TEST_BOT_TOKEN_FAKE';
  propsStore.set('TG_BOT_TOKEN_SECRET', botToken);
  const authDate = Math.floor(Date.now() / 1000);
  const userStr = JSON.stringify({ id: 555111 });
  const dataCheck = `auth_date=${authDate}\nuser=${userStr}`;
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const validHash = crypto.createHmac('sha256', secretKey).update(dataCheck).digest('hex');
  const validInit = `auth_date=${authDate}&user=${encodeURIComponent(userStr)}&hash=${validHash}`;
  const tamperedHash = validHash.slice(0, -1) + (validHash.endsWith('a') ? 'b' : 'a');
  const tamperedInit = `auth_date=${authDate}&user=${encodeURIComponent(userStr)}&hash=${tamperedHash}`;

  assert.equal(ctx.verifyTelegramInitDataHmac_(validInit, false).ok, true);
  assert.equal(ctx.verifyTelegramInitDataHmac_(tamperedInit, false).ok, false);
});
