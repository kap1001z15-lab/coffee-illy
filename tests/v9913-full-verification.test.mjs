import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createMockGasEnv() {
  const propsStore = {};
  const cacheStore = {};
  const sheets = {};
  const tgSent = [];

  const makeSheet = (name, initialRows = []) => {
    const data = initialRows.map((r) => r.slice());
    return {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 12),
      getDataRange: () => ({
        getValues: () => (data.length ? data.map((r) => r.slice()) : [['']]),
      }),
      getRange: (r, c, numRows = 1, numCols = 1) => ({
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            const idx = r - 1 + i;
            while (data.length <= idx) data.push(new Array(numCols).fill(''));
            for (let j = 0; j < vals[i].length; j++) data[idx][c - 1 + j] = vals[i][j];
          }
        },
        setValue: (val) => {
          const idx = r - 1;
          while (data.length <= idx) data.push(new Array(Math.max(2, c)).fill(''));
          data[idx][c - 1] = val;
        },
        clearContent: () => {
          for (let i = 0; i < numRows; i++) {
            const idx = r - 1 + i;
            if (data[idx]) {
              for (let j = 0; j < numCols; j++) data[idx][c - 1 + j] = '';
            }
          }
          while (data.length > 1 && data[data.length - 1].every((v) => v === '')) data.pop();
        },
      }),
      clearContents: () => { data.length = 0; },
      appendRow: (row) => data.push(row.slice()),
      _data: data,
    };
  };

  sheets['Чек-листы'] = makeSheet('Чек-листы', [
    ['Дата', 'Время', 'Блок', 'Кто', 'Выполнено'],
    ['2025-01-10', '08:30', 'Открытие', '=CMD()', '10/10'],
    ['2026-12-03', '08:25', 'Открытие', 'Соня', '10/10'],
  ]);
  sheets['Продажи'] = makeSheet('Продажи', [
    ['Дата', 'Смена', 'Бариста', 'Номенклатура', 'Категория', 'Цена', 'Количество', 'Сумма', 'Хэш CSV'],
    ['2025-02-01', 'Соня', 'Соня', '+Капучино', 'coffee', 55, 2, 110, 'h1'],
    ['2026-12-04', 'Алина', 'Алина', 'Латте', 'coffee', 60, 1, 60, 'h2'],
  ]);
  sheets['Транзакции'] = makeSheet('Транзакции', [
    ['Дата', 'Время', 'Номер чека', 'Способ оплаты', 'Сумма', 'Пользователь POS', 'Бариста', 'Хэш CSV'],
    ['2025-03-05', '09:10', 'R001', 'Нал', 55, 'Соня', 'Соня', 'h1'],
    ['2026-12-04', '10:00', 'R002', 'Карта', 60, 'Алина', 'Алина', 'h2'],
  ]);
  sheets['Аудит'] = makeSheet('Аудит', [
    ['Дата', 'Время', 'Кто', 'Действие', 'Детали'],
    ['2025-01-02', '10:00', 'Администратор', 'Старое событие', '=IMPORTDATA("x")'],
    ['2026-12-04', '11:00', 'Администратор', 'Новое событие', 'Ок'],
  ]);
  sheets['Касса'] = makeSheet('Касса', [['Дата', 'Нал', 'Безнал']]);
  sheets['Настройки'] = makeSheet('Настройки', [['Ключ', 'Значение'], ['LOCATION', 'ILLY']]);

  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => { sheets[n] = makeSheet(n, []); return sheets[n]; },
  };

  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(propsStore, k) ? propsStore[k] : null),
        setProperty: (k, v) => { propsStore[k] = String(v); },
        deleteProperty: (k) => { delete propsStore[k]; },
        getProperties: () => ({ ...propsStore }),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (Object.prototype.hasOwnProperty.call(cacheStore, k) ? cacheStore[k] : null),
        put: (k, v) => { cacheStore[k] = String(v); },
        remove: (k) => { delete cacheStore[k]; },
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str)).digest()),
      formatDate: (d, _tz, fmt) => {
        const dt = d instanceof Date ? d : new Date();
        if (fmt === 'yyyy-MM-dd') return dt.toISOString().slice(0, 10);
        return '12:00';
      },
      getUuid: () => 'uuid-' + Math.random().toString(16).slice(2),
    },
    SpreadsheetApp: { flush: () => {} },
    Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });
  sandbox.sendTg_ = (_ss, text) => { tgSent.push(String(text)); return true; };
  return { sandbox, ss, sheets, tgSent, cacheStore };
}

