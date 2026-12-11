import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const CoffeeShared = require(path.join(ROOT, 'js', 'shared-ui.js'));
const CoffeeAdvisor = require(path.join(ROOT, 'js', 'ai-advisor.js'));

function makeDataset() {
  const cash = [];
  for (let d = 1; d <= 10; d++) {
    const dt = `2026-08-${String(d).padStart(2, '0')}`;
    cash.push({
      date: dt, cash: 1550, card: 610, checks: 60,
      barista: d % 2 === 0 ? 'Лаура «Темная»' : 'Соня "Темная"',
      coffeeQty: 60, nonCoffeeQty: d % 2 === 0 ? 48 : 84,
      shifts: [{ name: d % 2 === 0 ? 'Лаура «Темная»' : 'Соня "Темная"' }]
    });
  }
  const novDec = [
    '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20',
    '2026-11-21', '2026-11-22', '2026-11-28', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'
  ];
  novDec.forEach((dt, i) => {
    const isL = i % 3 === 0;
    cash.push({
      date: dt, cash: 1850, card: 550, checks: 75,
      barista: isL ? 'Лаура «Темная»' : 'Соня "Темная"',
      coffeeQty: 75, nonCoffeeQty: isL ? 55 : 105,
      shifts: [{ name: isL ? 'Лаура «Темная»' : 'Соня "Темная"' }]
    });
  });
  return {
    rev: 100,
    today: '2026-12-10',
    cash,
    staff: [
      { name: 'Соня "Темная"', active: true },
      { name: 'Лаура «Темная»', active: true }
    ],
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
      { date: '2026-11-18', barista: 'Соня "Темная"', name: 'Капучино шт', kind: 'Кофе', price: 19, qty: 100, sum: 1900 },
      { date: '2026-12-07', barista: 'Соня "Темная"', name: 'Капучино шт', kind: 'Кофе', price: 19, qty: 140, sum: 2660 },
      { date: '2026-12-08', barista: 'Лаура «Темная»', name: 'Американо шт', kind: 'Кофе', price: 12, qty: 120, sum: 1440 },
      { date: '2026-12-08', barista: 'Соня "Темная"', name: 'Чизкейк шт', kind: 'Не-кофе', price: 40, qty: 10, sum: 400 }
    ],
    txAnalytics: {
      totalChecks: 1000, totalRev: 33000, daysCount: 15,
      hourly: { '07': { c: 2, s: 40 }, '11': { c: 180, s: 6000 }, '21': { c: 20, s: 600 } },
      buckets: { lt20: 330, b20_35: 370, b36_60: 200, gt60: 100 }
    },
    expenses: [],
    checklists: [
      { date: '2026-12-08', who: 'Соня "Темная"', isLate: false },
      { date: '2026-12-07', who: 'Лаура «Темная»', isLate: true }
    ],
    incidents: [],
    inventory: [],
    expiryItems: []
  };
}

test('0.1% precision helpers format tenths accurately and guard against division by zero', () => {
  assert.equal(CoffeeShared.pct1(1857, 2200), 84.4);
  assert.equal(CoffeeShared.pct1(10, 0), 0);
  assert.equal(CoffeeShared.pct1(NaN, 100), 0);
  assert.equal(CoffeeShared.fmtPct1(84.4), '84,4%');
  assert.equal(CoffeeShared.fmtPct1(18.6, true), '+18,6%');
  assert.equal(CoffeeShared.fmtPct1(-9.1, true), '−9,1%');
  assert.equal(CoffeeShared.fmtPct1(-0, true), '0,0%');
});

test('CoffeeAdvisor memoizes identical state and invalidates when state.rev changes', () => {
  CoffeeAdvisor.clearCache();
  const st = makeDataset();
  const a1 = CoffeeAdvisor.analyze(st, { managerOnly: false, todayIso: '2026-12-10' });
  const a2 = CoffeeAdvisor.analyze(st, { managerOnly: false, todayIso: '2026-12-10' });
  assert.strictEqual(a1, a2, 'identical state must return memoized reference');

  st.rev = 101;
  const a3 = CoffeeAdvisor.analyze(st, { managerOnly: false, todayIso: '2026-12-10' });
  assert.notStrictEqual(a1, a3, 'changed rev must invalidate cache');
});

test('CoffeeAdvisor NLU answers open-ended Russian queries across staff, dates, months, products, what-if, forecast & ABC', () => {
  CoffeeAdvisor.clearCache();
  const st = makeDataset();
  const a = CoffeeAdvisor.analyze(st, { managerOnly: false, todayIso: '2026-12-10' });

  // 1. Inflected single employee
  const qSonya = CoffeeAdvisor.answerQuestion('как работает Сони и какие её сильные стороны?', a, st);
  assert.match(qSonya.title, /Соня/i);
  assert.ok(qSonya.options.length >= 2, 'employee dossier must offer >=2 options');

  // 2. Two-employee comparison
  const qCmp = CoffeeAdvisor.answerQuestion('сравни Соню и Лауру', a, st);
  assert.match(qCmp.title, /Сравнение/i);
  assert.ok(qCmp.metrics.length >= 3);
  assert.ok(qCmp.options.length >= 2);

  // 3. Weekday staffing
  const qSat = CoffeeAdvisor.answerQuestion('кого поставить на субботу?', a, st);
  assert.match(qSat.title, /суббота/i);
  assert.ok(qSat.options.length >= 2);

  // 4. Specific date
  const qDate = CoffeeAdvisor.answerQuestion('что было 2026-12-05?', a, st);
  assert.match(qDate.title, /2026-12-05/);

  // 5. Month-vs-month comparison
  const qMonths = CoffeeAdvisor.answerQuestion('сравни август и ноябрь', a, st);
  assert.match(qMonths.title, /Август.*Ноябрь/i);
  assert.ok(qMonths.summary.includes('%'));

  // 6. Product deep dive
  const qProd = CoffeeAdvisor.answerQuestion('как продаётся капучино?', a, st);
  assert.match(qProd.title, /Капучино/i);

  // 7. What-if simulation
  const qWhatIf = CoffeeAdvisor.answerQuestion('что если поднять средний чек на 3 ₽?', a, st);
  assert.match(qWhatIf.title, /Моделирование/i);
  assert.ok(qWhatIf.options.length >= 2);

  // 8. Monthly forecast & ABC
  const qFc = CoffeeAdvisor.answerQuestion('прогноз на декабрь', a, st);
  assert.match(qFc.title, /Прогноз/i);
  const qAbc = CoffeeAdvisor.answerQuestion('ABC анализ меню', a, st);
  assert.match(qAbc.title, /ABC/i);
});

test('app-dashboard.js wires 0.1% formatting, forecast widget, and multi-option cards', () => {
  const dash = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');
  assert.match(dash, /function fmtPct1\(/);
  assert.match(dash, /data-widget-id="forecast"/);
  assert.match(dash, /adv-options-grid/);
  assert.match(dash, /adv-staff-row/);
});
