import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STAGING_APP = path.resolve(__dirname, '..');
const GAS_CODE = fs.readFileSync(path.resolve(__dirname, '..', 'gas', 'Code.gs'), 'utf8');
const POS_PARSER_URL = 'file:///' + path.join(STAGING_APP, 'js', 'pos-csv-parser.js').replace(/\\/g, '/');

function createGasForRefundTests() {
  const propsStore = new Map();
  const cacheStore = new Map();
  const sheets = new Map();
  function makeSheet(name) {
    const data = [];
    return {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 0),
      appendRow: (row) => { data.push([...row]); },
      deleteRow: (r1) => { data.splice(r1 - 1, 1); },
      deleteRows: (r1, n) => { data.splice(r1 - 1, n); },
      clearContents: () => { data.length = 0; },
      getDataRange: () => ({
        getValues: () => data.map((r) => [...r]),
        getFormulas: () => data.map((r) => r.map((c) => (typeof c === 'string' && c.startsWith('=') ? c : '')))
      }),
      getRange: (r1, c1, nr = 1, nc = 1) => ({
        getValues: () => Array.from({ length: nr }, (_, r) => Array.from({ length: nc }, (_, c) => (data[r1 - 1 + r] && data[r1 - 1 + r][c1 - 1 + c]) ?? '')),
        setValues: (vals) => {
          for (let r = 0; r < vals.length; r++) {
            const idx = r1 - 1 + r;
            while (data.length <= idx) data.push([]);
            for (let c = 0; c < vals[r].length; c++) data[idx][c1 - 1 + c] = vals[r][c];
          }
        },
        setValue: (v) => { while (data.length < r1) data.push([]); data[r1 - 1][c1 - 1] = v; },
        clearContent: () => {}
      })
    };
  }
  const ss = {
    getId: () => 'STG_REFUNDS',
    getName: () => 'Staging_Refunds',
    getSheets: () => [...sheets.values()],
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => { const sh = makeSheet(n); sheets.set(n, sh); return sh; }
  };
  const sandbox = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush: () => {} },
    DriveApp: { Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', PRIVATE: 'PRIVATE' }, Permission: { VIEW: 'VIEW', NONE: 'NONE' }, getFoldersByName: () => ({ hasNext: () => false }), createFolder: () => ({ getId: () => 'f1', setSharing: () => {}, getFiles: () => ({ hasNext: () => false }), getFolders: () => ({ hasNext: () => false }) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => propsStore.get(k) || null, setProperty: (k, v) => propsStore.set(k, String(v)), deleteProperty: (k) => propsStore.delete(k), getProperties: () => Object.fromEntries(propsStore.entries()) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cacheStore.get(k) || null, put: (k, v) => cacheStore.set(k, String(v)), remove: (k) => cacheStore.delete(k) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_a, raw) => [...crypto.createHash('sha256').update(String(raw)).digest()].map((b) => (b > 127 ? b - 256 : b)),
      computeHmacSha256Signature: () => [],
      formatDate: (d, _t, fmt) => (fmt === 'yyyy-MM-dd' ? '2026-12-05' : '12:00'),
      getUuid: () => crypto.randomUUID(),
      base64Decode: (s) => Buffer.from(s, 'base64'), base64Encode: (b) => Buffer.from(b).toString('base64'),
      newBlob: (b, t, n) => ({ bytes: b, type: t, name: n, getContentType: () => t, getBytes: () => Buffer.from(String(b || ''), 'utf8') })
    },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: (t) => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } }) },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{"ok":true}' }) },
    Logger: { log: () => {} },
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent
  };
  vm.runInNewContext(GAS_CODE, sandbox, { filename: 'Code.gs' });
  const initRes = sandbox.INITIAL_SETUP_WITH_RANDOM_PIN('REF');
  const post = (p) => JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify(p) } }).getContent());
  const l0 = post({ action: 'auth_login', role: 'admin', pin: initRes.initialAdminPin });
  const ch = post({ action: 'change_admin_pin', sessionToken: l0.sessionToken, oldPin: initRes.initialAdminPin, newPin: '951753' });
  return { sandbox, post, adminTok: ch.sessionToken, ss, propsStore };
}

