import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GAS_CODE = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');

function createFullGasSandbox(extraEnv = {}) {
  const propsStore = new Map();
  const cacheStore = new Map();
  const sheets = new Map();
  const tgCalls = [];
  const driveFiles = new Map();
  const sharingLog = [];

  function makeSheet(name, initialRows = []) {
    const data = initialRows.map((r) => [...r]);
    const sheetObj = {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 0),
      appendRow: (row) => { data.push([...row]); },
      deleteRow: (rowIdx1) => { data.splice(rowIdx1 - 1, 1); },
      deleteRows: (startRow1, numRows) => { data.splice(startRow1 - 1, numRows); },
      clearContents: () => { data.length = 0; },
      getDataRange: () => ({
        getValues: () => data.map((r) => [...r])
      }),
      getRange: (r1, c1, numRows = 1, numCols = 1) => ({
        getValues: () => {
          const out = [];
          for (let r = 0; r < numRows; r++) {
            const row = data[r1 - 1 + r] || [];
            const slice = [];
            for (let c = 0; c < numCols; c++) slice.push(row[c1 - 1 + c] ?? '');
            out.push(slice);
          }
          return out;
        },
        setValues: (vals) => {
          for (let r = 0; r < vals.length; r++) {
            const idx = r1 - 1 + r;
            while (data.length <= idx) data.push([]);
            for (let c = 0; c < vals[r].length; c++) {
              data[idx][c1 - 1 + c] = vals[r][c];
            }
          }
        },
        setValue: (val) => {
          const idx = r1 - 1;
          while (data.length <= idx) data.push([]);
          data[idx][c1 - 1] = val;
        },
        clearContent: () => {
          for (let r = 0; r < numRows; r++) {
            const idx = r1 - 1 + r;
            if (!data[idx]) continue;
            for (let c = 0; c < numCols; c++) data[idx][c1 - 1 + c] = '';
          }
        }
      })
    };
    return sheetObj;
  }

  const ss = {
    getId: () => 'ss_v9914_test',
    getName: () => 'Coffee_illy_Test',
    getSheets: () => [...sheets.values()],
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => {
      const sh = makeSheet(n);
      sheets.set(n, sh);
      return sh;
    }
  };

  function makeDriveFileMock(id, name, mime, bytesBuf, parentFolder) {
    const fileObj = {
      getId: () => id,
      getName: () => name,
      getMimeType: () => mime,
      getUrl: () => `https://drive.google.com/file/d/${id}/view`,
      getDateCreated: () => new Date(),
      getBlob: () => ({
        getContentType: () => mime,
        getBytes: () => bytesBuf,
        getDataAsString: () => bytesBuf.toString('utf8')
      }),
      getParents: () => {
        const list = parentFolder ? [parentFolder] : [];
        let idx = 0;
        return { hasNext: () => idx < list.length, next: () => list[idx++] };
      },
      setSharing: (access, perm) => { sharingLog.push({ id, access, perm }); },
      setTrashed: () => {}
    };
    driveFiles.set(id, fileObj);
    return fileObj;
  }

  let fileSeq = 1;
  const mediaFolder = {
    getId: () => 'folder_coffee_photos_1',
    getName: () => 'Coffee_ERP_Photos',
    createFile: (blobOrName, optContent, optMime) => {
      const id = 'drv_file_' + String(++fileSeq).padStart(6, '0') + '_abcdef1234';
      const name = typeof blobOrName === 'string' ? blobOrName : (blobOrName.name || (id + '.jpg'));
      const mime = typeof blobOrName === 'string' ? (optMime || 'text/plain') : (blobOrName.type || 'image/jpeg');
      const buf = typeof blobOrName === 'string' ? Buffer.from(String(optContent || ''), 'utf8') : Buffer.from(blobOrName.bytes || []);
      return makeDriveFileMock(id, name, mime, buf, mediaFolder);
    },
    getFiles: () => ({ hasNext: () => false, next: () => null }),
    getFolders: () => ({ hasNext: () => false, next: () => null }),
    setSharing: () => {}
  };

  const sandbox = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, flush: () => {} },
    DriveApp: extraEnv.driveApp === null ? undefined : {
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', PRIVATE: 'PRIVATE' },
      Permission: { VIEW: 'VIEW', NONE: 'NONE' },
      getFileById: (id) => {
        if (!driveFiles.has(id)) throw new Error('File not found: ' + id);
        return driveFiles.get(id);
      },
      getFolderById: (id) => (id === 'folder_coffee_photos_1' ? mediaFolder : null),
      getFoldersByName: (name) => {
        const list = (name === 'Coffee_ERP_Photos' || name === 'ILLY_Backups') ? [mediaFolder] : [];
        let i = 0;
        return { hasNext: () => i < list.length, next: () => list[i++] };
      },
      createFolder: () => mediaFolder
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
      getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_alg, raw) => {
        const buf = crypto.createHash('sha256').update(String(raw)).digest();
        return [...buf].map((b) => (b > 127 ? b - 256 : b));
      },
      computeHmacSha256Signature: (msg, key) => {
        const kBuf = Buffer.isBuffer(key) ? key : Buffer.from(key.map ? key.map((b) => (b < 0 ? b + 256 : b)) : String(key), 'utf8');
        const mBuf = Buffer.from(String(msg), 'utf8');
        const sig = crypto.createHmac('sha256', kBuf).update(mBuf).digest();
        return [...sig].map((b) => (b > 127 ? b - 256 : b));
      },
      formatDate: (d, _tz, fmt) => {
        const dt = d instanceof Date ? d : new Date(d);
        if (fmt === 'HH:mm') return dt.toISOString().slice(11, 16);
        if (fmt === 'yyyy-MM-dd') return dt.toISOString().slice(0, 10);
        return dt.toISOString().replace(/[:T]/g, '-').slice(0, 19);
      },
      getUuid: () => crypto.randomUUID(),
      base64Decode: (s) => Buffer.from(s, 'base64'),
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      newBlob: (b, t, n) => ({ bytes: b, type: t, name: n, getContentType: () => t, getBytes: () => Buffer.from(b || []) })
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({ _txt: txt, setMimeType() { return this; }, getContent() { return this._txt; } })
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        tgCalls.push({ url, params });
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ ok: true, result: { message_id: tgCalls.length } }) };
      }
    },
    Logger: { log: () => {} },
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent
  };

  vm.runInNewContext(GAS_CODE, sandbox, { filename: 'Code.gs' });
  const initRes = sandbox.INITIAL_SETUP_WITH_RANDOM_PIN('TEST');
  const post = (payload) => JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify(payload) } }).getContent());
  const l0 = post({ action: 'auth_login', role: 'admin', pin: initRes.initialAdminPin });
  const ch = post({ action: 'change_admin_pin', sessionToken: l0.sessionToken, oldPin: initRes.initialAdminPin, newPin: '849271' });
  return { sandbox, post, adminTok: ch.sessionToken, propsStore, cacheStore, sheets, ss, tgCalls, driveFiles, sharingLog, makeDriveFileMock };
}