test('v99.13.0 Full DOM & Button Wiring Audit: every nav tab, static button, and modal handler in index.html & dashboard.html is wired with zero inline onclick', () => {
  const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const dashHtml = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');

  // Strict CSP: zero inline onclick handlers
  assert.ok(!/\sonclick\s*=/i.test(idxHtml), 'index.html must have zero inline onclick');
  assert.ok(!/\sonclick\s*=/i.test(dashHtml), 'dashboard.html must have zero inline onclick');

  // Every data-tab button in dashboard.html must have a corresponding tab handler in app-dashboard.js
  const navTabs = [...dashHtml.matchAll(/data-tab="([a-z0-9_-]+)"/g)].map((m) => m[1]);
  assert.ok(navTabs.length >= 6, 'dashboard.html must define main navigation tabs');
  for (const tab of new Set(navTabs)) {
    const hasBranch = dashJs.includes(`tab === '${tab}'`) || dashJs.includes(`tab === "${tab}"`) || dashJs.includes(`'${tab}'`);
    assert.ok(hasBranch, `Dashboard navigation tab "${tab}" must be handled in js/app-dashboard.js`);
  }

  // Every <button id="..."> in index.html and dashboard.html must be referenced in JS
  const idxBtns = [...idxHtml.matchAll(/<button[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  for (const id of idxBtns) {
    assert.ok(idxJs.includes(id), `Button #${id} in index.html must be wired in js/app-index.js`);
  }
  const dashBtns = [...dashHtml.matchAll(/<button[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  const bootJs = fs.readFileSync(path.join(ROOT, 'js', 'dashboard-boot.js'), 'utf8');
  for (const id of dashBtns) {
    assert.ok(dashJs.includes(id) || bootJs.includes(id), `Button #${id} in dashboard.html must be wired in dashboard JS`);
  }

  // 100% cloud-sync gasPost action parity with gas/Code.gs doPost
  const csJs = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const gasCode = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');
  const actions = [...csJs.matchAll(/gasPost\(\s*['"]([a-z0-9_]+)['"]/g)].map((m) => m[1]);
  assert.ok(actions.length >= 15, 'cloud-sync.js must call GAS actions');
  for (const act of new Set(actions)) {
    assert.ok(gasCode.includes(`'${act}'`) || gasCode.includes(`"${act}"`), `GAS doPost must handle action "${act}"`);
  }
});

test('v99.13.0 Archive Fix: archiveOldLogs_ archives Чек-листы, Продажи, Транзакции & Аудит without double-counting and neutralizes formulas', () => {
  const { sandbox, ss, sheets } = createMockGasEnv();
  const res = sandbox.archiveOldLogs_(ss, { olderThanDays: 180 });
  assert.equal(res.ok, true);
  assert.equal(res.moved.checklists, 1);
  assert.equal(res.moved.sales, 1);
  assert.equal(res.moved.transactions, 1);
  assert.equal(res.moved.audit, 1);
  assert.equal(res.moved.total, 4);
  assert.equal(res.totalArchived, 4, 'totalArchived must equal moved.total (no double-counting!)');

  // Recent rows and headers preserved in active sheets
  assert.equal(sheets['Чек-листы']._data.length, 2);
  assert.equal(sheets['Продажи']._data.length, 2);
  assert.equal(sheets['Транзакции']._data.length, 2);
  // Archived formulas neutralized
  assert.ok(String(sheets['Архив_Чеклисты']._data[1][3]).startsWith("'="), 'Archived checklist formula neutralized');
  assert.ok(String(sheets['Архив_Продажи']._data[1][3]).startsWith("'+"), 'Archived sales formula neutralized');
  assert.ok(String(sheets['Архив_Аудит']._data[1][4]).startsWith("'="), 'Archived audit formula neutralized');
});

test('v99.13.0 Silent Error Monitoring: swallow_ ring-buffer, getSystemHealth_, and deduped sendDailyErrorDigest_', () => {
  const { sandbox, ss, tgSent } = createMockGasEnv();

  // 0 errors -> silent!
  const cleanDig = sandbox.sendDailyErrorDigest_(ss);
  assert.equal(cleanDig.sent, false);
  assert.equal(cleanDig.errors24h, 0);
  assert.equal(tgSent.length, 0);

  // Record 2 errors via swallow_
  sandbox.swallow_('uploadPhotoToDrive_', new Error('DRIVE_QUOTA_TEMP'));
  sandbox.swallow_('doPost', new Error('LOCK_TIMEOUT'));
  const health = sandbox.getSystemHealth_(ss);
  assert.equal(health.errors24h, 2);
  assert.equal(health.sheetRows['Продажи'], 2);

  // First digest sends 1 TG alert
  const dig1 = sandbox.sendDailyErrorDigest_(ss);
  assert.equal(dig1.sent, true);
  assert.equal(dig1.errors24h, 2);
  assert.equal(tgSent.length, 1);
  assert.ok(tgSent[0].includes('DRIVE_QUOTA_TEMP'));

  // Second digest same day is deduped
  const dig2 = sandbox.sendDailyErrorDigest_(ss);
  assert.equal(dig2.sent, false);
  assert.equal(dig2.deduped, true);
  assert.equal(tgSent.length, 1);
});

test('v99.13.0 Client Enhancements: CoffeeCameraV94.compressDataUrl, Barista 1-tap quick-problem chips, Warehouse runway & SystemHealth UI', async () => {
  const camCode = fs.readFileSync(path.join(ROOT, 'js', 'camera.js'), 'utf8');
  const ctx = { console, Promise, Math, Number, String, RegExp, window: {} };
  vm.createContext(ctx);
  vm.runInContext(camCode, ctx, { filename: 'camera.js' });
  assert.equal(typeof ctx.window.CoffeeCameraV94.compressDataUrl, 'function');
  assert.equal(await ctx.window.CoffeeCameraV94.compressDataUrl(''), '');
  assert.equal(await ctx.window.CoffeeCameraV94.compressDataUrl('https://example.com/a.jpg'), 'https://example.com/a.jpg');

  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  assert.ok(idxJs.includes('id="prob-quick-chips"'), 'Quick-problem chips container must exist in app-index.js');
  assert.ok(idxJs.includes('data-quick-prob="Заканчивается молоко"'), 'Quick-problem chip for milk must exist');

  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  assert.ok(dashJs.includes('runwayDays'), 'Warehouse days-of-runway forecast must exist in app-dashboard.js');
  assert.ok(dashJs.includes('id="sys-health-bar"'), 'System health bar must exist in app-dashboard.js');
});
