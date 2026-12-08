import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { createStrictGasSandbox, ROOT } from './helpers/gas-mock.mjs';

function setupAdminAndStaff(env, staffSpec = []) {
  const sr = env.sandbox.INITIAL_SETUP_WITH_RANDOM_PIN('STRICT_TEST_SS');
  const l0 = env.post({ action: 'auth_login', role: 'admin', pin: sr.initialAdminPin });
  assert.equal(l0.ok, true);
  const ch = env.post({
    action: 'change_admin_pin',
    sessionToken: l0.sessionToken,
    oldPin: sr.initialAdminPin,
    newPin: '849271'
  });
  assert.equal(ch.ok, true);
  const adminToken = ch.sessionToken;
  for (const s of staffSpec) {
    const res = env.post(Object.assign({ action: 'save_staff', sessionToken: adminToken, active: 'да' }, s));
    assert.equal(res.ok, true, `Failed to save staff ${s.name}: ${JSON.stringify(res)}`);
  }
  return adminToken;
}

test('v100 1A: Lock-free auth_login, zero 1234 backdoor, no tgUsername spoof, isolated RL buckets & RESET_RATE_LIMITS', () => {
  const env = createStrictGasSandbox();
  setupAdminAndStaff(env, [
    { id: 'st_1', name: 'Соня', role: 'Бариста', pin: '4829', tgId: '@sonya_coffee' },
    { id: 'st_2', name: 'Макс Упр', role: 'Управляющий', pin: '7391', tgId: '888999' }
  ]);

  const locksBeforeLogin = env.getLockCount();

  // 1. Universal 1234 backdoor is completely removed
  const bad1234 = env.post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '1234' });
  assert.equal(bad1234.ok, false);
  assert.match(String(bad1234.error), /PIN_INVALID/);

  // 2. Spoofed body.tgUsername without valid HMAC initData rejected
  const spoofTg = env.post({ action: 'auth_login', role: 'staff', autoLogin: true, tgUsername: '@sonya_coffee' });
  assert.equal(spoofTg.ok, false);
  assert.match(String(spoofTg.error), /TG_AUTH_INVALID/);

  // 3. Valid barista login works and uses ZERO ScriptLock acquisitions
  const okStaff = env.post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '4829' });
  assert.equal(okStaff.ok, true);
  assert.equal(okStaff.role, 'staff');
  assert.ok(okStaff.sessionToken.startsWith('st_'));

  // 4. Valid manager login via role: 'manager'
  const okMgr = env.post({ action: 'auth_login', role: 'manager', staffName: 'Макс Упр', pin: '7391' });
  assert.equal(okMgr.ok, true);
  assert.equal(okMgr.role, 'manager');
  assert.equal(env.getLockCount(), locksBeforeLogin, 'All auth_login paths must execute lock-free without ScriptLock');

  // 5. Isolated rate-limit buckets: locking out staff does NOT lock out manager or admin
  for (let i = 0; i < 6; i++) {
    env.post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '0000' });
  }
  const lockedStaff = env.post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '4829' });
  assert.equal(lockedStaff.ok, false);
  assert.match(String(lockedStaff.error), /RATE_LIMIT/);

  const stillOkMgr = env.post({ action: 'auth_login', role: 'manager', staffName: 'Макс Упр', pin: '7391' });
  assert.equal(stillOkMgr.ok, true, 'Manager bucket must stay isolated from staff bucket');
  const stillOkAdmin = env.post({ action: 'auth_login', role: 'admin', pin: '849271' });
  assert.equal(stillOkAdmin.ok, true, 'Admin bucket must stay isolated from staff bucket');

  // 6. RESET_RATE_LIMITS immediately unlocks staff
  const rr = env.sandbox.RESET_RATE_LIMITS();
  assert.equal(rr.ok, true);
  const unlockedStaff = env.post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '4829' });
  assert.equal(unlockedStaff.ok, true);
});

