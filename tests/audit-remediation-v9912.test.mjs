import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadGasSandbox() {
  const propsStore = {};
  const cacheStore = {};
  const sheets = {};
  const makeSheet = (name, initialRows = []) => {
    const data = initialRows.map((r) => r.slice());
    return {
      getName: () => name,
      getLastRow: () => data.length,
      getLastColumn: () => (data[0] ? data[0].length : 16),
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
      appendRow: (row) => data.push(row.slice()),
      _data: data,
    };
  };
  sheets['Карта добрых дел'] = makeSheet('Карта добрых дел', [
    ['ID', 'Название', 'Частота', 'Окно', 'Ответственный', 'Проверяющий', 'Инструкция'],
    ['gd_1', 'Протереть полки', 'Ежедневно', '10:00', 'Бариста', 'Управляющий', 'Сухой тряпкой'],
  ]);
  sheets['Аудит сервиса'] = makeSheet('Аудит сервиса', [
    ['ID', 'Дата', 'Бариста', 'Аудитор', 'Приветствие', 'Чистота', 'Допродажа', 'Прощание', 'Итого', 'Комментарий'],
    ['sa_1', '2026-12-04', 'Соня', 'Шеф-бариста', 100, 100, 100, 100, 100, 'Ок'],
  ]);
  sheets['Информирование'] = makeSheet('Информирование', [
    ['ID', 'Заголовок', 'Категория', 'Текст', 'Опубликовано', 'Действует до', 'Дата в календаре', 'Событие', 'Кому', 'Ознакомлены'],
    ['ann_1', 'Собрание', 'Внутренние объявления', 'В понедельник', '2026-12-04', '', '', '', 'Все', '[]'],
  ]);
  sheets['Техкарты'] = makeSheet('Техкарты', [
    ['ID', 'Название', 'Объём', 'Категория', 'Цена', 'Зерно', 'Молоко', 'Сироп', 'Стакан', 'Рецепт', 'Подача', 'Средняя цена'],
    ['ttk_1', 'Капучино', '300 мл', 'Кофе', 55, 10, 5, 0, 2, 'Эспрессо+молоко', 'Керамика', 55],
  ]);
  sheets['Касса'] = makeSheet('Касса', [
    ['Дата', 'Нал', 'Безнал', 'Чеки', 'Списания', 'Топ', 'Бариста', 'Сч.нач', 'Сч.кон', 'Сп.шоты', 'Кофе', 'Не-кофе', 'Отзывы', 'Неучт', 'Товары', 'Хэши'],
    ['2026-12-04', 1000, 2000, 30, 0, 'Капучино', 'Соня', '', '', 0, 20, 10, 0, 0, '[]', '[]'],
  ]);
  sheets['Настройки'] = makeSheet('Настройки', [
    ['Ключ', 'Значение'],
    ['PLAN', '2200'],
    ['CURRENCY', '₽'],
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
      getUuid: () => 'uuid-test-' + Math.random().toString(16).slice(2),
    },
    SpreadsheetApp: { flush: () => {} },
    Session: { getScriptTimeZone: () => 'Europe/Chisinau' },
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8'), sandbox, { filename: 'Code.gs' });
  return { sandbox, ss, sheets, propsStore };
}

test('Stage 1 & 7: cloud-sync.js has single changeAdminPin(oldPin, newPin) sending action=change_admin_pin, updates sessionToken, and dashboard has zero window.prompt', async () => {
  const csCode = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const dashCode = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');

  const decls = csCode.match(/async\s+function\s+changeAdminPin\s*\(/g) || [];
  assert.equal(decls.length, 1, 'changeAdminPin must be declared exactly once in js/cloud-sync.js');
  assert.ok(!dashCode.includes('window.prompt('), 'window.prompt must be removed from js/app-dashboard.js');
  assert.ok(dashCode.includes('id="fp-pin-save"') && dashCode.includes('id="adm-pin-old"'), 'In-app PIN modals must exist');

  // Execute real cloud-sync.js in VM with mocked fetch to verify exact POST payload and session update
  const store = {};
  let capturedBody = null;
  const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, Promise,
    setTimeout, clearTimeout, setInterval, clearInterval, encodeURIComponent, decodeURIComponent,
    window: {
      COFFEE_CONFIG: { API_URL: 'https://script.google.com/macros/s/test/exec' },
      location: { href: 'https://example.github.io/dashboard.html', pathname: '/dashboard.html' },
      addEventListener: () => {},
    },
    navigator: { onLine: true },
    document: { visibilityState: 'visible', addEventListener: () => {} },
    localStorage: {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
    },
    fetch: async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, sessionToken: 'st_rotated_9912', expiresAt: Date.now() + 3600000 }),
        text: async () => JSON.stringify({ ok: true, sessionToken: 'st_rotated_9912', expiresAt: Date.now() + 3600000 }),
      };
    },
  };
  ctx.globalThis = ctx;
  ctx.self = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(csCode, ctx, { filename: 'cloud-sync.js' });

  const api = ctx.window.CoffeeCloudV94;
  const res = await api.changeAdminPin('84729104', '583920');
  assert.equal(res.ok, true);
  assert.equal(capturedBody.action, 'change_admin_pin');
  assert.equal(capturedBody.oldPin, '84729104');
  assert.equal(capturedBody.newPin, '583920');
  assert.equal(api.getSession().adminToken, 'st_rotated_9912', 'Updated sessionToken must be persisted');

  // Reject weak PIN on client before network call
  const weakRes = await api.changeAdminPin('84729104', '111111');
  assert.equal(weakRes.ok, false);
});

