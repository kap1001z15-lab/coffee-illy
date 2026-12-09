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
const hasGas = fs.existsSync(gasPath);

function createGasHarness() {
  const propsStore = new Map();
  const cacheStore = new Map();
  const sheets = new Map();
  const tgOutbox = [];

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
    LockService: { getScriptLock: () => ({ waitLock: () => true, tryLock: () => true, releaseLock: () => {} }) },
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
        if (fmt === 'u') return String(dt.getDay() === 0 ? 7 : dt.getDay());
        return dt.toISOString();
      }
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }), atHour: () => ({ everyDays: () => ({ create: () => {} }) }) }) })
    },
    UrlFetchApp: {
      fetch: (_url, opts) => {
        try {
          const pl = JSON.parse((opts && opts.payload) || '{}');
          tgOutbox.push({ chat_id: pl.chat_id, text: pl.text });
        } catch (_) {}
        return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"result":{"message_id":1}}' };
      }
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(gasPath, 'utf8'), sandbox, { filename: 'Code.gs' });
  const sr = sandbox.INITIAL_SETUP_WITH_RANDOM_PIN('TEST_SHEET_ID');
  propsStore.set('TG_BOT_TOKEN_SECRET', '123456:TEST_TOKEN');
  propsStore.set('TG_CHAT_ID_SECRET', '999999');
  const admLogin = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'auth_login', role: 'admin', pin: sr.initialAdminPin }) } }).getContent());
  const chgRes = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'change_admin_pin', sessionToken: admLogin.sessionToken, oldPin: sr.initialAdminPin, newPin: '849271' }) } }).getContent());
  return { sandbox, mockSs, propsStore, tgOutbox, adminToken: chgRes.sessionToken || admLogin.sessionToken };
}

test('v100.6.0 Notifications: 06:45 pre_start_15 fires for 07:00 block even with legacy TG_QUIET_END=07:30, while 05:47 stays quiet', { skip: !hasGas }, () => {
  const { sandbox, mockSs } = createGasHarness();
  const ss = mockSs;
  sandbox.saveStaff_(ss, { name: 'Лаура «Темная»', role: 'Бариста', pin: '849271', tgId: '111111111', active: 'да' });
  sandbox.saveStaff_(ss, { name: 'Борис', role: 'Бариста', pin: '849271', tgId: '222222222', active: 'да' });
  sandbox.saveSetting_(ss, { id: 'TG_NOTIFY_PRE_START', value: 'да' });
  sandbox.saveSetting_(ss, { id: 'TG_QUIET_END', value: '07:30' });
  sandbox.saveSetting_(ss, { id: 'TG_QUIET_START', value: '23:30' });
  sandbox.saveDailyPlans_(ss, {
    plans: { 'Ср': { revenue: 2650, avgCheck: 33, checks: 80 } },
    roster: { 'Ср': 'Лаура «Темная» (07:30–22:30)' }
  });

  // Set Открытие window 07:00-11:00 and ensure it has tasks
  const blocks = sandbox.getChecklistBlocksFromSheet_(ss, sandbox.getSettingsMap_(ss)).map((b) => {
    if (b.name === 'Открытие') return Object.assign({}, b, { openTime: '07:00', deadline: '11:00', assignee: '' });
    if (b.name === 'Лайн Чек 2') return Object.assign({}, b, { openTime: '12:00', deadline: '16:00', assignee: 'Борис' });
    return Object.assign({}, b, { active: false });
  });
  sandbox.saveChecklistBlocks_(ss, { blocks });

  // 1. At 05:47 -> outside any block window -> quiet_hours
  const r547 = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-12-09', overrideTime: '05:47', overrideWeekday: 'Ср' });
  assert.equal(r547.quietHours, true, '05:47 with no active window must remain quiet');

  // 2. At 06:45 -> 15 min before 07:00 Открытие -> MUST notify Лаура ONLY, NOT Борис!
  const r645 = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-12-09', overrideTime: '06:45', overrideWeekday: 'Ср' });
  assert.ok(r645.sent.some((x) => x.block === 'Открытие' && x.stage === 'pre_start_15' && x.staff === 'Лаура «Темная»' && x.ok), 'Лаура must receive 06:45 pre_start_15 alert');
  assert.equal(r645.sent.some((x) => x.staff === 'Борис'), false, 'Off-shift Борис must NOT receive Открытие alert');
});

