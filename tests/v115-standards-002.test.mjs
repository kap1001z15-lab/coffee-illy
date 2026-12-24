import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const std = require(path.join(ROOT, 'js/standards-002.js'));

test('v101.2.0: Coffee Shop 002 registry has all stable codes, 6 checks + Sunday cleanup, photo markers, and electrical warning', () => {
  const requiredPrefixes = [
    'Я-01', 'Я-02', 'ВХ-01', 'ВХ-05', 'ЗАЛ-01', 'ЗАЛ-10', 'КОМ-01', 'ТЕР-01',
    'БАР-01', 'БАР-14', 'ПРОД-01', 'ПРОД-06', 'КАССА-01', 'КАССА-03',
    'СУ-01', 'СУ-03', 'СКЛ-01', 'СКЛ-05', 'ОТЧ-01', 'ОТЧ-02', 'СЕР-01', 'СЕР-06'
  ];
  requiredPrefixes.forEach((code) => {
    assert.ok(std.STANDARD_CODES_002[code], `Missing standard code ${code}`);
  });
  assert.equal(std.BLOCKS_002.length, 7);
  const openBlk = std.BLOCKS_002.find((b) => b.id === 'blk_open');
  assert.equal(openBlk.openTime, '07:00');
  assert.equal(openBlk.deadline, '08:15');
  assert.equal(openBlk.sundayOpenTime, '08:00');
  assert.equal(openBlk.sundayDeadline, '09:15');
  assert.match(openBlk.warningBanner, /по очереди.*автоматы/i);

  // Mandatory photo items from Checklists 002
  const photoTasks = std.TASKS_002.filter((t) => t.photo);
  assert.ok(photoTasks.some((t) => t.block === 'Открытие' && t.stdCode === 'Я-01'));
  assert.ok(photoTasks.some((t) => t.block === 'Открытие' && t.stdCode === 'СУ-01'));
  assert.ok(photoTasks.some((t) => t.block === 'Лайн-чек 1' && t.title.includes('Холодильник за стойкой')));
  assert.ok(photoTasks.some((t) => t.block === 'Лайн-чек 1' && t.title.includes('Холодильник в подсобке')));
  assert.ok(photoTasks.some((t) => t.block === 'Лайн-чек 1' && t.stdCode === 'СУ-01'));
  assert.ok(photoTasks.some((t) => t.block === 'Закрытие' && t.stdCode === 'БАР-02'));
  assert.ok(photoTasks.some((t) => t.block === 'Закрытие' && t.stdCode === 'СУ-01'));
  assert.ok(photoTasks.some((t) => t.block === 'Закрытие' && t.stdCode === 'ВХ-05'));
});

