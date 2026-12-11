import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const gasPath = path.join(ROOT, 'gas', 'Code.gs');

function createMultiShopGasHarness() {
  const propsStore = new Map();
  const cacheStore = new Map();
  const spreadsheets = new Map();

  function makeSheet(name, rowsInit = []) {
    const data = rowsInit.map((r) => r.slice());
    return {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 0),
      clearContents: () => { data.length = 0; },
      appendRow: (r) => { data.push(r.slice()); },
      hideSheet: () => {},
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
        setFontWeight() { return this; },
        setBackground() { return this; },
        setFontColor() { return this; }
      }),
      setFrozenRows: () => {},
      _rows: data
    };
  }

  function makeSpreadsheet(id, name) {
    const sheets = new Map();
    const ss = {
      getId: () => id,
      getName: () => name,
      getSheets: () => Array.from(sheets.values()),
      getSheetByName: (n) => sheets.get(n) || null,
      insertSheet: (n) => { const s = makeSheet(n, []); sheets.set(n, s); return s; },
      toast: () => {}
    };
    spreadsheets.set(id, ss);
    return ss;
  }

  const masterSs = makeSpreadsheet('SPREADSHEET_MAIN_000000000001', 'Coffee_illy');
  const s1 = masterSs.insertSheet('Настройки');
  s1._rows.push(['Параметр', 'Значение'], ['LOCATION', 'ILLY Центр']);
  const sTasks = masterSs.insertSheet('Задачи');
  sTasks._rows.push(['ID', 'Блок', 'Группа', 'Задача', 'Инструкция', 'Фото', 'Отв', 'Активна'], ['T1', 'Открытие', '', 'Включить кофемашину', '', 'нет', 'Бариста', 'да']);
  const sTtk = masterSs.insertSheet('Техкарты');
  sTtk._rows.push(['Напиток', 'Объём', 'Состав'], ['Капучино', '200 мл', 'Эспрессо + молоко']);
  const sPlans = masterSs.insertSheet('Планы');
  sPlans._rows.push(['День', 'Выручка', 'Ср. чек', 'Чеки', 'Смена'], ['Пн', 2200, 35, 70, 'Соня']);
  const sInv = masterSs.insertSheet('Склад');
  sInv._rows.push(['ID', 'Название', 'Ед', 'Остаток', 'Мин'], ['INV1', 'Зерно ILLY', 'кг', 12, 3]);
  const sCash = masterSs.insertSheet('Касса');
  sCash._rows.push(['Дата', 'Наличные', 'Безнал', 'Чеков'], ['2026-12-08', 1500, 700, 65]);
  const sInc = masterSs.insertSheet('Поломки');
  sInc._rows.push(['ID', 'Дата', 'Время', 'Участок', 'Текст', 'Приоритет', 'Статус'], ['INC1', '2026-12-08', '10:00', 'Гриндер', 'Шумит', 'Важно', 'Новая']);
  const sChk = masterSs.insertSheet('Чек-листы');
  sChk._rows.push(['Дата', 'Время', 'Блок', 'Кто', 'Статус', 'Фото', 'Опоздание'], ['2026-12-08', '08:00', 'Открытие', 'Соня', 'ОК', '[]', 'нет']);
  const sSt = masterSs.insertSheet('Сотрудники');
  sSt._rows.push(['ID', 'Имя', 'Роль', 'TG', 'Активен'], ['S1', 'Соня', 'Бариста', '', 'да']);

  let createdSeq = 1;
  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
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
    SpreadsheetApp: {
      getActiveSpreadsheet: () => masterSs,
      openById: (id) => {
        if (!spreadsheets.has(id)) throw new Error('NOT_FOUND: ' + id);
        return spreadsheets.get(id);
      },
      create: (title) => {
        const nid = 'SPREADSHEET_SHARD_' + String(++createdSeq).padStart(8, '0');
        return makeSpreadsheet(nid, title);
      },
      flush: () => {}
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: () => [1, 2, 3],
      formatDate: (dt, _tz, fmt) => {
        const d = new Date(dt);
        if (fmt === 'yyyy-MM-dd') return d.toISOString().slice(0, 10);
        if (fmt === 'HH:mm') return '15:00';
        return d.toISOString();
      },
      getUuid: () => 'uuid-1234'
    },
    ContentService: {
      createTextOutput: (t) => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } }),
      MimeType: { JSON: 'JSON' }
    }
  };
  const code = fs.readFileSync(gasPath, 'utf8');
  vm.runInNewContext(code, sandbox);
  return { sandbox, masterSs, spreadsheets, propsStore };
}

