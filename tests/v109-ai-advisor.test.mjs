import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CoffeeAdvisor = require(path.join(ROOT, 'js', 'ai-advisor.js'));

function buildRealisticState() {
  const cash = [];
  // August 2026: higher avg check (36 ₽), ~60 checks/day
  for (let d = 1; d <= 10; d++) {
    const dt = `2026-08-${String(d).padStart(2, '0')}`;
    cash.push({
      date: dt, cash: 1550, card: 610, checks: 60,
      barista: d % 2 === 0 ? 'Лаура «Темная»' : 'Соня "Темная"',
      coffeeQty: 60, nonCoffeeQty: d % 2 === 0 ? 48 : 84,
      shifts: [{ name: d % 2 === 0 ? 'Лаура «Темная»' : 'Соня "Темная"' }]
    });
  }
  // Nov/Dec 2026: higher traffic (75 checks/day) but lower avg check (32 ₽), Saturday below 3300 plan
  const datesNovDec = [
    '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20',
    '2026-11-21', '2026-11-22', '2026-11-28', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'
  ];
  datesNovDec.forEach((dt, idx) => {
    const isL = idx % 3 === 0;
    cash.push({
      date: dt, cash: 1850, card: 550, checks: 75,
      barista: isL ? 'Лаура «Темная»' : 'Соня "Темная"',
      coffeeQty: 75, nonCoffeeQty: isL ? 55 : 105,
      shifts: [{ name: isL ? 'Лаура «Темная»' : 'Соня "Темная"' }]
    });
  });

  return {
    today: '2026-12-10',
    cash,
    plans: [
      { day: 'Пн', rev: 2200, checks: 74, avg: 35, roster: 'Соня "Темная"' },
      { day: 'Вт', rev: 2200, checks: 74, avg: 30, roster: 'Соня "Темная"' },
      { day: 'Ср', rev: 2650, checks: 80, avg: 33, roster: 'Лаура «Темная»' },
      { day: 'Чт', rev: 2350, checks: 70, avg: 31, roster: 'Лаура «Темная»' },
      { day: 'Пт', rev: 2550, checks: 85, avg: 35, roster: 'Соня "Темная"' },
      { day: 'Сб', rev: 3300, checks: 90, avg: 38, roster: 'Соня "Темная"' },
      { day: 'Вс', rev: 2700, checks: 65, avg: 33, roster: 'Лаура «Темная»' }
    ],
    salesLog: [
      { date: '2026-12-08', name: 'Капучино шт', kind: 'Кофе', price: 19, qty: 100, sum: 1900 },
      { date: '2026-12-08', name: 'Десерт от бариста шт', kind: 'Не-кофе', price: 1, qty: 250, sum: 250 }
    ],
    txAnalytics: {
      totalChecks: 1000,
      totalRev: 33000,
      daysCount: 15,
      hourly: {
        '07': { c: 2, s: 40 },
        '11': { c: 180, s: 6000 },
        '12': { c: 160, s: 5200 },
        '21': { c: 20, s: 600 },
        '22': { c: 3, s: 90 }
      },
      buckets: { lt20: 330, b20_35: 370, b36_60: 200, gt60: 100 }
    },
    expenses: [{ id: '#1', date: '2026-12-01', category: 'Закупка', amount: 200 }],
    inventory: [{ id: 'm1', name: 'Молоко', stock: 1, minStock: 5 }],
    expiryItems: [{ id: 'e1', name: 'Сливки', expiresDate: '2026-12-10' }],
    incidents: [{ id: 'INC-1', step: 'Гриндер', priority: 'Критично', status: 'Новая' }],
    checklists: [{ date: '2026-12-08', who: 'Соня "Темная"', isLate: true }, { date: '2026-12-07', who: 'Соня "Темная"', isLate: true }]
  };
}

test('CoffeeAdvisor.analyze detects all key patterns, health score, and plan calibration', () => {
  const st = buildRealisticState();
  const res = CoffeeAdvisor.analyze(st, { managerOnly: false, todayIso: '2026-12-10' });

  assert.equal(res.ok, true);
  assert.ok(res.healthScore >= 25 && res.healthScore <= 100);
  assert.ok(res.potentialMonthlyRub > 0, 'should calculate positive monthly growth potential');

  const ids = res.insights.map((i) => i.id);
  assert.ok(ids.includes('traffic_up_check_down'), 'detects traffic growth + avg check drop');
  assert.ok(ids.includes('plans_overstated'), 'detects overstated Saturday plan');
  assert.ok(ids.includes('small_checks_upsell'), 'detects >=25% checks under 20 ₽');
  assert.ok(ids.includes('pos_free_price_anomaly'), 'detects 1 ₽ POS item anomaly');
  assert.ok(ids.includes('dead_shift_hours'), 'detects dead opening/closing hours');
  assert.ok(ids.includes('cash_no_counters'), 'detects high cash without counters');
  assert.ok(ids.includes('expenses_missing'), 'detects missing expenses');
  assert.ok(ids.includes('warehouse_low_stock'), 'detects low stock');
  assert.ok(ids.includes('warehouse_expiry_soon'), 'detects expiring items');
  assert.ok(ids.includes('open_incidents_alert'), 'detects open incidents');
  assert.ok(ids.includes('checklist_lateness'), 'detects checklist lateness');

  const sat = res.weekdayStats.find((w) => w.day === 'Сб');
  assert.equal(sat.status, 'overstated');
  assert.ok(sat.recPlanRev < sat.curPlanRev, 'recommended Saturday plan should be lower than 3300');
});

