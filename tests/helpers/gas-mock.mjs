import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '../..');

/**
 * Strict Google Apps Script V8 test sandbox:
 * - Enforces Byte[] HMAC overload parity (rejects String + Byte[])
 * - Enforces PropertiesService 9216B value & 512KB total limits
 * - Enforces CacheService 100KB value & 21600s max TTL limits
 * - Enforces non-reentrant ScriptLock and throws on DriveApp/UrlFetchApp RPCs inside ScriptLock
 */
export function createStrictGasSandbox(opts = {}) {
  const propsStore = new Map();
  const cacheStore = new Map();
  const sheets = new Map();
  const driveFiles = new Map();
  const driveSharingCalls = [];
  const urlFetches = [];

  let lockHeld = false;
  let lockCount = 0;

  function assertNoRpcUnderLock(serviceName) {
    if (lockHeld) {
      throw new Error(`RPC_INSIDE_SCRIPTLOCK: ${serviceName} called while ScriptLock was held`);
    }
  }

  function makeSheet(name, initialRows = []) {
    const data = initialRows.map((r) => r.slice());
    return {
      getName: () => name,
      getParent: () => ss,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 0),
      getMaxRows: () => Math.max(100, data.length),
      getMaxColumns: () => 20,
      clearContents: () => { data.length = 0; },
      appendRow: (row) => { data.push(row.slice()); },
      deleteRow: (rIdx) => { data.splice(rIdx - 1, 1); },
      deleteRows: (rIdx, cnt) => { data.splice(rIdx - 1, cnt); },
      getDataRange: () => ({
        getValues: () => (data.length ? data.map((r) => r.slice()) : [['']])
      }),
      getRange: (r, c, nr = 1, nc = 1) => ({
        getValues: () =>
          Array.from({ length: nr }, (_, i) =>
            Array.from({ length: nc }, (_, j) =>
              data[r - 1 + i] && data[r - 1 + i][c - 1 + j] !== undefined
                ? data[r - 1 + i][c - 1 + j]
                : ''
            )
          ),
        getValue: () => (data[r - 1] && data[r - 1][c - 1] !== undefined ? data[r - 1][c - 1] : ''),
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
        setFontWeight: function () { return this; },
        setBackground: function () { return this; },
        setFontColor: function () { return this; },
        clearContent: function () { return this; },
        setNumberFormat: function () { return this; }
      }),
      setFrozenRows: () => {},
      autoResizeColumns: () => {},
      setColumnWidth: () => {},
      _data: data
    };
  }

  const ss = {
    getId: () => 'STRICT_TEST_SS',
    getName: () => 'Coffee_Illy_Test',
    getSpreadsheetTimeZone: () => 'Europe/Chisinau',
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => {
      const sh = makeSheet(n);
      sheets.set(n, sh);
      return sh;
    },
    getSheets: () => [...sheets.values()],
    toast: () => {}
  };

  function makeDriveFile(id, name) {
    const rec = {
      id,
      name,
      access: 'PRIVATE',
      permission: 'VIEW',
      trashed: false,
      createdAt: new Date()
    };
    driveFiles.set(id, rec);
    return {
      getId: () => id,
      getName: () => rec.name,
      getUrl: () => `https://drive.google.com/file/d/${id}/view`,
      getDateCreated: () => rec.createdAt,
      makeCopy: (copyName) => {
        assertNoRpcUnderLock('DriveApp.File.makeCopy');
        const cid = 'drv_copy_' + (driveFiles.size + 1);
        return makeDriveFile(cid, copyName || (rec.name + '_copy'));
      },
      setSharing: (acc, perm) => {
        assertNoRpcUnderLock('DriveApp.File.setSharing');
        rec.access = acc;
        rec.permission = perm;
        driveSharingCalls.push({ id, acc, perm });
      },
      setTrashed: (flag) => {
        assertNoRpcUnderLock('DriveApp.File.setTrashed');
        rec.trashed = !!flag;
      }
    };
  }

  function makeDriveFolder(id, name) {
    const childFiles = [];
    const childFolders = [];
    return {
      getId: () => id,
      getName: () => name,
      setSharing: (acc, perm) => {
        assertNoRpcUnderLock('DriveApp.Folder.setSharing');
        driveSharingCalls.push({ id, acc, perm });
      },
      createFile: (blob) => {
        assertNoRpcUnderLock('DriveApp.Folder.createFile');
        const fid = 'drv_' + (driveFiles.size + 1);
        const f = makeDriveFile(fid, (blob && blob.getName && blob.getName()) || 'file.bin');
        childFiles.push(f);
        return f;
      },
      getFiles: () => {
        assertNoRpcUnderLock('DriveApp.Folder.getFiles');
        let idx = 0;
        return { hasNext: () => idx < childFiles.length, next: () => childFiles[idx++] };
      },
      getFolders: () => {
        assertNoRpcUnderLock('DriveApp.Folder.getFolders');
        let idx = 0;
        return { hasNext: () => idx < childFolders.length, next: () => childFolders[idx++] };
      },
      getFoldersByName: () => ({ hasNext: () => false }),
      createFolder: (nm) => {
        assertNoRpcUnderLock('DriveApp.Folder.createFolder');
        const sub = makeDriveFolder('fld_' + nm, nm);
        childFolders.push(sub);
        return sub;
      }
    };
  }

  const rootFolder = makeDriveFolder('fld_root', 'Root');

  function totalPropsBytes() {
    let total = 0;
    for (const [k, v] of propsStore.entries()) {
      total += Buffer.byteLength(k, 'utf8') + Buffer.byteLength(v, 'utf8');
    }
    return total;
  }

  function setPropChecked(k, v) {
    const key = String(k);
    const val = String(v);
    const bytes = Buffer.byteLength(val, 'utf8');
    if (bytes > 9216) {
      throw new Error(`PROPERTIES_LIMIT_EXCEEDED: key=${key} size=${bytes}B > 9216B`);
    }
    const prevBytes = propsStore.has(key) ? Buffer.byteLength(key, 'utf8') + Buffer.byteLength(propsStore.get(key), 'utf8') : 0;
    const nextTotal = totalPropsBytes() - prevBytes + Buffer.byteLength(key, 'utf8') + bytes;
    if (nextTotal > 512000) {
      throw new Error(`PROPERTIES_TOTAL_EXCEEDED: ${nextTotal}B > 512000B`);
    }
    propsStore.set(key, val);
  }

  const gasNowDate = () => new Date();

  const sandbox = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, TypeError, Set, Map,
    parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent,
    Logger: { log: () => {} },
    Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      openById: () => ss,
      flush: () => {}
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (propsStore.has(k) ? propsStore.get(k) : null),
        setProperty: (k, v) => setPropChecked(k, v),
        setProperties: (obj) => Object.entries(obj || {}).forEach(([k, v]) => setPropChecked(k, v)),
        deleteProperty: (k) => propsStore.delete(k),
        getProperties: () => Object.fromEntries(propsStore.entries())
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => {
          const item = cacheStore.get(String(k));
          if (!item) return null;
          if (item.exp && Date.now() > item.exp) { cacheStore.delete(String(k)); return null; }
          return item.val;
        },
        put: (k, v, ttlSec = 600) => {
          const ttl = Number(ttlSec);
          if (!Number.isFinite(ttl) || ttl <= 0 || ttl > 21600) {
            throw new Error(`CACHE_TTL_INVALID: ttl=${ttlSec} exceeds GAS max 21600s`);
          }
          const str = String(v);
          const bytes = Buffer.byteLength(str, 'utf8');
          if (bytes > 102400) {
            throw new Error(`CACHE_SIZE_EXCEEDED: key=${k} size=${bytes}B > 102400B`);
          }
          cacheStore.set(String(k), { val: str, exp: Date.now() + ttl * 1000 });
        },
        remove: (k) => cacheStore.delete(String(k))
      })
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          if (lockHeld) return false;
          lockHeld = true;
          lockCount++;
          return true;
        },
        waitLock: () => {
          if (lockHeld) throw new Error('NON_REENTRANT_LOCK_TIMEOUT');
          lockHeld = true;
          lockCount++;
        },
        releaseLock: () => {
          lockHeld = false;
        }
      })
    },
    DriveApp: {
      Access: { PRIVATE: 'PRIVATE', ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
      Permission: { VIEW: 'VIEW', NONE: 'NONE' },
      getFoldersByName: () => {
        assertNoRpcUnderLock('DriveApp.getFoldersByName');
        return { hasNext: () => true, next: () => rootFolder };
      },
      createFolder: (nm) => {
        assertNoRpcUnderLock('DriveApp.createFolder');
        return makeDriveFolder('fld_' + nm, nm);
      },
      getFileById: (id) => {
        assertNoRpcUnderLock('DriveApp.getFileById');
        const ex = driveFiles.get(id);
        return ex ? makeDriveFile(id, ex.name) : makeDriveFile(id, 'file');
      },
      getFolderById: (id) => {
        assertNoRpcUnderLock('DriveApp.getFolderById');
        return makeDriveFolder(id, 'folder');
      }
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        assertNoRpcUnderLock('UrlFetchApp.fetch');
        urlFetches.push({ url, params });
        if (typeof opts.onFetch === 'function') return opts.onFetch(url, params);
        return { getResponseCode: () => 200, getContentText: () => '{"ok":true,"result":{}}' };
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      formatDate: (d, _tz, fmt) => {
        const dt = d instanceof Date ? d : gasNowDate();
        if (fmt === 'yyyy-MM-dd') return dt.toISOString().slice(0, 10);
        if (fmt === 'HH:mm') return dt.toISOString().slice(11, 16);
        return dt.toISOString();
      },
      newBlob: (data, _contentType, name) => {
        const buf = Buffer.isBuffer(data) ? data : (Array.isArray(data) ? Buffer.from(data.map((b) => (b < 0 ? b + 256 : b))) : Buffer.from(String(data || ''), 'utf8'));
        return {
          getName: () => name || 'blob.bin',
          getBytes: () => Array.from(buf).map((b) => (b > 127 ? b - 256 : b))
        };
      },
      base64Decode: (b64) => Array.from(Buffer.from(String(b64), 'base64')).map((b) => (b > 127 ? b - 256 : b)),
      base64Encode: (bytes) => Buffer.from(Array.isArray(bytes) ? bytes.map((b) => (b < 0 ? b + 256 : b)) : String(bytes)).toString('base64'),
      computeDigest: (_alg, val) => {
        const buf = Array.isArray(val) ? Buffer.from(val.map((b) => (b < 0 ? b + 256 : b))) : Buffer.from(String(val), 'utf8');
        return Array.from(crypto.createHash('sha256').update(buf).digest()).map((b) => (b > 127 ? b - 256 : b));
      },
      computeHmacSha256Signature: (value, key) => {
        // Strictly reject mixed (String, Byte[]) overload just like real Apps Script!
        const valIsArr = Array.isArray(value) || Buffer.isBuffer(value);
        const keyIsArr = Array.isArray(key) || Buffer.isBuffer(key);
        if (valIsArr !== keyIsArr) {
          throw new TypeError('GAS computeHmacSha256Signature: mismatched overloads (cannot mix String and Byte[])');
        }
        const kBuf = keyIsArr ? Buffer.from(Array.from(key).map((b) => (b < 0 ? b + 256 : b))) : Buffer.from(String(key), 'utf8');
        const vBuf = valIsArr ? Buffer.from(Array.from(value).map((b) => (b < 0 ? b + 256 : b))) : Buffer.from(String(value), 'utf8');
        return Array.from(crypto.createHmac('sha256', kBuf).update(vBuf).digest()).map((b) => (b > 127 ? b - 256 : b));
      }
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (t) => ({ _t: t, setMimeType() { return this; }, getContent() { return this._t; } })
    },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }), atHour: () => ({ everyDays: () => ({ create: () => {} }) }) }) }),
      deleteTrigger: () => {}
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gas/Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });

  const post = (body) => JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  const get = (params) => JSON.parse(sandbox.doGet({ parameter: params || {} }).getContent());

  return {
    sandbox,
    ss,
    sheets,
    propsStore,
    cacheStore,
    driveFiles,
    driveSharingCalls,
    urlFetches,
    isLockHeld: () => lockHeld,
    getLockCount: () => lockCount,
    post,
    get
  };
}