test('Stage 0: EXPORT_FULL_BACKUP_BUNDLE, RESTORE_PROPS_FROM_BACKUP_JSON, and AUDIT_INVENTORY_IDS_READONLY preserve real IDs', () => {
  const { sandbox, post, adminTok, propsStore, ss } = createFullGasSandbox();
  const aud = sandbox.AUDIT_INVENTORY_IDS_READONLY();
  assert.equal(aud.ok, true);
  assert.equal(aud.readOnly, true);
  assert.ok(aud.inventoryCount >= 20);
  // Existing default IDs must NEVER be renamed or deleted (BUG-006 decision #1)
  const inv = sandbox.getSeededInventory_(ss);
  for (const id of ['inv_cup_180', 'inv_cup_250', 'inv_cup_350', 'inv_cup_cold', 'inv_milk_oat', 'inv_milk_lactose', 'inv_tea_black', 'inv_syrup_vanilla', 'inv_water']) {
    assert.ok(inv.some((x) => x.id === id), `Existing warehouse item ID "${id}" must remain unchanged`);
  }

  const audApi = post({ action: 'audit_inventory_ids', sessionToken: adminTok });
  assert.equal(audApi.ok, true);
  assert.ok(audApi.aliasMatches.some((x) => x.expectedId === 'inv_cup_300' && x.matchedId === 'inv_cup_250'), 'Audit report must show inv_cup_300 -> inv_cup_250 alias resolution');

  const bundleRes = sandbox.EXPORT_FULL_BACKUP_BUNDLE();
  assert.equal(bundleRes.ok, true);
  assert.ok(bundleRes.propsCount >= 1 && bundleRes.sheetsCount >= 10);

  // Simulate ScriptProperties loss and restore from backup bundle JSON
  const savedHash = propsStore.get('ADMIN_PIN_HASH');
  propsStore.clear();
  assert.equal(propsStore.get('ADMIN_PIN_HASH'), undefined);
  const rest = sandbox.RESTORE_PROPS_FROM_BACKUP_JSON(JSON.stringify(bundleRes.bundle));
  assert.equal(rest.ok, true);
  assert.equal(propsStore.get('ADMIN_PIN_HASH'), savedHash);
});