test('v101.2.0: Weekday (6 checks) vs Sunday (5 checks + Sunday cleanup) windows and OTCH-02 discipline calculation', () => {
  // 2026-12-23 is Wednesday (6 planned checks)
  const wedPlanned = std.getPlannedChecksForDate('2026-12-23');
  assert.equal(wedPlanned.length, 6);
  assert.equal(wedPlanned.find((x) => x.name === 'Открытие').deadline, '08:15');
  assert.equal(wedPlanned.find((x) => x.name === 'Лайн-чек 1').deadline, '10:00');
  assert.equal(wedPlanned.find((x) => x.name === 'Лайн-чек 2').deadline, '17:00');
  assert.equal(wedPlanned.find((x) => x.name === 'Заявка').deadline, '18:00');

  // 2026-12-27 is Sunday (5 planned checks, no Лайн-чек 2, Sunday windows)
  const sunPlanned = std.getPlannedChecksForDate('2026-12-27');
  assert.equal(sunPlanned.length, 5);
  assert.equal(sunPlanned.find((x) => x.name === 'Открытие').openTime, '08:00');
  assert.equal(sunPlanned.find((x) => x.name === 'Открытие').deadline, '09:15');
  assert.equal(sunPlanned.find((x) => x.name === 'Лайн-чек 1').openTime, '10:00');
  assert.equal(sunPlanned.find((x) => x.name === 'Лайн-чек 1').deadline, '11:00');
  assert.equal(sunPlanned.find((x) => x.name === 'Лайн-чек 2'), undefined);

  // OTCH-02: late = 0 in discipline, inner items excluded
  const chks = [
    { date: '2026-12-23', time: '08:05', block: 'Открытие', who: 'Соня', isLate: false },
    { date: '2026-12-23', time: '10:20', block: 'Лайн-чек 1', who: 'Соня', isLate: true },
    { date: '2026-12-23', time: '16:10', block: 'Лайн-чек 2', who: 'Соня', isLate: false },
    { date: '2026-12-23', time: '17:55', block: 'Заявка', who: 'Соня', isLate: false }
  ];
  const cash = [{ date: '2026-12-23', barista: 'Соня' }]; // 4 on_time + 1 late + 1 missed = 4/6 = 66.7%
  const dayRes = std.computeDayDiscipline('2026-12-23', chks, cash, { todayIso: '2026-12-23', nowHm: '23:59' });
  assert.equal(dayRes.plannedCount, 6);
  assert.equal(dayRes.onTimeCount, 4);
  assert.equal(dayRes.lateCount, 1);
  assert.equal(dayRes.missedCount, 1);
  assert.equal(dayRes.disciplinePct, 66.7);
  assert.equal(dayRes.meetsTarget, false);

  // Good deeds: deferred is noted but NOT counted in numerator; Saturday toggle respected
  const gdLog = {
    '2026-12-26:gd_bar02': { status: 'done' },
    '2026-12-26:gd_sat_weekly': { status: 'deferred' }
  };
  const satOn = std.computeGoodDeedsDay('2026-12-26', std.GOOD_DEEDS_002, gdLog, { GOOD_DEEDS_SATURDAY_ENABLED: true });
  assert.equal(satOn.planned, 2);
  assert.equal(satOn.done, 1);
  assert.equal(satOn.deferred, 1);
  assert.equal(satOn.pct, 50);

  const satOff = std.computeGoodDeedsDay('2026-12-26', std.GOOD_DEEDS_002, gdLog, { GOOD_DEEDS_SATURDAY_ENABLED: false });
  assert.equal(satOff.planned, 0);
  assert.equal(satOff.pct, 100);
});

