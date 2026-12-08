import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();

function loadSharedUi() {
  const code = fs.readFileSync(path.join(ROOT, 'js', 'shared-ui.js'), 'utf8');
  const sbx = {
    window: {},
    Date,
    Intl,
    Math,
    Number,
    String,
    Array,
    Object,
    RegExp,
    parseInt
  };
  sbx.window = sbx;
  sbx.globalThis = sbx;
  vm.runInNewContext(code, sbx, { filename: 'js/shared-ui.js' });
  return sbx.CoffeeShared;
}

test('v100.1.0 Static Shell: dashboard.html uses slide-out #nav-drawer, #date-filter-btn, import & planning tabs', () => {
  const html = fs.readFileSync(path.join(ROOT, 'dashboard.html'), 'utf8');

  assert.ok(html.includes('id="nav-menu-btn"'), 'Missing #nav-menu-btn trigger');
  assert.ok(html.includes('id="nav-drawer"'), 'Missing #nav-drawer aside');
  assert.ok(html.includes('id="nav-drawer-bg"'), 'Missing #nav-drawer-bg backdrop');
  assert.ok(html.includes('id="date-filter-btn"'), 'Missing #date-filter-btn trigger');
  assert.ok(html.includes('data-tab="import"'), 'Missing import tab button');
  assert.ok(html.includes('data-tab="planning"'), 'Missing planning tab button');

  const drawerStart = html.indexOf('id="nav-drawer"');
  const drawerEnd = html.indexOf('</aside>', drawerStart);
  const adminNavIdx = html.indexOf('id="admin-nav"');
  assert.ok(drawerStart >= 0 && drawerEnd > drawerStart, '#nav-drawer block must be valid');
  assert.ok(adminNavIdx > drawerStart && adminNavIdx < drawerEnd, '#admin-nav must live inside #nav-drawer');
});

test('v100.1.0 Dashboard UX: 2shifts default, clean Overview, separated Import/Planning/Sales COGS, Warehouse #wh-reco, swipe-only task delete', () => {
  const js = fs.readFileSync(path.join(ROOT, 'js', 'app-dashboard.js'), 'utf8');

  assert.ok(js.includes("let datePreset = '2shifts'"), 'Default datePreset must be 2shifts');
  assert.ok(js.includes('coffee_illy_v101_date_range'), 'Must use v101 date range storage key');
  assert.ok(!js.includes('Красные флаги отсутствуют'), 'Redundant no-red-flags phrase must be removed');
  assert.ok(!js.includes('Нажмите на столбик'), 'Redundant chart bar click hint must be removed');
  assert.ok(!js.includes('sales-csv-in'), 'CSV upload input must be removed from Sales tab');

  const importTabIdx = js.indexOf("if (tab === 'import')");
  const planningTabIdx = js.indexOf("if (tab === 'planning')");
  const financesTabIdx = js.indexOf("if (tab === 'finances')");
  const salesTabIdx = js.indexOf("if (tab === 'sales')");
  const warehouseTabIdx = js.indexOf("if (tab === 'warehouse')");

  assert.ok(importTabIdx > 0, "tab === 'import' branch must exist");
  assert.ok(planningTabIdx > 0, "tab === 'planning' branch must exist");
  assert.ok(salesTabIdx > 0 && financesTabIdx > 0 && warehouseTabIdx > 0);

  const csvImpIdx = js.indexOf('csv-imp-in');
  assert.ok(csvImpIdx > importTabIdx, 'csv-imp-in must appear only inside tab === import');

  const weekPlansIdx = js.indexOf('btn-edit-week-plans');
  assert.ok(weekPlansIdx > planningTabIdx && weekPlansIdx < importTabIdx, 'btn-edit-week-plans must be in planning branch, not finances');
  const finSlice = js.slice(financesTabIdx, planningTabIdx);
  assert.ok(!finSlice.includes('btn-edit-week-plans'), 'finances branch must not contain btn-edit-week-plans');

  assert.ok(js.includes('id="wh-reco"'), 'Warehouse must include #wh-reco recommendations card');

  const tasksModalStart = js.indexOf('function openTasksModal(blk)');
  const tasksModalEnd = js.indexOf('function openBatchTasksModal(blk)');
  assert.ok(tasksModalStart > 0 && tasksModalEnd > tasksModalStart);
  const tasksModalBody = js.slice(tasksModalStart, tasksModalEnd);
  assert.ok(!tasksModalBody.includes('data-dt='), 'openTasksModal must not render inline delete button data-dt=');
  assert.ok(js.includes('function bindSwipeLongPressDelete('), 'bindSwipeLongPressDelete helper must exist');
  assert.ok(js.includes('dockHasVisible'), 'render() must collapse #dash-sticky-dock when no child bars are visible');
  assert.ok(js.includes("row.setAttribute('draggable', 'false')") && js.includes("row.setAttribute('draggable', 'true')"), 'bindSwipeLongPressDelete must toggle draggable during swipe');

  const salesSlice = js.slice(salesTabIdx, warehouseTabIdx);
  assert.ok(
    salesSlice.includes('Себестоимость') && salesSlice.includes('Фудкост') && salesSlice.includes('Валовая маржа'),
    'Sales KPIs must show Себестоимость, Фудкост, Валовая маржа'
  );

  const mgrMatch = js.match(/const managerHiddenTabs = \[([^\]]+)\]/);
  assert.ok(mgrMatch && mgrMatch[1].includes("'import'") && mgrMatch[1].includes("'planning'"), 'managerHiddenTabs must hide import and planning');
});

test('v100.1.0 Shared Helpers Unit Tests: lastClosedShiftsRange and salesCogs', () => {
  const shared = loadSharedUi();
  assert.equal(typeof shared.lastClosedShiftsRange, 'function');
  assert.equal(typeof shared.salesCogs, 'function');

  // Normal list with duplicates & future date ignored
  const res1 = shared.lastClosedShiftsRange(
    [
      { date: '2026-12-15' }, // future relative to todayIso 2026-12-08 -> ignored
      { date: '2026-12-08' },
      { date: '2026-12-06' },
      { date: '2026-12-06' },
      { date: '2026-12-01' }
    ],
    '2026-12-08',
    2
  );
  assert.deepEqual({ ...res1 }, { from: '2026-12-06', to: '2026-12-08', count: 2 });

  // Empty list -> fallback [today-2, today-1], count 0
  const resEmpty = shared.lastClosedShiftsRange([], '2026-12-08', 2);
  assert.deepEqual({ ...resEmpty }, { from: '2026-12-06', to: '2026-12-07', count: 0 });

  // Sales COGS calculation
  const cogsRes = shared.salesCogs(
    [{ name: 'Капучино', qty: 2 }, { name: 'X', qty: 1 }],
    { 'капучино': 20 }
  );
  assert.deepEqual({ ...cogsRes }, { cogs: 40, matchedQty: 2, totalQty: 3 });
});
