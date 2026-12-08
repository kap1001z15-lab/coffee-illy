import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

const ROOT = process.cwd();

function loadGasSandbox() {
  const propsStore = new Map();
  const cacheStore = new Map();
  const logs = [];
  const sandbox = {
    Logger: { log: (m) => logs.push(String(m)) },
    console,
    Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, parseInt, parseFloat, isNaN, isFinite,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (propsStore.has(k) ? propsStore.get(k) : null),
        setProperty: (k, v) => propsStore.set(k, String(v)),
        deleteProperty: (k) => propsStore.delete(k),
        getProperties: () => Object.fromEntries(propsStore.entries()),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => cacheStore.set(k, String(v)),
        remove: (k) => cacheStore.delete(k),
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_alg, str) => Array.from(crypto.createHash('sha256').update(String(str), 'utf8').digest()),
      computeHmacSha256Signature: (msg, key) => {
        const k = Array.isArray(key) ? Buffer.from(key.map((b) => (b < 0 ? b + 256 : b))) : Buffer.from(String(key), 'utf8');
        return Array.from(crypto.createHmac('sha256', k).update(String(msg), 'utf8').digest());
      },
      base64Decode: (s) => Array.from(Buffer.from(String(s), 'base64')),
      newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
    },
    Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });
  return { sandbox, propsStore, cacheStore, logs };
}

test('P2-2: uploadPhotoToDrive_ computes decoded base64 byte size against MAX_MEDIA_BYTES (8 MB)', () => {
  const { sandbox } = loadGasSandbox();
  // Create a valid staff session so requireVerifiedStaffSession_ succeeds
  const mediaTok = 'st_media_test_9910';
  const nowMs = Date.now();
  sandbox.saveServerSession_({ token: mediaTok, role: 'staff', name: 'Соня', userName: 'Соня', staffName: 'Соня', epoch: 1, issuedAt: nowMs, createdAt: nowMs, exp: nowMs + 3600000, expiresAt: nowMs + 3600000 });
  // > 8 MB decoded (~8.1 MB = 8_500_000 bytes -> ~11.33M base64 chars)
  const overBytes = Buffer.alloc(8 * 1024 * 1024 + 1024, 65);
  const dataUriOver = 'data:image/jpeg;base64,' + overBytes.toString('base64');
  const resOver = sandbox.uploadPhotoToDrive_(null, { sessionToken: mediaTok, userName: 'Соня', dataUri: dataUriOver });
  assert.equal(resOver.ok, false);
  assert.match(resOver.error, /8 МБ/);
});

test('P2-4: gas/Code.gs contains zero bare empty catch (_) {} blocks', () => {
  const gas = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');
  const matches = gas.match(/catch\s*\([^)]*\)\s*\{\s*\}/g) || [];
  assert.equal(matches.length, 0, `Found ${matches.length} bare empty catch blocks in gas/Code.gs`);
  assert.ok(gas.includes('function swallow_('), 'swallow_ helper must exist in gas/Code.gs');
});

test('P2-5: sw.js implements strict critical install, SWR for JS/CSS, and 1500ms network-first for HTML', async () => {
  const swCode = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const listeners = {};
  const cacheMap = new Map();
  let addShouldFailFor = null;

  const fakeCache = {
    add: async (u) => {
      if (u === addShouldFailFor) throw new Error('404 ' + u);
      cacheMap.set(u, { status: 200, type: 'basic', text: () => Promise.resolve('cached:' + u), clone() { return this; } });
    },
    put: async (req, res) => {
      const k = typeof req === 'string' ? req : req.url;
      cacheMap.set(k, res);
    },
  };

  let fetchCalls = 0;
  const sandbox = {
    self: {
      location: { origin: 'https://kap1001z15-lab.github.io' },
      addEventListener: (ev, fn) => { listeners[ev] = fn; },
      skipWaiting: () => {},
      clients: { claim: () => Promise.resolve() },
    },
    caches: {
      open: async () => fakeCache,
      keys: async () => ['coffee-illy-v99-8-0'],
      delete: async () => true,
      match: async (req) => {
        const k = typeof req === 'string' ? req : req.url;
        return cacheMap.get(k) || null;
      },
    },
    fetch: async (req) => {
      fetchCalls++;
      return { status: 200, type: 'basic', body: 'fresh:' + (req.url || req), clone() { return this; } };
    },
    Response: class Response {
      constructor(body, init) { this.body = body; this.status = init?.status || 200; this.statusText = init?.statusText || 'OK'; }
    },
    URL, Promise, setTimeout, clearTimeout,
  };
  vm.createContext(sandbox);
  vm.runInContext(swCode, sandbox, { filename: 'sw.js' });

  // 1) Strict critical install: if a critical asset fails, install waitUntil MUST reject
  const pkgVer = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  addShouldFailFor = './js/cloud-sync.js?v=' + pkgVer;
  let waitPromise = null;
  listeners.install({ waitUntil: (p) => { waitPromise = p; } });
  await assert.rejects(waitPromise, /404/);

  // 2) SWR for JS: returns cached immediately and triggers background fetch
  addShouldFailFor = null;
  const jsUrl = 'https://kap1001z15-lab.github.io/coffee-illy/js/cloud-sync.js';
  cacheMap.set(jsUrl, { status: 200, type: 'basic', body: 'cached-js', clone() { return this; } });
  let respPromise = null;
  let bgPromise = null;
  listeners.fetch({
    request: { method: 'GET', url: jsUrl, mode: 'no-cors' },
    respondWith: (p) => { respPromise = p; },
    waitUntil: (p) => { bgPromise = p; },
  });
  const swrRes = await respPromise;
  assert.equal(swrRes.body, 'cached-js', 'SWR must return cached JS immediately');
  if (bgPromise) await bgPromise;
  assert.ok(fetchCalls >= 1, 'SWR must revalidate JS in background');

  // 3) HTML network-first timeout must be 1500ms
  assert.ok(swCode.includes('fetchWithSwTimeout(req, 1500)'), 'HTML navigation must use 1500ms network-first timeout');
});

test('P2-11: runSelfTests() executes all built-in assertions and logs dynamic count', () => {
  const { sandbox, logs } = loadGasSandbox();
  const res = sandbox.runSelfTests();
  assert.equal(res.ok, true);
  assert.ok(res.passed >= 14, `Expected >=14 self-tests, got ${res.passed}`);
  assert.ok(logs.some((l) => l.includes(`ALL ${res.passed} SELF-TESTS PASSED`)), 'runSelfTests must log dynamic pass count');
});

test('P3-1: Basic a11y attributes present in index.html, dashboard.html, custom-select.js and m3-soft.css', () => {
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const dash = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
  const csel = fs.readFileSync(path.join(ROOT, 'js', 'custom-select.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'm3-soft.css'), 'utf8');

  for (const [name, html] of [['index.html', idx], ['dashboard.html', dash]]) {
    assert.ok(html.includes('role="dialog"') && html.includes('aria-modal="true"'), `${name} modal must have role="dialog" and aria-modal="true"`);
    assert.ok(html.includes('id="toast"') && html.includes('aria-live="polite"'), `${name} toast must have aria-live="polite"`);
  }
  assert.ok(csel.includes('ArrowDown') && csel.includes('ArrowUp'), 'custom-select.js must support ArrowDown/ArrowUp keyboard nav');
  assert.ok(css.includes('prefers-reduced-motion'), 'm3-soft.css must support prefers-reduced-motion');
});