test('v101.2.0: Cyclic 999 -> 000 grinder counter formula and 4-category shot write-offs on client and GAS server', () => {
  assert.equal(std.calcCyclicCounterDelta(995, 12), 17);
  assert.equal(std.calcCyclicCounterDelta(999, 0), 1);
  assert.equal(std.calcCyclicCounterDelta(100, 145), 45);

  const code = fs.readFileSync(path.join(ROOT, 'gas/Code.gs'), 'utf8');
  const propsStore = new Map();
  const cacheStore = new Map();
  const sheets = new Map();
  function makeSheet(name, rows = []) {
    const data = rows.map((r) => r.slice());
    return {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 0),
      appendRow: (r) => data.push(r.slice()),
      deleteRow: (idx) => data.splice(idx - 1, 1),
      getDataRange: () => ({ getValues: () => data.map((r) => r.slice()) }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        getValue: () => (data[r - 1] ? data[r - 1][c - 1] : ''),
        getValues: () => data.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
        setValue: (v) => { while (data.length < r) data.push([]); data[r - 1][c - 1] = v; },
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            while (data.length < r + i) data.push([]);
            for (let j = 0; j < vals[i].length; j++) data[r + i - 1][c + j - 1] = vals[i][j];
          }
        }
      })
    };
  }
  sheets.set('Касса', makeSheet('Касса', [
    ['Дата', 'Нал', 'Безнал', 'Чеков', 'Списания', 'Хиты', 'Бариста', 'Счётчик нач', 'Счётчик кон', 'Спис. шотов', 'Кофе', 'Не-кофе', 'На проверку', 'Неучтённые', 'Хэши', 'Смены'],
    ['2026-12-22', 1000, 500, 20, 0, '', 'Соня', 950, 995, 0, 45, 10, 0, 0, '[]', '[]']
  ]));
  sheets.set('Продажи', makeSheet('Продажи', [['Дата', 'Смена', 'Бариста', 'Номенклатура', 'Категория', 'Цена', 'Количество', 'Сумма', 'Хэш CSV']]));
  sheets.set('Чек-листы', makeSheet('Чек-листы', [['Дата', 'Время', 'Блок', 'Бариста', 'Проблем', 'Фото JSON', 'Дедлайн', 'Статус срока']]));
  sheets.set('Поломки', makeSheet('Поломки', [['ID', 'Дата', 'Время', 'Шаг', 'Описание', 'Срочность', 'Статус', 'Кто', 'Ответственный', 'Фото', 'Тип', 'История']]));
  sheets.set('Настройки', makeSheet('Настройки', [
    ['Параметр', 'Значение'],
    ['CHECKLIST_BLOCKS_JSON', JSON.stringify(std.BLOCKS_002)],
    ['DISCIPLINE_TARGET_PCT', '92'],
    ['GRINDER_COUNTERS_MODE', 'both'],
    ['WC_LINECHECK_MEDIA', 'video_3s'],
    ['GOOD_DEEDS_SATURDAY_ENABLED', 'false']
  ]));
  sheets.set('Карта добрых дел', makeSheet('Карта добрых дел', [
    ['ID', 'Название', 'Периодичность', 'Окно', 'Исполнитель', 'Проверяющий', 'Инструкция'],
    ...std.GOOD_DEEDS_002.map((g) => [g.id, g.title, g.frequency, g.window, g.responsible, g.reviewer, g.instruction])
  ]));
  sheets.set('Сотрудники', makeSheet('Сотрудники', [['ID', 'Имя', 'Роль', 'Кофейня', 'Активен', 'PIN', 'TG'], ['1', 'Соня', 'Бариста', 'ILLY', 'да', '1234', '111']]));
  sheets.set('Журнал', makeSheet('Журнал', [['Дата', 'Время', 'Пользователь', 'Действие', 'Детали']]));

  const ss = { getSheetByName: (n) => sheets.get(n) || null, insertSheet: (n) => { const s = makeSheet(n); sheets.set(n, s); return s; } };
  const sandbox = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (propsStore.has(k) ? propsStore.get(k) : null),
        setProperty: (k, v) => propsStore.set(k, String(v))
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => cacheStore.set(k, String(v))
      })
    },
    Utilities: {
      formatDate: (d, _tz, fmt) => {
        if (fmt === 'HH:mm') return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
        return d.toISOString().slice(0, 10);
      }
    },
    Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, console
  };
  vm.runInNewContext(code, sandbox);
  sandbox.isoDate_ = () => '2026-12-23';
  sandbox.requireVerifiedStaffSession_ = () => ({ staffName: 'Соня', role: 'staff' });

  // Verify cyclic 995 -> 012 rollover + 4-category writeoffShotsBreakdown in submitCash_
  const pendingAlerts = [];
  const resCash = sandbox.submitCash_(ss, {
    date: '2026-12-23',
    userName: 'Соня',
    cash: 1500,
    card: 1200,
    checks: 50,
    coffeeQty: 12,
    grinderHouseCounter: 12,
    grinderPhotoUrl: 'https://drive.google.com/thumbnail?id=GH1&sz=w1200',
    zPhotoUrl: 'https://drive.google.com/thumbnail?id=Z1&sz=w1200',
    writeoffShotsBreakdown: { staff: 2, promo: 1, check: 1, other: 1 }
  }, pendingAlerts);
  assert.equal(resCash.ok, true);
  const cashRows = sheets.get('Касса').getDataRange().getValues();
  assert.equal(cashRows[2][7], 995); // auto-resolved prev counter
  assert.equal(cashRows[2][8], 12);  // end counter
  assert.equal(cashRows[2][9], 5);   // 2+1+1+1 shots
  assert.equal(cashRows[2][13], 0);  // delta = (1000-995)+12 = 17; 17 - (12 + 5) = 0 unaccounted!
  assert.ok(pendingAlerts.some((a) => a.type === 'discipline_day'), 'Day OTCH-02 summary queued after cash close');

  // Verify config flags parsed cleanly from Настройки
  const flags = sandbox.getStandardFlags002_(sandbox.getSettingsMap_(ss));
  assert.equal(flags.DISCIPLINE_TARGET_PCT, 92);
  assert.equal(flags.GRINDER_COUNTERS_MODE, 'both');
  assert.equal(flags.WC_LINECHECK_MEDIA, 'video_3s');
  assert.equal(flags.GOOD_DEEDS_SATURDAY_ENABLED, false);

  // Verify role separation: buildStaffBootstrapDto_ must NOT expose disciplineOtch02 or revenue/profit
  const staffDto = sandbox.buildStaffBootstrapDto_(ss, { full: { location: 'ILLY', blocks: std.BLOCKS_002, tasks: [], checklists: [], staff: [], ttk: [], goodDeeds: std.GOOD_DEEDS_002 }, rev: 1, sess: { staffName: 'Соня', role: 'staff' } });
  assert.equal(staffDto.disciplineOtch02, undefined);
  assert.equal(staffDto.cash, undefined);
  assert.equal(staffDto.standardFlags002.GRINDER_COUNTERS_MODE, 'both');

  // Verify Sunday weekly summary trigger when Большая воскресная уборка is submitted
  const sunRes = sandbox.submitChecklist_(ss, {
    block: 'Большая воскресная уборка',
    userName: 'Соня',
    date: '2026-12-27',
    deadline: '23:59',
    items: [{ id: 'sun_05', title: 'Санузел', photo_url: 'https://drive.google.com/thumbnail?id=S5&sz=w1200' }]
  });
  assert.equal(sunRes.ok, true);
  assert.equal(sunRes.weeklyDigestAlert.type, 'discipline_week');

  // v101.2.1: getChecklistsLogFromSheet_ formats Date deadline cells as HH:mm and OTCH-02 preserves historical 11:00 deadline
  const sheetDeadlineDate = new Date(Date.UTC(1899, 11, 30, 11, 0, 0));
  sheets.get('Чек-листы').appendRow(['2026-12-23', '08:43', 'Открытие', 'Соня "Темная"', 0, '[]', sheetDeadlineDate, 'В срок']);
  const parsedLog = sandbox.getChecklistsLogFromSheet_(ss);
  const openLog = parsedLog.find((x) => x.block === 'Открытие');
  assert.equal(openLog.deadline, '11:00');
  assert.equal(openLog.isLate, false);
  const srvOtch = sandbox.computeDisciplineOtch02Server_(ss, { date: '2026-12-23' });
  const srvOpen = srvOtch.day.items.find((x) => x.name === 'Открытие');
  assert.equal(srvOpen.status, 'on_time');
});

