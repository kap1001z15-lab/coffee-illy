import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const baseDir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(baseDir, '..');

test('v100.5.0 Camera: prefers MP4 over WebM for iOS/Android compatibility and uses 850kbps bitrate', () => {
  const camSrc = fs.readFileSync(path.join(ROOT, 'js', 'camera.js'), 'utf8');
  assert.ok(camSrc.includes('videoBitsPerSecond: 850000'), 'camera.js must use 850000 bps video bitrate');

  const runPick = (supportedSet) => {
    const sbx = {
      window: {},
      MediaRecorder: { isTypeSupported: (t) => supportedSet.has(t) },
      document: { createElement: () => ({}) },
      navigator: {}
    };
    sbx.window = sbx;
    sbx.globalThis = sbx;
    vm.runInNewContext(camSrc, sbx, { filename: 'js/camera.js' });
    return sbx.CoffeeCameraV94.pickSupportedVideoMime();
  };

  assert.equal(
    runPick(new Set(['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp9', 'video/webm'])),
    'video/mp4;codecs=avc1.42E01E',
    'Must prefer MP4 over WebM when both are supported'
  );
  assert.equal(
    runPick(new Set(['video/mp4', 'video/webm'])),
    'video/mp4'
  );
  assert.equal(
    runPick(new Set(['video/webm;codecs=vp8', 'video/webm'])),
    'video/webm;codecs=vp8',
    'Must fall back to WebM when MP4 is unsupported'
  );
});

test('v100.5.0 Outbox: keeps >80KB upload_photo payloads out of localStorage while preserving financial ops', () => {
  const cloudSrc = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const lsStore = new Map();
  const ctx = {
    window: { COFFEE_CONFIG: { API_URL: '' }, addEventListener: () => {} },
    document: { hidden: false, visibilityState: 'visible', addEventListener: () => {} },
    localStorage: {
      getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
      setItem: (k, v) => { lsStore.set(k, String(v)); },
      removeItem: (k) => { lsStore.delete(k); }
    },
    navigator: { onLine: false },
    Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Set, Map, Promise,
    setTimeout: () => 0,
    clearTimeout: () => {},
    encodeURIComponent,
    module: { exports: {} }
  };
  vm.createContext(ctx);
  vm.runInContext(cloudSrc, ctx, { filename: 'js/cloud-sync.js' });
  const api = ctx.window.CoffeeCloudV94;

  const hugeUri = 'data:image/jpeg;base64,' + 'A'.repeat(120000);
  api.enqueueOp('upload_photo', { block: 'Открытие', taskId: 't1', dataUri: hugeUri });
  api.enqueueOp('submit_cash', { date: '2026-12-09', cash: 1000, card: 2000, revenue: 3000, checks: 50 });

  assert.equal(api.getPendingCount(), 2, 'Memory outbox must retain both ops');
  const savedLs = JSON.parse(lsStore.get('coffee_illy_v93_outbox') || '[]');
  assert.equal(savedLs.length, 1, 'localStorage copy must skip >80KB upload_photo payload');
  assert.equal(savedLs[0].action, 'submit_cash', 'localStorage must keep lightweight financial op');
});

test('v100.5.0 GAS Hygiene: pruneEphemeralProps_ removes stale >48h drafts/active states and disposed/expired expiry items', () => {
  const gasPath = path.join(ROOT, 'gas', 'Code.gs');
  if (!fs.existsSync(gasPath)) return;

  const propsStore = new Map();
  const cacheStore = new Map();
  const sbx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, isNaN, isFinite, parseInt, parseFloat,
    Logger: { log: () => {} },
    Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
    SpreadsheetApp: { getActiveSpreadsheet: () => null, openById: () => null },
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
    LockService: { getScriptLock: () => ({ waitLock: () => true, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: () => ({}) },
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: () => [], getUuid: () => crypto.randomUUID(), formatDate: () => '2026-12-09' },
    ScriptApp: { getProjectTriggers: () => [] },
    UrlFetchApp: { fetch: () => ({}) }
  };
  vm.createContext(sbx);
  vm.runInContext(fs.readFileSync(gasPath, 'utf8'), sbx, { filename: 'gas/Code.gs' });

  const now = Date.UTC(2026, 11, 9, 12, 0, 0);
  sbx.setJsonProp_('COFFEE_USER_DRAFTS_JSON', {
    oldDraft: { userName: 'Соня', updatedAt: new Date(now - 72 * 3600000).toISOString() },
    freshDraft: { userName: 'Алина', updatedAt: new Date(now - 2 * 3600000).toISOString() }
  });
  sbx.setJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', {
    oldAct: { userName: 'Соня', updatedAt: new Date(now - 60 * 3600000).toISOString() },
    freshAct: { userName: 'Алина', updatedAt: new Date(now - 1 * 3600000).toISOString() }
  });
  sbx.setJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', [
    { id: 'exp_disposed', title: 'Молоко', disposed: true, expiresAtMs: now + 3600000 },
    { id: 'exp_ancient', title: 'Сироп', disposed: false, expiresAtMs: now - 20 * 86400000 },
    { id: 'exp_active', title: 'Сливки', disposed: false, expiresAtMs: now + 24 * 3600000 }
  ]);

  const res = sbx.pruneEphemeralProps_(now);
  assert.deepEqual({ ...res }, { prunedDrafts: 1, prunedActive: 1, prunedExpiry: 2 });

  const draftsLeft = sbx.getJsonProp_('COFFEE_USER_DRAFTS_JSON', {});
  const actLeft = sbx.getJsonProp_('COFFEE_USER_ACTIVE_STATE_JSON', {});
  const expLeft = sbx.getJsonProp_('COFFEE_EXPIRY_ITEMS_JSON', []);
  assert.deepEqual(Object.keys(draftsLeft), ['freshDraft']);
  assert.deepEqual(Object.keys(actLeft), ['freshAct']);
  assert.deepEqual(expLeft.map((x) => x.id), ['exp_active']);
});

test('v100.5.0 Client UX Guards: persistent cash draft, SW visibility update banner, version mismatch banner & swipe hint', () => {
  const idxJs = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  assert.ok(idxJs.includes('coffee_illy_cash_draft_v1'), 'app-index.js must persist cashDraft in sessionStorage');
  assert.ok(idxJs.includes('clearCashDraftStorage'), 'app-index.js must clear cashDraft after submit/logout');

  const swReg = fs.readFileSync(path.join(ROOT, 'js', 'sw-register.js'), 'utf8');
  assert.ok(swReg.includes('visibilitychange'), 'sw-register.js must trigger throttled reg.update() on visibilitychange');
  assert.ok(swReg.includes('showUpdateBanner'), 'sw-register.js must show 1-tap update banner when editing');

  const dashJs = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  assert.ok(dashJs.includes('renderVersionMismatchBanner') && dashJs.includes('dash-ver-mismatch-banner'), 'app-dashboard.js must warn when client and GAS versions differ');
  assert.ok(dashJs.includes('Свайп влево или долгое нажатие (0.6 сек) по задаче — удалить'), 'openTasksModal must include swipe-delete micro-hint');
});