test('v100.6.0 Personal Assignment & Live Overrides: Boris Line Check cannot be closed by Laura; unscheduled shift override updates bootstrap & skips 0-task overdue', { skip: !hasGas }, () => {
  const { sandbox, mockSs, adminToken } = createGasHarness();
  const ss = mockSs;
  sandbox.saveStaff_(ss, { name: 'Лаура «Темная»', role: 'Бариста', pin: '849271', tgId: '111111111', active: 'да' });
  sandbox.saveStaff_(ss, { name: 'Борис', role: 'Бариста', pin: '849271', tgId: '222222222', active: 'да' });

  const today = sandbox.isoDate_();
  const wd = sandbox.getWeekdayRuV93_(new Date(), 'Europe/Chisinau');
  sandbox.saveDailyPlans_(ss, {
    plans: { [wd]: { revenue: 2650, avgCheck: 33, checks: 80 } },
    roster: { [wd]: 'Лаура «Темная» (07:30–22:30)' }
  });

  // Assign Лайн Чек 2 personally to Борис, and make Лайн Чек 1 have 0 tasks
  const shT = ss.getSheetByName('Задачи');
  const rowsT = shT.getDataRange().getValues();
  for (let i = rowsT.length - 1; i >= 1; i--) {
    if (String(rowsT[i][1] || '').trim().toLowerCase() === 'лайн чек 1') shT.deleteRow(i + 1);
  }
  shT.appendRow(['t_open_1', 'Открытие', '', 'Фото-селфи', 'Стандарт', 'да', 'Бариста', 'да']);
  shT.appendRow(['t_lc2_1', 'Лайн Чек 2', '', 'Проверка витрины', 'Стандарт', 'да', 'Бариста', 'да']);
  const blocks = sandbox.getChecklistBlocksFromSheet_(ss, sandbox.getSettingsMap_(ss)).map((b) => {
    if (b.name === 'Лайн Чек 2') return Object.assign({}, b, { openTime: '06:00', deadline: '21:00', assignee: 'Борис' });
    return b;
  });
  sandbox.saveChecklistBlocks_(ss, { blocks });

  // 1. Laura attempts to submit Лайн Чек 2 -> MUST BE FORBIDDEN
  const lauraRes = sandbox.submitChecklist_(ss, { block: 'Лайн Чек 2', userName: 'Лаура «Темная»', items: [] });
  assert.equal(lauraRes.ok, false);
  assert.match(String(lauraRes.error || ''), /FORBIDDEN.*Борис/);

  // 2. Even if an old sheet row has Лаура completing Лайн Чек 2, isBlockCompletedToday_ for Борис is FALSE
  const fakeChks = [{ date: today, block: 'Лайн Чек 2', who: 'Лаура «Темная»' }];
  assert.equal(sandbox.isBlockCompletedToday_(ss, fakeChks, today, 'Лайн Чек 2', 'Борис'), false);

  // 3. Manager delegates/adds Борис to today's shift in the moment via save_daily_overrides
  const ovRes = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'save_daily_overrides',
        sessionToken: adminToken,
        date: today,
        roster: ['Лаура «Темная»', 'Борис'],
        assignees: { 'Лайн Чек 2': 'Борис' }
      })
    }
  }).getContent());
  assert.equal(ovRes.ok, true, 'save_daily_overrides must succeed');

  const boot = sandbox.buildStaffBootstrapDto_(ss, { role: 'staff', staffName: 'Борис' }, 0, {});
  assert.ok(boot.todayShiftStaff.includes('Борис'), 'Bootstrap must include Борис in todayShiftStaff after live override');
  assert.equal(boot.dailyOverrides[today]?.assignees?.['Лайн Чек 2'], 'Борис');

  // 4. Overdue cron MUST skip 0-task Лайн Чек 1
  const cronRes = sandbox.cronCheckDeadlinesAndDigest({ ss, skipLock: true, ignoreQuietHours: true, overrideDate: today, overrideTime: '13:33', overrideWeekday: wd });
  assert.equal((cronRes.overdueSent || []).some((x) => x.block === 'Лайн Чек 1'), false, '0-task Лайн Чек 1 must NOT trigger false overdue');
});

test('v100.6.0 Frontend Static Contracts: Terminal isolates schedBlocks, Dashboard Planning has live overrides & preserves drag scroll', () => {
  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  assert.ok(idxJs.includes('function getEffectiveAssignee('), 'app-index.js missing getEffectiveAssignee');
  assert.ok(idxJs.includes('function isAuthedOnShiftToday('), 'app-index.js missing isAuthedOnShiftToday');
  assert.ok(idxJs.includes('schedBlocks.length ? schedBlocks.map('), 'Terminal Timeline must render ONLY schedBlocks, never unfiltered nc');
  assert.ok(idxJs.includes('namesMatchStaff(c.who, effA)'), 'findDoneToday must check assignee identity');

  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  assert.ok(dashJs.includes('id="btn-save-today-roster"'), 'Planning tab missing #btn-save-today-roster');
  assert.ok(dashJs.includes('class="ov-blk-sel"'), 'Planning tab missing per-checklist live delegation dropdowns');
  assert.ok(dashJs.includes('let _tasksModalRestoreScroll = 0;') && dashJs.includes('function openTasksModal(blk)'), 'openTasksModal must preserve scroll without breaking signature');
  assert.ok(dashJs.includes('taskListEl.scrollTop = Number(restoreScroll)'), 'openTasksModal must restore scrollTop after reorder');

  const cloudJs = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  assert.ok(cloudJs.includes('save_daily_overrides: 1'), 'ADMIN_ONLY_ACTIONS missing save_daily_overrides');
  assert.ok(cloudJs.includes('saveDailyOverrides: saveDailyOverrides'), 'API_OBJ missing saveDailyOverrides');
});