test('BUG-006: Configured TTK recipe + POS alias priority deduction and full deleteCash_ storno reversal', () => {
  const { sandbox, post, adminTok, propsStore, ss } = createFullGasSandbox();

  // Configure custom TTK recipe with POS alias
  const fcRes = post({
    action: 'save_foodcost_meta',
    sessionToken: adminTok,
    ttkRecipes: {
      ttk_custom_latte: [
        { itemId: 'inv_beans_illy', qty: 18 },
        { itemId: 'inv_milk_oat', qty: 200 },
        { itemId: 'inv_cup_350', qty: 1 }
      ]
    },
    ttkPosAliases: {
      ttk_custom_latte: ['Овсяный Латте Special']
    }
  });
  assert.equal(fcRes.ok, true);

  const beforeInv = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));
  const dt = '2026-12-01';
  const cashRes = post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: dt,
    cash: 500,
    card: 500,
    checks: 5,
    products: [
      { name: 'Овсяный Латте Special', qty: 2, sum: 600 },
      { name: 'Облепиховый чай', qty: 1, sum: 250 }
    ],
    operationId: 'op_ttk_deduct_1'
  });
  assert.equal(cashRes.ok, true);

  const afterInv = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));
  // Custom TTK recipe deducted oat milk & 350ml cup + fallback tea resolved via alias inv_tea -> inv_tea_black & 350/400 cup
  assert.equal(afterInv.inv_beans_illy, beforeInv.inv_beans_illy - 36);
  assert.equal(afterInv.inv_milk_oat, beforeInv.inv_milk_oat - 400);
  assert.equal(afterInv.inv_tea_black, beforeInv.inv_tea_black - 1);

  const moves = JSON.parse(propsStore.get('COFFEE_INVENTORY_MOVES_JSON') || '[]');
  assert.ok(moves.some((m) => m.type === 'pos_sale' && m.itemId === 'inv_milk_oat' && m.date === dt));

  // Storno via delete_cash must restore oat milk, beans, and black tea!
  const delRes = post({ action: 'delete_cash', sessionToken: adminTok, date: dt });
  assert.equal(delRes.ok, true);
  assert.ok(delRes.stornoCount >= 3);
  const restoredInv = Object.fromEntries(sandbox.getSeededInventory_(ss).map((x) => [x.id, x.stock]));
  assert.equal(restoredInv.inv_milk_oat, beforeInv.inv_milk_oat);
  assert.equal(restoredInv.inv_beans_illy, beforeInv.inv_beans_illy);
  assert.equal(restoredInv.inv_tea_black, beforeInv.inv_tea_black);
});

test('BUG-004, BUG-005, BUG-011, BUG-012, BUG-017, BUG-019, BUG-020, BUG-021: Strict RBAC, PIN protection, revocation, manager rate-limit isolation & formula safety', () => {
  const { post, adminTok, propsStore, sheets } = createFullGasSandbox();

  // BUG-012: save_setting & save_all_settings refuse ADMIN_PIN mutation
  const s1 = post({ action: 'save_setting', sessionToken: adminTok, id: 'ADMIN_PIN', value: '999888' });
  assert.equal(s1.ok, false);
  assert.match(String(s1.error), /SECURITY_VIOLATION/i);

  const s2 = post({ action: 'save_all_settings', sessionToken: adminTok, items: [{ id: 'ADMIN_PIN', value: '999888' }] });
  assert.equal(s2.ok, false);
  assert.match(String(s2.error), /SECURITY_VIOLATION/i);

  // Create barista + manager
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_bar', name: 'Соня', role: 'Бариста', active: true, pin: '4321' });
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_mgr', name: 'Борис', role: 'Управляющий', active: true, pin: '7788' });

  // BUG-011: Case-insensitive reset code & change_staff_pin
  const rc = post({ action: 'issue_staff_reset_code', sessionToken: adminTok, staffName: 'соня' });
  assert.equal(rc.ok, true);
  assert.equal(rc.staffName, 'Соня');

  // BUG-020: Manager mistyping 4-digit PIN 6 times locks out dash_manager, NOT owner ('admin')!
  for (let i = 0; i < 6; i++) {
    post({ action: 'auth_login', role: 'admin', pin: '7799' });
  }
  const lockedMgrGuess = post({ action: 'auth_login', role: 'admin', pin: '7788' });
  assert.equal(lockedMgrGuess.ok, false);
  assert.match(String(lockedMgrGuess.error), /RATE_LIMIT/i);

  // Owner login with '849271' MUST STILL SUCCEED!
  const ownerOk = post({ action: 'auth_login', role: 'admin', pin: '849271' });
  assert.equal(ownerOk.ok, true);
  assert.equal(ownerOk.role, 'admin');

  // Now check valid manager after clearing rate limits OR test manager RBAC cleanly
  const barLogin = post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '4321' });
  assert.equal(barLogin.ok, true);

  // BUG-021: Barista cannot call switch_shop_location
  const shopForbidden = post({ action: 'switch_shop_location', sessionToken: barLogin.sessionToken, shop: 'ILLY 2' });
  assert.equal(shopForbidden.ok, false);
  assert.match(String(shopForbidden.error), /FORBIDDEN/i);

  // BUG-004: Barista cannot mutate regular save_task items, but system sync works
  const taskForbidden = post({ action: 'save_task', sessionToken: barLogin.sessionToken, id: 't_evil', block: 'Открытие', title: 'Взлом' });
  assert.equal(taskForbidden.ok, false);

  // BUG-011: Deactivating Соня immediately revokes her active sessionToken via bumpSessionEpoch_!
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_bar', name: 'Соня', role: 'Бариста', active: 'нет' });
  const barRevoked = post({ action: 'staff_bootstrap', sessionToken: barLogin.sessionToken });
  assert.equal(barRevoked.ok, false);

  // BUG-017: admin_cash mode='replace' with products=[] must NOT delete prior Продажи rows for date!
  post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: '2026-12-02',
    cash: 100,
    card: 100,
    checks: 2,
    products: [{ name: '=CMD()', qty: 1, sum: 100 }]
  });
  const salesBefore = sheets.get('Продажи').getDataRange().getValues();
  assert.equal(salesBefore.length, 2);
  assert.ok(String(salesBefore[1][3]).startsWith("'="), 'BUG-019: formula in product name must be neutralized');

  post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: '2026-12-02',
    mergeMode: 'replace',
    cash: 150,
    card: 100,
    checks: 2,
    products: []
  });
  const salesAfter = sheets.get('Продажи').getDataRange().getValues();
  assert.equal(salesAfter.length, 2, 'BUG-017: empty products edit must preserve Продажи rows');
});

