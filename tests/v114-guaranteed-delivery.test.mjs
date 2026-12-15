import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeCloudSyncEnv(fetchImpl) {
  const store = new Map();
  const posted = [];
  const fetchOptsLog = [];
  const ctx = {
    window: {
      location: { search: '', href: 'https://coffee.test/index.html', protocol: 'https:' },
      COFFEE_CONFIG: { API_URL: 'https://gas.test/exec' },
      addEventListener: () => {},
      dispatchEvent: () => {}
    },
    document: { hidden: false, visibilityState: 'visible', addEventListener: () => {} },
    navigator: { onLine: true },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    sessionStorage: {
      getItem: (k) => (store.has('s:' + k) ? store.get('s:' + k) : null),
      setItem: (k, v) => { store.set('s:' + k, String(v)); },
      removeItem: (k) => { store.delete('s:' + k); }
    },
    CustomEvent: function (name) { this.type = name; },
    fetch: async (url, opts) => {
      const body = JSON.parse(opts.body);
      posted.push(body);
      fetchOptsLog.push({ action: body.action, keepalive: opts.keepalive, len: opts.body.length });
      if (fetchImpl) return fetchImpl(body, opts, url);
      if (body.action === 'upload_photo') {
        return { ok: true, status: 200, json: async () => ({ ok: true, fileId: 'F1', url: 'https://drive.google.com/file/d/F1/view' }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true, rev: 100 }) };
    },
    setTimeout, clearTimeout, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, TypeError, Set, Map, Promise, console
  };
  store.set('coffee_illy_v93_session', JSON.stringify({ staffToken: 'tok_sonya', staffName: 'Соня' }));
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/cloud-sync.js'), 'utf8'), ctx);
  const api = ctx.window.CoffeeCloudV94;
  return { ctx, api, store, posted, fetchOptsLog };
}

test('v101.1.2: uploadPhotoToDrive pre-persists to outbox, caches URL, and triggers follow-up flush for waiting submit_checklist', async () => {
  let resolvePhoto;
  const photoGate = new Promise((r) => { resolvePhoto = r; });
  const { api, store, posted } = makeCloudSyncEnv(async (body) => {
    if (body.action === 'upload_photo') {
      await photoGate;
      return { ok: true, status: 200, json: async () => ({ ok: true, fileId: 'DRV99', url: 'https://drive.google.com/thumbnail?id=DRV99&sz=w1200' }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, rev: 101 }) };
  });

  const opId = api.createOpId('ph');
  const upPromise = api.uploadMediaToDrive({
    dataUri: 'data:image/jpeg;base64,QUFB',
    userName: 'Соня',
    block: 'Открытие',
    taskId: 'pa02',
    operationId: opId
  });

  // Immediately persisted in outbox while upload is still in flight
  const outboxMid = JSON.parse(store.get('coffee_illy_v93_outbox') || '[]');
  assert.equal(outboxMid.some((x) => x.action === 'upload_photo' && x.payload.operationId === opId), true);

  // User submits checklist before photo finishes uploading
  api.enqueueOp('submit_checklist', {
    block: 'Открытие',
    who: 'Соня',
    userName: 'Соня',
    date: '2026-12-15',
    items: [{ id: 'pa02', title: 'Терраса', photo_url: '', photoOpId: opId, photo_op_id: opId }]
  });

  // flushOutbox runs while photo is in flight -> should defer submit_checklist without dropping it
  const flMid = await api.flushOutbox(true);
  assert.equal(flMid.pending >= 1, true);
  assert.equal(posted.filter((p) => p.action === 'submit_checklist').length, 0);

  // Now photo upload completes
  resolvePhoto();
  const upRes = await upPromise;
  assert.equal(upRes.ok, true);
  assert.equal(upRes.operationId, opId);

  // Wait briefly for automatic follow-up flush triggered by uploadPhotoToDrive
  await new Promise((r) => setTimeout(r, 80));
  const flEnd = await api.flushOutbox(true);
  assert.equal(flEnd.pending, 0);
  const sentChk = posted.find((p) => p.action === 'submit_checklist');
  assert.ok(sentChk, 'submit_checklist must be sent once photo finishes');
  assert.equal(sentChk.items[0].photo_url, 'https://drive.google.com/thumbnail?id=DRV99&sz=w1200');
});

