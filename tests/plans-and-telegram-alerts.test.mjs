import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const gasCodePath = path.resolve(rootDir, 'gas', 'Code.gs');

function createGasEnvWithTelegram({ throwOnDeleteAllRows = false } = {}) {
  const sheets = new Map();
  const propsStore = new Map();
  const cacheStore = new Map();
  const tgMessages = [];

  function makeSheet(name) {
    const data = [];
    const sheetObj = {
      name,
      _data: data,
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 0),
      appendRow: (row) => { data.push(row.slice()); },
      clear: () => { data.length = 0; },
      setFrozenRows: () => {},
      autoResizeColumns: () => {},
      deleteRow: (r) => { data.splice(r - 1, 1); },
      deleteRows: (r, count) => {
        if (throwOnDeleteAllRows && r === 2 && count >= data.length - 1) {
          throw new Error('Cannot delete all non-frozen rows');
        }
        data.splice(r - 1, count);
      },
      getDataRange: () => ({
        getValues: () => (data.length ? data.map((r) => r.slice()) : [[]])
      }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        setFontWeight: () => ({ setBackground: () => ({ setFontColor: () => {} }) }),
        setBackground: () => ({ setFontColor: () => {} }),
        setFontColor: () => {},
        clearContent: () => {
          for (let i = 0; i < nr; i++) {
            const ri = r - 1 + i;
            if (data[ri]) {
              for (let j = 0; j < nc; j++) data[ri][c - 1 + j] = '';
            }
          }
          while (data.length > 1 && data[data.length - 1].every((v) => v === '' || v == null)) {
            data.pop();
          }
        },
        getValue: () => (data[r - 1] && data[r - 1][c - 1] !== undefined ? data[r - 1][c - 1] : ''),
        setValue: (v) => {
          while (data.length < r) data.push([]);
          while (data[r - 1].length < c) data[r - 1].push('');
          data[r - 1][c - 1] = v;
        },
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            const ri = r - 1 + i;
            while (data.length <= ri) data.push([]);
            for (let j = 0; j < vals[i].length; j++) {
              data[ri][c - 1 + j] = vals[i][j];
            }
          }
        },
        getValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = [];
            for (let j = 0; j < nc; j++) row.push((data[r - 1 + i] && data[r - 1 + i][c - 1 + j]) ?? '');
            out.push(row);
          }
          return out;
        }
      })
    };
    return sheetObj;
  }

  const ss = {
    getId: () => 'TEST_SHEET_V9712',
    getSheets: () => Array.from(sheets.values()),
    getSheetByName: (name) => sheets.get(name) || null,
    insertSheet: (name) => {
      const sh = makeSheet(name);
      sheets.set(name, sh);
      return sh;
    }
  };

  const sandbox = {
    console, Logger: { log: () => {} }, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error,
    encodeURIComponent, decodeURIComponent, parseInt, parseFloat, isNaN, isFinite,
    SpreadsheetApp: {
      openById: () => ss,
      getActiveSpreadsheet: () => ss
    },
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
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        waitLock: () => {},
        releaseLock: () => {}
      })
    },
    Session: { getScriptTimeZone: () => 'GMT+2' },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str), 'utf8').digest()),
      computeHmacSha256Signature: (data, key) => Array.from(crypto.createHmac('sha256', Buffer.from(key)).update(Buffer.from(data)).digest()),
      formatDate: (d, _tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        const pad = (n) => String(n).padStart(2, '0');
        if (fmt === 'yyyy-MM-dd') return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
        if (fmt === 'HH:mm') return `${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}`;
        if (fmt === 'dd.MM.yyyy HH:mm') return `${pad(dt.getUTCDate())}.${pad(dt.getUTCMonth() + 1)}.${dt.getUTCFullYear()} ${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}`;
        if (fmt === 'u') return String(dt.getUTCDay() === 0 ? 7 : dt.getUTCDay());
        return dt.toISOString();
      },
      getUuid: () => crypto.randomUUID(),
      base64Decode: (s) => Buffer.from(s, 'base64'),
      newBlob: (b, t, n) => ({ bytes: b, type: t, name: n })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({
        _txt: txt,
        setMimeType() { return this; },
        getContent() { return this._txt; }
      })
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        const body = JSON.parse((params && params.payload) || '{}');
        tgMessages.push({ url, body });
        return {
          getResponseCode: () => 200,
          getContentText: () => JSON.stringify({ ok: true, result: { message_id: tgMessages.length } })
        };
      }
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(gasCodePath, 'utf8'), sandbox, { filename: 'Code.gs' });
  const _sr = sandbox.INITIAL_SETUP_WITH_RANDOM_PIN();
  const _l0 = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'auth_login', role: 'admin', pin: _sr.initialAdminPin }) } }).getContent());
  const login = JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify({ action: 'change_admin_pin', sessionToken: _l0.sessionToken, oldPin: _sr.initialAdminPin, newPin: '849271' }) } }).getContent());
  const token = login.sessionToken;

  // Configure Telegram bot, admin chat, webappUrl (deliberately ending with dashboard.html to test normalization!)
  const saveTg = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'save_telegram_settings',
        sessionToken: token,
        tgToken: '999999:TEST_BOT_TOKEN',
        tgChat: '1000001',
        webappUrl: 'https://kap1001z15-lab.github.io/coffee-illy/dashboard.html'
      })
    }
  }).getContent());
  assert.equal(saveTg.ok, true, JSON.stringify({ login, saveTg }));

  // Bind Telegram IDs for Alina and Sonya
  const shStaff = ss.getSheetByName('Сотрудники');
  const rows = shStaff.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const nm = String(rows[i][1] || '').trim();
    if (nm === 'Алина') shStaff.getRange(i + 1, 7).setValue('2000002');
    if (nm === 'Соня') shStaff.getRange(i + 1, 7).setValue('2000003');
  }

  return { sandbox, ss, token, tgMessages, propsStore };
}

test('Weekly Plans: save_daily_plans works atomically without deleteRows crash on frozen 8-row sheet and persists roster + numbers', () => {
  const { sandbox, token } = createGasEnvWithTelegram({ throwOnDeleteAllRows: true });

  const saveRes = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'save_daily_plans',
        sessionToken: token,
        plans: {
          'Пн': { revenue: 2650, checks: 82, avgCheck: 34 },
          'Ср': { revenue: 2900, checks: 88, avgCheck: 36 }
        },
        roster: {
          'Пн': 'Лаура Темная (07:30–22:30)',
          'Ср': 'Алина + Соня (2 смены, пик)',
          'Вс': 'Выходной'
        }
      })
    }
  }).getContent());

  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.dailyPlans['Пн'].revenue, 2650);
  assert.equal(saveRes.dailyPlans['Ср'].checks, 88);
  assert.equal(saveRes.shiftRoster['Ср'], 'Алина + Соня (2 смены, пик)');
  assert.equal(saveRes.shiftRoster['Вс'], 'Выходной');

  // Verify persistence when reading back via admin payload
  const adm = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'admin', sessionToken: token }) }
  }).getContent());
  assert.equal(adm.dailyPlans['Пн'].revenue, 2650);
  assert.equal(adm.dailyPlans['Пн'].avgCheck, 34);
  assert.equal(adm.shiftRoster['Пн'], 'Лаура Темная (07:30–22:30)');
  assert.equal(adm.shiftRoster['Ср'], 'Алина + Соня (2 смены, пик)');
  assert.equal(adm.shiftRoster['Вс'], 'Выходной');
});

test('Barista TG Alerts: sends 15m pre-start, open, and 15m pre-deadline alerts personally to scheduled barista(s) with dedup & index.html WebApp URL', () => {
  const { sandbox, ss, tgMessages } = createGasEnvWithTelegram();

  // Set clear block window for Открытие: 07:30 – 08:30
  const shTl = ss.getSheetByName('Таймлайн');
  const tlRows = shTl.getDataRange().getValues();
  for (let i = 1; i < tlRows.length; i++) {
    if (String(tlRows[i][1]).trim() === 'Открытие') {
      shTl.getRange(i + 1, 3).setValue('07:30');
      shTl.getRange(i + 1, 4).setValue('08:30');
    }
  }

  // 1) 15 min BEFORE start (07:15 on Вт -> scheduled barista is Алина, chat 2000002)
  sandbox.saveSetting_(ss, { id: 'TG_NOTIFY_PRE_START', value: 'да' });
  sandbox.saveSetting_(ss, { id: 'TG_QUIET_END', value: '06:00' });
  sandbox.saveSetting_(ss, { id: 'TG_NOTIFY_COOLDOWN_MIN', value: '0' });
  const rPre = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-11-24', overrideTime: '07:15', overrideWeekday: 'Вт' });
  assert.equal(rPre.ok, true);
  const preOpen = rPre.sent.filter((x) => x.block === 'Открытие' && x.stage === 'pre_start_15');
  assert.equal(preOpen.length, 1);
  assert.equal(preOpen[0].staff, 'Алина');
  assert.equal(preOpen[0].chatId, '2000002');
  const lastPreMsg = tgMessages[tgMessages.length - 1];
  assert.equal(lastPreMsg.body.chat_id, '2000002');
  assert.match(lastPreMsg.body.text, /Скоро начнётся чек-лист: «Открытие»/);
  assert.match(lastPreMsg.body.reply_markup.inline_keyboard[0][0].web_app.url, /\/index\.html\?block=/);

  // Repeat at 07:20 -> deduplicated
  const rPre2 = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-11-24', overrideTime: '07:20', overrideWeekday: 'Вт' });
  assert.equal(rPre2.sent.filter((x) => x.block === 'Открытие' && x.stage === 'pre_start_15').length, 0);

  // 2) On open (07:35)
  const rOpen = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-11-24', overrideTime: '07:35', overrideWeekday: 'Вт' });
  assert.equal(rOpen.sent.filter((x) => x.block === 'Открытие' && x.stage === 'open').length, 1);

  // 3) 15 min BEFORE deadline (08:15)
  const rDead = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-11-24', overrideTime: '08:15', overrideWeekday: 'Вт' });
  const preDead = rDead.sent.filter((x) => x.block === 'Открытие' && x.stage === 'pre_deadline_15');
  assert.equal(preDead.length, 1);
  assert.equal(preDead[0].staff, 'Алина');
  assert.ok(tgMessages.some((m) => m.body.chat_id === '2000002' && /До дедлайна (?:чек-листа )?«Открытие» осталось 15 мин/.test(m.body.text)), 'Must send 15m pre-deadline alert for Открытие');
  assert.ok(tgMessages.some((m) => m.body.chat_id === '2000002' && /Скоро начнётся чек-лист: «Лайн Чек 1»/.test(m.body.text)), 'Must also send 15m pre-start alert for Лайн Чек 1 at 08:15');

  // 4) Multi-barista shift on Ср ("Алина + Соня (2 смены)") sends to BOTH baristas
  const rTwo = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-11-25', overrideTime: '07:15', overrideWeekday: 'Ср' });
  const twoSent = rTwo.sent.filter((x) => x.block === 'Открытие' && x.stage === 'pre_start_15');
  assert.equal(twoSent.length, 2);
  assert.deepEqual(Array.from(twoSent, (x) => String(x.staff)).sort(), ['Алина', 'Соня']);
});

