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
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str), 'utf8').digest()),
      formatDate: (dt, tz, fmt) => {
        const d = new Date(dt);
        if (fmt === 'yyyy-MM-dd') return d.toISOString().slice(0, 10);
        if (fmt === 'HH:mm') return '15:00';
        return d.toISOString();
      },
      getUuid: () => '12345678-1234-4234-8234-123456789abc'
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
      getScriptLock: () => ({ waitLock: () => true, tryLock: () => true, releaseLock: () => {} })
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => mockSs,
      openById: () => mockSs,
      flush: () => {}
    },
    ContentService: {
      createTextOutput: (txt) => ({
        _txt: txt,
        setMimeType() { return this; },
        getContent() { return this._txt; }
      }),
      MimeType: { JSON: 'JSON' }
    },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => '{"ok":true}' }) },
    Logger: { log: () => {} }
  };

  vm.runInNewContext(fs.readFileSync(gasPath, 'utf8'), sandbox, { filename: 'gas/Code.gs' });
  const setup = sandbox.INITIAL_SETUP_WITH_RANDOM_PIN('TEST_SHEET_ID');
  const admLogin = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'auth_login', role: 'admin', pin: setup.initialAdminPin }) }
  }).getContent());
  const chg = JSON.parse(sandbox.doPost({
    postData: { contents: JSON.stringify({ action: 'change_admin_pin', sessionToken: admLogin.sessionToken, oldPin: setup.initialAdminPin, newPin: '583920' }) }
  }).getContent());
  return { sandbox, mockSs, adminToken: chg.sessionToken || admLogin.sessionToken };
}

test('v100.7.0 GAS Incident Resolution & Deletion: updates duplicate/legacy rows, deletes from both sheets, bumps DATA_REV on DASHBOARD_LAYOUT_JSON', { skip: !hasGas }, () => {
  const { sandbox, mockSs, adminToken } = createGasHarness();
  const shI = mockSs.getSheetByName('Поломки');
  shI.appendRow(['INC-589', '2026-12-01', '08:50', 'Кассовая лента Запас - 2шт.', '1 шт', 'Критично', 'Новая проблема', 'Алина', 'Техник', '', 'Поломка оборудования', '[]']);
  shI.appendRow(['INC-589', '2026-12-01', '08:50', 'Кассовая лента Запас - 2шт.', 'дубль', 'Критично', 'Новая проблема', 'Алина', 'Техник', '', 'Поломка оборудования', '[]']);
  const shLeg = mockSs.insertSheet('Coffee_illy_Incidents');
  shLeg.appendRow(['ID', 'Дата', 'Время', 'Точка', 'Кто', 'Шаг', 'Описание', 'Срочность', 'Фото', 'Статус', 'Ответственный']);
  shLeg.appendRow(['99', '2026-12-01', '08:50', 'ILLY', 'Алина', 'Лента', 'Тест', 'Критично', '', 'open', 'Техник']);

  const rRes = sandbox.updateIncident_(mockSs, { id: 'INC-589', status: 'Решена', actor: 'Администратор' });
  assert.equal(rRes.ok, true);
  assert.ok(rRes.rev, 'updateIncident_ must return rev');
  const rowsAfterRes = shI.getDataRange().getValues();
  assert.equal(rowsAfterRes[1][6], 'Решена');
  assert.equal(rowsAfterRes[2][6], 'Решена', 'Duplicate INC-589 row must also be resolved');

  const rLegRes = sandbox.updateIncident_(mockSs, { id: 'INC-LEG-99', status: 'Решена', actor: 'Администратор' });
  assert.equal(rLegRes.ok, true);
  assert.equal(shLeg.getDataRange().getValues()[1][9], 'resolved');

  const dRes = sandbox.deleteIncident_(mockSs, { id: 'INC-589', actor: 'Администратор' });
  assert.equal(dRes.ok, true);
  assert.equal(shI.getDataRange().getValues().length, 1, 'All INC-589 rows must be deleted from Поломки');

  const dLeg = sandbox.deleteIncident_(mockSs, { id: 'INC-LEG-99', actor: 'Администратор' });
  assert.equal(dLeg.ok, true);
  assert.equal(shLeg.getDataRange().getValues().length, 1, 'Legacy INC-LEG-99 row must be deleted');

  const layPayload = { tabs: { overview: { order: ['chart', 'kpi'], hidden: [], collapsed: [], half: [] } }, updatedAt: Date.now() };
  const setRes = JSON.parse(sandbox.doPost({
    postData: {
      contents: JSON.stringify({
        action: 'save_setting',
        sessionToken: adminToken,
        id: 'DASHBOARD_LAYOUT_JSON',
        value: JSON.stringify(layPayload)
      })
    }
  }).getContent());
  assert.equal(setRes.ok, true, 'save_setting failed: ' + JSON.stringify(setRes));
  assert.ok(setRes.rev, 'save_setting must return bumped rev');
});

test('v100.7.0 Frontend Dashboard Configurator & Incident Visibility Contracts', () => {
  const dashHtml = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
  assert.ok(dashHtml.includes('id="btn-layout-edit"'), 'dashboard.html missing #btn-layout-edit');
  assert.ok(dashHtml.includes('id="btn-nav-layout"'), 'dashboard.html missing #btn-nav-layout');

  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  assert.ok(dashJs.includes('const DASH_WIDGET_DEFS = {'), 'Missing DASH_WIDGET_DEFS');
  ['overview', 'sales', 'finances', 'planning', 'warehouse', 'checklists', 'incidents', 'team', 'import', 'settings'].forEach((t) => {
    assert.ok(dashJs.includes(`applyTabLayout(root, '${t}')`), `Missing applyTabLayout(root, '${t}')`);
  });
  assert.ok(dashJs.includes('function openLayoutConfiguratorModal('), 'Missing openLayoutConfiguratorModal');
  assert.ok(dashJs.includes('function isIncidentResolved('), 'Missing isIncidentResolved');
  assert.ok(dashJs.includes('allOpenIncidents'), 'Open breakdowns must not be hidden by 2-shift date filter');
  assert.ok(dashJs.includes('data-del-inc='), 'Incidents tab must include delete button');

  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  assert.ok(idxJs.includes('function isIncidentResolved('), 'app-index.js missing isIncidentResolved');

  const cloudJs = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  assert.ok(cloudJs.includes('resolveIncident: resolveIncident'), 'cloud-sync.js must export resolveIncident');
  assert.ok(cloudJs.includes('deleteIncident: deleteIncident'), 'cloud-sync.js must export deleteIncident');
  assert.ok(cloudJs.includes('saveDashboardLayout: saveDashboardLayout'), 'cloud-sync.js must export saveDashboardLayout');
  assert.ok(cloudJs.includes('sMap.DASHBOARD_LAYOUT_JSON'), 'mergeServerIntoState must hydrate DASHBOARD_LAYOUT_JSON');
});
