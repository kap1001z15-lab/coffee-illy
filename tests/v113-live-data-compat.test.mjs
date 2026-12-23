import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeSheet(name, rows) {
  const data = rows.map((r) => (Array.isArray(r) ? r.slice() : [r]));
  return {
    getName: () => name,
    getLastRow: () => data.length,
    getLastColumn: () => data.reduce((m, r) => Math.max(m, r.length), 1),
    getMaxRows: () => Math.max(data.length, 100),
    getRange: (r, c, nr = 1, nc = 1) => ({
      getValues: () => {
        const out = [];
        for (let i = r - 1; i < r - 1 + nr; i++) {
          const row = data[i] || [];
          const sliced = [];
          for (let j = c - 1; j < c - 1 + nc; j++) sliced.push(row[j] !== undefined ? row[j] : '');
          out.push(sliced);
        }
        return out;
      },
      getValue: () => ((data[r - 1] || [])[c - 1] ?? ''),
      setValues: (vals) => {
        for (let i = 0; i < vals.length; i++) {
          if (!data[r - 1 + i]) data[r - 1 + i] = [];
          for (let j = 0; j < vals[i].length; j++) data[r - 1 + i][c - 1 + j] = vals[i][j];
        }
      },
      setValue: (v) => {
        if (!data[r - 1]) data[r - 1] = [];
        data[r - 1][c - 1] = v;
      },
      setFontWeight: () => ({ setBackground: () => ({ setFontColor: () => {} }) }),
      setBackground: () => ({}),
      setFontColor: () => ({}),
      setNumberFormat: () => ({}),
      clearContent: () => {}
    }),
    getDataRange: function () {
      return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
    },
    appendRow: (row) => { data.push(row.slice()); },
    deleteRow: (idx) => { data.splice(idx - 1, 1); },
    setFrozenRows: () => {},
    autoResizeColumns: () => {},
    hideSheet: () => {},
    showSheet: () => {}
  };
}

function loadGasVm(tables) {
  const cacheStore = new Map();
  const cacheErrors = [];
  const propStore = new Map([['ADMIN_PIN_HASH', 'v2$salt$' + '0'.repeat(64)]]);
  const propErrors = [];
  const sheetObjs = {};
  for (const [k, v] of Object.entries(tables)) sheetObjs[k] = makeSheet(k, v);

  const fakeSS = {
    getId: () => 'ss-live-compat',
    getName: () => 'Coffee_illy',
    getSheets: () => Object.values(sheetObjs),
    getSheetByName: (n) => sheetObjs[n] || null,
    insertSheet: (n) => { sheetObjs[n] = makeSheet(n, []); return sheetObjs[n]; }
  };

  const ctx = {
    console, Date, Math, JSON, Number, String, Boolean, Array, Object, RegExp, Error,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    SpreadsheetApp: { getActiveSpreadsheet: () => fakeSS, openById: () => fakeSS, flush: () => {} },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cacheStore.get(k) || null,
        getAll: (ks) => { const o = {}; ks.forEach((k) => { if (cacheStore.has(k)) o[k] = cacheStore.get(k); }); return o; },
        put: (k, v) => {
          const bytes = Buffer.byteLength(String(v), 'utf8');
          if (bytes > 102400) { cacheErrors.push(`put(${k}) OVER 100KB: ${bytes}`); throw new Error('Argument too large'); }
          cacheStore.set(k, String(v));
        },
        putAll: (obj) => {
          for (const [k, v] of Object.entries(obj)) {
            const bytes = Buffer.byteLength(String(v), 'utf8');
            if (bytes > 102400) { cacheErrors.push(`putAll(${k}) OVER 100KB: ${bytes}`); throw new Error('Argument too large'); }
            cacheStore.set(k, String(v));
          }
        },
        remove: (k) => cacheStore.delete(k),
        removeAll: (ks) => ks.forEach((k) => cacheStore.delete(k))
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => propStore.get(k) ?? null,
        setProperty: (k, v) => {
          const bytes = Buffer.byteLength(String(v), 'utf8');
          if (bytes > 9216) { propErrors.push(`setProperty(${k}) OVER 9KB: ${bytes}`); throw new Error('Property too large'); }
          propStore.set(k, String(v));
        },
        deleteProperty: (k) => propStore.delete(k),
        getProperties: () => Object.fromEntries(propStore.entries())
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    Utilities: {
      formatDate: (d, tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        const pad = (n) => String(n).padStart(2, '0');
        const m = new Date(dt.getTime() + 3 * 3600000);
        return fmt
          .replace('yyyy', m.getUTCFullYear())
          .replace('MM', pad(m.getUTCMonth() + 1))
          .replace('dd', pad(m.getUTCDate()))
          .replace('HH', pad(m.getUTCHours()))
          .replace('mm', pad(m.getUTCMinutes()))
          .replace('ss', pad(m.getUTCSeconds()));
      },
      getUuid: () => 'uuid-' + Math.random().toString(36).slice(2, 10),
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str)).digest()),
      computeHmacSha256Signature: (msg, key) => {
        const k = Buffer.isBuffer(key) ? key : (Array.isArray(key) ? Buffer.from(key.map((b) => b & 0xff)) : Buffer.from(String(key)));
        return Array.from(crypto.createHmac('sha256', k).update(String(msg)).digest());
      },
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      base64Decode: (s) => Array.from(Buffer.from(s, 'base64')),
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      sleep: () => {}
    },
    ContentService: {
      createTextOutput: (s) => ({ _text: s, setMimeType: function () { return this; }, getContent: function () { return this._text; } }),
      MimeType: { JSON: 'JSON' }
    },
    Session: { getScriptTimeZone: () => 'Europe/Moscow' },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{"ok":true}' }) },
    DriveApp: { getRootFolder: () => ({ getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => ({}) }) },
    Logger: { log: () => {} }
  };

  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gas/Code.gs'), 'utf8'), ctx, { filename: 'gas/Code.gs' });
  return { ctx, cacheStore, cacheErrors, propErrors };
}