test('CoffeeAdvisor.analyze filters financial insights in managerOnly mode', () => {
  const st = buildRealisticState();
  const mgr = CoffeeAdvisor.analyze(st, { managerOnly: true, todayIso: '2026-12-10' });
  assert.equal(mgr.managerOnly, true);
  assert.equal(mgr.potentialMonthlyRub, 0);
  assert.ok(mgr.insights.every((i) => i.category === 'ops'), 'manager mode must only expose ops insights');
});

test('CoffeeAdvisor.answerQuestion answers all Russian query intents', () => {
  const st = buildRealisticState();
  const res = CoffeeAdvisor.analyze(st, { managerOnly: false, todayIso: '2026-12-10' });
  const queries = [
    'где проседаем?',
    'как увеличить выручку?',
    'что с планами на субботу?',
    'как работают бариста?',
    'какие часы пик и провалы?',
    'что по меню и чекам?',
    'что по финансам и кассе?',
    'что со складом и поломками?'
  ];
  for (const q of queries) {
    const ans = CoffeeAdvisor.answerQuestion(q, res, st);
    assert.ok(ans && ans.title && ans.summary && Array.isArray(ans.bullets), `Expected structured answer for "${q}"`);
  }
});

test('GAS computeTxAnalytics_ aggregates hourly and check buckets cleanly', () => {
  const gasCode = fs.readFileSync(path.join(ROOT, 'gas', 'Code.gs'), 'utf8');
  const start = gasCode.indexOf('function computeTxAnalytics_(ss) {');
  assert.ok(start > 0, 'computeTxAnalytics_ must exist in gas/Code.gs');
  const end = gasCode.indexOf('\nfunction getAdmin_(ss) {', start);
  const fnCode = gasCode.slice(start, end);

  const txRows = [
    ['Дата', 'Время', 'Номер чека', 'Способ оплаты', 'Сумма', 'Пользователь', 'Бариста', 'Хэш'],
    ['2026-12-08', '08:15:00', '1', 'Наличный', 15, 'u', 'Соня', 'h'],
    ['2026-12-08', '11:30:00', '2', 'Безнал', 29, 'u', 'Соня', 'h'],
    ['2026-12-08', '11:45:00', '3', 'Наличный', 45, 'u', 'Соня', 'h'],
    ['2026-12-09', '21:10:00', '4', 'Наличный', 75, 'u', 'Соня', 'h']
  ];
  const mockSs = {
    getSheetByName: (name) => name === 'Транзакции' ? {
      getLastRow: () => txRows.length,
      getDataRange: () => ({ getValues: () => txRows })
    } : null
  };
  const ctx = {
    fmtIso_: (v) => String(v || '').slice(0, 10),
    fmtTime_: (v) => String(v || ''),
    parseRubNum_: (v) => Number(v) || 0,
    swallow_: () => {}
  };
  vm.runInNewContext(fnCode, ctx);
  const out = ctx.computeTxAnalytics_(mockSs);
  assert.equal(out.totalChecks, 4);
  assert.equal(out.totalRev, 164);
  assert.equal(out.daysCount, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(out.buckets)), { lt20: 1, b20_35: 1, b36_60: 1, gt60: 1 });
  assert.equal(out.hourly['11'].c, 2);
  assert.equal(out.hourly['11'].s, 74);
});

test('Frontend wiring: dashboard.html, app-dashboard.js, sw.js include Advisor', () => {
  const html = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');
  const dash = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

  assert.match(html, /js\/ai-advisor\.js\?v=/);
  assert.match(html, /data-tab="advisor"/);
  assert.match(sw, /js\/ai-advisor\.js\?v=/);
  assert.match(dash, /if \(tab === 'advisor'\)/);
  assert.match(dash, /applyTabLayout\(root, 'advisor'\)/);
  assert.match(dash, /openPlanCalibrationModal/);
});