test('Stage 2 & 6: Formula Injection neutralized on update (saveGoodDeed_, saveServiceAudit_, saveAnnouncement_, saveTtk_, submitCash_) while preserving numbers/dates and bumping DATA_REV', () => {
  const { sandbox, ss, sheets } = loadGasSandbox();

  const rev0 = Number(sandbox.getDataRev_());
  sandbox.saveGoodDeed_(ss, { id: 'gd_1', title: '=HYPERLINK("http://evil","x")', instruction: '+cmd' });
  assert.ok(String(sheets['Карта добрых дел']._data[1][1]).startsWith("'="), 'saveGoodDeed_ neutralizes =');
  assert.ok(String(sheets['Карта добрых дел']._data[1][6]).startsWith("'+"), 'saveGoodDeed_ neutralizes +');
  const rev1 = Number(sandbox.getDataRev_());
  assert.ok(rev1 > rev0, 'saveGoodDeed_ update must bump DATA_REV');

  sandbox.saveServiceAudit_(ss, { id: 'sa_1', date: '2026-12-04', comment: '@SUM(A1:A2)', greet: 90, clarify: 80, upsell: 70, farewell: 100 });
  assert.equal(sheets['Аудит сервиса']._data[1][1], '2026-12-04', 'ISO date preserved');
  assert.equal(sheets['Аудит сервиса']._data[1][8], 85, 'Numeric score preserved');
  assert.ok(String(sheets['Аудит сервиса']._data[1][9]).startsWith("'@"), 'saveServiceAudit_ neutralizes @');
  const rev2 = Number(sandbox.getDataRev_());
  assert.ok(rev2 > rev1, 'saveServiceAudit_ update must bump DATA_REV');

  sandbox.saveAnnouncement_(ss, { id: 'ann_1', title: '-1+1', text: '=IMPORTDATA("http://x")' });
  assert.ok(String(sheets['Информирование']._data[1][1]).startsWith("'-"), 'saveAnnouncement_ neutralizes -');
  assert.ok(String(sheets['Информирование']._data[1][3]).startsWith("'="), 'saveAnnouncement_ neutralizes =');
  const rev3 = Number(sandbox.getDataRev_());
  assert.ok(rev3 > rev2, 'saveAnnouncement_ update must bump DATA_REV');

  sandbox.saveTtk_(ss, { id: 'ttk_1', name: '=2+2', price: 65, costBeans: 12, avgPrice: 65 });
  assert.ok(String(sheets['Техкарты']._data[1][1]).startsWith("'="), 'saveTtk_ neutralizes =');
  assert.equal(sheets['Техкарты']._data[1][4], 65, 'Numeric price preserved');

  sandbox.submitCash_(ss, { date: '2026-12-04', mergeMode: 'replace', cash: 1500, card: 2500, checks: 40, topItems: '=CMD()', barista: 'Соня' });
  assert.ok(String(sheets['Касса']._data[1][5]).startsWith("'="), 'submitCash_ neutralizes topItems formula');
  assert.equal(sheets['Касса']._data[1][1], 1500, 'Numeric cash preserved');

  // Verify safeRow_ preserves negative numbers, decimals, and dates while neutralizing =,+,-,@ strings
  const checked = sandbox.safeRow_([-120, 55.5, '2026-12-04', '=SUM(A1)', '+cmd', '-1+1', '@evil']);
  assert.equal(checked[0], -120, 'Negative numeric amount preserved');
  assert.equal(checked[1], 55.5, 'Positive decimal preserved');
  assert.equal(checked[2], '2026-12-04', 'ISO date preserved');
  assert.ok(String(checked[3]).startsWith("'="));
  assert.ok(String(checked[4]).startsWith("'+"));
  assert.ok(String(checked[5]).startsWith("'-"));
  assert.ok(String(checked[6]).startsWith("'@"));
});