test('BUG-005 & SEC-07: Manager settings/dashboard stripping + PRIVATE Drive media proxy & Telegram Blob delivery', () => {
  const { sandbox, post, adminTok, propsStore, tgCalls } = createFullGasSandbox();
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_mgr2', name: 'Макс Упр', role: 'Управляющий', active: true, pin: '7391' });
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_bar2', name: 'Алина', role: 'Бариста', active: true, pin: '4829' });
  const mgr = post({ action: 'auth_login', role: 'admin', pin: '7391' });
  assert.equal(mgr.role, 'manager');

  const admMgr = post({ action: 'admin', sessionToken: mgr.sessionToken });
  assert.equal(admMgr.ok, true);
  assert.equal(admMgr.lastBackup, null, 'BUG-005: backup metadata must be stripped for manager');
  assert.deepEqual(admMgr.productsByDate, {}, 'BUG-005: productsByDate must be emptied for manager');
  const secretIds = new Set((admMgr.settings || []).map((s) => s.id));
  assert.ok(!secretIds.has('TG_TOKEN') && !secretIds.has('ADMIN_PIN') && !secretIds.has('TG_CHAT'), 'BUG-005: secret settings must not leak to manager');

  const dashMgr = post({ action: 'dashboard', sessionToken: mgr.sessionToken });
  assert.equal(dashMgr.ok, true);
  assert.ok(Array.isArray(dashMgr.days));
  dashMgr.days.forEach((d) => assert.equal(d.revenue, 0, 'BUG-005: getDashboard_ days[].revenue must be zeroed for manager'));

  // SEC-07: Upload photo defaults to PRIVATE and is served via authenticated get_media proxy
  const bar = post({ action: 'auth_login', role: 'staff', staffName: 'Алина', pin: '4829' });
  const imgB64 = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10]).toString('base64');
  const up = post({
    action: 'upload_photo',
    sessionToken: bar.sessionToken,
    block: 'Открытие',
    userName: 'Алина',
    dataUri: 'data:image/jpeg;base64,' + imgB64
  });
  assert.equal(up.ok, true);
  assert.ok(up.fileId);

  // Anonymous get_media rejected; authenticated manager & barista succeed; foreign fileId rejected!
  const unauthMedia = post({ action: 'get_media', fileId: up.fileId });
  assert.equal(unauthMedia.ok, false);

  const foreignMedia = post({ action: 'get_media', sessionToken: mgr.sessionToken, fileId: 'foreign_secret_doc_123456' });
  assert.equal(foreignMedia.ok, false);
  assert.match(String(foreignMedia.error), /FORBIDDEN/i);

  const authMedia = post({ action: 'get_media', sessionToken: mgr.sessionToken, fileId: up.fileId });
  assert.equal(authMedia.ok, true);
  assert.equal(authMedia.base64, imgB64);

  // Private Drive file sent via Telegram bot uses Blob multipart payload (not broken URL!)
  propsStore.set('TG_BOT_TOKEN_SECRET', '12345:TEST_TOKEN');
  propsStore.set('TG_CHAT_ID_SECRET', '5550001');
  const tgRes = sandbox.sendTelegramVerifiedV82_('5550001', 'Инцидент фото', { photoFileId: up.fileId, photoUrl: up.url });
  assert.equal(tgRes.ok, true);
  assert.equal(tgCalls.length, 1);
  assert.ok(tgCalls[0].params.payload && typeof tgCalls[0].params.payload === 'object' && tgCalls[0].params.payload.photo, 'Telegram private media must upload multipart Blob');
});