test('v101.1.1 GAS live-data compat: strips legacy >12KB base64, normalizes Кофейня №1 -> ILLY, dedups legacy cash & caches cleanly', () => {
  const hugeB64 = 'data:image/jpeg;base64,' + 'A'.repeat(180000);
  const driveUrl = 'https://drive.google.com/thumbnail?id=1abcXYZ&sz=w1000';
  const todayIso = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);

  const tables = {
    'Настройки': [
      ['Ключ', 'Значение'],
      ['LOCATION', 'Кофейня №1'],
      ['DATA_REV', '42']
    ],
    'Сотрудники': [
      ['ID', 'Имя', 'Роль', 'Кофейня', 'Активен', 'PIN', 'Telegram ID'],
      ['st1', 'Борис', 'Владелец', 'Кофейня №1', 'да', '1234', '100'],
      ['st2', 'Алина', 'Бариста', 'Кофейня №1', 'да', '1111', '200']
    ],
    'Задачи': [
      ['Код', 'Блок', 'Группа', 'Название', 'Инструкция', 'Фото', 'Ответственный', 'Активен'],
      ['__SYS_CONFIG_V19__', 'Открытие', '', '__SYS_SYNC__', '{"legacy":true}', 'нет', 'Администратор', 'да'],
      ['t1', 'Открытие', 'Бар', 'Проверить кофемолку', '', 'да', 'Бариста', 'да']
    ],
    'Касса': [
      ['Дата', 'Наличные', 'Безнал', 'Чеков', 'Списания', 'Хиты', 'Бариста', 'Счётчик начало', 'Счётчик конец', 'Списания (порций)', 'Кофе (шт)', 'Не-кофе (шт)', 'На проверку (шт)', 'Неучтённые (шт)', 'Хэши CSV', 'Смены JSON'],
      ['2026-10-30', '1000 ₽', '500 ₽', '40', '0 ₽', 'Американо ×20', 'Алина', '', '', '0', '30', '10', '0', '0', '["h1"]', '[]'],
      [todayIso, '1200 ₽', '800 ₽', '55', '0 ₽', 'Капучино ×25', 'Алина', '', '', '0', '40', '15', '0', '0', '["h2"]', '[]']
    ],
    'Продажи': [
      ['Дата', 'Смена', 'Бариста', 'Товар', 'Тип', 'Цена', 'Кол-во', 'Сумма', 'Хэш'],
      ['2026-10-30', '1', 'Алина', 'Американо', 'coffee', 12, 20, 240, 'h1'],
      [todayIso, '1', 'Алина', 'Капучино', 'coffee', 15, 25, 375, 'h2']
    ],
    'Транзакции': [['Дата', 'Время', 'Чек', 'Товар', 'Кол-во', 'Цена', 'Сумма', 'Бариста']],
    'Расходы': [['ID', 'Дата', 'Категория', 'Сумма', 'Комментарий']],
    'Планы': [['День', 'План выручки', 'План чеков', 'Мин ср чек', 'Смена']],
    'Поломки': [
      ['ID', 'Дата', 'Время', 'Шаг', 'Описание', 'Срочность', 'Статус', 'Кто', 'Ответственный', 'Фото', 'Тип', 'История'],
      ['INC-OLD', '2026-11-13', '10:00', 'Кофемашина', 'Старая поломка', 'Срочно', 'Решена', 'Соня', 'Админ', hugeB64, 'Поломка', '[]'],
      ['INC-OPEN', todayIso, '09:00', 'Лента', 'Нужна лента', 'Критично', 'Новая проблема', 'Алина', 'Админ', driveUrl, 'Поломка', '[]']
    ],
    'Чек-листы': [
      ['Дата', 'Время', 'Блок', 'Бариста', 'Проблем', 'Фото JSON', 'Дедлайн', 'Статус срока'],
      ['2026-11-13', '22:23', 'Закрытие', 'Алина', 0, JSON.stringify([{ step: 'Машина', url: hugeB64 }]), '22:30', 'В срок'],
      [todayIso, '08:10', 'Открытие', 'Алина', 0, JSON.stringify([{ step: 'Селфи', url: driveUrl }]), '08:30', 'В срок']
    ],
    'Склад': [['ID', 'Название', 'Категория', 'Ед', 'Остаток', 'Мин', 'Цена', 'Обновлено']],
    'Техкарты': [['ID', 'Категория', 'Название', 'Объём', 'Цена', 'СрЦена', 'Ингредиенты', 'Рецепт', 'Подача', 'Активна', 'Себестоимость', 'Порядок']],
    'Таймлайн': [['Код', 'Название', 'Начало', 'Дедлайн', 'Касса', 'Активен', 'Порядок', 'Назначен', 'Дата']],
    'Coffee_illy_Cash': [
      ['дата', 'точка', 'сотрудник', 'наличные', 'безнал', 'итого', 'чеки', 'средний чек', 'списания', 'хиты', 'товары', 'обновлено'],
      ['2026-10-30', 'Кофейня №1', 'Алина', 1000, 500, 1500, 40, 37.5, 0, 'Американо ×20', '[{"name":"Американо","qty":20,"sum":240}]', '2026-10-30']
    ],
    'Coffee_illy_Expenses': [['№', 'дата', 'категория', 'сумма', 'комментарий', 'добавлено']],
    'Coffee_illy_Incidents': [['№', 'дата', 'время', 'точка', 'сотрудник', 'шаг', 'описание', 'срочность', 'фото', 'статус', 'ответственный']],
    'Coffee_illy_Logs': [['дата', 'время', 'блок', 'бариста', 'проблем', 'фото', 'дедлайн', 'статус', 'обновлено']]
  };

  const { ctx, cacheStore, cacheErrors, propErrors } = loadGasVm(tables);
  const rev = ctx.bumpDataRev_();
  const tokAdmin = 'st_admin_compat_001';
  const tokStaff = 'st_staff_compat_001';
  const now = Date.now();
  ctx.saveServerSession_({ token: tokAdmin, staffName: 'Борис', role: 'admin', issuedAt: now, expiresAt: now + 86400000 });
  ctx.saveServerSession_({ token: tokStaff, staffName: 'Алина', role: 'staff', issuedAt: now, expiresAt: now + 86400000 });

  const adminDto = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'admin', sessionToken: tokAdmin }) } }).getContent());
  assert.equal(adminDto.ok, true);
  assert.equal(adminDto.location, 'ILLY');
  assert.equal(adminDto.tasks.some((t) => t.id === '__SYS_CONFIG_V19__'), false, '__SYS_CONFIG_V19__ must be stripped');
  assert.equal(adminDto.cash.length, 2, 'Overlapping Coffee_illy_Cash date must not duplicate Касса');
  assert.equal(adminDto.cash.every((c) => c.hasProducts === true && c.products.length === 0), true, 'compactAdmin sets hasProducts without duplicating salesLog');
  assert.deepEqual(adminDto.productsByDate, {});

  const oldInc = adminDto.incidents.find((i) => i.id === 'INC-OLD');
  const openInc = adminDto.incidents.find((i) => i.id === 'INC-OPEN');
  assert.equal(oldInc.photo, '');
  assert.equal(oldInc.inlinePhotoOmitted, true);
  assert.equal(openInc.photo, driveUrl);

  const oldCl = adminDto.checklists.find((c) => c.date === '2026-11-13');
  const newCl = adminDto.checklists.find((c) => c.date === todayIso);
  assert.equal(oldCl.photos[0].url, '');
  assert.equal(oldCl.photos[0].legacyInlineOmitted, true);
  assert.equal(newCl.photos[0].url, driveUrl);

  assert.equal(cacheErrors.length, 0, 'No CacheService >100KB errors');
  assert.equal(propErrors.length, 0, 'No PropertiesService >9KB errors');
  assert.ok(cacheStore.has(`admin_dto_${ctx.SERVER_VERSION}_illy_main_${rev}_180`), 'Admin DTO must be cached');

  const bootDto = JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action: 'staff_bootstrap', sessionToken: tokStaff, staffName: 'Алина' }) } }).getContent());
  assert.equal(bootDto.ok, true);
  assert.ok(cacheStore.has(`boot_base_${ctx.SERVER_VERSION}_illy_main_${rev}`), 'Bootstrap cache key must be scoped by shopId');
  const bootOldInc = bootDto.incidents.find((i) => i.id === 'INC-OLD');
  assert.ok(!bootOldInc || bootOldInc.photo === '', 'Closed incident in bootstrap must not carry >8KB inline base64 photo');
});