test('POS CSV Unified Classification & Net Refund Calculation: cash, card, partial refunds, unknown -> review', async () => {
  const posMod = await import(POS_PARSER_URL);
  const api = posMod.default || posMod;

  const csvSales = '\uFEFF' + [
    'Номенклатура;Количество;Цена;Сумма',
    ';;;',
    'Эспрессо шт;2;120;240',
    'Смузи Матча Тропик;1;abc;290',
    'Возврат Эспрессо шт;-1;120;-120',
    'Вода 0.5;2;50;100',
    'Вода 0.5 Возврат;-1;50;-50',
    'Ошибочная строка;нет_числа;0;0'
  ].join('\n');

  const csvTx = [
    'Дата;Номер;Способ оплаты;Сумма документа;Пользователь POS',
    '05.12.2026 09:10:00;CHK-100;Наличные;240;Соня',
    '05.12.2026 09:15:00;CHK-101;Карта банка;390;Соня',
    '05.12.2026 09:20:00;CHK-102-REFUND;Наличные;-120;Соня',
    '05.12.2026 09:25:00;CHK-103-REF;Возврат карта;50;Соня'
  ].join('\n');

  const batch = api.parsePosBatch([
    { name: '2026-12-05_Соня_Продажи.csv', text: csvSales },
    { name: '2026-12-05_Соня_Транзакции.csv', text: csvTx }
  ], ['Соня']);

  assert.equal(batch.days.length, 1);
  const d = batch.days[0];
  assert.equal(d.cash, 120, 'Net cash = 240 - 120');
  assert.equal(d.card, 340, 'Net card = 390 - 50 (explicit Возврат карта)');
  assert.equal(d.revenue, 460, 'Net revenue = 120 + 340 = 460');
  assert.equal(d.refundCash, 120);
  assert.equal(d.refundCard, 50);
  assert.equal(d.refunds, 170);
  assert.equal(d.refundChecks, 2);
  assert.equal(d.checks, 2);
  assert.equal(d.reviewQty, 1, 'Unknown item Смузи Матча Тропик tracked in reviewQty');

  const unknownProd = d.products.find((p) => p.name === 'Смузи Матча Тропик');
  assert.equal(unknownProd.kind, 'review', 'Frontend parser classifies unknown item identically as review');

  const { sandbox } = createGasForRefundTests();
  assert.equal(sandbox.classifyCoffeeServer_('Смузи Матча Тропик'), 'review', 'Backend classifyCoffeeServer_ matches frontend');
  assert.equal(sandbox.classifyCoffeeServer_('Эспрессо шт'), 'coffee');
  assert.equal(sandbox.classifyCoffeeServer_('Без Лактозное молоко шт'), 'non_coffee');
});