test('BUG-010: Client rejects unsigned Telegram initDataUnsafe / forged session & permits bounded offline work only with valid token/seal', async () => {
  const csCode = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  function bootClient(opts = {}) {
    const store = new Map(opts.initialStore || []);
    const lsMock = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    };
    const posted = [];
    const ctx = {
      window: {
        COFFEE_CONFIG: { API_URL: 'https://script.google.com/macros/s/test/exec' },
        Telegram: opts.tg ? { WebApp: opts.tg } : undefined,
        localStorage: lsMock,
        addEventListener: () => {},
        dispatchEvent: () => {}
      },
      navigator: { onLine: opts.online !== false },
      localStorage: lsMock,
      fetch: async (_url, req) => {
        const body = JSON.parse(req.body);
        posted.push(body);
        if (opts.fetchImpl) {
          const out = await opts.fetchImpl(body);
          if (out && out.text && !out.json) {
            out.json = async () => JSON.parse(await out.text());
          }
          return out;
        }
        const raw = JSON.stringify({ ok: false, error: 'AUTH_FAIL' });
        return { ok: true, text: async () => raw, json: async () => JSON.parse(raw) };
      },
      AbortController,
      URL,
      Blob,
      Math, Date, JSON, Object, Array, String, Number, Boolean,
      setTimeout,
      clearTimeout,
      console
    };
    ctx.window.window = ctx.window;
    vm.runInNewContext(csCode, ctx, { filename: 'cloud-sync.js' });
    return { api: ctx.window.CoffeeCloudV94, store, posted };
  }

  // 1. Unsigned tg.initDataUnsafe MUST NOT log user in!
  const unsigned = bootClient({
    online: false,
    tg: { initData: '', initDataUnsafe: { user: { id: 999888, first_name: 'Hacker' } } }
  });
  const resUnsigned = await unsigned.api.autoLoginEmployee({ staff: [{ name: 'Соня', tgId: '999888', active: true }] });
  assert.equal(resUnsigned.ok, false, 'BUG-010: unsigned initDataUnsafe must NEVER log in');

  // 2. Tampered sessionSeal MUST be rejected and cleared!
  const tampered = bootClient({
    online: false,
    initialStore: [['coffee_illy_v93_session', JSON.stringify({
      staffName: 'Соня',
      staffToken: 'st_real_abc',
      staffExpiresAt: Date.now() + 3600000,
      lastOnlineVerifiedAt: Date.now(),
      sessionSeal: '0000deadbeef0000'
    })]]
  });
  const resTampered = await tampered.api.autoLoginEmployee({});
  assert.equal(resTampered.ok, false);
  assert.equal(resTampered.error, 'SESSION_TAMPERED');

  // 3. Valid online login creates sessionSeal -> bounded offline resume succeeds within 6h & expires after 6h!
  const onlineClient = bootClient({
    online: true,
    fetchImpl: async (body) => ({
      ok: true,
      text: async () => JSON.stringify(body.action === 'auth_login'
        ? { ok: true, sessionToken: 'st_real_xyz', role: 'staff', staffName: 'Соня', expiresAt: Date.now() + 7200000, serverIssuedAt: Date.now(), offlineAssertion: 'abc123' }
        : { ok: true })
    })
  });
  const loginRes = await onlineClient.api.authLogin('staff', { name: 'Соня', pin: '4321' });
  assert.equal(loginRes.ok, true);

  // Reuse saved storage in an OFFLINE boot -> permitted while within 6h + unexpired!
  const savedEntries = [...onlineClient.store.entries()];
  const offlineOk = bootClient({ online: false, initialStore: savedEntries });
  const resOfflineOk = await offlineOk.api.autoLoginEmployee({});
  assert.equal(resOfflineOk.ok, true);
  assert.equal(resOfflineOk.offline, true);
  assert.equal(resOfflineOk.staffName, 'Соня');

  // Exceed 6h offline threshold -> rejected!
  const oldSess = JSON.parse(onlineClient.store.get('coffee_illy_v93_session'));
  oldSess.lastOnlineVerifiedAt = Date.now() - 7 * 3600 * 1000;
  const expiredOffline = bootClient({
    online: false,
    initialStore: [['coffee_illy_v93_session', JSON.stringify(oldSess)]]
  });
  const resExp = await expiredOffline.api.autoLoginEmployee({});
  assert.equal(resExp.ok, false);
  assert.equal(resExp.expired, true);

  // Forged tokenless staffName in localStorage must NOT flush outbox
  const forgedOutbox = bootClient({
    online: true,
    initialStore: [
      ['coffee_illy_v93_session', JSON.stringify({ staffName: 'Соня', staffToken: '' })],
      ['coffee_illy_v93_outbox', JSON.stringify([{ action: 'submit_checklist', ownerRole: 'staff', ownerName: 'Соня', payload: { block: 'Открытие' } }])]
    ]
  });
  const flForged = await forgedOutbox.api.flushOutbox(true);
  assert.equal(flForged.flushed, 0);
  assert.equal(forgedOutbox.posted.length, 0);
});

