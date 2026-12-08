import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('v99.12.1 Staff Display: getStaffList_ & sanitizePublicChecklists_ preserve ALL active employees (да/ДА/true/empty/quoted) and exclude only inactive', () => {
  const propsStore = {};
  const cacheStore = {};
  const staffRows = [
    ['ID', 'Имя', 'Роль', 'Точка', 'Активен', 'PIN', 'TG ID'],
    ['st_1', 'Соня "Темная"', 'Бариста', 'ILLY', 'да', '••', ''],
    ['st_2', 'Алина', 'Бариста', 'ILLY', 'ДА', '••', ''],
    ['st_3', 'Настя', 'Бариста', 'ILLY', true, '••', ''],
    ['st_4', 'Лаура «Темная»', 'Бариста', 'ILLY', '', '••', ''],
    ['st_5', 'Уволенный', 'Бариста', 'ILLY', 'нет', '••', ''],
    ['st_6', 'Отключенный', 'Бариста', 'ILLY', 'false', '••', ''],
  ];
  const ss = {
    getSheetByName: (n) => (n === 'Сотрудники' ? {
      getLastRow: () => staffRows.length,
      getDataRange: () => ({ getValues: () => staffRows.map((r) => r.slice()) }),
      getRange: () => ({ setValue: () => {} }),
    } : null),
  };
  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in propsStore ? propsStore[k] : null),
        setProperty: (k, v) => { propsStore[k] = String(v); },
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (k in cacheStore ? cacheStore[k] : null),
        put: (k, v) => { cacheStore[k] = String(v); },
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_a, s) => Array.from(crypto.createHash('sha256').update(String(s)).digest()),
      formatDate: () => '2026-12-07',
    },
    Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });

  const allStaff = sandbox.getStaffList_(ss);
  assert.equal(allStaff.length, 6);
  const pub = sandbox.sanitizePublicChecklists_({ staff: allStaff, location: 'ILLY' }, ss);
  const pubNames = Array.from(pub.staff, (s) => s.name);
  assert.deepEqual(pubNames, ['Соня "Темная"', 'Алина', 'Настя', 'Лаура «Темная»']);
});

