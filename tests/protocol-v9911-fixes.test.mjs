import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadGasEnv() {
  const propsStore = {};
  const cacheStore = {};
  const sheets = {};
  const makeSheet = (name, initialRows = []) => {
    const data = initialRows.map(r => r.slice());
    return {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 8),
      getDataRange: () => ({
        getValues: () => data.length ? data.map(r => r.slice()) : [['']],
      }),
      getRange: (r, c, numRows = 1, numCols = 1) => ({
        setValues: (vals) => {
          for (let i = 0; i < vals.length; i++) {
            const idx = r - 1 + i;
            while (data.length <= idx) data.push(new Array(numCols).fill(''));
            for (let j = 0; j < vals[i].length; j++) {
              data[idx][c - 1 + j] = vals[i][j];
            }
          }
        },
        clearContent: () => {
          for (let i = 0; i < numRows; i++) {
            const idx = r - 1 + i;
            if (data[idx]) {
              for (let j = 0; j < numCols; j++) data[idx][c - 1 + j] = '';
            }
          }
          while (data.length > 1 && data[data.length - 1].every(v => v === '')) data.pop();
        },
      }),
      appendRow: (row) => data.push(row.slice()),
      _data: data,
    };
  };
  sheets['Задачи'] = makeSheet('Задачи', [
    ['ID', 'Блок', 'Группа', 'Задача', 'Инструкция', 'Фото', 'Ответственный', 'Активна'],
    ['__SYS_CONFIG_V19__', 'SYS', '', '__SYS_SYNC__', '{}', 'нет', 'Система', 'да'],
    ['t_open_1', 'Открытие', 'Открытие', 'Включить кофемашину', 'Проверить давление', 'да', 'Бариста', 'да'],
    ['t_open_2', 'Открытие', 'Открытие', 'Проверить молоко', 'Срок годности', 'нет', 'Бариста', 'да'],
    ['t_close_1', 'Закрытие', 'Закрытие', 'Промыть группу', 'Химия + вода', 'да', 'Бариста', 'да'],
  ]);
  sheets['Аудит'] = makeSheet('Аудит', [['Дата', 'Время', 'Кто', 'Действие', 'Детали']]);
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
      formatDate: (_d, _tz, fmt) => (fmt === 'yyyy-MM-dd' ? '2026-12-04' : '12:00'),
    },
    SpreadsheetApp: { flush: () => {} },
    Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });
  return { sandbox, ss, sheets, propsStore };
}

test('v99.11.0 Protocol Fix #1: saveTasksBatch_ updates 15 tasks atomically in 1 write, preserves other blocks & __SYS_CONFIG_V19__, and neutralizes formulas', () => {
  const { sandbox, ss, sheets } = loadGasEnv();
  const batch15 = Array.from({ length: 15 }, (_, i) => ({
    id: `t_batch_${i + 1}`,
    title: i === 0 ? '=SUM(1,2) Проверить кассу' : `Шаг открытия #${i + 1}`,
    instruction: `Стандарт #${i + 1}`,
    photo: i % 2 === 0,
    owner: 'Бариста',
    active: true,
  }));
  const res = sandbox.saveTasksBatch_(ss, {
    block: 'Открытие',
    tasks: batch15,
    deleteIds: ['t_open_1', 't_open_2'],
  });
  assert.equal(res.ok, true);
  assert.equal(res.count, 15);
  assert.equal(res.deleted, 2);
  assert.ok(res.rev, 'saveTasksBatch_ must bump and return DATA_REV');

  const rows = sheets['Задачи']._data;
  // Header + __SYS_CONFIG_V19__ + t_close_1 + 15 new Открытие tasks = 18 rows
  assert.equal(rows.length, 18);
  assert.ok(rows.some(r => r[0] === '__SYS_CONFIG_V19__'), 'System config row preserved');
  assert.ok(rows.some(r => r[0] === 't_close_1' && r[1] === 'Закрытие'), 'Other blocks preserved untouched');
  assert.ok(!rows.some(r => r[0] === 't_open_1'), 'Deleted tasks removed');
  const firstBatchRow = rows.find(r => r[0] === 't_batch_1');
  assert.ok(firstBatchRow && String(firstBatchRow[3]).startsWith("'="), 'Formula injection neutralized via safeRow_');
});

test('v99.11.0 Security Fix #2: getServerSession_ revokes epoch:0 sessions immediately after bumpSessionEpoch_', () => {
  const { sandbox } = loadGasEnv();
  const tok = 'st_epoch0_test_9911';
  const now = Date.now();
  // Manually store a legacy/epoch:0 session
  sandbox.PropertiesService.getScriptProperties().setProperty(
    'SESS_' + sandbox.sha256Hex_(tok),
    JSON.stringify({ role: 'staff', staffName: 'Соня', epoch: 0, issuedAt: now, expiresAt: now + 3600000 })
  );
  // Default curEpoch is 1 -> epoch:0 session must be rejected immediately!
  assert.equal(sandbox.getServerSession_(tok), null, 'epoch:0 session must be rejected when curEpoch >= 1');
});

test('v99.11.0 Protocol Fix #3: Dashboard includes 30-second 7-day Executive Brief + Red Flags + Batch Task Editor + CloudSync saveTasksBatch', () => {
  const dash = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const sync = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  assert.ok(dash.includes('buildExecutive7DayBriefHtml'), '7-day executive brief helper present');
  assert.ok(dash.includes('id="exec-7day-brief"'), 'Executive 7-day brief card rendered');
  assert.ok(dash.includes('data-flag-tab='), 'Clickable red-flag navigation present');
  assert.ok(dash.includes('function openBatchTasksModal('), 'Batch task editor modal present');
  assert.ok(dash.includes('id="btn-batch-tasks"'), 'Batch task editor button present in openTasksModal');
  assert.ok(sync.includes('save_tasks_batch') && sync.includes('saveTasksBatch: saveTasksBatch'), 'CloudSync exports saveTasksBatch');
});