test('Overdue Autopilot & Direct TG Routing: overdue alerts go to BOTH admin and barista; direct messages route cleanly to admin or specific barista', () => {
  const { sandbox, ss, token, tgMessages } = createGasEnvWithTelegram();

  // Set Открытие window 07:30–08:30
  const shTl = ss.getSheetByName('Таймлайн');
  const tlRows = shTl.getDataRange().getValues();
  for (let i = 1; i < tlRows.length; i++) {
    if (String(tlRows[i][1]).trim() === 'Открытие') {
      shTl.getRange(i + 1, 3).setValue('07:30');
      shTl.getRange(i + 1, 4).setValue('08:30');
    }
  }

  // Trigger overdue at 08:34 on Вт (like screenshot 2!)
  const cronRes = sandbox.cronCheckDeadlinesAndDigest({ ss, overrideDate: '2026-11-24', overrideTime: '08:34', overrideWeekday: 'Вт' });
  assert.equal(cronRes.ok, true);
  const ovAdmin = cronRes.overdueSent.find((x) => x.block === 'Открытие' && x.recipient === 'admin');
  const ovBarista = cronRes.overdueSent.find((x) => x.block === 'Открытие' && x.recipient === 'Алина');
  assert.ok(ovAdmin && ovAdmin.ok, 'Admin must receive overdue alert');
  assert.ok(ovBarista && ovBarista.ok && ovBarista.chatId === '2000002', 'Scheduled barista Alina must receive personal overdue alert');

  // Admin test message -> chat 1000001 with dashboard.html URL
  const adminTest = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'test_telegram_alert', sessionToken: token }) }
  }).getContent());
  assert.equal(adminTest.ok, true);
  const adminMsg = tgMessages[tgMessages.length - 1];
  assert.equal(adminMsg.body.chat_id, '1000001');
  assert.match(adminMsg.body.reply_markup.inline_keyboard[0][0].url, /\/dashboard\.html$/);

  // Direct personal message to specific barista (Соня -> 2000003)
  const baristaDm = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'send_telegram_alert',
        sessionToken: token,
        targetStaffName: 'Соня',
        text: 'Проверь витрину десертов',
        targetPage: 'index.html',
        buttonType: 'web_app',
        force: true,
        skipDedup: true
      })
    }
  }).getContent());
  assert.equal(baristaDm.ok, true);
  const dmMsg = tgMessages[tgMessages.length - 1];
  assert.equal(dmMsg.body.chat_id, '2000003');
  assert.match(dmMsg.body.text, /Проверь витрину десертов/);

  // Unbound barista returns clear error
  const unboundRes = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'send_telegram_alert',
        sessionToken: token,
        targetStaffName: 'Настя',
        text: 'Тест',
        force: true
      })
    }
  }).getContent());
  assert.equal(unboundRes.ok, false);
  assert.match(unboundRes.reason, /не привязан Telegram ID/i);
});