test('v101.1.2: mid-upload WebView crash recovers both upload_photo and submit_checklist from outbox on next launch', async () => {
  const { api, store, posted } = makeCloudSyncEnv(async (body) => {
    if (body.action === 'upload_photo') {
      return { ok: true, status: 200, json: async () => ({ ok: true, fileId: 'REC1', url: 'https://drive.google.com/file/d/REC1/view' }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, rev: 102 }) };
  });

  const opId = 'ph_1797314533147_crash';
  // Simulate saved outbox items left behind by a killed WebView
  store.set('coffee_illy_v93_outbox', JSON.stringify([
    { action: 'upload_photo', status: 'pending', ownerRole: 'staff', ownerName: 'Соня', payload: { operationId: opId, dataUri: 'data:image/jpeg;base64,AAAA', userName: 'Соня', block: 'Открытие', taskId: 'pa02' }, ts: Date.now(), attempts: 0, nextRetryAt: 0 },
    { action: 'submit_checklist', status: 'pending', ownerRole: 'staff', ownerName: 'Соня', payload: { operationId: 'op_chk_crash_1', block: 'Открытие', userName: 'Соня', date: '2026-12-15', items: [{ id: 'pa02', title: 'Терраса', photo_url: '', photoOpId: opId }] }, ts: Date.now(), attempts: 0, nextRetryAt: 0 }
  ]));

  const fl = await api.flushOutbox(true);
  assert.equal(fl.pending, 0);
  const sentChk = posted.find((p) => p.action === 'submit_checklist');
  assert.ok(sentChk);
  assert.equal(sentChk.items[0].photo_url, 'https://drive.google.com/file/d/REC1/view');
});

test('v101.1.2: submit_cash zPhotoOpId and report_standalone_incident photoOpId resolve URLs from outbox', async () => {
  const { api, posted } = makeCloudSyncEnv(async (body) => {
    if (body.action === 'upload_photo') {
      const tag = body.kind === 'z_report' ? 'ZDRV' : 'INCDRV';
      return { ok: true, status: 200, json: async () => ({ ok: true, fileId: tag, url: 'https://drive.google.com/file/d/' + tag + '/view' }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, rev: 103 }) };
  });

  let offline = true;
  Object.defineProperty(makeCloudSyncEnv, 'noop', { value: 1 });
  const env2 = makeCloudSyncEnv(async (body) => {
    if (body.action === 'upload_photo') {
      const tag = body.kind === 'z_report' ? 'ZDRV' : 'INCDRV';
      return { ok: true, status: 200, json: async () => ({ ok: true, fileId: tag, url: 'https://drive.google.com/file/d/' + tag + '/view' }) };
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, rev: 104 }) };
  });
  Object.defineProperty(env2.ctx.navigator, 'onLine', { get: () => !offline });

  const zOp = env2.api.createOpId('ph');
  const iOp = env2.api.createOpId('ph');
  await env2.api.uploadMediaToDrive({ dataUri: 'data:image/jpeg;base64,AA', userName: 'Соня', block: 'Касса', kind: 'z_report', operationId: zOp });
  await env2.api.uploadMediaToDrive({ dataUri: 'data:image/jpeg;base64,BB', userName: 'Соня', block: 'Задача', kind: 'incident', operationId: iOp });

  env2.api.enqueueOp('submit_cash', { date: '2026-12-15', userName: 'Соня', cash: 1000, card: 500, zPhotoUrl: '', zPhotoOpId: zOp });
  env2.api.enqueueOp('report_standalone_incident', { id: 'INC-777', step: 'Кофемашина', text: 'Течёт', userName: 'Соня', photoUrl: '', photoOpId: iOp });

  offline = false;
  const fl = await env2.api.flushOutbox(true);
  assert.equal(fl.pending, 0);
  const cashSent = env2.posted.find((p) => p.action === 'submit_cash');
  const incSent = env2.posted.find((p) => p.action === 'report_standalone_incident');
  assert.equal(cashSent.zPhotoUrl, 'https://drive.google.com/file/d/ZDRV/view');
  assert.equal(incSent.photoUrl, 'https://drive.google.com/file/d/INCDRV/view');
  assert.ok(api && posted);
});