test('Stage 5 Option A Refunds on GAS: Sales/Transactions/Reports deduct revenue, packaged retail restocks, prepared drinks DO NOT restock, duplicate returns blocked', () => {
  const { sandbox, post, adminTok, ss, propsStore } = createGasForRefundTests();
  const invBefore = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));

  // Sell 2 bottles of water + 2 espressos, return 1 water bottle (-50) and 1 espresso (-100)
  const res = post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: '2026-12-05',
    cash: 150,
    card: 0,
    checks: 2,
    refunds: 150,
    products: [
      { name: 'Вода без газа 0.5', qty: 2, sum: 100 },
      { name: 'Вода без газа 0.5 Возврат', qty: -1, sum: -50, refundKey: 'ref_water_1' },
      { name: 'Эспрессо', qty: 2, sum: 200 },
      { name: 'Эспрессо (возврат)', qty: -1, sum: -100, refundKey: 'ref_esp_1' }
    ],
    transactions: [
      { date: '2026-12-05', receiptNo: 'R-200', paymentType: 'cash', amount: 300, barista: 'Соня' },
      { date: '2026-12-05', receiptNo: 'R-201-REF', paymentType: 'cash', amount: -150, isRefund: true, barista: 'Соня' }
    ],
    operationId: 'op_opt_a_ref_1'
  });
  assert.equal(res.ok, true);
  assert.equal(res.txAdded, 2);

  // Verify Inventory: water sold 2 & restocked 1 (net -1), whereas espresso beans sold 2*9=18g & NEVER restocked!
  const invAfter = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));
  assert.equal(invAfter.inv_water_btl !== undefined ? invAfter.inv_water_btl : invAfter.inv_water,
    (invBefore.inv_water_btl !== undefined ? invBefore.inv_water_btl : invBefore.inv_water) - 1,
    'Discrete packaged water returned (+1) -> net -1');
  assert.equal(invAfter.inv_beans_illy, invBefore.inv_beans_illy - 18,
    'Prepared Espresso ingredients MUST NOT auto-restock on return (Option A)');

  // Verify Transactions & Продажи sheets contain negative refund rows, deduplicated on re-import
  const txRows = ss.getSheetByName('Транзакции').getDataRange().getValues();
  assert.ok(txRows.some((r) => String(r[2]) === 'R-201-REF' && Number(r[4]) === -150), 'Negative refund receipt stored in Транзакции');

  const salesRows = ss.getSheetByName('Продажи').getDataRange().getValues();
  assert.ok(salesRows.some((r) => String(r[3]) === 'Эспрессо (возврат)' && Number(r[6]) === -1 && Number(r[7]) === -100), 'Signed refund row stored in Продажи');

  // Verify Report sums reflect net after refund and expose totals.refunds
  const rep = post({ action: 'report', sessionToken: adminTok, from: '2026-12-05', to: '2026-12-05' });
  assert.equal(rep.ok, true);
  assert.equal(rep.totals.refunds, 150);
  const netProdSum = (rep.products || []).reduce((a, p) => a + Number(p.sum || 0), 0);
  assert.equal(netProdSum, 150, 'Report product net sum = (100 - 50) + (200 - 100) = 150');

  // Verify Dвижения_склада logged both 'pos_sale' and 'refund_restock'
  const moves = JSON.parse(propsStore.get('COFFEE_INVENTORY_MOVES_JSON') || '[]');
  assert.ok(moves.some((m) => m.type === 'refund_restock' && Number(m.delta) === 1), 'refund_restock movement recorded');

  // Duplicate refund replay protection: calling autoDeduct again with same refundKey/date must NOT restock again
  const invBeforeDup = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));
  const dupDedRes = sandbox.autoDeductInventoryFromSalesV97_(ss, [
    { name: 'Вода без газа 0.5 Возврат', qty: -1, sum: -50, refundKey: 'ref_water_1' }
  ], 'op_opt_a_ref_dup_check', '2026-12-05');
  assert.equal(dupDedRes.duplicateRefundsSkipped, 1);
  const invAfterDup = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));
  assert.deepEqual(invAfterDup, invBeforeDup, 'Duplicate refund MUST NOT restock inventory twice');

  // Duplicate receipt check in admin_cash: R-201-REF ignored as txSkipped
  const resDupTx = post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: '2026-12-05',
    cash: 150,
    card: 0,
    checks: 2,
    transactions: [
      { date: '2026-12-05', receiptNo: 'R-201-REF', paymentType: 'cash', amount: -150, isRefund: true, barista: 'Соня' }
    ]
  });
  assert.equal(resDupTx.txAdded, 0);
  assert.equal(resDupTx.txSkipped, 1);
});

test('Stage 5 Option A Per-TTK Setting: ttkReturnIngredients overrides allow configured TTK restock while keeping normal sales intact', () => {
  const { sandbox, post, adminTok, ss } = createGasForRefundTests();
  post({
    action: 'save_foodcost_meta',
    sessionToken: adminTok,
    ttkRecipes: {
      ttk_bottle_set: [{ itemId: 'inv_water', qty: 1 }, { itemId: 'inv_cup_180', qty: 1 }]
    },
    ttkPosAliases: { ttk_bottle_set: ['Набор Бутылка+Стакан'] },
    ttkReturnIngredients: { ttk_bottle_set: true }
  });

  const before = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));
  const dt = '2026-12-05';
  post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: dt,
    cash: 80,
    card: 0,
    checks: 2,
    products: [
      { name: 'Набор Бутылка+Стакан', qty: 3, sum: 120 },
      { name: 'Набор Бутылка+Стакан', qty: -1, sum: -40, refundKey: 'ref_ttk_1' }
    ],
    operationId: 'op_ttk_ret_flag_1'
  });

  const after = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));
  assert.equal(after.inv_water, before.inv_water - 2, 'Normal sale -3, per-TTK return +1 => net -2');
  assert.equal(after.inv_cup_180, before.inv_cup_180 - 2);

  // Clean replace storno reverses both sale deduction and refund restock cleanly
  const del = post({ action: 'delete_cash', sessionToken: adminTok, date: dt });
  assert.equal(del.ok, true);
  const restored = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));
  assert.equal(restored.inv_water, before.inv_water);
  assert.equal(restored.inv_cup_180, before.inv_cup_180);
});