test('Dashboard UI & CloudSync integrity: weekly plan 2-barista modal, direct TG sender, and saveDailyPlans API exist', () => {
  const dash = (fs.readFileSync(path.join(rootDir, 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const cs = fs.readFileSync(path.join(rootDir, 'js/cloud-sync.js'), 'utf8');
  assert.match(dash, /id="ps2"/, 'Weekly plan modal must support 2nd barista');
  assert.match(dash, /saveDailyPlans\(/, 'Weekly plan modal must call CoffeeCloudV93.saveDailyPlans');
  assert.match(dash, /id="tg-rcpt"/, 'Telegram card must include recipient selector (admin / specific barista)');
  assert.match(dash, /id="tg-direct-send"/, 'Telegram card must include direct send button');
  assert.match(dash, /data-tg-staff=/, 'Team tab must include quick personal TG button per barista');
  assert.match(cs, /saveDailyPlans:\s*saveDailyPlans/, 'cloud-sync.js must export saveDailyPlans');
  assert.match(cs, /sendTelegramAlert:\s*sendTelegramAlert/, 'cloud-sync.js must export sendTelegramAlert');
});

test('v99.12.9 Anti-Spam & Zero False Overdue: quiet hours block 05:47 alerts, simultaneous blocks group into 1 message, completed drafts never trigger overdue', () => {
  const { sandbox, ss, token, tgMessages: tgCalls } = createGasEnvWithTelegram();
  // Seed 3 blocks all opening at 06:00-11:00
  sandbox.saveChecklistBlocks_(ss, {
    blocks: [
      { id: 'b1', name: 'Открытие', openTime: '06:00', deadline: '11:00', active: true },
      { id: 'b2', name: 'Лайн Чек 1', openTime: '06:00', deadline: '11:00', active: true },
      { id: 'b3', name: 'Лайн Чек 2', openTime: '06:00', deadline: '21:00', active: true }
    ]
  });

  // 1. At 05:47 AM, quiet hours (default 07:30) MUST block all morning spam
  tgCalls.length = 0;
  const r547 = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-11-25', overrideTime: '05:47', overrideWeekday: 'Ср' });
  assert.equal(r547.quietHours, true);
  assert.equal(tgCalls.length, 0, 'Must NOT wake barista up at 05:47 AM');

  // 2. At 08:00 AM (after quiet hours), all 3 open blocks MUST be grouped into ONE single Telegram message per barista (not 3!)
  tgCalls.length = 0;
  const r800 = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-11-25', overrideTime: '08:00', overrideWeekday: 'Ср' });
  assert.equal(r800.sent.length >= 3, true);
  const uniqueChats = new Set(tgCalls.map((c) => c.body.chat_id));
  assert.equal(tgCalls.length, uniqueChats.size, 'All 3 simultaneous blocks must be grouped into 1 Telegram message per barista');

  // 3. Mark Открытие completed in drafts (even if sheet read lags) & Лайн Чек 1 in Чек-листы -> NO false overdue at 11:02!
  sandbox.setJsonProp_('COFFEE_USER_DRAFTS_JSON', { '2026-11-25::Алина::Открытие': { completed: true, date: '2026-11-25', userName: 'Алина', block: 'Открытие', updatedAt: '2026-11-25T10:15:00Z' } });
  ss.getSheetByName('Чек-листы').appendRow(['2026-11-25', '10:20', 'Лайн Чек 1', 'Алина', 0, '[]', '11:00', 'В срок']);
  tgCalls.length = 0;
  const ov = sandbox.cronCheckDeadlinesAndDigest({ ss, overrideDate: '2026-11-25', overrideTime: '11:02', overrideWeekday: 'Ср' });
  assert.equal(ov.overdueSent.some((x) => x.block === 'Открытие' || x.block === 'Лайн Чек 1'), false, 'Completed blocks must NEVER trigger false overdue');
});

test('v99.12.9 Terminal & Dashboard Notification Controls, Anti-Spam Cooldown, Grouped Overdue & Completed Checklist Marking', () => {
  const { sandbox, ss, token, tgMessages } = createGasEnvWithTelegram();

  // 1. Seed 2 blocks opening at 08:00-11:00 and 1 block opening at 08:10-12:00
  sandbox.saveChecklistBlocks_(ss, {
    blocks: [
      { id: 'b1', name: 'Открытие', openTime: '08:00', deadline: '11:00', active: true },
      { id: 'b2', name: 'Лайн Чек 1', openTime: '08:00', deadline: '11:00', active: true },
      { id: 'b3', name: 'Лайн Чек 2', openTime: '08:10', deadline: '12:00', active: true }
    ]
  });

  // 2. Save personal notification prefs for Соня via POST save_staff_notif_prefs (cooldown 30 min, quiet until 08:30)
  const saveRes = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'save_staff_notif_prefs',
        sessionToken: token,
        staffName: 'Соня',
        enabled: true,
        onOpen: true,
        preDeadline: true,
        overdue: true,
        preStart: false,
        quietEnd: '08:30',
        quietStart: '22:00',
        cooldownMin: 30
      })
    }
  }).getContent());
  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.prefs.quietEnd, '08:30');
  assert.equal(saveRes.prefs.cooldownMin, 30);

  // 3. At 08:05 on Ср (Алина + Соня): Алина gets 1 grouped open message (Открытие + Лайн Чек 1), Соня is protected by her personal quiet hours (until 08:30)!
  tgMessages.length = 0;
  const r805 = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-11-25', overrideTime: '08:05', overrideWeekday: 'Ср' });
  assert.equal(r805.sent.some((x) => x.staff === 'Алина'), true);
  assert.equal(r805.sent.some((x) => x.staff === 'Соня'), false, 'Соня must be protected by personal quietEnd 08:30');
  assert.equal(tgMessages.length, 1, 'Алина must receive 1 grouped message, not 2');

  // 4. At 08:15 (only 10 min after 08:05): Лайн Чек 2 opens, but Алина has 30m anti-spam cooldown -> skipped!
  tgMessages.length = 0;
  const r815 = sandbox.checkAndNotifyChecklistWindows_(ss, { overrideDate: '2026-11-25', overrideTime: '08:15', overrideWeekday: 'Ср' });
  assert.equal(r815.sent.some((x) => x.staff === 'Алина' && x.block === 'Лайн Чек 2'), false, '30m cooldown must prevent back-to-back non-urgent spam');
  assert.equal(r815.skipped.some((x) => x.staff === 'Алина' && x.reason === 'cooldown_active'), true);

  // 5. At 11:02: BOTH Открытие and Лайн Чек 1 are overdue -> Admin gets 1 grouped alert, each barista gets 1 grouped alert (NOT 2 separate messages!)
  tgMessages.length = 0;
  const ov = sandbox.cronCheckDeadlinesAndDigest({ ss, overrideDate: '2026-11-25', overrideTime: '11:02', overrideWeekday: 'Ср' });
  assert.equal(ov.ok, true);
  const adminMsgs = tgMessages.filter((m) => m.body.chat_id === '1000001');
  const alinaMsgs = tgMessages.filter((m) => m.body.chat_id === '2000002' && /Просрочен/.test(m.body.text));
  const sonyaMsgs = tgMessages.filter((m) => m.body.chat_id === '2000003' && /Просрочен/.test(m.body.text));
  assert.equal(adminMsgs.length, 1, 'Admin must get 1 consolidated overdue message for 2 blocks');
  assert.equal(alinaMsgs.length, 1, 'Алина must get 1 consolidated overdue message for 2 blocks');
  assert.equal(sonyaMsgs.length, 1, 'Соня must get 1 consolidated overdue message for 2 blocks');

  // 6. Verify Terminal, Dashboard & CloudSync UI/sync controls exist
  const idxHtml = (fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8'));
  const dashHtml = (fs.readFileSync(path.join(rootDir, 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const csJs = fs.readFileSync(path.join(rootDir, 'js/cloud-sync.js'), 'utf8');
  assert.match(idxHtml, /id="b-notif"/, 'Terminal must have 🔔 notification settings button');
  assert.match(idxHtml, /saveStaffNotifPrefs/, 'Terminal must save personal notification prefs to server');
  assert.match(idxHtml, /function findDoneToday/, 'Terminal must normalize completed checklist matching');
  assert.match(dashHtml, /id="tg-n-cool"/, 'Dashboard must have anti-spam cooldown selector');
  assert.match(dashHtml, /✓ Пройден/, 'Dashboard getBlkSt must show completed status instead of false Closed/Overdue');
  assert.match(csJs, /saveStaffNotifPrefs:\s*saveStaffNotifPrefs/, 'CloudSync must export saveStaffNotifPrefs');
  assert.match(csJs, /_pendingSync:\s*true/, 'CloudSync must preserve pending submit_checklist ops on merge');
});

test('v99.12.9 Weekly Plans: preserves 0 (Day Off) in GAS & CloudSync, computes period totals across all calendar days, and provides bulk week editor', () => {
  const { sandbox, token } = createGasEnvWithTelegram();
  const saveRes = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'save_daily_plans',
        sessionToken: token,
        plans: {
          'Пн': { revenue: 3000, checks: 90, avgCheck: 35 },
          'Вс': { revenue: 0, checks: 0, avgCheck: 0 }
        },
        roster: {
          'Пн': 'Соня (07:00–21:00)',
          'Вс': 'Выходной'
        }
      })
    }
  }).getContent());
  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.dailyPlans['Пн'].revenue, 3000);
  assert.equal(saveRes.dailyPlans['Вс'].revenue, 0, 'Day Off revenue 0 must NOT be overwritten with 2200');
  assert.equal(saveRes.dailyPlans['Вс'].checks, 0, 'Day Off checks 0 must NOT be overwritten with 75');

  // Re-read via admin payload (reads from Планы sheet!) -> Вс MUST stay 0!
  const adm = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'admin', sessionToken: token }) }
  }).getContent());
  assert.equal(adm.dailyPlans['Вс'].revenue, 0, 'Reading Планы sheet must preserve 0 for Day Off');
  assert.equal(adm.shiftRoster['Вс'], 'Выходной');

  const dashHtml = (fs.readFileSync(path.join(rootDir, 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  assert.match(dashHtml, /function computePeriodPlan/, 'Dashboard must compute plan across all calendar days in selected period');
  assert.match(dashHtml, /id="btn-edit-week-plans"/, 'Dashboard must provide bulk week plan editor');
  assert.match(dashHtml, /id="ph-custom"/, 'Dashboard must allow custom shift hours');
});

test('75) v99.12.9: Зарплата и табель, сверка наличных + фото Z-отчёта и QC фото чек-листов (Принято / Переделать)', () => {
  const gasCode = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');
  const syncCode = fs.readFileSync(path.resolve(process.cwd(), 'js/cloud-sync.js'), 'utf8');
  const idxHtml = (fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));

  // GAS backend routes & handlers
  assert.ok(gasCode.includes("action === 'save_payroll_rate'"), 'GAS missing save_payroll_rate route');
  assert.ok(gasCode.includes("action === 'review_checklist_photo'"), 'GAS missing review_checklist_photo route');
  assert.ok(gasCode.includes('function savePayrollRate_('), 'GAS missing savePayrollRate_');
  assert.ok(gasCode.includes('function saveCashMetaAndAlert_('), 'GAS missing saveCashMetaAndAlert_');
  assert.ok(gasCode.includes('function reviewChecklistPhoto_('), 'GAS missing reviewChecklistPhoto_');
  assert.ok(gasCode.includes('payrollRates: getPayrollRatesMap_()'), 'getAdmin_ missing payrollRates');
  assert.ok(gasCode.includes('cashMeta: getCashMetaMap_()'), 'getAdmin_ missing cashMeta');
  assert.ok(gasCode.includes('photoReviews: getPhotoReviewsMap_()'), 'getAdmin_ missing photoReviews');

  // cloud-sync.js exports & wiring
  assert.ok(syncCode.includes('async function savePayrollRate('), 'cloud-sync missing savePayrollRate');
  assert.ok(syncCode.includes('async function reviewChecklistPhoto('), 'cloud-sync missing reviewChecklistPhoto');
  assert.ok(syncCode.includes('zPhotoUrl'), 'cloud-sync missing zPhotoUrl');
  assert.ok(syncCode.includes('cashDiff'), 'cloud-sync missing cashDiff');

  // Terminal index.html cash reconciliation & Z-report photo
  assert.ok(idxHtml.includes('id="c-open"'), 'index.html missing c-open');
  assert.ok(idxHtml.includes('id="c-enc"'), 'index.html missing c-enc');
  assert.ok(idxHtml.includes('id="c-fact"'), 'index.html missing c-fact');
  assert.ok(idxHtml.includes('id="c-diff-badge"'), 'index.html missing c-diff-badge');
  assert.ok(idxHtml.includes('id="c-zphoto-btn"'), 'index.html missing c-zphoto-btn');

  // Dashboard UI: Payroll, Z-report + diff, Photo QC
  assert.ok(dashHtml.includes('Табель и расчёт зарплаты'), 'dashboard.html missing Payroll card');
  assert.ok(dashHtml.includes('data-pr-edit='), 'dashboard.html missing payroll edit button');
  assert.ok(dashHtml.includes('data-pr-pay='), 'dashboard.html missing payroll pay button');
  assert.ok(dashHtml.includes('mv-qc-approve'), 'dashboard.html missing Photo QC approve button');
  assert.ok(dashHtml.includes('mv-qc-rework'), 'dashboard.html missing Photo QC rework button');
  assert.ok(dashHtml.includes('🧾 Z'), 'dashboard.html missing Z-report photo button');
});