test('v101.1.1 AI Advisor answerQuestion handles raw state & precomputed report without NaN', () => {
  const advisor = require(path.join(ROOT, 'js/ai-advisor.js'));
  const rawState = {
    cash: [{ date: '2026-12-08', revenue: 2100, cash: 1400, card: 700, checks: 65, barista: 'Алина' }],
    salesLog: [{ date: '2026-12-08', name: 'Американо', kind: 'Кофе', qty: 30, sum: 900, price: 30, barista: 'Алина' }],
    staff: [{ name: 'Алина', role: 'Бариста', active: true }]
  };
  const a1 = advisor.answerQuestion('где проседаем', rawState, rawState);
  const a2 = advisor.answerQuestion('где проседаем', null, rawState);
  assert.ok(a1 && a1.title && !/\bNaN\b|\bundefined\b/.test(JSON.stringify(a1)));
  assert.ok(a2 && a2.title && !/\bNaN\b|\bundefined\b/.test(JSON.stringify(a2)));
});

test('v101.1.1 Dashboard normalizeDashLayout upgrades legacy layout placing advisor right after overview', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/app-dashboard.js'), 'utf8');
  assert.match(src, /if\s*\(t\s*===\s*'advisor'\)\s*\{[\s\S]*?rawNavOrder\.indexOf\('overview'\)/);
  assert.match(src, /if\s*\(t\s*===\s*'overview'\s*&&\s*id\s*===\s*'advisor_pulse'\)/);
});

test('v101.1.1 Fluid motion & CSS guards: desktop vertical sidebar hides pill, static sidebar skips edge swipe, sheet yields to scroll', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/m3-soft.css'), 'utf8');
  assert.match(css, /html:not\(\.is-tg-webapp\)\s*\.bnav-fluid-pill\s*\{\s*display:\s*none\s*!important;\s*\}/);

  const fluid = require(path.join(ROOT, 'js/fluid-motion.js'));
  let displayVal = 'block';
  const fakePill = { className: 'bnav-fluid-pill', style: { display: 'block', width: '', transform: '' }, setAttribute: () => {} };
  const fakeBtn = { getBoundingClientRect: () => ({ left: 0, width: 200 }) };
  const fakeNav = {
    querySelector: (sel) => (sel === 'button.active' ? fakeBtn : (sel === '.bnav-fluid-pill' ? fakePill : null)),
    getBoundingClientRect: () => ({ left: 0, width: 220, height: 700 })
  };
  global.document = { createElement: () => fakePill };
  fluid.syncFluidTabbar(fakeNav);
  assert.equal(fakePill.style.display, 'none', 'Vertical desktop sidebar must hide horizontal fluid pill');
  delete global.document;
});