test('v100 1A: Strict Byte[] UTF-8 Telegram initData HMAC (Cyrillic names & 24h freshness)', () => {
  const env = createStrictGasSandbox();
  setupAdminAndStaff(env, [
    { id: 'st_cyr', name: 'Алёна', role: 'Бариста', pin: '5839', tgId: '445566' }
  ]);
  const botToken = '999888777:STRICT_TEST_BOT_TOKEN';
  env.propsStore.set('TG_BOT_TOKEN_SECRET', botToken);

  const buildInit = (ageSec) => {
    const authDate = Math.floor(Date.now() / 1000) - ageSec;
    const userJson = JSON.stringify({ id: 445566, first_name: 'Алёна Кофе', username: 'alyona_coffee' });
    const check = `auth_date=${authDate}\nuser=${userJson}`;
    const secretKey = crypto.createHmac('sha256', Buffer.from('WebAppData', 'utf8')).update(Buffer.from(botToken, 'utf8')).digest();
    const hash = crypto.createHmac('sha256', secretKey).update(Buffer.from(check, 'utf8')).digest('hex');
    return `auth_date=${authDate}&user=${encodeURIComponent(userJson)}&hash=${hash}`;
  };

  // 23 hours old: MUST pass strict 86400s freshness + Byte[] UTF-8 HMAC
  const res23h = env.post({ action: 'auth_login', role: 'staff', autoLogin: true, tgId: '445566', initData: buildInit(23 * 3600) });
  assert.equal(res23h.ok, true, '23h initData with Cyrillic name must authenticate cleanly');
  assert.equal(res23h.staffName, 'Алёна');

  // > 24 hours old (86500s): MUST reject with EXPIRED_INIT_DATA
  const resExp = env.post({ action: 'auth_login', role: 'staff', autoLogin: true, tgId: '445566', initData: buildInit(86500) });
  assert.equal(resExp.ok, false);
  assert.match(String(resExp.error), /EXPIRED_INIT_DATA/);
});

test('v100 1A & Privacy: Manager role strips financials (days/shifts/productsByDate/plan/ttk.cost) & no pinHash leak', () => {
  const env = createStrictGasSandbox();
  const adminToken = setupAdminAndStaff(env, [
    { id: 'st_mgr', name: 'Макс Упр', role: 'Управляющий', pin: '7391' }
  ]);

  // Seed TTK with cost + sales/cash
  env.post({
    action: 'save_ttk',
    sessionToken: adminToken,
    id: 'ttk_latte',
    name: 'Латте',
    cat: 'Классика',
    vol: '250 мл (M)',
    price: 180,
    cost: 55,
    recipe: 'Эспрессо + молоко'
  });
  env.post({
    action: 'submit_cash',
    sessionToken: adminToken,
    date: '2026-12-08',
    cash: 2500,
    card: 3500,
    checks: 95,
    barista: 'Соня'
  });

  // Verify getStaffList_ never exposes pinHash
  const staffDto = env.sandbox.getStaffList_(env.ss);
  assert.equal(staffDto.some((s) => Object.prototype.hasOwnProperty.call(s, 'pinHash')), false, 'getStaffList_ must never expose pinHash');

  const mgrLogin = env.post({ action: 'auth_login', role: 'manager', staffName: 'Макс Упр', pin: '7391' });
  assert.equal(mgrLogin.ok, true);
  assert.equal(mgrLogin.role, 'manager');

  const dash = env.post({ action: 'dashboard', sessionToken: mgrLogin.sessionToken });
  assert.equal(dash.ok, true);
  assert.equal(dash.sessionRole, 'manager');
  assert.equal(dash.days.every((d) => d.revenue === 0 && d.expenses === 0 && d.outflow === 0), true, 'Manager dashboard days financials must be zeroed');
  assert.deepEqual(dash.shifts || [], []);
  assert.deepEqual(dash.productsByDate || {}, {});
  assert.equal(dash.plan, 0);

  const adm = env.post({ action: 'admin', sessionToken: mgrLogin.sessionToken });
  assert.equal(adm.ok, true);
  assert.equal(adm.cash.length, 0);
  const latte = (adm.ttk || []).find((t) => t.id === 'ttk_latte');
  assert.ok(latte);
  assert.equal(latte.cost, 0, 'Manager must receive stripped cost: 0 on TTK');
});