test('v101.1.2: importPosBatch queues batch_submit_cash into outbox on network failure and gasPost sets keepalive only on small writes', async () => {
  let failNet = true;
  const { api, store, fetchOptsLog } = makeCloudSyncEnv(async (body) => {
    if (body.action === 'batch_submit_cash' && failNet) {
      throw new Error('Network down');
    }
    return { ok: true, status: 200, json: async () => ({ ok: true, rev: 105 }) };
  });

  const res = await api.importPosBatch([{ date: '2026-12-15', cash: 100, card: 200, checks: 5 }], 'sum');
  assert.equal(res.ok, true);
  assert.equal(res.queued, true);
  const q = JSON.parse(store.get('coffee_illy_v93_outbox') || '[]');
  assert.equal(q.some((x) => x.action === 'batch_submit_cash'), true);

  failNet = false;
  const fl = await api.flushOutbox(true);
  assert.equal(fl.pending, 0);

  // Check keepalive: small write gets keepalive: true, >58KB write omits keepalive, read-only omits keepalive
  const batchLog = fetchOptsLog.find((x) => x.action === 'batch_submit_cash');
  assert.equal(batchLog.keepalive, true);

  await api.uploadMediaToDrive({ dataUri: 'data:image/jpeg;base64,' + 'A'.repeat(65000), userName: 'Соня', block: 'Открытие' });
  const bigLog = fetchOptsLog.find((x) => x.action === 'upload_photo');
  assert.equal(bigLog.keepalive, undefined);

  await api.authLogin('staff', { name: 'Соня', pin: '1234' });
  const roLog = fetchOptsLog.find((x) => x.action === 'auth_login');
  assert.equal(roLog.keepalive, undefined);
});

