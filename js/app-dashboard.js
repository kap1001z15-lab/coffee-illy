const LIVE_SNAPSHOT = {"location":"ILLY","plan":2200,"minAvgCheck":35,"planChecks":75,"staff":[],"blocks":[],"tasks":[],"cash":[],"expenses":[],"checklists":[],"incidents":[],"plans":[{"day":"Пн","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Вт","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Ср","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Чт","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Пт","rev":2500,"avg":35,"checks":80,"roster":""},{"day":"Сб","rev":2800,"avg":35,"checks":85,"roster":""},{"day":"Вс","rev":2400,"avg":35,"checks":75,"roster":""}],"goodDeeds":[],"ttk":[],"audits":[],"salesLog":[],"inventory":[],"inventoryMoves":[],"expiryItems":[]};
const STORE_KEY = 'coffee_illy_v90_live_state';
const THEME_KEY = 'coffee_illy_v90_theme';
function formatLocalISO(dt) {
  if (window.CoffeeShared && window.CoffeeShared.formatLocalISO) return window.CoffeeShared.formatLocalISO(dt);
  const d = dt ? new Date(dt) : new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function getTodayISO() { return (window.CoffeeCloudV93 && window.CoffeeCloudV93.localISO ? window.CoffeeCloudV93.localISO() : formatLocalISO(new Date())); }
const TIME_OPTIONS = ['06:00','06:30','07:00','07:30','08:00','08:30','09:00','09:30','10:00','10:23','10:30','10:34','11:00','11:30','12:00','12:30','13:00','14:00','15:00','16:00','17:00','18:00','18:30','19:00','20:00','21:00','21:30','22:00','22:30','23:00','23:30','23:59'];
const PLAN_OPTS = [1500,1800,2000,2200,2500,3000,3500,4000,5000];
const CHECKS_OPTS = [30,40,50,60,70,75,80,90,100,120];
const AVG_OPTS = [25,28,30,32,35,38,40,45,50];
const WO_OPTS = [5,10,15,20,25,30];
const SHIFT_HOURS = ['07:30–22:30','08:00–20:00','08:00–16:00','14:00–22:30','2 смены','2 смены, пик','Выходной'];
const VOL_OPTS = ['60 мл (S)','150 мл (S)','200 мл (M)','250 мл (M)','350 мл (L)','400 мл (XL)'];
const CAT_OPTS = ['Классика','Авторские','Холодные','Чай и не-кофе','Выпечка'];
const EXP_CATS = ['Закупка продуктов','Зарплата','Аренда','Коммунальные','Реклама','Ремонт и оборудование','Прочее'];
const OWNERS = ['Администратор','Бариста','Техник','Управляющий'];
const EQUIP_ZONES = ['Кофемашина','Кофемолка','Холодильник','Термопот','Витрина','Зона гостя','Санузел','Касса / Терминал','Другое'];

function freshState() {
  const s = JSON.parse(JSON.stringify(LIVE_SNAPSHOT));
  s.rev = 1; s.woNorm = 15; s.initCounter = 600; s.photoAll = false; s.simTime = (window.CoffeeCloudV93 ? window.CoffeeCloudV93.localHHMM() : '13:25');
  s.extensions = {};
  s.staff = s.staff.map(st => Object.assign({}, st, {
    pinIsDefault: !!st.pinIsDefault,
    tgId: ''
  }));
  s.liveProgress = {}; s.staffPresence = {}; s.tgChat = ''; s.webappUrl = ''; s.tgConfiguredOnServer = false; s.autopilotEnabled = false; s.lastSyncAt = ''; s.lastRttMs = 0;
  s.foodCostMeta = { itemPrices: {}, ttkRecipes: {} }; s.inventoryAudits = []; s.shops = [{ id: 'illy_main', name: 'ILLY', address: '', active: true }]; s.lastBackup = null; s.sessionRole = 'admin'; s.sessionName = 'Администратор';
  s.auditLog = [{ time: '13:20', actor: 'Система', rev: 1, text: 'Система ILLY ERP v101.2.2 готова к работе.' }];
  return s;
}
function loadSharedState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) { const parsed = JSON.parse(raw); if (parsed && parsed.blocks) return parsed; }
  } catch(_) {}
  const s = freshState();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch(_) {}
  return s;
}
const syncCh = (typeof BroadcastChannel !== 'undefined') ? new BroadcastChannel('coffee_illy_v90_sync') : null;
function saveSharedState(st, actor, desc) {
  st.rev = (Number(st.rev) || 0) + 1;
  if (desc) {
    st.auditLog = st.auditLog || [];
    st.auditLog.unshift({ date: getTodayISO(), time: (window.CoffeeCloudV93 ? window.CoffeeCloudV93.localHHMM() : (st.simTime || '13:25')), actor: actor || 'Система', rev: st.rev, text: desc });
    if (st.auditLog.length > 50) st.auditLog.pop();
  }
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(st));
  } catch (qErr) {
    try {
      const slim = Object.assign({}, st, {
        salesLog: Array.isArray(st.salesLog) ? st.salesLog.slice(0, 600) : [],
        txAnalytics: st.txAnalytics || null,
        auditLog: Array.isArray(st.auditLog) ? st.auditLog.slice(0, 30) : [],
        inventoryMoves: Array.isArray(st.inventoryMoves) ? st.inventoryMoves.slice(0, 150) : []
      });
      localStorage.setItem(STORE_KEY, JSON.stringify(slim));
    } catch (_) {}
  }
  if (syncCh) try { syncCh.postMessage({ type: 'state', rev: st.rev, ts: Date.now() }); } catch(_) {}
  if (window.CoffeeCloudV93 && desc) window.CoffeeCloudV93.dispatchStateChange(st, actor, desc);
}
function fmtRub(n) { return (window.CoffeeShared && window.CoffeeShared.fmtRub) ? window.CoffeeShared.fmtRub(n) : ((Number(n) || 0).toLocaleString('ru-RU') + ' ₽'); }
function pct1(num, denom) {
  if (window.CoffeeShared && typeof window.CoffeeShared.pct1 === 'function') return window.CoffeeShared.pct1(num, denom);
  const a = Number(num), b = Number(denom);
  return (Number.isFinite(a) && Number.isFinite(b) && b > 0) ? (Math.round((a / b) * 1000) / 10) : 0;
}
function fmtPct1(val, showSign) {
  if (window.CoffeeShared && typeof window.CoffeeShared.fmtPct1 === 'function') return window.CoffeeShared.fmtPct1(val, showSign);
  let n = Number(val);
  n = Number.isFinite(n) ? (Math.round(n * 10) / 10) : 0;
  if (Object.is(n, -0)) n = 0;
  const sign = n < 0 ? '−' : (showSign && n > 0 ? '+' : '');
  return sign + Math.abs(n).toFixed(1).replace('.', ',') + '%';
}
function esc(s) { return (window.CoffeeShared && window.CoffeeShared.esc) ? window.CoffeeShared.esc(s) : String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function toMin(hhmm) { return (window.CoffeeShared && window.CoffeeShared.toMin) ? window.CoffeeShared.toMin(hhmm) : 0; }
function optList(arr, sel, fn) {
  if (window.CoffeeShared && window.CoffeeShared.optList) return window.CoffeeShared.optList(arr, sel, fn);
  const v = arr.slice();
  if (sel != null && sel !== '' && !v.some(x => String(x) === String(sel))) v.unshift(sel);
  return v.map(x => `<option value="${esc(x)}" ${String(x)===String(sel)?'selected':''}>${esc(fn ? fn(x) : x)}</option>`).join('');
}
let _tTimer = null;
function showToast(msg, opt) {
  if (window.CoffeeHaptic) {
    var _sm = String(msg || '');
    if (/Неверный|Ошибка|ошибка|⚠|Недоступ|истек/i.test(_sm)) window.CoffeeHaptic.error();
    else if (/✓|Сохранено|завершён|активна/i.test(_sm)) window.CoffeeHaptic.success();
  }
  if (/Неверный PIN|PIN_INVALID/i.test(String(msg || ''))) {
    var _pe = document.querySelector('.pin-dots, #ap-in');
    if (_pe) { _pe.classList.remove('pin-shake'); void _pe.offsetWidth; _pe.classList.add('pin-shake'); }
  }
  if (window.CoffeeShared && window.CoffeeShared.showToast) { window.CoffeeShared.showToast(msg, opt || '', 2800); return; }
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(_tTimer); _tTimer = setTimeout(() => el.classList.remove('show'), 2800);
}
function initTheme(btnId) {
  if (window.CoffeeShared && window.CoffeeShared.initTheme) return window.CoffeeShared.initTheme(btnId, THEME_KEY);
}

(function() {
  let state = loadSharedState();
  let tab = 'overview';
  let importKind = 'sales';
  let dateFilterOpen = false;
  const TAB_META = {
    overview: { ico: '📊', label: 'Обзор' },
    advisor: { ico: '🧠', label: 'Советник' },
    sales: { ico: '📈', label: 'Продажи' },
    finances: { ico: '💰', label: 'Финансы' },
    planning: { ico: '📅', label: 'Смены и планы' },
    warehouse: { ico: '📦', label: 'Склад' },
    checklists: { ico: '✅', label: 'Чек-листы' },
    incidents: { ico: '🔧', label: 'Поломки' },
    team: { ico: '👥', label: 'Команда и ТТК' },
    import: { ico: '📥', label: 'Импорт / экспорт' },
    settings: { ico: '⚙️', label: 'Управление' }
  };
  function isIncidentResolved(inc) {
    return /реш|закр|resolved|closed/i.test(String((inc && inc.status) || ''));
  }

  // === v101.2.2 Per-Window Dashboard Interface Configurator ===
  const LAYOUT_STORE_KEY = 'coffee_illy_v107_dash_layout';
  const ALL_NAV_TABS = ['overview', 'advisor', 'sales', 'finances', 'planning', 'warehouse', 'checklists', 'incidents', 'team', 'import', 'settings'];
  const DASH_WIDGET_DEFS = {
    overview: [
      { id: 'brief', title: '⚡ Сводка и флаги' },
      { id: 'advisor', title: '🧠 Советник владельца' },
      { id: 'mgr_bar', title: '👤 Панель управляющего' },
      { id: 'kpi', title: '📌 Ключевые KPI' },
      { id: 'chart', title: '📈 Динамика выручки' },
      { id: 'pos_diff', title: '⚖️ POS vs Касса' },
      { id: 'team_shift', title: '👥 Команда на смене' }
    ],
    advisor: [
      { id: 'health', title: '🧠 Индекс здоровья и потенциал' },
      { id: 'ask', title: '💬 Спросить Советника' },
      { id: 'forecast', title: '📈 Прогноз месяца и ABC-меню' },
      { id: 'actions', title: '🎯 Приоритетные рекомендации' },
      { id: 'weekday_matrix', title: '📅 Матрица планов (Пн–Вс)' },
      { id: 'hourly_profile', title: '🕒 Почасовой профиль трафика' },
      { id: 'team_bench', title: '👥 Сравнение бариста' }
    ],
    sales: [
      { id: 'kpi', title: '📌 KPI продаж и COGS' },
      { id: 'top', title: '🏆 Топ продаж по номенклатуре' },
      { id: 'journal', title: '📒 Журнал продаж по дням' }
    ],
    finances: [
      { id: 'kpi', title: '📌 Финансовые KPI' },
      { id: 'cash_shifts', title: '💵 Кассовые смены' },
      { id: 'expenses', title: '💸 Расходы' }
    ],
    planning: [
      { id: 'today_live', title: '⚡ Смена и назначения на СЕГОДНЯ' },
      { id: 'kpi', title: '🎯 KPI плана недели' },
      { id: 'week_plans', title: '📅 График и планы (Пн–Вс)' },
      { id: 'checklist_assign', title: '✅ Назначение чек-листов' }
    ],
    warehouse: [
      { id: 'kpi', title: '📌 KPI склада' },
      { id: 'reco', title: '🧭 Что проверить' },
      { id: 'items', title: '📦 Товары и остатки' },
      { id: 'moves', title: '🔄 Движения склада', defaultHalf: true },
      { id: 'expiry', title: '⏳ Сроки годности', defaultHalf: true },
      { id: 'audits', title: '📋 История инвентаризаций' }
    ],
    checklists: [
      { id: 'blocks', title: '✅ Блоки чек-листов' },
      { id: 'history', title: '📜 История прохождения' }
    ],
    incidents: [
      { id: 'summary', title: '📌 Сводка по поломкам' },
      { id: 'list', title: '🔧 Список поломок' }
    ],
    team: [
      { id: 'payroll', title: '💸 Табель и расчёт зарплаты' },
      { id: 'staff', title: '👥 Сотрудники, PIN и Telegram' },
      { id: 'ttk', title: '☕ Техкарты ILLY' }
    ],
    import: [
      { id: 'import_csv', title: '📥 Импорт POS (CSV)' },
      { id: 'export_report', title: '📤 Экспорт и бэкап' }
    ],
    settings: [
      { id: 'kpi', title: '📌 Сводка дисциплины' },
      { id: 'shop_params', title: '🏪 Параметры кофейни' },
      { id: 'telegram', title: '🤖 Telegram-бот и уведомления' },
      { id: 'shops', title: '🌐 Точки сети' },
      { id: 'backup', title: '🗄️ Архивация и бэкап' },
      { id: 'audit', title: '📜 Журнал аудита' }
    ]
  };
  function createDefaultDashLayout() {
    const tabs = {};
    ALL_NAV_TABS.forEach(t => {
      const defs = DASH_WIDGET_DEFS[t] || [];
      tabs[t] = {
        order: defs.map(d => d.id),
        hidden: [],
        collapsed: [],
        half: defs.filter(d => d.defaultHalf).map(d => d.id)
      };
    });
    return { tabs, navOrder: ALL_NAV_TABS.slice(), navHidden: [], updatedAt: 0 };
  }
  function normalizeDashLayout(raw) {
    const def = createDefaultDashLayout();
    if (!raw || typeof raw !== 'object') return def;
    const out = { tabs: {}, navOrder: [], navHidden: [], updatedAt: Number(raw.updatedAt) || 0 };
    const rawNavOrder = Array.isArray(raw.navOrder) ? raw.navOrder.filter(t => ALL_NAV_TABS.includes(t)) : [];
    ALL_NAV_TABS.forEach(t => {
      if (!rawNavOrder.includes(t)) {
        if (t === 'advisor') {
          const ovIdx = rawNavOrder.indexOf('overview');
          rawNavOrder.splice(ovIdx >= 0 ? ovIdx + 1 : 0, 0, t);
        } else {
          rawNavOrder.push(t);
        }
      }
    });
    out.navOrder = rawNavOrder;
    out.navHidden = Array.isArray(raw.navHidden) ? raw.navHidden.filter(t => ALL_NAV_TABS.includes(t) && t !== 'settings') : [];
    ALL_NAV_TABS.forEach(t => {
      const dTab = def.tabs[t];
      const rTab = (raw.tabs && raw.tabs[t] && typeof raw.tabs[t] === 'object') ? raw.tabs[t] : {};
      const defs = (DASH_WIDGET_DEFS[t] || []).map(x => x.id);
      const order = Array.isArray(rTab.order) ? rTab.order.filter(id => defs.includes(id)) : [];
      defs.forEach(id => {
        if (!order.includes(id)) {
          if (t === 'overview' && id === 'advisor_pulse') {
            const brIdx = order.indexOf('brief');
            order.splice(brIdx >= 0 ? brIdx + 1 : 0, 0, id);
          } else {
            order.push(id);
          }
        }
      });
      out.tabs[t] = {
        order,
        hidden: Array.isArray(rTab.hidden) ? rTab.hidden.filter(id => defs.includes(id)) : [],
        collapsed: Array.isArray(rTab.collapsed) ? rTab.collapsed.filter(id => defs.includes(id)) : [],
        half: Array.isArray(rTab.half) ? rTab.half.filter(id => defs.includes(id)) : dTab.half.slice()
      };
    });
    return out;
  }
  let dashLayout = createDefaultDashLayout();
  try {
    const savedLay = JSON.parse(localStorage.getItem(LAYOUT_STORE_KEY) || 'null');
    if (savedLay) dashLayout = normalizeDashLayout(savedLay);
  } catch (_) {}
  let layoutEditMode = false;
  let _layoutSyncTimer = null;
  function getTabLayout(tabId) {
    if (!dashLayout.tabs[tabId]) dashLayout = normalizeDashLayout(dashLayout);
    return dashLayout.tabs[tabId] || { order: [], hidden: [], collapsed: [], half: [] };
  }
  function saveDashLayout(syncCloud) {
    dashLayout.updatedAt = Date.now();
    try { localStorage.setItem(LAYOUT_STORE_KEY, JSON.stringify(dashLayout)); } catch (_) {}
    if (syncCloud !== false && adminUnlocked && window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.saveDashboardLayout === 'function') {
      clearTimeout(_layoutSyncTimer);
      _layoutSyncTimer = setTimeout(() => {
        window.CoffeeCloudV93.saveDashboardLayout(dashLayout).catch(() => {});
      }, 500);
    }
  }
  function applyNavLayout() {
    const nav = document.getElementById('admin-nav');
    if (!nav) return;
    const btns = Array.from(nav.querySelectorAll('button[data-tab]'));
    const byTab = new Map();
    btns.forEach(b => byTab.set(b.dataset.tab, b));
    const order = Array.isArray(dashLayout.navOrder) ? dashLayout.navOrder : ALL_NAV_TABS;
    order.forEach(t => {
      const btn = byTab.get(t);
      if (btn) nav.appendChild(btn);
    });
    const navHidden = Array.isArray(dashLayout.navHidden) ? dashLayout.navHidden : [];
    const isMgr = state.sessionRole === 'manager';
    const mgrHidden = ['sales', 'finances', 'settings', 'import', 'planning'];
    btns.forEach(b => {
      const t = b.dataset.tab;
      const hiddenByMgr = isMgr && mgrHidden.includes(t);
      const hiddenByUser = t !== 'settings' && t !== tab && navHidden.includes(t);
      b.style.display = (hiddenByMgr || hiddenByUser) ? 'none' : '';
      b.classList.toggle('active', t === tab);
    });
  }
  function renderWithScrollPreserve() {
    const y = typeof window !== 'undefined' ? window.scrollY : 0;
    render();
    if (typeof window !== 'undefined' && y > 0) {
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
  }
  function applyTabLayout(rootEl, tabId) {
    if (!rootEl) return;
    const tl = getTabLayout(tabId);
    const defs = DASH_WIDGET_DEFS[tabId] || [];
    const defTitleMap = {};
    defs.forEach(d => { defTitleMap[d.id] = d.title; });
    const nodes = Array.from(rootEl.children).filter(el => el && el.dataset && el.dataset.widgetId);
    if (!nodes.length) {
      rootEl.classList.remove('dash-bento-canvas', 'is-layout-editing');
      return;
    }
    rootEl.classList.add('dash-bento-canvas');
    rootEl.classList.toggle('is-layout-editing', !!layoutEditMode);
    const nodeMap = new Map();
    nodes.forEach(el => nodeMap.set(el.dataset.widgetId, el));
    const orderedIds = tl.order.filter(id => nodeMap.has(id));
    nodes.forEach(el => { if (!orderedIds.includes(el.dataset.widgetId)) orderedIds.push(el.dataset.widgetId); });
    tl.order = orderedIds.slice();
    orderedIds.forEach(id => {
      const el = nodeMap.get(id);
      if (el) rootEl.appendChild(el);
    });

    const visibleIds = orderedIds.filter(id => !tl.hidden.includes(id));
    const hiddenIds = orderedIds.filter(id => tl.hidden.includes(id));

    if (layoutEditMode) {
      const meta = TAB_META[tabId] || { ico: '📊', label: tabId };
      const bar = document.createElement('div');
      bar.id = 'dash-layout-bar';
      bar.className = 'dash-layout-bar';
      bar.innerHTML = `
        <div class="dash-layout-bar-top">
          <span class="dash-layout-bar-title">🎛 Настройка: ${meta.ico} ${esc(meta.label)}</span>
          <div class="dash-layout-bar-actions">
            <button type="button" class="chip-btn" id="dlb-all">📋 Все окна и меню</button>
            <button type="button" class="chip-btn" id="dlb-reset">↺ Сброс окна</button>
            <button type="button" class="chip-btn accent" id="dlb-done">✓ Готово</button>
          </div>
        </div>
        ${hiddenIds.length ? `<div class="dash-layout-restore"><span>Скрытые блоки:</span>${hiddenIds.map(hid => `<button type="button" class="chip-btn" data-w-show="${esc(hid)}">+ 👁 ${esc((nodeMap.get(hid)?.dataset.widgetTitle) || defTitleMap[hid] || hid)}</button>`).join('')}</div>` : ''}`;
      rootEl.insertBefore(bar, rootEl.firstChild);
      const dlbAll = document.getElementById('dlb-all');
      if (dlbAll) dlbAll.onclick = () => openLayoutConfiguratorModal(tabId);
      const dlbReset = document.getElementById('dlb-reset');
      if (dlbReset) dlbReset.onclick = () => {
        const d = createDefaultDashLayout().tabs[tabId];
        dashLayout.tabs[tabId] = d;
        saveDashLayout();
        showToast('↺ Вид окна сброшен');
        renderWithScrollPreserve();
      };
      const dlbDone = document.getElementById('dlb-done');
      if (dlbDone) dlbDone.onclick = () => { layoutEditMode = false; renderWithScrollPreserve(); };
      bar.querySelectorAll('[data-w-show]').forEach(b => b.onclick = () => {
        const wid = b.dataset.wShow;
        tl.hidden = tl.hidden.filter(x => x !== wid);
        saveDashLayout();
        renderWithScrollPreserve();
      });
    }

    orderedIds.forEach(id => {
      const el = nodeMap.get(id);
      if (!el) return;
      const isHidden = tl.hidden.includes(id);
      const isCollapsed = tl.collapsed.includes(id);
      const isHalf = tl.half.includes(id);
      const title = el.dataset.widgetTitle || defTitleMap[id] || id;
      el.classList.add('dash-widget');
      el.classList.toggle('dash-widget-hidden', isHidden);
      el.classList.toggle('dash-widget-collapsed', isCollapsed);
      el.classList.toggle('dash-widget-half', isHalf);
      el.setAttribute('draggable', (layoutEditMode && !isHidden) ? 'true' : 'false');

      if (layoutEditMode && !isHidden) {
        const visIdx = visibleIds.indexOf(id);
        const wBar = document.createElement('div');
        wBar.className = 'dash-w-bar';
        wBar.innerHTML = `
          <div class="dash-w-bar-left">
            <span class="drag-handle dash-w-drag" title="Перетащите блок">⠿</span>
            <span class="dash-w-name">${esc(title)}</span>
          </div>
          <div class="dash-w-bar-btns">
            <button type="button" class="chip-btn" data-w-up="${esc(id)}" ${visIdx <= 0 ? 'disabled' : ''} title="Выше">⬆️</button>
            <button type="button" class="chip-btn" data-w-dn="${esc(id)}" ${visIdx === visibleIds.length - 1 ? 'disabled' : ''} title="Ниже">⬇️</button>
            <button type="button" class="chip-btn dash-w-size ${isHalf ? 'accent' : ''}" data-w-size="${esc(id)}" title="Ширина блока на широком экране">${isHalf ? '◫ ½' : '▬ 100%'}</button>
            <button type="button" class="chip-btn" data-w-col="${esc(id)}" title="${isCollapsed ? 'Развернуть' : 'Свернуть'}">${isCollapsed ? '▸' : '▾'}</button>
            <button type="button" class="chip-btn bad" data-w-hide="${esc(id)}" title="Скрыть блок">👁</button>
          </div>`;
        el.insertBefore(wBar, el.firstChild);
      }

      if (isCollapsed && !isHidden) {
        const colBar = document.createElement('div');
        colBar.className = 'dash-w-collapsed-bar';
        colBar.innerHTML = `<span class="dash-w-col-title">${esc(title)}</span><button type="button" class="chip-btn" data-w-expand="${esc(id)}">▸ Развернуть</button>`;
        el.insertBefore(colBar, el.firstChild);
        const expBtn = colBar.querySelector('[data-w-expand]');
        if (expBtn) expBtn.onclick = (e) => {
          e.stopPropagation();
          tl.collapsed = tl.collapsed.filter(x => x !== id);
          saveDashLayout();
          renderWithScrollPreserve();
        };
        colBar.onclick = () => {
          tl.collapsed = tl.collapsed.filter(x => x !== id);
          saveDashLayout();
          renderWithScrollPreserve();
        };
      }
    });

    if (layoutEditMode) {
      const moveVisibleWidget = (wid, delta) => {
        const curVis = tl.order.filter(id => nodeMap.has(id) && !tl.hidden.includes(id));
        const pos = curVis.indexOf(wid);
        const toPos = pos + delta;
        if (pos < 0 || toPos < 0 || toPos >= curVis.length) return;
        const targetId = curVis[toPos];
        const iA = tl.order.indexOf(wid);
        const iB = tl.order.indexOf(targetId);
        if (iA >= 0 && iB >= 0) {
          const tmp = tl.order[iA];
          tl.order[iA] = tl.order[iB];
          tl.order[iB] = tmp;
          saveDashLayout();
          renderWithScrollPreserve();
        }
      };
      rootEl.querySelectorAll('[data-w-up]').forEach(b => b.onclick = () => moveVisibleWidget(b.dataset.wUp, -1));
      rootEl.querySelectorAll('[data-w-dn]').forEach(b => b.onclick = () => moveVisibleWidget(b.dataset.wDn, 1));
      rootEl.querySelectorAll('[data-w-size]').forEach(b => b.onclick = () => {
        const wid = b.dataset.wSize;
        if (tl.half.includes(wid)) tl.half = tl.half.filter(x => x !== wid);
        else tl.half.push(wid);
        saveDashLayout();
        renderWithScrollPreserve();
      });
      rootEl.querySelectorAll('[data-w-col]').forEach(b => b.onclick = () => {
        const wid = b.dataset.wCol;
        if (tl.collapsed.includes(wid)) tl.collapsed = tl.collapsed.filter(x => x !== wid);
        else tl.collapsed.push(wid);
        saveDashLayout();
        renderWithScrollPreserve();
      });
      rootEl.querySelectorAll('[data-w-hide]').forEach(b => b.onclick = () => {
        const wid = b.dataset.wHide;
        if (visibleIds.length <= 1) { showToast('В окне должен остаться хотя бы 1 блок'); return; }
        if (!tl.hidden.includes(wid)) tl.hidden.push(wid);
        saveDashLayout();
        renderWithScrollPreserve();
        const defItem = (DASH_WIDGET_DEFS[tabId] || []).find(x => x.id === wid);
        const wLabel = defItem ? defItem.title : wid;
        showToast('Скрыт блок «' + wLabel + '»', {
          actionLabel: 'Отменить',
          onAction: () => {
            tl.hidden = tl.hidden.filter(x => x !== wid);
            saveDashLayout();
            renderWithScrollPreserve();
            showToast('↩ Блок восстановлен');
          }
        });
      });
      bindDragSort(rootEl, '.dash-widget:not(.dash-widget-hidden)', 'widgetId', (fromId, toId) => {
        const fIdx = tl.order.indexOf(fromId);
        const tIdx = tl.order.indexOf(toId);
        if (fIdx < 0 || tIdx < 0 || fIdx === tIdx) return;
        const [moved] = tl.order.splice(fIdx, 1);
        tl.order.splice(tIdx, 0, moved);
        saveDashLayout();
        showToast('✓ Порядок блоков сохранён');
        renderWithScrollPreserve();
      });
    }
  }
  function openLayoutConfiguratorModal(initialSection) {
    let curSec = initialSection || tab || 'overview';
    const renderCfgModal = () => {
      const secBtns = [`<button type="button" class="date-pill ${curSec==='__nav__'?'active':''}" data-cfg-sec="__nav__">🧭 Меню разделов</button>`]
        .concat(ALL_NAV_TABS.map(t => {
          const m = TAB_META[t] || { ico: '📊', label: t };
          return `<button type="button" class="date-pill ${curSec===t?'active':''}" data-cfg-sec="${t}">${m.ico} ${esc(m.label)}</button>`;
        })).join('');
      let bodyHtml = '';
      if (curSec === '__nav__') {
        const order = dashLayout.navOrder.slice();
        bodyHtml = `
          <div style="font-size:12px;color:var(--muted);margin-bottom:8px;">Перетащите разделы за ⠿, чтобы изменить порядок меню, или скройте ненужные вкладки.</div>
          <div class="stack" id="cfg-nav-list" style="max-height:48vh;overflow-y:auto;margin-bottom:12px;">
            ${order.map((t, idx) => {
              const m = TAB_META[t] || { ico: '📊', label: t };
              const isLocked = t === 'settings';
              const isVis = isLocked || !dashLayout.navHidden.includes(t);
              return `<div class="card-soft" draggable="true" data-cfg-nav="${t}" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
                  <span class="drag-handle">⠿</span>
                  <label style="display:flex;align-items:center;gap:6px;cursor:${isLocked?'default':'pointer'};font-weight:700;font-size:13.5px;">
                    <input type="checkbox" class="cfg-nav-vis" data-t="${t}" ${isVis?'checked':''} ${isLocked?'disabled':''} style="width:auto;">
                    ${m.ico} ${esc(m.label)}
                  </label>
                </div>
                <div style="display:flex;gap:4px;">
                  <button type="button" class="chip-btn" data-nav-mv="${t}" data-d="-1" ${idx===0?'disabled':''} style="padding:4px 7px;">⬆️</button>
                  <button type="button" class="chip-btn" data-nav-mv="${t}" data-d="1" ${idx===order.length-1?'disabled':''} style="padding:4px 7px;">⬇️</button>
                </div>
              </div>`;
            }).join('')}
          </div>`;
      } else {
        const tl = getTabLayout(curSec);
        const defs = DASH_WIDGET_DEFS[curSec] || [];
        const defMap = {};
        defs.forEach(d => { defMap[d.id] = d.title; });
        const order = tl.order.slice();
        bodyHtml = `
          <div style="font-size:12px;color:var(--muted);margin-bottom:8px;">Перетаскивайте блоки за ⠿, скрывайте лишние, сворачивайте или ставьте ½ ширины на ПК.</div>
          <div class="stack" id="cfg-w-list" style="max-height:48vh;overflow-y:auto;margin-bottom:12px;">
            ${order.map((wid, idx) => {
              const isVis = !tl.hidden.includes(wid);
              const isHalf = tl.half.includes(wid);
              const isCol = tl.collapsed.includes(wid);
              return `<div class="card-soft" draggable="true" data-cfg-w="${esc(wid)}" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
                  <span class="drag-handle">⠿</span>
                  <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:700;font-size:13px;min-width:0;">
                    <input type="checkbox" class="cfg-w-vis" data-w="${esc(wid)}" ${isVis?'checked':''} style="width:auto;">
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(defMap[wid] || wid)}</span>
                  </label>
                </div>
                <div style="display:flex;gap:4px;flex-shrink:0;">
                  <button type="button" class="chip-btn" data-w-mv="${esc(wid)}" data-d="-1" ${idx===0?'disabled':''} style="padding:4px 7px;">⬆️</button>
                  <button type="button" class="chip-btn" data-w-mv="${esc(wid)}" data-d="1" ${idx===order.length-1?'disabled':''} style="padding:4px 7px;">⬇️</button>
                  <button type="button" class="chip-btn dash-w-size ${isHalf?'accent':''}" data-w-sz="${esc(wid)}" style="padding:4px 7px;">${isHalf?'◫ ½':'▬ 100%'}</button>
                  <button type="button" class="chip-btn ${isCol?'accent':''}" data-w-cl="${esc(wid)}" style="padding:4px 7px;" title="Свернуть/развернуть">${isCol?'▸':'▾'}</button>
                </div>
              </div>`;
            }).join('')}
          </div>`;
      }
      openModal('🎛 Конфигуратор интерфейса дашборда', `
        <div class="date-pills" style="margin-bottom:10px;flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px;">${secBtns}</div>
        ${bodyHtml}
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="chip-btn" id="cfg-reset-cur">↺ Сбросить ${curSec==='__nav__'?'меню':'окно'}</button>
          <button type="button" class="chip-btn bad" id="cfg-reset-all">↺ Сбросить всё</button>
          <button type="button" class="btn-lg primary" id="cfg-close" style="flex:1;">✓ Применить</button>
        </div>
      `);
      document.querySelectorAll('[data-cfg-sec]').forEach(b => b.onclick = () => { curSec = b.dataset.cfgSec; renderCfgModal(); });
      document.getElementById('cfg-close').onclick = () => { closeModal(); renderWithScrollPreserve(); };
      document.getElementById('cfg-reset-cur').onclick = () => {
        const def = createDefaultDashLayout();
        if (curSec === '__nav__') { dashLayout.navOrder = def.navOrder; dashLayout.navHidden = []; }
        else dashLayout.tabs[curSec] = def.tabs[curSec];
        saveDashLayout(); renderCfgModal(); renderWithScrollPreserve();
      };
      document.getElementById('cfg-reset-all').onclick = () => {
        dashLayout = createDefaultDashLayout();
        saveDashLayout(); renderCfgModal(); renderWithScrollPreserve();
        showToast('↺ Весь интерфейс дашборда сброшен');
      };
      if (curSec === '__nav__') {
        const nl = document.getElementById('cfg-nav-list');
        if (nl) bindDragSort(nl, '[data-cfg-nav]', 'cfgNav', (fromT, toT) => {
          const fi = dashLayout.navOrder.indexOf(fromT), ti = dashLayout.navOrder.indexOf(toT);
          if (fi < 0 || ti < 0) return;
          const [mv] = dashLayout.navOrder.splice(fi, 1); dashLayout.navOrder.splice(ti, 0, mv);
          saveDashLayout(); renderCfgModal(); applyNavLayout();
        });
        document.querySelectorAll('.cfg-nav-vis').forEach(cb => cb.onchange = () => {
          const t = cb.dataset.t;
          if (cb.checked) dashLayout.navHidden = dashLayout.navHidden.filter(x => x !== t);
          else if (!dashLayout.navHidden.includes(t)) dashLayout.navHidden.push(t);
          saveDashLayout(); applyNavLayout();
        });
        document.querySelectorAll('[data-nav-mv]').forEach(b => b.onclick = () => {
          const t = b.dataset.navMv, d = Number(b.dataset.d);
          const i = dashLayout.navOrder.indexOf(t), ni = i + d;
          if (i < 0 || ni < 0 || ni >= dashLayout.navOrder.length) return;
          const tmp = dashLayout.navOrder[i]; dashLayout.navOrder[i] = dashLayout.navOrder[ni]; dashLayout.navOrder[ni] = tmp;
          saveDashLayout(); renderCfgModal(); applyNavLayout();
        });
      } else {
        const tl = getTabLayout(curSec);
        const wl = document.getElementById('cfg-w-list');
        if (wl) bindDragSort(wl, '[data-cfg-w]', 'cfgW', (fromW, toW) => {
          const fi = tl.order.indexOf(fromW), ti = tl.order.indexOf(toW);
          if (fi < 0 || ti < 0) return;
          const [mv] = tl.order.splice(fi, 1); tl.order.splice(ti, 0, mv);
          saveDashLayout(); renderCfgModal(); renderWithScrollPreserve();
        });
        document.querySelectorAll('.cfg-w-vis').forEach(cb => cb.onchange = () => {
          const wid = cb.dataset.w;
          if (cb.checked) tl.hidden = tl.hidden.filter(x => x !== wid);
          else {
            const visCnt = tl.order.filter(x => !tl.hidden.includes(x)).length;
            if (visCnt <= 1) { cb.checked = true; showToast('В окне должен остаться хотя бы 1 блок'); return; }
            if (!tl.hidden.includes(wid)) tl.hidden.push(wid);
          }
          saveDashLayout(); renderWithScrollPreserve();
        });
        document.querySelectorAll('[data-w-mv]').forEach(b => b.onclick = () => {
          const wid = b.dataset.wMv, d = Number(b.dataset.d);
          const i = tl.order.indexOf(wid), ni = i + d;
          if (i < 0 || ni < 0 || ni >= tl.order.length) return;
          const tmp = tl.order[i]; tl.order[i] = tl.order[ni]; tl.order[ni] = tmp;
          saveDashLayout(); renderCfgModal(); renderWithScrollPreserve();
        });
        document.querySelectorAll('[data-w-sz]').forEach(b => b.onclick = () => {
          const wid = b.dataset.wSz;
          if (tl.half.includes(wid)) tl.half = tl.half.filter(x => x !== wid); else tl.half.push(wid);
          saveDashLayout(); renderCfgModal(); renderWithScrollPreserve();
        });
        document.querySelectorAll('[data-w-cl]').forEach(b => b.onclick = () => {
          const wid = b.dataset.wCl;
          if (tl.collapsed.includes(wid)) tl.collapsed = tl.collapsed.filter(x => x !== wid); else tl.collapsed.push(wid);
          saveDashLayout(); renderCfgModal(); renderWithScrollPreserve();
        });
      }
    };
    renderCfgModal();
  }
  function isNavDrawerOpen() {
    const d = document.getElementById('nav-drawer');
    return !!(d && d.classList.contains('open'));
  }
  function openNavDrawer() {
    const d = document.getElementById('nav-drawer');
    const bg = document.getElementById('nav-drawer-bg');
    const btn = document.getElementById('nav-menu-btn');
    if (d) { d.classList.add('open'); d.setAttribute('aria-hidden', 'false'); }
    if (bg) bg.hidden = false;
    if (btn) btn.setAttribute('aria-expanded', 'true');
  }
  function closeNavDrawer() {
    const d = document.getElementById('nav-drawer');
    const bg = document.getElementById('nav-drawer-bg');
    const btn = document.getElementById('nav-menu-btn');
    if (d) { d.classList.remove('open'); d.setAttribute('aria-hidden', 'true'); }
    if (bg) bg.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  let adminUnlocked = !!(window.CoffeeCloudV93 && window.CoffeeCloudV93.getSession && window.CoffeeCloudV93.getSession().adminToken);
  let adminAuthNeeded = !adminUnlocked;
  let incFilter = 'open';
  let chkFilter = 'all';
  let chkLogLimit = 50;
  let salesCatFilter = 'all';
  const sortState = {
    salesTop: { key: 'sum', dir: 'desc' },
    salesLog: { key: 'date', dir: 'desc' },
    finCash: { key: 'date', dir: 'desc' },
    finExp: { key: 'date', dir: 'desc' },
    finPlans: { key: 'dayIdx', dir: 'asc' }
  };
  function toggleSort(tbl, key, defaultDir) {
    const cur = sortState[tbl];
    if (!cur) return;
    if (cur.key === key) cur.dir = cur.dir === 'desc' ? 'asc' : 'desc';
    else { cur.key = key; cur.dir = defaultDir || 'desc'; }
  }
  function sortTh(tbl, key, label, defaultDir) {
    const cur = sortState[tbl] || { key: '', dir: 'desc' };
    const isAct = cur.key === key;
    const ind = isAct ? (cur.dir === 'desc' ? '↓' : '↑') : '↕';
    return `<th class="sortable ${isAct ? 'active' : ''}" data-sort-tbl="${tbl}" data-sort-key="${key}" data-sort-def="${defaultDir || 'desc'}">${label}<span class="sort-ind">${ind}</span></th>`;
  }
  function bindSortHeaders(container) {
    container.querySelectorAll('[data-sort-tbl]').forEach(el => {
      el.onclick = () => {
        toggleSort(el.dataset.sortTbl, el.dataset.sortKey, el.dataset.sortDef || 'desc');
        render();
      };
    });
  }
  function sortList(arr, dir, getter) {
    const mult = dir === 'asc' ? 1 : -1;
    return arr.slice().sort((a, b) => {
      const va = getter(a), vb = getter(b);
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mult;
      return String(va == null ? '' : va).localeCompare(String(vb == null ? '' : vb), 'ru', { numeric: true, sensitivity: 'base' }) * mult;
    });
  }
  let salesQuery = '';
  let whCatFilter = 'all'; let whSearchQuery = '';
  const DATE_STORE_KEY = 'coffee_illy_v101_date_range';
  function shiftIsoDate(baseIso, deltaDays) {
    const m = String(baseIso || getTodayISO()).match(/^(\d{4})-(\d{2})-(\d{2})/);
    const dt = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays, 12, 0, 0) : new Date(Date.now() + deltaDays * 86400000);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  }
  function fmtDateRu(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? (m[3] + '.' + m[2] + '.' + m[1]) : String(iso || '');
  }
  let datePreset = '2shifts';
  let chartGranularity = 'auto';
  let customFrom = shiftIsoDate(getTodayISO(), -6);
  let customTo = getTodayISO();
  try {
    const savedRange = JSON.parse(localStorage.getItem(DATE_STORE_KEY) || 'null');
    if (savedRange && savedRange.preset) {
      datePreset = savedRange.preset;
      if (savedRange.from) customFrom = savedRange.from;
      if (savedRange.to) customTo = savedRange.to;
    }
  } catch (_) {}
  function saveDateRangePref() {
    try { localStorage.setItem(DATE_STORE_KEY, JSON.stringify({ preset: datePreset, from: customFrom, to: customTo })); } catch (_) {}
  }
  function getActiveDateRange() {
    if (datePreset === '2shifts') {
      const todayIso = getTodayISO();
      const sr = (window.CoffeeShared && window.CoffeeShared.lastClosedShiftsRange)
        ? window.CoffeeShared.lastClosedShiftsRange(state.cash, todayIso, 2)
        : { from: shiftIsoDate(todayIso, -2), to: shiftIsoDate(todayIso, -1), count: 0 };
      const d1 = new Date(sr.from + 'T12:00:00');
      const d2 = new Date(sr.to + 'T12:00:00');
      const span = Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
      return { from: sr.from, to: sr.to, spanDays: span, label: '2 смены (' + fmtDateRu(sr.from) + ' – ' + fmtDateRu(sr.to) + ')', short: '2 смены' };
    }
    if (datePreset === 'today') return { from: getTodayISO(), to: getTodayISO(), label: 'Сегодня (' + fmtDateRu(getTodayISO()) + ')', short: 'Сегодня' };
    if (datePreset === 'yesterday') {
      const y = shiftIsoDate(getTodayISO(), -1);
      return { from: y, to: y, label: 'Вчера (' + fmtDateRu(y) + ')', short: 'Вчера' };
    }
    if (datePreset === '7d') {
      const f = shiftIsoDate(getTodayISO(), -6);
      return { from: f, to: getTodayISO(), label: '7 дней (' + fmtDateRu(f) + ' – ' + fmtDateRu(getTodayISO()) + ')', short: '7 дн.' };
    }
    if (datePreset === '30d') {
      const f = shiftIsoDate(getTodayISO(), -29);
      return { from: f, to: getTodayISO(), spanDays: 30, label: '30 дней (' + fmtDateRu(f) + ' – ' + fmtDateRu(getTodayISO()) + ')', short: '30 дн.' };
    }
    if (datePreset === '90d') {
      const f = shiftIsoDate(getTodayISO(), -89);
      return { from: f, to: getTodayISO(), spanDays: 90, label: '90 дней (' + fmtDateRu(f) + ' – ' + fmtDateRu(getTodayISO()) + ')', short: '90 дн.' };
    }
    if (datePreset === 'all') {
      return { from: '2000-01-01', to: '2099-12-31', isAll: true, spanDays: 365, label: 'Всё время', short: 'Всё' };
    }
    let f = customFrom || shiftIsoDate(getTodayISO(), -6);
    let t = customTo || getTodayISO();
    if (f > t) { const tmp = f; f = t; t = tmp; }
    const d1 = new Date(f + 'T12:00:00');
    const d2 = new Date(t + 'T12:00:00');
    const span = Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
    return { from: f, to: t, spanDays: span, label: fmtDateRu(f) + ' – ' + fmtDateRu(t) + ' (' + span + ' дн.)', short: fmtDateRu(f).slice(0, 5) + '–' + fmtDateRu(t).slice(0, 5) };
  }
  function inDateRange(dateStr, rng) {
    if (rng && rng.isAll) return true;
    const d = String(dateStr || '').slice(0, 10);
    if (!d) return false;
    return d >= rng.from && d <= rng.to;
  }
  function renderDateBar(rng) {
    const bar = document.getElementById('date-filter-bar');
    const dfBtn = document.getElementById('date-filter-btn');
    const dfLbl = document.getElementById('date-filter-lbl');
    if (dfLbl) dfLbl.textContent = rng.short || rng.label;
    const hideDateTab = ['warehouse', 'settings', 'import', 'planning'].includes(tab) || tab === 'advisor';
    if (dfBtn) {
      dfBtn.style.display = (hideDateTab || !adminUnlocked) ? 'none' : '';
      dfBtn.classList.toggle('accent', !hideDateTab && dateFilterOpen);
    }
    if (!bar) return;
    if (hideDateTab || !dateFilterOpen) {
      bar.style.display = 'none';
      return;
    }
    bar.style.display = 'flex';
    const presets = [
      { id: '2shifts', label: '2 смены' },
      { id: 'today', label: 'Сегодня' },
      { id: 'yesterday', label: 'Вчера' },
      { id: '7d', label: '7 дней' },
      { id: '30d', label: '30 дней' },
      { id: '90d', label: '90 дней' },
      { id: 'all', label: 'Всё время' },
      { id: 'custom', label: 'Свой период' }
    ];
    bar.innerHTML = `
      <div class="date-pills">
        ${presets.map(p => `<button class="date-pill ${datePreset===p.id?'active':''}" data-dp="${p.id}">${p.label}</button>`).join('')}
      </div>
      <div class="date-custom">
        ${datePreset === 'custom'
          ? `<input type="date" id="df-from" value="${esc(rng.from)}"><span style="color:var(--muted);font-size:12px;">—</span><input type="date" id="df-to" value="${esc(rng.to)}">`
          : `<span class="date-range-lbl">📅 ${esc(rng.label)}</span>`}
      </div>`;
    bar.querySelectorAll('[data-dp]').forEach(btn => {
      btn.onclick = () => {
        datePreset = btn.dataset.dp;
        saveDateRangePref();
        if (datePreset !== 'custom') dateFilterOpen = false;
        render();
      };
    });
    const fEl = document.getElementById('df-from');
    const tEl = document.getElementById('df-to');
    if (fEl) fEl.onchange = (e) => { customFrom = e.target.value || customFrom; saveDateRangePref(); render(); };
    if (tEl) tEl.onchange = (e) => { customTo = e.target.value || customTo; saveDateRangePref(); render(); };
  }

  let _dashModalTrigger = null;
  let modalLocked = false;
  function syncDashBusyFlag() {
    const ae = document.activeElement;
    const isInput = !!(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
    const mb = document.getElementById('modal-bg');
    window.__COFFEE_BUSY_EDITING__ = !!(isInput || (mb && mb.classList.contains('open')));
  }
  document.addEventListener('focusin', syncDashBusyFlag, true);
  document.addEventListener('focusout', () => setTimeout(syncDashBusyFlag, 80), true);

  initTheme('btn-theme');
  function openModal(t, h) {
    _dashModalTrigger = document.activeElement;
    modalLocked = false;
    const closeBtnEl = document.getElementById('modal-close');
    if (closeBtnEl) closeBtnEl.style.display = '';
    document.getElementById('modal-title').textContent = t;
    const bodyEl = document.getElementById('modal-body');
    bodyEl.innerHTML = h;
    document.getElementById('modal-bg').classList.add('open');
    syncDashBusyFlag();
    const firstFocus = bodyEl.querySelector('input,select,textarea,button');
    if (firstFocus) { try { firstFocus.focus(); } catch (_) {} }
    try { const tgB = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.BackButton; if (tgB) { if (!window._tgBackBtnBound) { window._tgBackBtnBound = true; tgB.onClick(() => { const mb = document.getElementById('modal-bg'); if (mb && mb.classList.contains('open')) closeModal(); }); } tgB.show(); } } catch (_) {}
  }
  function appConfirm(title, message, okLabel, isDanger) {
    if (window.CoffeeShared && window.CoffeeShared.appConfirm) {
      return window.CoffeeShared.appConfirm(title, message, okLabel, isDanger);
    }
    return Promise.resolve(false);
  }

  let _pendingSyncRender = false;
  function closeModal(force) {
    if (modalLocked && !force) return;
    modalLocked = false;
    const closeBtnEl = document.getElementById('modal-close');
    if (closeBtnEl) closeBtnEl.style.display = '';
    document.getElementById('modal-bg').classList.remove('open');
    syncDashBusyFlag();
    if (_dashModalTrigger && typeof _dashModalTrigger.focus === 'function') {
      try { _dashModalTrigger.focus(); } catch (_) {}
    }
    _dashModalTrigger = null;
    try { const tgB = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.BackButton; if (tgB) tgB.hide(); } catch (_) {}
    if (_pendingSyncRender) {
      _pendingSyncRender = false;
      render();
    }
  }
  document.getElementById('modal-close').onclick = () => closeModal();
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isNavDrawerOpen()) {
      e.preventDefault();
      closeNavDrawer();
      return;
    }
    if (document.getElementById('app-confirm-overlay')) return;
    const mb = document.getElementById('modal-bg');
    if (!mb || !mb.classList.contains('open')) return;
    if (e.key === 'Escape') { closeModal(); return; }
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') { const b = document.getElementById('mv-prev'); if (b && !b.disabled) b.click(); }
    if (e.key === 'ArrowRight') { const b = document.getElementById('mv-next'); if (b && !b.disabled) b.click(); }
  });
  document.getElementById('modal-bg').onclick = (e) => { if (e.target.id === 'modal-bg') closeModal(); };

  function extractDriveFileId(url) {
    const s = String(url || '').trim();
    let m = s.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/);
    if (m) return m[1];
    m = s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
    if (m) return m[1];
    return '';
  }

  function isVideoMediaUrl(url) {
    const s = String(url || '').toLowerCase();
    return s.includes('export=download') || s.includes('/preview') || s.includes('.mp4') || s.includes('.webm') || s.includes('video/');
  }

  function getPhotoReview(url) {
    const raw = String(url || '').trim();
    if (!raw) return null;
    const fid = extractDriveFileId(raw);
    const map = state.photoReviews || {};
    const rec = (fid && map[fid]) || map[raw] || null;
    if (!rec) return null;
    if (!rec.status && rec.verdict) rec.status = rec.verdict;
    return rec;
  }

  function openMediaViewer(url, title, meta) {
    const photos = (meta && Array.isArray(meta.photos) && meta.photos.length) ? meta.photos : [url];
    const curIdx = Math.max(0, Math.min(photos.length - 1, Number(meta && meta.index !== undefined ? meta.index : 0) || 0));
    const rawCandidate = String(photos[curIdx] || url || '').trim();
    const rawUrl = (window.CoffeeShared && window.CoffeeShared.safeMediaUrl)
      ? window.CoffeeShared.safeMediaUrl(rawCandidate)
      : (/^(?:https?:\/\/|blob:|data:image\/)/i.test(rawCandidate) ? rawCandidate : '');
    if (!rawUrl) { showToast('Некорректная или небезопасная ссылка медиа'); return; }
    const fid = extractDriveFileId(rawUrl);
    const isVid = isVideoMediaUrl(rawUrl);
    const driveViewUrl = fid ? ('https://drive.google.com/file/d/' + fid + '/view') : rawUrl;
    const drivePreviewUrl = fid ? ('https://drive.google.com/file/d/' + fid + '/preview') : rawUrl;
    const imgSrc = fid ? ('https://drive.google.com/thumbnail?id=' + fid + '&sz=w1600') : rawUrl;
    const rev = getPhotoReview(rawUrl);
    const canReview = !!(meta && meta.canReview);
    const hasGallery = photos.length > 1;

    const viewerHtml = isVid
      ? `<div id="mv-stage" style="border-radius:16px;overflow:hidden;background:#000;aspect-ratio:9/14;max-height:54vh;width:100%;">
           <iframe src="${esc(drivePreviewUrl)}" style="width:100%;height:100%;border:0;" allow="autoplay; fullscreen" allowfullscreen></iframe>
         </div>`
      : `<div id="mv-stage" style="border-radius:16px;overflow:hidden;background:var(--surface-2);text-align:center;">
           <img id="mv-img" src="${esc(imgSrc)}" alt="${esc(title || 'Фото')}" style="max-width:100%;max-height:54vh;object-fit:contain;display:block;margin:0 auto;">
           <iframe id="mv-fb" src="${esc(drivePreviewUrl)}" style="display:none;width:100%;height:50vh;border:0;" allow="fullscreen"></iframe>
         </div>`;

    const galleryBar = hasGallery ? `
      <div class="mv-nav-bar">
        <button type="button" class="chip-btn" id="mv-prev" ${curIdx === 0 ? 'disabled' : ''}>← Назад</button>
        <span class="badge" style="font-weight:700;">${curIdx + 1} / ${photos.length}</span>
        <button type="button" class="chip-btn" id="mv-next" ${curIdx === photos.length - 1 ? 'disabled' : ''}>Вперёд →</button>
      </div>` : '';

    const revBanner = rev ? `<div class="card-soft" style="margin-top:8px;padding:8px 12px;border:1px solid ${rev.status==='approved'?'var(--good)':'var(--bad)'};font-size:12.5px;">
      <b>${rev.status==='approved'?'✅ Принято':'↩️ Отправлено на переделку'}</b>${rev.comment ? ' — ' + esc(rev.comment) : ''}${rev.reviewedAt ? ` <span style="color:var(--muted)">(${esc(rev.reviewedAt)})</span>` : ''}
    </div>` : '';

    const qcBlock = canReview ? `
      <div class="card-soft" style="margin-top:8px;padding:10px 12px;">
        <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">Контроль качества (бариста: ${esc(meta.who || '—')})</div>
        <div class="field" style="margin-bottom:8px;"><input id="mv-qc-comment" placeholder="Комментарий при возврате (например: Протри холдер и пересними)" value="${esc((rev && rev.comment) || '')}"></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="chip-btn good" id="mv-qc-approve" style="flex:1;justify-content:center;padding:10px;">✅ Принято${curIdx < photos.length - 1 ? ' →' : ''}</button>
          <button type="button" class="chip-btn bad" id="mv-qc-rework" style="flex:1;justify-content:center;padding:10px;">↩️ Переделать (TG)</button>
        </div>
      </div>` : '';

    openModal((isVid ? '🎬 ' : '📷 ') + (title || 'Медиафайл') + (hasGallery ? ` (${curIdx + 1}/${photos.length})` : ''), `
      ${viewerHtml}
      ${galleryBar}
      ${revBanner}
      ${qcBlock}
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;">
        <a href="${esc(driveViewUrl)}" target="_blank" rel="noopener" class="chip-btn" style="text-decoration:none;flex:1;justify-content:center;padding:9px;">↗ Открыть на Google Диске</a>
      </div>
    `);
    const im = document.getElementById('mv-img');
    if (im) im.onerror = () => {
      im.style.display = 'none';
      const fb = document.getElementById('mv-fb');
      if (fb) fb.style.display = 'block';
    };
    const goStep = (nextIdx) => {
      if (nextIdx < 0 || nextIdx >= photos.length) return;
      openMediaViewer(photos[nextIdx], title, Object.assign({}, meta, { photos, index: nextIdx, idx: nextIdx + 1 }));
    };
    if (hasGallery) {
      if (curIdx < photos.length - 1) {
        const nf = extractDriveFileId(String(photos[curIdx + 1] || ''));
        if (nf && !isVideoMediaUrl(photos[curIdx + 1])) { const pre = new Image(); pre.src = 'https://drive.google.com/thumbnail?id=' + nf + '&sz=w1600'; }
      }
      const pBtn = document.getElementById('mv-prev');
      const nBtn = document.getElementById('mv-next');
      if (pBtn) pBtn.onclick = () => goStep(curIdx - 1);
      if (nBtn) nBtn.onclick = () => goStep(curIdx + 1);
      const stg = document.getElementById('mv-stage');
      if (stg) {
        let sx = 0;
        stg.addEventListener('touchstart', (e) => { if (e.touches && e.touches.length === 1) sx = e.touches[0].clientX; }, { passive: true });
        stg.addEventListener('touchend', (e) => {
          if (!sx || !e.changedTouches || !e.changedTouches.length) return;
          const dx = e.changedTouches[0].clientX - sx;
          sx = 0;
          if (Math.abs(dx) > 45) goStep(dx < 0 ? curIdx + 1 : curIdx - 1);
        }, { passive: true });
      }
    }
    if (canReview) {
      const submitQc = (status) => guard(status === 'approved' ? 'Принять фото' : 'Вернуть на переделку', async () => {
        const comment = (document.getElementById('mv-qc-comment')?.value || '').trim();
        if (status === 'rework' && !comment) {
          showToast('Укажите коротко, что именно нужно переделать');
          document.getElementById('mv-qc-comment')?.focus();
          return;
        }
        const key = fid || rawUrl;
        const btnA = document.getElementById('mv-qc-approve');
        const btnR = document.getElementById('mv-qc-rework');
        if (btnA) btnA.disabled = true;
        if (btnR) btnR.disabled = true;
        try {
          let res = { ok: true };
          if (window.CoffeeCloudV93 && window.CoffeeCloudV93.reviewChecklistPhoto) {
            res = await window.CoffeeCloudV93.reviewChecklistPhoto({
              photoUrl: rawUrl,
              status,
              comment,
              barista: meta.who || '',
              block: meta.block || '',
              date: meta.date || '',
              photoIndex: curIdx + 1
            });
          }
          state.photoReviews = state.photoReviews || {};
          state.photoReviews[key] = {
            status,
            comment,
            barista: meta.who || '',
            block: meta.block || '',
            date: meta.date || '',
            reviewedAt: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
          };
          saveSharedState(state, 'Администратор', (status === 'approved' ? 'Принято фото: ' : 'Переделать фото: ') + (meta.block || ''));
          render();
          if (status === 'rework') {
            showToast(res && res.tgSent ? '↩️ Отправлено на переделку — бариста получил уведомление в Telegram' : '↩️ Статус «Переделать» сохранён');
            if (curIdx < photos.length - 1) goStep(curIdx + 1); else closeModal();
          } else {
            showToast('✅ Фото принято');
            if (curIdx < photos.length - 1) goStep(curIdx + 1); else closeModal();
          }
        } catch (err) {
          showToast('Ошибка сохранения оценки: ' + ((err && err.message) || 'повторите'));
          if (btnA) btnA.disabled = false;
          if (btnR) btnR.disabled = false;
        }
      });
      const btnA = document.getElementById('mv-qc-approve');
      const btnR = document.getElementById('mv-qc-rework');
      if (btnA) btnA.onclick = () => submitQc('approved');
      if (btnR) btnR.onclick = () => submitQc('rework');
    }
  }

  function openReportModal(fCash, fExpenses, fChecklists, fIncidents, rngLabel) {
    const rev = fCash.reduce((a, c) => a + (Number(c.revenue) || 0), 0);
    const cashSum = fCash.reduce((a, c) => a + (Number(c.cash) || 0), 0);
    const cardSum = fCash.reduce((a, c) => a + (Number(c.card) || 0), 0);
    const checksSum = fCash.reduce((a, c) => a + (Number(c.checks) || 0), 0);
    const expSum = fExpenses.reduce((a, e) => a + (Number(e.amount) || 0), 0);
    const net = rev - expSum;
    const avg = checksSum ? Math.round(rev / checksSum) : 0;
    const _repPlan = computePeriodPlan(getActiveDateRange(), fCash);
    const planTotal = _repPlan.periodRev || fCash.reduce((a, c) => a + getDayPlan(c.date).rev, 0);
    const planPct = pct1(rev, planTotal);

    const byBarista = {};
    fCash.forEach(c => {
      const nm = c.barista || 'Бариста';
      const b = byBarista[nm] || (byBarista[nm] = { name: nm, shifts: 0, rev: 0, checks: 0, chks: 0 });
      b.shifts++; b.rev += Number(c.revenue) || 0; b.checks += Number(c.checks) || 0;
    });
    fChecklists.forEach(c => {
      const nm = c.who || 'Бариста';
      const b = byBarista[nm] || (byBarista[nm] = { name: nm, shifts: 0, rev: 0, checks: 0, chks: 0 });
      b.chks++;
    });
    const bList = Object.values(byBarista).sort((a, b) => b.rev - a.rev);
    const probChks = fChecklists.filter(c => Number(c.problems) > 0).length;
    const openIncCnt = fIncidents.filter(i => i && !isIncidentResolved(i)).length;

    openModal('📊 Сводный отчёт · ' + rngLabel, `
      <div class="grid-2" style="margin-bottom:10px;">
        <div class="card-soft"><div style="font-size:11.5px;color:var(--muted);">Выручка (${fCash.length} смен)</div><div style="font-size:18px;font-weight:800;">${fmtRub(rev)}</div><div style="font-size:11.5px;color:var(--muted);">План: ${fmtPct1(planPct)} · Нал ${fmtRub(cashSum)} / Безнал ${fmtRub(cardSum)}</div></div>
        <div class="card-soft"><div style="font-size:11.5px;color:var(--muted);">Остаток после расходов</div><div style="font-size:18px;font-weight:800;color:var(--good);">${fmtRub(net)}</div><div style="font-size:11.5px;color:var(--muted);">Расходы: ${fmtRub(expSum)} · Чеков: ${checksSum} (${avg} ₽)</div></div>
      </div>
      <div class="card-soft" style="margin-bottom:10px;font-size:12.5px;">
        📋 Чек-листов сдано: <b>${fChecklists.length}</b> (с проблемами: <b>${probChks}</b>) · 🔧 Инциденты: открыто <b>${openIncCnt}</b> / всего <b>${fIncidents.length}</b>
      </div>
      <div class="tbl-wrap" style="margin-bottom:12px;"><table><thead><tr><th>Сотрудник</th><th>Смен</th><th>Выручка</th><th>Чеков</th><th>Чек-листы</th></tr></thead><tbody>
        ${bList.length ? bList.map(b => `<tr><td><b>${esc(b.name)}</b></td><td>${b.shifts}</td><td>${fmtRub(b.rev)}</td><td>${b.checks}</td><td>${b.chks}</td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--muted);">Нет данных за период</td></tr>'}
      </tbody></table></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="chip-btn accent" id="rep-csv">📥 Скачать CSV</button>
        <button class="chip-btn" id="rep-print">🖨 Печать / PDF</button>
        <button class="chip-btn good" id="rep-tg">📨 Сводку в Telegram</button>
      </div>
    `);
    document.getElementById('rep-csv').onclick = () => {
      const lines = ['Дата;Бариста;Выручка;Наличные;Безнал;Чеков;Ср. чек;Списания'];
      fCash.forEach(c => {
        const ac = c.checks ? Math.round(c.revenue / c.checks) : 0;
        lines.push([c.date, c.barista || '', c.revenue || 0, c.cash || 0, c.card || 0, c.checks || 0, ac, c.writeoff || 0].join(';'));
      });
      const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'coffee_illy_report_' + getTodayISO() + '.csv';
      a.click();
      setTimeout(() => { try { URL.revokeObjectURL(a.href); } catch (_) {} }, 1500);
      showToast('✓ CSV-отчёт скачан');
    };
    document.getElementById('rep-print').onclick = () => { window.print(); };
    document.getElementById('rep-tg').onclick = () => guard('Отправить сводку в Telegram', async () => {
      const api = window.CoffeeCloudV94 || window.CoffeeCloudV93;
      const res = api && api.sendDailyDigest ? await api.sendDailyDigest(getTodayISO()) : { ok: false };
      if (res && res.ok) showToast('📨 Сводка отправлена в Telegram!');
      else showToast('Не удалось отправить сводку: проверьте настройки Telegram');
    });
  }

  function promptMandatoryAdminPinChange(entered, onSuccess) {
    openModal('Обязательная смена временного PIN', `
      <div style="font-size:13px;color:var(--muted);margin-bottom:10px;">Вы вошли по одноразовому временному PIN. Задайте постоянный PIN владельца (6–12 цифр, не из одинаковых цифр).</div>
      <div class="field"><label>Новый PIN владельца (6–12 цифр)</label><input id="fp-pin-1" type="password" inputmode="numeric" autocomplete="new-password" placeholder="Например: 583920" autofocus></div>
      <div class="field"><label>Повторите новый PIN</label><input id="fp-pin-2" type="password" inputmode="numeric" autocomplete="new-password" placeholder="Повторите цифры"></div>
      <button type="button" class="btn-lg primary" id="fp-pin-save">Сохранить новый PIN и войти</button>
    `);
    modalLocked = true;
    const closeBtnEl = document.getElementById('modal-close');
    if (closeBtnEl) closeBtnEl.style.display = 'none';
    const fpBtn = document.getElementById('fp-pin-save');
    if (fpBtn) fpBtn.onclick = async () => {
      const p1 = (document.getElementById('fp-pin-1').value || '').trim();
      const p2 = (document.getElementById('fp-pin-2').value || '').trim();
      if (!/^\d{6,12}$/.test(p1) || /^(\d)\1{5,}$/.test(p1)) { showToast('Новый PIN: 6–12 цифр, не из одинаковых цифр'); return; }
      if (p1 !== p2) { showToast('PIN-коды не совпадают'); return; }
      fpBtn.disabled = true;
      fpBtn.textContent = 'Сохранение PIN...';
      try {
        const chRes = await window.CoffeeCloudV93.changeAdminPin(entered, p1);
        if (!chRes || !chRes.ok) {
          showToast(((chRes && chRes.error) ? String(chRes.error).replace(/^[A-Z_]+:\s*/, '') : 'Не удалось сменить PIN'));
          return;
        }
        adminUnlocked = true; adminAuthNeeded = false;
        closeModal(true);
        showToast('✓ PIN владельца обновлён, сессия активна');
        if (cloudLoop && cloudLoop.pullNow) {
          try { await cloudLoop.pullNow(true); } catch (_) {}
        }
        if (typeof onSuccess === 'function') onSuccess();
        render();
      } catch (chErr) {
        showToast('Сетевая ошибка смены PIN: ' + ((chErr && chErr.message) || 'повторите'));
      } finally {
        if (fpBtn && fpBtn.isConnected) {
          fpBtn.disabled = false;
          fpBtn.textContent = 'Сохранить новый PIN и войти';
        }
      }
    };
  }

  function guard(label, fn) {
    if (adminUnlocked) { fn(); return; }
    openModal('Вход в панель управления', `
      <div style="font-size:13px;color:var(--muted);margin-bottom:10px;">Выберите роль и введите PIN для доступа к «${esc(label)}».</div>
      <div class="field"><label>Роль</label><select id="p-role"><option value="admin">👑 Владелец (полный доступ)</option><option value="manager">🧑‍💼 Управляющий (без финансов)</option></select></div>
      <div class="field"><label>PIN-код</label><input id="p-in" type="password" inputmode="numeric" autocomplete="current-password" placeholder="Введите PIN" autofocus></div>
      <button type="button" class="btn-lg primary" id="p-ok">Войти и загрузить данные</button>
    `);
    const _pinEl = document.getElementById('p-in');
    if (_pinEl) _pinEl.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); const b = document.getElementById('p-ok'); if (b) b.click(); } };
    document.getElementById('p-ok').onclick = async () => {
      const btn = document.getElementById('p-ok');
      const entered = document.getElementById('p-in').value.trim();
      if (!entered) return;
      if (!window.CoffeeCloudV93 || !window.CoffeeCloudV93.authLogin) {
        showToast('Сервер авторизации недоступен — вход владельца невозможен');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        showToast('Нет подключения к интернету — вход владельца требует связи с сервером');
        return;
      }
      if (btn) { btn.disabled = true; btn.textContent = 'Проверка PIN...'; }
      try {
        const chosenRole = (document.getElementById('p-role') && document.getElementById('p-role').value) || 'admin';
        const res = await window.CoffeeCloudV93.authLogin(chosenRole, { pin: entered });
        if (res && res.ok && res.pinChangeRequired) {
          promptMandatoryAdminPinChange(entered, fn);
          return;
        }
        if (res && res.ok === true && res.sessionToken) {
          adminUnlocked = true; adminAuthNeeded = false;
          closeModal(); showToast(chosenRole === 'manager' ? '🔓 Вход управляющего активен' : '🔓 Живая сессия владельца активна');
          if (cloudLoop && cloudLoop.pullNow) {
            try { await cloudLoop.pullNow(true); } catch (_) {}
          }
          fn(); render();
          return;
        }
        showToast((res && res.offline) ? 'Сервер недоступен' : ((res && res.error) ? String(res.error).replace(/^[A-Z_]+:\s*/, '') : 'Неверный PIN владельца'));
      } catch (err) {
        showToast('Сетевая ошибка входа: ' + ((err && err.message) || 'повторите'));
      } finally {
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Войти и загрузить данные'; }
      }
    };
  }

  const DAYS_RU = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'];
  function getWeekdayRu(isoStr) {
    const m = String(isoStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return DAYS_RU[new Date().getDay()];
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
    return DAYS_RU[dt.getDay()];
  }
  function getDayPlan(isoOrDay) {
    const dayKey = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].includes(isoOrDay) ? isoOrDay : getWeekdayRu(isoOrDay);
    const found = (state.plans || []).find(p => p && p.day === dayKey);
    const roster = String((found && found.roster) || '').trim();
    const isDayOff = /^выходной$/i.test(roster);
    const rawRev = found && (found.rev !== undefined ? found.rev : found.revenue);
    const rawChk = found && found.checks;
    const rawAvg = found && (found.avg !== undefined ? found.avg : found.avgCheck);
    const rev = isDayOff ? 0 : (rawRev !== undefined && rawRev !== '' ? Math.max(0, Number(rawRev) || 0) : Number(state.plan || 2200));
    const checks = isDayOff ? 0 : (rawChk !== undefined && rawChk !== '' ? Math.max(0, Number(rawChk) || 0) : Number(state.planChecks || 75));
    const avg = isDayOff ? 0 : (rawAvg !== undefined && rawAvg !== '' ? Math.max(0, Number(rawAvg) || 0) : Number(state.minAvgCheck || 35));
    return { day: dayKey, rev, checks, avg, roster, isDayOff };
  }
  function computePeriodPlan(rng, cashList) {
    const dates = [];
    if (rng && rng.from && rng.to && rng.from <= rng.to) {
      const d0 = new Date(rng.from + 'T12:00:00');
      const d1 = new Date(rng.to + 'T12:00:00');
      const maxDays = 400;
      for (let dt = new Date(d0.getTime()), n = 0; dt <= d1 && n < maxDays; dt.setDate(dt.getDate() + 1), n++) {
        const y = dt.getFullYear();
        const m = String(dt.getMonth() + 1).padStart(2, '0');
        const dd = String(dt.getDate()).padStart(2, '0');
        dates.push(y + '-' + m + '-' + dd);
      }
    } else if (Array.isArray(cashList) && cashList.length) {
      const uniq = new Set(cashList.map(c => String(c.date || '').slice(0, 10)).filter(Boolean));
      uniq.forEach(d => dates.push(d));
    } else {
      dates.push(getTodayISO());
    }
    let periodRev = 0, periodChecks = 0, avgSum = 0, workDays = 0;
    dates.forEach(d => {
      const dp = getDayPlan(d);
      if (!dp.isDayOff && dp.rev > 0) {
        periodRev += dp.rev;
        periodChecks += dp.checks;
        avgSum += dp.avg;
        workDays++;
      }
    });
    const shiftDates = new Set((cashList || []).map(c => String(c.date || '').slice(0, 10)).filter(Boolean));
    let elapsedRev = 0, elapsedChecks = 0;
    shiftDates.forEach(d => {
      const dp = getDayPlan(d);
      elapsedRev += dp.rev;
      elapsedChecks += dp.checks;
    });
    const periodAvg = workDays > 0 ? Math.round(avgSum / workDays) : getDayPlan(getTodayISO()).avg;
    return { periodRev, periodChecks, periodAvg, workDays, totalDays: dates.length, elapsedRev, elapsedChecks };
  }
  function blockTasks(nm) { return state.tasks.filter(t => t.block === nm); }
  function normBlkName(s) { return String(s || '').trim().toLowerCase().replace(/[\-–—]+/g, ' ').replace(/\s+/g, ' '); }
  function findDoneToday(blkName) {
    const target = normBlkName(blkName);
    if (!target) return null;
    const todayLocal = getTodayISO();
    const todaySrv = String(state.serverDate || '').slice(0, 10);
    return (state.checklists || []).find((c) => {
      if (!c) return false;
      const cd = String(c.date || '').slice(0, 10);
      if (cd !== todayLocal && (!todaySrv || cd !== todaySrv)) return false;
      return normBlkName(c.block) === target;
    }) || null;
  }
  function getBlkSt(b) {
    if (b.active === false) return { code:'off', label:'Отключён', cls:'', open:false };
    const done = !b.isCash ? findDoneToday(b.name) : null;
    if (done) {
      const meta = [done.time, done.who].filter(Boolean).join(' · ');
      return { code:'done', label: (done.isLate ? '✓ Пройден с опозд.' : '✓ Пройден') + (meta ? ' (' + meta + ')' : ''), cls: done.isLate ? 'warn' : 'good', open:false };
    }
    if (state.extensions[b.name] && state.extensions[b.name].forceOpen) return { code:'open', label:'Открыт админом до 23:59', cls:'good', open:true };
    const now = toMin(window.CoffeeCloudV93 ? window.CoffeeCloudV93.localHHMM() : '12:00');
    if (now < toMin(b.openTime)) return { code:'soon', label:'Откроется в ' + b.openTime, cls:'', open:false };
    if (now > toMin(b.deadline)) return { code:'closed', label:'Просрочен (' + b.deadline + ')', cls:'bad', open:false };
    return { code:'open', label:'Открыт до ' + b.deadline, cls:'accent', open:true };
  }

  let activeShopFilter = localStorage.getItem('coffee_illy_shop_filter')
    || ((window.CoffeeCloudV93 && window.CoffeeCloudV93.getActiveShopId) ? window.CoffeeCloudV93.getActiveShopId() : 'illy_main');
  let networkSummaryCache = null;
  let networkSummaryDays = 30;
  let networkSummaryLoading = false;
  async function loadNetworkSummary(forceDays) {
    if (!adminUnlocked || !window.CoffeeCloudV93 || typeof window.CoffeeCloudV93.fetchNetworkSummary !== 'function') return;
    if (forceDays != null) networkSummaryDays = Number(forceDays) || 0;
    if (networkSummaryLoading) return;
    networkSummaryLoading = true;
    try {
      const res = await window.CoffeeCloudV93.fetchNetworkSummary(networkSummaryDays);
      if (res && res.ok) {
        networkSummaryCache = res;
        if (tab === 'overview') render();
      }
    } catch (_) {} finally {
      networkSummaryLoading = false;
    }
  }
  function getInvUnitPrice(itemId) {
    const prices = (state.foodCostMeta && (state.foodCostMeta.itemPrices || state.foodCostMeta.prices)) || {};
    const v = Number(prices[itemId]);
    return Number.isFinite(v) && v > 0 ? v : 0;
  }
  function getTtkRecipeItems(ttkId) {
    const recipes = (state.foodCostMeta && (state.foodCostMeta.ttkRecipes || state.foodCostMeta.recipes)) || {};
    return Array.isArray(recipes[ttkId]) ? recipes[ttkId] : [];
  }
  function computeTtkFoodCost(k) {
    if (!k) return 0;
    const ing = getTtkRecipeItems(k.id);
    if (ing.length) {
      const sum = ing.reduce((a, r) => a + (Number(r.qty) || 0) * getInvUnitPrice(r.itemId), 0);
      if (sum > 0) return Math.round(sum * 100) / 100;
    }
    return Number(k.cost) || 0;
  }
  function buildTtkCostMap() {
    const m = {};
    (state.ttk || []).forEach(k => {
      if (k && k.name) m[String(k.name).trim().toLowerCase()] = computeTtkFoodCost(k);
    });
    return m;
  }
  function openBlockSettingsModal(blkId) {
    const blk = state.blocks.find(x => x.id === blkId);
    if (!blk) return;
    const staffNames = (state.staff || []).filter(s => s && s.active !== false && s.name).map(s => s.name);
    const curType = blk.scheduleType || 'daily';
    const curDays = Array.isArray(blk.scheduleDays) ? blk.scheduleDays : [];
    const curDate = blk.scheduleDate || getTodayISO();
    const ALL_DAYS = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
    openModal('Блок «' + blk.name + '»', `
      <div class="field"><label>Название</label><input id="m-blk-name" value="${esc(blk.name)}"></div>
      <div class="grid-2"><div class="field"><label>Открытие</label><input id="m-blk-open" class="ios-tp-input" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="ЧЧ:ММ" data-time-picker="1" value="${esc(blk.openTime||'08:00')}"></div><div class="field"><label>Дедлайн</label><input id="m-blk-dead" class="ios-tp-input" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="ЧЧ:ММ" data-time-picker="1" value="${esc(blk.deadline||'22:00')}"></div></div>
      <div class="grid-2">
        <div class="field"><label>Назначен сотруднику</label><select id="m-blk-assignee"><option value="">Все бариста (по графику)</option>${staffNames.map(n => `<option value="${esc(n)}" ${blk.assignee===n?'selected':''}>${esc(n)}</option>`).join('')}</select></div>
        <div class="field"><label>Статус</label><select id="m-blk-active"><option value="1" ${blk.active!==false?'selected':''}>Активен</option><option value="0" ${blk.active===false?'selected':''}>Отключён</option></select></div>
      </div>
      <div class="field"><label>Периодичность назначения</label><select id="m-blk-sched">
        <option value="daily" ${curType==='daily'?'selected':''}>Ежедневно</option>
        <option value="weekly" ${curType==='weekly'?'selected':''}>По дням недели (напр. 1 раз в неделю)</option>
        <option value="date" ${curType==='date'?'selected':''}>На конкретную дату</option>
      </select></div>
      <div class="field" id="m-blk-days-wrap" style="display:${curType==='weekly'?'block':'none'};">
        <label>Выберите дни недели</label>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">${ALL_DAYS.map(d => `<label class="chip-btn" style="cursor:pointer;"><input type="checkbox" class="m-blk-day" value="${d}" ${curDays.includes(d)?'checked':''} style="width:auto;margin-right:4px;">${d}</label>`).join('')}</div>
      </div>
      <div class="field" id="m-blk-date-wrap" style="display:${curType==='date'?'block':'none'};">
        <label>Конкретная дата выполнения</label>
        <input id="m-blk-date" type="date" value="${esc(curDate)}">
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-lg primary" id="m-blk-save" style="flex:1;">Сохранить</button>
        ${!['Открытие','Закрытие','Касса'].includes(blk.name) ? `<button class="chip-btn bad" id="m-blk-del" style="padding:10px 14px;">Удалить блок</button>` : ''}
      </div>
    `);
    const schedSel = document.getElementById('m-blk-sched');
    schedSel.onchange = () => {
      document.getElementById('m-blk-days-wrap').style.display = schedSel.value === 'weekly' ? 'block' : 'none';
      document.getElementById('m-blk-date-wrap').style.display = schedSel.value === 'date' ? 'block' : 'none';
    };
    document.getElementById('m-blk-save').onclick = async () => {
      const btn = document.getElementById('m-blk-save');
      const _fmtT = (v) => (window.CoffeeTimePicker && window.CoffeeTimePicker.formatTimeInput ? window.CoffeeTimePicker.formatTimeInput(v) : String(v || '').trim());
      const op = _fmtT(document.getElementById('m-blk-open').value), dl = _fmtT(document.getElementById('m-blk-dead').value), nm = document.getElementById('m-blk-name').value.trim();
      if (!nm || toMin(op) >= toMin(dl)) { showToast('Открытие должно быть раньше дедлайна'); return; }
      const stType = document.getElementById('m-blk-sched').value;
      const selDays = Array.from(document.querySelectorAll('.m-blk-day:checked')).map(el => el.value);
      const selDate = (document.getElementById('m-blk-date').value || '').trim();
      if (stType === 'weekly' && !selDays.length) { showToast('Выберите хотя бы один день недели'); return; }
      if (stType === 'date' && !selDate) { showToast('Укажите конкретную дату'); return; }
      if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
      const prevBlk = Object.assign({}, blk, { scheduleDays: Array.isArray(blk.scheduleDays) ? blk.scheduleDays.slice() : [] });
      const old = blk.name;
      blk.name = nm; blk.openTime = op; blk.deadline = dl;
      blk.active = document.getElementById('m-blk-active').value === '1';
      blk.assignee = document.getElementById('m-blk-assignee').value;
      blk.scheduleType = stType;
      blk.scheduleDays = stType === 'weekly' ? selDays : [];
      blk.scheduleDate = stType === 'date' ? selDate : '';
      const renamed = {};
      if (old !== nm) {
        renamed[old] = nm;
        state.tasks.forEach(t => { if (t.block === old) t.block = nm; });
      }
      try {
        let res = { ok: true };
        if (window.CoffeeCloudV93 && window.CoffeeCloudV93.saveChecklistBlocks) {
          window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
          res = await window.CoffeeCloudV93.saveChecklistBlocks(state.blocks, renamed);
        } else {
          saveSharedState(state, 'Администратор', 'Окно «' + nm + '»: ' + op + '–' + dl);
        }
        if (res && (res.ok || res.queued)) {
          if (Array.isArray(res.checklistBlocks) && res.checklistBlocks.length) {
            state.blocks = res.checklistBlocks.map((b, idx) => ({
              id: b.id || ('blk_' + idx),
              name: b.name || '',
              openTime: b.openTime || '08:00',
              deadline: b.deadline || '22:00',
              isCash: !!(b.isCash || String(b.name || '').toLowerCase() === 'касса'),
              active: b.active !== false && b.active !== 0 && String(b.active == null ? 'да' : b.active).trim().toLowerCase() !== 'нет',
              assignee: String(b.assignee || '').trim(),
              scheduleType: String(b.scheduleType || 'daily').trim(),
              scheduleDays: Array.isArray(b.scheduleDays) ? b.scheduleDays.slice() : [],
              scheduleDate: String(b.scheduleDate || '').trim()
            }));
          }
          saveSharedState(state, 'Администратор', '');
          closeModal();
          showToast(res.queued ? ('✓ Блок «' + nm + '» сохранён локально (уйдёт при связи)') : ('✓ Блок «' + nm + '» сохранён и синхронизирован!'));
          render();
        } else {
          Object.assign(blk, prevBlk);
          if (old !== nm) state.tasks.forEach(t => { if (t.block === nm) t.block = old; });
          showToast('Ошибка сохранения: ' + ((res && res.error) || 'проверьте вход'));
        }
      } catch (err) {
        Object.assign(blk, prevBlk);
        if (old !== nm) state.tasks.forEach(t => { if (t.block === nm) t.block = old; });
        showToast('Сетевая ошибка сохранения блока: ' + ((err && err.message) || 'повторите'));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Сохранить'; }
      }
    };
    const delBlkBtn = document.getElementById('m-blk-del');
    if (delBlkBtn) delBlkBtn.onclick = async () => {
      if (['Карта добрых дел', 'Открытие', 'Закрытие', 'Касса'].includes(blk.name)) {
        showToast('Системный блок нельзя удалить');
        return;
      }
      const orphanCnt = (state.tasks || []).filter(t => t && t.block === blk.name).length;
      const warnMsg = 'Удалить блок «' + blk.name + '» из приложения и Google Таблицы?' + (orphanCnt ? (' В нём ' + orphanCnt + ' задач(и), они останутся в архиве листа задач.') : '');
      if (!(await appConfirm('Удалить блок чек-листа?', warnMsg, 'Удалить', true))) return;
      delBlkBtn.disabled = true;
      const prevBlocks = state.blocks.slice();
      state.blocks = state.blocks.filter(x => x.id !== blk.id);
      try {
        let res = { ok: true };
        if (window.CoffeeCloudV93 && window.CoffeeCloudV93.saveChecklistBlocks) {
          window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
          res = await window.CoffeeCloudV93.saveChecklistBlocks(state.blocks, {});
        }
        if (res && (res.ok || res.queued)) {
          saveSharedState(state, 'Администратор', '');
          closeModal(); showToast('✓ Блок «' + blk.name + '» удалён'); render();
        } else {
          state.blocks = prevBlocks;
          showToast('Ошибка удаления блока: ' + ((res && res.error) || 'повторите'));
        }
      } catch (err) {
        state.blocks = prevBlocks;
        showToast('Сетевая ошибка удаления блока: ' + ((err && err.message) || 'повторите'));
      } finally {
        delBlkBtn.disabled = false;
      }
    };
  }
  function renderShopSwitcher() {
    const bar = document.getElementById('shop-switcher-bar');
    if (!bar) return;
    const activeShops = (state.shops || []).filter(s => s && s.active !== false);
    if (activeShops.length <= 1) { bar.style.display = 'none'; bar.innerHTML = ''; return; }
    bar.style.display = 'flex';
    const curCloudShop = (window.CoffeeCloudV93 && window.CoffeeCloudV93.getActiveShopId) ? window.CoffeeCloudV93.getActiveShopId() : 'illy_main';
    if (activeShopFilter !== 'all' && !activeShops.some(x => x.id === activeShopFilter)) {
      activeShopFilter = curCloudShop;
    }
    const btns = [{ id: 'all', name: '🌐 Вся сеть (' + activeShops.length + ')' }].concat(activeShops);
    bar.innerHTML = btns.map(s => `<button type="button" class="date-pill ${activeShopFilter===s.id?'active':''}" data-shop-sw="${esc(s.id)}">${s.id==='all'?'':'🏪 '}${esc(s.name)}</button>`).join('');
    bar.querySelectorAll('[data-shop-sw]').forEach(b => b.onclick = async () => {
      activeShopFilter = b.dataset.shopSw;
      try { localStorage.setItem('coffee_illy_shop_filter', activeShopFilter); } catch (_) {}
      const sel = activeShops.find(x => x.id === activeShopFilter);
      if (sel) {
        state.location = sel.name;
        if (window.CoffeeAdvisor && window.CoffeeAdvisor.clearCache) window.CoffeeAdvisor.clearCache();
        if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.setActiveShopId === 'function') {
          window.CoffeeCloudV93.setActiveShopId(sel.id);
        }
        showToast('🏪 Загружаем точку «' + sel.name + '»...');
        if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.pullNow === 'function') {
          try { await window.CoffeeCloudV93.pullNow(true); } catch (_) {}
        }
      } else {
        state.location = (activeShops[0] && activeShops[0].name) || 'ILLY';
        if (adminUnlocked) loadNetworkSummary(networkSummaryDays);
      }
      render();
    });
  }

  function renderVersionMismatchBanner() {
    const contentEl = document.getElementById('content');
    const wrapEl = contentEl ? contentEl.parentNode : null;
    if (!wrapEl) return;
    let bar = document.getElementById('dash-ver-mismatch-banner');
    const srvVer = String(state.serverVersion || '').trim().replace(/^v/i, '');
    const cliVer = String((window.COFFEE_CONFIG && window.COFFEE_CONFIG.APP_VERSION) || '').trim().replace(/^v/i, '');
    const semverRe = /^\d+\.\d+\.\d+$/;
    if (!semverRe.test(srvVer) || !semverRe.test(cliVer) || srvVer === cliVer) {
      if (bar) bar.remove();
      return;
    }
    const dismissKey = 'coffee_ver_mismatch_dismiss_' + srvVer + '_' + cliVer;
    try { if (sessionStorage.getItem(dismissKey) === '1') { if (bar) bar.remove(); return; } } catch (_) {}
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'dash-ver-mismatch-banner';
      bar.className = 'failed-ops-banner';
      bar.style.cssText = 'background:var(--warn-soft,rgba(154,91,0,0.14));border-color:var(--warn,#9A5B00);color:var(--warn,#9A5B00);';
      wrapEl.insertBefore(bar, contentEl);
    }
    bar.innerHTML = '<span>⚠️ Apps Script (v' + esc(srvVer) + ') отличается от интерфейса (v' + esc(cliVer) + ') — обновите Code.gs</span><button type="button" class="chip-btn" id="dash-ver-dismiss" aria-label="Скрыть">✕</button>';
    const dBtn = document.getElementById('dash-ver-dismiss');
    if (dBtn) dBtn.onclick = () => {
      try { sessionStorage.setItem(dismissKey, '1'); } catch (_) {}
      bar.remove();
    };
  }

  function render() {
    renderVersionMismatchBanner();
    if (!state.location || state.location === 'Кофейня №1') state.location = 'ILLY';
    document.getElementById('hdr-loc').textContent = state.location;
    const drawerLoc = document.getElementById('nav-drawer-loc');
    if (drawerLoc) drawerLoc.textContent = state.location;
    updateSyncPill();
    const _clkEl = document.getElementById('hdr-clock-txt') || document.getElementById('hdr-clock'); if (_clkEl) _clkEl.textContent = (window.CoffeeCloudV93 ? window.CoffeeCloudV93.localHHMM() : '');
    const lb = document.getElementById('btn-lock');
    lb.innerHTML = adminUnlocked ? '<svg class="ui-ico" viewBox="0 0 24 24"><rect width="14" height="10" x="5" y="11" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.6"/></svg><span class="pill-lbl"> Сессия</span>' : '<svg class="ui-ico" viewBox="0 0 24 24"><rect width="14" height="10" x="5" y="11" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><span class="pill-lbl"> Войти</span>';
    lb.className = 'chip-btn dash-icon-pill ' + (adminUnlocked ? 'good' : 'warn');

    if (state.dashboardLayout && typeof state.dashboardLayout === 'object' && Number(state.dashboardLayout.updatedAt) > Number(dashLayout.updatedAt || 0)) {
      dashLayout = normalizeDashLayout(state.dashboardLayout);
      try { localStorage.setItem(LAYOUT_STORE_KEY, JSON.stringify(dashLayout)); } catch (_) {}
    }
    const navDock = document.getElementById('dash-sticky-dock') || document.getElementById('admin-nav');
    const dateBarEl = document.getElementById('date-filter-bar');
    const navMenuBtn = document.getElementById('nav-menu-btn');
    const dateFilterBtn = document.getElementById('date-filter-btn');
    const layoutEditBtn = document.getElementById('btn-layout-edit');
    if (layoutEditBtn) {
      layoutEditBtn.style.display = adminUnlocked ? '' : 'none';
      layoutEditBtn.classList.toggle('accent', !!layoutEditMode);
    }
    document.body.classList.toggle('dash-locked', !adminUnlocked);
    if (!adminUnlocked) {
      closeNavDrawer();
      if (navDock) navDock.style.display = 'none';
      if (dateBarEl) dateBarEl.style.display = 'none';
      if (navMenuBtn) navMenuBtn.style.display = 'none';
      if (dateFilterBtn) dateFilterBtn.style.display = 'none';
      const rootEl = document.getElementById('content');
      if (rootEl) {
        rootEl.innerHTML = `
          <div class="card" id="dash-login-gate" style="max-width:440px;margin:28px auto;padding:22px;">
            <div style="text-align:center;margin-bottom:14px;">
              <div style="font-size:28px;margin-bottom:6px;">☕</div>
              <h2 class="card-title" style="font-size:20px;margin-bottom:4px;">Вход в панель управления · ${esc(state.location || 'ILLY')}</h2>
              <div class="card-sub">Выберите роль и введите PIN-код для загрузки живых данных из Google Таблицы</div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;" id="gate-role-tabs">
              <button type="button" class="chip-btn good" data-gate-role="admin" style="justify-content:center;padding:10px;">👑 Владелец</button>
              <button type="button" class="chip-btn" data-gate-role="manager" style="justify-content:center;padding:10px;">🧑‍💼 Управляющий</button>
            </div>
            <div class="field">
              <label for="gate-pin-in">PIN-код</label>
              <div style="display:flex;gap:6px;align-items:center;">
                <input id="gate-pin-in" type="password" inputmode="numeric" autocomplete="current-password" placeholder="Введите PIN-код" style="flex:1;" autofocus>
                <button type="button" class="chip-btn" id="gate-pin-eye" title="Показать/скрыть PIN" style="padding:8px 10px;">👁</button>
              </div>
            </div>
            <div id="gate-err" style="display:none;margin:0 0 10px;padding:9px 12px;border-radius:12px;background:rgba(217,45,32,.12);border:1px solid rgba(217,45,32,.35);color:var(--bad);font-size:12.5px;font-weight:600;"></div>
            <button type="button" class="btn-lg primary" id="gate-login-btn" style="width:100%;">Войти в панель управления</button>
            <div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;font-size:12.5px;color:var(--muted);">
              <span>Вход для бариста:</span>
              <a href="index.html" style="color:var(--accent);font-weight:600;text-decoration:none;">Открыть терминал бариста →</a>
            </div>
          </div>`;
        let gateRole = 'admin';
        const roleBtns = rootEl.querySelectorAll('[data-gate-role]');
        roleBtns.forEach(rb => rb.onclick = () => {
          gateRole = rb.dataset.gateRole || 'admin';
          roleBtns.forEach(x => x.classList.toggle('good', x === rb));
          const pi = document.getElementById('gate-pin-in');
          if (pi) pi.focus();
        });
        const eyeBtn = document.getElementById('gate-pin-eye');
        const pinIn = document.getElementById('gate-pin-in');
        if (eyeBtn && pinIn) eyeBtn.onclick = () => { pinIn.type = pinIn.type === 'password' ? 'text' : 'password'; pinIn.focus(); };
        const doGateLogin = async () => {
          const btn = document.getElementById('gate-login-btn');
          const errBox = document.getElementById('gate-err');
          const showGateErr = (m) => { if (errBox) { errBox.textContent = '⚠️ ' + m; errBox.style.display = 'block'; } showToast(m); };
          const entered = (pinIn && pinIn.value || '').trim();
          if (!entered) { showGateErr('Введите PIN-код'); return; }
          if (!window.CoffeeCloudV93 || !window.CoffeeCloudV93.authLogin) { showGateErr('Модуль синхронизации не загружен'); return; }
          if (typeof navigator !== 'undefined' && navigator.onLine === false) { showGateErr('Нет подключения к интернету'); return; }
          if (errBox) errBox.style.display = 'none';
          if (btn) { btn.disabled = true; btn.textContent = 'Проверка PIN...'; }
          try {
            const res = await window.CoffeeCloudV93.authLogin(gateRole, { pin: entered });
            if (res && res.ok && res.pinChangeRequired && gateRole === 'admin') {
              promptMandatoryAdminPinChange(entered);
              return;
            }
            if (res && res.ok === true && res.sessionToken) {
              adminUnlocked = true; adminAuthNeeded = false;
              showToast(gateRole === 'manager' ? '🔓 Вход управляющего выполнен' : '🔓 Вход владельца выполнен');
              if (cloudLoop && cloudLoop.pullNow) {
                try { await cloudLoop.pullNow(true); } catch (_) {}
              }
              render();
              return;
            }
            const errTxt = (res && res.offline) ? 'Сервер недоступен — проверьте интернет и URL GAS' : ((res && res.error) ? String(res.error).replace(/^[A-Z_]+:\s*/, '') : 'Неверный PIN-код');
            showGateErr(errTxt);
          } catch (err) {
            showGateErr('Сетевая ошибка входа: ' + ((err && err.message) || 'повторите'));
          } finally {
            if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Войти в панель управления'; }
          }
        };
        const loginBtn = document.getElementById('gate-login-btn');
        if (loginBtn) loginBtn.onclick = doGateLogin;
        if (pinIn) pinIn.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); doGateLogin(); } };
      }
      return;
    }
    const isManagerRole = state.sessionRole === 'manager';
    const managerHiddenTabs = ['sales', 'finances', 'settings', 'import', 'planning'];
    if (isManagerRole && managerHiddenTabs.includes(tab)) tab = 'overview';
    if (navMenuBtn) navMenuBtn.style.display = '';

    const rng = getActiveDateRange();
    renderDateBar(rng);
    renderShopSwitcher();
    const shopBarEl = document.getElementById('shop-switcher-bar');
    const dockHasVisible = (shopBarEl && shopBarEl.style.display !== 'none') || (dateBarEl && dateBarEl.style.display !== 'none');
    if (navDock) navDock.style.display = dockHasVisible ? '' : 'none';
    requestAnimationFrame(updateNavAmbientGlow);
    renderFailedOpsBanner();
    const fCash = (state.cash || []).filter(c => inDateRange(c.date, rng));
    const fExpenses = (state.expenses || []).filter(e => inDateRange(e.date, rng));
    const fChecklists = (state.checklists || []).filter(c => inDateRange(c.date, rng));
    const fIncidents = (state.incidents || []).filter(i => inDateRange(i.date, rng));
    const fSales = (state.salesLog || []).filter(s => inDateRange(s.date, rng));
    const fInvMoves = (state.inventoryMoves || []).filter(m => inDateRange(m.date, rng));
    const fExpiry = (state.expiryItems || []).filter(x => !x.date || inDateRange(x.date, rng) || inDateRange(x.expiresDate, rng));
    const fAudit = (state.auditLog || []).filter(a => !a.date || inDateRange(a.date, rng));
    const invAll = state.inventory || [];
    const lowStockCount = invAll.filter(it => Number(it.stock || 0) <= Number(it.minStock || 0)).length;

    const cashRev = (c) => {
      const r = Number(c && (c.revenue != null ? c.revenue : (c.total != null ? c.total : ((Number(c.cash)||0) + (Number(c.card)||0)))));
      return Number.isFinite(r) ? r : 0;
    };
    fCash.forEach(c => { if (c && (c.revenue == null || isNaN(Number(c.revenue)))) c.revenue = cashRev(c); });
    const totalRev = fCash.reduce((a,c)=>a+cashRev(c),0);
    const totalExp = fExpenses.reduce((a,e)=>a+e.amount,0);
    const allOpenIncidents = (state.incidents || []).filter(i => i && !isIncidentResolved(i));
    const openIncs = allOpenIncidents.length;
    const salesQtyTotal = fSales.reduce((a, s) => a + (Number(s.qty) || 0), 0);
    document.getElementById('cnt-chk').textContent = fChecklists.length;
    document.getElementById('cnt-fin').textContent = fCash.length;
    document.getElementById('cnt-inc').textContent = openIncs;
    const csEl = document.getElementById('cnt-sales'); if (csEl) csEl.textContent = salesQtyTotal || fSales.length;
    const cwEl = document.getElementById('cnt-wh'); if (cwEl) { cwEl.textContent = lowStockCount ? ('!' + lowStockCount) : invAll.length; cwEl.className = 'badge ' + (lowStockCount ? 'bad' : ''); }
    const advLive = (window.CoffeeAdvisor && typeof window.CoffeeAdvisor.analyze === 'function')
      ? window.CoffeeAdvisor.analyze(state, { managerOnly: isManagerRole, todayIso: getTodayISO() })
      : null;
    const advAlertCount = advLive ? (advLive.insights || []).filter(x => x.severity === 'critical' || x.severity === 'warn').length : 0;
    const cAdvEl = document.getElementById('cnt-adv');
    if (cAdvEl) {
      cAdvEl.textContent = advAlertCount || (advLive ? (advLive.insights || []).length : 0);
      cAdvEl.className = 'badge ' + (advAlertCount ? 'warn' : 'accent');
    }
    const tmMeta = TAB_META[tab] || TAB_META.overview;
    const navLblEl = document.getElementById('nav-current-lbl');
    if (navLblEl) navLblEl.innerHTML = tmMeta.ico + ' <span class="nav-current-name">' + esc(tmMeta.label) + '</span>';
    applyNavLayout();
    if (isManagerRole && adminUnlocked) {
      lb.innerHTML = '<svg class="ui-ico" viewBox="0 0 24 24"><rect width="14" height="10" x="5" y="11" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.6"/></svg><span class="pill-lbl"> ' + esc(state.sessionName || 'Управляющий') + '</span>';
    }

    const root = document.getElementById('content');
    if (tab === 'overview') {
      const syncBanner = !state.liveConnected
        ? `<div class="card-soft" style="margin-bottom:14px;border:1px solid var(--accent);display:flex;justify-content:space-between;align-items:center;gap:10px;"><span>🔄 Загружаем актуальные данные из Google Таблицы Coffee_illy...</span></div>`
        : (adminAuthNeeded
          ? `<div class="card-soft" style="margin-bottom:14px;border:1px solid var(--warn);display:flex;justify-content:space-between;align-items:center;gap:10px;"><span>🔒 Войдите по PIN владельца, чтобы подтянуть живую кассу, расходы и поломки из Google Таблицы.</span><button class="chip-btn accent" id="ov-unlock">Войти по PIN</button></div>`
          : '');
      const buildExecutive7DayBriefHtml = (managerOnly) => {
        const chksP = fChecklists;
        const lateP = chksP.filter(c => c.isLate).length;
        const probP = chksP.reduce((a, c) => a + (Number(c.problems) || 0), 0);
        let reworkP = 0;
        chksP.forEach(c => {
          (Array.isArray(c.photos) ? c.photos : []).forEach(u => {
            const rv = getPhotoReview(u);
            if (rv && rv.status === 'rework') reworkP++;
          });
        });
        const flags = [];
        if (lateP > 0) flags.push({ tab: 'checklists', label: `⏰ ${lateP}`, title: `Опозданий: ${lateP}`, cls: 'bad' });
        if (reworkP > 0) flags.push({ tab: 'checklists', label: `↩️ ${reworkP}`, title: `Фото на переделку: ${reworkP}`, cls: 'bad' });
        if (openIncs > 0) flags.push({ tab: 'incidents', label: `🔧 ${openIncs}`, title: `Открытые поломки: ${openIncs}`, cls: 'bad' });
        if (lowStockCount > 0) flags.push({ tab: 'warehouse', label: `📦 ${lowStockCount}`, title: `Склад ниже минимума: ${lowStockCount}`, cls: 'warn' });
        if (!managerOnly) {
          const revP = fCash.reduce((a, c) => a + cashRev(c), 0);
          const posP = fSales.reduce((a, s) => a + (Number(s.sum) || 0), 0);
          if (fCash.length > 0 && fSales.length > 0 && Math.abs(revP - posP) > 5) {
            const dStr = fmtRub(revP - posP);
            flags.push({ tab: 'finances', label: `💸 ${dStr}`, title: `Расхождение POS/Касса: ${dStr}`, cls: 'warn' });
          }
        }
        const activeStaff = (state.staff || []).filter(s => s && s.active !== false);
        const byBarista = activeStaff.map(s => {
          const nm = String(s.name || '').trim();
          const mine = chksP.filter(c => String(c.who || '').trim().toLowerCase() === nm.toLowerCase());
          const myLate = mine.filter(c => c.isLate).length;
          const myProb = mine.reduce((a, c) => a + (Number(c.problems) || 0), 0);
          return { name: nm, done: mine.length, late: myLate, prob: myProb };
        }).sort((a, b) => (b.done - a.done) || (a.late - b.late));
        const leader = byBarista.find(x => x.done > 0 && x.late === 0) || null;
        return `<div class="card dash-widget" data-widget-id="brief" data-widget-title="⚡ Сводка и флаги" id="exec-7day-brief" style="margin-bottom:14px;">
          <div class="card-head" style="margin-bottom:8px;">
            <div>
              <h2 class="card-title" title="${esc(rng.label)}"><span class="apple-status-dot ${flags.length ? 'is-critical' : 'is-good'}"></span>⚡ ${esc(rng.short || rng.label)}</h2>
              <div class="card-sub">✅ ${chksP.length} · ⏰ <b style="color:${lateP?'var(--bad)':'var(--good)'}">${lateP}</b> · ⚠️ ${probP}${leader ? ` · 🏆 <b>${esc(leader.name)}</b> (${leader.done})` : ''}</div>
            </div>
            <span class="badge ${flags.length ? 'bad' : 'good'}">${flags.length ? `🚩 ${flags.length}` : '✅'}</span>
          </div>
          ${flags.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:${byBarista.length ? '10px' : '0'};">
            ${flags.map(f => `<button type="button" class="chip-btn ${f.cls}" data-flag-tab="${esc(f.tab)}" title="${esc(f.title || f.label)}">${esc(f.label)}</button>`).join('')}
          </div>` : ''}
          ${byBarista.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:6px;">
            ${byBarista.map(b => `<div class="card-soft" style="padding:8px 10px;">
              <div style="font-weight:700;font-size:13px;display:flex;justify-content:space-between;gap:4px;"><span>${esc(b.name)}${leader && leader.name===b.name ? ' 🏆' : ''}</span><span class="badge ${b.late ? 'bad' : (b.done ? 'good' : '')}">${b.done}</span></div>
              <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">⏰ <b style="color:${b.late?'var(--bad)':'inherit'}">${b.late}</b> · ⚠️ ${b.prob}</div>
            </div>`).join('')}
          </div>` : ''}
        </div>`;
      };
      const bindExecBriefFlags = () => {
        root.querySelectorAll('[data-flag-tab]').forEach(btn => {
          btn.onclick = () => {
            const target = btn.dataset.flagTab;
            if (target) { tab = target; render(); }
          };
        });
      };
      const openPlanCalibrationModal = (advData) => guard('Калибровка планов Пн–Вс', () => {
        const rows = (advData && Array.isArray(advData.weekdayStats) ? advData.weekdayStats : []).filter(w => !w.isDayOff);
        openModal('✨ Калибровка планов по факту (Пн–Вс)', `
          <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">Рекомендованные цели (+5% к реальному факту по каждому дню недели). Выходные и график бариста сохраняются без изменений.</div>
          <div class="tbl-wrap" style="margin-bottom:14px;"><table><thead><tr><th>День</th><th>Факт</th><th>Было</th><th>Станет</th><th>Чеки</th><th>Ср. чек</th></tr></thead><tbody>
            ${rows.map(w => `<tr>
              <td><b>${esc(w.day)}</b></td>
              <td>${fmtRub(w.avgRev)}</td>
              <td style="color:var(--muted);">${fmtRub(w.curPlanRev)}</td>
              <td><b style="color:var(--good);">${fmtRub(w.recPlanRev)}</b></td>
              <td>${w.curPlanChecks} → <b>${w.recPlanChecks}</b></td>
              <td>${w.curPlanAvg} → <b>${w.recPlanAvg} ₽</b></td>
            </tr>`).join('')}
          </tbody></table></div>
          <button type="button" class="btn-lg primary" id="adv-apply-plans-btn">💾 Применить планы в Google Таблицу</button>
        `);
        const applyBtn = document.getElementById('adv-apply-plans-btn');
        if (applyBtn) applyBtn.onclick = async () => {
          applyBtn.disabled = true;
          applyBtn.textContent = 'Сохранение...';
          const prevPlans = (state.plans || []).map(x => Object.assign({}, x));
          const byDay = {};
          rows.forEach(w => { byDay[w.day] = w; });
          const plansObj = {};
          const rosterObj = {};
          state.plans = (state.plans || []).map(p => {
            const w = byDay[p.day];
            const isOff = /^выходной$/i.test(String(p.roster || '').trim());
            const next = Object.assign({}, p);
            if (w && !isOff) {
              next.rev = w.recPlanRev;
              next.revenue = w.recPlanRev;
              next.checks = w.recPlanChecks;
              next.avg = w.recPlanAvg;
              next.avgCheck = w.recPlanAvg;
            }
            plansObj[next.day] = {
              revenue: isOff ? 0 : (Number(next.rev || next.revenue || 2200) || 0),
              avgCheck: isOff ? 0 : (Number(next.avg || next.avgCheck || 35) || 0),
              checks: isOff ? 0 : (Number(next.checks || 70) || 0)
            };
            rosterObj[next.day] = String(next.roster || '').trim();
            return next;
          });
          try {
            let res = { ok: true, queued: true };
            if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.saveDailyPlans === 'function') {
              window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
              res = await window.CoffeeCloudV93.saveDailyPlans(plansObj, rosterObj);
            }
            if (res && (res.ok || res.queued)) {
              saveSharedState(state, 'Администратор', 'Калибровка планов Пн–Вс через Советник');
              closeModal();
              showToast(res.queued ? '✓ Планы обновлены (в очереди)' : '✓ Планы откалиброваны в Google Таблице!');
              render();
            } else {
              state.plans = prevPlans;
              showToast('Ошибка сохранения: ' + ((res && res.error) || 'проверьте вход'));
            }
          } catch (err) {
            state.plans = prevPlans;
            showToast('Сетевая ошибка сохранения планов');
          } finally {
            if (applyBtn && applyBtn.isConnected) { applyBtn.disabled = false; applyBtn.textContent = '💾 Применить планы в Google Таблицу'; }
          }
        };
      });
      const buildOverviewAdvisorHtml = (advData) => {
        if (!advData) return '';
        const top3 = (advData.insights || []).slice(0, 3);
        const scCls = advData.healthScore >= 80 ? 'is-good' : (advData.healthScore >= 60 ? 'is-warn' : '');
        return `<div class="card dash-widget" data-widget-id="advisor" data-widget-title="🧠 Советник владельца" style="margin-bottom:14px;">
          <div class="card-head" style="margin-bottom:8px;">
            <div>
              <h2 class="card-title">🧠 Советник владельца</h2>
              <div class="card-sub">${advData.potentialMonthlyRub > 0 ? `Потенциал роста: <b style="color:var(--good);">+${fmtRub(advData.potentialMonthlyRub)}/мес</b> · ` : ''}Анализ по ${advData.summary.totalDays || 0} сменам</div>
            </div>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <span class="adv-score-badge ${scCls}">${advData.healthScore}/100</span>
              <button type="button" class="chip-btn accent" id="ov-open-advisor">Разбор →</button>
            </div>
          </div>
          ${top3.length ? `<div class="stack" style="gap:8px;">
            ${top3.map(it => `<div class="adv-card is-${esc(it.severity)}">
              <div class="adv-card-head">
                <div class="adv-card-title"><span class="apple-status-dot is-${it.severity==='critical'?'critical':(it.severity==='warn'?'warn':(it.severity==='growth'?'good':'accent'))}"></span>${esc(it.title)}</div>
                ${it.cta ? (it.cta.type === 'calibrate_plans'
                  ? `<button type="button" class="chip-btn accent" data-adv-action="calibrate_plans" style="padding:3px 9px;font-size:11.5px;">${esc(it.cta.label)}</button>`
                  : `<button type="button" class="chip-btn" data-adv-tab="${esc(it.cta.tab)}" style="padding:3px 9px;font-size:11.5px;">${esc(it.cta.label)}</button>`) : ''}
              </div>
              <div class="adv-card-metric">${esc(it.metric)}</div>
            </div>`).join('')}
          </div>` : `<div style="font-size:13px;color:var(--muted);">Критичных отклонений нет — кофейня работает ровно.</div>`}
        </div>`;
      };
      const bindAdvisorQuickCtas = (advData) => {
        const goAdv = document.getElementById('ov-open-advisor');
        if (goAdv) goAdv.onclick = () => { tab = 'advisor'; render(); window.scrollTo(0, 0); };
        root.querySelectorAll('[data-adv-tab]').forEach(b => {
          b.onclick = () => {
            const tgt = b.dataset.advTab;
            if (tgt) { tab = tgt; render(); window.scrollTo(0, 0); }
          };
        });
        root.querySelectorAll('[data-adv-action="calibrate_plans"]').forEach(b => {
          b.onclick = () => openPlanCalibrationModal(advData);
        });
      };
      if (isManagerRole) {
        const onShiftNow = Object.values(state.staffPresence || {}).filter(p => p && p.status === 'on_shift').length;
        const lateChks = fChecklists.filter(c => c.isLate).length;
        root.innerHTML = `${syncBanner}${buildExecutive7DayBriefHtml(true)}${buildOverviewAdvisorHtml(advLive)}
          <div class="card-soft dash-widget" data-widget-id="mgr_bar" data-widget-title="👤 Панель управляющего" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
            <span>👤 <b>${esc(state.sessionName || 'Управляющий')}</b></span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="chip-btn accent" id="mgr-go-audit">📋 Инвентаризация</button>
              <button type="button" class="chip-btn" id="mgr-go-chk">✅ Чек-листы</button>
              <button type="button" class="chip-btn" id="mgr-go-inc">🔧 Поломки</button>
            </div>
          </div>
          <div class="dash-widget" data-widget-id="kpi" data-widget-title="📌 Ключевые KPI"><div class="kpi-grid">
            <div class="kpi"><div class="kpi-lbl">✅ Чек-листы</div><div class="kpi-val">${fChecklists.length}</div><div class="kpi-meta">⏰ ${lateChks}</div></div>
            <div class="kpi"><div class="kpi-lbl">📦 Склад ILLY</div><div class="kpi-val" style="color:${lowStockCount?'var(--bad)':'var(--good)'}">${invAll.length}</div><div class="kpi-meta">🔴 ${lowStockCount}</div></div>
            <div class="kpi"><div class="kpi-lbl">🔧 Поломки</div><div class="kpi-val" style="color:${openIncs?'var(--warn)':'var(--good)'}">${openIncs}</div><div class="kpi-meta">📅 ${fIncidents.length}</div></div>
            <div class="kpi"><div class="kpi-lbl">👥 На смене</div><div class="kpi-val" style="color:var(--accent)">${onShiftNow}</div><div class="kpi-meta">👤 ${state.staff.filter(s=>s.active!==false).length}</div></div>
          </div></div>`;
        const b1 = document.getElementById('mgr-go-audit'); if (b1) b1.onclick = () => { tab = 'warehouse'; render(); openInventoryAuditModal(); };
        const b2 = document.getElementById('mgr-go-chk'); if (b2) b2.onclick = () => { tab = 'checklists'; render(); };
        const b3 = document.getElementById('mgr-go-inc'); if (b3) b3.onclick = () => { tab = 'incidents'; render(); };
        bindExecBriefFlags();
        bindAdvisorQuickCtas(advLive);
        const uBtn = document.getElementById('ov-unlock'); if (uBtn) uBtn.onclick = () => guard('Вход', () => {});
        applyTabLayout(root, 'overview');
        return;
      }
      const todayPlan = getDayPlan(getTodayISO());
      const pp = computePeriodPlan(rng, fCash);
      const totalPlanRev = pp.periodRev;
      const totalChecks = fCash.reduce((a, c) => a + (Number(c.checks) || 0), 0);
      const totalPlanChecks = pp.periodChecks;
      const actualAvgCheck = totalChecks > 0 ? Math.round(totalRev / totalChecks) : 0;
      const targetAvgCheck = pp.periodAvg || todayPlan.avg;
      const revPlanPct = pct1(totalRev, totalPlanRev);
      const checksPlanPct = pct1(totalChecks, totalPlanChecks);
      const sortedCash = fCash.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const effectiveSpan = rng.spanDays || (sortedCash.length > 1
        ? Math.max(1, Math.round((new Date(sortedCash[sortedCash.length - 1].date + 'T12:00:00') - new Date(sortedCash[0].date + 'T12:00:00')) / 86400000) + 1)
        : 1);
      const effGran = chartGranularity === 'auto'
        ? (effectiveSpan > 120 && sortedCash.length > 35 ? 'month' : (effectiveSpan > 31 && sortedCash.length > 18 ? 'week' : 'day'))
        : chartGranularity;
      const monthNamesRu = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];
      const monthNamesRuFull = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];
      function buildChartSeries(list, gran) {
        if (gran === 'day') {
          return list.map(c => {
            const revVal = cashRev(c);
            const dp = getDayPlan(c.date);
            const avgC = c.checks ? Math.round(revVal / c.checks) : 0;
            const pct = fmtPct1(pct1(revVal, dp.rev));
            const iso = String(c.date || '').slice(0, 10);
            return {
              gran: 'day',
              from: iso,
              to: iso,
              fullTitle: dp.day + ', ' + fmtDateRu(iso),
              label: dp.day + ' ' + iso.slice(8) + '.' + iso.slice(5, 7),
              rev: revVal,
              plan: dp.rev,
              hit: revVal >= dp.rev,
              shifts: 1,
              tip: `${dp.day} ${fmtDateRu(iso)} · Выручка: ${fmtRub(revVal)} / ${fmtRub(dp.rev)} (${pct}) · Чеки: ${c.checks}/${dp.checks} · Ср. чек: ${avgC} ₽ (нажмите для деталей)`
            };
          });
        }
        const map = new Map();
        list.forEach(c => {
          const revVal = cashRev(c);
          const dp = getDayPlan(c.date);
          const dt = new Date(c.date + 'T12:00:00');
          let key = c.date.slice(0, 7);
          let lbl = (monthNamesRu[dt.getMonth()] || '') + ' ' + String(dt.getFullYear()).slice(2);
          let fromIso = key + '-01';
          const lastD = new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
          let toIso = key + '-' + String(lastD.getDate()).padStart(2, '0');
          let fullTitle = (monthNamesRuFull[dt.getMonth()] || lbl) + ' ' + dt.getFullYear();
          if (gran === 'week') {
            const dayIdx = (dt.getDay() + 6) % 7;
            const mon = new Date(dt.getTime() - dayIdx * 86400000);
            const sun = new Date(mon.getTime() + 6 * 86400000);
            key = formatLocalISO(mon);
            fromIso = key;
            toIso = formatLocalISO(sun);
            lbl = String(mon.getDate()).padStart(2, '0') + '.' + String(mon.getMonth() + 1).padStart(2, '0') + '–' + String(sun.getDate()).padStart(2, '0') + '.' + String(sun.getMonth() + 1).padStart(2, '0');
            fullTitle = 'Неделя ' + lbl + '.' + sun.getFullYear();
          }
          const cur = map.get(key) || { key, gran, from: fromIso, to: toIso, fullTitle, label: lbl, rev: 0, plan: 0, checks: 0, shifts: 0 };
          cur.rev += revVal;
          cur.plan += dp.rev;
          cur.checks += (Number(c.checks) || 0);
          cur.shifts += 1;
          map.set(key, cur);
        });
        return Array.from(map.values()).map(g => {
          const pct = fmtPct1(pct1(g.rev, g.plan));
          const avgC = g.checks > 0 ? Math.round(g.rev / g.checks) : 0;
          return {
            gran: g.gran,
            from: g.from,
            to: g.to,
            fullTitle: g.fullTitle,
            label: g.label,
            rev: g.rev,
            plan: g.plan,
            hit: g.rev >= g.plan,
            shifts: g.shifts,
            tip: `${g.label} (${g.shifts} смен) · Выручка: ${fmtRub(g.rev)} / План: ${fmtRub(g.plan)} (${pct}) · Чеки: ${g.checks} · Ср. чек: ${avgC} ₽ (нажмите для деталей)`
          };
        });
      }
      const chartPts = buildChartSeries(sortedCash, effGran);
      const refPlanVal = effGran === 'day'
        ? todayPlan.rev
        : (chartPts.length ? Math.round(chartPts.reduce((a, p) => a + p.plan, 0) / chartPts.length) : todayPlan.rev);
      const maxRev = Math.max(refPlanVal, ...chartPts.map(p => p.rev), 1);
      const avgBucketRev = chartPts.length ? Math.round(chartPts.reduce((a, p) => a + p.rev, 0) / chartPts.length) : 0;
      const planTrackPct = Math.min(92, Math.max(8, Math.round((refPlanVal / maxRev) * 100)));
      const chartTitle = effGran === 'month' ? 'Динамика выручки по месяцам' : (effGran === 'week' ? 'Динамика выручки по неделям' : 'Динамика выручки по дням');
      const planRefLabel = effGran === 'day' ? `План (${todayPlan.day}): ${fmtRub(refPlanVal)}` : `Ср. план: ${fmtRub(refPlanVal)}`;
      const buildNetworkHubHtml = () => {
        const activeShops = (state.shops || []).filter(s => s && s.active !== false);
        if (activeShops.length < 2 || activeShopFilter !== 'all' || isManagerRole || !adminUnlocked) return '';
        if (!networkSummaryCache && !networkSummaryLoading) {
          setTimeout(() => loadNetworkSummary(networkSummaryDays), 0);
        }
        const ns = networkSummaryCache;
        const tot = (ns && ns.totals) || null;
        return `<div class="card dash-widget" data-widget-id="network_hub" data-widget-title="🌐 Сводка по всей сети" style="margin-bottom:14px;">
          <div class="card-head" style="margin-bottom:8px;">
            <div>
              <h2 class="card-title"><span class="apple-status-dot is-accent"></span>🌐 Сводка по сети (${activeShops.length} точек)</h2>
              <div class="card-sub">${ns ? `Период: ${ns.days ? ns.days + ' дн.' : 'Всё время'} · обновлено в ${esc(ns.generatedAt || '')}` : 'Загружаем сводку по таблицам точек...'}</div>
            </div>
            <div style="display:flex;gap:4px;flex-wrap:wrap;">
              ${[[7,'7 дн.'],[30,'30 дн.'],[0,'Всё время']].map(([d,lbl]) => `<button type="button" class="chip-btn ${networkSummaryDays===d?'accent':''}" data-net-days="${d}" style="padding:4px 8px;font-size:11.5px;">${lbl}</button>`).join('')}
              <button type="button" class="chip-btn" id="btn-net-refresh" style="padding:4px 8px;font-size:11.5px;">↻</button>
            </div>
          </div>
          ${tot ? `
            <div class="kpi-grid" style="margin-bottom:10px;">
              <div class="kpi"><div class="kpi-lbl">💰 Выручка сети</div><div class="kpi-val">${fmtRub(tot.totalRev)}</div><div class="kpi-meta">План: <b>${fmtPct1(tot.networkPlanPct)}</b></div></div>
              <div class="kpi"><div class="kpi-lbl">🧾 Чеки · ср. чек</div><div class="kpi-val">${tot.weightedAvgCheck} ₽</div><div class="kpi-meta">Чеков: <b>${tot.totalChecks}</b></div></div>
              <div class="kpi"><div class="kpi-lbl">🔧 Поломки</div><div class="kpi-val" style="color:${tot.totalOpenIncidents?'var(--bad)':'var(--good)'}">${tot.totalOpenIncidents}</div><div class="kpi-meta">📦 Склад мин.: ${tot.totalLowStock}</div></div>
            </div>
            <div class="tbl-wrap"><table><thead><tr><th>Точка</th><th>Выручка</th><th>План</th><th>Чеков / ⌀</th><th>Поломки</th><th></th></tr></thead><tbody>
              ${(ns.shops || []).map(sh => `<tr>
                <td><b>${esc(sh.name)}</b> ${sh.isSharded?'<span class="badge good" title="Отдельная Google Таблица">🟢 Шард</span>':''}</td>
                <td><b>${fmtRub(sh.rev)}</b></td>
                <td><span class="badge ${sh.planPct>=100?'good':'warn'}">${fmtPct1(sh.planPct)}</span></td>
                <td>${sh.checks} · ${sh.avgCheck} ₽</td>
                <td>${sh.openIncidents ? `<span class="badge bad">${sh.openIncidents}</span>` : '0'}</td>
                <td><button type="button" class="chip-btn accent" data-net-open="${esc(sh.id)}" style="padding:3px 9px;font-size:11.5px;">Открыть →</button></td>
              </tr>`).join('')}
            </tbody></table></div>
          ` : `<div style="font-size:13px;color:var(--muted);padding:6px 0;">⏳ Собираем показатели со всех точек сети...</div>`}
        </div>`;
      };
      root.innerHTML = syncBanner + buildNetworkHubHtml() + buildExecutive7DayBriefHtml(false) + buildOverviewAdvisorHtml(advLive) + `
        <div class="dash-widget" data-widget-id="kpi" data-widget-title="📌 Ключевые KPI"><div class="kpi-grid">
          <div class="kpi"><div class="kpi-lbl">💰 Выручка (${fCash.length})</div><div class="kpi-val">${fmtRub(totalRev)}</div><div class="kpi-meta">🎯 ${fmtRub(totalPlanRev)} (<b style="color:${revPlanPct>=100?'var(--good)':'var(--accent)'}">${fmtPct1(revPlanPct)}</b>) · ${esc(todayPlan.day)} ${fmtRub(todayPlan.rev)}</div></div>
          <div class="kpi"><div class="kpi-lbl">🧾 Чеки · ср. чек</div><div class="kpi-val" style="color:${actualAvgCheck>=targetAvgCheck?'var(--good)':'var(--accent)'}">${actualAvgCheck} ₽</div><div class="kpi-meta">🧾 <b>${totalChecks}</b>/${totalPlanChecks} (${fmtPct1(checksPlanPct)}) · ≥ ${todayPlan.avg} ₽</div></div>
          <div class="kpi"><div class="kpi-lbl">📉 Остаток</div><div class="kpi-val" style="color:var(--good)">${fmtRub(totalRev-totalExp)}</div><div class="kpi-meta">💸 ${fmtRub(totalExp)} · ✅ ${fChecklists.length}</div></div>
          <div class="kpi"><div class="kpi-lbl">🔧 Поломки</div><div class="kpi-val" style="color:${openIncs?'var(--bad)':'var(--good)'}">${openIncs}</div><div class="kpi-meta">📅 ${fIncidents.length} · 📝 ${state.tasks.length}</div></div>
        </div></div>
        <div class="card dash-widget" data-widget-id="chart" data-widget-title="📈 Динамика выручки" style="margin-bottom:16px;">
          <div class="card-head">
            <div>
              <h2 class="card-title">${chartTitle}</h2>
              <div class="card-sub">${planRefLabel} · ⌀ ${fmtRub(avgBucketRev)} · ↑ ${fmtRub(maxRev)}</div>
            </div>
            <div class="chart-ctrl">
              <div class="chart-gran" id="chart-gran-ctrl">
                <button class="${chartGranularity==='auto'?'active':''}" data-cg="auto">Авто</button>
                <button class="${chartGranularity==='day'?'active':''}" data-cg="day">Дни</button>
                <button class="${chartGranularity==='week'?'active':''}" data-cg="week">Недели</button>
                <button class="${chartGranularity==='month'?'active':''}" data-cg="month">Месяцы</button>
              </div>
              <div style="display:flex;gap:10px;align-items:center;font-size:11.5px;color:var(--muted);flex-wrap:wrap;">
                <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--good);margin-right:4px;"></span>План выполнен</span>
                <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:var(--accent);margin-right:4px;"></span>Ниже плана</span>
              </div>
            </div>
          </div>
          <div class="chart-scroll">
            <div class="chart-wrap">
              ${chartPts.length ? `<div class="chart-plan-line" style="bottom:calc(28px + ${planTrackPct}% * 0.72)"><span class="chart-plan-lbl">${esc(planRefLabel)}</span></div>` : ''}
              ${chartPts.length ? chartPts.map((p, idx) => {
                const hPct = p.rev > 0 ? Math.max(8, Math.round((p.rev / maxRev) * 100)) : 4;
                return `<div class="bar-col" data-bar-idx="${idx}" role="button" tabindex="0" title="${esc(p.tip)}"><div class="bar-val">${p.rev.toLocaleString('ru-RU')} ₽</div><div class="bar-track"><div class="bar-fill ${p.hit?'hit':''}" style="height:${hPct}%;"></div></div><div class="bar-dt">${esc(p.label)}</div></div>`;
              }).join('') : `<div style="width:100%;text-align:center;color:var(--muted);font-size:13px;padding:48px 0;">Нет закрытых смен за выбранный период (${esc(rng.label)})</div>`}
            </div>
          </div>
        </div>
        ${(() => {
          const posRev = fSales.reduce((a, s) => a + (Number(s.sum) || 0), 0);
          const posQty = fSales.reduce((a, s) => a + (Number(s.qty) || 0), 0);
          const hasDayCsv = c => (Array.isArray(c.csvHashes) && c.csvHashes.length > 0) || c.hasProducts === true || (Array.isArray(c.products) && c.products.length > 0);
          const csvShiftCount = fCash.filter(hasDayCsv).length;
          const manualCash = fCash.filter(c => !hasDayCsv(c));
          const manualRev = manualCash.reduce((a, c) => a + (Number(c.revenue) || 0), 0);
          const diff = totalRev - posRev;
          const covPct = Math.min(100, pct1(posRev, totalRev));
          const diffStr = (diff > 0 ? '+' : '') + fmtRub(diff);
          const diffCol = Math.abs(diff) <= 5 ? 'var(--good)' : 'var(--warn)';
          return `<div class="card dash-widget" data-widget-id="pos_diff" data-widget-title="⚖️ POS vs Касса" style="margin-bottom:16px;">
            <div class="card-head"><div><h2 class="card-title">⚖️ POS vs Касса</h2></div></div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;">
              <div class="card-soft">
                <div class="kpi-lbl">Из POS-отчётов (CSV)</div>
                <div style="font-size:20px;font-weight:800;margin:4px 0;">${fmtRub(posRev)}</div>
                <div class="kpi-meta">Позиций: ${posQty} шт. · Смен CSV: ${csvShiftCount}</div>
              </div>
              <div class="card-soft">
                <div class="kpi-lbl">Касса (всего / вручную)</div>
                <div style="font-size:20px;font-weight:800;margin:4px 0;">${fmtRub(totalRev)}</div>
                <div class="kpi-meta">Ручной ввод: ${fmtRub(manualRev)} (${manualCash.length} смен)</div>
              </div>
              <div class="card-soft">
                <div class="kpi-lbl">Расхождение / совпадение</div>
                <div style="font-size:20px;font-weight:800;margin:4px 0;color:${diffCol};">${diffStr}</div>
                <div class="kpi-meta">Покрытие CSV: <b>${fmtPct1(covPct)}</b></div>
              </div>
            </div>
          </div>`;
        })()}
        <div class="card dash-widget" data-widget-id="team_shift" data-widget-title="👥 Команда на смене">
          <div class="card-head"><div><h2 class="card-title">Команда на смене</h2></div></div>
          <div class="stack">
            ${state.staff.filter(s=>s.active!==false).map(s => {
              const pr = (state.staffPresence || {})[s.name];
              const isOn = !!(pr && pr.status === 'on_shift');
              const doneToday = (state.checklists || []).filter(c => c && String(c.date || '').slice(0, 10) === getTodayISO() && String(c.who || '').trim().toLowerCase() === String(s.name || '').trim().toLowerCase()).length;
              const openBlocksCnt = Math.max(1, state.blocks.filter(b => !b.isCash && b.active !== false).length);
              const pct = Math.min(100, Math.round((doneToday / openBlocksCnt) * 100));
              return `<div class="row-item"><div class="row-main">
                <div class="row-title">${esc(s.name)} <span class="badge">${esc(s.role)}</span> ${isOn ? `<span class="badge good">🟢 На работе с ${esc(pr.checkedInAt || '')}</span>` : '<span class="badge">⚪ Не на смене</span>'} ${s.tgId ? `<span class="badge accent">${esc(s.tgId)}</span>`:'<span class="badge warn">Без TG ID</span>'}</div>
                <div class="row-sub">Сдано чек-листов сегодня: <b>${doneToday}/${openBlocksCnt}</b>${(state.liveProgress && state.liveProgress[s.name]) ? (' · Сейчас: «' + esc(state.liveProgress[s.name].block) + '» ' + state.liveProgress[s.name].done + '/' + state.liveProgress[s.name].total) : ''}${isOn && pr.source ? ' · Вход: ' + esc(pr.source) : ''}</div>
                <div class="pbar ${pct===100?'good':''}"><div style="width:${pct}%"></div></div>
              </div></div>`;
            }).join('')}
          </div>
        </div>`;
      bindExecBriefFlags();
      const openChartBucketModal = (pt) => {
        if (!pt || !pt.from || !pt.to) return;
        const inB = (dt) => { const d = String(dt || '').slice(0, 10); return d >= pt.from && d <= pt.to; };
        const bCash = (state.cash || []).filter(c => inB(c.date)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
        const bExp = (state.expenses || []).filter(e => inB(e.date));
        const bChks = (state.checklists || []).filter(c => inB(c.date));
        const bIncs = (state.incidents || []).filter(i => inB(i.date));
        const bSales = (state.salesLog || []).filter(s => inB(s.date));

        const rev = bCash.reduce((a, c) => a + cashRev(c), 0);
        const cashSum = bCash.reduce((a, c) => a + (Number(c.cash) || 0), 0);
        const cardSum = bCash.reduce((a, c) => a + (Number(c.card) || 0), 0);
        const checksSum = bCash.reduce((a, c) => a + (Number(c.checks) || 0), 0);
        const woSum = bCash.reduce((a, c) => a + (Number(c.writeoff) || 0), 0);
        const expSum = bExp.reduce((a, e) => a + (Number(e.amount) || 0), 0);
        const net = rev - expSum;
        const avgC = checksSum > 0 ? Math.round(rev / checksSum) : 0;
        const bPlanObj = computePeriodPlan({ from: pt.from, to: pt.to }, bCash);
        const planRev = bPlanObj.periodRev || pt.plan || 0;
        const planPct = pct1(rev, planRev);
        const cashPct = pct1(cashSum, rev);
        const cardPct = rev > 0 ? Math.round((100 - cashPct) * 10) / 10 : 0;

        // Top items from POS salesLog for this bucket
        const prodMap = {};
        bSales.forEach(s => {
          const nm = String(s.item || s.name || 'Позиция').trim();
          const cur = prodMap[nm] || (prodMap[nm] = { name: nm, qty: 0, sum: 0 });
          cur.qty += (Number(s.qty) || 0);
          cur.sum += (Number(s.sum) || 0);
        });
        const topProds = Object.values(prodMap).sort((a, b) => b.sum - a.sum).slice(0, 8);
        const maxProdSum = topProds.length ? Math.max(topProds[0].sum, 1) : 1;

        const shiftsHtml = bCash.length ? bCash.map(c => {
          const r = cashRev(c);
          const dp = getDayPlan(c.date);
          const aC = c.checks ? Math.round(r / c.checks) : 0;
          return `<div class="card-soft" style="padding:8px 10px;font-size:12.5px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
              <div><b>${fmtDateRu(c.date)}</b> (${dp.day}) · ${esc(c.barista || 'Бариста')}${c.secondBarista ? ` <span class="badge accent">+ ${esc(c.secondBarista)}</span>` : ''}</div>
              <div><b>${fmtRub(r)}</b> <span class="badge ${r >= dp.rev ? 'good' : 'warn'}">${dp.rev > 0 ? fmtPct1(pct1(r, dp.rev)) : '—'}</span></div>
            </div>
            <div style="color:var(--muted);font-size:11.5px;margin-top:4px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <span>Нал: ${fmtRub(c.cash)} · Безнал: ${fmtRub(c.card)} · Чеков: ${c.checks || 0} (ср. ${aC} ₽)</span>
              ${c.zPhotoUrl ? `<button type="button" class="badge accent" data-bmv="${esc(c.zPhotoUrl)}" data-bmvt="Z-отчёт · ${esc(c.date)}" style="border:0;cursor:pointer;">🧾 Z-отчёт</button>` : ''}
              ${(c.cashFact != null && c.cashFact !== '' && c.cashDiff != null) ? `<span class="badge ${Math.abs(Number(c.cashDiff))>=50?(Number(c.cashDiff)<0?'bad':'warn'):'good'}">Сверка: ${Number(c.cashDiff)===0?'0 ₽':((Number(c.cashDiff)>0?'+':'')+fmtRub(c.cashDiff))}</span>` : ''}
            </div>
          </div>`;
        }).join('') : '<div style="color:var(--muted);font-size:12.5px;">Нет закрытых кассовых смен</div>';

        const topProdsHtml = topProds.length ? `
          <div style="margin-top:12px;">
            <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">☕ Топ позиций из POS (${bSales.length} записей)</div>
            <div class="stack" style="gap:5px;">
              ${topProds.map(p => `<div style="font-size:12px;">
                <div style="display:flex;justify-content:space-between;gap:8px;"><span><b>${esc(p.name)}</b> <span style="color:var(--muted)">(${p.qty} шт.)</span></span><b>${fmtRub(p.sum)}</b></div>
                <div class="pbar" style="margin-top:3px;height:5px;"><div style="width:${Math.max(6, Math.round((p.sum / maxProdSum) * 100))}%;"></div></div>
              </div>`).join('')}
            </div>
          </div>` : '';

        const chksHtml = bChks.length ? `
          <div style="margin-top:12px;">
            <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">✅ Чек-листы (${bChks.length})</div>
            <div class="stack" style="gap:5px;max-height:150px;overflow-y:auto;">
              ${bChks.slice(0, 15).map(c => `<div class="card-soft" style="padding:6px 9px;font-size:12px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                <div><b>${esc(c.block)}</b> · ${esc(c.who)} <span style="color:var(--muted)">(${c.date} ${c.time || ''})</span>${Array.isArray(c.photos) && c.photos.length ? ' ' + c.photos.slice(0, 5).map((u, idx) => `<button type="button" class="badge accent" data-bmv="${esc(u)}" data-bmvt="${esc(c.block + ' · ' + c.date)}" style="border:0;cursor:pointer;margin-left:2px;">📷${idx+1}</button>`).join('') : ''}</div>
                <span class="badge good">${esc(c.status || 'Выполнено')}</span>
              </div>`).join('')}
            </div>
          </div>` : '';

        const expHtml = bExp.length ? `
          <div style="margin-top:12px;">
            <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">💸 Расходы (${fmtRub(expSum)})</div>
            <div class="stack" style="gap:4px;">
              ${bExp.map(e => `<div style="font-size:12px;display:flex;justify-content:space-between;gap:8px;padding:4px 8px;border-radius:8px;background:var(--surface);"><span><b>${esc(e.category)}</b>${e.comment ? ' — ' + esc(e.comment) : ''}</span><b>${fmtRub(e.amount)}</b></div>`).join('')}
            </div>
          </div>` : '';

        const incsHtml = bIncs.length ? `
          <div style="margin-top:12px;">
            <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">⚠️ Поломки (${bIncs.length})</div>
            <div class="stack" style="gap:4px;">
              ${bIncs.map(i => `<div style="font-size:12px;padding:5px 8px;border-radius:8px;background:var(--surface);"><b>${esc(i.step)}</b> · ${esc(i.who)} — ${esc(i.text || '—')} <span class="badge ${i.status==='Решена'?'good':'bad'}">${esc(i.status || 'Открыта')}</span></div>`).join('')}
            </div>
          </div>` : '';

        const granTag = pt.gran === 'month' ? 'Месяц' : (pt.gran === 'week' ? 'Неделя' : 'День');
        openModal(`📊 Аналитика (${granTag}): ${pt.fullTitle}`, `
          <div class="grid-2" style="gap:8px;margin-bottom:10px;">
            <div class="card-soft" style="padding:10px;">
              <div style="font-size:11px;color:var(--muted);">Выручка / План</div>
              <div style="font-size:18px;font-weight:800;margin:2px 0;">${fmtRub(rev)}</div>
              <div style="font-size:11.5px;color:${planPct>=100?'var(--good)':'var(--accent)'};"><b>${fmtPct1(planPct)}</b> от плана ${fmtRub(planRev)}</div>
            </div>
            <div class="card-soft" style="padding:10px;">
              <div style="font-size:11px;color:var(--muted);">Наличные / Безнал</div>
              <div style="font-size:14.5px;font-weight:800;margin:4px 0;">${fmtRub(cashSum)} / ${fmtRub(cardSum)}</div>
              <div style="font-size:11.5px;color:var(--muted);">${fmtPct1(cashPct)} нал · ${fmtPct1(cardPct)} безнал</div>
            </div>
            <div class="card-soft" style="padding:10px;">
              <div style="font-size:11px;color:var(--muted);">Чеки и средний чек</div>
              <div style="font-size:18px;font-weight:800;margin:2px 0;">${avgC} ₽</div>
              <div style="font-size:11.5px;color:var(--muted);">Чеков: <b>${checksSum}</b> · Смен: <b>${bCash.length}</b></div>
            </div>
            <div class="card-soft" style="padding:10px;">
              <div style="font-size:11px;color:var(--muted);">Остаток после расходов</div>
              <div style="font-size:18px;font-weight:800;margin:2px 0;color:${net>=0?'var(--good)':'var(--bad)'};">${fmtRub(net)}</div>
              <div style="font-size:11.5px;color:var(--muted);">Расходы: ${fmtRub(expSum)}${woSum ? ' · Спис.: ' + fmtRub(woSum) : ''}</div>
            </div>
          </div>
          <div style="max-height:44vh;overflow-y:auto;padding-right:2px;">
            <div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">🧾 Кассовые смены (${bCash.length})</div>
            <div class="stack" style="gap:6px;">${shiftsHtml}</div>
            ${topProdsHtml}
            ${chksHtml}
            ${expHtml}
            ${incsHtml}
          </div>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
            <button type="button" class="btn-lg primary" id="bar-drill-apply" style="flex:1;">📅 Открыть этот период в дашборде</button>
            ${pt.gran !== 'day' ? `<button type="button" class="chip-btn accent" id="bar-drill-days" style="padding:10px 14px;">📊 Разбить по дням</button>` : ''}
          </div>
        `);
        document.querySelectorAll('[data-bmv]').forEach(btn => btn.onclick = () => openMediaViewer(btn.dataset.bmv, btn.dataset.bmvt));
        const applyBtn = document.getElementById('bar-drill-apply');
        if (applyBtn) applyBtn.onclick = () => {
          datePreset = 'custom';
          customFrom = pt.from;
          customTo = pt.to;
          saveDateRangePref();
          closeModal();
          render();
          showToast('📅 Период дашборда: ' + pt.fullTitle);
        };
        const daysBtn = document.getElementById('bar-drill-days');
        if (daysBtn) daysBtn.onclick = () => {
          datePreset = 'custom';
          customFrom = pt.from;
          customTo = pt.to;
          chartGranularity = 'day';
          saveDateRangePref();
          closeModal();
          render();
          showToast('📊 Показаны дни за ' + pt.fullTitle);
        };
      };

      root.querySelectorAll('[data-bar-idx]').forEach(el => {
        const openIt = () => {
          const pt = chartPts[Number(el.dataset.barIdx)];
          if (pt) openChartBucketModal(pt);
        };
        el.onclick = openIt;
        el.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openIt(); } };
      });
      root.querySelectorAll('[data-cg]').forEach(b => b.onclick = () => { chartGranularity = b.dataset.cg; render(); });
      const _ovU = document.getElementById('ov-unlock'); if (_ovU) _ovU.onclick = () => guard('Живые данные дашборда', () => {});
      root.querySelectorAll('[data-net-days]').forEach(b => { b.onclick = () => loadNetworkSummary(Number(b.dataset.netDays)); });
      const netRef = document.getElementById('btn-net-refresh');
      if (netRef) netRef.onclick = () => { networkSummaryCache = null; loadNetworkSummary(networkSummaryDays); render(); };
      root.querySelectorAll('[data-net-open]').forEach(b => {
        b.onclick = async () => {
          const sid = b.dataset.netOpen;
          if (!sid) return;
          activeShopFilter = sid;
          try { localStorage.setItem('coffee_illy_shop_filter', sid); } catch (_) {}
          if (window.CoffeeAdvisor && window.CoffeeAdvisor.clearCache) window.CoffeeAdvisor.clearCache();
          if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.setActiveShopId === 'function') {
            window.CoffeeCloudV93.setActiveShopId(sid);
          }
          if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.pullNow === 'function') {
            try { await window.CoffeeCloudV93.pullNow(true); } catch (_) {}
          }
          render();
        };
      });
      bindAdvisorQuickCtas(advLive);
      applyTabLayout(root, 'overview');
      return;
    }

    if (tab === 'advisor') {
      const adv = advLive || {
        healthScore: 80,
        subScores: { revenue: 80, plans: 80, menu: 80, ops: 80 },
        potentialMonthlyRub: 0,
        summary: { totalDays: 0, totalRev: 0, overallAvgDay: 0, overallAvgChk: 0 },
        weekdayStats: [],
        hourlyProfile: [],
        peakWindow: null,
        baristaStats: [],
        insights: []
      };
      const scCls = adv.healthScore >= 80 ? 'is-good' : (adv.healthScore >= 60 ? 'is-warn' : '');
      const hasHr = Array.isArray(adv.hourlyProfile) && adv.hourlyProfile.length > 0;
      const maxHrRev = hasHr ? Math.max(...adv.hourlyProfile.map(h => h.rev), 1) : 1;
      const topBaristaNm = (adv.baristaStats && adv.baristaStats[0]) ? adv.baristaStats[0].name : '';
      const quickQs = isManagerRole
        ? ['Что со складом и поломками?', 'Какие опоздания по чек-листам?']
        : [
            'Где проседаем и что исправить?',
            'Прогноз на этот месяц',
            'ABC анализ меню',
            'Кого поставить на субботу?',
            'Что если поднять чек на 3 ₽?',
            'Как работают бариста?',
            ...(topBaristaNm ? ['Разбор: ' + topBaristaNm] : [])
          ];
      let curAdvCat = 'all';
      const renderOptionsHtml = (options) => {
        if (!Array.isArray(options) || !options.length) return '';
        return `<div class="adv-options-grid">${options.map(op => `<div class="adv-opt-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="adv-opt-tag">${esc(op.tag || 'Вариант')}</span>
            ${op.impact ? `<span class="badge good" style="font-size:10.5px;">${esc(op.impact)}</span>` : ''}
          </div>
          <div style="font-weight:700;font-size:12.5px;">${esc(op.title)}</div>
          <div style="font-size:11.5px;color:var(--muted);line-height:1.35;">${esc(op.detail)}</div>
          ${op.cta ? (op.cta.type === 'calibrate_plans'
            ? `<button type="button" class="chip-btn accent" data-adv-action="calibrate_plans" style="padding:3px 8px;font-size:11px;align-self:flex-start;margin-top:2px;">${esc(op.cta.label)}</button>`
            : `<button type="button" class="chip-btn" data-adv-tab="${esc(op.cta.tab)}" style="padding:3px 8px;font-size:11px;align-self:flex-start;margin-top:2px;">${esc(op.cta.label)}</button>`) : ''}
        </div>`).join('')}</div>`;
      };
      const renderInsightsHtml = (cat) => {
        const list = (adv.insights || []).filter(it => cat === 'all' || it.category === cat);
        if (!list.length) return '<div style="font-size:13px;color:var(--muted);padding:6px 0;">По выбранной категории критичных сигналов нет.</div>';
        return list.map(it => `<div class="adv-card is-${esc(it.severity)}">
          <div class="adv-card-head">
            <div class="adv-card-title"><span class="apple-status-dot is-${it.severity==='critical'?'critical':(it.severity==='warn'?'warn':(it.severity==='growth'?'good':'accent'))}"></span>${esc(it.title)}</div>
            ${it.cta ? (it.cta.type === 'calibrate_plans'
              ? `<button type="button" class="chip-btn accent" data-adv-action="calibrate_plans" style="padding:4px 10px;font-size:12px;">${esc(it.cta.label)}</button>`
              : `<button type="button" class="chip-btn" data-adv-tab="${esc(it.cta.tab)}" style="padding:4px 10px;font-size:12px;">${esc(it.cta.label)}</button>`) : ''}
          </div>
          <div class="adv-card-metric">${esc(it.metric)}</div>
          <div class="adv-card-detail">${esc(it.detail)}</div>
          ${renderOptionsHtml(it.options)}
        </div>`).join('');
      };
      const renderQaBox = (ans) => {
        if (!ans) return '';
        const metricsHtml = (Array.isArray(ans.metrics) && ans.metrics.length)
          ? `<div class="adv-metrics-row">${ans.metrics.map(m => `<div class="adv-metric-pill"><span>${esc(m.label)}</span><b>${esc(m.value)}</b></div>`).join('')}</div>`
          : '';
        const ctaHtml = ans.cta ? (ans.cta.type === 'calibrate_plans'
          ? `<button type="button" class="chip-btn accent" data-adv-action="calibrate_plans" style="margin-top:8px;">${esc(ans.cta.label)}</button>`
          : `<button type="button" class="chip-btn" data-adv-tab="${esc(ans.cta.tab)}" style="margin-top:8px;">${esc(ans.cta.label)}</button>`) : '';
        const fuHtml = (Array.isArray(ans.followUps) && ans.followUps.length)
          ? `<div class="adv-followup-row">${ans.followUps.map(fq => `<button type="button" class="chip-btn adv-q-followup" data-q="${esc(fq)}" style="font-size:11.5px;padding:3px 9px;">💬 ${esc(fq)}</button>`).join('')}</div>`
          : '';
        return `<div class="adv-answer-box">
          <div style="font-weight:800;font-size:14px;margin-bottom:4px;">${esc(ans.title)}</div>
          <div style="font-size:13px;margin-bottom:6px;">${esc(ans.summary)}</div>
          ${metricsHtml}
          ${(ans.bullets && ans.bullets.length) ? `<div class="stack" style="gap:4px;margin-top:6px;">${ans.bullets.map(b => `<div style="font-size:12.5px;color:var(--muted);">• ${esc(b)}</div>`).join('')}</div>` : ''}
          ${renderOptionsHtml(ans.options)}
          ${ctaHtml}
          ${fuHtml}
        </div>`;
      };
      const catsList = isManagerRole
        ? [['all', 'Все'], ['ops', 'Операционка']]
        : [['all', 'Все'], ['revenue', 'Выручка'], ['plans', 'Планы'], ['menu', 'Меню и чеки'], ['hours', 'Часы'], ['team', 'Команда'], ['finance', 'Финансы'], ['ops', 'Склад/Поломки']];
      const fc = adv.forecast;
      const abc = adv.abcSummary || { A: { count: 0, sharePct: 0 }, B: { count: 0, sharePct: 0 }, C: { count: 0, sharePct: 0 }, risingStars: [], fadingItems: [] };

      root.innerHTML = `
        <div class="card dash-widget" data-widget-id="health" data-widget-title="🧠 Индекс здоровья и потенциал" style="margin-bottom:14px;">
          <div class="card-head" style="margin-bottom:6px;">
            <div>
              <h2 class="card-title">🧠 Советник владельца</h2>
              <div class="card-sub">${isManagerRole ? 'Операционная диагностика точки' : `Анализ ${adv.summary.totalDays} смен · Выручка ${fmtRub(adv.summary.totalRev)} · ⌀ ${fmtRub(adv.summary.overallAvgDay)}/дн`}</div>
            </div>
            <span class="adv-score-badge ${scCls}">${adv.healthScore} / 100</span>
          </div>
          ${!isManagerRole && adv.potentialMonthlyRub > 0 ? `<div class="card-soft" style="padding:9px 12px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:13px;">🚀 <b>Расчётный резерв роста:</b> за счёт ср. чека и допродаж</span>
            <span class="badge good" style="font-size:13px;">+${fmtRub(adv.potentialMonthlyRub)} / мес</span>
          </div>` : ''}
          <div class="adv-sub-bars">
            ${!isManagerRole ? `
              <div class="adv-sub-item"><div style="display:flex;justify-content:space-between;font-size:12px;"><span>💰 Выручка</span><b>${adv.subScores.revenue}</b></div><div class="adv-sub-track"><div class="adv-sub-fill" style="width:${adv.subScores.revenue}%;"></div></div></div>
              <div class="adv-sub-item"><div style="display:flex;justify-content:space-between;font-size:12px;"><span>📅 Планы</span><b>${adv.subScores.plans}</b></div><div class="adv-sub-track"><div class="adv-sub-fill" style="width:${adv.subScores.plans}%;"></div></div></div>
              <div class="adv-sub-item"><div style="display:flex;justify-content:space-between;font-size:12px;"><span>☕ Меню и чеки</span><b>${adv.subScores.menu}</b></div><div class="adv-sub-track"><div class="adv-sub-fill" style="width:${adv.subScores.menu}%;"></div></div></div>
            ` : ''}
            <div class="adv-sub-item"><div style="display:flex;justify-content:space-between;font-size:12px;"><span>🔧 Операционка</span><b>${adv.subScores.ops}</b></div><div class="adv-sub-track"><div class="adv-sub-fill" style="width:${adv.subScores.ops}%;"></div></div></div>
          </div>
        </div>

        <div class="card dash-widget" data-widget-id="ask" data-widget-title="💬 Спросить Советника" style="margin-bottom:14px;">
          <div class="card-head" style="margin-bottom:8px;"><div><h2 class="card-title">💬 Задайте любой вопрос по данным, сменам или сотрудникам</h2></div></div>
          <form id="adv-q-form" style="display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
            <input id="adv-q-input" placeholder="Например: как работает Соня, сравни август и ноябрь, что если +3 ₽ к чеку?" style="flex:1 1 220px;">
            <button type="submit" class="chip-btn accent">Спросить</button>
          </form>
          <div class="adv-chip-row">${quickQs.map(q => `<button type="button" class="chip-btn adv-q-chip" data-q="${esc(q)}" style="font-size:12px;">${esc(q)}</button>`).join('')}</div>
          <div id="adv-q-answer">${renderQaBox(window.CoffeeAdvisor ? window.CoffeeAdvisor.answerQuestion('где проседаем', adv, state) : null)}</div>
        </div>

        ${!isManagerRole ? `
        <div class="card dash-widget" data-widget-id="forecast" data-widget-title="📈 Прогноз месяца и ABC-меню" style="margin-bottom:14px;">
          <div class="card-head" style="margin-bottom:8px;">
            <div><h2 class="card-title">📈 Прогноз месяца и ABC-меню</h2><div class="card-sub">${fc ? `${esc(fc.label)}: прошло ${fc.elapsedDays} из ${fc.totalDaysInMonth} дн. · собрано ${fmtRub(fc.currentRev)}` : 'Аналитика прогноза и структуры ассортимента'}</div></div>
          </div>
          ${fc ? `<div class="grid-3" style="gap:8px;margin-bottom:10px;">
            <div class="card-soft" style="padding:9px 11px;"><div style="font-size:11px;color:var(--muted);">Осторожный (−8,0%)</div><div style="font-size:16px;font-weight:800;">${fmtRub(fc.conservative)}</div></div>
            <div class="card-soft" style="padding:9px 11px;border-color:var(--accent);"><div style="font-size:11px;color:var(--muted);">Базовый темп (${fmtRub(fc.paceAvgDay)}/дн)</div><div style="font-size:16px;font-weight:800;color:var(--accent);">${fmtRub(fc.base)}</div></div>
            <div class="card-soft" style="padding:9px 11px;"><div style="font-size:11px;color:var(--muted);">С апселлом (+10,0%)</div><div style="font-size:16px;font-weight:800;color:var(--good);">${fmtRub(fc.optimistic)}</div></div>
          </div>` : ''}
          <div style="font-size:12px;color:var(--muted);margin-bottom:6px;">🏆 ABC-структура меню: <b>A</b> (${abc.A.count} поз. · ${fmtPct1(abc.A.sharePct)}) · <b>B</b> (${abc.B.count} поз. · ${fmtPct1(abc.B.sharePct)}) · <b>C</b> (${abc.C.count} поз. · ${fmtPct1(abc.C.sharePct)})</div>
          <div class="adv-abc-bar">
            <div style="width:${Math.max(4, Math.round(abc.A.sharePct))}%;background:var(--good);" title="Класс A: ${fmtPct1(abc.A.sharePct)}"></div>
            <div style="width:${Math.max(2, Math.round(abc.B.sharePct))}%;background:var(--accent);" title="Класс B: ${fmtPct1(abc.B.sharePct)}"></div>
            <div style="width:${Math.max(2, Math.round(abc.C.sharePct))}%;background:var(--warn);" title="Класс C: ${fmtPct1(abc.C.sharePct)}"></div>
          </div>
        </div>
        ` : ''}

        <div class="card dash-widget" data-widget-id="actions" data-widget-title="🎯 Приоритетные рекомендации" style="margin-bottom:14px;">
          <div class="card-head" style="margin-bottom:8px;">
            <div><h2 class="card-title">🎯 Рекомендации (${adv.insights.length})</h2></div>
            <div class="adv-chip-row">${catsList.map(([k, lbl]) => `<button type="button" class="chip-btn adv-cat-btn ${k==='all'?'accent':''}" data-cat="${esc(k)}" style="font-size:11.5px;padding:4px 9px;">${esc(lbl)}</button>`).join('')}</div>
          </div>
          <div class="stack" id="adv-insights-list" style="gap:8px;">${renderInsightsHtml('all')}</div>
        </div>

        ${!isManagerRole ? `
        <div class="card dash-widget" data-widget-id="weekday_matrix" data-widget-title="📅 Матрица планов (Пн–Вс)" style="margin-bottom:14px;">
          <div class="card-head">
            <div><h2 class="card-title">📅 Факт vs План по дням недели</h2><div class="card-sub">Оптимальные цели: +5,0% к реальному среднему факту</div></div>
            <button type="button" class="chip-btn accent" data-adv-action="calibrate_plans">✨ Откалибровать планы</button>
          </div>
          <div class="tbl-wrap"><table><thead><tr><th>День</th><th>Дней</th><th>Факт ⌀</th><th>План</th><th>Вып.</th><th>Рек. план</th></tr></thead><tbody>
            ${(adv.weekdayStats || []).map(w => `<tr>
              <td><b>${esc(w.day)}</b></td>
              <td>${w.days}</td>
              <td><b>${fmtRub(w.avgRev)}</b></td>
              <td>${w.isDayOff ? 'Выходной' : fmtRub(w.curPlanRev)}</td>
              <td>${w.isDayOff ? '—' : `<span class="badge ${w.hitRate>=60?'good':(w.hitRate<25?'bad':'warn')}">${w.hitCount}/${w.days} (${fmtPct1(w.hitRate)})</span>`}</td>
              <td>${w.isDayOff ? '—' : `<b style="color:var(--accent);">${fmtRub(w.recPlanRev)}</b>`}</td>
            </tr>`).join('')}
          </tbody></table></div>
        </div>

        <div class="card dash-widget" data-widget-id="hourly_profile" data-widget-title="🕒 Почасовой профиль трафика" style="margin-bottom:14px;">
          <div class="card-head">
            <div><h2 class="card-title">🕒 Почасовая загрузка (07:00–22:00)</h2><div class="card-sub">${hasHr && adv.peakWindow ? `Пик: <b>${esc(adv.peakWindow.from)}–${esc(adv.peakWindow.to)}</b> (${fmtPct1(adv.peakWindow.sharePct)} выручки)` : 'Нажмите ↻ для загрузки почасового профиля из Транзакций'}</div></div>
          </div>
          ${hasHr ? `<div class="adv-hour-bars">${adv.hourlyProfile.map(h => {
            const pct = Math.max(5, Math.round((h.rev / maxHrRev) * 100));
            return `<div class="adv-hr-col" title="${esc(h.label)}: ${h.chkPerDay} чек/дн · ${fmtRub(h.rev)} (${fmtPct1(h.sharePct)})">
              <div class="adv-hr-val">${h.chkPerDay}</div>
              <div class="adv-hr-bar ${h.zone==='peak'?'is-peak':(h.zone==='dead'?'is-dead':'')}" style="height:${pct}%;"></div>
              <div class="adv-hr-lbl">${esc(h.label.slice(0,2))}</div>
            </div>`;
          }).join('')}</div>` : `<div style="font-size:13px;color:var(--muted);">Почасовой профиль подтянется после обновления данных (↻).</div>`}
        </div>

        <div class="card dash-widget" data-widget-id="team_bench" data-widget-title="👥 Сравнение бариста">
          <div class="card-head"><div><h2 class="card-title">👥 Сравнение бариста (нажмите на сотрудника для досье)</h2></div></div>
          ${(adv.baristaStats && adv.baristaStats.length) ? `<div class="tbl-wrap"><table><thead><tr><th>Бариста</th><th>Смен</th><th>Выручка ⌀</th><th>К команде</th><th>Ср. чек</th><th>Допы</th><th>Опозд.</th></tr></thead><tbody>
            ${adv.baristaStats.map(b => `<tr class="adv-staff-row" data-staff="${esc(b.name)}" style="cursor:pointer;">
              <td><b>${esc(b.name)}</b></td>
              <td>${b.days}</td>
              <td><b>${fmtRub(b.avgRev)}</b></td>
              <td><span class="badge ${b.vsTeamRevPct>=0?'good':'warn'}">${fmtPct1(b.vsTeamRevPct, true)}</span></td>
              <td>${b.avgChk} ₽</td>
              <td><span class="badge ${b.addOnRatio>=1?'good':'accent'}">${b.addOnRatio}</span></td>
              <td>${fmtPct1(b.latePct)}</td>
            </tr>`).join('')}
          </tbody></table></div>` : `<div style="font-size:13px;color:var(--muted);">Недостаточно одиночных смен для сравнения.</div>`}
        </div>
        ` : ''}
      `;

      let runAdvQuestion = null;
      const rebindAdvisorCtas = () => {
        root.querySelectorAll('[data-adv-tab]').forEach(b => {
          b.onclick = () => {
            const tgt = b.dataset.advTab;
            if (tgt) { tab = tgt; render(); window.scrollTo(0, 0); }
          };
        });
        root.querySelectorAll('[data-adv-action="calibrate_plans"]').forEach(b => {
          b.onclick = () => openPlanCalibrationModal(adv);
        });
        root.querySelectorAll('.adv-q-followup').forEach(b => {
          b.onclick = () => {
            const qStr = b.dataset.q || '';
            const inp = document.getElementById('adv-q-input');
            if (inp) inp.value = qStr;
            if (runAdvQuestion) runAdvQuestion(qStr);
          };
        });
      };

      runAdvQuestion = (qStr) => {
        if (!window.CoffeeAdvisor) return;
        const ans = window.CoffeeAdvisor.answerQuestion(qStr, adv, state);
        const box = document.getElementById('adv-q-answer');
        if (box) {
          box.innerHTML = renderQaBox(ans);
          rebindAdvisorCtas();
        }
      };
      rebindAdvisorCtas();

      root.querySelectorAll('.adv-staff-row').forEach(tr => {
        tr.onclick = () => {
          const nm = tr.dataset.staff || '';
          if (!nm) return;
          const qStr = 'Разбор: ' + nm;
          const inp = document.getElementById('adv-q-input');
          if (inp) inp.value = qStr;
          runAdvQuestion(qStr);
          const askEl = document.getElementById('adv-q-form');
          if (askEl && askEl.scrollIntoView) askEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        };
      });
      const qForm = document.getElementById('adv-q-form');
      if (qForm) qForm.onsubmit = (ev) => {
        ev.preventDefault();
        const val = String((document.getElementById('adv-q-input') || {}).value || '').trim();
        runAdvQuestion(val || 'где проседаем');
      };
      root.querySelectorAll('.adv-q-chip').forEach(ch => {
        ch.onclick = () => {
          const inp = document.getElementById('adv-q-input');
          if (inp) inp.value = ch.dataset.q || '';
          runAdvQuestion(ch.dataset.q || '');
        };
      });
      root.querySelectorAll('.adv-cat-btn').forEach(btn => {
        btn.onclick = () => {
          curAdvCat = btn.dataset.cat || 'all';
          root.querySelectorAll('.adv-cat-btn').forEach(x => x.classList.toggle('accent', x === btn));
          const listEl = document.getElementById('adv-insights-list');
          if (listEl) {
            listEl.innerHTML = renderInsightsHtml(curAdvCat);
            rebindAdvisorCtas();
          }
        };
      });

      applyTabLayout(root, 'advisor');
      return;
    }

    if (tab === 'checklists') {
      const logs = (chkFilter === 'all' ? fChecklists : fChecklists.filter(c=>c.who===chkFilter)).slice().sort((a,b) => {
        const da = String(a.date||''), db = String(b.date||'');
        if (da !== db) return da < db ? 1 : -1;
        return String(b.time||'').padStart(5,'0').localeCompare(String(a.time||'').padStart(5,'0'));
      });
      const std002 = window.CoffeeStandards002 || null;
      const flags002 = std002 ? std002.getStandardFlags(state.standardFlags002) : { DISCIPLINE_TARGET_PCT: 90, GRINDER_COUNTERS_MODE: 'house_only', WC_LINECHECK_MEDIA: 'photo', GOOD_DEEDS_SATURDAY_ENABLED: true };
      const todayIsoD = getTodayISO();
      const nowHmD = (window.CoffeeCloudV94 && window.CoffeeCloudV94.localHHMM) ? window.CoffeeCloudV94.localHHMM() : '12:00';
      const otchScope = window._otch02Scope || 'day';
      let otchHtml = '';
      if (std002 && std002.computeDisciplinePeriod) {
        const buildDatesBack = (nDays) => {
          const outD = [];
          const baseMs = new Date(todayIsoD + 'T12:00:00Z').getTime();
          for (let i = nDays - 1; i >= 0; i--) {
            const dObj = new Date(baseMs - i * 86400000);
            outD.push(dObj.getUTCFullYear() + '-' + String(dObj.getUTCMonth() + 1).padStart(2, '0') + '-' + String(dObj.getUTCDate()).padStart(2, '0'));
          }
          return outD;
        };
        const dayDates = [todayIsoD];
        const weekDates = buildDatesBack(7);
        const dayNumM = Math.max(1, parseInt(todayIsoD.slice(8, 10), 10) || 1);
        const monthDates = buildDatesBack(dayNumM);
        const scopeDates = otchScope === 'month' ? monthDates : (otchScope === 'week' ? weekDates : dayDates);
        const pRes = std002.computeDisciplinePeriod(scopeDates, state.checklists, state.cash, state.goodDeeds, state.goodDeedsLog, { flags: flags002, blocks: state.blocks, todayIso: todayIsoD, nowHm: nowHmD });
        const stBadge = (st) => st === 'on_time' ? '<span class="badge good">✓ Вовремя</span>' : (st === 'late' ? '<span class="badge warn">⏰ Опоздание (0%)</span>' : (st === 'pending' ? '<span class="badge">⏳ Ожидается</span>' : '<span class="badge bad">✕ Не выполнено</span>'));
        let scopeBody = '';
        if (otchScope === 'day' && pRes.days[0]) {
          const d0 = pRes.days[0];
          scopeBody = `
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <span class="badge ${d0.disc.meetsTarget?'good':'warn'}">🎯 Дисциплина: <b>${d0.disc.disciplinePct}%</b> (${d0.disc.onTimeCount}/${d0.disc.plannedCount} · цель ${flags002.DISCIPLINE_TARGET_PCT}%)</span>
              <span class="badge accent">✨ Добрые дела: <b>${d0.deeds.pct}%</b> (${d0.deeds.done}/${d0.deeds.planned}${d0.deeds.deferred ? ', перенос: ' + d0.deeds.deferred : ''})</span>
            </div>
            <div class="stack" style="gap:6px;">
              ${d0.disc.items.map(it => `<div class="row-item" style="padding:7px 10px;"><div><b>${esc(it.name)}</b> <span style="font-size:11.5px;color:var(--muted);">до ${esc(it.deadline)}${it.who ? ' · ' + esc(it.who) : ''}</span></div>${stBadge(it.status)}</div>`).join('')}
            </div>`;
        } else if (otchScope === 'week') {
          scopeBody = `
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <span class="badge ${pRes.meetsTarget?'good':'warn'}">📅 За 7 дн.: <b>${pRes.avgPct}%</b> (${pRes.totalOnTime}/${pRes.totalPlanned} · цель ${flags002.DISCIPLINE_TARGET_PCT}%)</span>
              <span class="badge accent">✨ Добрые дела: <b>${pRes.goodDeeds.pct}%</b> (${pRes.goodDeeds.done}/${pRes.goodDeeds.planned}${pRes.goodDeeds.deferred ? ', перенос: ' + pRes.goodDeeds.deferred : ''})</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">${pRes.days.map(x => `<span class="badge ${x.disc.meetsTarget?'good':'warn'}">${esc(x.disc.weekday)} ${esc(x.disc.date.slice(5))}: <b>${x.disc.disciplinePct}%</b></span>`).join('')}</div>
            ${pRes.baristas.length ? `<div style="font-size:12px;color:var(--muted);">По бариста: ${pRes.baristas.map(b => `<b>${esc(b.name)}</b> ${b.pct}%`).join(' · ')}</div>` : ''}`;
        } else {
          scopeBody = `
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <span class="badge ${pRes.meetsTarget?'good':'warn'}">📆 Месяц (${esc(todayIsoD.slice(0,7))}): <b>${pRes.avgPct}%</b> (цель ${flags002.DISCIPLINE_TARGET_PCT}%)</span>
              <span class="badge accent">✨ Добрые дела: <b>${pRes.goodDeeds.pct}%</b></span>
            </div>
            ${pRes.weeks.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">${pRes.weeks.map(w => `<span class="badge">${esc(w.label)}: <b>${w.pct}%</b></span>`).join('')}</div>` : ''}
            ${pRes.baristas.length ? `<div style="font-size:12px;color:var(--muted);">Средний % по бариста: ${pRes.baristas.map(b => `<b>${esc(b.name)}</b> ${b.pct}%`).join(' · ')}</div>` : ''}`;
        }
        otchHtml = `
          <div class="card dash-widget" data-widget-id="otch02" data-widget-title="🎯 Дисциплина ОТЧ-02" style="margin-bottom:16px;">
            <div class="card-head">
              <div><h2 class="card-title">Дисциплина проверок (ОТЧ-02)</h2><div class="card-sub">Вовремя ÷ по плану × 100% · опоздание = 0%</div></div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <div class="date-pills">
                  <button type="button" class="date-pill ${otchScope==='day'?'active':''}" data-otch-tab="day">День</button>
                  <button type="button" class="date-pill ${otchScope==='week'?'active':''}" data-otch-tab="week">Неделя</button>
                  <button type="button" class="date-pill ${otchScope==='month'?'active':''}" data-otch-tab="month">Месяц</button>
                </div>
                <button type="button" class="chip-btn accent" id="btn-otch-tg">📨 Сводка в TG</button>
              </div>
            </div>
            ${scopeBody}
          </div>`;
      }
      root.innerHTML = `
        ${otchHtml}
        <div class="card dash-widget" data-widget-id="blocks" data-widget-title="✅ Блоки чек-листов" style="margin-bottom:16px;">
          <div class="card-head"><div><h2 class="card-title" title="Перетащите блок за ⠿, чтобы изменить порядок чек-листов в терминале">Чек-листы (${state.blocks.length})</h2></div><button class="chip-btn accent" id="b-add">+ Новый блок</button></div>
          <div class="stack" id="blk-drag-list">
            ${state.blocks.map(b => {
              const st = getBlkSt(b);
              const isExt = !!(state.extensions[b.name] && state.extensions[b.name].forceOpen);
              return `<div class="row-item chk-row-clickable" draggable="true" data-blk-id="${esc(b.id)}" style="${b.active===false?'opacity:.55;':''}"><span class="drag-handle" title="Перетащите, чтобы изменить порядок">⠿</span><div class="row-main" data-vt="${esc(b.name)}" title="Нажмите, чтобы открыть задачи блока">
                <div class="row-title">${esc(b.name)} <span class="badge">${b.isCash?'Касса':blockTasks(b.name).length+' задач'}</span> ${b.active===false?'<span class="badge bad">Отключён</span>':''} ${b.assignee?`<span class="badge accent">👤 ${esc(b.assignee)}</span>`:''} ${b.scheduleType==='weekly'&&Array.isArray(b.scheduleDays)&&b.scheduleDays.length?`<span class="badge">📅 ${esc(b.scheduleDays.join(', '))}</span>`:(b.scheduleType==='date'&&b.scheduleDate?`<span class="badge warn">📅 ${esc(b.scheduleDate)}</span>`:'')}</div>
                <div class="row-sub">Окно: <b>${b.openTime}–${b.deadline}</b> · <span class="badge ${st.cls}">${st.label}</span></div>
              </div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <button type="button" class="chip-btn ${b.active===false?'good':''}" data-toggle-blk="${esc(b.id)}" title="${b.active===false?'Включить чек-лист':'Отключить чек-лист'}">${b.active===false?'▶ Вкл':'⏸ Откл'}</button>
                <button class="chip-btn" data-eb="${esc(b.id)}" title="Настроить окно и расписание">⚙️</button>
                ${isExt
                  ? `<button class="chip-btn" data-lk="${esc(b.name)}">🔒 Вернуть</button>`
                  : `<button class="chip-btn good" data-un="${esc(b.name)}">${st.open ? '🔓 23:59' : '🔓 Открыть'}</button>`}
              </div></div>`;
            }).join('')}
          </div>
        </div>
        <div class="card dash-widget" data-widget-id="history" data-widget-title="📜 История прохождения">
          <div class="card-head"><div><h2 class="card-title">История прохождения (${logs.length})</h2></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <button type="button" class="chip-btn good" id="chk-grant-photos" title="Открыть доступ читателя ко всем фото в Google Drive (и ко всем новым загрузкам)">🔓 Доступ читателя к фото</button>
              <select id="cf" class="chip-btn"><option value="all">Все сотрудники</option>${[...new Set(state.checklists.map(c=>c.who))].map(w=>`<option value="${esc(w)}" ${chkFilter===w?'selected':''}>${esc(w)}</option>`).join('')}</select>
            </div>
          </div>
          <div class="tbl-wrap"><table><thead><tr><th>Дата</th><th>Блок</th><th>Сотрудник</th><th>Проблем</th><th>Статус</th></tr></thead><tbody>
            ${logs.slice(0, chkLogLimit).map((c, rIdx)=>{
              const phs = Array.isArray(c.photos) ? c.photos.filter(Boolean) : [];
              let phChip = '';
              if (phs.length) {
                const revs = phs.map(u => getPhotoReview(u));
                const reworkCnt = revs.filter(r => r && r.status === 'rework').length;
                const okCnt = revs.filter(r => r && r.status === 'approved').length;
                const cls = reworkCnt ? 'bad' : (okCnt === phs.length ? 'good' : 'accent');
                const lbl = reworkCnt ? `↩️ ${reworkCnt}/${phs.length} фото` : (okCnt === phs.length ? `✅ ${phs.length} фото` : `📷 ${phs.length} фото`);
                phChip = ` <button type="button" class="badge ${cls}" data-gal-idx="${rIdx}" title="Открыть галерею фото (${phs.length} шт.)" style="border:0;cursor:pointer;margin-left:4px;">${lbl}</button>`;
              }
              return `<tr><td><b>${c.date}</b> <span style="color:var(--muted)">${c.time}</span></td><td>${esc(c.block)}${phChip}</td><td>${esc(c.who)}</td><td>${c.problems||0}</td><td><span class="badge good">${esc(c.status)}</span></td></tr>`;
            }).join('')}
          </tbody></table></div>
          ${logs.length > chkLogLimit ? `<div style="text-align:center;margin-top:12px;"><button class="chip-btn" id="chk-more">Показать ещё 50 (показано ${chkLogLimit} из ${logs.length})</button></div>` : ''}
        </div>`;
      const blkListEl = document.getElementById('blk-drag-list');
      if (blkListEl) bindDragSort(blkListEl, '[data-blk-id]', 'blkId', (fromId, toId) => {
        guard('Порядок чек-листов', () => {
          if (reorderBlocksById(fromId, toId)) render();
        });
      });
      document.getElementById('cf').onchange = e => { chkFilter = e.target.value; chkLogLimit = 50; render(); };
      const chkGrantBtn = document.getElementById('chk-grant-photos');
      if (chkGrantBtn) chkGrantBtn.onclick = () => guard('Доступ читателя к фото Drive', async () => {
        if (!window.CoffeeCloudV93 || !window.CoffeeCloudV93.grantPhotoReaderAccess) return;
        chkGrantBtn.disabled = true;
        const prevTxt = chkGrantBtn.textContent;
        chkGrantBtn.textContent = '⏳ Открываем доступ...';
        try {
          const res = await window.CoffeeCloudV93.grantPhotoReaderAccess();
          if (res && res.ok) showToast('✓ Доступ читателя открыт (файлов: ' + (res.updated || 0) + ') и включён для всех новых фото!');
          else showToast('Ошибка: ' + ((res && res.error) || 'проверьте права DriveApp'));
        } catch (err) {
          showToast('Сетевая ошибка Drive: ' + ((err && err.message) || 'повторите'));
        } finally {
          chkGrantBtn.disabled = false;
          chkGrantBtn.textContent = prevTxt;
        }
      });
      const moreChkBtn = document.getElementById('chk-more');
      if (moreChkBtn) moreChkBtn.onclick = () => { chkLogLimit += 50; render(); };
      root.querySelectorAll('[data-un]').forEach(b => b.onclick = () => guard('Открыть блок', async () => {
        const blkName = b.dataset.un;
        b.disabled = true;
        try {
          let res = { ok: true };
          if (window.CoffeeCloudV93 && window.CoffeeCloudV93.extendDeadline) {
            window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
            res = await window.CoffeeCloudV93.extendDeadline(blkName, false);
          } else {
            saveSharedState(state, 'Администратор', 'Открыт блок «' + blkName + '» до 23:59');
          }
          if (!res || (res.ok === false && !res.queued)) {
            showToast('Ошибка сервера: ' + ((res && res.error) || 'не удалось открыть блок'));
            return;
          }
          state.extensions[blkName] = { forceOpen: true, until: '23:59' };
          saveSharedState(state, 'Администратор', '');
          showToast(res.queued ? '⏳ Открытие в очереди (офлайн)' : ('✓ Блок «' + blkName + '» открыт на сервере'));
          render();
        } finally { b.disabled = false; }
      }));
      const _shownLogs = logs.slice(0, chkLogLimit);
      root.querySelectorAll('[data-gal-idx]').forEach(b => b.onclick = () => {
        const c = _shownLogs[Number(b.dataset.galIdx)];
        if (!c || !Array.isArray(c.photos) || !c.photos.length) return;
        const phs = c.photos.filter(Boolean);
        openMediaViewer(phs[0], c.block + ' · ' + c.date, { canReview: true, who: c.who || '', block: c.block || '', date: c.date || '', photos: phs, index: 0, idx: 1 });
      });
      root.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => openMediaViewer(b.dataset.mv, b.dataset.mvt, { canReview: true, who: b.dataset.mvWho || '', block: b.dataset.mvBlock || '', date: b.dataset.mvDate || '', idx: b.dataset.mvIdx || '' }));
      root.querySelectorAll('[data-lk]').forEach(b => b.onclick = () => guard('Вернуть окно', async () => {
        const blkName = b.dataset.lk;
        b.disabled = true;
        try {
          let res = { ok: true };
          if (window.CoffeeCloudV93 && window.CoffeeCloudV93.extendDeadline) {
            window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
            res = await window.CoffeeCloudV93.extendDeadline(blkName, true);
          } else {
            saveSharedState(state, 'Администратор', 'Возвращено окно «' + blkName + '»');
          }
          if (!res || (res.ok === false && !res.queued)) {
            showToast('Ошибка сервера: ' + ((res && res.error) || 'не удалось вернуть окно'));
            return;
          }
          delete state.extensions[blkName];
          saveSharedState(state, 'Администратор', '');
          showToast(res.queued ? '⏳ Возврат окна в очереди (офлайн)' : ('✓ Окно «' + blkName + '» возвращено'));
          render();
        } finally { b.disabled = false; }
      }));
      root.querySelectorAll('[data-toggle-blk]').forEach(btn => btn.onclick = () => guard('Статус чек-листа', async () => {
        const blk = state.blocks.find(x => x.id === btn.dataset.toggleBlk);
        if (!blk) return;
        const prevAct = blk.active !== false;
        blk.active = !prevAct;
        btn.disabled = true;
        try {
          let res = { ok: true };
          if (window.CoffeeCloudV93 && window.CoffeeCloudV93.saveChecklistBlocks) {
            window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
            res = await window.CoffeeCloudV93.saveChecklistBlocks(state.blocks, {});
          }
          if (res && (res.ok || res.queued)) {
            saveSharedState(state, 'Администратор', '');
            showToast(blk.active ? ('▶ Чек-лист «' + blk.name + '» включён') : ('⏸ Чек-лист «' + blk.name + '» отключён'));
            render();
          } else {
            blk.active = prevAct;
            showToast('Ошибка сохранения: ' + ((res && res.error) || 'повторите'));
          }
        } catch (err) {
          blk.active = prevAct;
          showToast('Сетевая ошибка: ' + ((err && err.message) || 'повторите'));
        } finally { btn.disabled = false; }
      }));
      root.querySelectorAll('[data-otch-tab]').forEach(btn => btn.onclick = () => { window._otch02Scope = btn.dataset.otchTab; render(); });
      const otchTgBtn = document.getElementById('btn-otch-tg');
      if (otchTgBtn) otchTgBtn.onclick = () => guard('Отправить сводку ОТЧ-02', async () => {
        if (!window.CoffeeCloudV94 || !window.CoffeeCloudV94.sendDisciplineSummary) return;
        otchTgBtn.disabled = true;
        try {
          const r = await window.CoffeeCloudV94.sendDisciplineSummary(window._otch02Scope || 'day', getTodayISO());
          showToast(r && r.ok ? '✓ Сводка ОТЧ-02 отправлена в Telegram' : 'Ошибка отправки');
        } finally { otchTgBtn.disabled = false; }
      });
      root.querySelectorAll('[data-eb]').forEach(b => b.onclick = () => guard('Настроить окно', () => openBlockSettingsModal(b.dataset.eb)));
      root.querySelectorAll('[data-vt]').forEach(b => b.onclick = () => { if (Date.now() - (window._lastDragEndAt || 0) < 260) return; openTasksModal(b.dataset.vt); });
      document.getElementById('b-add').onclick = () => guard('Новый блок', () => {
        const staffNames = (state.staff || []).filter(s => s && s.active !== false && s.name).map(s => s.name);
        const ALL_DAYS = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
        openModal('Новый блок чек-листа', `
          <div class="field"><label>Название</label><input id="nn" placeholder="Например: Еженедельная ревизия"></div>
          <div class="grid-2"><div class="field"><label>Открытие</label><input id="no" class="ios-tp-input" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="ЧЧ:ММ" data-time-picker="1" value="07:00"></div><div class="field"><label>Дедлайн</label><input id="nd" class="ios-tp-input" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="ЧЧ:ММ" data-time-picker="1" value="23:59"></div></div>
          <div class="grid-2">
            <div class="field"><label>Назначен сотруднику</label><select id="na"><option value="">Все бариста</option>${staffNames.map(n=>`<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select></div>
            <div class="field"><label>Периодичность</label><select id="nst"><option value="daily">Ежедневно</option><option value="weekly">По дням недели</option><option value="date">На конкретную дату</option></select></div>
          </div>
          <div class="field" id="n-days-w" style="display:none;"><label>Дни недели</label><div style="display:flex;gap:6px;flex-wrap:wrap;">${ALL_DAYS.map(d=>`<label class="chip-btn" style="cursor:pointer;"><input type="checkbox" class="n-day-cb" value="${d}" style="width:auto;margin-right:4px;">${d}</label>`).join('')}</div></div>
          <div class="field" id="n-date-w" style="display:none;"><label>Конкретная дата</label><input id="n-date-in" type="date" value="${esc(getTodayISO())}"></div>
          <div class="field"><label>Первая задача</label><input id="nt" placeholder="Проверить остатки молока"></div>
          <button class="btn-lg primary" id="ns">Создать и отправить в терминал</button>
        `);
        const nst = document.getElementById('nst');
        nst.onchange = () => {
          document.getElementById('n-days-w').style.display = nst.value === 'weekly' ? 'block' : 'none';
          document.getElementById('n-date-w').style.display = nst.value === 'date' ? 'block' : 'none';
        };
        document.getElementById('ns').onclick = async () => {
          const btn = document.getElementById('ns');
          const nm = document.getElementById('nn').value.trim(), op = document.getElementById('no').value, dl = document.getElementById('nd').value;
          const stType = nst.value;
          const selDays = Array.from(document.querySelectorAll('.n-day-cb:checked')).map(el => el.value);
          const selDate = (document.getElementById('n-date-in').value || '').trim();
          if (!nm || toMin(op) >= toMin(dl)) { showToast('Проверьте название и время'); return; }
          if (stType === 'weekly' && !selDays.length) { showToast('Выберите дни недели'); return; }
          if (stType === 'date' && !selDate) { showToast('Укажите дату'); return; }
          if (btn) { btn.disabled = true; btn.textContent = 'Создание...'; }
          const newBlk = { id:'blk_'+Date.now(), name:nm, openTime:op, deadline:dl, isCash:false, active:true, assignee:document.getElementById('na').value, scheduleType:stType, scheduleDays:stType==='weekly'?selDays:[], scheduleDate:stType==='date'?selDate:'' };
          const firstTitle = document.getElementById('nt').value.trim() || 'Проверить зону';
          const newTask = { id:'t_'+Date.now(), block:nm, group:nm, title:firstTitle, instruction:'Выполнить по стандарту.', photo:true, owner:'Администратор' };
          state.blocks.push(newBlk);
          state.tasks.push(newTask);
          try {
            let res = { ok: true };
            if (window.CoffeeCloudV93 && window.CoffeeCloudV93.saveChecklistBlocks) {
              window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
              res = await window.CoffeeCloudV93.saveChecklistBlocks(state.blocks, {});
            }
            if (res && (res.ok || res.queued)) {
              saveSharedState(state, 'Администратор', 'Добавлена задача «' + firstTitle + '»');
              closeModal(); showToast('✓ Блок «' + nm + '» создан и отправлен в терминал!'); render();
            } else {
              state.blocks = state.blocks.filter(x => x.id !== newBlk.id);
              state.tasks = state.tasks.filter(x => x.id !== newTask.id);
              showToast('Ошибка создания блока: ' + ((res && res.error) || 'проверьте вход'));
            }
          } catch (err) {
            state.blocks = state.blocks.filter(x => x.id !== newBlk.id);
            state.tasks = state.tasks.filter(x => x.id !== newTask.id);
            showToast('Сетевая ошибка создания блока: ' + ((err && err.message) || 'повторите'));
          } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Создать и отправить в терминал'; }
          }
        };
      });
      applyTabLayout(root, 'checklists');
      return;
    }

    if (tab === 'sales') {
      const salesTotalSum = fSales.reduce((a, s) => a + (Number(s.sum) || 0), 0);
      const coffeeRows = fSales.filter(s => { const k = String(s.kind || '').toLowerCase(); return (k === 'coffee' || k.includes('кофе')) && !k.includes('не-кофе') && !k.includes('non_coffee'); });
      const coffeeQty = coffeeRows.reduce((a, s) => a + (Number(s.qty) || 0), 0);
      const otherQty = Math.max(0, salesQtyTotal - coffeeQty);
      const coffeeShare = pct1(coffeeQty, salesQtyTotal);
      const avgUnitPrice = salesQtyTotal > 0 ? Math.round(salesTotalSum / salesQtyTotal) : 0;
      const cats = ['all', ...Array.from(new Set(fSales.map(s => s.kind || 'Прочее').filter(Boolean)))];
      const computeSalesView = () => {
        const q = salesQuery.trim().toLowerCase();
        const filteredSales = fSales.filter(s => (salesCatFilter === 'all' || (s.kind || 'Прочее') === salesCatFilter) && (!q || String(s.name || '').toLowerCase().includes(q) || String(s.barista || '').toLowerCase().includes(q)));
        const byProduct = {};
        filteredSales.forEach(s => {
          const key = s.name + '|' + (s.kind || 'Прочее');
          if (!byProduct[key]) byProduct[key] = { name: s.name, kind: s.kind || 'Прочее', qty: 0, sum: 0 };
          byProduct[key].qty += Number(s.qty) || 0;
          byProduct[key].sum += Number(s.sum) || 0;
        });
        const rawTop = Object.values(byProduct);
        const denomSum = rawTop.reduce((a, p) => a + p.sum, 0) || 1;
        rawTop.forEach(p => {
          p.share = (p.sum / denomSum) * 100;
          p.avgPrice = p.qty ? (p.sum / p.qty) : 0;
        });
        const stTop = sortState.salesTop;
        const topProducts = sortList(rawTop, stTop.dir, p => {
          if (stTop.key === 'name') return p.name;
          if (stTop.key === 'kind') return p.kind;
          if (stTop.key === 'qty') return p.qty;
          if (stTop.key === 'share') return p.share;
          if (stTop.key === 'avgPrice') return p.avgPrice;
          return p.sum;
        });
        const stLog = sortState.salesLog;
        const sortedSalesLog = sortList(filteredSales, stLog.dir, s => {
          if (stLog.key === 'barista') return s.barista || '';
          if (stLog.key === 'name') return s.name || '';
          if (stLog.key === 'kind') return s.kind || '';
          if (stLog.key === 'qty') return Number(s.qty) || 0;
          if (stLog.key === 'sum') return Number(s.sum) || 0;
          return String(s.date || '');
        });
        return { stTop, denomSum, filteredSales, topProducts, sortedSalesLog };
      };
      const renderSalesTopBodyHtml = () => {
        const { stTop, denomSum, topProducts } = computeSalesView();
        return `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            <div class="date-pills">
              ${cats.map(c => `<button class="date-pill ${salesCatFilter===c?'active':''}" data-sc="${esc(c)}">${c==='all'?'Все категории':esc(c)}</button>`).join('')}
            </div>
            <div class="date-pills" title="Быстрая сортировка позиций">
              ${[
                ['sum', '💰 Выручка', 'desc'],
                ['qty', '📦 Кол-во', 'desc'],
                ['share', '📊 Доля', 'desc'],
                ['avgPrice', '🏷 Ср. цена', 'desc'],
                ['name', '🔤 А–Я', 'asc']
              ].map(([k, lbl, defD]) => {
                const act = stTop.key === k;
                const arrow = act ? (stTop.dir === 'desc' ? ' ↓' : ' ↑') : '';
                return `<button class="date-pill ${act ? 'active' : ''}" data-sort-tbl="salesTop" data-sort-key="${k}" data-sort-def="${defD}">${lbl}${arrow}</button>`;
              }).join('')}
            </div>
          </div>
          <div class="tbl-wrap"><table><thead><tr>${sortTh('salesTop','name','Позиция','asc')}${sortTh('salesTop','kind','Категория','asc')}${sortTh('salesTop','qty','Кол-во','desc')}${sortTh('salesTop','sum','Выручка','desc')}${sortTh('salesTop','share','Доля','desc')}${sortTh('salesTop','avgPrice','Ср. цена','desc')}</tr></thead><tbody>
            ${topProducts.length ? topProducts.map(p => `<tr>
              <td><b>${esc(p.name)}</b></td>
              <td><span class="badge">${esc(p.kind)}</span></td>
              <td><b>${p.qty} шт.</b></td>
              <td><b>${fmtRub(p.sum)}</b></td>
              <td><span class="badge accent">${fmtPct1(pct1(p.sum, denomSum))}</span></td>
              <td style="color:var(--muted)">${p.qty ? Math.round(p.sum / p.qty) : 0} ₽</td>
            </tr>`).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:18px;">📭 Нет продаж <button type="button" class="chip-btn accent" id="sales-go-import" style="margin-left:8px;">📥 Импорт</button></td></tr>`}
          </tbody></table></div>`;
      };
      const renderSalesJournalBodyHtml = () => {
        const { sortedSalesLog } = computeSalesView();
        return `<div class="tbl-wrap"><table><thead><tr>${sortTh('salesLog','date','Дата','desc')}${sortTh('salesLog','barista','Бариста','asc')}${sortTh('salesLog','name','Позиция','asc')}${sortTh('salesLog','kind','Категория','asc')}${sortTh('salesLog','qty','Кол-во','desc')}${sortTh('salesLog','sum','Сумма','desc')}</tr></thead><tbody>
          ${sortedSalesLog.length ? sortedSalesLog.slice(0, 120).map(s => `<tr>
            <td><b>${esc(s.date)}</b></td>
            <td>${esc(s.barista)}</td>
            <td><b>${esc(s.name)}</b></td>
            <td><span class="badge">${esc(s.kind)}</span></td>
            <td>${s.qty} шт.</td>
            <td><b>${fmtRub(s.sum)}</b></td>
          </tr>`).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:14px;">Нет записей за выбранный период</td></tr>`}
        </tbody></table></div>`;
      };
      const initSales = computeSalesView();
      const salesTtkMap = buildTtkCostMap();
      const salesCogsInfo = (window.CoffeeShared && window.CoffeeShared.salesCogs)
        ? window.CoffeeShared.salesCogs(fSales, salesTtkMap)
        : { cogs: 0, matchedQty: 0, totalQty: 0 };
      const salesCogsVal = salesCogsInfo.cogs || 0;
      const salesMatchedPct = pct1(salesCogsInfo.matchedQty, salesCogsInfo.totalQty);
      const salesFoodCostPct = (salesTotalSum > 0 && salesCogsVal > 0) ? pct1(salesCogsVal, salesTotalSum) : 0;
      const salesGrossMargin = salesTotalSum - salesCogsVal;
      const salesMarginPct = (salesTotalSum > 0 && salesCogsVal > 0) ? Math.max(0, Math.round((100 - salesFoodCostPct) * 10) / 10) : 0;
      root.innerHTML = `
        <div class="dash-widget" data-widget-id="kpi" data-widget-title="📌 KPI продаж и COGS"><div class="kpi-grid">
          <div class="kpi"><div class="kpi-lbl">💰 Выручка</div><div class="kpi-val">${fmtRub(salesTotalSum)}</div><div class="kpi-meta">🧾 ${fSales.length} поз. · ☕ ${fmtPct1(coffeeShare)}</div></div>
          <div class="kpi"><div class="kpi-lbl">🧪 Себестоимость</div><div class="kpi-val">${salesCogsVal > 0 ? fmtRub(salesCogsVal) : '—'}</div><div class="kpi-meta">${salesCogsVal > 0 ? ('🔗 ТТК: ' + fmtPct1(salesMatchedPct) + ' поз.') : '⚠️ нет ТТК'}</div></div>
          <div class="kpi"><div class="kpi-lbl">📊 Фудкост</div><div class="kpi-val" style="color:${salesCogsVal > 0 && salesFoodCostPct <= 35 ? 'var(--good)' : 'var(--warn)'}">${salesCogsVal > 0 && salesTotalSum > 0 ? fmtPct1(salesFoodCostPct) : '—'}</div><div class="kpi-meta">${salesCogsVal > 0 ? '🎯 норма ≤35,0%' : '⚠️ нет ТТК'}</div></div>
          <div class="kpi"><div class="kpi-lbl">💵 Валовая маржа</div><div class="kpi-val" style="color:var(--good)">${salesCogsVal > 0 ? fmtRub(salesGrossMargin) : '—'}</div><div class="kpi-meta">${salesCogsVal > 0 ? (fmtPct1(salesMarginPct) + ' · 🧾 ' + initSales.topProducts.length + ' поз.') : '⚠️ нет ТТК'}</div></div>
        </div></div>
        <div class="card dash-widget" data-widget-id="top" data-widget-title="🏆 Топ продаж по номенклатуре" style="margin-bottom:16px;">
          <div class="card-head">
            <div><h2 class="card-title">Топ продаж по номенклатуре (<span id="sales-top-cnt">${initSales.topProducts.length}</span>)</h2></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <input id="sales-q" value="${esc(salesQuery)}" placeholder="🔍 Поиск напитка или бариста..." style="background:var(--bg);color:var(--ink);border:1px solid var(--border);border-radius:10px;padding:6px 10px;font-size:12.5px;min-width:190px;">
            </div>
          </div>
          <div id="sales-top-body">${renderSalesTopBodyHtml()}</div>
        </div>
        <div class="card dash-widget" data-widget-id="journal" data-widget-title="📒 Журнал продаж по дням">
          <div class="card-head"><div><h2 class="card-title">Журнал продаж по дням (<span id="sales-log-cnt">${initSales.filteredSales.length}</span>)</h2></div></div>
          <div id="sales-journal-body">${renderSalesJournalBodyHtml()}</div>
        </div>`;
      const bindSalesDynamic = () => {
        bindSortHeaders(root);
        root.querySelectorAll('[data-sc]').forEach(b => b.onclick = () => { salesCatFilter = b.dataset.sc; render(); });
        const sImp = document.getElementById('sales-go-import');
        if (sImp) sImp.onclick = () => { tab = 'import'; render(); };
      };
      bindSalesDynamic();
      const sq = document.getElementById('sales-q');
      if (sq) sq.oninput = (e) => {
        salesQuery = e.target.value;
        const topWrap = document.getElementById('sales-top-body');
        const jWrap = document.getElementById('sales-journal-body');
        if (topWrap) topWrap.innerHTML = renderSalesTopBodyHtml();
        if (jWrap) jWrap.innerHTML = renderSalesJournalBodyHtml();
        const curV = computeSalesView();
        const c1 = document.getElementById('sales-top-cnt'); if (c1) c1.textContent = curV.topProducts.length;
        const c2 = document.getElementById('sales-log-cnt'); if (c2) c2.textContent = curV.filteredSales.length;
        bindSalesDynamic();
      };
      applyTabLayout(root, 'sales');
      return;
    }

    if (tab === 'warehouse') {
      const whCats = ['all', ...Array.from(new Set(invAll.map(i => i.category || 'Сырьё')))];
      const getWhFiltered = () => {
        const _whQ = String(whSearchQuery || '').trim().toLowerCase();
        return invAll.filter(i => (whCatFilter === 'all' || (i.category || 'Сырьё') === whCatFilter) && (!_whQ || String(i.name || '').toLowerCase().includes(_whQ) || String(i.category || '').toLowerCase().includes(_whQ)));
      };
      const renderWhTableHtml = (list) => `<div class="tbl-wrap"><table><thead><tr><th>Товар</th><th>Категория</th><th>Остаток</th><th>Мин. порог</th><th>Статус</th><th>Обновлено</th><th>Действия</th></tr></thead><tbody>
        ${list.length ? list.map(it => {
          const isLow = Number(it.stock || 0) <= Number(it.minStock || 0);
          return `<tr>
            <td><b>${esc(it.name)}</b></td>
            <td><span class="badge">${esc(it.category || 'Сырьё')}</span></td>
            <td><b>${it.stock} ${esc(it.unit)}</b></td>
            <td style="color:var(--muted)">${it.minStock} ${esc(it.unit)}</td>
            <td><span class="badge ${isLow?'bad':'good'}">${isLow?'⚠️ Мало':'✓ Норма'}</span></td>
            <td style="color:var(--muted)">${esc(it.updatedAt || '—')}</td>
            <td style="display:flex;gap:5px;flex-wrap:wrap;">
              <button class="chip-btn good" data-wh-in="${esc(it.id)}" style="padding:4px 8px;">+ Приход</button>
              <button class="chip-btn warn" data-wh-out="${esc(it.id)}" style="padding:4px 8px;">− Списать</button>
              <button class="chip-btn" data-wh-ed="${esc(it.id)}" style="padding:4px 8px;">✏️</button>
            </td>
          </tr>`;
        }).join('') : `<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:16px;">Нет позиций по фильтру — измените поиск или добавьте товар.</td></tr>`}
      </tbody></table></div>`;
      const invShown = getWhFiltered();
      const restockMoves = fInvMoves.filter(m => m.type === 'restock' || m.delta > 0);
      const writeoffMoves = fInvMoves.filter(m => m.type === 'writeoff' || m.delta < 0);
      const nowMs = Date.now();
      const expiringSoon = fExpiry.filter(x => x.status !== 'disposed' && x.expiresAtMs && x.expiresAtMs <= nowMs + 86400000).length;
      const whTodayIso = getTodayISO();
      const whPlus2Iso = shiftIsoDate(whTodayIso, 2);
      const whPlus2Ms = nowMs + 2 * 86400000;
      const whMinus7Iso = shiftIsoDate(whTodayIso, -6);
      const whMinus14Iso = shiftIsoDate(whTodayIso, -13);
      const whMinusAuditIso = shiftIsoDate(whTodayIso, -7);
      const whRecos = [];
      invAll.forEach(it => {
        if (Number(it.stock || 0) <= Number(it.minStock || 0)) {
          whRecos.push({ prio: 1, html: `🔴 🛒 <b>${esc(it.name)}</b>: ${it.stock}/${it.minStock} ${esc(it.unit || '')}` });
        }
      });
      (state.expiryItems || []).forEach(x => {
        if (!x || x.status === 'disposed') return;
        const expD = String(x.expiresDate || '').slice(0, 10);
        const isSoon = (x.expiresAtMs && x.expiresAtMs <= whPlus2Ms) || (expD && /^\d{4}-\d{2}-\d{2}$/.test(expD) && expD <= whPlus2Iso);
        if (!isSoon) return;
        const isOver = (x.expiresAtMs && x.expiresAtMs < nowMs) || (expD && expD < whTodayIso);
        whRecos.push({ prio: isOver ? 0 : 2, html: `${isOver ? '🔴' : '⏳'} <b>${esc(x.title || x.name || 'Срок')}</b>${expD ? ' · ' + esc(fmtDateRu(expD)) : ''}` });
      });
      const allMoves = Array.isArray(state.inventoryMoves) ? state.inventoryMoves : [];
      if (allMoves.length > 0) {
        const use7 = {};
        const moved14 = new Set();
        allMoves.forEach(m => {
          if (!m) return;
          const md = String(m.date || '').slice(0, 10);
          const idKey = m.itemId ? ('id:' + String(m.itemId)) : '';
          const nmKey = m.name ? ('nm:' + String(m.name).trim().toLowerCase()) : '';
          if (md && md >= whMinus14Iso) {
            if (idKey) moved14.add(idKey);
            if (nmKey) moved14.add(nmKey);
          }
          if (md && md >= whMinus7Iso && (m.type === 'writeoff' || Number(m.delta) < 0)) {
            const q = Math.abs(Number(m.delta != null ? m.delta : m.qty) || 0);
            if (q > 0) {
              if (idKey) use7[idKey] = (use7[idKey] || 0) + q;
              if (nmKey) use7[nmKey] = (use7[nmKey] || 0) + q;
            }
          }
        });
        let staleAdded = 0;
        invAll.forEach(it => {
          const stVal = Number(it.stock || 0);
          const mnVal = Number(it.minStock || 0);
          const idK = it.id ? ('id:' + String(it.id)) : '';
          const nmK = it.name ? ('nm:' + String(it.name).trim().toLowerCase()) : '';
          const avgDay = ((idK && use7[idK]) || (nmK && use7[nmK]) || 0) / 7;
          if (stVal > mnVal && avgDay > 0 && (stVal / avgDay) < 3) {
            const dLeft = Math.max(0, Math.round((stVal / avgDay) * 10) / 10);
            whRecos.push({ prio: 3, html: `📉 <b>${esc(it.name)}</b>: ~${dLeft} дн.` });
          } else if (staleAdded < 3 && stVal > mnVal && !moved14.has(idK) && !moved14.has(nmK)) {
            whRecos.push({ prio: 4, html: `💤 <b>${esc(it.name)}</b>` });
            staleAdded++;
          }
        });
      }
      const lastAuditIso = (state.inventoryAudits || []).map(a => String((a && a.date) || '').slice(0, 10)).filter(Boolean).sort().pop() || '';
      if (!lastAuditIso || lastAuditIso < whMinusAuditIso) {
        whRecos.push({ prio: 5, html: `<span>📋 ${lastAuditIso ? esc(fmtDateRu(lastAuditIso)) : 'Инвентаризация'}</span><button type="button" class="chip-btn accent" id="wh-reco-audit" style="padding:4px 10px;">📋 Провести</button>` });
      }
      whRecos.sort((a, b) => a.prio - b.prio);
      const whRecosTop = whRecos.slice(0, 8);
      root.innerHTML = `
        <div class="dash-widget" data-widget-id="kpi" data-widget-title="📌 KPI склада"><div class="kpi-grid">
          <div class="kpi"><div class="kpi-lbl">📦 Позиций</div><div class="kpi-val">${invAll.length}</div><div class="kpi-meta">Google Таблица</div></div>
          <div class="kpi"><div class="kpi-lbl">🔴 Ниже мин.</div><div class="kpi-val" style="color:${lowStockCount?'var(--bad)':'var(--good)'}">${lowStockCount}</div><div class="kpi-meta">${lowStockCount?'🛒 закупка':'✅'}</div></div>
          <div class="kpi"><div class="kpi-lbl">🔄 Движения</div><div class="kpi-val">${fInvMoves.length}</div><div class="kpi-meta">➕ <b>${restockMoves.length}</b> · ➖ <b>${writeoffMoves.length}</b></div></div>
          <div class="kpi"><div class="kpi-lbl">⏳ Сроки</div><div class="kpi-val" style="color:${expiringSoon?'var(--warn)':'var(--good)'}">${fExpiry.length}</div><div class="kpi-meta">⏰ <b>${expiringSoon}</b></div></div>
        </div></div>
        <div class="card dash-widget" data-widget-id="reco" data-widget-title="🧭 Что проверить" id="wh-reco" style="margin-bottom:16px;">
          <div class="card-head">
            <div><h2 class="card-title">🧭 Что проверить</h2></div>
            <span class="badge ${whRecosTop.length?'warn':'good'}">${whRecosTop.length ? whRecosTop.length : '✅'}</span>
          </div>
          ${whRecosTop.length ? `<div class="stack">${whRecosTop.map(r => `<div class="card-soft" style="padding:8px 10px;display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px;">${r.html}</div>`).join('')}</div>` : '<div style="color:var(--good);font-weight:700;">✅</div>'}
        </div>
        <div class="card dash-widget" data-widget-id="items" data-widget-title="📦 Товары и остатки" style="margin-bottom:16px;">
          <div class="card-head">
            <div><h2 class="card-title">Товары и остатки на складе (<span id="wh-cnt">${invShown.length}</span>)</h2></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <button type="button" class="chip-btn" id="wh-audit-btn" title="Сверить фактические остатки склада с учётными">📋 Инвентаризация</button>
              <button type="button" class="chip-btn ${lowStockCount?'warn':'good'}" id="wh-order-btn" title="Сформировать заявку поставщикам по позициям ниже минимума">🛒 Заявка поставщикам${lowStockCount?' ('+lowStockCount+')':''}</button>
              <button class="chip-btn accent" id="wh-add">+ Товар на склад</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:12px;">
            <div class="date-pills" style="margin-bottom:0;">
              ${whCats.map(c => `<button class="date-pill ${whCatFilter===c?'active':''}" data-wc="${esc(c)}">${c==='all'?'Все категории':esc(c)}</button>`).join('')}
            </div>
            <input id="wh-search" type="search" placeholder="🔍 Поиск по складу..." value="${esc(whSearchQuery)}" style="min-width:190px;max-width:260px;padding:7px 12px;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--ink);font-size:12.5px;">
          </div>
          <div id="wh-list-wrap">${renderWhTableHtml(invShown)}</div>
        </div>
        <div class="card dash-widget" data-widget-id="moves" data-widget-title="🔄 Движения склада">
            <div class="card-head"><div><h2 class="card-title">Движения склада за период (${fInvMoves.length})</h2><div class="card-sub">${esc(rng.label)}</div></div></div>
            <div class="stack" style="max-height:300px;overflow-y:auto;">
              ${fInvMoves.length ? fInvMoves.map(m => `<div class="row-item"><div class="row-main">
                <div class="row-title">${esc(m.name)} <span class="badge ${m.delta>=0?'good':'bad'}">${m.delta>=0?('+'+m.delta):m.delta} ${esc(m.unit)}</span></div>
                <div class="row-sub">${esc(m.date)} ${esc(m.time)} · Остаток: <b>${m.stockAfter} ${esc(m.unit)}</b> · ${esc(m.actor)}${m.note?' · '+esc(m.note):''}</div>
              </div></div>`).join('') : `<div style="color:var(--muted);font-size:13px;padding:8px 0;">Нет движений склада за выбранный период (${esc(rng.label)})</div>`}
            </div>
        </div>
        <div class="card dash-widget" data-widget-id="expiry" data-widget-title="⏳ Сроки годности">
            <div class="card-head"><div><h2 class="card-title">Сроки годности за период (${fExpiry.length})</h2><div class="card-sub">${esc(rng.label)}</div></div></div>
            <div class="stack" style="max-height:300px;overflow-y:auto;">
              ${fExpiry.length ? fExpiry.map(x => {
                const expired = x.expiresAtMs && x.expiresAtMs < nowMs;
                return `<div class="row-item"><div class="row-main">
                  <div class="row-title">${esc(x.title)} <span class="badge ${x.status==='disposed'?'':(expired?'bad':'good')}">${x.status==='disposed'?'Списано':(expired?'Просрочено':'Годен')}</span></div>
                  <div class="row-sub">${esc(x.category)} · Вскрыто: ${esc(x.date||'—')} · До: ${esc(x.expiresDate||'—')}</div>
                </div></div>`;
              }).join('') : `<div style="color:var(--muted);font-size:13px;padding:8px 0;">Нет записей сроков годности за выбранный период</div>`}
            </div>
        </div>
        <div class="card dash-widget" data-widget-id="audits" data-widget-title="📋 История инвентаризаций" style="margin-top:16px;">
          <div class="card-head">
            <div><h2 class="card-title">📋 История инвентаризаций (${(state.inventoryAudits||[]).length})</h2><div class="card-sub">Последние сверки фактических и учётных остатков</div></div>
          </div>
          <div class="stack">${(state.inventoryAudits||[]).length ? (state.inventoryAudits||[]).slice(0, 8).map(a => {
            const diffRub = Number(a.totalDiffRub || 0);
            const cls = diffRub < 0 ? 'bad' : (diffRub > 0 ? 'good' : '');
            return `<div class="row-item"><div class="row-main"><div class="row-title">${esc(a.date||'')} ${esc(a.time||'')} · ${esc(a.actor||'Администратор')} <span class="badge ${cls}">${diffRub>=0?'+':''}${Math.round(diffRub)} ₽</span></div><div class="row-sub">Позиций: <b>${a.itemsCount||0}</b> · Расхождений: <b>${a.discrepanciesCount||0}</b>${a.note ? ' · ' + esc(a.note) : ''}</div></div></div>`;
          }).join('') : '<div style="color:var(--muted);font-size:13px;padding:6px 0;">Инвентаризации ещё не проводились. Нажмите «📋 Инвентаризация» выше для первой сверки.</div>'}</div>
        </div>`;
      const bindWhRowActions = () => {
        root.querySelectorAll('[data-wh-ed]').forEach(b => b.onclick = () => guard('Редактировать товар', () => openWarehouseModal(b.dataset.whEd)));
        root.querySelectorAll('[data-wh-in]').forEach(b => b.onclick = () => guard('Приход на склад', () => openWarehouseMoveModal(b.dataset.whIn, 'restock')));
        root.querySelectorAll('[data-wh-out]').forEach(b => b.onclick = () => guard('Списание со склада', () => openWarehouseMoveModal(b.dataset.whOut, 'writeoff')));
      };
      const whS = document.getElementById('wh-search');
      if (whS) whS.oninput = (e) => {
        whSearchQuery = e.target.value || '';
        const list = getWhFiltered();
        const wrap = document.getElementById('wh-list-wrap');
        if (wrap) {
          wrap.innerHTML = renderWhTableHtml(list);
          bindWhRowActions();
        }
        const cntEl = document.getElementById('wh-cnt');
        if (cntEl) cntEl.textContent = list.length;
      };
      root.querySelectorAll('[data-wc]').forEach(b => b.onclick = () => { whCatFilter = b.dataset.wc; render(); });
      const whOrdBtn = document.getElementById('wh-order-btn');
      if (whOrdBtn) whOrdBtn.onclick = () => {
        const lowItems = invAll.filter(it => Number(it.stock || 0) <= Number(it.minStock || 0));
        const renderOrderModal = (includeAll) => {
          const list = includeAll ? invAll : (lowItems.length ? lowItems : invAll);
          const rows = list.map(it => {
            const st = Number(it.stock || 0);
            const mn = Number(it.minStock || 0);
            const target = Math.max(mn * 2, mn + 1);
            const rec = Math.max(st <= mn ? 1 : 0, Math.ceil(target - st));
            return { id: it.id, name: it.name, cat: it.category || 'Сырьё', stock: st, minStock: mn, unit: it.unit || 'шт', qty: rec };
          });
          openModal('🛒 Автозаявка поставщикам (' + (state.location || 'ILLY') + ')', `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <div style="font-size:12.5px;color:var(--muted);">${lowItems.length ? ('Позиций ниже минимума: <b>' + lowItems.length + '</b>') : 'Все позиции выше минимума — показан полный склад'}</div>
              ${lowItems.length ? `<button type="button" class="chip-btn" id="ord-toggle-all">${includeAll ? 'Только дефицит (' + lowItems.length + ')' : 'Показать весь склад (' + invAll.length + ')'}</button>` : ''}
            </div>
            <div class="stack" style="max-height:260px;overflow-y:auto;margin-bottom:10px;">
              ${rows.map((r, i) => `<div class="card-soft" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;">
                <div style="min-width:0;flex:1;">
                  <b>${esc(r.name)}</b> <span class="badge">${esc(r.cat)}</span>
                  <div style="font-size:11.5px;color:var(--muted);">Остаток: ${r.stock} ${esc(r.unit)} · Мин: ${r.minStock} ${esc(r.unit)}</div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                  <input type="number" min="0" step="1" class="ord-qty-in" data-idx="${i}" value="${r.qty}" style="width:72px;padding:6px 8px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--ink);font-weight:700;text-align:center;">
                  <span style="font-size:12px;color:var(--muted);min-width:26px;">${esc(r.unit)}</span>
                </div>
              </div>`).join('')}
            </div>
            <div class="field" style="margin-bottom:10px;"><label>Готовый текст заявки (для WhatsApp / Telegram)</label><textarea id="ord-preview" rows="5" readonly style="font-size:12.5px;"></textarea></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn-lg primary" id="ord-copy" style="flex:1;">📋 Скопировать заявку</button>
              <button type="button" class="chip-btn good" id="ord-tg" style="padding:10px 14px;">📨 В Telegram</button>
            </div>
          `);
          const buildOrderText = () => {
            const grouped = {};
            let totalPos = 0;
            document.querySelectorAll('.ord-qty-in').forEach(inp => {
              const r = rows[Number(inp.dataset.idx)];
              const q = Math.max(0, Number(inp.value) || 0);
              if (!r || q <= 0) return;
              totalPos++;
              if (!grouped[r.cat]) grouped[r.cat] = [];
              grouped[r.cat].push('• ' + r.name + ' — ' + q + ' ' + r.unit + ' (остаток ' + r.stock + ')');
            });
            if (!totalPos) return 'Список заказа пуст (укажите количество > 0).';
            const lines = ['🛒 Заявка на закупку · ' + (state.location || 'ILLY') + ' (' + getTodayISO() + ')', ''];
            Object.keys(grouped).forEach(cat => {
              lines.push('📦 ' + cat + ':');
              grouped[cat].forEach(l => lines.push(l));
              lines.push('');
            });
            return lines.join('\n').trim();
          };
          const syncPreview = () => {
            const ta = document.getElementById('ord-preview');
            if (ta) ta.value = buildOrderText();
          };
          document.querySelectorAll('.ord-qty-in').forEach(inp => inp.oninput = syncPreview);
          syncPreview();
          const togBtn = document.getElementById('ord-toggle-all');
          if (togBtn) togBtn.onclick = () => renderOrderModal(!includeAll);
          document.getElementById('ord-copy').onclick = async () => {
            const txt = buildOrderText();
            try { await navigator.clipboard.writeText(txt); showToast('✓ Заявка скопирована в буфер обмена'); }
            catch (_) {
              const ta = document.getElementById('ord-preview');
              if (ta) { ta.select(); document.execCommand('copy'); }
              showToast('✓ Заявка скопирована');
            }
          };
          document.getElementById('ord-tg').onclick = () => guard('Отправить заявку в Telegram', async () => {
            const txt = buildOrderText();
            if (!window.CoffeeCloudV93 || !window.CoffeeCloudV93.sendTelegramAlert) return;
            const btn = document.getElementById('ord-tg');
            btn.disabled = true;
            try {
              const res = await window.CoffeeCloudV93.sendTelegramAlert({ text: txt, targetRole: 'admin', force: true, skipDedup: true });
              showToast(res && res.ok ? '📨 Заявка отправлена в Telegram' : ('Ошибка TG: ' + ((res && res.error) || 'проверьте бота')));
            } finally { btn.disabled = false; }
          });
        };
        renderOrderModal(false);
      };
      const whAudBtn = document.getElementById('wh-audit-btn'); if (whAudBtn) whAudBtn.onclick = () => guard('Инвентаризация склада', () => openInventoryAuditModal());
      const whRecoAudBtn = document.getElementById('wh-reco-audit'); if (whRecoAudBtn) whRecoAudBtn.onclick = () => guard('Инвентаризация склада', () => openInventoryAuditModal());
      document.getElementById('wh-add').onclick = () => guard('Добавить товар на склад', () => openWarehouseModal(null));
      bindWhRowActions();
      applyTabLayout(root, 'warehouse');
      return;
    }

    if (tab === 'finances') {
      const finCashSum = fCash.reduce((a, c) => a + (Number(c.cash) || 0), 0);
      const finCardSum = fCash.reduce((a, c) => a + (Number(c.card) || 0), 0);
      const finChecks = fCash.reduce((a, c) => a + (Number(c.checks) || 0), 0);
      const finAvg = finChecks > 0 ? Math.round(totalRev / finChecks) : 0;
      const finPlan = computePeriodPlan(rng, fCash);
      const finPlanPct = pct1(totalRev, finPlan.periodRev);
      const stCash = sortState.finCash;
      const sortedFinCash = sortList(fCash, stCash.dir, c => {
        if (stCash.key === 'revenue') return Number(c.revenue) || 0;
        if (stCash.key === 'checks') return Number(c.checks) || 0;
        if (stCash.key === 'avgCheck') return c.checks ? (Number(c.revenue || 0) / Number(c.checks)) : 0;
        if (stCash.key === 'cash') return Number(c.cash) || 0;
        if (stCash.key === 'barista') return String(c.barista || '');
        return String(c.date || '');
      });
      const stExp = sortState.finExp;
      const sortedFinExp = sortList(fExpenses, stExp.dir, e => {
        if (stExp.key === 'amount') return Number(e.amount) || 0;
        if (stExp.key === 'category') return String(e.category || '');
        return String(e.date || '');
      });
      const ttkCostMap = buildTtkCostMap();
      const finCogsInfo = (window.CoffeeShared && window.CoffeeShared.salesCogs)
        ? window.CoffeeShared.salesCogs(fSales, ttkCostMap)
        : { cogs: 0, matchedQty: 0, totalQty: 0 };
      const periodFoodCost = finCogsInfo.cogs;
      const foodCostPct = totalRev > 0 ? Math.round((periodFoodCost / totalRev) * 1000) / 10 : 0;
      const grossProfit = Math.max(0, totalRev - periodFoodCost);
      root.innerHTML = `
        <div class="dash-widget" data-widget-id="kpi" data-widget-title="📌 Финансовые KPI"><div class="kpi-grid">
          <div class="kpi"><div class="kpi-lbl">💰 Выручка (${esc(rng.short || rng.label)})</div><div class="kpi-val">${fmtRub(totalRev)}</div><div class="kpi-meta">💵 ${fmtRub(finCashSum)} · 💳 ${fmtRub(finCardSum)}</div></div>
          <div class="kpi"><div class="kpi-lbl">💸 Расходы</div><div class="kpi-val" style="color:var(--bad)">${fmtRub(totalExp)}</div><div class="kpi-meta">🧾 ${fExpenses.length}</div></div>
          <div class="kpi"><div class="kpi-lbl">📉 Остаток</div><div class="kpi-val" style="color:var(--good)">${fmtRub(totalRev - totalExp)}</div><div class="kpi-meta">🎯 ${fmtRub(finPlan.periodRev)} (${fmtPct1(finPlanPct)}) · ${fCash.length}</div></div>
          <div class="kpi"><div class="kpi-lbl">🏷 Средний чек</div><div class="kpi-val" style="color:${finAvg>=finPlan.periodAvg?'var(--good)':'var(--accent)'}">${finAvg} ₽</div><div class="kpi-meta">🧾 <b>${finChecks}</b> / ${finPlan.periodChecks} · ≥ ${finPlan.periodAvg} ₽</div></div>
          <div class="kpi"><div class="kpi-lbl">🧪 Food Cost</div><div class="kpi-val" style="color:${foodCostPct<=35?'var(--good)':'var(--warn)'}">${periodFoodCost ? fmtRub(periodFoodCost) : '—'}</div><div class="kpi-meta">${periodFoodCost ? ('FC: <b>'+fmtPct1(foodCostPct)+'</b> · Маржа: <b>'+fmtRub(grossProfit)+'</b>') : '⚠️ нет ТТК'}</div></div>
        </div></div>
        <div class="card dash-widget" data-widget-id="cash_shifts" data-widget-title="💵 Кассовые смены" style="margin-bottom:16px;">
          <div class="card-head">
            <div><h2 class="card-title">Кассовые смены (${fCash.length})</h2></div>
            <div class="date-pills" title="Быстрая сортировка смен">
              ${[
                ['date', '📅 Дата', 'desc'],
                ['revenue', '💰 Выручка', 'desc'],
                ['checks', '🧾 Чеки', 'desc'],
                ['avgCheck', '🏷 Ср. чек', 'desc']
              ].map(([k, lbl, defD]) => {
                const act = stCash.key === k;
                const arrow = act ? (stCash.dir === 'desc' ? ' ↓' : ' ↑') : '';
                return `<button class="date-pill ${act ? 'active' : ''}" data-sort-tbl="finCash" data-sort-key="${k}" data-sort-def="${defD}">${lbl}${arrow}</button>`;
              }).join('')}
            </div>
          </div>
          <div class="tbl-wrap"><table><thead><tr>${sortTh('finCash','date','Дата','desc')}${sortTh('finCash','revenue','Выручка / План','desc')}${sortTh('finCash','checks','Чеков / План','desc')}${sortTh('finCash','avgCheck','Ср. чек / Мин.','desc')}${sortTh('finCash','cash','Нал / Безнал','desc')}${sortTh('finCash','barista','Бариста','asc')}</tr></thead><tbody>
            ${sortedFinCash.length ? sortedFinCash.map(c => {
              const dp = getDayPlan(c.date);
              const avgC = c.checks ? Math.round(c.revenue / c.checks) : 0;
              const revPct = pct1(c.revenue, dp.rev);
              return `<tr>
                <td><b>${c.date}</b> <span class="badge">${dp.day}</span></td>
                <td><b>${fmtRub(c.revenue)}</b> <span class="badge ${c.revenue>=dp.rev?'good':'warn'}">${fmtPct1(revPct)} · ${fmtRub(dp.rev)}</span></td>
                <td><b>${c.checks}</b> <span class="badge ${c.checks>=dp.checks?'good':'warn'}">/ ${dp.checks}</span></td>
                <td><b>${avgC} ₽</b> <span class="badge ${avgC>=dp.avg?'good':'bad'}">≥ ${dp.avg} ₽</span></td>
                <td style="color:var(--muted)">
                  ${fmtRub(c.cash)} / ${fmtRub(c.card)}
                  ${c.zPhotoUrl ? `<button type="button" class="badge accent" data-mv="${esc(c.zPhotoUrl)}" data-mvt="Z-отчёт · ${esc(c.date)} · ${esc(c.barista)}" style="border:0;cursor:pointer;margin-left:4px;" title="Открыть фото кассового отчёта">🧾 Z</button>` : ''}
                  ${c.grinderPhotoUrl ? `<button type="button" class="badge accent" data-mv="${esc(c.grinderPhotoUrl)}" data-mvt="Счётчик «Хаус» · ${esc(c.date)} · ${esc(c.barista)}" style="border:0;cursor:pointer;margin-left:4px;" title="Открыть фото счётчика «Хаус»">⚙️ Хаус</button>` : ''}
                  ${(c.grinderHouseCounter != null || c.counterEnd != null) ? `<span class="badge" style="margin-left:4px;" title="Счётчик гриндера «Хаус»">${esc(c.grinderHouseCounter != null ? c.grinderHouseCounter : c.counterEnd)}</span>` : ''}
                  ${c.writeoffShotsBreakdown ? `<span class="badge warn" style="margin-left:4px;" title="Персонал / Акция / Проверка / Прочее">☕ -${(Number(c.writeoffShotsBreakdown.staff)||0)+(Number(c.writeoffShotsBreakdown.promo)||0)+(Number(c.writeoffShotsBreakdown.check)||0)+(Number(c.writeoffShotsBreakdown.other)||0)} ш.</span>` : ''}
                  ${(c.cashFact != null && c.cashFact !== '' && c.cashDiff != null) ? `<span class="badge ${Math.abs(Number(c.cashDiff))>=50?(Number(c.cashDiff)<0?'bad':'warn'):'good'}" style="margin-left:4px;" title="Размен: ${fmtRub(c.cashOpening||0)} · Инкассация: ${fmtRub(c.cashEncashment||0)} · Факт: ${fmtRub(c.cashFact||0)}">${Number(c.cashDiff)===0?'✓ 0 ₽':((Number(c.cashDiff)>0?'+':'')+fmtRub(c.cashDiff))}</span>` : ''}
                </td>
                <td>${esc(c.barista)}${c.secondBarista ? ` <span class="badge accent" title="Сдвоенная смена">+ ${esc(c.secondBarista)}</span>` : ''}</td>
              </tr>`;
            }).join('') : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:16px;">Нет смен за период (${esc(rng.label)})</td></tr>`}
          </tbody></table></div>
        </div>
        <div class="card dash-widget" data-widget-id="expenses" data-widget-title="💸 Расходы">
          <div class="card-head">
            <div><h2 class="card-title">Расходы (${fmtRub(totalExp)})</h2></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              ${[
                ['date', '📅', 'desc'],
                ['amount', '💸 Сумма', 'desc'],
                ['category', '🏷 Кат.', 'asc']
              ].map(([k, lbl, defD]) => {
                const act = stExp.key === k;
                const arrow = act ? (stExp.dir === 'desc' ? ' ↓' : ' ↑') : '';
                return `<button class="date-pill ${act ? 'active' : ''}" data-sort-tbl="finExp" data-sort-key="${k}" data-sort-def="${defD}">${lbl}${arrow}</button>`;
              }).join('')}
              <button class="chip-btn accent" id="e-add">+ Расход</button>
            </div>
          </div>
          <div class="stack">${sortedFinExp.length ? sortedFinExp.map(e=>`<div class="row-item"><div class="row-main"><div class="row-title">${esc(e.category)} · ${fmtRub(e.amount)}</div><div class="row-sub">${e.date} ${e.comment?'· '+esc(e.comment):''}</div></div><button class="chip-btn bad" data-de="${esc(e.id)}">✕</button></div>`).join('') : `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;color:var(--muted);font-size:13px;padding:10px 4px;"><span>Нет расходов за выбранный период</span><button type="button" class="chip-btn accent" id="e-add-empty">+ Добавить первый расход</button></div>`}</div>
        </div>`;
      bindSortHeaders(root);
      root.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => openMediaViewer(b.dataset.mv, b.dataset.mvt));
      const _eAddEmpty = document.getElementById('e-add-empty'); if (_eAddEmpty) _eAddEmpty.onclick = () => document.getElementById('e-add').click();
      document.getElementById('e-add').onclick = () => guard('Добавить расход', () => {
        openModal('Новый расход', `
          <div class="field"><label>Категория</label><select id="ec">${optList(EXP_CATS, EXP_CATS[0])}</select></div>
          <div class="field"><label>Сумма вручную (₽)</label><input id="ea" type="number" min="1" placeholder="350"></div>
          <div class="field"><label>Комментарий</label><input id="em" placeholder="Молоко / стаканчики"></div>
          <button class="btn-lg primary" id="esv">Сохранить</button>
        `);
        document.getElementById('esv').onclick = () => {
          const a = Number(document.getElementById('ea').value)||0; if (a<=0) return;
          state.expenses.unshift({ id:'#'+(state.expenses.length+1), date:getTodayISO(), category:document.getElementById('ec').value, amount:a, comment:document.getElementById('em').value.trim() });
          saveSharedState(state, 'Администратор', 'Добавлен расход ' + fmtRub(a)); closeModal(); render();
        };
      });
      root.querySelectorAll('[data-de]').forEach(b => b.onclick = () => guard('Удалить расход', async () => {
        const expId = b.dataset.de;
        const expIdx = (state.expenses || []).findIndex(x => x.id === expId);
        if (expIdx < 0) return;
        const expObj = state.expenses[expIdx];
        const label = expObj ? (expObj.category + ' · ' + fmtRub(expObj.amount)) : expId;
        if (!(await appConfirm('Удалить расход?', 'Удалить запись «' + label + '»?', 'Удалить', true))) return;
        state.expenses = state.expenses.filter(x => x.id !== expId);
        let undone = false;
        const commitDelete = () => {
          if (undone) return;
          saveSharedState(state, 'Администратор', 'Удалён расход ' + expId);
        };
        const tId = setTimeout(commitDelete, 5200);
        const onUnload = () => { clearTimeout(tId); commitDelete(); };
        if (typeof window !== 'undefined') window.addEventListener('beforeunload', onUnload, { once: true });
        render();
        showToast('Удалён расход «' + label + '»', {
          actionLabel: 'Отменить',
          ms: 5200,
          onAction: () => {
            undone = true;
            clearTimeout(tId);
            if (typeof window !== 'undefined') window.removeEventListener('beforeunload', onUnload);
            state.expenses.splice(Math.min(expIdx, state.expenses.length), 0, expObj);
            render();
            showToast('↩ Расход восстановлен');
          }
        });
      }));
      applyTabLayout(root, 'finances');
      return;
    }

    if (tab === 'planning') {
      const weekTotalRev = (state.plans || []).reduce((a, p) => a + getDayPlan(p.day).rev, 0);
      const weekTotalChk = (state.plans || []).reduce((a, p) => a + getDayPlan(p.day).checks, 0);
      const weekWorkDays = (state.plans || []).filter(p => !getDayPlan(p.day).isDayOff && getDayPlan(p.day).rev > 0).length;
      const weekAvgChk = weekTotalChk > 0 ? Math.round(weekTotalRev / weekTotalChk) : 0;
      const stPl = sortState.finPlans;
      const indexedPlans = (state.plans || []).map((p, idx) => ({ p, idx }));
      const sortedFinPlans = sortList(indexedPlans, stPl.dir, x => {
        if (stPl.key === 'rev') return Number(x.p.rev || x.p.revenue || 0);
        if (stPl.key === 'checks') return Number(x.p.checks || 0);
        if (stPl.key === 'avg') return Number(x.p.avg || x.p.avgCheck || state.minAvgCheck || 35);
        if (stPl.key === 'roster') return String(x.p.roster || '');
        return x.idx;
      });
      const todayIsoPl = getTodayISO();
      const todayWdPl = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][new Date().getDay()];
      const activeStaffNamesPl = (state.staff || []).filter(s => s && s.active !== false && s.name).map(s => s.name);
      const ovDayPl = (state.dailyOverrides && state.dailyOverrides[todayIsoPl]) || { roster: null, assignees: {} };
      const ovRosterPl = Array.isArray(ovDayPl.roster) && ovDayPl.roster.length ? ovDayPl.roster : null;
      const curShiftPl = ovRosterPl || (Array.isArray(state.todayShiftStaff) && state.todayShiftStaff.length ? state.todayShiftStaff : []);
      const curS1Pl = curShiftPl[0] || activeStaffNamesPl[0] || '';
      const curS2Pl = curShiftPl[1] || '';
      const ovAssigneesPl = (ovDayPl.assignees && typeof ovDayPl.assignees === 'object') ? ovDayPl.assignees : {};
      const liveBlocksPl = (state.blocks || []).filter(b => b && b.active !== false && !b.isCash);

      root.innerHTML = `
        <div class="card dash-widget" data-widget-id="today_live" data-widget-title="⚡ Смена и назначения на СЕГОДНЯ" style="margin-bottom:16px;">
          <div class="card-head">
            <div>
              <h2 class="card-title">⚡ Смена и назначения на СЕГОДНЯ (${esc(todayIsoPl)} · ${esc(todayWdPl)})</h2>
              <div class="card-sub">${ovRosterPl ? '<span class="badge warn">⚡ Скорректировано в моменте</span> ' : ''}На смене: <b>${curShiftPl.length ? esc(curShiftPl.join(' + ')) : (state.todayDayOff ? 'Выходной по графику' : 'По графику')}</b></div>
            </div>
            <span id="ov-roster-status" class="badge" style="display:none;"></span>
          </div>
          <div class="grid-2" style="gap:8px;margin-bottom:10px;">
            <div class="field" style="margin-bottom:0;"><label style="font-size:11.5px;">Бариста 1 на сегодня</label><select id="ov-s1">${activeStaffNamesPl.map(n => `<option value="${esc(n)}" ${n===curS1Pl?'selected':''}>${esc(n)}</option>`).join('')}</select></div>
            <div class="field" style="margin-bottom:0;"><label style="font-size:11.5px;">Бариста 2 (если вышел на замену)</label><select id="ov-s2"><option value="">— Один —</option>${activeStaffNamesPl.map(n => `<option value="${esc(n)}" ${n===curS2Pl?'selected':''}>${esc(n)}</option>`).join('')}</select></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
            <button type="button" class="chip-btn accent" id="btn-save-today-roster">💾 Применить смену на сегодня</button>
            ${ovRosterPl ? '<button type="button" class="chip-btn" id="btn-reset-today-roster">↩ По графику</button>' : ''}
          </div>
          <div style="border-top:1px solid var(--border);padding-top:12px;">
            <div style="font-weight:700;font-size:13.5px;margin-bottom:8px;">🎯 Назначение чек-листов на СЕГОДНЯ (мгновенно в бот и терминал)</div>
            <div class="stack" style="gap:8px;">
              ${liveBlocksPl.map(b => {
                const ovVal = ovAssigneesPl[b.name];
                const curA = ovVal !== undefined ? String(ovVal) : (String(b.assignee || '').trim() || '__SHIFT__');
                const tCnt = blockTasks(b.name).length;
                return `<div class="row-item" style="padding:8px 10px;">
                  <div class="row-main">
                    <div class="row-title" style="font-size:13.5px;">${esc(b.name)} <span style="font-size:11.5px;color:var(--muted);">(${tCnt})</span></div>
                    <div class="row-sub">🕒 ${esc(b.openTime)}–${esc(b.deadline)} ${ovVal && ovVal !== '__SHIFT__' ? '· <span style="color:var(--accent);font-weight:600;">⚡ переназначен</span>' : ''}</div>
                  </div>
                  <div style="min-width:160px;max-width:210px;flex:0 0 auto;">
                    <select class="ov-blk-sel" data-blk="${esc(b.name)}" style="font-size:13px;min-height:38px;">
                      <option value="__SHIFT__" ${curA==='__SHIFT__'?'selected':''}>👥 По смене сегодня</option>
                      ${activeStaffNamesPl.map(n => `<option value="${esc(n)}" ${curA===n?'selected':''}>👤 ${esc(n)}</option>`).join('')}
                    </select>
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>
        </div>
        <div class="dash-widget" data-widget-id="kpi" data-widget-title="🎯 KPI плана недели"><div class="kpi-grid">
          <div class="kpi"><div class="kpi-lbl">🎯 План недели</div><div class="kpi-val">${fmtRub(weekTotalRev)}</div><div class="kpi-meta">Пн–Вс</div></div>
          <div class="kpi"><div class="kpi-lbl">🧾 Чеков/нед.</div><div class="kpi-val">${weekTotalChk}</div><div class="kpi-meta">🎯 цель</div></div>
          <div class="kpi"><div class="kpi-lbl">🏷 Ср. чек</div><div class="kpi-val" style="color:var(--accent)">${weekAvgChk} ₽</div><div class="kpi-meta">Пн–Вс</div></div>
          <div class="kpi"><div class="kpi-lbl">🗓 Раб. дней</div><div class="kpi-val" style="color:var(--good)">${weekWorkDays}</div><div class="kpi-meta">выходных: ${7 - weekWorkDays}</div></div>
        </div></div>
        <div class="card dash-widget" data-widget-id="week_plans" data-widget-title="📅 График и планы (Пн–Вс)" style="margin-bottom:16px;">
          <div class="card-head">
            <div>
              <h2 class="card-title">График смен и планы по дням (Пн–Вс)</h2>
              <div class="card-sub">🎯 ${fmtRub(weekTotalRev)} · 🧾 ${weekTotalChk} · 🏷 ${weekAvgChk} ₽</div>
            </div>
            <button class="chip-btn accent" id="btn-edit-week-plans">📋 Настроить всю неделю</button>
          </div>
          <div class="tbl-wrap"><table><thead><tr>${sortTh('finPlans','dayIdx','День','asc')}${sortTh('finPlans','rev','План выручки','desc')}${sortTh('finPlans','checks','Чеков','desc')}${sortTh('finPlans','avg','Мин. ср. чек','desc')}${sortTh('finPlans','roster','Смена','asc')}<th></th></tr></thead><tbody>
            ${sortedFinPlans.map(({p, idx: i})=>{
              const dp = getDayPlan(p.day);
              return `<tr style="${dp.isDayOff?'opacity:0.65;':''}"><td><b>${esc(p.day)}</b></td><td><b>${dp.isDayOff?'Выходной':fmtRub(dp.rev)}</b></td><td>${dp.isDayOff?'—':dp.checks}</td><td>${dp.isDayOff?'<span class="badge">Выходной</span>':`<span class="badge accent">${dp.avg} ₽</span>`}</td><td style="font-size:12px;color:var(--ink);cursor:pointer;" data-ep="${i}" title="Нажмите, чтобы изменить бариста и график смены">${esc(p.roster || 'Назначить смену…')}</td><td><button class="chip-btn" data-ep="${i}" style="padding:4px 8px;" title="Изменить график и план дня">✏️</button></td></tr>`;
            }).join('')}
            <tr style="background:var(--surface-2);font-weight:700;"><td>Итого</td><td>${fmtRub(weekTotalRev)}</td><td>${weekTotalChk}</td><td><span class="badge good">${weekAvgChk} ₽</span></td><td style="font-size:12px;color:var(--muted)">${weekWorkDays} / ${7 - weekWorkDays} вых.</td><td></td></tr>
          </tbody></table></div>
        </div>
        <div class="card dash-widget" data-widget-id="checklist_assign" data-widget-title="✅ Назначение чек-листов">
          <div class="card-head"><div><h2 class="card-title">✅ Назначение чек-листов (${state.blocks.length})</h2></div></div>
          <div class="stack">
            ${state.blocks.map(b => {
              const schedLabel = b.scheduleType==='weekly' && Array.isArray(b.scheduleDays) && b.scheduleDays.length
                ? `📅 ${esc(b.scheduleDays.join(', '))}`
                : (b.scheduleType==='date' && b.scheduleDate ? `📅 ${esc(b.scheduleDate)}` : '📅 Ежедневно');
              return `<div class="row-item">
                <div class="row-main">
                  <div class="row-title">${esc(b.name)} ${b.active===false?'<span class="badge bad">⏸</span>':''} ${b.assignee?`<span class="badge accent">👤 ${esc(b.assignee)}</span>`:'<span class="badge">👤 Все</span>'}</div>
                  <div class="row-sub">🕒 ${esc(b.openTime)}–${esc(b.deadline)} · ${schedLabel}</div>
                </div>
                <button type="button" class="chip-btn" data-eb="${esc(b.id)}" title="Настроить окно и расписание">⚙️</button>
              </div>`;
            }).join('')}
          </div>
        </div>`;
      bindSortHeaders(root);
      const setOvBadge = (txt, cls) => {
        const el = document.getElementById('ov-roster-status');
        if (!el) return;
        el.style.display = 'inline-flex';
        el.className = 'badge ' + (cls || '');
        el.textContent = txt;
      };
      const applyLiveOverrides = async (rosterVal, assigneesPatch, okMsg) => {
        setOvBadge('⏳ Сохранение...', 'warn');
        if (!window.CoffeeCloudV93 || typeof window.CoffeeCloudV93.saveDailyOverrides !== 'function') {
          showToast('Обновите страницу (нет метода saveDailyOverrides)');
          return;
        }
        const res = await window.CoffeeCloudV93.saveDailyOverrides(todayIsoPl, rosterVal, assigneesPatch);
        if (res && res.ok) {
          state.dailyOverrides = state.dailyOverrides || {};
          state.dailyOverrides[todayIsoPl] = res.dailyOverrides || { roster: null, assignees: {} };
          if (Array.isArray(rosterVal)) state.todayShiftStaff = rosterVal.slice();
          saveSharedState(state, 'Администратор', '');
          setOvBadge('✓ Сохранено', 'good');
          showToast(okMsg || '✓ Сохранено в Google Таблице');
          render();
        } else {
          setOvBadge('⚠️ Ошибка', 'bad');
          showToast('Ошибка сохранения: ' + ((res && res.error) || 'проверьте вход по PIN'));
        }
      };
      const btnSaveOvRoster = document.getElementById('btn-save-today-roster');
      if (btnSaveOvRoster) btnSaveOvRoster.onclick = () => guard('Смена на сегодня', () => {
        const s1 = String((document.getElementById('ov-s1') || {}).value || '').trim();
        const s2 = String((document.getElementById('ov-s2') || {}).value || '').trim();
        const list = [s1, s2].filter((x, i, a) => x && a.indexOf(x) === i);
        if (!list.length) { showToast('Выберите хотя бы одного бариста'); return; }
        applyLiveOverrides(list, undefined, '✓ Смена на сегодня обновлена: ' + list.join(' + '));
      });
      const btnResetOvRoster = document.getElementById('btn-reset-today-roster');
      if (btnResetOvRoster) btnResetOvRoster.onclick = () => guard('Смена по графику', () => {
        applyLiveOverrides(null, undefined, '✓ Возвращена смена по графику');
      });
      root.querySelectorAll('.ov-blk-sel').forEach(sel => {
        sel.onchange = () => guard('Назначить чек-лист', () => {
          const blkName = sel.dataset.blk;
          const val = String(sel.value || '__SHIFT__');
          const patch = {};
          patch[blkName] = val;
          applyLiveOverrides(undefined, patch, val === '__SHIFT__' ? ('✓ «' + blkName + '» назначен на смену') : ('✓ «' + blkName + '» → ' + val));
        });
      });
      root.querySelectorAll('[data-otch-tab]').forEach(btn => btn.onclick = () => { window._otch02Scope = btn.dataset.otchTab; render(); });
      const otchTgBtn = document.getElementById('btn-otch-tg');
      if (otchTgBtn) otchTgBtn.onclick = () => guard('Отправить сводку ОТЧ-02', async () => {
        if (!window.CoffeeCloudV94 || !window.CoffeeCloudV94.sendDisciplineSummary) return;
        otchTgBtn.disabled = true;
        try {
          const r = await window.CoffeeCloudV94.sendDisciplineSummary(window._otch02Scope || 'day', getTodayISO());
          showToast(r && r.ok ? '✓ Сводка ОТЧ-02 отправлена в Telegram' : 'Ошибка отправки');
        } finally { otchTgBtn.disabled = false; }
      });
      root.querySelectorAll('[data-eb]').forEach(b => b.onclick = () => guard('Настроить окно', () => openBlockSettingsModal(b.dataset.eb)));
      async function persistAllPlansToServer(toastOk) {
        const plansObj = {};
        const rosterObj = {};
        (state.plans || []).forEach(x => {
          const isOff = /^выходной$/i.test(String(x.roster || '').trim());
          plansObj[x.day] = {
            revenue: isOff ? 0 : Math.max(0, Number(x.rev !== undefined ? x.rev : (x.revenue !== undefined ? x.revenue : 2200)) || 0),
            avgCheck: isOff ? 0 : Math.max(0, Number(x.avg !== undefined ? x.avg : (x.avgCheck !== undefined ? x.avgCheck : 35)) || 0),
            checks: isOff ? 0 : Math.max(0, Number(x.checks !== undefined ? x.checks : 75) || 0)
          };
          rosterObj[x.day] = String(x.roster || '').trim();
        });
        let res = { ok: true, queued: true };
        if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.saveDailyPlans === 'function') {
          window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
          res = await window.CoffeeCloudV93.saveDailyPlans(plansObj, rosterObj);
        }
        if (res && (res.ok || res.queued)) {
          saveSharedState(state, 'Администратор', '');
          closeModal();
          showToast(res.queued ? (toastOk + ' (в очереди, уйдёт при связи)') : (toastOk + ' в Google Таблице!'));
          render();
          return true;
        }
        showToast('Ошибка сохранения планов: ' + ((res && res.error) || 'проверьте вход по PIN'));
        return false;
      }

      const openWeekScheduleModal = () => guard('График и планы на всю неделю', () => {
        const daysOrder = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
        const byDay = {};
        (state.plans || []).forEach(p => { if (p && p.day) byDay[p.day] = p; });
        const staffNames = (state.staff || []).filter(s => s && s.active !== false && s.name).map(s => s.name);
        if (!staffNames.length) staffNames.push('Бариста');
        openModal('📅 График смен и планы на неделю (Пн–Вс)', `
          <div style="font-size:12px;color:var(--muted);margin-bottom:10px;">Назначьте бариста, часы смены и планы на каждый день недели. Для выходного поставьте галочку «Выходной».</div>
          <div class="stack" style="gap:10px;margin-bottom:14px;">
            ${daysOrder.map((d) => {
              const p = byDay[d] || { day: d, rev: 2200, checks: 75, avg: 35, roster: '' };
              const dp = getDayPlan(d);
              const rawR = String(p.roster || '').trim();
              const isOff = dp.isDayOff || /^выходной$/i.test(rawR);
              const hm = rawR.match(/\(([^)]+)\)/);
              const curHr = isOff ? 'Выходной' : ((hm && hm[1].trim()) || SHIFT_HOURS[0]);
              const hrsList = SHIFT_HOURS.includes(curHr) ? SHIFT_HOURS : [curHr, ...SHIFT_HOURS];
              const parts = rawR.replace(/\([^)]*\)/g, '').split(/[+,;/]+/).map(x => x.trim()).filter(Boolean);
              const s1 = staffNames.find(n => parts[0] && (n.toLowerCase() === parts[0].toLowerCase() || parts[0].toLowerCase().includes(n.toLowerCase()) || n.toLowerCase().includes(parts[0].toLowerCase()))) || staffNames[0];
              const s2 = parts[1] ? (staffNames.find(n => n !== s1 && (n.toLowerCase() === parts[1].toLowerCase() || parts[1].toLowerCase().includes(n.toLowerCase()) || n.toLowerCase().includes(parts[1].toLowerCase()))) || '') : '';
              return `<div class="card-soft" style="padding:8px 10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <b>${d}</b>
                  <label style="font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;"><input type="checkbox" class="wk-off" data-d="${d}" ${isOff?'checked':''} style="width:auto;">Выходной</label>
                </div>
                <div class="grid-3" style="gap:6px;margin-bottom:6px;">
                  <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Бариста 1</label><select class="wk-s1" data-d="${d}" ${isOff?'disabled':''}>${optList(staffNames, s1)}</select></div>
                  <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Бариста 2 (опц.)</label><select class="wk-s2" data-d="${d}" ${isOff?'disabled':''}><option value="">— Один —</option>${staffNames.map(n => `<option value="${esc(n)}" ${n===s2?'selected':''}>${esc(n)}</option>`).join('')}</select></div>
                  <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Смена / часы</label><select class="wk-hr" data-d="${d}" ${isOff?'disabled':''}>${hrsList.filter(h => h !== 'Выходной').map(h => `<option value="${esc(h)}" ${h===curHr?'selected':''}>${esc(h)}</option>`).join('')}</select></div>
                </div>
                <div class="grid-3" style="gap:6px;">
                  <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Выручка ₽</label><input class="wk-rev" data-d="${d}" type="number" min="0" step="50" value="${dp.rev}" ${isOff?'disabled':''}></div>
                  <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Чеков</label><input class="wk-chk" data-d="${d}" type="number" min="0" step="1" value="${dp.checks}" ${isOff?'disabled':''}></div>
                  <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Ср. чек ₽</label><input class="wk-avg" data-d="${d}" type="number" min="0" step="1" value="${dp.avg}" ${isOff?'disabled':''}></div>
                </div>
              </div>`;
            }).join('')}
          </div>
          <button class="btn-lg primary" id="wk-save-all">💾 Сохранить график и планы (Пн–Вс)</button>
        `);
        document.querySelectorAll('.wk-off').forEach(cb => {
          cb.onchange = () => {
            const d = cb.dataset.d;
            ['.wk-rev', '.wk-chk', '.wk-avg', '.wk-s1', '.wk-s2', '.wk-hr'].forEach(sel => {
              const el = document.querySelector(sel + '[data-d="' + d + '"]');
              if (el) { el.disabled = cb.checked; if (cb.checked && el.tagName === 'INPUT') el.value = '0'; }
            });
          };
        });
        document.getElementById('wk-save-all').onclick = async () => {
          const btn = document.getElementById('wk-save-all');
          btn.disabled = true; btn.textContent = 'Сохранение...';
          const prevPlans = (state.plans || []).map(x => Object.assign({}, x));
          try {
            state.plans = daysOrder.map(d => {
              const isOff = !!(document.querySelector('.wk-off[data-d="' + d + '"]') && document.querySelector('.wk-off[data-d="' + d + '"]').checked);
              const rv = isOff ? 0 : Math.max(0, Number((document.querySelector('.wk-rev[data-d="' + d + '"]') || {}).value) || 0);
              const ch = isOff ? 0 : Math.max(0, Number((document.querySelector('.wk-chk[data-d="' + d + '"]') || {}).value) || 0);
              const av = isOff ? 0 : Math.max(0, Number((document.querySelector('.wk-avg[data-d="' + d + '"]') || {}).value) || 0);
              const emp1 = (document.querySelector('.wk-s1[data-d="' + d + '"]') || {}).value || staffNames[0];
              const emp2 = (document.querySelector('.wk-s2[data-d="' + d + '"]') || {}).value || '';
              const hr = (document.querySelector('.wk-hr[data-d="' + d + '"]') || {}).value || SHIFT_HOURS[0];
              const whoStr = (emp2 && emp2 !== emp1) ? (emp1 + ' + ' + emp2) : emp1;
              const ros = isOff ? 'Выходной' : (whoStr + ' (' + hr + ')');
              return { day: d, rev: rv, revenue: rv, checks: ch, avg: av, avgCheck: av, roster: ros };
            });
            const ok = await persistAllPlansToServer('✓ График и планы на всю неделю сохранены');
            if (!ok) state.plans = prevPlans;
          } catch (err) {
            state.plans = prevPlans;
            showToast('Сетевая ошибка сохранения графика');
          } finally {
            if (btn) { btn.disabled = false; btn.textContent = '💾 Сохранить график и планы (Пн–Вс)'; }
          }
        };
      });
      const bulkBtn = document.getElementById('btn-edit-week-plans');
      if (bulkBtn) bulkBtn.onclick = openWeekScheduleModal;

      root.querySelectorAll('[data-ep]').forEach(b => b.onclick = () => guard('План дня', () => {
        const p = state.plans[Number(b.dataset.ep)];
        if (!p) return;
        const dp = getDayPlan(p.day);
        const names = state.staff.filter(s => s && s.active !== false && s.name).map(s => s.name);
        if (!names.length) names.push('Бариста');
        const rawRoster = String(p.roster || '').trim();
        const isDayOff = /^выходной$/i.test(rawRoster);
        const hrMatch = rawRoster.match(/\(([^)]+)\)/);
        const rawHr = isDayOff ? 'Выходной' : ((hrMatch && hrMatch[1].trim()) || SHIFT_HOURS[0]);
        const isCustomHr = !isDayOff && !SHIFT_HOURS.includes(rawHr);
        const curHrSel = isCustomHr ? '__custom__' : rawHr;
        const cleanNames = rawRoster.replace(/\([^)]*\)/g, '').split(/[+,;/]+/).map(x => x.trim()).filter(Boolean);
        const sel1 = names.find(n => cleanNames[0] && (n.toLowerCase() === cleanNames[0].toLowerCase() || cleanNames[0].toLowerCase().includes(n.toLowerCase()) || n.toLowerCase().includes(cleanNames[0].toLowerCase()))) || names[0];
        const sel2 = cleanNames[1]
          ? (names.find(n => n !== sel1 && (n.toLowerCase() === cleanNames[1].toLowerCase() || cleanNames[1].toLowerCase().includes(n.toLowerCase()) || n.toLowerCase().includes(cleanNames[1].toLowerCase()))) || '')
          : '';
        openModal('Индивидуальный план на ' + p.day, `
          <div class="grid-3">
            <div class="field"><label>План выручки (₽)</label><input id="pr" type="number" min="0" step="50" value="${dp.rev}"></div>
            <div class="field"><label>План чеков (шт.)</label><input id="pc" type="number" min="0" step="1" value="${dp.checks}"></div>
            <div class="field"><label>Мин. ср. чек (₽)</label><input id="pa" type="number" min="0" step="1" value="${dp.avg}"></div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;font-size:12px;color:var(--muted);">
            <span id="p-calc-hint">Расчётный ср. чек: <b>${dp.checks>0?Math.round(dp.rev/dp.checks):0} ₽</b></span>
            <button type="button" class="chip-btn" id="p-auto-chk" style="padding:3px 9px;font-size:11.5px;">🧮 Посчитать чеки</button>
          </div>
          <div class="grid-2">
            <div class="field"><label>Сотрудник 1</label><select id="ps" ${isDayOff?'disabled':''}>${optList(names, sel1)}</select></div>
            <div class="field"><label>Сотрудник 2 (если 2 смены)</label><select id="ps2" ${isDayOff?'disabled':''}><option value="">— Один бариста —</option>${names.map(n => `<option value="${esc(n)}" ${n === sel2 ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Смена / график</label>
            <select id="ph">${SHIFT_HOURS.map(h => `<option value="${esc(h)}" ${h===curHrSel?'selected':''}>${esc(h)}</option>`).join('')}<option value="__custom__" ${curHrSel==='__custom__'?'selected':''}>✏️ Свой график...</option></select>
          </div>
          <div class="field" id="ph-custom-wrap" style="display:${curHrSel==='__custom__'?'block':'none'};"><label>Свой график смены (например: 07:00–21:00)</label><input id="ph-custom" value="${esc(isCustomHr?rawHr:'07:30–22:30')}" placeholder="07:00–21:00"></div>
          <button class="btn-lg primary" id="psv">Сохранить план на ${esc(p.day)}</button>
        `);
        const updateHint = () => {
          const rv = Number((document.getElementById('pr') || {}).value) || 0;
          const ch = Number((document.getElementById('pc') || {}).value) || 0;
          const hEl = document.getElementById('p-calc-hint');
          if (hEl) hEl.innerHTML = 'Расчётный ср. чек: <b>' + (ch > 0 ? Math.round(rv / ch) : 0) + ' ₽</b>';
        };
        document.getElementById('pr').oninput = updateHint;
        document.getElementById('pc').oninput = updateHint;
        document.getElementById('p-auto-chk').onclick = () => {
          const rv = Number(document.getElementById('pr').value) || 0;
          const av = Number(document.getElementById('pa').value) || 35;
          if (av > 0) document.getElementById('pc').value = Math.round(rv / av);
          updateHint();
        };
        document.getElementById('ph').onchange = (e) => {
          const v = e.target.value;
          const isOff = v === 'Выходной';
          document.getElementById('ph-custom-wrap').style.display = v === '__custom__' ? 'block' : 'none';
          document.getElementById('ps').disabled = isOff;
          document.getElementById('ps2').disabled = isOff;
          if (isOff) {
            document.getElementById('pr').value = '0';
            document.getElementById('pc').value = '0';
            document.getElementById('pa').value = '0';
            updateHint();
          }
        };
        document.getElementById('psv').onclick = async () => {
          const btn = document.getElementById('psv');
          if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
          const prevP = Object.assign({}, p);
          const hrRaw = document.getElementById('ph').value;
          const hr = hrRaw === '__custom__' ? (document.getElementById('ph-custom').value.trim() || '07:30–22:30') : hrRaw;
          const isOff = hr === 'Выходной';
          const rVal = isOff ? 0 : Math.max(0, Number(document.getElementById('pr').value) || 0);
          const cVal = isOff ? 0 : Math.max(0, Number(document.getElementById('pc').value) || 0);
          const aVal = isOff ? 0 : Math.max(0, Number(document.getElementById('pa').value) || 0);
          p.rev = rVal; p.revenue = rVal;
          p.checks = cVal;
          p.avg = aVal; p.avgCheck = aVal;
          const emp1 = document.getElementById('ps').value;
          const emp2 = document.getElementById('ps2').value;
          if (isOff) {
            p.roster = 'Выходной';
          } else {
            const whoStr = (emp2 && emp2 !== emp1) ? (emp1 + ' + ' + emp2) : emp1;
            p.roster = whoStr + ' (' + hr + ')';
          }
          try {
            const ok = await persistAllPlansToServer('✓ План на ' + p.day + ' сохранён');
            if (!ok) Object.assign(p, prevP);
          } catch (err) {
            Object.assign(p, prevP);
            showToast('Сетевая ошибка сохранения плана: ' + ((err && err.message) || 'повторите'));
          } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Сохранить план на ' + p.day; }
          }
        };
      }));
      applyTabLayout(root, 'planning');
      return;
    }

    if (tab === 'import') {
      root.innerHTML = `
        <div class="card dash-widget" data-widget-id="import_csv" data-widget-title="📥 Импорт POS (CSV)" style="margin-bottom:16px;">
          <div class="card-head">
            <div><h2 class="card-title">📥 Импорт</h2></div>
            <label class="chip-btn accent" style="cursor:pointer;">📂 Выбрать CSV<input id="csv-imp-in" type="file" accept=".csv,.txt,text/csv" multiple style="display:none;"></label>
          </div>
          <div class="seg" style="margin-bottom:10px;">
            <button type="button" class="${importKind==='sales'?'active':''}" data-imp-kind="sales">🧾 Продажи</button>
            <button type="button" class="${importKind==='transactions'?'active':''}" data-imp-kind="transactions">💳 Транзакции</button>
            <button type="button" class="${importKind==='both'?'active':''}" data-imp-kind="both">🔀 Оба файла</button>
          </div>
          <div id="csv-imp-preview" style="display:none;margin-top:10px;"></div>
        </div>
        <div class="card dash-widget" data-widget-id="export_report" data-widget-title="📤 Экспорт и бэкап">
          <div class="card-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><h2 class="card-title">📤 Экспорт</h2><span class="badge" title="${esc(rng.label)}">📅 ${esc(rng.short || rng.label)}</span></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="chip-btn good" id="btn-gen-report">📊 Отчёт за период</button>
              <button class="chip-btn" id="btn-go-backup">🗄️ Бэкап</button>
            </div>
          </div>
        </div>`;
      root.querySelectorAll('[data-imp-kind]').forEach(b => b.onclick = () => {
        importKind = b.dataset.impKind || 'sales';
        render();
      });
      const repBtn = document.getElementById('btn-gen-report');
      if (repBtn) repBtn.onclick = () => openReportModal(fCash, fExpenses, fChecklists, fIncidents, rng.label);
      const bkpBtn = document.getElementById('btn-go-backup');
      if (bkpBtn) bkpBtn.onclick = () => { tab = 'settings'; render(); };
      const csvIn = document.getElementById('csv-imp-in');
      if (csvIn) csvIn.onchange = async (ev) => {
        const files = Array.from(ev.target.files || []);
        if (!files.length || !window.CoffeePosCsvV93) return;
        const loaded = await Promise.all(files.map(f => (window.CoffeePosCsvV93 && window.CoffeePosCsvV93.readCsvFile ? window.CoffeePosCsvV93.readCsvFile(f) : f.text()).then(text => ({ name: f.name, text }))));
        const staffNames = (state.staff || []).map(s => s.name).filter(Boolean);
        const perFile = loaded.map(f => window.CoffeePosCsvV93.parseSingleCsvFile ? window.CoffeePosCsvV93.parseSingleCsvFile(f.name, f.text, staffNames) : { ok: true, fileName: f.name, type: 'unknown' });
        const batch = window.CoffeePosCsvV93.parsePosBatch(loaded, staffNames);
        const box = document.getElementById('csv-imp-preview');
        if (!box) return;
        box.style.display = 'block';
        if (!batch.days.length) {
          box.innerHTML = `<div class="card-soft" style="border:1px solid var(--bad);">Не удалось распознать CSV: ${esc((batch.errors[0] && batch.errors[0].error) || 'проверьте формат')}</div>`;
          return;
        }
        const fileListHtml = perFile.map(pf => {
          const ico = pf.type === 'transactions' ? '💳' : (pf.type === 'sales' ? '🧾' : '❓');
          const mismatch = importKind !== 'both' && pf.ok && pf.type && pf.type !== importKind;
          return `<div style="font-size:12px;display:flex;justify-content:space-between;gap:8px;align-items:center;">
            <span>${ico} ${esc(pf.fileName)}</span>
            ${mismatch ? `<span class="badge warn" title="Выбрано «${importKind==='sales'?'Продажи':'Транзакции'}», файл распознан как «${pf.type==='transactions'?'Транзакции':'Продажи'}»">⚠️ другой тип</span>` : `<span class="badge good">${pf.type==='transactions'?'💳 Транзакции':(pf.type==='sales'?'🧾 Продажи':'OK')}</span>`}
          </div>`;
        }).join('');
        box.innerHTML = `
          <div class="card-soft" style="border:1px solid var(--accent);padding:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
              <div><b>Готово:</b> ${batch.summary.daysCount} дн. · <b>${fmtRub(batch.summary.totalRevenue)}</b> (💵 ${fmtRub(batch.summary.totalCash)} / 💳 ${fmtRub(batch.summary.totalCard)}) · 🧾 ${batch.summary.totalChecks} · 📦 ${batch.summary.totalProducts}</div>
              <button class="chip-btn good" id="csv-imp-save">✓ Загрузить в Google Таблицу</button>
            </div>
            <div class="stack" style="gap:4px;margin-bottom:8px;">${fileListHtml}</div>
            <div class="stack" style="gap:6px;">
              ${batch.days.map(d => `<div style="font-size:12.5px;padding:6px 8px;border-radius:8px;background:var(--surface);">
                <b>${d.date}</b> · ${esc(d.barista)} · <b>${fmtRub(d.revenue)}</b> (💵 ${fmtRub(d.cash)} / 💳 ${fmtRub(d.card)}) · 🧾 ${d.checks} · 📦 ${d.products.length} · ☕ ${d.coffeeQty}
                ${d.warnings.length ? `<div style="color:var(--warn);font-size:11.5px;margin-top:3px;">⚠️ ${d.warnings.map(esc).join(' · ')}</div>` : ''}
              </div>`).join('')}
            </div>
          </div>`;
        openModal('Выписка POS распознана (' + batch.summary.filesCount + ' ф.)', box.innerHTML.replace('id="csv-imp-save"', 'id="csv-imp-save-m"'));
        const saveBatchFn = async (btnEl) => {
          if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ Загрузка...'; }
          try {
            const api = window.CoffeeCloudV94 || window.CoffeeCloudV93;
            const res = api && api.importPosBatch ? await api.importPosBatch(batch.days, 'sum') : { ok: false };
            if (res && res.ok) {
              batch.days.forEach(d => {
                const ex = state.cash.find(c => c.date === d.date);
                if (ex) { ex.cash = d.cash; ex.card = d.card; ex.revenue = d.revenue; ex.checks = d.checks; ex.barista = d.barista; ex.topItems = d.topItems; ex.coffeeQty = d.coffeeQty; }
                else state.cash.unshift({ date: d.date, cash: d.cash, card: d.card, revenue: d.revenue, checks: d.checks, writeoff: 0, topItems: d.topItems, barista: d.barista, coffeeQty: d.coffeeQty });
              });
              state.cash.sort((a, b) => String(b.date).localeCompare(String(a.date)));
              showToast('✓ Импортировано: ' + res.count + ' дн., чеков: ' + (res.txAdded || 0) + (res.txSkipped ? (' (дублей пропущено: ' + res.txSkipped + ')') : ''));
              box.style.display = 'none';
              closeModal();
              render();
            } else {
              showToast('Ошибка импорта: ' + ((res && res.error) || 'нет связи с сервером'));
            }
          } catch (err) {
            showToast('Сетевая ошибка импорта: ' + ((err && err.message) || 'повторите'));
          } finally {
            if (btnEl) { btnEl.disabled = false; btnEl.textContent = '✓ Загрузить в Google Таблицу'; }
          }
        };
        const mSaveBtn = document.getElementById('csv-imp-save-m');
        if (mSaveBtn) mSaveBtn.onclick = () => guard('Импорт CSV в Google Таблицу', () => saveBatchFn(mSaveBtn));
        const inlineSaveBtn = document.getElementById('csv-imp-save');
        if (inlineSaveBtn) inlineSaveBtn.onclick = () => guard('Импорт CSV в Google Таблицу', () => saveBatchFn(inlineSaveBtn));
      };
      applyTabLayout(root, 'import');
      return;
    }

    if (tab === 'incidents') {
      const resolvedInPeriod = fIncidents.filter(isIncidentResolved);
      const mergedAll = allOpenIncidents.slice();
      const seenIncIds = new Set(mergedAll.map(i => i.id));
      fIncidents.forEach(i => { if (i && !seenIncIds.has(i.id)) { seenIncIds.add(i.id); mergedAll.push(i); } });
      const list = incFilter === 'all' ? mergedAll : (incFilter === 'open' ? allOpenIncidents : resolvedInPeriod);
      const critOpenCnt = allOpenIncidents.filter(i => String(i.priority || '').toLowerCase().includes('крит')).length;
      root.innerHTML = `
        <div class="dash-widget" data-widget-id="summary" data-widget-title="📌 Сводка по поломкам"><div class="kpi-grid">
          <div class="kpi"><div class="kpi-lbl">🔧 Открыто сейчас</div><div class="kpi-val" style="color:${openIncs?'var(--bad)':'var(--good)'}">${openIncs}</div><div class="kpi-meta">За всё время</div></div>
          <div class="kpi"><div class="kpi-lbl">🔴 Критичные</div><div class="kpi-val" style="color:${critOpenCnt?'var(--bad)':'var(--good)'}">${critOpenCnt}</div><div class="kpi-meta">Требуют внимания</div></div>
          <div class="kpi"><div class="kpi-lbl">✅ Решено за период</div><div class="kpi-val" style="color:var(--good)">${resolvedInPeriod.length}</div><div class="kpi-meta">${esc(rng.short || rng.label)}</div></div>
        </div></div>
        <div class="card dash-widget" data-widget-id="list" data-widget-title="🔧 Список поломок"><div class="card-head"><div><h2 class="card-title">Поломки (${list.length})</h2></div><div class="seg"><button class="${incFilter==='open'?'active':''}" data-f="open">Открытые (${openIncs})</button><button class="${incFilter==='resolved'?'active':''}" data-f="resolved">Решённые (${resolvedInPeriod.length})</button><button class="${incFilter==='all'?'active':''}" data-f="all">Все</button></div></div>
        <div class="stack">${list.length ? list.map(i=>`<div class="row-item"><div class="row-main"><div class="row-title">${esc(i.step)} <span class="badge ${i.priority==='Критично'?'bad':'warn'}">${esc(i.priority)}</span></div><div class="row-sub">${i.date} ${i.time} · ${esc(i.who)} — ${esc(i.text||'—')}${i.photoUrl?` · <button type="button" class="badge accent" data-mv="${esc(i.photoUrl)}" data-mvt="${esc(i.step)}" style="border:0;cursor:pointer;">${isVideoMediaUrl(i.photoUrl)?'🎬 Видео':'📷 Фото'}</button>`:''}</div></div><div style="display:flex;gap:6px;align-items:center;">${!isIncidentResolved(i)?`<button class="chip-btn good" data-rs="${esc(i.id)}">✓ Решить</button>`:'<span class="badge good">Решена</span>'}<button type="button" class="chip-btn bad" data-del-inc="${esc(i.id)}" title="Удалить запись полностью">🗑️</button></div></div>`).join('') : '<div style="color:var(--muted);font-size:13px;padding:8px 0;">Поломок нет</div>'}</div></div>`;
      root.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => openMediaViewer(b.dataset.mv, b.dataset.mvt));
      root.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{ incFilter=b.dataset.f; render(); });
      root.querySelectorAll('[data-rs]').forEach(b=>b.onclick=()=>guard('Закрыть поломку', async ()=>{
        const x = state.incidents.find(i=>i.id===b.dataset.rs);
        if (!x) return;
        const prevStatus = x.status || 'Новая проблема';
        x.status = 'Решена';
        if (window.CoffeeCloudV93 && window.CoffeeCloudV93.resolveIncident) {
          await window.CoffeeCloudV93.resolveIncident(x.id, state.sessionName || 'Администратор');
        }
        saveSharedState(state,'Администратор','Решён инцидент '+x.id);
        render();
        showToast('✓ Поломка отмечена как решённая', {
          actionLabel: 'Отменить',
          onAction: async () => {
            x.status = prevStatus;
            if (window.CoffeeCloudV93 && window.CoffeeCloudV93.updateIncident) {
              await window.CoffeeCloudV93.updateIncident({ id: x.id, status: prevStatus, actor: state.sessionName || 'Администратор' });
            }
            saveSharedState(state, 'Администратор', 'Возвращён инцидент ' + x.id);
            render();
            showToast('↩ Статус поломки возвращён');
          }
        });
      }));
      root.querySelectorAll('[data-del-inc]').forEach(b=>b.onclick=()=>guard('Удалить поломку', async ()=>{
        const id = b.dataset.delInc;
        const x = state.incidents.find(i=>i.id===id);
        if (!(await appConfirm('Удалить поломку?', 'Удалить «' + ((x && x.step) || id) + '» из приложения и Google Таблицы?', 'Удалить', true))) return;
        state.incidents = state.incidents.filter(i => i.id !== id);
        if (window.CoffeeCloudV93 && window.CoffeeCloudV93.deleteIncident) {
          await window.CoffeeCloudV93.deleteIncident(id, state.sessionName || 'Администратор');
        }
        saveSharedState(state, 'Администратор', '');
        showToast('🗑️ Поломка удалена');
        render();
      }));
      applyTabLayout(root, 'incidents');
      return;
    }

    if (tab === 'team') {
      const payrollRates = state.payrollRates || {};
      const payrollRows = (state.staff || []).filter(s => s.active !== false).map(s => {
        const sKey = String(s.name || '').trim();
        const sLower = sKey.toLowerCase();
        const sCash = fCash.filter(c => {
          const b1 = String(c.barista || c.who || '').trim().toLowerCase();
          const b2 = String(c.secondBarista || '').trim().toLowerCase();
          return b1 === sLower || (b2 && b2 === sLower);
        });
        const shifts = sCash.length;
        const doubleShifts = sCash.filter(c => {
          const b1 = String(c.barista || c.who || '').trim().toLowerCase();
          const b2 = String(c.secondBarista || '').trim().toLowerCase();
          return b2 && b2 !== b1;
        }).length;
        const rev = Math.round(sCash.reduce((a, c) => {
          const b1 = String(c.barista || c.who || '').trim().toLowerCase();
          const b2 = String(c.secondBarista || '').trim().toLowerCase();
          const share = (b2 && b2 !== b1) ? 0.5 : 1;
          return a + (Number(c.revenue) || 0) * share;
        }, 0));
        const planHits = sCash.filter(c => {
          const dp = getDayPlan(c.date);
          return dp && dp.rev > 0 && (Number(c.revenue) || 0) >= dp.rev;
        }).length;
        const lateChks = fChecklists.filter(c => {
          if (String(c.who || '').trim().toLowerCase() !== sLower) return false;
          const st = String(c.status || '').toLowerCase();
          return st.includes('опозд') || st.includes('просроч') || st.includes('пропущ');
        }).length;
        const r = payrollRates[sKey] || payrollRates[sLower] || { shiftRate: 0, revenuePct: 0, planBonus: 0, latePenalty: 0 };
        const shiftRate = Number(r.shiftRate) || 0;
        const revenuePct = Number(r.revenuePct) || 0;
        const planBonus = Number(r.planBonus) || 0;
        const latePenalty = Number(r.latePenalty) || 0;
        const rawTotal = shifts * shiftRate + rev * (revenuePct / 100) + planHits * planBonus - lateChks * latePenalty;
        const total = Math.max(0, Math.round(rawTotal));
        return { staff: s, name: sKey, shifts, doubleShifts, rev, planHits, lateChks, shiftRate, revenuePct, planBonus, latePenalty, total };
      });
      const totalFot = payrollRows.reduce((a, r) => a + r.total, 0);
      const totalPayrollShifts = payrollRows.reduce((a, r) => a + r.shifts, 0);
      const totalPayrollRev = payrollRows.reduce((a, r) => a + r.rev, 0);

      root.innerHTML = `
        ${isManagerRole ? '' : `<div class="card dash-widget" data-widget-id="payroll" data-widget-title="💸 Табель и расчёт зарплаты" style="margin-bottom:16px;">
          <div class="card-head">
            <div>
              <h2 class="card-title">💸 Табель и расчёт зарплаты (${esc(rng.label)})</h2>
              <div class="card-sub">Итого ФОТ за период: <b>${fmtRub(totalFot)}</b> · смен: <b>${totalPayrollShifts}</b> · выручка: <b>${fmtRub(totalPayrollRev)}</b></div>
            </div>
          </div>
          <div class="tbl-wrap"><table><thead><tr><th>Сотрудник</th><th>Смен</th><th>Выручка</th><th>План ✓</th><th>Опозд.</th><th>Ставка</th><th>К выплате</th><th></th></tr></thead><tbody>
            ${payrollRows.length ? payrollRows.map(r => `<tr>
              <td><b>${esc(r.name)}</b> <span class="badge">${esc(r.staff.role)}</span></td>
              <td><b>${r.shifts}</b>${r.doubleShifts ? ` <span class="badge" title="Из них сдвоенных смен (выручка 50/50)">сдв. ${r.doubleShifts}</span>` : ''}</td>
              <td>${fmtRub(r.rev)}</td>
              <td><span class="badge ${r.planHits>0?'good':''}">${r.planHits}</span></td>
              <td><span class="badge ${r.lateChks>0?'bad':''}">${r.lateChks}</span></td>
              <td style="font-size:12px;color:var(--muted);white-space:nowrap;">${r.shiftRate?fmtRub(r.shiftRate)+'/см':''}${r.revenuePct?(r.shiftRate?' + ':'')+r.revenuePct+'%':''}${r.planBonus?' + '+fmtRub(r.planBonus)+' пл.':''}${r.latePenalty?' − '+fmtRub(r.latePenalty)+' штр.':''}${(!r.shiftRate&&!r.revenuePct&&!r.planBonus&&!r.latePenalty)?'Не задана':''}</td>
              <td><b>${fmtRub(r.total)}</b></td>
              <td style="white-space:nowrap;">
                <button type="button" class="chip-btn" data-pr-edit="${esc(r.name)}" style="padding:4px 8px;" title="Настроить ставку, % и премии">⚙️ Ставка</button>
                <button type="button" class="chip-btn good" data-pr-pay="${esc(r.name)}" data-pr-amt="${r.total}" style="padding:4px 8px;margin-left:4px;" ${r.total<=0?'disabled':''} title="Записать выплату в расходы (Зарплата)">💸 Выплатить</button>
              </td>
            </tr>`).join('') : '<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:14px;">Нет активных сотрудников</td></tr>'}
            <tr style="background:var(--surface-2);font-weight:700;"><td>Итого ФОТ</td><td>${totalPayrollShifts}</td><td>${fmtRub(totalPayrollRev)}</td><td></td><td></td><td></td><td>${fmtRub(totalFot)}</td><td></td></tr>
          </tbody></table></div>
        </div>`}
        <div class="card dash-widget" data-widget-id="staff" data-widget-title="👥 Сотрудники, PIN и Telegram" style="margin-bottom:16px;">
          ${(() => {
            const hideInact = localStorage.getItem('illy_hide_inactive_staff') === '1';
            const inactCnt = (state.staff || []).filter(x => x && x.active === false).length;
            const visStaff = hideInact ? (state.staff || []).filter(x => x && x.active !== false) : (state.staff || []);
            return `<div class="card-head"><div><h2 class="card-title">Сотрудники, личные PIN и Telegram ID</h2></div><div style="display:flex;gap:8px;flex-wrap:wrap;">${inactCnt > 0 ? `<button type="button" class="chip-btn" id="btn-toggle-inactive-staff">${hideInact ? ('👁️ Показать отключённых (' + inactCnt + ')') : ('🙈 Скрыть отключённых (' + inactCnt + ')')}</button>` : ''}${isManagerRole ? "" : `<button type="button" class="chip-btn" id="team-open-schedule">📅 График смен (Пн–Вс)</button><button class="chip-btn accent" id="s-add">+ Сотрудник</button>`}</div></div>
          <div class="stack">${visStaff.map(s => {
            const sCash = fCash.filter(c => String(c.barista || c.who || '').toLowerCase() === String(s.name || '').toLowerCase());
            const sRev = sCash.reduce((a, c) => a + (Number(c.revenue) || 0), 0);
            const sChk = fChecklists.filter(c => String(c.who || '').toLowerCase() === String(s.name || '').toLowerCase()).length;
            const sInc = fIncidents.filter(i => String(i.who || '').toLowerCase() === String(s.name || '').toLowerCase()).length;
            const pr = (state.staffPresence || {})[s.name];
            const isOn = !!(pr && pr.status === 'on_shift');
            return `<div class="row-item" style="${s.active===false?'opacity:.55;':''}"><div class="row-main"><div class="row-title">${esc(s.name)} <span class="badge">${esc(s.role)}</span> ${s.active===false?'<span class="badge bad">Отключён</span>':''} ${isOn?`<span class="badge good">🟢 На работе с ${esc(pr.checkedInAt||'')}</span>`:''} ${s.tgId?`<span class="badge accent">${esc(s.tgId)}</span>`:'<span class="badge warn">TG не привязан</span>'}</div><div class="row-sub">За период (${esc(rng.label)}): смен <b>${sCash.length}</b> · выручка <b>${fmtRub(sRev)}</b> · чек-листов <b>${sChk}</b> · поломок <b>${sInc}</b></div></div><div style="display:flex;gap:6px;flex-wrap:wrap;">${s.tgId ? `<button class="chip-btn good" data-tg-staff="${esc(s.name)}" title="Отправить личное сообщение в Telegram">📨 TG</button>` : ''}${isManagerRole ? "" : `<button class="chip-btn" data-es="${esc(s.id)}">✏️ PIN / TG</button>`}</div></div>`;
          }).join('') || '<div class="empty-note">Нет отображаемых сотрудников</div>'}</div>`;
          })()}
        </div>
        <div class="card dash-widget" data-widget-id="ttk" data-widget-title="☕ Техкарты ILLY">
          <div class="card-head"><div><h2 class="card-title">Техкарты ILLY (${state.ttk.length})</h2></div><button class="chip-btn accent" id="k-add">+ Техкарта</button></div>
          <div class="tbl-wrap"><table><thead><tr><th>Напиток</th><th>Объём</th><th>Цена</th><th>Ср. цена</th><th>Себест.</th><th>Маржа</th><th></th></tr></thead><tbody>
            ${state.ttk.map(k=>{ const fc = computeTtkFoodCost(k); const hasIng = getTtkRecipeItems(k.id).length > 0; const mg = k.price ? Math.round(((k.price - fc) / k.price) * 100) : 0; return `<tr><td><b>${esc(k.name)}</b></td><td style="color:var(--muted)">${esc(k.vol)}</td><td>${k.price} ₽</td><td style="color:var(--muted)">${k.avgPrice!=null?k.avgPrice:k.price} ₽</td><td>${fc} ₽${hasIng?' <span title="Рассчитано по ценам склада">🧮</span>':''}</td><td><span class="badge ${mg>=65?'good':(mg>=45?'warn':'bad')}">${mg}%</span></td><td><button class="chip-btn" data-ek="${esc(k.id)}" style="padding:4px 8px;">✏️</button></td></tr>`; }).join('')}
          </tbody></table></div>
        </div>`;
      root.querySelectorAll('[data-pr-edit]').forEach(b => b.onclick = () => guard('Ставка сотрудника', () => {
        const empName = b.dataset.prEdit;
        const cur = (state.payrollRates || {})[empName] || (state.payrollRates || {})[String(empName||'').toLowerCase()] || { shiftRate: 0, revenuePct: 0, planBonus: 0, latePenalty: 0 };
        openModal('⚙️ Ставка зарплаты: ' + empName, `
          <div class="grid-2">
            <div class="field"><label>Ставка за смену (₽)</label><input id="pr-shift" type="number" min="0" value="${Number(cur.shiftRate)||0}"></div>
            <div class="field"><label>% от выручки смены</label><input id="pr-pct" type="number" min="0" max="50" step="0.5" value="${Number(cur.revenuePct)||0}"></div>
          </div>
          <div class="grid-2">
            <div class="field"><label>Премия за выполненный план (₽)</label><input id="pr-bonus" type="number" min="0" value="${Number(cur.planBonus)||0}"></div>
            <div class="field"><label>Штраф за опоздание чек-листа (₽)</label><input id="pr-pen" type="number" min="0" value="${Number(cur.latePenalty)||0}"></div>
          </div>
          <button type="button" class="btn-lg primary" id="pr-save">✓ Сохранить ставку</button>
        `);
        document.getElementById('pr-save').onclick = async () => {
          const btn = document.getElementById('pr-save');
          btn.disabled = true;
          const payload = {
            staffName: empName,
            shiftRate: Math.max(0, Number(document.getElementById('pr-shift').value) || 0),
            revenuePct: Math.max(0, Number(document.getElementById('pr-pct').value) || 0),
            planBonus: Math.max(0, Number(document.getElementById('pr-bonus').value) || 0),
            latePenalty: Math.max(0, Number(document.getElementById('pr-pen').value) || 0)
          };
          try {
            if (window.CoffeeCloudV93 && window.CoffeeCloudV93.savePayrollRate) {
              const res = await window.CoffeeCloudV93.savePayrollRate(payload);
              if (res && res.ok === false) {
                throw new Error(res.error || 'Сервер отклонил сохранение ставки');
              }
            }
            state.payrollRates = state.payrollRates || {};
            const _rObj = { shiftRate: payload.shiftRate, revenuePct: payload.revenuePct, planBonus: payload.planBonus, latePenalty: payload.latePenalty };
            state.payrollRates[empName] = _rObj;
            state.payrollRates[String(empName||'').toLowerCase()] = _rObj;
            saveSharedState(state, 'Администратор', 'Обновлена ставка: ' + empName);
            closeModal();
            render();
            showToast('✓ Ставка зарплаты для ' + empName + ' сохранена');
          } catch (err) {
            showToast('Ошибка сохранения ставки: ' + ((err && err.message) || 'повторите'));
          } finally {
            if (btn && btn.isConnected) btn.disabled = false;
          }
        };
      }));
      root.querySelectorAll('[data-pr-pay]').forEach(b => b.onclick = () => guard('Выплата зарплаты', async () => {
        const empName = b.dataset.prPay;
        const amt = Math.round(Number(b.dataset.prAmt) || 0);
        if (amt <= 0 || b.disabled) return;
        if (!(await appConfirm('Выплата зарплаты', 'Записать выплату зарплаты ' + empName + ' (' + fmtRub(amt) + ') в Расходы?', 'Выплатить', false))) return;
        b.disabled = true;
        const exp = {
          id: 'EXP' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          date: getTodayISO(),
          category: 'Зарплата',
          amount: amt,
          comment: 'Зарплата: ' + empName + ' (' + rng.label + ')'
        };
        state.expenses.unshift(exp);
        saveSharedState(state, 'Администратор', 'Выплата зарплаты ' + empName + ': ' + fmtRub(amt));
        render();
        showToast('💸 Выплата ' + fmtRub(amt) + ' (' + empName + ') записана в Расходы');
      }));
      const _tSchedBtn = document.getElementById('team-open-schedule'); if (_tSchedBtn) _tSchedBtn.onclick = () => { tab = 'planning'; render(); window.scrollTo(0, 0); setTimeout(() => { const b = document.getElementById('btn-edit-week-plans'); if (b) b.click(); }, 40); };
      const _tToggleInact = document.getElementById('btn-toggle-inactive-staff'); if (_tToggleInact) _tToggleInact.onclick = () => { const cur = localStorage.getItem('illy_hide_inactive_staff') === '1'; localStorage.setItem('illy_hide_inactive_staff', cur ? '0' : '1'); render(); };
      const _sAddBtn = document.getElementById('s-add'); if (_sAddBtn) _sAddBtn.onclick = () => guard('Новый сотрудник', () => openStaffModal(null));
      root.querySelectorAll('[data-es]').forEach(b => b.onclick = () => guard('Изменить сотрудника', () => openStaffModal(b.dataset.es)));
      root.querySelectorAll('[data-tg-staff]').forEach(b => b.onclick = () => guard('Сообщение в Telegram', () => {
        const empName = b.dataset.tgStaff;
        openModal('Личное уведомление в Telegram: ' + empName, `
          <div class="field"><label>Текст сообщения для ${esc(empName)}</label><textarea id="tg-dm-text" rows="3" placeholder="Например: Не забудь сдать Лайн Чек 1 до 09:30!"></textarea></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn-lg primary" id="tg-dm-send" style="flex:1;">📨 Отправить лично</button>
            <button class="chip-btn" id="tg-dm-test">🧪 Тест связи</button>
          </div>
        `);
        document.getElementById('tg-dm-send').onclick = async () => {
          const txt = document.getElementById('tg-dm-text').value.trim();
          if (!txt) { showToast('Введите текст сообщения'); return; }
          const res = window.CoffeeCloudV93 ? await window.CoffeeCloudV93.sendTelegramAlert({ targetStaffName: empName, text: '💬 <b>Сообщение от владельца</b>\n' + txt, targetPage: 'index.html', buttonText: '▶️ Открыть терминал', buttonType: 'web_app', force: true, skipDedup: true }) : null;
          closeModal();
          if (res && res.ok) showToast('📨 Отправлено лично: ' + empName);
          else showToast('Ошибка отправки: ' + ((res && (res.reason || res.error)) || 'проверьте Telegram ID'));
        };
        document.getElementById('tg-dm-test').onclick = async () => {
          const res = window.CoffeeCloudV93 ? await window.CoffeeCloudV93.testTelegramAlert({ targetStaffName: empName }) : null;
          closeModal();
          if (res && res.ok) showToast('✅ Тест доставлен лично: ' + empName);
          else showToast('Ошибка теста: ' + ((res && res.telegram && (res.telegram.reason || res.telegram.error)) || (res && res.error) || 'проверьте Telegram ID'));
        };
      }));
      document.getElementById('k-add').onclick = () => guard('Новая ТТК', () => openTtkModal(null));
      root.querySelectorAll('[data-ek]').forEach(b => b.onclick = () => guard('Изменить ТТК', () => openTtkModal(b.dataset.ek)));
      applyTabLayout(root, 'team');
      return;
    }

    if (tab === 'settings') {
      const lateChks = fChecklists.filter(c => c.isLate).length;
      const onTimeChks = Math.max(0, fChecklists.length - lateChks);
      const resolvedIncs = fIncidents.filter(isIncidentResolved).length;
      const onShiftNow = Object.values(state.staffPresence || {}).filter(p => p && p.status === 'on_shift').length;
      root.innerHTML = `
        <div class="dash-widget" data-widget-id="kpi" data-widget-title="📌 Сводка дисциплины"><div class="kpi-grid">
          <div class="kpi"><div class="kpi-lbl">Дисциплина чек-листов</div><div class="kpi-val" style="color:var(--good)">${onTimeChks}/${fChecklists.length}</div><div class="kpi-meta">В срок · Опозданий: <b>${lateChks}</b> · ${esc(rng.label)}</div></div>
          <div class="kpi"><div class="kpi-lbl">Управление поломками</div><div class="kpi-val">${resolvedIncs}/${fIncidents.length}</div><div class="kpi-meta">Решено · Открыто: <b>${openIncs}</b></div></div>
          <div class="kpi"><div class="kpi-lbl">Сотрудников на смене</div><div class="kpi-val" style="color:var(--accent)">${onShiftNow}</div><div class="kpi-meta">Всего активных: ${state.staff.filter(s=>s.active!==false).length}</div></div>
          <div class="kpi"><div class="kpi-lbl">События управления</div><div class="kpi-val">${fAudit.length}</div><div class="kpi-meta">Записей аудита за период</div></div>
        </div></div>
        <div class="card dash-widget" data-widget-id="shop_params" data-widget-title="🏪 Параметры кофейни" style="margin-bottom:16px;">
          <div class="card-head"><div><h2 class="card-title">Параметры кофейни</h2><div style="font-size:12px;color:var(--muted);margin-top:2px;">Планы выручки, чеков и среднего чека настраиваются индивидуально по дням недели (Пн–Вс)</div></div><button class="chip-btn accent" id="s-open-plans">📅 Планы по дням (Пн–Вс)</button></div>
          <div class="grid-2">
            <div class="field"><label>Название точки</label><input id="sl" value="${esc(state.location)}"></div>
            <div class="field"><label>Норма списаний</label><select id="sw">${optList(WO_OPTS, state.woNorm, v=>v+'%')}</select></div>
          </div>
          <div class="grid-2">
            <div class="field"><label>Стартовый счётчик (вручную)</label><input id="sn" type="number" min="0" value="${state.initCounter}"></div>
            <div class="field"><label>Фото обязательно везде</label><select id="sph"><option value="0" ${!state.photoAll?'selected':''}>Нет</option><option value="1" ${state.photoAll?'selected':''}>Да</option></select></div>
          </div>
          <div class="card-soft" style="margin:8px 0 12px;padding:10px;">
            <div style="font-weight:700;font-size:13px;margin-bottom:8px;">⚙️ Флаги стандарта «Кофейня 002» (переключаются без правки кода)</div>
            <div class="grid-2" style="gap:8px;">
              <div class="field" style="margin-bottom:0;"><label style="font-size:11.5px;">DISCIPLINE_TARGET_PCT (цель ОТЧ-02, %)</label><input id="sf-disc" type="number" min="50" max="100" value="${Number((state.standardFlags002 && state.standardFlags002.DISCIPLINE_TARGET_PCT) || 90)}"></div>
              <div class="field" style="margin-bottom:0;"><label style="font-size:11.5px;">GRINDER_COUNTERS_MODE</label><select id="sf-grind"><option value="house_only" ${(!state.standardFlags002 || state.standardFlags002.GRINDER_COUNTERS_MODE!=='both')?'selected':''}>Только «Хаус» (house_only)</option><option value="both" ${(state.standardFlags002 && state.standardFlags002.GRINDER_COUNTERS_MODE==='both')?'selected':''}>Оба гриндера (both)</option></select></div>
              <div class="field" style="margin-bottom:0;"><label style="font-size:11.5px;">WC_LINECHECK_MEDIA (санузел СУ-01)</label><select id="sf-wc"><option value="photo" ${(!state.standardFlags002 || state.standardFlags002.WC_LINECHECK_MEDIA!=='video_3s')?'selected':''}>Фото (photo)</option><option value="video_3s" ${(state.standardFlags002 && state.standardFlags002.WC_LINECHECK_MEDIA==='video_3s')?'selected':''}>Видео 2–3с / 5–7с вс (video_3s)</option></select></div>
              <div class="field" style="margin-bottom:0;"><label style="font-size:11.5px;">GOOD_DEEDS_SATURDAY_ENABLED</label><select id="sf-sat"><option value="true" ${(!state.standardFlags002 || state.standardFlags002.GOOD_DEEDS_SATURDAY_ENABLED!==false)?'selected':''}>Включены в субботу (true)</option><option value="false" ${(state.standardFlags002 && state.standardFlags002.GOOD_DEEDS_SATURDAY_ENABLED===false)?'selected':''}>Отключены в субботу (false)</option></select></div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn-lg primary" id="s-save" style="flex:1;">Сохранить</button>
            <button class="chip-btn good" id="s-grant-photos">🔓 Открыть доступ читателя к фото Drive</button>
            <button class="chip-btn" id="s-change-pin">🔑 Сменить PIN владельца</button>
          </div>
        </div>
        <div class="card dash-widget" data-widget-id="telegram" data-widget-title="🤖 Telegram-бот и уведомления" style="margin-bottom:16px;">
          <div class="card-head"><div><h2 class="card-title">Telegram-бот и авто-уведомления</h2></div><span class="badge ${state.tgConfiguredOnServer?'good':'warn'}">${state.tgConfiguredOnServer?'🤖 Бот подключён':'⚠️ Нужен токен'}</span></div>
          <div class="card-soft" style="margin-bottom:12px;padding:12px;">
            <div style="font-weight:700;font-size:13px;margin-bottom:8px;">Какие уведомления отправлять бариста (одновременные группируются в 1 сообщение)</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-bottom:10px;">
              <label class="chip-btn" style="justify-content:flex-start;cursor:pointer;"><input type="checkbox" id="tg-n-pre" ${state.tgNotifyPreStart===true?'checked':''} style="width:auto;margin-right:6px;">За 15 мин до старта</label>
              <label class="chip-btn" style="justify-content:flex-start;cursor:pointer;"><input type="checkbox" id="tg-n-open" ${state.tgNotifyOpen!==false?'checked':''} style="width:auto;margin-right:6px;">При открытии чек-листов</label>
              <label class="chip-btn" style="justify-content:flex-start;cursor:pointer;"><input type="checkbox" id="tg-n-dead" ${state.tgNotifyPreDeadline!==false?'checked':''} style="width:auto;margin-right:6px;">За 15 мин до дедлайна</label>
              <label class="chip-btn" style="justify-content:flex-start;cursor:pointer;"><input type="checkbox" id="tg-n-over" ${state.tgNotifyOverdue!==false?'checked':''} style="width:auto;margin-right:6px;">При просрочке (если не сдано)</label>
            </div>
            <div class="grid-2" style="margin-bottom:8px;">
              <div class="field" style="margin-bottom:0;"><label>Тихие часы: не беспокоить до</label><input id="tg-q-end" class="ios-tp-input" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="07:30" data-time-picker="1" value="${esc(state.tgQuietEnd || '07:30')}"></div>
              <div class="field" style="margin-bottom:0;"><label>Тихие часы: не беспокоить после</label><input id="tg-q-start" class="ios-tp-input" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="23:30" data-time-picker="1" value="${esc(state.tgQuietStart || '23:30')}"></div>
            </div>
            <div class="field" style="margin-bottom:0;">
              <label>Антиспам-пауза между несрочными уведомлениями (просрочки и 15 мин до дедлайна приходят всегда)</label>
              <select id="tg-n-cool">
                <option value="0" ${Number(state.tgNotifyCooldownMin)===0?'selected':''}>Без паузы</option>
                <option value="15" ${Number(state.tgNotifyCooldownMin)===15?'selected':''}>Не чаще раза в 15 мин</option>
                <option value="30" ${(state.tgNotifyCooldownMin===undefined||Number(state.tgNotifyCooldownMin)===30)?'selected':''}>Не чаще раза в 30 мин (рекомендуется)</option>
                <option value="60" ${Number(state.tgNotifyCooldownMin)===60?'selected':''}>Не чаще раза в 60 мин</option>
              </select>
            </div>
            ${state.staffNotifPrefs && Object.keys(state.staffNotifPrefs).length ? `<div style="margin-top:8px;font-size:12px;color:var(--muted);">Личные настройки бариста из терминала: ${Object.values(state.staffNotifPrefs).map(p => `<span class="badge ${p.enabled===false?'warn':'good'}" style="margin-right:4px;">${esc(p.staffName||'')}: ${p.enabled===false?'🔕 выкл':('🔔 ' + esc(p.quietEnd||'07:30') + '–' + esc(p.quietStart||'23:30'))}</span>`).join('')}</div>` : ''}
          </div>
          <div class="grid-2">
            <div class="field"><label>Токен Telegram-бота (BotFather)</label><input id="tg-tok" type="password" placeholder="${state.tgConfiguredOnServer?'•••••••• (сохранён на сервере)':'123456:ABC-DEF...'}"></div>
            <div class="field"><label>Chat ID администратора (для поломок и просрочек)</label><input id="tg-chat" value="${esc(state.tgChat || '')}" placeholder="Например: 518294012"></div>
          </div>
          <div class="field"><label>URL веб-приложения (GitHub Pages — для кнопки перехода в чек-лист)</label><input id="tg-url" value="${esc(state.webappUrl || (location.origin + location.pathname.replace(/(dashboard|owner|index)\.html$/i, '')))}" placeholder="https://username.github.io/coffee-illy/"></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
            <button class="chip-btn accent" id="tg-save">💾 Сохранить Telegram</button>
            <button class="chip-btn good" id="tg-auto">🔔 Включить авто-уведомления (каждые 5 мин)</button>
            <button class="chip-btn" id="tg-test">📨 Тест админу</button>
            <button class="chip-btn" id="tg-run">▶️ Проверить чек-листы сейчас</button>
          </div>
          <div class="card-soft" style="margin-top:14px;padding:12px;">
            <div style="font-weight:700;font-size:13px;margin-bottom:8px;">📨 Отправить уведомление в Telegram (админу или лично бариста)</div>
            <div class="grid-2">
              <div class="field"><label>Получатель</label><select id="tg-rcpt"><option value="__admin__">👑 Администратор</option>${(state.staff || []).filter(s => s && s.active !== false).map(s => `<option value="${esc(s.name)}">👤 ${esc(s.name)} ${s.tgId ? '(TG привязан)' : '(⚠️ TG не привязан)'}</option>`).join('')}</select></div>
              <div class="field"><label>Текст (пусто = тестовое уведомление)</label><input id="tg-direct-msg" placeholder="Например: Проверь витрину перед открытием"></div>
            </div>
            <button class="chip-btn accent" id="tg-direct-send">📨 Отправить выбранному получателю</button>
          </div>
        </div>
        <div class="card dash-widget" data-widget-id="shops" data-widget-title="🌐 Точки сети" style="margin-bottom:16px;">
          <div class="card-head">
            <div><h2 class="card-title">🏪 Точки сети (Мультиточка · ${(state.shops||[]).length}/50)</h2><div class="card-sub">Каждая точка может иметь свою отдельную Google Таблицу (шард) или работать в общей</div></div>
            <button type="button" class="chip-btn accent" id="btn-add-shop">+ Добавить точку</button>
          </div>
          <div class="stack" id="shops-list">${(state.shops && state.shops.length ? state.shops : [{ id:'illy_main', name: state.location || 'ILLY', address:'', active:true }]).map((sh, i) => `
            <div class="row-item">
              <div class="row-main">
                <div class="row-title">${esc(sh.name)} ${sh.active===false?'<span class="badge">Скрыта</span>':'<span class="badge good">Активна</span>'} ${sh.spreadsheetId ? '<span class="badge accent">🟢 Своя таблица</span>' : '<span class="badge">📎 Общая</span>'}</div>
                <div class="row-sub">${sh.address ? esc(sh.address) : 'Адрес не указан'} · ID: ${esc(sh.id)}${sh.spreadsheetId ? ` · <a href="https://docs.google.com/spreadsheets/d/${esc(sh.spreadsheetId)}/edit" target="_blank" rel="noopener" style="color:var(--accent);">📊 Таблица</a>` : ''}</div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="chip-btn" data-shop-copy-link="${esc(sh.id)}" title="Скопировать ссылку на терминал бариста для этой точки">🔗 Терминал</button>
                <button type="button" class="chip-btn" data-shop-toggle="${i}">${sh.active===false?'Включить':'Скрыть'}</button>
              </div>
            </div>`).join('')}</div>
        </div>
        <div class="card dash-widget" data-widget-id="backup" data-widget-title="🗄️ Архивация и бэкап" style="margin-bottom:16px;">
          <div class="card-head">
            <div><h2 class="card-title">🗄️ Архивация логов и бэкап Google Таблицы</h2><div class="card-sub">${state.lastBackup && state.lastBackup.at ? ('Последний бэкап: <b>' + esc(state.lastBackup.at) + '</b>' + (state.lastBackup.url ? (' · <a href="' + esc(state.lastBackup.url) + '" target="_blank" rel="noopener" style="color:var(--accent);">Открыть в Drive</a>') : '')) : 'Автоматическое резервное копирование в папку ILLY_Backups (хранит 10 последних копий)'}</div></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="chip-btn good" id="btn-create-backup">💾 Создать бэкап в Drive</button>
            <button type="button" class="chip-btn" id="btn-archive-logs">🗄️ Архивировать логи (&gt;180 дн.)</button>
          </div>
        </div>
        <div class="card dash-widget" data-widget-id="audit" data-widget-title="📜 Журнал аудита">
          <div class="card-head"><div><h2 class="card-title">Журнал аудита и управления (${fAudit.length})</h2></div></div>
          <div class="stack" style="max-height:300px;overflow-y:auto;">${fAudit.length ? fAudit.map(a=>`<div class="card-soft" style="padding:8px 12px;"><div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);"><b>${esc(a.actor)} · ${a.date ? esc(a.date) + ' ' : ''}${esc(a.time || '')}</b><span class="badge accent">rev #${a.rev || state.rev}</span></div><div style="font-size:12.5px;margin-top:2px;">${esc(a.text)}</div></div>`).join('') : `<div style="color:var(--muted);font-size:13px;padding:8px 0;">Нет записей управления за выбранный период (${esc(rng.label)})</div>`}</div>
        </div>`;
      const sop = document.getElementById('s-open-plans'); if (sop) sop.onclick = () => { tab = 'planning'; render(); window.scrollTo(0, 0); };
      const addShopBtn = document.getElementById('btn-add-shop');
      if (addShopBtn) addShopBtn.onclick = () => guard('Добавить точку сети', () => {
        openModal('🏪 Новая кофейня сети', `
          <div class="field"><label>Название точки</label><input id="sh-name" placeholder="Например: ILLY Центр"></div>
          <div class="field"><label>Адрес (необязательно)</label><input id="sh-addr" placeholder="ул. Ленина, 15"></div>
          <div class="field"><label>Режим базы данных (Google Таблица)</label>
            <select id="sh-mode">
              <option value="auto">✨ Автоматически создать новую таблицу (клонировать чек-листы, ТТК и планы)</option>
              <option value="link">🔗 Подключить существующую Google Таблицу по ссылке/ID</option>
              <option value="shared">📎 В текущей таблице (без отдельного шарда)</option>
            </select>
          </div>
          <div class="field" id="sh-url-wrap" style="display:none;"><label>Ссылка или ID Google Таблицы</label><input id="sh-url" placeholder="https://docs.google.com/spreadsheets/d/..."></div>
          <div class="field"><label>Telegram Chat ID точки (необязательно)</label><input id="sh-tg" placeholder="-1001234567890"></div>
          <button class="btn-lg primary" id="sh-save">Создать точку</button>
        `);
        const modeSel = document.getElementById('sh-mode');
        const urlWrap = document.getElementById('sh-url-wrap');
        if (modeSel && urlWrap) modeSel.onchange = () => { urlWrap.style.display = modeSel.value === 'link' ? 'block' : 'none'; };
        document.getElementById('sh-save').onclick = async () => {
          const btn = document.getElementById('sh-save');
          const nm = (document.getElementById('sh-name')?.value || '').trim();
          const addr = (document.getElementById('sh-addr')?.value || '').trim();
          const mode = (document.getElementById('sh-mode')?.value || 'auto');
          const spUrl = (document.getElementById('sh-url')?.value || '').trim();
          const tgId = (document.getElementById('sh-tg')?.value || '').trim();
          if (!nm) { showToast('Укажите название точки'); return; }
          if (mode === 'link' && !spUrl) { showToast('Укажите ссылку или ID таблицы'); return; }
          if (btn) { btn.disabled = true; btn.textContent = mode === 'auto' ? 'Создаём таблицу...' : 'Сохранение...'; }
          try {
            let res;
            if (mode !== 'shared' && window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.createShop === 'function') {
              res = await window.CoffeeCloudV93.createShop({
                name: nm, address: addr, tgChatId: tgId,
                autoCreateSheet: mode === 'auto',
                cloneTemplate: true,
                spreadsheetUrl: mode === 'link' ? spUrl : ''
              });
            } else {
              const next = (state.shops && state.shops.length ? state.shops.slice() : [{ id: 'illy_main', name: state.location || 'ILLY', address: '', active: true }]);
              next.push({ id: 'shop_' + Date.now().toString(36), name: nm, address: addr, tgChatId: tgId, active: true });
              res = window.CoffeeCloudV93 && window.CoffeeCloudV93.saveShops ? await window.CoffeeCloudV93.saveShops(next) : { ok: true, shops: next };
            }
            if (!res || res.ok === false) { showToast('Ошибка: ' + ((res && res.error) || 'не удалось сохранить')); return; }
            if (Array.isArray(res.shops)) state.shops = res.shops;
            networkSummaryCache = null;
            saveSharedState(state, 'Администратор', 'Добавлена точка: ' + nm);
            closeModal(); showToast(res && res.queued ? '⏳ Точка в очереди синхронизации' : '✓ Точка «' + nm + '» готова к работе!'); render();
          } finally {
            if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Создать точку'; }
          }
        };
      });
      root.querySelectorAll('[data-shop-copy-link]').forEach(b => b.onclick = async () => {
        const sid = b.dataset.shopCopyLink || 'illy_main';
        const base = window.location.href.replace(/dashboard\.html.*$/i, 'index.html').replace(/\?.*$/, '');
        const url = base + '?shop=' + encodeURIComponent(sid);
        try { if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(url); } catch (_) {}
        showToast('🔗 Ссылка терминала скопирована: ?shop=' + sid);
      });
      root.querySelectorAll('[data-shop-toggle]').forEach(b => b.onclick = () => guard('Изменить статус точки', async () => {
        const idx = Number(b.dataset.shopToggle);
        const next = (state.shops || []).map(x => Object.assign({}, x));
        if (!next[idx]) return;
        next[idx].active = next[idx].active === false ? true : false;
        const res = window.CoffeeCloudV93 && window.CoffeeCloudV93.saveShops ? await window.CoffeeCloudV93.saveShops(next) : { ok: true, shops: next };
        if (res && res.ok !== false) { state.shops = Array.isArray(res.shops) ? res.shops : next; showToast('✓ Список точек обновлён'); render(); }
      }));
      const bkpBtn = document.getElementById('btn-create-backup');
      if (bkpBtn) bkpBtn.onclick = () => guard('Бэкап Google Таблицы', async () => {
        bkpBtn.disabled = true; bkpBtn.textContent = '💾 Создание бэкапа...';
        try {
          const res = window.CoffeeCloudV93 && window.CoffeeCloudV93.createSpreadsheetBackup ? await window.CoffeeCloudV93.createSpreadsheetBackup() : { ok: false, error: 'Нет подключения' };
          if (res && res.ok) {
            state.lastBackup = res.backup || state.lastBackup;
            showToast('✓ Бэкап создан в Google Drive (ILLY_Backups)');
            render();
          } else {
            showToast('Ошибка бэкапа: ' + ((res && res.error) || 'повторите'));
          }
        } finally { bkpBtn.disabled = false; bkpBtn.textContent = '💾 Создать бэкап в Drive'; }
      });
      const archBtn = document.getElementById('btn-archive-logs');
      if (archBtn) archBtn.onclick = () => guard('Архивация старых логов', async () => {
        if (!(await appConfirm('Архивация логов', 'Перенести записи старше 180 дней из Чеклисты_лог, Продажи_POS и Движения_склада в листы Архив_*? Данные не удаляются.', 'Архивировать', false))) return;
        archBtn.disabled = true; archBtn.textContent = '🗄️ Архивация...';
        try {
          const res = window.CoffeeCloudV93 && window.CoffeeCloudV93.archiveOldLogs ? await window.CoffeeCloudV93.archiveOldLogs(180) : { ok: false, error: 'Нет подключения' };
          if (res && res.ok) {
            showToast('✓ Перенесено в архив: ' + (res.totalArchived || 0) + ' строк');
          } else {
            showToast('Ошибка архивации: ' + ((res && res.error) || 'повторите'));
          }
        } finally { archBtn.disabled = false; archBtn.textContent = '🗄️ Архивировать логи (>180 дн.)'; }
      });
      document.getElementById('s-save').onclick = () => guard('Сохранить настройки', () => {
        state.location = document.getElementById('sl').value.trim() || state.location;
        state.woNorm = Number(document.getElementById('sw').value);
        state.initCounter = Math.max(0, Number(document.getElementById('sn').value)||0);
        state.photoAll = document.getElementById('sph').value === '1';
        state.standardFlags002 = {
          DISCIPLINE_TARGET_PCT: Math.min(100, Math.max(50, Math.round(Number((document.getElementById('sf-disc') || {}).value) || 90))),
          GRINDER_COUNTERS_MODE: ((document.getElementById('sf-grind') || {}).value === 'both') ? 'both' : 'house_only',
          WC_LINECHECK_MEDIA: ((document.getElementById('sf-wc') || {}).value === 'video_3s') ? 'video_3s' : 'photo',
          GOOD_DEEDS_SATURDAY_ENABLED: ((document.getElementById('sf-sat') || {}).value !== 'false')
        };
        saveSharedState(state, 'Администратор', 'Обновлены настройки точки («' + state.location + '»)');
        showToast('✓ Настройки точки и флаги 002 сохранены'); render();
      });
      const grpBtn = document.getElementById('s-grant-photos');
      if (grpBtn) grpBtn.onclick = () => guard('Доступ к фото Drive', async () => {
        if (!window.CoffeeCloudV93 || !window.CoffeeCloudV93.grantPhotoReaderAccess) return;
        grpBtn.disabled = true;
        try {
          showToast('⏳ Открываем доступ читателя на Google Drive...');
          const res = await window.CoffeeCloudV93.grantPhotoReaderAccess();
          if (res && res.ok) showToast('✓ Доступ читателя открыт (файлов: ' + (res.updated || 0) + ')');
          else showToast('Ошибка: ' + ((res && res.error) || 'проверьте права DriveApp'));
        } catch (err) {
          showToast('Сетевая ошибка Drive: ' + ((err && err.message) || 'повторите'));
        } finally {
          grpBtn.disabled = false;
        }
      });
      const chPinBtn = document.getElementById('s-change-pin');
      if (chPinBtn) chPinBtn.onclick = () => guard('Сменить PIN владельца', () => {
        openModal('Сменить PIN владельца', `
          <div class="field"><label>Текущий PIN владельца</label><input id="adm-pin-old" type="password" inputmode="numeric" autocomplete="current-password" placeholder="Введите текущий PIN"></div>
          <div class="field"><label>Новый PIN (6–12 цифр)</label><input id="adm-pin-1" type="password" inputmode="numeric" autocomplete="new-password" placeholder="Например: 583920"></div>
          <div class="field"><label>Повторите новый PIN</label><input id="adm-pin-2" type="password" inputmode="numeric" autocomplete="new-password" placeholder="Повторите цифры"></div>
          <button class="btn-lg primary" id="adm-pin-save">Сохранить новый PIN</button>
        `);
        document.getElementById('adm-pin-save').onclick = async () => {
          const bSave = document.getElementById('adm-pin-save');
          const oldP = (document.getElementById('adm-pin-old').value || '').trim();
          const p1 = (document.getElementById('adm-pin-1').value || '').trim();
          const p2 = (document.getElementById('adm-pin-2').value || '').trim();
          if (!oldP) { showToast('Укажите текущий PIN владельца'); return; }
          if (!/^\d{6,12}$/.test(p1) || /^(\d)\1{5,}$/.test(p1)) { showToast('Новый PIN: 6–12 цифр, не из одинаковых цифр'); return; }
          if (p1 !== p2) { showToast('PIN-коды не совпадают'); return; }
          if (bSave) { bSave.disabled = true; bSave.textContent = 'Сохранение...'; }
          try {
            const api = window.CoffeeCloud || window.CoffeeCloudV93;
            const res = api && api.changeAdminPin ? await api.changeAdminPin(oldP, p1) : { ok: false, error: 'API недоступен' };
            if (res && res.ok) {
              closeModal();
              showToast('✓ Новый PIN владельца сохранён в Google Таблице!');
            } else {
              showToast('Ошибка смены PIN: ' + ((res && res.error) || 'проверьте вход'));
            }
          } catch (err) {
            showToast('Сетевая ошибка: ' + ((err && err.message) || 'повторите'));
          } finally {
            if (bSave) { bSave.disabled = false; bSave.textContent = 'Сохранить новый PIN'; }
          }
        };
      });
      document.getElementById('tg-save').onclick = () => guard('Настройки Telegram', async () => {
        if (!window.CoffeeCloudV93) return;
        const tok = document.getElementById('tg-tok').value.trim();
        const chat = document.getElementById('tg-chat').value.trim();
        const url = document.getElementById('tg-url').value.trim();
        const _ft = (v) => (window.CoffeeTimePicker && window.CoffeeTimePicker.formatTimeInput ? window.CoffeeTimePicker.formatTimeInput(v) : String(v || '').trim());
        const tgNotifyPreStart = !!(document.getElementById('tg-n-pre') && document.getElementById('tg-n-pre').checked);
        const tgNotifyOpen = !!(document.getElementById('tg-n-open') && document.getElementById('tg-n-open').checked);
        const tgNotifyPreDeadline = !!(document.getElementById('tg-n-dead') && document.getElementById('tg-n-dead').checked);
        const tgNotifyOverdue = !!(document.getElementById('tg-n-over') && document.getElementById('tg-n-over').checked);
        const tgQuietEnd = _ft((document.getElementById('tg-q-end') && document.getElementById('tg-q-end').value) || '07:30');
        const tgQuietStart = _ft((document.getElementById('tg-q-start') && document.getElementById('tg-q-start').value) || '23:30');
        const tgNotifyCooldownMin = Number((document.getElementById('tg-n-cool') && document.getElementById('tg-n-cool').value) ?? 30);
        const res = await window.CoffeeCloudV93.saveTelegramSettings({ tgToken: tok, tgChat: chat, webappUrl: url, tgNotifyPreStart, tgNotifyOpen, tgNotifyPreDeadline, tgNotifyOverdue, tgQuietEnd, tgQuietStart, tgNotifyCooldownMin });
        if (res && res.ok) {
          state.tgConfiguredOnServer = !!res.tgConfiguredOnServer;
          state.tgChat = res.tgChat || chat;
          state.webappUrl = res.webappUrl || url;
          state.tgNotifyPreStart = tgNotifyPreStart; state.tgNotifyOpen = tgNotifyOpen; state.tgNotifyPreDeadline = tgNotifyPreDeadline; state.tgNotifyOverdue = tgNotifyOverdue; state.tgQuietEnd = tgQuietEnd; state.tgQuietStart = tgQuietStart; state.tgNotifyCooldownMin = tgNotifyCooldownMin;
          showToast('✓ Настройки Telegram сохранены на сервере!'); render();
        } else showToast('Ошибка сохранения Telegram: ' + ((res && res.error) || 'проверьте вход'));
      });
      document.getElementById('tg-auto').onclick = () => guard('Включить авто-уведомления', async () => {
        if (!window.CoffeeCloudV93) return;
        const res = await window.CoffeeCloudV93.setupTriggers();
        if (res && res.ok) { state.autopilotEnabled = true; showToast('🔔 Авто-уведомления (каждые 5 мин) включены!'); render(); }
        else showToast('Ошибка активации триггера');
      });
      document.getElementById('tg-test').onclick = () => guard('Тест Telegram', async () => {
        if (!window.CoffeeCloudV93) return;
        const res = await window.CoffeeCloudV93.testTelegramAlert();
        if (res && res.ok) showToast('📨 Тестовое сообщение отправлено в Telegram!');
        else showToast('Не удалось отправить: ' + ((res && res.telegram && (res.telegram.reason || res.telegram.error)) || (res && res.error) || 'проверьте токен и Chat ID'));
      });
      document.getElementById('tg-run').onclick = () => guard('Проверка чек-листов', async () => {
        if (!window.CoffeeCloudV93) return;
        const res = await window.CoffeeCloudV93.runChecklistNotificationsNow({});
        const cnt = (res && Array.isArray(res.sent)) ? res.sent.length : 0;
        showToast(cnt ? ('📨 Отправлено уведомлений бариста: ' + cnt) : 'Сейчас нет чек-листов в окнах (−15 мин / открыт / дедлайн)');
      });
      const tgDirBtn = document.getElementById('tg-direct-send');
      if (tgDirBtn) tgDirBtn.onclick = () => guard('Отправка в Telegram', async () => {
        if (!window.CoffeeCloudV93) return;
        const rcpt = document.getElementById('tg-rcpt').value;
        const msg = document.getElementById('tg-direct-msg').value.trim();
        let res = null;
        if (rcpt === '__admin__') {
          res = msg
            ? await window.CoffeeCloudV93.sendTelegramAlert({ text: '📣 <b>Уведомление владельцу</b>\n' + msg, targetPage: 'dashboard.html', buttonText: '📊 Открыть дашборд', force: true, skipDedup: true })
            : await window.CoffeeCloudV93.testTelegramAlert({});
        } else {
          res = msg
            ? await window.CoffeeCloudV93.sendTelegramAlert({ targetStaffName: rcpt, text: '💬 <b>Сообщение от владельца</b>\n' + msg, targetPage: 'index.html', buttonText: '▶️ Открыть терминал', buttonType: 'web_app', force: true, skipDedup: true })
            : await window.CoffeeCloudV93.testTelegramAlert({ targetStaffName: rcpt });
        }
        if (res && res.ok) {
          document.getElementById('tg-direct-msg').value = '';
          showToast('📨 Уведомление отправлено: ' + (rcpt === '__admin__' ? 'Администратору' : rcpt));
        } else {
          showToast('Ошибка отправки: ' + ((res && res.telegram && (res.telegram.reason || res.telegram.error)) || (res && (res.reason || res.error)) || 'проверьте настройки Telegram'));
        }
      });
      applyTabLayout(root, 'settings');
    }
  }

  function openWarehouseModal(id) {
    const it = id ? (state.inventory || []).find(x => x.id === id) : null;
    openModal(it ? ('Товар: ' + it.name) : 'Новый товар на складе', `
      <div class="field"><label>Название товара</label><input id="wh-nm" value="${it ? esc(it.name) : ''}" placeholder="Например: Зерно Illy 250г / Молоко 3.2%"></div>
      <div class="grid-2">
        <div class="field"><label>Категория</label><input id="wh-cat" value="${it ? esc(it.category || 'Сырьё') : 'Сырьё'}" placeholder="Кофе / Молоко / Расходники"></div>
        <div class="field"><label>Ед. измерения</label><input id="wh-un" value="${it ? esc(it.unit || 'шт') : 'шт'}" placeholder="г / мл / шт / л"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>Текущий остаток</label><input id="wh-st" type="number" min="0" value="${it ? Number(it.stock || 0) : 0}"></div>
        <div class="field"><label>Мин. порог (алерт)</label><input id="wh-min" type="number" min="0" value="${it ? Number(it.minStock || 5) : 5}"></div>
      </div>
      <div class="field"><label>Цена закупки за 1 ед. (₽, для расчёта Food Cost)</label><input id="wh-price" type="number" min="0" step="0.01" value="${it ? getInvUnitPrice(it.id) : 0}" placeholder="Например: 1.85 за 1 г или 95 за 1 л"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;"><button class="btn-lg primary" id="wh-sv" style="flex:1;">Сохранить на склад</button>${it ? `<button class="chip-btn bad" id="wh-del" style="padding:10px 14px;">🗑️ Удалить</button>` : ''}</div>
    `);
    document.getElementById('wh-sv').onclick = async () => {
      const btn = document.getElementById('wh-sv');
      const payload = {
        id: it ? it.id : ('inv_' + Date.now().toString(36)),
        name: document.getElementById('wh-nm').value.trim(),
        category: document.getElementById('wh-cat').value.trim() || 'Сырьё',
        unit: document.getElementById('wh-un').value.trim() || 'шт',
        stock: Math.max(0, Math.round(Number(document.getElementById('wh-st').value) || 0)),
        minStock: Math.max(0, Math.round(Number(document.getElementById('wh-min').value) || 0))
      };
      if (!payload.name) { showToast('Укажите название товара'); return; }
      if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
      try {
        let res = { ok: true };
        if (window.CoffeeCloudV93) {
          res = await window.CoffeeCloudV93.saveInventoryItem(payload);
          if (!res || (res.ok === false && !res.queued)) {
            showToast('Ошибка сервера: ' + ((res && res.error) || 'не удалось сохранить остаток'));
            return;
          }
          if (Array.isArray(res.inventory)) state.inventory = res.inventory;
          if (Array.isArray(res.inventoryMoves)) state.inventoryMoves = res.inventoryMoves;
        }
        if (!state.inventory) state.inventory = [];
        const ex = state.inventory.find(x => x.id === payload.id);
        if (ex) Object.assign(ex, payload, { updatedAt: getTodayISO() });
        else state.inventory.push(Object.assign({}, payload, { updatedAt: getTodayISO() }));
        const unitPriceVal = Math.max(0, Number(document.getElementById('wh-price')?.value) || 0);
        if (!state.foodCostMeta) state.foodCostMeta = { itemPrices: {}, ttkRecipes: {} };
        if (!state.foodCostMeta.itemPrices) state.foodCostMeta.itemPrices = {};
        state.foodCostMeta.itemPrices[payload.id] = unitPriceVal;
        if (window.CoffeeCloudV93 && window.CoffeeCloudV93.saveFoodCostMeta) {
          window.CoffeeCloudV93.saveFoodCostMeta(state.foodCostMeta).catch(() => {});
        }
        saveSharedState(state, 'Администратор', 'Обновлён склад: ' + payload.name + ' (' + payload.stock + ' ' + payload.unit + ')');
        closeModal(); showToast(res && res.queued ? '⏳ В очереди синхронизации (офлайн)' : '✓ Остаток сохранён в Google Таблице'); render();
      } catch (err) {
        showToast('Ошибка сохранения склада: ' + ((err && err.message) || 'повторите'));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Сохранить на склад'; }
      }
    };
    const delBtn = document.getElementById('wh-del');
    if (delBtn && it) {
      delBtn.onclick = async () => {
        if (!(await appConfirm('Удалить товар со склада?', 'Удалить позицию «' + it.name + '» со склада? Остаток и привязка будут удалены.', 'Удалить', true))) return;
        delBtn.disabled = true;
        try {
          const api = window.CoffeeCloudV94 || window.CoffeeCloudV93;
          let r = { ok: true };
          if (api && api.deleteInventory) {
            r = await api.deleteInventory(it.id);
            if (!r || (r.ok === false && !r.queued)) {
              showToast('Ошибка удаления: ' + ((r && r.error) || 'отклонено сервером'));
              return;
            }
            if (Array.isArray(r.inventory)) state.inventory = r.inventory;
          }
          state.inventory = (state.inventory || []).filter(x => x.id !== it.id);
          saveSharedState(state, 'Администратор', 'Удалена позиция склада: ' + it.name);
          closeModal(); showToast(r && r.queued ? '⏳ Удаление в очереди (офлайн)' : '✓ Позиция удалена со склада'); render();
        } catch (err) {
          showToast('Сетевая ошибка удаления: ' + ((err && err.message) || 'повторите'));
        } finally {
          delBtn.disabled = false;
        }
      };
    }
  }
  function openWarehouseMoveModal(id, kind) {
    const it = (state.inventory || []).find(x => x.id === id);
    if (!it) return;
    const isRestock = kind === 'restock';
    openModal((isRestock ? 'Приход: ' : 'Списание: ') + it.name, `
      <div class="card-soft" style="margin-bottom:10px;font-size:12.5px;">Текущий остаток: <b>${it.stock} ${esc(it.unit)}</b></div>
      <div class="field"><label>Количество (${esc(it.unit)})</label><input id="wm-qty" type="number" min="1" value="1"></div>
      <div class="field"><label>Комментарий</label><input id="wm-note" placeholder="${isRestock?'Поставка от поставщика':'Использовано / списано'}"></div>
      <button class="btn-lg primary" id="wm-ok">${isRestock?'+ Зачислить на склад':'− Списать со склада'}</button>
    `);
    document.getElementById('wm-ok').onclick = async () => {
      const btn = document.getElementById('wm-ok');
      const qty = Math.max(1, Math.round(Number(document.getElementById('wm-qty').value) || 0));
      const note = document.getElementById('wm-note').value.trim();
      if (btn) { btn.disabled = true; btn.textContent = 'Запись...'; }
      try {
        let res = { ok: true };
        if (window.CoffeeCloudV93) {
          res = isRestock
            ? await window.CoffeeCloudV93.restockInventory(it.id, qty, note)
            : await window.CoffeeCloudV93.writeoffInventory(it.id, qty, note);
          if (!res || (res.ok === false && !res.queued)) {
            showToast('Ошибка операции со складом: ' + ((res && res.error) || 'отклонено сервером'));
            return;
          }
          if (Array.isArray(res.inventory)) state.inventory = res.inventory;
          if (Array.isArray(res.inventoryMoves)) state.inventoryMoves = res.inventoryMoves;
        }
        if (!res || !Array.isArray(res.inventory)) {
          it.stock = Math.max(0, Number(it.stock || 0) + (isRestock ? qty : -qty));
          it.updatedAt = getTodayISO();
        }
        saveSharedState(state, 'Администратор', (isRestock ? 'Приход склада: ' : 'Списание склада: ') + it.name + ' (' + (isRestock ? '+' : '-') + qty + ' ' + it.unit + ')');
        closeModal(); showToast(res && res.queued ? '⏳ Операция в очереди (офлайн)' : (isRestock ? '✓ Приход записан' : '✓ Списание записано')); render();
      } catch (err) {
        showToast('Ошибка операции со складом: ' + ((err && err.message) || 'повторите'));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = isRestock ? '+ Зачислить на склад' : '− Списать со склада'; }
      }
    };
  }
  function openEditTaskModal(taskId, returnBlk) {
    const t = state.tasks.find(x => String(x.id) === String(taskId));
    if (!t) return;
    const blockNames = state.blocks.map(b => b.name);
    openModal('Редактировать задачу', `
      <div class="field"><label>Название шага</label><input id="et-t" value="${esc(t.title)}"></div>
      <div class="field"><label>Инструкция / стандарт</label><textarea id="et-i" rows="3">${esc(t.instruction || '')}</textarea></div>
      <div class="grid-2">
        <div class="field"><label>Блок чек-листа</label><select id="et-b">${optList(blockNames, t.block)}</select></div>
        <div class="field"><label>Ответственный</label><select id="et-o">${optList(OWNERS, t.owner || 'Бариста')}</select></div>
      </div>
      <div class="field"><label>Фото / видео обязательно</label><select id="et-p"><option value="1" ${t.photo?'selected':''}>Да</option><option value="0" ${!t.photo?'selected':''}>Нет</option></select></div>
      <div style="display:flex;gap:8px;margin-top:8px;">
        <button class="btn-lg primary" id="et-save" style="flex:1;">✓ Сохранить и отправить в терминал</button>
        <button class="chip-btn" id="et-back">← Назад</button>
      </div>
    `);
    document.getElementById('et-back').onclick = () => openTasksModal(returnBlk || t.block);
    document.getElementById('et-save').onclick = () => guard('Изменить задачу', () => {
      const nt = document.getElementById('et-t').value.trim();
      if (!nt) { showToast('Введите название задачи'); return; }
      t.title = nt;
      t.instruction = document.getElementById('et-i').value.trim() || 'По стандарту Coffee Illy.';
      t.block = document.getElementById('et-b').value;
      t.group = t.block;
      t.owner = document.getElementById('et-o').value;
      t.photo = document.getElementById('et-p').value === '1';
      saveSharedState(state, 'Администратор', 'Обновлена задача ' + t.id);
      showToast('✓ Задача обновлена и отправлена в терминал бариста');
      openTasksModal(returnBlk || t.block);
      render();
    });
  }

  function bindDragSort(container, itemSelector, dataKey, onDropIds) {
    if (!container) return;
    let dragId = null;
    const clearMarks = () => container.querySelectorAll('.drag-over,.is-dragging').forEach(el => el.classList.remove('drag-over', 'is-dragging'));
    const items = Array.from(container.querySelectorAll(itemSelector));
    items.forEach(item => {
      item.addEventListener('dragstart', (e) => {
        if (e.target && e.target.closest('button,input,select,textarea,a')) { e.preventDefault(); return; }
        dragId = item.dataset[dataKey];
        item.classList.add('is-dragging');
        try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(dragId || '')); } catch (_) {}
      });
      item.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!dragId || item.dataset[dataKey] === dragId) return;
        container.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
        item.classList.add('drag-over');
      });
      item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
      item.addEventListener('drop', (e) => {
        e.preventDefault();
        const toId = item.dataset[dataKey];
        const fromId = dragId;
        clearMarks();
        dragId = null;
        if (fromId && toId && fromId !== toId) onDropIds(fromId, toId);
      });
      item.addEventListener('dragend', () => { window._lastDragEndAt = Date.now(); clearMarks(); dragId = null; });

      // Touch drag support via .drag-handle (keeps normal page scrolling outside handle)
      const handle = item.querySelector('.drag-handle');
      if (handle) {
        let touchOverId = null;
        handle.addEventListener('touchstart', (e) => {
          if (!e.touches || e.touches.length !== 1) return;
          dragId = item.dataset[dataKey];
          touchOverId = null;
          item.classList.add('is-dragging');
        }, { passive: true });
        handle.addEventListener('touchmove', (e) => {
          if (!dragId || !e.touches || !e.touches.length) return;
          e.preventDefault();
          const t = e.touches[0];
          const elUnder = document.elementFromPoint(t.clientX, t.clientY);
          const targetRow = elUnder && elUnder.closest ? elUnder.closest(itemSelector) : null;
          container.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
          if (targetRow && container.contains(targetRow) && targetRow.dataset[dataKey] !== dragId) {
            targetRow.classList.add('drag-over');
            touchOverId = targetRow.dataset[dataKey];
          } else {
            touchOverId = null;
          }
        }, { passive: false });
        handle.addEventListener('touchend', () => {
          const fromId = dragId;
          const toId = touchOverId;
          clearMarks();
          dragId = null;
          touchOverId = null;
          if (fromId && toId && fromId !== toId) onDropIds(fromId, toId);
        });
        handle.addEventListener('touchcancel', () => { clearMarks(); dragId = null; touchOverId = null; });
      }
    });
  }

  function reorderBlocksById(fromId, toId) {
    const fromIdx = state.blocks.findIndex(b => String(b.id) === String(fromId));
    const toIdx = state.blocks.findIndex(b => String(b.id) === String(toId));
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return false;
    const [moved] = state.blocks.splice(fromIdx, 1);
    state.blocks.splice(toIdx, 0, moved);
    saveSharedState(state, 'Администратор', '');
    if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.saveChecklistBlocks === 'function') {
      window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
      window.CoffeeCloudV93.saveChecklistBlocks(state.blocks).then(res => {
        if (res && res.ok) showToast('✓ Порядок чек-листов сохранён и отправлен в терминал');
        else showToast('Ошибка сохранения порядка чек-листов: ' + ((res && res.error) || 'проверьте вход'));
      });
    } else {
      showToast('✓ Порядок чек-листов обновлён');
    }
    return true;
  }

  function reorderTaskById(blk, fromId, toId) {
    const idxs = [];
    for (let i = 0; i < state.tasks.length; i++) {
      if (state.tasks[i] && state.tasks[i].block === blk) idxs.push(i);
    }
    const blkTasks = idxs.map(i => state.tasks[i]);
    const fromPos = blkTasks.findIndex(t => String(t.id) === String(fromId));
    const toPos = blkTasks.findIndex(t => String(t.id) === String(toId));
    if (fromPos < 0 || toPos < 0 || fromPos === toPos) return false;
    const [moved] = blkTasks.splice(fromPos, 1);
    blkTasks.splice(toPos, 0, moved);
    for (let k = 0; k < idxs.length; k++) {
      state.tasks[idxs[k]] = blkTasks[k];
    }
    const orderedIds = blkTasks.map(t => String(t.id));
    saveSharedState(state, 'Администратор', '');
    if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.reorderTasks === 'function') {
      window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
      window.CoffeeCloudV93.reorderTasks(blk, orderedIds).then(res => {
        if (res && res.ok) showToast('✓ Порядок задач сохранён и отправлен в терминал');
        else showToast('Ошибка сохранения порядка: ' + ((res && res.error) || 'проверьте вход'));
      });
    }
    return true;
  }

  function moveTaskInBlock(blk, taskId, delta) {
    const idxs = [];
    for (let i = 0; i < state.tasks.length; i++) {
      if (state.tasks[i] && state.tasks[i].block === blk) idxs.push(i);
    }
    const pos = idxs.findIndex(idx => String(state.tasks[idx].id) === String(taskId));
    const targetPos = pos + delta;
    if (pos < 0 || targetPos < 0 || targetPos >= idxs.length) return false;
    const iA = idxs[pos], iB = idxs[targetPos];
    const tmp = state.tasks[iA];
    state.tasks[iA] = state.tasks[iB];
    state.tasks[iB] = tmp;
    const orderedIds = idxs.map(idx => String(state.tasks[idx].id));
    saveSharedState(state, 'Администратор', '');
    if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.reorderTasks === 'function') {
      window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
      window.CoffeeCloudV93.reorderTasks(blk, orderedIds).then(res => {
        if (res && res.ok) showToast('✓ Порядок задач сохранён и отправлен в терминал');
        else showToast('Ошибка сохранения порядка: ' + ((res && res.error) || 'проверьте вход'));
      });
    }
    return true;
  }
  function bindSwipeLongPressDelete(container, rowSelector, getId, onDelete) {
    if (!container) return;
    container.querySelectorAll(rowSelector).forEach(row => {
      let startX = 0, startY = 0, lastDx = 0, active = false, lpTimer = null, lpTriggered = false, pointerId = null, captured = false;
      const clearLp = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };
      const resetVisual = () => {
        row.classList.remove('swiping', 'swipe-armed');
        row.style.transform = '';
        row.setAttribute('draggable', 'true');
        if (captured && row.releasePointerCapture && pointerId != null) {
          try { row.releasePointerCapture(pointerId); } catch (_) {}
        }
        captured = false;
      };
      row.addEventListener('pointerdown', (e) => {
        if (e.button && e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('.drag-handle, button, input, select, textarea, a')) return;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        lastDx = 0;
        active = true;
        lpTriggered = false;
        captured = false;
        row.setAttribute('draggable', 'false');
        clearLp();
        lpTimer = setTimeout(() => {
          lpTimer = null;
          if (!active || Math.abs(lastDx) > 10) return;
          active = false;
          lpTriggered = true;
          resetVisual();
          try { if (navigator.vibrate) navigator.vibrate(30); } catch (_) {}
          onDelete(getId(row));
        }, 600);
      });
      row.addEventListener('pointermove', (e) => {
        if (!active || (pointerId != null && e.pointerId !== pointerId)) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) clearLp();
        if (Math.abs(dy) > 16 && Math.abs(lastDx) < 10) {
          active = false;
          resetVisual();
          return;
        }
        if (dx < -8 && Math.abs(dx) > Math.abs(dy)) {
          if (!captured && row.setPointerCapture && pointerId != null) {
            try { row.setPointerCapture(pointerId); captured = true; } catch (_) {}
          }
          lastDx = Math.max(-120, Math.min(0, dx));
          row.classList.add('swiping');
          row.style.transform = 'translateX(' + lastDx + 'px)';
          row.classList.toggle('swipe-armed', Math.abs(lastDx) > 80);
        } else if (dx >= 0 && lastDx < 0) {
          lastDx = 0;
          row.style.transform = '';
          row.classList.remove('swipe-armed');
        }
      });
      const finish = (e) => {
        clearLp();
        if (!active || lpTriggered) return;
        if (pointerId != null && e.pointerId != null && e.pointerId !== pointerId) return;
        active = false;
        const fired = lastDx < -80;
        lastDx = 0;
        resetVisual();
        if (fired) onDelete(getId(row));
      };
      row.addEventListener('pointerup', finish);
      row.addEventListener('pointercancel', () => { clearLp(); active = false; lastDx = 0; resetVisual(); });
    });
  }
  let _tasksModalRestoreScroll = 0;
  function openTasksModal(blk) {
    const restoreScroll = _tasksModalRestoreScroll;
    _tasksModalRestoreScroll = 0;
    const list = blockTasks(blk);
    openModal('Задачи «' + blk + '» (' + list.length + ')', `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <span style="font-size:11.5px;color:var(--muted);">Свайп влево или долгое нажатие (0.6 сек) по задаче — удалить</span>
        <button type="button" class="chip-btn accent" id="btn-batch-tasks">⚡ Пакетно (все сразу)</button>
      </div>
      <div class="stack" id="task-drag-list" title="Перетащите за ⠿ или свайпните влево для удаления" style="margin-bottom:12px;max-height:300px;overflow-y:auto;">${list.length ? list.map((t,i)=>`<div class="card-soft swipe-row" draggable="true" data-task-id="${esc(t.id)}" title="👈 свайп или долгое нажатие — удалить" style="display:flex;justify-content:space-between;align-items:center;gap:8px;"><span class="drag-handle" title="Перетащите задачу">⠿</span><div style="min-width:0;flex:1;"><b>${i+1}. ${esc(t.title)}</b> ${t.photo?'<span class="badge accent">📷</span>':''}<div style="font-size:11.5px;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.instruction || 'По стандарту Coffee Illy.')}</div></div><div style="display:flex;gap:4px;flex-shrink:0;"><button class="chip-btn" data-mv-up="${esc(t.id)}" style="padding:4px 7px;" title="Выше" ${i===0?'disabled':''}>⬆️</button><button class="chip-btn" data-mv-dn="${esc(t.id)}" style="padding:4px 7px;" title="Ниже" ${i===list.length-1?'disabled':''}>⬇️</button><button class="chip-btn" data-et="${esc(t.id)}" style="padding:4px 8px;" title="Изменить">✏️</button></div></div>`).join('') : '<div style="color:var(--muted);font-size:13px;padding:8px 0;">В этом блоке пока нет задач — добавьте первую ниже.</div>'}</div>
      <div class="field"><label>Новая задача</label><input id="nt-t" placeholder="Название шага"></div>
      <div class="field"><label>Инструкция / стандарт</label><input id="nt-i" placeholder="Что именно нужно проверить или сфотографировать"></div>
      <div class="grid-2"><div class="field"><label>Ответственный</label><select id="nt-o">${optList(OWNERS,'Бариста')}</select></div><div class="field"><label>Фото / видео</label><select id="nt-p"><option value="1">Да</option><option value="0">Нет</option></select></div></div>
      <button class="btn-lg primary" id="nt-s">+ Добавить и синхронизировать</button>
    `);
    const taskListEl = document.getElementById('task-drag-list');
    if (taskListEl && Number(restoreScroll) > 0) {
      taskListEl.scrollTop = Number(restoreScroll);
    }
    if (taskListEl) {
      bindDragSort(taskListEl, '[data-task-id]', 'taskId', (fromId, toId) => {
        guard('Порядок задач', () => {
          const prevScroll = taskListEl.scrollTop;
          if (reorderTaskById(blk, fromId, toId)) { _tasksModalRestoreScroll = prevScroll; openTasksModal(blk); showToast('✓ Порядок сохранён и синхронизирован'); render(); }
        });
      });
      bindSwipeLongPressDelete(taskListEl, '[data-task-id]', (row) => row.dataset.taskId, (delId) => guard('Удалить задачу', async () => {
        const prevScroll = taskListEl.scrollTop;
        const tObj = (state.tasks || []).find(x => String(x.id) === String(delId));
        if (!(await appConfirm('Удалить задачу?', 'Удалить шаг «' + ((tObj && tObj.title) || delId) + '» из чек-листа «' + blk + '»?', 'Удалить', true))) return;
        state.tasks = state.tasks.filter(x => String(x.id) !== String(delId));
        saveSharedState(state, 'Администратор', 'Удалена задача ' + delId);
        showToast('✓ Задача удалена и синхронизирована');
        _tasksModalRestoreScroll = prevScroll;
        openTasksModal(blk);
        render();
      }));
    }
    document.querySelectorAll('[data-mv-up]').forEach(b => b.onclick = () => guard('Порядок задач', () => { const sc = taskListEl ? taskListEl.scrollTop : 0; if (moveTaskInBlock(blk, b.dataset.mvUp, -1)) { _tasksModalRestoreScroll = sc; openTasksModal(blk); showToast('✓ Порядок сохранён'); render(); } }));
    document.querySelectorAll('[data-mv-dn]').forEach(b => b.onclick = () => guard('Порядок задач', () => { const sc = taskListEl ? taskListEl.scrollTop : 0; if (moveTaskInBlock(blk, b.dataset.mvDn, 1)) { _tasksModalRestoreScroll = sc; openTasksModal(blk); showToast('✓ Порядок сохранён'); render(); } }));
    document.querySelectorAll('[data-et]').forEach(b=>b.onclick=()=>openEditTaskModal(b.dataset.et, blk));
    const batchBtn = document.getElementById('btn-batch-tasks');
    if (batchBtn) batchBtn.onclick = () => openBatchTasksModal(blk);
    document.getElementById('nt-s').onclick = () => guard('Добавить задачу', () => {
      const t = document.getElementById('nt-t').value.trim(); if (!t) return;
      const instr = (document.getElementById('nt-i').value || '').trim() || 'По стандарту Coffee Illy.';
      state.tasks.push({ id:'t_'+Date.now(), block:blk, group:blk, title:t, instruction:instr, photo:document.getElementById('nt-p').value==='1', owner:document.getElementById('nt-o').value });
      saveSharedState(state, 'Администратор', 'Добавлена задача «' + t + '»'); showToast('✓ Задача добавлена и отправлена в терминал'); openTasksModal(blk); render();
    });
  }
  function openBatchTasksModal(blk) {
    const origList = blockTasks(blk).map(t => Object.assign({}, t));
    openModal('⚡ Пакетный редактор «' + blk + '» (' + origList.length + ')', `
      <div style="font-size:12px;color:var(--muted);margin-bottom:10px;">Редактируйте все задачи блока на одном экране — сохранение уйдёт <b>одним быстрым запросом</b> в Google Таблицу.</div>
      <div class="stack" id="bt-rows" style="max-height:52vh;overflow-y:auto;margin-bottom:12px;">
        ${origList.map((t, i) => `<div class="card-soft bt-row" data-bt-id="${esc(t.id)}" style="padding:8px;display:grid;gap:6px;">
          <div style="display:flex;gap:6px;align-items:center;">
            <span style="font-size:12px;font-weight:700;color:var(--muted);min-width:20px;">${i+1}.</span>
            <input class="bt-title" value="${esc(t.title)}" placeholder="Название задачи" style="flex:1;">
            <label style="display:flex;align-items:center;gap:4px;font-size:11.5px;white-space:nowrap;"><input type="checkbox" class="bt-photo" ${t.photo?'checked':''}> 📷</label>
            <button type="button" class="chip-btn bad bt-rm" style="padding:4px 8px;" title="Удалить">✕</button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <input class="bt-instr" value="${esc(t.instruction || '')}" placeholder="Инструкция / стандарт" style="flex:2;min-width:160px;font-size:12px;">
            <select class="bt-owner" style="flex:1;min-width:110px;font-size:12px;">${optList(OWNERS, t.owner || 'Бариста')}</select>
          </div>
        </div>`).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="chip-btn" id="bt-add-row">+ Строка</button>
        <button type="button" class="btn-lg primary" id="bt-save" style="flex:1;">💾 Сохранить всё (1 запрос)</button>
      </div>
    `);
    const rowsBox = document.getElementById('bt-rows');
    const deletedIds = [];
    const bindRm = (el) => {
      const rmBtn = el.querySelector('.bt-rm');
      if (rmBtn) rmBtn.onclick = () => {
        const tid = el.dataset.btId;
        if (tid && !tid.startsWith('new_')) deletedIds.push(tid);
        el.remove();
      };
    };
    rowsBox.querySelectorAll('.bt-row').forEach(bindRm);
    const addRowBtn = document.getElementById('bt-add-row');
    if (addRowBtn) addRowBtn.onclick = () => {
      const idx = rowsBox.querySelectorAll('.bt-row').length + 1;
      const div = document.createElement('div');
      div.className = 'card-soft bt-row';
      div.dataset.btId = 'new_' + Date.now() + '_' + idx;
      div.style.cssText = 'padding:8px;display:grid;gap:6px;';
      div.innerHTML = `<div style="display:flex;gap:6px;align-items:center;"><span style="font-size:12px;font-weight:700;color:var(--muted);min-width:20px;">${idx}.</span><input class="bt-title" value="" placeholder="Название новой задачи" style="flex:1;"><label style="display:flex;align-items:center;gap:4px;font-size:11.5px;white-space:nowrap;"><input type="checkbox" class="bt-photo"> 📷</label><button type="button" class="chip-btn bad bt-rm" style="padding:4px 8px;" title="Удалить">✕</button></div><div style="display:flex;gap:6px;flex-wrap:wrap;"><input class="bt-instr" value="" placeholder="Инструкция / стандарт" style="flex:2;min-width:160px;font-size:12px;"><select class="bt-owner" style="flex:1;min-width:110px;font-size:12px;">${optList(OWNERS, 'Бариста')}</select></div>`;
      rowsBox.appendChild(div);
      bindRm(div);
      const inp = div.querySelector('.bt-title');
      if (inp) inp.focus();
    };
    const saveBtn = document.getElementById('bt-save');
    if (saveBtn) saveBtn.onclick = () => guard('Пакетное сохранение задач', async () => {
      const nextBlockTasks = [];
      rowsBox.querySelectorAll('.bt-row').forEach((rowEl, idx) => {
        const title = (rowEl.querySelector('.bt-title').value || '').trim();
        if (!title) return;
        const rawId = rowEl.dataset.btId || '';
        const id = rawId.startsWith('new_') ? ('t_' + (Date.now() + idx).toString(36)) : rawId;
        const instruction = (rowEl.querySelector('.bt-instr').value || '').trim() || 'По стандарту Coffee Illy.';
        const photo = !!rowEl.querySelector('.bt-photo').checked;
        const owner = rowEl.querySelector('.bt-owner').value || 'Бариста';
        nextBlockTasks.push({ id, block: blk, group: blk, groupName: blk, title, instruction, photo, photoMode: photo ? 'да' : 'нет', owner, responsible: owner, active: true });
      });
      const prevTasks = state.tasks.slice();
      state.tasks = state.tasks.filter(t => t.block !== blk).concat(nextBlockTasks);
      saveBtn.disabled = true;
      saveBtn.textContent = '⏳ Сохраняем пакетом...';
      try {
        let res = { ok: true };
        if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.saveTasksBatch === 'function') {
          res = await window.CoffeeCloudV93.saveTasksBatch(blk, nextBlockTasks, deletedIds);
        }
        if (res && (res.ok || res.queued)) {
          saveSharedState(state, 'Администратор', '');
          showToast(res.queued ? '⏳ Пакет сохранён локально (уйдёт при связи)' : ('✓ Сохранено ' + nextBlockTasks.length + ' задач за 1 запрос!'));
          openTasksModal(blk);
          render();
        } else {
          state.tasks = prevTasks;
          showToast('Ошибка пакетного сохранения: ' + ((res && res.error) || 'проверьте вход'));
        }
      } catch (err) {
        state.tasks = prevTasks;
        showToast('Сетевая ошибка: ' + ((err && err.message) || 'повторите'));
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = '💾 Сохранить всё (1 запрос)';
      }
    });
  }
  function openStaffModal(id) {
    const s = id ? state.staff.find(x=>x.id===id) : null;
    openModal(s ? 'Сотрудник: ' + s.name : 'Новый сотрудник', `
      <div class="field"><label>Имя</label><input id="m-staff-name" value="${s?esc(s.name):''}" enterkeyhint="next"></div>
      <div class="grid-2"><div class="field"><label>Роль</label><select id="m-staff-role"><option ${s&&s.role==='Бариста'?'selected':''}>Бариста</option><option ${s&&s.role==='Шеф-бариста'?'selected':''}>Шеф-бариста</option><option ${s&&s.role==='Управляющий'?'selected':''}>Управляющий</option><option ${s&&s.role==='Администратор'?'selected':''}>Администратор</option></select></div><div class="field"><label>Статус</label><select id="m-staff-active"><option value="1" ${!s||s.active!==false?'selected':''}>Активен</option><option value="0" ${s&&s.active===false?'selected':''}>Отключён</option></select></div></div>
      <div class="grid-2"><div class="field"><label>${s ? 'Новый PIN (пусто — не менять)' : 'Начальный PIN (4–12 цифр)'}</label><input id="m-staff-pin" type="password" inputmode="numeric" autocomplete="new-password" placeholder="${s ? 'Без изменений' : 'Например 4829'}"></div><div class="field"><label>Telegram ID</label><input id="m-staff-tg" value="${s?esc(s.tgId||''):''}" placeholder="TG-..."></div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-lg primary" id="m-staff-save" style="flex:1;">Сохранить</button>
        ${s ? '<button type="button" class="btn-lg" id="m-staff-del" style="background:rgba(239,68,68,.14);color:#ef4444;border:1px solid rgba(239,68,68,.35);">🗑️ Удалить</button>' : ''}
      </div>
    `);
    document.getElementById('m-staff-save').onclick = async () => {
      const nm = document.getElementById('m-staff-name').value.trim();
      const pin = document.getElementById('m-staff-pin').value.trim();
      const tg = document.getElementById('m-staff-tg').value.trim();
      const roleVal = document.getElementById('m-staff-role').value;
      const activeVal = document.getElementById('m-staff-active').value === '1';
      if (!nm) { showToast('Укажите имя сотрудника'); return; }
      if (!s && !/^\d{4,12}$/.test(pin)) { showToast('Укажите начальный PIN (4–12 цифр)'); return; }
      if (pin && (!/^\d{4,12}$/.test(pin) || /^(\d)\1{3,}$/.test(pin))) { showToast('PIN: 4–12 цифр, не из одинаковых цифр'); return; }
      const btn = document.getElementById('m-staff-save');
      if (btn) { btn.disabled = true; btn.textContent = 'Сохранение...'; }
      const prevStaff = s ? Object.assign({}, s) : null;
      const oldName = s ? s.name : '';
      const staffId = s ? s.id : ('st_' + Date.now());
      if (s) { s.name = nm; s.role = roleVal; s.active = activeVal; s.tgId = tg; }
      else state.staff.push({ id: staffId, name: nm, role: roleVal, shop: state.location, active: activeVal, pinIsDefault: false, tgId: tg });
      const payload = { id: staffId, oldName: oldName || undefined, name: nm, role: roleVal, shop: state.location, active: activeVal ? 'да' : 'нет', tgId: tg, pin: pin || undefined };
      const rollbackStaff = () => {
        if (s && prevStaff) Object.assign(s, prevStaff);
        else state.staff = state.staff.filter(x => x.id !== staffId);
      };
      try {
        let res = { ok: true };
        if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.saveStaff === 'function') {
          window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
          res = await window.CoffeeCloudV93.saveStaff(payload);
        } else if (window.CoffeeCloudV93 && window.CoffeeCloudV93.dispatchOperation) {
          window.CoffeeCloudV93.dispatchOperation({ type: 'staff.update', payload: payload, actor: 'Администратор', description: 'Обновлён сотрудник ' + nm });
        }
        if (res && (res.ok || res.queued)) {
          saveSharedState(state, 'Администратор', '');
          closeModal();
          showToast(res.queued ? '✓ Сотрудник сохранён локально (уйдёт при связи)' : ('✓ Сотрудник «' + nm + '» обновлён в Google Таблице' + (pin ? ' (PIN изменён)' : '') + '!'));
          render();
        } else {
          rollbackStaff();
          showToast('Ошибка сохранения сотрудника: ' + ((res && res.error) || 'проверьте вход'));
        }
      } catch (err) {
        rollbackStaff();
        showToast('Сетевая ошибка сохранения сотрудника: ' + ((err && err.message) || 'повторите'));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Сохранить'; }
      }
    };
    const delStaffBtn = document.getElementById('m-staff-del');
    if (delStaffBtn && s) {
      delStaffBtn.onclick = async () => {
        const ok = await appConfirm('Удаление сотрудника', 'Удалить сотрудника «' + s.name + '» из приложения и Google Таблицы?', 'Удалить', true);
        if (!ok) return;
        delStaffBtn.disabled = true;
        const prevList = state.staff.slice();
        state.staff = state.staff.filter(x => x.id !== s.id);
        try {
          let res = { ok: true };
          if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.deleteStaff === 'function') {
            window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
            res = await window.CoffeeCloudV93.deleteStaff(s.id, s.name);
          }
          if (res && (res.ok || res.queued)) {
            saveSharedState(state, 'Администратор', '');
            closeModal();
            showToast(res.queued ? '✓ Удаление поставлено в очередь' : ('🗑️ Сотрудник «' + s.name + '» удалён из приложения и таблицы'));
            render();
          } else {
            state.staff = prevList;
            showToast('Ошибка удаления сотрудника: ' + ((res && res.error) || 'повторите'));
          }
        } catch (err) {
          state.staff = prevList;
          showToast('Сетевая ошибка удаления: ' + ((err && err.message) || 'повторите'));
        } finally {
          delStaffBtn.disabled = false;
        }
      };
    }
  }
  function openInventoryAuditModal() {
    const items = (state.inventory || []).slice();
    if (!items.length) { showToast('Сначала добавьте товары на склад'); return; }
    openModal('📋 Инвентаризация склада', `
      <div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">Укажите фактический остаток по позициям. При сохранении остатки выровняются в Google Таблице, а недостача &gt;100 ₽ уйдёт в Telegram.</div>
      <div class="tbl-wrap" style="margin-bottom:12px;">
        <table><thead><tr><th>Товар</th><th>Учёт</th><th>Факт</th><th>Разница</th></tr></thead><tbody>
          ${items.map(it => {
            const pr = getInvUnitPrice(it.id);
            return `<tr>
              <td><b>${esc(it.name)}</b><div style="font-size:11px;color:var(--muted);">${esc(it.unit||'шт')}${pr?(' · '+pr+' ₽'):''}</div></td>
              <td class="num">${Number(it.stock||0)}</td>
              <td><input type="number" min="0" step="any" data-aud-id="${esc(it.id)}" data-aud-book="${Number(it.stock||0)}" data-aud-price="${pr}" value="${Number(it.stock||0)}" style="width:76px;padding:4px 6px;"></td>
              <td data-aud-diff="${esc(it.id)}" class="num" style="font-size:12px;color:var(--muted);">0</td>
            </tr>`;
          }).join('')}
        </tbody></table>
      </div>
      <div class="card-soft" id="aud-summary" style="padding:10px 12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
        <span>Итого отклонение:</span><b id="aud-total-rub">0 ₽</b>
      </div>
      <div class="field"><label>Комментарий к инвентаризации</label><input id="aud-note" placeholder="Например: плановая сверка конца месяца"></div>
      <button class="btn-lg primary" id="aud-submit">✅ Провести инвентаризацию</button>
    `);
    const recalcAudit = () => {
      let totalRub = 0; let disc = 0;
      document.querySelectorAll('[data-aud-id]').forEach(inp => {
        const id = inp.dataset.audId;
        const book = Number(inp.dataset.audBook) || 0;
        const price = Number(inp.dataset.audPrice) || 0;
        const fact = Math.max(0, Number(inp.value) || 0);
        const diff = Math.round((fact - book) * 100) / 100;
        const rub = Math.round(diff * price * 100) / 100;
        if (diff !== 0) disc++;
        totalRub += rub;
        const cell = document.querySelector('[data-aud-diff="' + id + '"]');
        if (cell) {
          cell.textContent = (diff > 0 ? '+' : '') + diff + (price ? (' (' + (rub > 0 ? '+' : '') + Math.round(rub) + ' ₽)') : '');
          cell.style.color = diff < 0 ? 'var(--bad)' : (diff > 0 ? 'var(--good)' : 'var(--muted)');
        }
      });
      const totEl = document.getElementById('aud-total-rub');
      if (totEl) {
        totEl.textContent = (totalRub > 0 ? '+' : '') + Math.round(totalRub) + ' ₽ (расхождений: ' + disc + ')';
        totEl.style.color = totalRub < 0 ? 'var(--bad)' : (totalRub > 0 ? 'var(--good)' : 'var(--ink)');
      }
    };
    document.querySelectorAll('[data-aud-id]').forEach(inp => inp.oninput = recalcAudit);
    document.getElementById('aud-submit').onclick = async () => {
      const btn = document.getElementById('aud-submit');
      const payloadItems = [];
      document.querySelectorAll('[data-aud-id]').forEach(inp => {
        const it = items.find(x => x.id === inp.dataset.audId);
        if (!it) return;
        payloadItems.push({ id: it.id, itemId: it.id, name: it.name, unit: it.unit || 'шт', expected: Number(inp.dataset.audBook) || 0, actual: Math.max(0, Number(inp.value) || 0), unitPrice: Number(inp.dataset.audPrice) || 0 });
      });
      const note = (document.getElementById('aud-note')?.value || '').trim();
      if (btn) { btn.disabled = true; btn.textContent = 'Проведение...'; }
      try {
        let res = { ok: true };
        if (window.CoffeeCloudV93 && window.CoffeeCloudV93.submitInventoryAudit) {
          res = await window.CoffeeCloudV93.submitInventoryAudit({ items: payloadItems, note, actor: state.sessionName || 'Администратор' });
          if (!res || res.ok === false) { showToast('Ошибка инвентаризации: ' + ((res && res.error) || 'повторите')); return; }
          if (Array.isArray(res.inventory)) state.inventory = res.inventory;
          if (Array.isArray(res.inventoryMoves)) state.inventoryMoves = res.inventoryMoves;
          if (Array.isArray(res.inventoryAudits)) state.inventoryAudits = res.inventoryAudits;
        }
        saveSharedState(state, state.sessionName || 'Администратор', 'Проведена инвентаризация склада');
        closeModal();
        showToast('✓ Инвентаризация проведена, остатки выровнены');
        render();
      } catch (err) {
        showToast('Ошибка: ' + ((err && err.message) || 'повторите'));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '✅ Провести инвентаризацию'; }
      }
    };
  }

  function openTtkModal(id) {
    const k = id ? state.ttk.find(x=>x.id===id) : null;
    openModal(k ? 'ТТК: ' + k.name : 'Новая ТТК', `
      <div class="field"><label>Название</label><input id="kn" value="${k?esc(k.name):''}"></div>
      <div class="grid-2"><div class="field"><label>Объём</label><select id="kv">${optList(VOL_OPTS, k?k.vol:VOL_OPTS[3])}</select></div><div class="field"><label>Категория</label><select id="kc">${optList(CAT_OPTS, k?k.cat:CAT_OPTS[0])}</select></div></div>
      <div class="grid-2"><div class="field"><label>Цена продажи (₽)</label><input id="kp" type="number" min="1" value="${k?k.price:20}"></div><div class="field"><label>Средняя цена (₽)</label><input id="ka" type="number" min="0" step="0.5" value="${k?(k.avgPrice!=null?k.avgPrice:k.price):20}"></div></div>
      <div class="field"><label>Себестоимость (₽, авторасчёт из ингредиентов или вручную)</label><input id="ks" type="number" min="0" step="0.1" value="${k?computeTtkFoodCost(k):0}"></div>
      <div class="card-soft" style="padding:10px 12px;margin-bottom:10px;">
        <div style="font-size:12px;font-weight:700;margin-bottom:6px;">🧮 Ингредиенты со склада (Food Cost)</div>
        <div id="ttk-ing-list" class="stack" style="gap:6px;margin-bottom:8px;"></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <select id="ttk-ing-sel" style="flex:1;min-width:140px;">${(state.inventory||[]).map(it => `<option value="${esc(it.id)}">${esc(it.name)} (${esc(it.unit||'шт')} · ${getInvUnitPrice(it.id)} ₽)</option>`).join('') || '<option value="">Нет товаров на складе</option>'}</select>
          <input id="ttk-ing-qty" type="number" min="0.01" step="any" placeholder="Кол-во" style="width:82px;">
          <button type="button" class="chip-btn accent" id="ttk-ing-add">+ Добавить</button>
        </div>
      </div>
      <div class="field"><label>Подробная рецептура (шаги, граммовки, °C)</label><textarea id="kr" rows="3">${k?esc(k.recipe):''}</textarea></div>
      <div class="field"><label>Подача и рекомендации</label><input id="kserve" value="${k?esc(k.serve||k.serving||''):''}" placeholder="Стакан, крышка, допродажа"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-lg primary" id="ksv" style="flex:1;">Сохранить ТТК</button>
        ${k ? '<button type="button" class="btn-lg" id="k-del" style="background:rgba(239,68,68,.14);color:#ef4444;border:1px solid rgba(239,68,68,.35);">🗑️ Удалить</button>' : ''}
      </div>
    `);
    const draftIng = k ? getTtkRecipeItems(k.id).map(x => Object.assign({}, x)) : [];
    const renderTtkIngs = () => {
      const box = document.getElementById('ttk-ing-list');
      if (!box) return;
      if (!draftIng.length) { box.innerHTML = '<div style="font-size:12px;color:var(--muted);">Ингредиенты не привязаны</div>'; return; }
      let total = 0;
      box.innerHTML = draftIng.map((r, i) => {
        const it = (state.inventory || []).find(x => x.id === r.itemId);
        const pr = getInvUnitPrice(r.itemId);
        const sub = Math.round((Number(r.qty) || 0) * pr * 100) / 100;
        total += sub;
        return `<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;gap:6px;"><span>${esc(it ? it.name : r.itemId)} × <b>${r.qty}</b> ${esc(it ? it.unit : '')} = <b>${sub} ₽</b></span><button type="button" class="chip-btn bad" data-rm-ing="${i}" style="padding:2px 6px;">✕</button></div>`;
      }).join('');
      const ksEl = document.getElementById('ks');
      if (ksEl && total > 0) ksEl.value = Math.round(total * 100) / 100;
      box.querySelectorAll('[data-rm-ing]').forEach(b => b.onclick = () => { draftIng.splice(Number(b.dataset.rmIng), 1); renderTtkIngs(); });
    };
    renderTtkIngs();
    const ingAddBtn = document.getElementById('ttk-ing-add');
    if (ingAddBtn) ingAddBtn.onclick = () => {
      const selId = document.getElementById('ttk-ing-sel')?.value;
      const qty = Number(document.getElementById('ttk-ing-qty')?.value) || 0;
      if (!selId || qty <= 0) { showToast('Выберите товар и количество'); return; }
      draftIng.push({ itemId: selId, qty });
      document.getElementById('ttk-ing-qty').value = '';
      renderTtkIngs();
    };
    document.getElementById('ksv').onclick = () => {
      const nm = document.getElementById('kn').value.trim(), pr = Number(document.getElementById('kp').value)||0, avgP = Number(document.getElementById('ka').value)||pr, cs = Number(document.getElementById('ks').value)||0, sv = document.getElementById('kserve').value.trim();
      if (!nm || pr<=0) { showToast('Укажите название и цену продажи'); return; }
      const ttkId = k ? k.id : ('ttk_' + Date.now());
      if (k) { k.name=nm; k.vol=document.getElementById('kv').value; k.cat=document.getElementById('kc').value; k.price=pr; k.avgPrice=avgP; k.cost=cs; k.recipe=document.getElementById('kr').value.trim(); k.serve=sv; k.serving=sv; }
      else state.ttk.push({ id:ttkId, name:nm, vol:document.getElementById('kv').value, cat:document.getElementById('kc').value, price:pr, avgPrice:avgP, cost:cs, recipe:document.getElementById('kr').value.trim(), serve:sv, serving:sv });
      if (!state.foodCostMeta) state.foodCostMeta = { itemPrices: {}, ttkRecipes: {} };
      if (!state.foodCostMeta.ttkRecipes) state.foodCostMeta.ttkRecipes = {};
      state.foodCostMeta.ttkRecipes[ttkId] = draftIng;
      if (window.CoffeeCloudV93 && window.CoffeeCloudV93.saveFoodCostMeta) {
        window.CoffeeCloudV93.saveFoodCostMeta(state.foodCostMeta).catch(() => {});
      }
      saveSharedState(state, 'Администратор', 'Обновлена ТТК ' + nm); closeModal(); showToast('✓ ТТК и Food Cost сохранены'); render();
    };
    const delTtkBtn = document.getElementById('k-del');
    if (delTtkBtn && k) {
      delTtkBtn.onclick = async () => {
        const ok = await appConfirm('Удаление ТТК', 'Удалить техкарту «' + k.name + '» из приложения и Google Таблицы?', 'Удалить', true);
        if (!ok) return;
        delTtkBtn.disabled = true;
        const prevTtk = state.ttk.slice();
        state.ttk = state.ttk.filter(x => x.id !== k.id);
        if (state.foodCostMeta && state.foodCostMeta.ttkRecipes) delete state.foodCostMeta.ttkRecipes[k.id];
        try {
          let res = { ok: true };
          if (window.CoffeeCloudV93 && typeof window.CoffeeCloudV93.deleteTtk === 'function') {
            window.CoffeeCloudV93.markLocalMutation && window.CoffeeCloudV93.markLocalMutation();
            res = await window.CoffeeCloudV93.deleteTtk(k.id, k.name);
          }
          if (res && (res.ok || res.queued)) {
            if (window.CoffeeCloudV93 && window.CoffeeCloudV93.saveFoodCostMeta && state.foodCostMeta) {
              window.CoffeeCloudV93.saveFoodCostMeta(state.foodCostMeta).catch(() => {});
            }
            saveSharedState(state, 'Администратор', '');
            closeModal();
            showToast(res.queued ? '✓ Удаление ТТК в очереди' : ('🗑️ Техкарта «' + k.name + '» удалена'));
            render();
          } else {
            state.ttk = prevTtk;
            showToast('Ошибка удаления ТТК: ' + ((res && res.error) || 'повторите'));
          }
        } catch (err) {
          state.ttk = prevTtk;
          showToast('Сетевая ошибка удаления ТТК: ' + ((err && err.message) || 'повторите'));
        } finally {
          delTtkBtn.disabled = false;
        }
      };
    }
  }

  // Live Cross-Tab Sync Listener (receives instant updates from Terminal!)
  function onRemoteSync() {
    const next = loadSharedState();
    if (next.rev !== state.rev) {
      state = next;
      showToast('✓ Обновлено');
      render();
    }
  }
  if (syncCh) syncCh.onmessage = onRemoteSync;
  window.addEventListener('storage', (e) => { if (e.key === STORE_KEY) onRemoteSync(); });

  const _navMenuBtn = document.getElementById('nav-menu-btn');
  if (_navMenuBtn) _navMenuBtn.onclick = () => { if (isNavDrawerOpen()) closeNavDrawer(); else openNavDrawer(); };
  const _navDrawerBg = document.getElementById('nav-drawer-bg');
  if (_navDrawerBg) _navDrawerBg.onclick = () => closeNavDrawer();
  const _navDrawerClose = document.getElementById('nav-drawer-close');
  if (_navDrawerClose) _navDrawerClose.onclick = () => closeNavDrawer();
  if (window.CoffeeFluid) {
    window.CoffeeFluid.initFluidPress();
    window.CoffeeFluid.bindFluidSheet(document.getElementById('modal-bg'), document.querySelector('#modal-bg .modal-card'), {
      canDismiss: () => !modalLocked,
      onDismiss: () => closeModal()
    });
    window.CoffeeFluid.bindFluidDrawer(document.getElementById('nav-drawer'), _navDrawerBg, {
      onOpen: openNavDrawer,
      onClose: closeNavDrawer
    });
  }
  const _dateFilterBtn = document.getElementById('date-filter-btn');
  if (_dateFilterBtn) _dateFilterBtn.onclick = () => { dateFilterOpen = !dateFilterOpen; render(); };
  const _layoutEditBtn = document.getElementById('btn-layout-edit');
  if (_layoutEditBtn) _layoutEditBtn.onclick = () => {
    layoutEditMode = !layoutEditMode;
    renderWithScrollPreserve();
  };
  const _navLayoutBtn = document.getElementById('btn-nav-layout');
  if (_navLayoutBtn) _navLayoutBtn.onclick = () => {
    closeNavDrawer();
    openLayoutConfiguratorModal('__nav__');
  };
  document.querySelectorAll('#admin-nav button').forEach(b => b.onclick = () => { tab = b.dataset.tab; closeNavDrawer(); render(); var bd = document.getElementById('content'); if (bd) { bd.classList.remove('tab-enter'); void bd.offsetWidth; bd.classList.add('tab-enter'); } });
  document.getElementById('btn-lock').onclick = async () => { if (adminUnlocked) { if (window.CoffeeCloudV93 && window.CoffeeCloudV93.authLogout) await window.CoffeeCloudV93.authLogout('admin'); adminUnlocked = false; adminAuthNeeded = true; render(); } else guard('Вход', () => {}); };
  let cloudLoop = null;
  document.getElementById('btn-reset').onclick = async () => {
    const rb = document.getElementById('btn-reset');
    if (rb && rb.disabled) return;
    if (rb) rb.disabled = true;
    showToast('🔄 Загрузка свежих данных из Google Таблицы...');
    try {
      if (cloudLoop && cloudLoop.pullNow) {
        await cloudLoop.pullNow(true);
        showToast('✓ Данные обновлены из Google Таблицы');
        render();
      }
    } catch (err) {
      showToast('⚠️ Не удалось обновить: ' + ((err && err.message) || 'проверьте сеть'));
    } finally {
      if (rb) rb.disabled = false;
    }
  };
  render();

  setInterval(() => {
    const _clk = document.getElementById('hdr-clock-txt') || document.getElementById('hdr-clock');
    if (_clk && window.CoffeeCloudV93) _clk.textContent = window.CoffeeCloudV93.localHHMM();
  }, 15000);
  if (window.CoffeeCloudV93) {
    cloudLoop = window.CoffeeCloudV93.startCloudLoop({
      mode: 'owner',
      getState: () => state,
      onAuthRequired: () => {
        adminUnlocked = false;
        adminAuthNeeded = true;
        render();
      },
      onSynced: (st, srvRev) => {
        if (window.CoffeeCloudV93.getSession && window.CoffeeCloudV93.getSession().adminToken) {
          adminUnlocked = true; adminAuthNeeded = false;
        }
        try {
    localStorage.setItem(STORE_KEY, JSON.stringify(st));
  } catch (qErr) {
    try {
      const slim = Object.assign({}, st, {
        salesLog: Array.isArray(st.salesLog) ? st.salesLog.slice(0, 600) : [],
        txAnalytics: st.txAnalytics || null,
        auditLog: Array.isArray(st.auditLog) ? st.auditLog.slice(0, 30) : [],
        inventoryMoves: Array.isArray(st.inventoryMoves) ? st.inventoryMoves.slice(0, 150) : []
      });
      localStorage.setItem(STORE_KEY, JSON.stringify(slim));
    } catch (_) {}
  }
        const ae = document.activeElement;
        const cEl = document.getElementById('content');
        const dfEl = document.getElementById('date-filter-bar');
        const isEditing = !!(ae && ((cEl && cEl.contains(ae)) || (dfEl && dfEl.contains(ae))) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
        const modalOpen = !!(document.getElementById('modal-bg') && document.getElementById('modal-bg').classList.contains('open'));
        if (isEditing || modalOpen) {
          if (modalOpen) _pendingSyncRender = true;
          updateSyncPill();
          if (isEditing && !ae.dataset.syncBlurBound) {
            ae.dataset.syncBlurBound = '1';
            ae.addEventListener('blur', () => { render(); }, { once: true });
          }
          return;
        }
        render();
      }
    });
  }

  
  function pluralFiles(n) {
    return (window.CoffeeShared && window.CoffeeShared.pluralFiles) ? window.CoffeeShared.pluralFiles(n) : (n + ' файлов');
  }
  function updateSyncPill() {
    const pill = document.getElementById('hdr-sync-pill');
    const revEl = document.getElementById('hdr-rev');
    if (!revEl) return;
    const stInfo = (window.CoffeeCloudV94 && window.CoffeeCloudV94.getSyncStatus)
      ? window.CoffeeCloudV94.getSyncStatus(state)
      : { online: (navigator.onLine !== false && state.liveConnected !== false), pendingCount: 0, failedCount: 0, totalUnsynced: 0 };
    const unsynced = stInfo.totalUnsynced || 0;
    const isOnline = !!stInfo.online;
    if (pill) {
      pill.classList.remove('is-online', 'is-offline', 'is-syncing');
      if (!isOnline) pill.classList.add('is-offline');
      else if (unsynced > 0) pill.classList.add('is-syncing');
      else pill.classList.add('is-online');
    }
    if (!isOnline) {
      revEl.textContent = unsynced > 0 ? ('Офлайн · не синхр.: ' + pluralFiles(unsynced)) : 'Офлайн';
    } else if (unsynced > 0) {
      revEl.textContent = 'Синхр. · осталось ' + pluralFiles(unsynced);
    } else {
      revEl.textContent = 'Онлайн' + (state.lastSyncAt ? ' · ' + state.lastSyncAt : '');
    }
  }
  window.addEventListener('coffee-sync-status', updateSyncPill);
  window.addEventListener('online', updateSyncPill);
  window.addEventListener('offline', updateSyncPill);
  window.addEventListener('beforeunload', (e) => {
    const pend = (window.CoffeeCloudV94 && window.CoffeeCloudV94.getPendingCount) ? window.CoffeeCloudV94.getPendingCount() : 0;
    if (pend > 0) { e.preventDefault(); e.returnValue = ''; }
  });
  function openSyncStatusModal() {
    if (window.CoffeeShared && window.CoffeeShared.openSyncStatusModal) {
      window.CoffeeShared.openSyncStatusModal({
        openModal,
        closeModal,
        state,
        cloudApi: window.CoffeeCloudV94 || window.CoffeeCloudV93,
        pullNow: (force) => cloudLoop && cloudLoop.pullNow && cloudLoop.pullNow(force),
        onAfterSync: () => { updateSyncPill(); render(); },
        showToast
      });
    }
  }
  const _dsp = document.getElementById('hdr-sync-pill');
  if (_dsp) {
    _dsp.onclick = () => { updateSyncPill(); openSyncStatusModal(); };
    _dsp.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); _dsp.click(); } };
  }
  function updateNavAmbientGlow() {
    const dock = document.getElementById('dash-sticky-dock');
    const activeBtn = document.querySelector('#admin-nav button.active');
    if (!dock || !activeBtn || activeBtn.offsetParent === null) return;
    const dr = dock.getBoundingClientRect();
    const br = activeBtn.getBoundingClientRect();
    if (dr.width > 0) {
      const cx = Math.max(4, Math.min(96, ((br.left + br.width / 2 - dr.left) / dr.width) * 100));
      dock.style.setProperty('--lg-dock-ambient-x', cx.toFixed(1) + '%');
    }
  }
  function renderFailedOpsBanner() {
    const host = document.getElementById('content');
    if (!host || !window.CoffeeCloudV94 || !window.CoffeeCloudV94.getFailedOps) return;
    let bar = document.getElementById('failed-ops-banner');
    const failed = window.CoffeeCloudV94.getFailedOps() || [];
    if (!failed.length) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'failed-ops-banner';
      bar.className = 'failed-ops-banner';
      host.parentNode.insertBefore(bar, host);
    }
    bar.innerHTML = '<span>Не отправлено операций: ' + failed.length + ' (' + esc((failed[failed.length - 1] && failed[failed.length - 1].lastError) || 'ошибка сервера') + ')</span><button type="button" class="chip-btn bad" id="btn-retry-failed">Повторить</button>';
    const rbtn = document.getElementById('btn-retry-failed');
    if (rbtn) rbtn.onclick = () => {
      window.CoffeeCloudV94.retryFailedOps();
      showToast('Повторная отправка запущена');
      setTimeout(renderFailedOpsBanner, 600);
    };
  }

  (function syncDashStickyOffset(){
    const apply = () => {
      const tb = document.querySelector('.topbar');
      if (tb) document.documentElement.style.setProperty('--dash-topbar-h', tb.offsetHeight + 'px');
    };
    apply();
    window.addEventListener('resize', () => { apply(); updateNavAmbientGlow(); }, { passive: true });
    requestAnimationFrame(updateNavAmbientGlow);
    renderFailedOpsBanner();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(apply);
  })();
})();