test('v101.2.1: Client OTCH-02 preserves historical checklist deadline (11:00) when block deadline tightens (08:15)', () => {
  const chks = [
    { date: '2026-12-23', time: '08:43', block: 'Открытие', who: 'Соня "Темная"', deadline: '11:00', isLate: false }
  ];
  const dayRes = std.computeDayDiscipline('2026-12-23', chks, [], { todayIso: '2026-12-23', nowHm: '11:50' });
  const openItem = dayRes.items.find((x) => x.name === 'Открытие');
  assert.equal(openItem.status, 'on_time');
});

test('v101.2.2: EXPORT_MIGRATION_STATE_TO_SHEET -> IMPORT_MIGRATION_STATE_FROM_SHEET round-trip copies secrets/PINs, drops transient keys, and removes _MIGRATION_SNAPSHOT_TMP', () => {
  const code = fs.readFileSync(path.join(ROOT, 'gas/Code.gs'), 'utf8');
  function createEnv(ssId, initialProps) {
    const propsStore = new Map(Object.entries(initialProps || {}));
    const sheets = new Map();
    function makeSheet(name, rows = []) {
      const data = rows.map((r) => r.slice());
      return {
        getName: () => name,
        getLastRow: () => data.length,
        getLastColumn: () => (data[0] ? data[0].length : 0),
        hideSheet: () => {},
        clearContents: () => { data.length = 0; },
        getDataRange: () => ({ getValues: () => data.map((r) => r.slice()) }),
        getRange: (r, c, nr = 1, nc = 1) => ({
          getValues: () => data.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
          setValues: (vals) => {
            for (let i = 0; i < vals.length; i++) {
              while (data.length < r + i) data.push([]);
              for (let j = 0; j < vals[i].length; j++) data[r + i - 1][c + j - 1] = vals[i][j];
            }
          }
        })
      };
    }
    const ss = {
      getId: () => ssId,
      getSheetByName: (n) => sheets.get(n) || null,
      insertSheet: (n) => { const s = makeSheet(n); sheets.set(n, s); return s; },
      deleteSheet: (sh) => { sheets.delete(sh.getName()); }
    };
    const sb = {
      SpreadsheetApp: { getActiveSpreadsheet: () => ss },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => (propsStore.has(k) ? propsStore.get(k) : null),
          setProperty: (k, v) => propsStore.set(k, String(v)),
          deleteProperty: (k) => propsStore.delete(k),
          getProperties: () => Object.fromEntries(propsStore.entries())
        })
      },
      CacheService: { getScriptCache: () => ({ get: () => null, put: () => {} }) },
      Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
      Logger: { log: () => {} },
      Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, console
    };
    vm.runInNewContext(code, sb);
    sb.RUN_ONE_CLICK_SETUP = () => { propsStore.set('DRIVE_MEDIA_FOLDER_ID', 'NEW_FOLDER_ID'); };
    return { sb, ss, sheets, propsStore };
  }

  const bigMeta = JSON.stringify({ payload: 'x'.repeat(45000) });
  const srcEnv = createEnv('OLD_SS_ID', {
    PIN_PEPPER: 'pep_123',
    ADMIN_PIN_HASH: 'adm_hash',
    'STAFF_PIN_HASH_Соня': 'sonya_hash',
    TG_BOT_TOKEN_SECRET: 'bot_secret',
    COFFEE_CASH_META_JSON: bigMeta,
    SPREADSHEET_ID: 'OLD_SS_ID',
    DRIVE_MEDIA_FOLDER_ID: 'OLD_FOLDER_ID',
    SESS_abc: 'transient',
    RL_123: 'transient'
  });

  const expRes = srcEnv.sb.EXPORT_MIGRATION_STATE_TO_SHEET();
  assert.equal(expRes.ok, true);
  assert.equal(expRes.exportedKeys, 5);
  assert.ok(srcEnv.sheets.has('_MIGRATION_SNAPSHOT_TMP'));

  // Simulate copying the spreadsheet (including _MIGRATION_SNAPSHOT_TMP) to Boris's new account
  const snapRows = srcEnv.sheets.get('_MIGRATION_SNAPSHOT_TMP').getDataRange().getValues();
  const dstEnv = createEnv('NEW_SS_ID', {});
  const dstSnap = dstEnv.ss.insertSheet('_MIGRATION_SNAPSHOT_TMP');
  dstSnap.getRange(1, 1, snapRows.length, 3).setValues(snapRows);

  const impRes = dstEnv.sb.IMPORT_MIGRATION_STATE_FROM_SHEET();
  assert.equal(impRes.ok, true);
  assert.equal(impRes.importedKeys, 5);
  assert.equal(impRes.newSpreadsheetId, 'NEW_SS_ID');
  assert.equal(impRes.newDriveFolderId, 'NEW_FOLDER_ID');
  assert.equal(dstEnv.sheets.has('_MIGRATION_SNAPSHOT_TMP'), false);
  assert.equal(dstEnv.propsStore.get('PIN_PEPPER'), 'pep_123');
  assert.equal(dstEnv.propsStore.get('ADMIN_PIN_HASH'), 'adm_hash');
  assert.equal(dstEnv.propsStore.get('STAFF_PIN_HASH_Соня'), 'sonya_hash');
  assert.equal(dstEnv.propsStore.get('TG_BOT_TOKEN_SECRET'), 'bot_secret');
  assert.equal(dstEnv.propsStore.get('COFFEE_CASH_META_JSON'), bigMeta);
  assert.equal(dstEnv.propsStore.get('SPREADSHEET_ID'), 'NEW_SS_ID');
  assert.equal(dstEnv.propsStore.get('DRIVE_MEDIA_FOLDER_ID'), 'NEW_FOLDER_ID');
  assert.equal(dstEnv.propsStore.has('SESS_abc'), false);
  assert.equal(dstEnv.propsStore.has('RL_123'), false);
});