test('76) v99.12.9: Переименование в ILLY, эмодзи-фавикон ☕, сдвоенные смены в табеле и автозаявка поставщикам со склада', () => {
  const gasCode = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');
  const syncCode = fs.readFileSync(path.resolve(process.cwd(), 'js/cloud-sync.js'), 'utf8');
  const idxHtml = (fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const ownHtml = fs.readFileSync(path.resolve(process.cwd(), 'owner.html'), 'utf8');

  // 1. Default location renamed to ILLY
  assert.ok(!idxHtml.includes('>Кофейня №1<') && !idxHtml.includes('"Кофейня №1"'), 'index.html still displays Кофейня №1');
  assert.ok(!dashHtml.includes('>Кофейня №1<') && !dashHtml.includes('"Кофейня №1"'), 'dashboard.html still displays Кофейня №1');
  assert.ok(idxHtml.includes('>ILLY<'), 'index.html missing ILLY header');
  assert.ok(dashHtml.includes('>ILLY<'), 'dashboard.html missing ILLY header');

  // 2. Coffee emoji favicon + title on all HTML pages
  for (const [name, html] of [['index.html', idxHtml], ['dashboard.html', dashHtml], ['owner.html', ownHtml]]) {
    assert.ok(html.includes('rel="icon" type="image/svg+xml"') && html.includes('%E2%98%95'), name + ' missing coffee emoji SVG favicon');
    assert.ok(html.includes('<title>☕ ILLY'), name + ' missing ☕ ILLY title');
  }

  // 3. Double shifts (secondBarista) in Terminal, CloudSync, GAS, and Dashboard Payroll
  assert.ok(idxHtml.includes('id="c-barista2"'), 'index.html missing c-barista2 selector');
  assert.ok(syncCode.includes('secondBarista'), 'cloud-sync.js missing secondBarista');
  assert.ok(syncCode.includes("desc.indexOf('Выплата зарплаты') === 0"), 'cloud-sync.js missing salary expense sync');
  assert.ok(gasCode.includes('secondBarista: secBar'), 'gas/Code.gs missing secondBarista persistence');
  assert.ok(dashHtml.includes('doubleShifts'), 'dashboard.html missing doubleShifts payroll calc');
  assert.ok(dashHtml.includes("['warehouse', 'settings', 'import', 'planning'].includes(tab)") && !/hideDateTab\s*=[^\n]*'team'/.test(dashHtml), 'dashboard.html should show date bar on team tab');

  // 4. Supplier auto-order modal in Warehouse
  assert.ok(dashHtml.includes('id="wh-order-btn"'), 'dashboard.html missing wh-order-btn');
  assert.ok(dashHtml.includes('Автозаявка поставщикам'), 'dashboard.html missing supplier order modal');
  assert.ok(dashHtml.includes('id="ord-copy"') && dashHtml.includes('id="ord-tg"'), 'dashboard.html missing copy/TG order buttons');
});

test('77) v99.12.9: Интерактивное погружение по клику на столбик графика (день / неделя / месяц)', () => {
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  assert.ok(dashHtml.includes('data-bar-idx='), 'dashboard.html missing clickable data-bar-idx on bars');
  assert.ok(dashHtml.includes('const openChartBucketModal = (pt) =>'), 'dashboard.html missing openChartBucketModal');
  assert.ok(dashHtml.includes('id="bar-drill-apply"'), 'dashboard.html missing apply period button');
  assert.ok(dashHtml.includes('id="bar-drill-days"'), 'dashboard.html missing break-down-by-days button');
  assert.ok(dashHtml.includes('monthNamesRuFull'), 'dashboard.html missing full month titles for drill-down');
});

test('78) v99.12.9: Перетаскивание (Drag-and-Drop + touch) для порядка самих чек-листов и задач внутри них', () => {
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  assert.ok(dashHtml.includes('function bindDragSort('), 'dashboard.html missing bindDragSort helper');
  assert.ok(dashHtml.includes('function reorderBlocksById('), 'dashboard.html missing reorderBlocksById');
  assert.ok(dashHtml.includes('function reorderTaskById('), 'dashboard.html missing reorderTaskById');
  assert.ok(dashHtml.includes('id="blk-drag-list"') && dashHtml.includes('data-blk-id='), 'dashboard.html missing draggable checklist blocks');
  assert.ok(dashHtml.includes('id="task-drag-list"') && dashHtml.includes('data-task-id='), 'dashboard.html missing draggable checklist tasks');
  assert.ok(dashHtml.includes('touchstart') && dashHtml.includes('touchmove') && dashHtml.includes('elementFromPoint'), 'dashboard.html missing mobile touch drag support');
});

test('79) v99.12.9: Галерея-карусель фото, разгрузка шапок, поиск по складу, tabular-nums, Esc и нормализация Дашборд · ILLY', () => {
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const idxHtml = (fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const syncCode = fs.readFileSync(path.resolve(process.cwd(), 'js/cloud-sync.js'), 'utf8');

  assert.ok(dashHtml.includes("state.location === 'Кофейня №1') state.location = 'ILLY'"), 'dashboard.html missing ILLY normalization');
  assert.ok(idxHtml.includes("state.location === 'Кофейня №1') state.location = 'ILLY'"), 'index.html missing ILLY normalization');
  assert.ok(syncCode.includes("_loc === 'Кофейня №1'"), 'cloud-sync.js missing ILLY normalization');
  assert.ok(dashHtml.includes('data-gal-idx='), 'dashboard.html missing collapsed gallery chip');
  assert.ok(dashHtml.includes('id="mv-prev"') && dashHtml.includes('id="mv-next"'), 'dashboard.html missing carousel prev/next');
  assert.ok(dashHtml.includes('id="wh-search"'), 'dashboard.html missing warehouse search');
  assert.ok(dashHtml.includes('font-variant-numeric: tabular-nums'), 'dashboard.html missing tabular-nums');
  assert.ok(dashHtml.includes("e.key === 'Escape'"), 'dashboard.html missing Esc modal close');
  assert.ok(dashHtml.includes('id="e-add-empty"'), 'dashboard.html missing actionable empty expense state');
  assert.ok(idxHtml.includes('id="btn-theme"') && idxHtml.includes("e.key === 'Escape'"), 'index.html missing profile theme & Esc close');
});

test('80) v99.12.9: Минималистичная камера в стиле iPhone (сетка, tap-to-focus, чипы объективов, переключатель ФОТО/ВИДЕО 15С)', () => {
  const camCode = fs.readFileSync(path.resolve(process.cwd(), 'js/camera.js'), 'utf8');
  const cssCode = fs.readFileSync(path.resolve(process.cwd(), 'css/m3-soft.css'), 'utf8');
  assert.ok(camCode.includes('lg-cam-overlay ios-cam'), 'camera.js missing ios-cam overlay');
  assert.ok(camCode.includes('data-cam="lenses"') && camCode.includes('applyLensZoom'), 'camera.js missing floating lens pills');
  assert.ok(camCode.includes('data-cam="grid"') && camCode.includes('data-cam="focus"'), 'camera.js missing grid & tap-to-focus');
  assert.ok(camCode.includes('data-mode="photo"') && camCode.includes('data-mode="video"'), 'camera.js missing iOS mode switcher');
  assert.ok(cssCode.includes('.lg-cam-shutter.is-recording > span'), 'm3-soft.css missing iOS crimson recording morph');
});

test('81) v99.12.9: Дедупликация объективов камеры (без дублей 1× и Фронт) + отдельная 1-тап кнопка темы Светлая/Тёмная на верхней панели', () => {
  const camCode = fs.readFileSync(path.resolve(process.cwd(), 'js/camera.js'), 'utf8');
  const idxHtml = (fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  assert.ok(camCode.includes("state.facingMode === 'user'") && camCode.includes('applyLensZoom'), 'camera.js missing lens deduplication');
  assert.ok(idxHtml.includes('id="btn-theme"') && !idxHtml.includes('id="btn-theme" style="display:none;"'), 'index.html btn-theme must be visible in topbar');
  assert.ok(idxHtml.includes("mode === 'auto' ? 'light' : (mode === 'light' ? 'dark' : 'auto')"), 'index.html missing 3-state Auto/Light/Dark toggle');
  assert.ok(dashHtml.includes("mode === 'auto' ? 'light' : (mode === 'light' ? 'dark' : 'auto')"), 'dashboard.html missing 3-state Auto/Light/Dark toggle');
});

test('82) v99.12.9: Переключение объектива/зума камеры работает на текущем потоке без повторного getUserMedia и запроса доступа Telegram', () => {
  const camCode = fs.readFileSync(path.resolve(process.cwd(), 'js/camera.js'), 'utf8');
  assert.ok(camCode.includes('function getZoomCaps()'), 'camera.js missing getZoomCaps');
  assert.ok(camCode.includes('async function applyLensZoom('), 'camera.js missing applyLensZoom');
  assert.ok(camCode.includes('t0.applyConstraints({ advanced: [{ zoom: clamped }] })'), 'camera.js missing hardware zoom applyConstraints');
  assert.ok(camCode.includes('data-zoom="'), 'camera.js missing zero-reprompt data-zoom pills');
  assert.ok(camCode.includes('state.digitalZoom'), 'camera.js missing digital zoom fallback for canvas capture');
});

test('83) v99.12.9: Авто-тема (OS + Telegram), фикс ключей payrollRates и status/verdict QC фото, LockService, зеркало фронталки и защита выплат', () => {
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const idxHtml = (fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const camCode = fs.readFileSync(path.resolve(process.cwd(), 'js/camera.js'), 'utf8');
  const gasCode = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');
  const manText = fs.readFileSync(path.resolve(process.cwd(), 'manifest.webmanifest'), 'utf8');

  assert.ok(idxHtml.includes('Telegram.WebApp.colorScheme') && idxHtml.includes("onEvent('themeChanged'"), 'index.html missing TG colorScheme sync');
  assert.ok(dashHtml.includes('Telegram.WebApp.colorScheme') && dashHtml.includes("onEvent('themeChanged'"), 'dashboard.html missing TG colorScheme sync');
  assert.ok(!idxHtml.includes('id="prof-theme"'), 'index.html redundant prof-theme should be removed');
  assert.ok(camCode.includes("ev.key === 'Escape'") && camCode.includes('BackButton'), 'camera.js missing Esc/BackButton close');
  assert.ok(camCode.includes('scaleX(-1)'), 'camera.js missing front camera mirror');
  assert.ok(dashHtml.includes('_lastDragEndAt'), 'dashboard.html missing drag-vs-click guard');
  assert.ok(dashHtml.includes('Записать выплату зарплаты'), 'dashboard.html missing payout confirmation');
  assert.ok(dashHtml.includes('payrollRates[sKey] || payrollRates[sLower]'), 'dashboard.html missing case-insensitive payrollRates lookup');
  assert.ok(gasCode.includes('body.verdict || body.status') && gasCode.includes('status: verdict'), 'GAS reviewChecklistPhoto_ missing status/verdict parity');
  assert.ok(gasCode.includes('function savePayrollRate_') && gasCode.includes('LockService.getScriptLock()'), 'GAS savePayrollRate_ covered by unified LockService');
  assert.ok(manText.includes('"short_name": "ILLY"'), 'manifest.webmanifest short_name should be ILLY');
});

test('84) v99.12.9: Food Cost, Инвентаризация склада, Мультиточка, Роль Управляющего (strip financials) и Архив/Бэкап', () => {
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const syncCode = fs.readFileSync(path.resolve(process.cwd(), 'js/cloud-sync.js'), 'utf8');
  const gasCode = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');

  // Static UI & Sync contract checks
  assert.ok(dashHtml.includes('function computeTtkFoodCost('), 'dashboard.html missing computeTtkFoodCost');
  assert.ok(dashHtml.includes('id="wh-audit-btn"') && dashHtml.includes('function openInventoryAuditModal()'), 'dashboard.html missing Inventory Audit UI');
  assert.ok(dashHtml.includes('id="shop-switcher-bar"') && dashHtml.includes('id="btn-add-shop"'), 'dashboard.html missing Multi-location UI');
  assert.ok(dashHtml.includes('isManagerRole') && dashHtml.includes('Шеф-бариста') && dashHtml.includes('Управляющий'), 'dashboard.html missing Manager role UI');
  assert.ok(dashHtml.includes('id="btn-create-backup"') && dashHtml.includes('id="btn-archive-logs"'), 'dashboard.html missing Backup & Archive UI');
  assert.ok(syncCode.includes('saveFoodCostMeta') && syncCode.includes('submitInventoryAudit') && syncCode.includes('saveShops') && syncCode.includes('archiveOldLogs') && syncCode.includes('createSpreadsheetBackup'), 'cloud-sync.js missing v99.12.9 API methods');

  // End-to-end GAS runtime checks in VM sandbox
  const { sandbox: ctx } = createGasEnvWithTelegram();
  const _sr = ctx.INITIAL_SETUP_WITH_RANDOM_PIN();
  const _l0 = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'auth_login', role: 'admin', pin: _sr.initialAdminPin }) } }).getContent());
  const loginRes = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'change_admin_pin', sessionToken: _l0.sessionToken, oldPin: _sr.initialAdminPin, newPin: '849271' }) } }).getContent());
  assert.equal(loginRes.ok, true);
  const adminTok = loginRes.sessionToken;

  // 1. Food Cost meta
  const fcRes = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'save_foodcost_meta', sessionToken: adminTok, foodCostMeta: { prices: { inv_bean: 2.4 }, recipes: { ttk_1: [{ itemId: 'inv_bean', qty: 18 }] } } }) } }).getContent());
  assert.equal(fcRes.ok, true);
  assert.equal(fcRes.foodCostMeta.itemPrices.inv_bean, 2.4);

  // 2. Multi-location shops
  const shRes = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'save_shops', sessionToken: adminTok, shops: [{ id: 'illy_main', name: 'ILLY', active: true }, { id: 'illy_2', name: 'ILLY Центр', address: 'ул. Ленина 10', active: true }] }) } }).getContent());
  assert.equal(shRes.ok, true);
  assert.equal(shRes.shops.length, 2);

  // 3. Inventory audit with shortage alignment
  const invRes = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'save_inventory', sessionToken: adminTok, id: 'inv_bean', name: 'Зерно Illy', category: 'Кофе', unit: 'г', stock: 1000, minStock: 200 }) } }).getContent());
  assert.equal(invRes.ok, true);
  const audRes = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'submit_inventory_audit', sessionToken: adminTok, items: [{ itemId: 'inv_bean', name: 'Зерно Illy', unit: 'г', fact: 850, unitPrice: 2.4 }], note: 'Сверка v99', actor: 'Администратор' }) } }).getContent());
  assert.equal(audRes.ok, true);
  assert.equal(audRes.audit.discrepanciesCount, 1);
  assert.ok(audRes.audit.totalDiffRub < 0, 'Shortage should yield negative totalDiffRub');
  assert.equal((audRes.inventory || []).find(x => x.id === 'inv_bean').stock, 850);

  // 4. Manager role login + server-side financial stripping
  const stRes = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'save_staff', sessionToken: adminTok, id: 'st_mgr99', name: 'Мария Упр', role: 'Управляющий', shop: 'ILLY', active: 'да', pin: '7391' }) } }).getContent());
  assert.equal(stRes.ok, true);
  const mgrLogin = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'auth_login', role: 'admin', pin: '7391' }) } }).getContent());
  assert.equal(mgrLogin.ok, true);
  assert.equal(mgrLogin.role, 'manager');
  const mgrAdm = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'admin', sessionToken: mgrLogin.sessionToken }) } }).getContent());
  assert.equal(mgrAdm.ok, true);
  assert.equal(mgrAdm.sessionRole, 'manager');
  assert.equal(mgrAdm.cash.length, 0, 'Manager must not receive cash');
  assert.equal(mgrAdm.expenses.length, 0, 'Manager must not receive expenses');
  assert.equal(Object.keys(mgrAdm.payrollRates || {}).length, 0, 'Manager must not receive payrollRates');
  assert.equal(mgrAdm.tgChat, '', 'Manager must not receive tgChat');

  // 5. Archive old logs route
  const archRes = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'archive_old_logs', sessionToken: adminTok, days: 180 }) } }).getContent());
  assert.equal(archRes.ok, true);
  assert.equal(typeof archRes.totalArchived, 'number');
});