test('v100 3A: Zero DriveApp or UrlFetchApp RPC calls inside ScriptLock (photo, checklist+alert, backup, cron)', () => {
  const env = createStrictGasSandbox();
  const adminToken = setupAdminAndStaff(env, [
    { id: 'st_bar', name: 'Соня', role: 'Бариста', pin: '4829' }
  ]);
  env.propsStore.set('TG_BOT_TOKEN_SECRET', '999:FAKE_BOT_TOKEN');
  env.propsStore.set('TG_CHAT_ID_SECRET', '-100123456');

  const staffLogin = env.post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '4829' });
  const staffTok = staffLogin.sessionToken;

  // 1. upload_photo (DriveApp outside ScriptLock)
  const sampleB64 = Buffer.from('fake-jpeg-data').toString('base64');
  const phRes = env.post({
    action: 'upload_photo',
    sessionToken: staffTok,
    userName: 'Соня',
    block: 'Открытие',
    taskId: 't1',
    dataUri: 'data:image/jpeg;base64,' + sampleB64
  });
  assert.equal(phRes.ok, true, `upload_photo failed under strict no-RPC-in-lock mock: ${JSON.stringify(phRes)}`);
  assert.ok(phRes.fileId);

  // 2. submit_checklist with problem + URL -> triggers UrlFetchApp TG alert AFTER lock release
  const chkRes = env.post({
    action: 'submit_checklist',
    sessionToken: staffTok,
    block: 'Открытие',
    who: 'Соня',
    date: '2026-12-08',
    time: '08:20',
    items: [{ id: 't1', title: 'Кофемолка', photo_url: phRes.url, isIncident: true }],
    problems: 1
  });
  assert.equal(chkRes.ok, true);
  assert.equal(env.isLockHeld(), false);

  // 3. create_spreadsheet_backup -> DriveApp outside lock + PRIVATE access
  const bkRes = env.post({ action: 'create_spreadsheet_backup', sessionToken: adminToken });
  assert.equal(bkRes.ok, true);
  assert.equal(env.isLockHeld(), false);

  // 4. cronCheckDeadlinesAndDigest -> UrlFetchApp & DriveApp strictly outside lock
  assert.doesNotThrow(() => env.sandbox.cronCheckDeadlinesAndDigest());
  assert.equal(env.isLockHeld(), false);
});

test('v100 2A: Chunked CacheService handles >100KB payloads cleanly within 100KB per-chunk & 21600s TTL limits', () => {
  const env = createStrictGasSandbox();
  const bigObj = {
    rows: Array.from({ length: 1800 }, (_, i) => ({ id: i, txt: 'Coffeebreak_' + 'X'.repeat(60) }))
  };
  const ok = env.sandbox.cachePutJsonChunked_('TEST_BIG_ADMIN', bigObj, 300);
  assert.equal(ok, true, 'cachePutJsonChunked_ must succeed on >100KB payload under strict CacheService');
  const restored = env.sandbox.cacheGetJsonChunked_('TEST_BIG_ADMIN');
  assert.ok(restored && Array.isArray(restored.rows));
  assert.equal(restored.rows.length, 1800);
  assert.equal(restored.rows[1799].id, 1799);
});