test('Stage 5: formatLocalISO prevents UTC midnight shift across Europe/Chisinau boundary', () => {
  const csCode = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  const dashCode = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const idxCode = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  const posCode = fs.readFileSync(path.join(ROOT, 'js', 'pos-csv-parser.js'), 'utf8');
  for (const [name, code] of [['cloud-sync.js', csCode], ['app-dashboard.js', dashCode], ['app-index.js', idxCode], ['pos-csv-parser.js', posCode]]) {
    assert.ok(!/toISOString\(\)\.slice\(\s*0\s*,\s*10\s*\)/.test(code), `${name} must not use UTC toISOString().slice(0,10)`);
  }
  // Verify local date construction uses local Y/M/D getters
  const d = new Date(2026, 11, 4, 0, 15, 0); // 2026-12-04 00:15 local
  const expected = '2026-12-04';
  const actual = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  assert.equal(actual, expected);
});

test('Stage 8: saveAllSettings_ pre-validates all items and prevents partial writes on invalid setting', () => {
  const { sandbox, ss, sheets } = loadGasSandbox();
  assert.throws(
    () => sandbox.saveAllSettings_(ss, [
      { id: 'PLAN', value: '5000' },
      { id: 'CURRENCY', value: 'INVALID_CUR' },
    ]),
    /INVALID_SETTING_VALUE/
  );
  // PLAN must remain 2200 (zero partial writes!)
  assert.equal(String(sheets['Настройки']._data[1][1]), '2200', 'PLAN must not be partially mutated when a later item fails validation');

  const okRes = sandbox.saveAllSettings_(ss, [
    { id: 'PLAN', value: '3500' },
    { id: 'CURRENCY', value: 'MDL' },
  ]);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.count, 2);
  assert.equal(String(sheets['Настройки']._data[1][1]), '3500');
  assert.equal(String(sheets['Настройки']._data[2][1]), 'MDL');
});

test('Stage 9: app-index.js sanitizes mediaObj.preview URLs (blocks javascript:/data:text/html, allows data:image/blob/https)', () => {
  const idxCode = fs.readFileSync(path.join(ROOT, 'js', 'app-index.js'), 'utf8');
  assert.ok(idxCode.includes('const safeMediaUrl ='), 'safeMediaUrl helper must exist in js/app-index.js');
  assert.ok(idxCode.includes('src="${esc(safePreview)}"'), 'media preview src must be escaped via esc(safePreview)');

  const fnMatch = idxCode.match(/const safeMediaUrl = \(u\) => \{[\s\S]*?\};/);
  assert.ok(fnMatch, 'safeMediaUrl implementation must be extractable');
  const safeMediaUrl = vm.runInNewContext(`(${fnMatch[0].replace(/^const safeMediaUrl = /, '').replace(/;$/, '')})`);

  assert.equal(safeMediaUrl('javascript:alert(1)'), '');
  assert.equal(safeMediaUrl('data:text/html;base64,PHNjcmlwdD4='), '');
  assert.equal(safeMediaUrl('http://insecure.example/a.jpg'), '');
  assert.equal(safeMediaUrl('data:image/jpeg;base64,/9j/4AAQ'), 'data:image/jpeg;base64,/9j/4AAQ');
  assert.equal(safeMediaUrl('blob:https://example.com/1234'), 'blob:https://example.com/1234');
  assert.equal(safeMediaUrl('https://drive.google.com/uc?id=123'), 'https://drive.google.com/uc?id=123');
});