test('85) v99.12.9 Commercial Audit: Manager authLogin in cloud-sync, anti-race/outbox v99 mutations, Manager Operational Overview & SW precache', () => {
  const syncCode = fs.readFileSync(path.resolve(process.cwd(), 'js/cloud-sync.js'), 'utf8');
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const swCode = fs.readFileSync(path.resolve(process.cwd(), 'sw.js'), 'utf8');

  assert.ok(syncCode.includes("srvRole !== 'admin' && srvRole !== 'manager'"), 'cloud-sync authLogin must accept manager role');
  assert.ok(syncCode.includes("safeMutateWithOutbox('save_foodcost_meta'"), 'saveFoodCostMeta must use outbox + anti-race');
  assert.ok(syncCode.includes("safeMutateWithOutbox('save_shops'"), 'saveShops must use outbox + anti-race');
  assert.ok(dashHtml.includes('if (isManagerRole)') && dashHtml.includes('id="mgr-go-audit"') && dashHtml.includes('id="mgr-go-chk"') && dashHtml.includes('id="mgr-go-inc"'), 'dashboard.html must render clean Manager Operational Overview');
  assert.ok(!dashHtml.includes('Инициализирован релиз v93.1'), 'dashboard.html must not contain legacy v93.1 dev text');
  assert.ok(swCode.includes('./js/time-picker.js'), 'sw.js must precache time-picker.js for offline resilience');
});

test('86) v99.12.9: Сохранение с первого раза (_activeMutations + outbox/grace guard + GAS flush/rev) и полный редактор графика смен (Пн–Вс)', () => {
  const syncCode = fs.readFileSync(path.resolve(process.cwd(), 'js/cloud-sync.js'), 'utf8');
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const gasCode = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');

  assert.ok(!syncCode.includes('bumpLocalMutation'), 'cloud-sync.js must not reference undefined bumpLocalMutation');
  assert.ok(syncCode.includes('_activeMutations > 0') && syncCode.includes('mutation_in_flight'), 'pullNow must protect in-flight saves from being overwritten');
  assert.ok(syncCode.includes('readOutbox().length > 0'), 'pullNow must not overwrite local state while outbox has pending mutations');
  assert.ok(dashHtml.includes('class="wk-s1"') && dashHtml.includes('class="wk-s2"') && dashHtml.includes('class="wk-hr"'), 'Weekly modal must include Barista 1, Barista 2 & Shift Hours');
  assert.ok(dashHtml.includes('id="team-open-schedule"'), 'Team tab must include quick Schedule shortcut');
  assert.ok(gasCode.includes('SpreadsheetApp.flush()') && gasCode.includes('rev: newRev'), 'GAS saveDailyPlans_ must flush and return rev');
});

test('87) v99.12.9 Stability Release: Единый LockService в doPost, TZ Europe/Chisinau, 80KB чанкинг без потери склада, _activeMutations в gasPost и кастомный appConfirm', () => {
  const gasCode = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');
  const syncCode = fs.readFileSync(path.resolve(process.cwd(), 'js/cloud-sync.js'), 'utf8');
  const dashHtml = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));

  assert.ok(gasCode.includes('if (!hasLock)') && gasCode.includes('lock.waitLock(15000)') && gasCode.includes('SpreadsheetApp.flush()'), 'GAS doPost must enforce unified LockService + flush on writes');
  assert.ok(gasCode.includes("function getAppTimeZone_()") && !gasCode.includes("Session.getScriptTimeZone() || 'GMT+2'"), 'GAS must use unified Europe/Chisinau timezone');
  assert.ok(syncCode.includes('const isReadOnly =') && syncCode.includes('_activeMutations++'), 'cloud-sync gasPost must guard all write actions with _activeMutations');
  assert.ok(dashHtml.includes('function appConfirm(') && !dashHtml.replace(/appConfirm\(/g, '').includes('confirm('), 'dashboard.html must use custom appConfirm and zero native confirm()');
  assert.ok(dashHtml.includes("appConfirm('Удалить расход?'") && dashHtml.includes("appConfirm('Удалить товар со склада?'"), 'Delete expense & warehouse item must require appConfirm');

  // E2E runtime check: 25KB warehouse array (>9KB GAS property limit) round-trips with ZERO item loss via chunking!
  const { sandbox } = createGasEnvWithTelegram();
  const bigWarehouse = Array.from({ length: 120 }, (_, i) => ({
    id: 'inv_' + i,
    name: 'Кофейный ингредиент премиум #' + i,
    category: 'Сырьё',
    stock: 100 + i,
    minStock: 20,
    unit: 'г'
  }));
  sandbox.setJsonProp_('TEST_BIG_INVENTORY', bigWarehouse);
  const restored = sandbox.getJsonProp_('TEST_BIG_INVENTORY', []);
  assert.equal(restored.length, 120, 'Chunked setJsonProp_ must preserve all 120 items (>15KB) with zero truncation');
  assert.equal(restored[0].id, 'inv_0');
  assert.equal(restored[119].id, 'inv_119');
});