test('v99.12.1 Login UX & Button Wiring: clear Dashboard Owner/Manager gate, Barista 1-tap staff chips + keyboard PIN, and 100% button/action parity', () => {
  const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const dashHtml = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const csJs = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const gasCode = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');

  // Barista login screen enhancements
  assert.ok(!idxJs.includes('id="st-quick-chips"'), 'Barista login uses clean dropdown without duplicate chips');
  assert.ok(!idxJs.includes('Профиль привязан к другому Telegram ID'), 'PIN login must not be blocked by Telegram ID mismatch');
  assert.ok(gasCode.includes('hmacRes.tgUsername'), 'GAS auto-login must support Telegram @username');
  assert.ok(idxJs.includes('id="btn-reload-staff"') && idxJs.includes('id="btn-login-refresh-staff"'), 'Barista login must have staff refresh buttons');
  assert.ok(idxJs.includes('id="login-err-box"'), 'Barista login must show persistent inline error box');
  assert.ok(idxJs.includes('href="dashboard.html"'), 'Barista login must link to dashboard.html');

  // Dashboard login gate enhancements
  assert.ok(dashJs.includes('id="dash-login-gate"'), 'Dashboard must show centered login gate before auth');
  assert.ok(dashJs.includes('data-gate-role="admin"') && dashJs.includes('data-gate-role="manager"'), 'Dashboard login gate must support Owner and Manager roles');
  assert.ok(dashJs.includes('id="gate-pin-eye"') && dashJs.includes('id="gate-err"'), 'Dashboard login gate must include eye toggle and inline error box');
  assert.ok(dashJs.includes('href="index.html"'), 'Dashboard login gate must link to index.html');

  // Static button & action parity
  for (const [, id] of idxHtml.matchAll(/<button[^>]*\sid="([^"]+)"/g)) {
    assert.ok(idxJs.includes(id), `index.html button #${id} must be wired`);
  }
  const sharedJs = fs.readFileSync(path.join(ROOT, 'js', 'shared-ui.js'), 'utf8');
  for (const [, id] of dashHtml.matchAll(/<button[^>]*\sid="([^"]+)"/g)) {
    assert.ok(dashJs.includes(id) || sharedJs.includes(id), `dashboard.html button #${id} must be wired`);
  }
  for (const [, act] of csJs.matchAll(/gasPost\(\s*['"]([a-z0-9_]+)['"]/g)) {
    assert.ok(gasCode.includes(`'${act}'`) || gasCode.includes(`"${act}"`), `GAS doPost must handle action "${act}"`);
  }
  assert.ok(gasCode.includes("if (typeof onOpen === 'function')"), 'RUN_ONE_CLICK_SETUP must guard onOpen()');
});

test('v99.12.9 Session & Sync Fix: no tokenless online login, auto-purge stuck bind_telegram_user, and @username (id) matching', () => {
  const cs = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const gs = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');
  const idx = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');

  assert.ok(cs.includes("if (it.action === 'bind_telegram_user'"), 'readOutbox must auto-purge stuck bind_telegram_user');
  assert.ok(cs.includes("if (item.action === 'bind_telegram_user')"), 'flushOutbox must never loop bind_telegram_user forever');
  assert.ok(cs.includes('if (sess && sess.staffName && sess.staffToken)'), 'remembered session requires real staffToken');
  assert.ok(cs.includes('if (tgNetFailed && state && Array.isArray(state.staff))'), 'offline fallback only runs when actually offline');
  assert.ok(gs.includes('bVal.tgUsername || bVal.username'), 'findStaffByTelegramId_ must read bVal.tgUsername');
  assert.ok(gs.includes('(b.staffName || b.name)'), 'bindTelegramUser_ must accept both staffName and name');
  assert.ok(idx.includes('terminalCloudLoop.pullNow(true)'), 'completeStaffSignIn must immediately pull staff_bootstrap');
});

test('v100.0.0 Option 1A Staff Personal PIN: universal 1234 backdoor rejected, personal hashed PIN succeeds, inactive staff & admin blocked', () => {
  const propsStore = { ADMIN_PIN_HASH: 'v2$salt$deadbeef' };
  const cacheStore = {};
  const staffRows = [
    ['ID', 'Имя', 'Роль', 'Точка', 'Активен', 'PIN', 'TG ID'],
    ['s1', 'Алина', 'Бариста', 'ILLY', 'да', '4829', ''],
    ['s2', 'Борис', 'Бариста', 'ILLY', 'да', '5913', '@maximowbo'],
    ['s3', 'Уволенный', 'Бариста', 'ILLY', 'нет', '6142', ''],
  ];
  const makeSheet = (rows) => ({
    getLastRow: () => rows.length,
    getDataRange: () => ({ getValues: () => rows.map((r) => r.slice()) }),
    getRange: () => ({ setValue: () => {}, setValues: () => {} }),
    appendRow: (r) => { rows.push(r); },
  });
  const sheets = { 'Сотрудники': makeSheet(staffRows), 'Настройки': makeSheet([['Ключ', 'Значение']]) };
  const ss = { getSheetByName: (n) => sheets[n] || null, getId: () => 'TEST_SS' };
  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in propsStore ? propsStore[k] : null),
        setProperty: (k, v) => { propsStore[k] = String(v); },
        deleteProperty: (k) => { delete propsStore[k]; },
        getProperties: () => Object.assign({}, propsStore),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (k in cacheStore ? cacheStore[k] : null),
        put: (k, v) => { cacheStore[k] = String(v); },
        remove: (k) => { delete cacheStore[k]; },
      }),
    },
    Utilities: {
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str)).digest()),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      formatDate: () => '2026-12-08',
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8'), sandbox);

  propsStore['STAFF_PIN_HASH_Алина'] = sandbox.hashPinV2_('4829');
  propsStore['STAFF_PIN_HASH_Борис'] = sandbox.hashPinV2_('5913');
  propsStore['STAFF_PIN_HASH_Уволенный'] = sandbox.hashPinV2_('6142');

  assert.throws(() => sandbox.handleAuthLogin_(ss, { role: 'staff', staffName: 'Алина', pin: '1234' }), /PIN_INVALID/);
  const alinaRes = sandbox.handleAuthLogin_(ss, { role: 'staff', staffName: 'Алина', pin: '4829' });
  assert.equal(alinaRes.ok, true, 'Алина must sign in with her personal PIN');
  assert.ok(alinaRes.sessionToken && alinaRes.sessionToken.startsWith('st_'), 'Алина must get valid sessionToken');

  const borisRes = sandbox.handleAuthLogin_(ss, { role: 'staff', staffName: 'Борис', pin: '5913' });
  assert.equal(borisRes.ok, true, 'Борис must sign in with his personal PIN');
  assert.ok(borisRes.sessionToken && borisRes.sessionToken.startsWith('st_'), 'Борис must get valid sessionToken');

  assert.throws(() => sandbox.handleAuthLogin_(ss, { role: 'staff', staffName: 'Уволенный', pin: '6142' }), /STAFF_DISABLED|PIN_INVALID/);
  assert.throws(() => sandbox.handleAuthLogin_(ss, { role: 'admin', pin: '1234' }), /PIN_INVALID|PIN_REQUIRED|AUTH_INVALID_PIN/);
});

test('v99.12.9 Race Guard, 24h Session & Mobile Fetch Retry: fresh PIN login never kicked out by in-flight pullNow', () => {
  const cs = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const gs = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');
  const idx = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');

  assert.ok(gs.includes('var SESSION_PERSIST_MS = 86400000'), 'GAS must persist sessions for 24h');
  assert.ok(cs.includes('if (latestTok && latestTok !== activeStaffTok)'), 'pullNow must never revoke a fresher staffToken');
  assert.ok(cs.includes("if (!activeStaffTok) activeStaffTok = getSession().staffToken || ''"), 'pullNow must re-read staffToken after await');
  assert.ok(idx.includes('if (authed && !curTok)'), 'onAuthRequired must not kick out user when valid staffToken exists');
});