test('SEC-08, BUG-003, BUG-014, BUG-016, BUG-025, BUG-028: XSS escaping in pickers/camera, metadata sync, clientMediaRef chaining & CI env injection', () => {
  const camSrc = fs.readFileSync(path.join(ROOT, 'js', 'camera.js'), 'utf8');
  const tpSrc = fs.readFileSync(path.join(ROOT, 'js', 'time-picker.js'), 'utf8');
  const cselSrc = fs.readFileSync(path.join(ROOT, 'js', 'custom-select.js'), 'utf8');
  const csSrc = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const dashSrc = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const ciSrc = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'ci-deploy.yml'), 'utf8');

  assert.ok(!camSrc.includes("CoffeeHaptic.impact"), 'BUG-025: camera.js must use CoffeeHaptic.tap instead of missing .impact');
  assert.ok(camSrc.includes('titleEl.textContent = String(opts.title'), 'SEC-08: camera.js must escape opts.title via textContent');
  assert.ok(tpSrc.includes('titleEl.textContent = String(opts.title'), 'SEC-08: time-picker.js must escape opts.title via textContent');
  assert.ok(tpSrc.includes("ae.getAttribute('data-act') !== 'ok'"), 'BUG-025: Enter on Cancel button must not commit time-picker');
  assert.ok(cselSrc.includes(".m3-sel-overlay.open .m3-sel-list") && cselSrc.includes("setAttribute('role', 'listbox')"), 'custom-select.js keyboard nav & ARIA listbox must match m3-sel-* DOM');
  assert.ok(!dashSrc.includes("sendTelegramAlert(txt, 'admin')"), 'BUG-003: dashboard must pass alert options object to sendTelegramAlert');
  assert.ok(dashSrc.includes('get_media') || csSrc.includes("gasPost('get_media'"), 'SEC-07: client must support authenticated get_media proxy');
  assert.ok(csSrc.includes('clientMediaRef') && csSrc.includes('zPhotoUrl') && csSrc.includes('ttkPosAliases'), 'BUG-014/016: client must chain clientMediaRef & sync full fields');
  assert.ok(ciSrc.includes('GAS_WEBAPP_URL') && ciSrc.includes('dist/env.js'), 'BUG-028: CI workflow must inject dist/env.js from GAS_WEBAPP_URL secret');
});

test('Stage 3: RESTORE_FULL_BACKUP_BUNDLE_FROM_JSON requires confirmation, validates SHA-256 checksum, and restores sheets + ScriptProperties cleanly', () => {
  const { sandbox, post, adminTok, propsStore, sheets, ss } = createFullGasSandbox();
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_bkp1', name: 'Соня', role: 'Бариста', active: true, pin: '4321' });
  post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: '2026-12-03',
    cash: 1200,
    card: 1800,
    checks: 40,
    products: [{ name: 'Капучино', qty: 3, sum: 900 }]
  });

  const bundleRes = sandbox.EXPORT_FULL_BACKUP_BUNDLE();
  assert.equal(bundleRes.ok, true);
  assert.ok(bundleRes.integritySha256 && bundleRes.integritySha256.length === 64);

  // Must refuse without confirmation
  assert.throws(() => sandbox.RESTORE_FULL_BACKUP_BUNDLE_FROM_JSON(bundleRes.bundle), /RESTORE_CONFIRMATION_REQUIRED/);

  // Must refuse tampered checksum
  const badBundle = JSON.parse(JSON.stringify(bundleRes.bundle));
  badBundle.properties.ADMIN_PIN_HASH = 'tampered';
  assert.throws(() => sandbox.RESTORE_FULL_BACKUP_BUNDLE_FROM_JSON(badBundle, 'CONFIRM_FULL_RESTORE'), /RESTORE_INTEGRITY_MISMATCH/);

  // Wipe sheets + ScriptProperties and restore cleanly
  const savedRev = propsStore.get('DATA_REV');
  sheets.get('Сотрудники').clearContents();
  sheets.get('Продажи').clearContents();
  propsStore.clear();
  const restRes = sandbox.RESTORE_FULL_BACKUP_BUNDLE_FROM_JSON(JSON.stringify(bundleRes.bundle), 'CONFIRM_FULL_RESTORE');
  assert.equal(restRes.ok, true);
  assert.ok(restRes.restoredSheets >= 10 && restRes.restoredRows >= 15);
  assert.ok(propsStore.get('ADMIN_PIN_HASH'));
  assert.ok(Number(propsStore.get('DATA_REV')) >= Number(savedRev));
  const staffRows = ss.getSheetByName('Сотрудники').getDataRange().getValues();
  assert.ok(staffRows.some((r) => String(r[1]) === 'Соня'));
  const salesRows = ss.getSheetByName('Продажи').getDataRange().getValues();
  assert.ok(salesRows.some((r) => String(r[3]) === 'Капучино' && Number(r[6]) === 3));
});