test('v100 5A: cloud-sync.js SERVER_BUSY retry preserves sessionToken & links queued photoOpId into submit_checklist', async () => {
  const store = new Map();
  let loginCalls = 0;
  const posted = [];
  const win = { COFFEE_CONFIG: { API_URL: 'https://example.com/exec' }, addEventListener: () => {}, dispatchEvent: () => {} };
  const ctx = {
    window: win,
    navigator: { onLine: true },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    fetch: async (_url, opts) => {
      const body = JSON.parse(opts.body);
      posted.push(body);
      const makeRes = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj) });
      if (body.action === 'auth_login') {
        loginCalls++;
        if (loginCalls === 1) {
          return makeRes({ ok: false, error: 'SERVER_BUSY: Сервер занят' });
        }
        return makeRes({ ok: true, role: 'staff', staffName: 'Соня', sessionToken: 'st_retry_ok' });
      }
      if (body.action === 'upload_photo') {
        return makeRes({ ok: true, fileId: 'F100', url: 'https://drive.google.com/file/d/F100/view' });
      }
      return makeRes({ ok: true, rev: 42 });
    },
    setTimeout, clearTimeout, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map, Promise, console
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/cloud-sync.js'), 'utf8'), ctx);
  const api = ctx.window.CoffeeCloudV94;

  // Interactive authLogin retries SERVER_BUSY cleanly and keeps session
  const authRes = await api.authLogin('staff', { name: 'Соня', pin: '4829' });
  assert.equal(authRes.ok, true);
  assert.equal(loginCalls >= 2, true);
  assert.equal(api.getSession().staffToken, 'st_retry_ok');

  // Simulate offline photo + checklist referencing photo_op_id
  let offlineMode = true;
  Object.defineProperty(ctx.navigator, 'onLine', { get: () => !offlineMode });
  const up = await api.uploadMediaToDrive({ dataUri: 'data:image/jpeg;base64,AAAA', userName: 'Соня', block: 'Открытие', taskId: 't1' });
  assert.equal(up.queued, true);
  assert.ok(up.operationId);

  api.enqueueOp('submit_checklist', {
    block: 'Открытие',
    who: 'Соня',
    date: '2026-12-08',
    items: [{ id: 't1', title: 'Помол', photo_url: '', photo_op_id: up.operationId }]
  });

  offlineMode = false;
  const fl = await api.flushOutbox(true);
  assert.equal(fl.pending, 0);
  const sentChk = posted.find((p) => p.action === 'submit_checklist');
  assert.equal(sentChk.items[0].photo_url, 'https://drive.google.com/file/d/F100/view', 'flushOutbox must substitute photo_op_id URL');
});

test('v100 4A & 6A: pos-csv-parser handles thousands separators/refunds/dates and shared-ui handles XSS/task keys cleanly', () => {
  const csvCtx = { window: {}, console, Intl, Date, Math, Object, Array, String, Number, RegExp, Set, Map };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/pos-csv-parser.js'), 'utf8'), csvCtx);
  const csv = csvCtx.window.CoffeePosCsvV93;

  const sample = [
    'Дата;Кассир;Тип оплаты;Чек;Сумма',
    '2026-12-07 10:00;Соня;Наличные;101;"1 250,50"',
    '2026-12-07 10:15;Соня;Наличные;102;-50.50',
    '2026-12-08 11:00;Макс;Карта;103;300'
  ].join('\n');
  const parsed = csv.parsePosBatch([{ name: 'tx.csv', text: sample }]);
  assert.equal(parsed.days.length, 2, 'Multi-day transactions must group per tx.date');
  const d7 = parsed.days.find((d) => d.date === '2026-12-07');
  assert.ok(d7);
  assert.equal(d7.cash, 1200, 'Thousands separator 1 250.50 minus refund 50.50 must equal 1200');

  const shCtx = { window: {} };
  shCtx.window = shCtx;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/shared-ui.js'), 'utf8'), shCtx);
  const S = shCtx.CoffeeShared;
  assert.equal(S.esc('<script>"\'&'), '&lt;script&gt;&quot;&#39;&amp;');
  assert.equal(S.safeMediaUrl('javascript:alert(1)'), '');
  assert.equal(S.safeMediaUrl('http://insecure.example/x.jpg'), '');
  assert.equal(S.safeMediaUrl('https://drive.google.com/file/d/1234567890/view'), 'https://drive.google.com/file/d/1234567890/view');
  assert.equal(S.toMin('invalid'), 0);
  assert.equal(S.toMin('08:30'), 510);
  assert.ok(S.normTaskKey('Лайн Чек 1 (Фото)').includes('1'), 'normTaskKey must preserve digits');
  assert.equal(S.normTaskKey('Сделать фото стойки').includes('фото'), false, 'normTaskKey must strip Cyrillic фото cleanly');
  assert.ok(S.optList(['А', 'Б'], 'Кастом').includes('value="Кастом"'), 'optList must preserve unknown selected values');
});