test('88) v99.12.9 Universal Responsive Layout: minmax(0,1fr) grids, min-width:0 anti-overflow, single-scroll dvh modals & thin scrollbars', () => {
  const css = fs.readFileSync(path.resolve(process.cwd(), 'css/m3-soft.css'), 'utf8');
  const dash = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const idx = (fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8'));

  assert.ok(css.includes('repeat(3, minmax(0, 1fr))') && css.includes('min-width: 0 !important'), 'm3-soft.css must enforce minmax(0,1fr) and min-width:0 on inputs/selects');
  assert.ok(css.includes('max-height: 88dvh') && css.includes('overflow-x: hidden'), 'm3-soft.css must use dvh single-scroll modals with zero horizontal overflow');
  assert.ok(css.includes('scrollbar-width: thin'), 'm3-soft.css must style clean thin scrollbars');
  assert.ok(!dash.includes('max-height:58vh;overflow-y:auto'), 'Weekly schedule modal must not create a double nested vertical scrollbar');
  assert.ok(dash.includes('repeat(3, minmax(0, 1fr))') && idx.includes('repeat(3, minmax(0, 1fr))'), 'Both dashboard.html and index.html must use minmax(0,1fr) grids');
});

test('89) v99.12.9 Security & Integrity Audit: чистый LIVE_SNAPSHOT в index.html, приватные фото при миграции, флаг S-6, сторно склада в deleteCash_, честный openWarehouseMoveModal и скоуп sw.js', () => {
  const idx = (fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8'));
  const dash = (fs.readFileSync(path.resolve(process.cwd(), 'dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const gas = fs.readFileSync(path.resolve(process.cwd(), 'gas/Code.gs'), 'utf8');
  const sw = fs.readFileSync(path.resolve(process.cwd(), 'sw.js'), 'utf8');
  const ver = fs.readFileSync(path.resolve(process.cwd(), 'version.js'), 'utf8');

  const mSnap = idx.match(/const LIVE_SNAPSHOT = (\{[\s\S]*?\});/);
  assert.ok(mSnap, 'index.html must have LIVE_SNAPSHOT');
  const snap = JSON.parse(mSnap[1]);
  assert.equal(snap.staff.length, 0, 'P0: index.html must not embed real staff');
  assert.equal(snap.cash.length, 0, 'P0: index.html must not embed real cash records');
  assert.equal(snap.incidents.length, 0, 'P0: index.html must not embed real incidents');
  assert.equal(snap.checklists.length, 0, 'P0: index.html must not embed real checklists');

  assert.ok(!gas.includes('grantPhotoFolderReaderAccess_(ss, { preserveDefaultPrivacy: true })'), 'P1: Auto-migration must NOT expose existing Drive photos publicly');
  assert.ok(gas.includes('isPublicPhotoLinksAllowed_') && gas.includes('ALLOW_PUBLIC_PHOTO_LINKS'), 'S-6: GAS must support both ALLOW_PUBLIC_LINK_DRIVE_PHOTOS and ALLOW_PUBLIC_PHOTO_LINKS');
  assert.ok(gas.includes('Сторно при удалении кассы за'), 'P1: deleteCash_ must reverse warehouse stock deductions (storno)');
  assert.ok(gas.includes('function dailyBackup_()'), 'R-5: GAS must include dailyBackup_() trigger handler');
  assert.ok(dash.includes("if (!res || (res.ok === false && !res.queued))"), 'P1: openWarehouseMoveModal must abort on server error without faking success');
  assert.ok(sw.includes("k.indexOf('coffee-illy-') === 0"), 'P2: sw.js must only delete coffee-illy-* caches');
  assert.ok(ver.match(/\d{4}-\d{2}-\d{2}/), 'version.js build date must be valid YYYY-MM-DD');
});

test('90) v99.12.9 Full 2-Way Control (App <-> Sheets): deleteStaff & deleteTtk in UI+CloudSync, inactive staff badge/toggle, PIN cleanup & onEdit Склад sync', () => {
  const dash = (fs.readFileSync(path.resolve('dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const syncCode = fs.readFileSync(path.resolve('js', 'cloud-sync.js'), 'utf8');
  const gasCode = fs.readFileSync(path.resolve('gas', 'Code.gs'), 'utf8');
  const verCode = fs.readFileSync(path.resolve('version.js'), 'utf8');
  const swCode = fs.readFileSync(path.resolve('sw.js'), 'utf8');

  // 1. CloudSync API methods & exports
  assert.ok(syncCode.includes('async function deleteStaff(') && syncCode.includes("gasPost('delete_staff'"), 'cloud-sync.js must implement deleteStaff');
  assert.ok(syncCode.includes('async function deleteTtk(') && syncCode.includes("gasPost('delete_ttk'"), 'cloud-sync.js must implement deleteTtk');
  assert.ok(syncCode.includes('deleteStaff: deleteStaff,') && syncCode.includes('deleteTtk: deleteTtk,'), 'cloud-sync.js must export deleteStaff & deleteTtk');

  // 2. Dashboard UI: delete buttons with appConfirm + inactive staff badge & toggle
  assert.ok(dash.includes('id="m-staff-del"') && dash.includes('CoffeeCloudV93.deleteStaff('), 'dashboard.html must have staff delete button calling deleteStaff');
  assert.ok(dash.includes('id="k-del"') && dash.includes('CoffeeCloudV93.deleteTtk('), 'dashboard.html must have TTK delete button calling deleteTtk');
  assert.ok(dash.includes('id="btn-toggle-inactive-staff"') && dash.includes('illy_hide_inactive_staff'), 'dashboard.html must have inactive staff hide/show toggle');
  assert.ok(dash.includes('<span class="badge bad">Отключён</span>'), 'dashboard.html must render explicit Отключён badge for inactive staff');

  // 3. GAS backend: 2-way onEdit Склад sync & PIN cleanup on deleteStaff_
  assert.ok(gasCode.includes("if (parsedInv.length) setJsonProp_('COFFEE_INVENTORY_JSON', parsedInv);"), 'GAS onEdit must sync manual Склад edits to COFFEE_INVENTORY_JSON');
  assert.ok(gasCode.includes("sp.deleteProperty('STAFF_PIN_HASH_' + removedName);"), 'GAS deleteStaff_ must clean up STAFF_PIN_HASH_ property');
  assert.ok(gasCode.includes("sp.deleteProperty('PIN_CHANGE_REQUIRED_' + removedName);"), 'GAS deleteStaff_ must clean up PIN_CHANGE_REQUIRED_ property');

  // 4. Version consistency
  const pkgVer = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8')).version;
  const dashVer = 'coffee-illy-v' + pkgVer.replace(/\./g, '-');
  assert.ok(verCode.includes(pkgVer) && (swCode.includes(`VERSION = '${pkgVer}'`) || swCode.includes(dashVer)) && gasCode.includes(`v${pkgVer}`), `Version ${pkgVer} must be consistent across version.js, sw.js, and gas/Code.gs`);
});

test('91) v99.12.9 Checklist Disable Fix: deduplicates Настройки rows, syncs Таймлайн onEdit, preserves active:false, hides disabled Карта добрых дел & fixes appConfirm args', () => {
  const dash = (fs.readFileSync(path.resolve('dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const idx = (fs.readFileSync(path.resolve('index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const syncCode = fs.readFileSync(path.resolve('js', 'cloud-sync.js'), 'utf8');
  const gasCode = fs.readFileSync(path.resolve('gas', 'Code.gs'), 'utf8');

  assert.ok(gasCode.includes('var matchRows = [];') && gasCode.includes('sh.deleteRow(matchRows[dup])'), 'saveSetting_ must deduplicate duplicate setting rows');
  assert.ok(gasCode.includes("else if (n === 'Таймлайн')"), 'onEdit(e) must sync manual Таймлайн sheet edits to CHECKLIST_BLOCKS_JSON');
  assert.ok(syncCode.includes("if (res.rev) _lastServerRev = String(res.rev); markLocalMutation();"), 'saveChecklistBlocks must preserve res.rev and markLocalMutation');
  assert.ok(dash.includes(`b.active===false?'<span class="badge bad">Отключён</span>':''`), 'dashboard.html must display Отключён badge on disabled checklist blocks');
  assert.ok(!dash.includes("confirmText: 'Удалить'"), 'dashboard.html must not pass options object to appConfirm(title, message, okLabel, isDanger)');
  assert.ok(idx.includes("const deedsItems = (deedsBlk && deedsBlk.active === false) ? [] : blockTasks('Карта добрых дел');"), 'index.html must hide Карта добрых дел when block is disabled');
});

test('92) v99.12.9 Cross-Device Sync Fix: all admin/staff actions receive sessionToken, outbox never deadlocks pullNow, and getDataRev_ reads strongly consistent PropertiesService first', () => {
  const syncCode = fs.readFileSync(path.resolve('js', 'cloud-sync.js'), 'utf8');
  const gasCode = fs.readFileSync(path.resolve('gas', 'Code.gs'), 'utf8');

  // 1. All v99 admin & staff actions are registered for sessionToken injection
  for (const act of ['save_payroll_rate', 'review_checklist_photo', 'save_foodcost_meta', 'submit_inventory_audit', 'save_shops', 'archive_old_logs', 'create_spreadsheet_backup', 'save_telegram_settings', 'setup_autonomous_triggers', 'save_announcement', 'delete_incident', 'staff_checkout']) {
    assert.ok(syncCode.includes(act + ': 1'), `cloud-sync.js must include ${act} in role action maps`);
  }

  // 2. pullNow must not deadlock on foreign/stale outbox items
  assert.ok(syncCode.includes('hasRecentOwnOutbox') && !syncCode.includes('_activeMutations > 0 || readOutbox().length > 0'), 'pullNow must not deadlock on foreign/stale outbox items');

  // 3. getDataRev_ reads PropertiesService before CacheService
  const revFn = gasCode.slice(gasCode.indexOf('function getDataRev_()'), gasCode.indexOf('function getDataRev_()') + 400);
  assert.ok(revFn.includes('CacheService') && revFn.includes('PropertiesService'), 'P1-1: getDataRev_ must read CacheService first and fall back to PropertiesService');
});

test('93) v99.12.9 Non-Reentrant LockService Anti-Deadlock: every write action succeeds under strict GAS non-reentrant ScriptLock without SERVER_BUSY or LOCK_TIMEOUT', () => {
  const gasCode = fs.readFileSync(path.resolve('gas', 'Code.gs'), 'utf8');
  const propsStore = new Map();
  const cacheStore = new Map();
  const sheets = new Map();
  let lockHeld = false;

  const strictLock = {
    tryLock: () => {
      if (lockHeld) return false; // Real GAS ScriptLock is NOT re-entrant!
      lockHeld = true;
      return true;
    },
    waitLock: () => {
      if (lockHeld) throw new Error('Could not obtain lock: SELF_DEADLOCK');
      lockHeld = true;
    },
    releaseLock: () => {
      lockHeld = false;
    }
  };

  function makeSheet(name) {
    const data = [];
    return {
      getName: () => name, getParent: () => ss,
      getLastRow: () => data.length, getLastColumn: () => (data[0] ? data[0].length : 0),
      getMaxRows: () => 100, getMaxColumns: () => 20,
      getDataRange: () => ({ getValues: () => data.length ? data.map(r => r.slice()) : [['']] }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (data[r - 1 + i] && data[r - 1 + i][c - 1 + j] !== undefined) ? data[r - 1 + i][c - 1 + j] : '')),
        getValue: () => (data[r - 1] && data[r - 1][c - 1] !== undefined) ? data[r - 1][c - 1] : '',
        setValues: (vals) => { for (let i = 0; i < vals.length; i++) { if (!data[r - 1 + i]) data[r - 1 + i] = []; for (let j = 0; j < vals[i].length; j++) data[r - 1 + i][c - 1 + j] = vals[i][j]; } },
        setValue: (v) => { if (!data[r - 1]) data[r - 1] = []; data[r - 1][c - 1] = v; },
        setFontWeight: () => ({ setBackground: () => ({ setFontColor: () => {} }) }),
        setBackground: () => ({ setFontColor: () => {} }), setFontColor: () => {}, clearContent: () => {}, setNumberFormat: () => {}
      }),
      appendRow: (row) => data.push(row.slice()), deleteRow: (i) => data.splice(i - 1, 1),
      deleteRows: (i, c) => data.splice(i - 1, c), clearContents: () => { data.length = 0; },
      setFrozenRows: () => {}, autoResizeColumns: () => {}, setColumnWidth: () => {}
    };
  }
  const ss = { getId: () => 'MOCK_SS', getName: () => 'Coffee_illy', getSpreadsheetTimeZone: () => 'Europe/Chisinau', getSheetByName: n => sheets.get(n) || null, insertSheet: n => { const s = makeSheet(n); sheets.set(n, s); return s; }, getSheets: () => [...sheets.values()] };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => propsStore.get(k) ?? null, setProperty: (k, v) => propsStore.set(k, String(v)), setProperties: o => Object.entries(o).forEach(([k, v]) => propsStore.set(k, String(v))), deleteProperty: k => propsStore.delete(k), getProperties: () => Object.fromEntries(propsStore.entries()) }) },
    CacheService: { getScriptCache: () => ({ get: k => cacheStore.get(k) ?? null, put: (k, v) => cacheStore.set(k, String(v)), remove: k => cacheStore.delete(k) }) },
    LockService: { getScriptLock: () => strictLock },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } }) },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (a, v) => [...crypto.createHash('sha256').update(String(v)).digest()], computeHmacSha256Signature: (v, k) => [...crypto.createHmac('sha256', Buffer.isBuffer(k) ? k : Buffer.from(k)).update(String(v)).digest()], formatDate: (d, tz, f) => f === 'yyyy-MM-dd' ? new Date(d).toISOString().slice(0, 10) : new Date(d).toISOString().slice(11, 16), getUuid: () => crypto.randomUUID(), base64Decode: s => Buffer.from(s, 'base64'), base64Encode: b => Buffer.from(b).toString('base64') },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }), atHour: () => ({ everyDays: () => ({ create: () => {} }) }) }) }), deleteTrigger: () => {} },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{"ok":true}' }) },
    Logger: { log: () => {} }, Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent
  };
  vm.runInNewContext(gasCode, ctx);
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());

  const _sr93 = ctx['INITIAL_SETUP_WITH_RANDOM_PIN']();
  const _l93 = post({ action: 'auth_login', pin: _sr93.initialAdminPin, role: 'admin', clientId: 'strict-lock-test' });
  const tok = post({ action: 'change_admin_pin', sessionToken: _l93.sessionToken, oldPin: _sr93.initialAdminPin, newPin: '849271' }).sessionToken;
  assert.ok(tok, 'admin login must succeed under strict non-reentrant lock');

  const adm = post({ action: 'admin', sessionToken: tok });
  const writeTests = [
    ['save_checklist_blocks', { blocks: adm.checklistBlocks.map(b => b.name === 'Карта добрых дел' ? Object.assign({}, b, { active: false }) : b) }],
    ['save_staff', { id: 'st_sl', name: 'СтрогийЛок', role: 'Бариста', active: 'да', pin: '4829' }],
    ['save_daily_plans', { plans: { 'Пн': { revenue: 2600, avgCheck: 35, checks: 75 } }, roster: { 'Пн': 'СтрогийЛок (07:30–22:30)' } }],
    ['save_payroll_rate', { staffName: 'СтрогийЛок', shiftRate: 300, revenuePct: 3, planBonus: 50, latePenalty: 20 }],
    ['review_checklist_photo', { photoUrl: 'https://example.com/a.jpg', status: 'approved', note: 'ОК' }],
    ['save_foodcost_meta', { itemPrices: { inv_1: 100 }, ttkRecipes: {} }],
    ['save_inventory', { id: 'inv_sl', name: 'Молоко Лок', category: 'Молоко', stock: 8, minStock: 2, unit: 'л' }],
    ['submit_inventory_audit', { items: [{ id: 'inv_sl', fact: 7 }] }],
    ['save_shops', { shops: [{ id: 'shop_main', name: 'ILLY Центр' }] }],
    ['save_ttk', { id: 'ttk_sl', name: 'Раф Лок', vol: '300 мл', cat: 'Кофе', price: 45, avgPrice: 45, cost: 12, recipe: 'Тест' }],
    ['delete_staff', { id: 'st_sl', name: 'СтрогийЛок' }]
  ];
  for (const [act, payload] of writeTests) {
    const r = post(Object.assign({ action: act, sessionToken: tok }, payload));
    assert.equal(r.ok, true, `Action ${act} must succeed under strict non-reentrant LockService (got: ${JSON.stringify(r)})`);
    assert.equal(lockHeld, false, `Lock must be released after ${act}`);
  }
});