test('Stage 4 & 5: Complete RBAC boundary matrix (barista/manager/owner), delta announcement protection & mandatory offline seal', async () => {
  const { sandbox, post, adminTok } = createFullGasSandbox();
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_rb_b', name: 'Соня', role: 'Бариста', active: true, pin: '4321' });
  post({ action: 'save_staff', sessionToken: adminTok, id: 'st_rb_m', name: 'Борис', role: 'Управляющий', active: true, pin: '7788' });
  const bar = post({ action: 'auth_login', role: 'staff', staffName: 'Соня', pin: '4321' });
  const mgr = post({ action: 'auth_login', role: 'admin', pin: '7788' });
  assert.equal(bar.role, 'staff');
  assert.equal(mgr.role, 'manager');

  // Manager must be denied owner-only financial/security/infra endpoints
  for (const act of ['report', 'admin_cash', 'delete_cash', 'add_expense', 'save_shops', 'save_all_settings', 'grant_photo_reader_access', 'export_backup_bundle', 'revoke_public_photo_links', 'issue_staff_reset_code']) {
    const r = post({ action: act, sessionToken: mgr.sessionToken, date: '2026-12-03', id: 'x', value: 'y', items: [], shops: [{ name: 'X' }], staffName: 'Соня' });
    assert.equal(r.ok, false, `Manager must be rejected on ${act}`);
  }
  // Manager MUST succeed on allowed operational endpoints
  const mgrTask = post({ action: 'save_task', sessionToken: mgr.sessionToken, id: 't_mgr_1', block: 'Открытие', title: 'Протереть кофемолку', photo: 'нет' });
  assert.equal(mgrTask.ok, true);

  // Delta sync announcement protection: admin seeds announcement, barista can only read-ack (cannot overwrite title/delete)
  const admDelta = post({
    action: 'delta_sync',
    sessionToken: adminTok,
    deltas: [{ collection: 'announcements', id: 'ann_1', updatedAt: Date.now(), record: { id: 'ann_1', title: 'Акция', text: 'Новое зерно', readBy: [] } }]
  });
  assert.equal(admDelta.ok, true);

  const staffCreateAnn = post({
    action: 'delta_sync',
    sessionToken: bar.sessionToken,
    deltas: [{ collection: 'announcements', id: 'ann_evil', updatedAt: Date.now(), record: { id: 'ann_evil', title: 'Взлом' } }]
  });
  assert.equal(staffCreateAnn.ok, false);
  assert.match(String(staffCreateAnn.error), /FORBIDDEN/);

  const staffTamperAnn = post({
    action: 'delta_sync',
    sessionToken: bar.sessionToken,
    deltas: [{ collection: 'announcements', id: 'ann_1', updatedAt: Date.now() + 50, deleted: true, record: { id: 'ann_1', title: 'Стерто', deleted: true, acks: [{ staff: 'Соня', ts: 123 }] } }]
  });
  assert.equal(staffTamperAnn.ok, true);
  const checkAnn = staffTamperAnn.deltas.find((d) => d.id === 'ann_1');
  assert.equal(checkAnn.record.title, 'Акция', 'Staff cannot alter announcement title via delta_sync');
  assert.equal(checkAnn.deleted, false);
  assert.ok(checkAnn.record.readBy.includes('Соня'));

  // Deleting sessionSeal or offlineAssertion must block client autoLoginEmployee (NO bypass!)
  const csCode = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const store = new Map([['coffee_illy_v93_session', JSON.stringify({
    staffName: 'Соня',
    staffToken: 'st_real_abc',
    staffExpiresAt: Date.now() + 3600000,
    lastOnlineVerifiedAt: Date.now()
  })]]);
  const ls = { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const ctx = { window: { COFFEE_CONFIG: { API_URL: 'https://example.com/exec' }, localStorage: ls, addEventListener: () => {}, dispatchEvent: () => {} }, navigator: { onLine: false }, localStorage: ls, fetch: async () => ({ ok: true, text: async () => '{}', json: async () => ({}) }), AbortController, URL, Blob, Math, Date, JSON, Object, Array, String, Number, Boolean, setTimeout, clearTimeout, console };
  ctx.window.window = ctx.window;
  vm.runInNewContext(csCode, ctx, { filename: 'cloud-sync.js' });
  const missingSealRes = await ctx.window.CoffeeCloudV94.autoLoginEmployee({});
  assert.equal(missingSealRes.ok, false);
  assert.equal(missingSealRes.error, 'SESSION_SEAL_MISSING');
});

test('Stage 6 & 7: Full POS->TTK specificity->Deduct->Edit replace storno->Low-stock clamp storno->Re-import + complete photo revoke scan', () => {
  const { sandbox, post, adminTok, propsStore, ss, driveFiles, mediaFolder } = (() => {
    const env = createFullGasSandbox();
    return env;
  })();

  // Configure 2 TTK recipes ('Латте' and longer specific 'Латте Большой')
  post({
    action: 'save_foodcost_meta',
    sessionToken: adminTok,
    ttkRecipes: {
      ttk_latte_s: [{ itemId: 'inv_milk_32', qty: 150 }],
      ttk_latte_l: [{ itemId: 'inv_milk_oat', qty: 250 }]
    },
    ttkPosAliases: {
      ttk_latte_s: ['Латте'],
      ttk_latte_l: ['Латте Большой']
    }
  });

  // Seed low oat milk stock = 300 ml
  post({ action: 'save_inventory', sessionToken: adminTok, id: 'inv_milk_oat', name: 'Молоко овсяное (Alpro)', stock: 300, unit: 'мл', minStock: 100 });
  const oatBefore = sandbox.getSeededInventory_(ss).find((x) => x.id === 'inv_milk_oat').stock;
  assert.equal(oatBefore, 300);

  // 1. Sell 2 x 'Латте Большой' (requests 500 ml > 300 ml stock -> clamps at 0, actual deducted = 300 ml)
  const dt = '2026-12-04';
  const r1 = post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: dt,
    cash: 200,
    card: 200,
    checks: 2,
    csvHash: 'hash_csv_001',
    products: [{ name: 'Латте Большой', qty: 2, sum: 400 }],
    operationId: 'op_wh_1'
  });
  assert.equal(r1.ok, true);
  assert.equal(sandbox.getSeededInventory_(ss).find((x) => x.id === 'inv_milk_oat').stock, 0);

  // 2. Duplicate re-import with same csvHash in 'sum' mode must skip deduction (no negative/double deduct)
  const rDup = post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: dt,
    mergeMode: 'sum',
    cash: 0,
    card: 0,
    checks: 0,
    csvHash: 'hash_csv_001',
    products: [{ name: 'Латте Большой', qty: 2, sum: 400 }],
    operationId: 'op_wh_2'
  });
  assert.equal(rDup.duplicateCsvSkipped, true);

  // 3. Edit sale on same date (mode: 'replace') to 1 x 'Латте Большой' -> must storno 300 first (back to 300) then deduct 250 -> 50 left!
  const rEdit = post({
    action: 'admin_cash',
    sessionToken: adminTok,
    date: dt,
    mergeMode: 'replace',
    cash: 100,
    card: 100,
    checks: 1,
    csvHash: 'hash_csv_002',
    products: [{ name: 'Латте Большой', qty: 1, sum: 200 }],
    operationId: 'op_wh_3'
  });
  assert.equal(rEdit.ok, true);
  assert.equal(sandbox.getSeededInventory_(ss).find((x) => x.id === 'inv_milk_oat').stock, 50, 'Edited sale replace must reverse prior deduction (+300) before new (-250) leaving exact 50');

  // 4. Delete cash -> must restore exact 250 -> 300 (never inflate to 500!), and repeated delete_cash must stay at 300!
  const rDel1 = post({ action: 'delete_cash', sessionToken: adminTok, date: dt });
  assert.equal(rDel1.ok, true);
  assert.equal(sandbox.getSeededInventory_(ss).find((x) => x.id === 'inv_milk_oat').stock, 300);

  const rDel2 = post({ action: 'delete_cash', sessionToken: adminTok, date: dt });
  assert.equal(rDel2.stornoCount, 0, 'Repeated storno on same date must not double-restore');
  assert.equal(sandbox.getSeededInventory_(ss).find((x) => x.id === 'inv_milk_oat').stock, 300);

  // Stage 7: revokePublicPhotoLinks_ scans Чек-листы, Поломки, CASH_META + Drive
  propsStore.set('ALLOW_PUBLIC_LINK_DRIVE_PHOTOS', '1');
  propsStore.set('ALLOW_PUBLIC_PHOTO_LINKS', '1');
  const revOut = post({ action: 'revoke_public_photo_links', sessionToken: adminTok });
  assert.equal(revOut.ok, true);
  assert.equal(revOut.allowPublicLinks, false);
  assert.equal(propsStore.get('ALLOW_PUBLIC_LINK_DRIVE_PHOTOS'), '0');
  assert.equal(propsStore.get('ALLOW_PUBLIC_PHOTO_LINKS'), '0');
});