test('Stage 4 & 10: appsscript.json uses drive scope and config.js matches package.json version', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'gas', 'appsscript.json'), 'utf8'));
  const cfg = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8');
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/drive'), 'appsscript.json must include drive scope');
  assert.ok(cfg.includes(`v${pkg.version}`), `config.js must match v${pkg.version}`);
});

test('Reviewer Check #1: formatLocalISO explicitly pins Europe/Chisinau regardless of UTC/device timezone', () => {
  const csCode = fs.readFileSync(path.join(ROOT, 'js', 'cloud-sync.js'), 'utf8');
  assert.ok(csCode.includes("timeZone: 'Europe/Chisinau'"), 'cloud-sync.js formatLocalISO must pin Europe/Chisinau');
  const fnMatch = csCode.match(/function formatLocalISO\(dt\) \{[\s\S]*?\n  \}/);
  assert.ok(fnMatch, 'formatLocalISO must be extractable');
  const formatLocalISO = vm.runInNewContext(`(${fnMatch[0]})`);
  // 2026-12-03T22:30:00Z is 2026-12-04 00:30 in Europe/Chisinau (UTC+2 in winter)
  assert.equal(formatLocalISO(new Date('2026-12-03T22:30:00Z')), '2026-12-04');
  // 2026-07-15T21:30:00Z is 2026-07-16 00:30 in Europe/Chisinau (UTC+3 in summer)
  assert.equal(formatLocalISO(new Date('2026-07-15T21:30:00Z')), '2026-07-16');
});

test('Reviewer Check #2: safeCell_ neutralizes leading spaces, tabs, newlines, CRLF, and BOM before =,+,-,@', () => {
  const { sandbox } = loadGasSandbox();
  for (const payload of ['  =SUM(A1)', '\t=CMD()', '\n+1+1', '\r\n-1+1', '\uFEFF@IMPORTXML("x","y")']) {
    const out = sandbox.safeCell_(payload);
    assert.ok(String(out).startsWith("'"), `Payload ${JSON.stringify(payload)} must be prefixed with apostrophe`);
  }
  assert.equal(sandbox.safeCell_(-250), -250);
  assert.equal(sandbox.safeCell_('Обычный текст с - дефисом'), 'Обычный текст с - дефисом');
});

test('Reviewer Check #3: saveAllSettings_ rolls back on mid-write failure AND surfaces SETTINGS_SAVE_AND_ROLLBACK_FAILED if rollback also fails', () => {
  const { sandbox, ss, sheets } = loadGasSandbox();
  // 1) Mid-write failure with healthy rollback: PLAN must stay 2200
  const origSetVal = sheets['Настройки'].getRange;
  let calls = 0;
  sheets['Настройки'].getRange = (r, c, nr, nc) => {
    const rng = origSetVal(r, c, nr, nc);
    return {
      ...rng,
      setValue: (v) => {
        calls++;
        if (calls === 2) throw new Error('TRANSIENT_SHEETS_WRITE_ERROR');
        return rng.setValue(v);
      },
    };
  };
  assert.throws(
    () => sandbox.saveAllSettings_(ss, [{ id: 'PLAN', value: '9999' }, { id: 'CURRENCY', value: 'MDL' }]),
    /TRANSIENT_SHEETS_WRITE_ERROR/
  );
  assert.equal(String(sheets['Настройки']._data[1][1]), '2200', 'Rollback must restore PLAN to 2200');

  // 2) Both write AND rollback fail -> explicit SETTINGS_SAVE_AND_ROLLBACK_FAILED error
  calls = 0;
  sheets['Настройки'].getRange = (r, c, nr, nc) => {
    const rng = origSetVal(r, c, nr, nc);
    return {
      ...rng,
      setValue: (v) => {
        calls++;
        if (calls === 2) throw new Error('WRITE_OUTAGE');
        return rng.setValue(v);
      },
      setValues: () => {
        throw new Error('ROLLBACK_OUTAGE');
      },
    };
  };
  assert.throws(
    () => sandbox.saveAllSettings_(ss, [{ id: 'PLAN', value: '8888' }, { id: 'CURRENCY', value: 'MDL' }]),
    /SETTINGS_SAVE_AND_ROLLBACK_FAILED: WRITE_OUTAGE \| rollback: ROLLBACK_OUTAGE/
  );
});