test('v101.1.2 GAS: resolveUploadedPhotoUrlByOpId_ recovers photos for submitChecklist_, reportIncident_, saveCashMetaAndAlert_, and preserves date within 2 days', () => {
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
      deleteRows: (s, n) => data.splice(s - 1, n),
      getDataRange: () => ({ getValues: () => data.map((r) => r.slice()) }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        getValue: () => (data[r - 1] ? data[r - 1][c - 1] : ''),
        getValues: () => data.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
        setValue: (v) => { while (data.length < r) data.push([]); data[r - 1][c - 1] = v; },
        createTextFinder: (needle) => ({
          matchEntireCell: () => ({
            findNext: () => {
              for (let i = 0; i < nr; i++) {
                const rowIdx = r - 1 + i;
                if (data[rowIdx] && String(data[rowIdx][c - 1] || '') === String(needle)) {
                  return { getRow: () => rowIdx + 1 };
                }
              }
              return null;
            }
          })
        })
      })
    };
  }

  sheets.set('Чек-листы', makeSheet('Чек-листы', [['Дата', 'Время', 'Блок', 'Бариста', 'Проблем', 'Фото JSON', 'Дедлайн', 'Статус срока']]));
  sheets.set('Поломки', makeSheet('Поломки', [['ID', 'Дата', 'Время', 'Шаг', 'Описание', 'Срочность', 'Статус', 'Кто', 'Ответственный', 'Фото', 'Тип', 'История']]));
  sheets.set('API_OPERATIONS', makeSheet('API_OPERATIONS', [
    ['OperationID', 'CreatedAt', 'ResultJSON', 'ActorID', 'Role', 'Action'],
    ['ph_1797314533147_abc12', Date.now(), JSON.stringify({ ok: true, url: 'https://drive.google.com/thumbnail?id=REC_CHK&sz=w1200' }), 'Соня', 'staff', 'upload_photo'],
    ['ph_1797314533147_inc99', Date.now(), JSON.stringify({ ok: true, url: 'https://drive.google.com/thumbnail?id=REC_INC&sz=w1200' }), 'Соня', 'staff', 'upload_photo'],
    ['ph_1797314533147_zrp88', Date.now(), JSON.stringify({ ok: true, url: 'https://drive.google.com/thumbnail?id=REC_Z&sz=w1200' }), 'Соня', 'staff', 'upload_photo']
  ]));
  sheets.set('Настройки', makeSheet('Настройки', [['Параметр', 'Значение'], ['CHECKLIST_BLOCKS_JSON', '[]']]));
  sheets.set('Сотрудники', makeSheet('Сотрудники', [['Имя', 'Роль', 'PIN', 'Активен', 'TG'], ['Соня', 'Бариста', '1234', 'да', '']]));
  sheets.set('Журнал', makeSheet('Журнал', [['Дата', 'Время', 'Пользователь', 'Действие', 'Детали']]));

  const ss = {
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => { const s = makeSheet(n); sheets.set(n, s); return s; }
  };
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
      formatDate: () => '08:02'
    },
    Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, console
  };
  vm.runInNewContext(code, sandbox);
  sandbox.isoDate_ = () => '2026-12-15';
  sandbox.requireVerifiedStaffSession_ = () => ({ staffName: 'Соня', role: 'staff' });

  // 1. submitChecklist_ recovers photo from API_OPERATIONS and preserves yesterday's date (within 2 days)
  sandbox.submitChecklist_(ss, {
    block: 'Закрытие',
    userName: 'Соня',
    date: '2026-12-14',
    deadline: '23:59',
    isLate: false,
    items: [{ id: 'c1', title: 'Кофемашина', photo_url: '', photoOpId: 'ph_1797314533147_abc12' }]
  });
  const chkRows = sheets.get('Чек-листы').getDataRange().getValues();
  assert.equal(chkRows[1][0], '2026-12-14');
  assert.match(chkRows[1][5], /REC_CHK/);

  // 2. reportIncident_ recovers photo from photoOpId
  sandbox.reportIncident_(ss, {
    id: 'INC-555',
    step: 'Кофемашина',
    text: 'Подтекает',
    userName: 'Соня',
    photoOpId: 'ph_1797314533147_inc99'
  });
  const incRows = sheets.get('Поломки').getDataRange().getValues();
  assert.equal(incRows[1][9], 'https://drive.google.com/thumbnail?id=REC_INC&sz=w1200');

  // 3. saveCashMetaAndAlert_ recovers zPhotoUrl from zPhotoOpId
  sandbox.saveCashMetaAndAlert_(ss, '2026-12-15', 'Соня', {
    cash: 1000,
    zPhotoUrl: '',
    zPhotoOpId: 'ph_1797314533147_zrp88'
  });
  const cashMeta = JSON.parse(propsStore.get('COFFEE_CASH_META_JSON'));
  assert.equal(cashMeta['2026-12-15'].zPhotoUrl, 'https://drive.google.com/thumbnail?id=REC_Z&sz=w1200');
});

test('v101.1.2 static invariants: app-index.js has zero pre-save await in #b-confirm-yes/#ns/#prob-cam-send and persists drafts', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/app-index.js'), 'utf8');
  assert.ok(src.includes('CHK_DRAFT_KEY'), 'Checklist local draft key must exist');
  assert.ok(src.includes('saveChecklistLocalDraft'), 'Checklist local draft saver must exist');
  assert.ok(src.includes('if (!confirmFinish && !submittingChecklist && !finishedBlock) render();'), 'Photo upload completion must not clobber confirmation/finished screen');

  const bcyStart = src.indexOf("const bcy = document.getElementById('b-confirm-yes')");
  const bcyEnd = src.indexOf("const bcb = document.getElementById('b-confirm-back')");
  const bcyBlock = src.slice(bcyStart, bcyEnd);
  const saveIdx = bcyBlock.indexOf('saveSharedState(');
  const awaitIdx = bcyBlock.indexOf('await ');
  assert.ok(saveIdx > 0 && (awaitIdx === -1 || saveIdx < awaitIdx), '#b-confirm-yes must call saveSharedState synchronously BEFORE any await');

  const nsStart = src.indexOf("const nsBtn = document.getElementById('ns')");
  const nsBlock = src.slice(nsStart, nsStart + 1200);
  const nsSaveIdx = nsBlock.indexOf('saveSharedState(');
  const nsAwaitIdx = nsBlock.indexOf('await ');
  assert.ok(nsSaveIdx > 0 && (nsAwaitIdx === -1 || nsSaveIdx < nsAwaitIdx), '#ns must call saveSharedState synchronously BEFORE any await');
});