test('extractSpreadsheetId_ parses full URLs, bare IDs, and rejects invalid strings', () => {
  const { sandbox } = createMultiShopGasHarness();
  assert.equal(
    sandbox.extractSpreadsheetId_('https://docs.google.com/spreadsheets/d/1FWFec1EvqeQ_2lnVIftyTgkeYfzIqFmmRWucpAaedqM/edit?usp=sharing'),
    '1FWFec1EvqeQ_2lnVIftyTgkeYfzIqFmmRWucpAaedqM'
  );
  assert.equal(
    sandbox.extractSpreadsheetId_('1FWFec1EvqeQ_2lnVIftyTgkeYfzIqFmmRWucpAaedqM'),
    '1FWFec1EvqeQ_2lnVIftyTgkeYfzIqFmmRWucpAaedqM'
  );
  assert.equal(sandbox.extractSpreadsheetId_('invalid_short'), '');
});

test('createShopShard_ auto-provisions isolated spreadsheet, clones templates with zeroed stock, and routes resolveShopContext_', () => {
  const { sandbox, masterSs, spreadsheets } = createMultiShopGasHarness();
  const created = sandbox.createShopShard_(masterSs, {
    name: 'ILLY Вокзал',
    address: 'ул. Мира, 5',
    autoCreateSheet: true,
    cloneTemplate: true
  });
  assert.equal(created.ok, true);
  assert.equal(created.shops.length, 2);
  assert.ok(created.shop.spreadsheetId && created.shop.spreadsheetId !== masterSs.getId());
  assert.equal(created.cloned.tasks, 1);
  assert.equal(created.cloned.ttk, 1);
  assert.equal(created.cloned.plans, 1);
  assert.equal(created.cloned.inventory, 1);

  const shardSs = spreadsheets.get(created.shop.spreadsheetId);
  assert.equal(shardSs.getSheetByName('Склад')._rows[1][3], 0, 'cloned inventory stock must start at 0');

  // Routing check
  const ctx = sandbox.resolveShopContext_({ shopId: created.shop.id });
  assert.equal(ctx.shopId, created.shop.id);
  assert.equal(ctx.ss.getId(), created.shop.spreadsheetId);
  assert.equal(ctx.isMaster, false);

  // Unknown shop rejected
  assert.throws(() => sandbox.resolveShopContext_({ shopId: 'shop_evil_999' }), /SHOP_NOT_FOUND/);
});

test('Per-shop DATA_REV isolation & _SYS_STATE storage (zero PropertiesService bloat for secondary shops)', () => {
  const { sandbox, masterSs, propsStore } = createMultiShopGasHarness();
  const created = sandbox.createShopShard_(masterSs, { name: 'ILLY Парк', autoCreateSheet: true, cloneTemplate: false });
  const sid = created.shop.id;

  const revMainBefore = sandbox.bumpDataRev_('illy_main');
  const revShard = sandbox.bumpDataRev_(sid);
  assert.notEqual(revMainBefore, '');
  assert.notEqual(revShard, '');
  assert.equal(sandbox.getDataRev_('illy_main'), revMainBefore, 'secondary rev bump must not clobber illy_main rev');

  // Switch context to secondary shop and write large (>42KB) chunked state
  sandbox.resolveShopContext_({ shopId: sid });
  const bigDraft = { text: 'X'.repeat(50000) };
  sandbox.setJsonProp_('COFFEE_USER_DRAFTS_JSON', bigDraft);

  assert.equal(propsStore.has('COFFEE_USER_DRAFTS_JSON'), false, 'secondary shop must NOT write COFFEE_USER_DRAFTS_JSON into PropertiesService');
  const readBack = sandbox.getJsonProp_('COFFEE_USER_DRAFTS_JSON', null);
  assert.equal(readBack.text.length, 50000, '_SYS_STATE chunking must round-trip >42KB cleanly');
});

test('getNetworkSummary_ aggregates totals and per-shop KPIs across multiple spreadsheets', () => {
  const { sandbox, masterSs, spreadsheets } = createMultiShopGasHarness();
  const created = sandbox.createShopShard_(masterSs, { name: 'ILLY Набережная', autoCreateSheet: true, cloneTemplate: true });
  const shardSs = spreadsheets.get(created.shop.spreadsheetId);
  shardSs.getSheetByName('Касса')._rows.push(['2026-12-08', 2000, 1000, 80]);

  const net = sandbox.getNetworkSummary_(masterSs, { days: 0 });
  assert.equal(net.ok, true);
  assert.equal(net.totals.activeShopsCount, 2);
  assert.equal(net.totals.totalRev, 5200);
  assert.equal(net.totals.totalChecks, 145);
  assert.equal(net.shops.length, 2);
  assert.equal(net.shops[0].name, 'ILLY Набережная', 'sorted descending by revenue');
  assert.equal(net.shops[0].isSharded, true);
});

test('Frontend multi-shop wiring: cloud-sync, app-dashboard, app-index', () => {
  const sync = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const dash = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const idx = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');

  assert.match(sync, /createShop:\s*createShop/);
  assert.match(sync, /fetchNetworkSummary:\s*fetchNetworkSummary/);
  assert.match(sync, /getActiveShopId:\s*getActiveShopId/);
  assert.match(dash, /data-widget-id="network_hub"/);
  assert.match(dash, /data-shop-copy-link/);
  assert.match(idx, /coffee_illy_v101_state_/);
});
