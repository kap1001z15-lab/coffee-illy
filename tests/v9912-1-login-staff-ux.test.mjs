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
  const bootJs = fs.readFileSync(path.join(ROOT, 'js', 'dashboard-boot.js'), 'utf8');
  for (const [, id] of dashHtml.matchAll(/<button[^>]*\sid="([^"]+)"/g)) {
    assert.ok(dashJs.includes(id) || bootJs.includes(id), `dashboard.html button #${id} must be wired`);
  }
  for (const [, act] of csJs.matchAll(/gasPost\(\s*['"]([a-z0-9_]+)['"]/g)) {
    assert.ok(gasCode.includes(`'${act}'`) || gasCode.includes(`"${act}"`), `GAS doPost must handle action "${act}"`);
  }
  assert.ok(gasCode.includes("if (typeof onOpen === 'function')"), 'RUN_ONE_CLICK_SETUP must guard onOpen()');
});

test('v99.12.4 Session & Sync Fix: no tokenless online login, auto-purge stuck bind_telegram_user, and @username (id) matching', () => {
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