test('v100.0.0 Fast Lock-Free PIN Login: authLogin retries SERVER_BUSY, autoLoginEmployee deduplicates startup calls, and GAS handleAuthLogin_ runs without ScriptLock', () => {
  const cs = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const gs = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');
  const idx = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');

  const authStart = gs.indexOf('function handleAuthLogin_(');
  const authBody = gs.slice(authStart, authStart + 5000);
  assert.equal(authBody.includes('getScriptLock'), false, 'GAS handleAuthLogin_ must stay lock-free without ScriptLock');
  assert.ok(cs.includes('SERVER_BUSY|LOCK|BUSY'), 'authLogin must auto-retry SERVER_BUSY');
  assert.ok(cs.includes('_autoLoginInFlight'), 'autoLoginEmployee must deduplicate concurrent startup calls');
  assert.ok(idx.includes('Сервер занят, повторите через пару секунд'), 'formatAuthError must translate SERVER_BUSY');
});

test('v99.12.9 Telegram @username Auto-Login: GAS Byte[] HMAC overload passes and logs in staff by @username / t.me/nick', () => {
  const botToken = '777123456:TEST_ILLY_BOT_TOKEN';
  const propsStore = { TG_BOT_TOKEN_SECRET: botToken };
  const cacheStore = {};
  const staffRows = [
    ['ID', 'Имя', 'Роль', 'Точка', 'Активен', 'PIN', 'TG ID'],
    ['s1', 'Даниил', 'Бариста', 'ILLY', 'да', '••', '@kdmtm'],
    ['s2', 'Борис', 'Бариста', 'ILLY', 'да', '••', 'https://t.me/maximowbo'],
  ];
  const makeSheet = (rows) => ({
    getLastRow: () => rows.length,
    getDataRange: () => ({ getValues: () => rows.map((r) => r.slice()) }),
    getRange: () => ({ setValue: () => {}, setValues: () => {} }),
    appendRow: (r) => { rows.push(r); },
  });
  const sheets = { 'Сотрудники': makeSheet(staffRows), 'Настройки': makeSheet([['Ключ', 'Значение']]) };
  const ss = { getSheetByName: (n) => sheets[n] || null, getId: () => 'TEST_SS' };
  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in propsStore ? propsStore[k] : null),
        setProperty: (k, v) => { propsStore[k] = String(v); },
        deleteProperty: (k) => { delete propsStore[k]; },
        getProperties: () => Object.assign({}, propsStore),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (k in cacheStore ? cacheStore[k] : null),
        put: (k, v) => { cacheStore[k] = String(v); },
        remove: (k) => { delete cacheStore[k]; },
      }),
    },
    Utilities: {
      newBlob: (str) => ({ getBytes: () => Array.from(Buffer.from(String(str), 'utf8')) }),
      computeHmacSha256Signature: (val, key) => {
        // Строгая имитация Google Apps Script: запрещаем (string, byte[])!
        if (typeof val === 'string' && Array.isArray(key)) {
          throw new Error('The parameters (String, number[]) do not match Utilities.computeHmacSha256Signature');
        }
        const vBuf = Array.isArray(val) ? Buffer.from(val) : Buffer.from(String(val), 'utf8');
        const kBuf = Array.isArray(key) ? Buffer.from(key) : Buffer.from(String(key), 'utf8');
        return Array.from(crypto.createHmac('sha256', kBuf).update(vBuf).digest());
      },
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str)).digest()),
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      formatDate: () => '17:05',
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8'), sandbox);

  const buildInitData = (userObj) => {
    const authDate = String(Math.floor(Date.now() / 1000));
    const userJson = JSON.stringify(userObj);
    const dataCheck = `auth_date=${authDate}
user=${userJson}`;
    const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
    const hash = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
    return `auth_date=${authDate}&user=${encodeURIComponent(userJson)}&hash=${hash}`;
  };

  const r1 = sandbox.handleAuthLogin_(ss, {
    role: 'staff', autoLogin: true, tgId: '900111', tgUsername: 'kdmtm',
    initData: buildInitData({ id: 900111, username: 'kdmtm' }),
  });
  assert.equal(r1.ok, true, '@kdmtm must auto-login cleanly');
  assert.equal(r1.staffName, 'Даниил');
  assert.ok(r1.sessionToken && r1.sessionToken.startsWith('st_'));

  const r2 = sandbox.handleAuthLogin_(ss, {
    role: 'staff', autoLogin: true, tgId: '900222', tgUsername: 'maximowbo',
    initData: buildInitData({ id: 900222, username: 'maximowbo' }),
  });
  assert.equal(r2.ok, true, 't.me/maximowbo must auto-login cleanly');
  assert.equal(r2.staffName, 'Борис');
});