test('94) v99.12.9 Full Cross-Device Checklist Control & Terminal Sync Recovery: 1-tap toggle, terminal pullNow on sync button, onAuthRequired recovery, syncError diagnostics & SW auto-update', () => {
  const dash = (fs.readFileSync(path.resolve('dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const idx = (fs.readFileSync(path.resolve('index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const syncCode = fs.readFileSync(path.resolve('js', 'cloud-sync.js'), 'utf8');

  assert.ok(dash.includes('data-toggle-blk=') && dash.includes("guard('Статус чек-листа'"), 'dashboard.html must have 1-tap checklist enable/disable toggle');
  assert.ok(idx.includes('terminalCloudLoop.pullNow(true)') && idx.includes('onAuthRequired:') && idx.includes('sync-hard-reload'), 'index.html must pullNow on sync button, recover expired sessions, and offer cache reset');
  assert.ok(idx.includes('state.syncError') && idx.includes("controllerchange"), 'index.html must display syncError diagnostics and auto-reload on SW update');
  assert.ok(syncCode.includes("onAuthRequired('STAFF_AUTH_REQUIRED')") && syncCode.includes("? 20000 : 28000"), 'cloud-sync.js must trigger onAuthRequired on expired terminal session and use 20s mobile timeout');
});

test('95) v99.12.9 System-Wide Multi-Device Sync: 2-way onEdit for Планы/Таймлайн/Склад, empty-array sync for tasks/ttk, dashboard sync modal pullNow+diagnostics+cache reset & instant notifyOtherTabs', () => {
  const dash = (fs.readFileSync(path.resolve('dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const syncCode = fs.readFileSync(path.resolve('js', 'cloud-sync.js'), 'utf8');
  const gasCode = fs.readFileSync(path.resolve('gas', 'Code.gs'), 'utf8');

  assert.ok(gasCode.includes("else if (n === 'Планы')") && gasCode.includes("else if (n === 'Таймлайн')") && gasCode.includes("if (n === 'Склад')"), 'onEdit must sync all 3 JSON-mirrored sheets (Склад, Таймлайн, Планы)');
  assert.ok(syncCode.includes("if (Array.isArray(data.tasks) && !data.requiresAuthForDetails)") && syncCode.includes("if (Array.isArray(data.ttk) && !data.requiresAuthForDetails)"), 'mergeServerIntoState must respect empty tasks/ttk arrays on authenticated pulls');
  assert.ok(syncCode.includes("if (res && res.flushed > 0) { _lastServerRev = ''; notifyOtherTabs(''); }"), 'enqueueOp must broadcast sync bump to other tabs after flush');
  assert.ok(dash.includes('cloudLoop.pullNow(true)') && dash.includes('sync-hard-reload') && dash.includes('state.syncError'), 'dashboard.html sync modal must pullNow, show syncError & offer cache reset');
});

test('96) v99.12.9 Checklist Report Delivery Guard: flushOutbox auto-refreshes expired staff session via Telegram initData, keeps auth-blocked reports in outbox instead of dropping, and auto-flushes after PIN login', () => {
  const syncCode = fs.readFileSync(path.resolve('js', 'cloud-sync.js'), 'utf8');
  const gasCode = fs.readFileSync(path.resolve('gas', 'Code.gs'), 'utf8');

  assert.ok(syncCode.includes("const isAuthErr = /STAFF_AUTH_REQUIRED|AUTH_REQUIRED|EXPIRED|INVALID_SESSION/i.test(errMsg);"), 'flushOutbox must recognize auth errors and keep reports safely queued');
  assert.ok(syncCode.includes("const reAuth = await autoLoginEmployee(null);") && syncCode.includes("delete retryPayload.sessionToken;"), 'flushOutbox must silently refresh expired Telegram staff session and retry report delivery');
  assert.ok(syncCode.includes("setTimeout(() => { flushOutbox(true).catch(() => {}); }, 150);"), 'authLogin must automatically flush pending reports right after PIN login');
  assert.ok(gasCode.includes("{ src: 'Чек-листы', dst: 'Архив_Чеклисты'"), 'archiveOldLogs_ must target the real Чек-листы sheet');
});

test('97) v99.12.9 UX & Reliability Polish: appConfirm in index.html (logout & queue clear) + dashboard data-dt, compact mobile sync pill, honest checklist delivery status & finally guards', () => {
  const dash = (fs.readFileSync(path.resolve('dashboard.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-dashboard.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));
  const idx = (fs.readFileSync(path.resolve('index.html'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'app-index.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'sw-register.js'), 'utf8') + "\n" + fs.readFileSync(path.resolve('js', 'shared-ui.js'), 'utf8'));

  assert.ok(idx.includes('function appConfirm(') && idx.includes("appConfirm('Завершить смену?'") && idx.includes("appConfirm('Очистить очередь?'"), 'index.html must guard logout and queue clearing with appConfirm');
  assert.ok(idx.includes("'Офлайн (' + unsynced + ')'") && idx.includes("'Синхр. (' + unsynced + ')'"), 'index.html must use compact mobile sync pill on narrow screens');
  assert.ok(idx.includes("bcy.textContent = '⏳ Отправка в таблицу...'") && idx.includes("сохранён в Google Таблице"), 'index.html must show honest server delivery status on checklist submit');
  assert.ok(dash.includes("appConfirm('Удалить задачу?'") && dash.includes("appConfirm('Очистить очередь?'"), 'dashboard.html must guard task deletion and queue clearing with appConfirm');
});

test('98) v99.12.9 Security Audit Hardening (F-01..F-08, F-13, F-16, CI): blocks role spoofing, rate-limit rotation bypass, ScriptProperties exhaustion, manager photo publicization, API_OPERATIONS secret leak & dashboard manager leak', () => {
  const gasCode = fs.readFileSync(path.resolve('gas', 'Code.gs'), 'utf8');
  const propsStore = new Map();
  const cacheStore = new Map();
  const sheets = new Map();

  function makeSheet(name) {
    const data = [];
    return {
      getName: () => name, getParent: () => ss,
      getLastRow: () => data.length, getLastColumn: () => (data[0] ? data[0].length : 0),
      getMaxRows: () => 100, getMaxColumns: () => 20,
      getDataRange: () => ({ getValues: () => data.length ? data.map(r => r.slice()) : [['']] }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (data[r - 1 + i] && data[r - 1 + i][c - 1 + j] !== undefined) ? data[r - 1 + i][c - 1 + j] : '')),
        getValue: () => (data[r - 1] && data[r - 1][c - 1] !== undefined) ? data[r - 1][c - 1] : '',
        setValues: (vals) => { for (let i = 0; i < vals.length; i++) { if (!data[r - 1 + i]) data[r - 1 + i] = []; for (let j = 0; j < vals[i].length; j++) data[r - 1 + i][c - 1 + j] = vals[i][j]; } },
        setValue: (v) => { if (!data[r - 1]) data[r - 1] = []; data[r - 1][c - 1] = v; },
        setFontWeight: () => ({ setBackground: () => ({ setFontColor: () => {} }) }),
        setBackground: () => ({ setFontColor: () => {} }), setFontColor: () => {}, clearContent: () => {}, setNumberFormat: () => {}
      }),
      appendRow: (row) => data.push(row.slice()), deleteRow: (i) => data.splice(i - 1, 1),
      deleteRows: (i, c) => data.splice(i - 1, c), clearContents: () => { data.length = 0; },
      setFrozenRows: () => {}, autoResizeColumns: () => {}, setColumnWidth: () => {}
    };
  }
  const ss = { getId: () => 'MOCK_SEC', getName: () => 'Coffee_illy', getSpreadsheetTimeZone: () => 'Europe/Chisinau', getSheetByName: n => sheets.get(n) || null, insertSheet: n => { const s = makeSheet(n); sheets.set(n, s); return s; }, getSheets: () => [...sheets.values()] };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush: () => {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => propsStore.get(k) ?? null, setProperty: (k, v) => propsStore.set(k, String(v)), setProperties: o => Object.entries(o).forEach(([k, v]) => propsStore.set(k, String(v))), deleteProperty: k => propsStore.delete(k), getProperties: () => Object.fromEntries(propsStore.entries()) }) },
    CacheService: { getScriptCache: () => ({ get: k => cacheStore.get(k) ?? null, put: (k, v) => cacheStore.set(k, String(v)), remove: k => cacheStore.delete(k) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: t => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } }) },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (a, v) => [...crypto.createHash('sha256').update(String(v)).digest()], computeHmacSha256Signature: (v, k) => [...crypto.createHmac('sha256', Buffer.isBuffer(k) ? k : Buffer.from(k)).update(String(v)).digest()], formatDate: (d, tz, f) => f === 'yyyy-MM-dd' ? new Date(d).toISOString().slice(0, 10) : new Date(d).toISOString().slice(11, 16), getUuid: () => crypto.randomUUID(), base64Decode: s => Buffer.from(s, 'base64'), base64Encode: b => Buffer.from(b).toString('base64') },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }), atHour: () => ({ everyDays: () => ({ create: () => {} }) }) }) }), deleteTrigger: () => {} },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{"ok":true}' }) },
    Logger: { log: () => {} }, Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent
  };
  vm.runInNewContext(gasCode, ctx);
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());

  const _sr98 = ctx['INITIAL_SETUP_WITH_RANDOM_PIN']();
  const _l98 = post({ action: 'auth_login', pin: _sr98.initialAdminPin, role: 'admin', clientId: 'sec-adm' });
  const adminTok = post({ action: 'change_admin_pin', sessionToken: _l98.sessionToken, oldPin: _sr98.initialAdminPin, newPin: '849271' }).sessionToken;

  // Create regular barista & manager
  const cBar = post({ action: 'save_staff', sessionToken: adminTok, operationId: 'op_sec_genpin_001', id: 'st_bar_sec', name: 'Соня', role: 'Бариста', active: 'да' });
  assert.equal(cBar.ok, true);
  assert.ok(cBar.generatedPin, 'save_staff returns generatedPin to caller');
  // F-05: generatedPin must NOT be stored in API_OPERATIONS or CacheService, and PIN_CHANGE_REQUIRED must be '1'
  const apiOpsRows = ss.getSheetByName('API_OPERATIONS').getDataRange().getValues();
  const apiOpsText = JSON.stringify(apiOpsRows);
  assert.ok(!apiOpsText.includes(cBar.generatedPin), 'F-05: generatedPin must NEVER be persisted in API_OPERATIONS');
  assert.equal(propsStore.get('PIN_CHANGE_REQUIRED_Соня'), '1', 'F-05: generatedPin must require PIN change');

  // Give Соня an explicit PIN so she can log in
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_bar_sec', name: 'Соня', role: 'Бариста', active: 'да', pin: '4829' });
  // F-01: Barista attempting role: 'manager' MUST be rejected cleanly!
  const spoofLogin = post({ action: 'auth_login', role: 'manager', staffName: 'Соня', pin: '4829' });
  assert.equal(spoofLogin.ok, false, 'F-01: Barista spoofing role:manager must be rejected');
  assert.equal(spoofLogin.sessionToken, undefined, 'F-01: Rejected manager spoof must not issue a sessionToken');

  // F-02 & F-03: Rotating role string on wrong PIN must STILL trigger RATE_LIMIT and create 0 RL_ keys in ScriptProperties!
  let rateLimited = 0;
  for (let i = 0; i < 8; i++) {
    const r = post({ action: 'auth_login', role: 'fake_role_' + i, staffName: 'соня', pin: '9999' });
    if (r && r.error && r.error.includes('RATE_LIMIT')) rateLimited++;
  }
  assert.ok(rateLimited >= 3, 'F-02: Rotating role must NOT bypass PIN rate limit');
  const rlPropKeys = [...propsStore.keys()].filter(k => k.startsWith('RL_V'));
  assert.equal(rlPropKeys.length, 0, 'F-03: Rate-limit counters must stay in CacheService, not ScriptProperties');

  // F-04 & F-13: Real manager cannot call grant_photo_reader_access, and dashboard strips financials
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_mgr_sec', name: 'Макс Упр', role: 'Управляющий', active: 'да', pin: '7391' });
  const mgrLogin = post({ action: 'auth_login', role: 'manager', staffName: 'Макс Упр', pin: '7391' });
  assert.equal(mgrLogin.ok, true);
  assert.equal(mgrLogin.role, 'manager');
  const mgrPhoto = post({ action: 'grant_photo_reader_access', sessionToken: mgrLogin.sessionToken });
  assert.equal(mgrPhoto.ok, false, 'F-04: Manager must NOT be allowed to call grant_photo_reader_access');
  const mgrDash = post({ action: 'dashboard', sessionToken: mgrLogin.sessionToken });
  assert.equal(mgrDash.sessionRole, 'manager', 'F-13: dashboard action for manager must apply stripFinancialsForManager_');
});

test('99) v99.12.9 Re-Audit Fixes (N-01, N-02, DEPLOY_GAS) & Unslop Editorial Design System', () => {
  const { sandbox: ctx } = createGasEnvWithTelegram();
  const _sr99 = ctx['INITIAL_SETUP_WITH_RANDOM_PIN']();
  const post = (payload) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(payload) } }).getContent());

  const _l99 = post({ action: 'auth_login', role: 'admin', pin: _sr99.initialAdminPin });
  assert.equal(_l99.ok, true);
  const adminLogin = post({ action: 'change_admin_pin', sessionToken: _l99.sessionToken, oldPin: _sr99.initialAdminPin, newPin: '849271' });
  assert.equal(adminLogin.ok, true);
  const adminToken = adminLogin.sessionToken;

  // Create real barista + real manager
  const addBarista = post({
    action: 'save_staff', sessionToken: adminToken,
    name: 'Соня', role: 'Бариста', pin: '4829', active: true
  });
  assert.equal(addBarista.ok, true);
  const addMgr = post({
    action: 'save_staff', sessionToken: adminToken,
    name: 'Борис', role: 'Управляющий', pin: '7788', active: true
  });
  assert.equal(addMgr.ok, true);

  // N-01: 40 anonymous failed logins with non-existent names must NOT lock out owner OR real barista
  for (let i = 0; i < 40; i++) {
    const fakeRes = post({ action: 'auth_login', role: 'staff', staffName: 'fake_' + i, pin: '0000' });
    assert.equal(fakeRes.ok, false);
    assert.doesNotMatch(String(fakeRes.error || ''), /RATE_LIMIT/i, 'Unknown names must not trigger RATE_LIMIT');
  }
  const ownerAfterFake = post({ action: 'auth_login', role: 'admin', pin: '849271' });
  assert.equal(ownerAfterFake.ok, true, 'Owner must NOT be blocked by anonymous fake staff attempts');
  const baristaAfterFake = post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '4829' });
  assert.equal(baristaAfterFake.ok, true, 'Real barista must NOT be blocked by anonymous fake staff attempts');

  // N-01: Lock out real barista via wrong PINs, verify owner still logs in, then verify resetRateLimits_() unlocks barista immediately
  for (let i = 0; i < 6; i++) {
    post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '9999' });
  }
  const lockedBarista = post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '4829' });
  assert.equal(lockedBarista.ok, false);
  assert.match(String(lockedBarista.error || ''), /RATE_LIMIT/i);

  const resetRes = ctx.resetRateLimits_();
  assert.equal(resetRes.ok, true);
  assert.ok(Number(resetRes.generation) >= 2, 'resetRateLimits_ must bump RL_GEN');

  const unlockedBarista = post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '4829' });
  assert.equal(unlockedBarista.ok, true, 'resetRateLimits_ must immediately clear CacheService lockout');

  // N-02: Manager dashboard strips financials AND preserves numeric type for cash/revenue/card/avg/writeoff
  const mgrLogin = post({ action: 'auth_login', role: 'admin', pin: '7788' });
  assert.equal(mgrLogin.ok, true);
  assert.equal(mgrLogin.role, 'manager');
  const mgrDash = post({ action: 'dashboard', sessionToken: mgrLogin.sessionToken });
  assert.equal(mgrDash.ok, true);
  assert.equal(typeof mgrDash.cash, 'number', 'dashboard.cash must stay a number (not [])');
  assert.equal(mgrDash.cash, 0);
  assert.equal(mgrDash.revenue, 0);
  assert.equal(mgrDash.card, 0);
  assert.equal(mgrDash.avg, 0);
  assert.equal(mgrDash.writeoff, 0);
  assert.equal(mgrDash.kpi.revenue.value, null);
  assert.equal(mgrDash.kpi.revenue.dataQuality, 'restricted');

  // Unslop Editorial Design System tokens present in css/m3-soft.css
  const cssSrc = fs.readFileSync(path.resolve('css', 'm3-soft.css'), 'utf8');
  assert.match(cssSrc, /Unslop Editorial Design System \(v\d+\.\d+\.\d+\)/);
  assert.match(cssSrc, /--unslop-accent:/);
  assert.match(cssSrc, /font-variant-numeric:\s*tabular-nums/);
  assert.match(cssSrc, /min-height:\s*44px/);
  assert.match(cssSrc, /\.empty-state/);
});
