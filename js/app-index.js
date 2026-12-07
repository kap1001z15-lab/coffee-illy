const LIVE_SNAPSHOT = {"location":"ILLY","plan":2200,"minAvgCheck":35,"planChecks":75,"staff":[],"blocks":[],"tasks":[],"cash":[],"expenses":[],"checklists":[],"incidents":[],"plans":[{"day":"Пн","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Вт","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Ср","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Чт","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Пт","rev":2500,"avg":35,"checks":80,"roster":""},{"day":"Сб","rev":2800,"avg":35,"checks":85,"roster":""},{"day":"Вс","rev":2400,"avg":35,"checks":75,"roster":""}],"goodDeeds":[],"ttk":[],"audits":[],"salesLog":[],"inventory":[],"inventoryMoves":[],"expiryItems":[]};
const STORE_KEY = 'coffee_illy_v90_live_state';
const THEME_KEY = 'coffee_illy_v90_theme';
function formatLocalISO(dt) { const d = (dt && typeof dt.getTime === 'function' && !isNaN(dt.getTime())) ? dt : new Date(); try { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Chisinau', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d); const y = parts.find((p) => p.type === 'year')?.value; const m = parts.find((p) => p.type === 'month')?.value; const day = parts.find((p) => p.type === 'day')?.value; if (y && m && day) return `${y}-${m}-${day}`; } catch (_) {} return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function getTodayISO() { return (window.CoffeeCloudV93 && window.CoffeeCloudV93.localISO ? window.CoffeeCloudV93.localISO() : formatLocalISO(new Date())); }
const TIME_OPTIONS = ['06:00','06:30','07:00','07:30','08:00','08:30','09:00','09:30','10:00','10:23','10:30','10:34','11:00','11:30','12:00','12:30','13:00','14:00','15:00','16:00','17:00','18:00','18:30','19:00','20:00','21:00','21:30','22:00','22:30','23:00','23:30','23:59'];
const PLAN_OPTS = [1500,1800,2000,2200,2500,3000,3500,4000,5000];
const CHECKS_OPTS = [30,40,50,60,70,75,80,90,100,120];
const AVG_OPTS = [25,28,30,32,35,38,40,45,50];
const WO_OPTS = [5,10,15,20,25,30];
const SHIFT_HOURS = ['07:30–22:30','08:00–20:00','08:00–16:00','14:00–22:30','Выходной'];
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
  s.liveProgress = {}; s.staffPresence = {};
  s.auditLog = [{ time: '13:20', actor: 'Система', rev: 1, text: 'Инициализирован релиз v93.0 на реальных данных Coffee_illy.' }];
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
    st.auditLog.unshift({ time: st.simTime || '13:25', actor: actor || 'Система', rev: st.rev, text: desc });
    if (st.auditLog.length > 50) st.auditLog.pop();
  }
  try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch(_) {}
  if (syncCh) try { syncCh.postMessage({ type: 'state', rev: st.rev, ts: Date.now() }); } catch(_) {}
  if (window.CoffeeCloudV93 && desc) window.CoffeeCloudV93.dispatchStateChange(st, actor, desc);
}
function fmtRub(n) { return (Number(n) || 0).toLocaleString('ru-RU') + ' ₽'; }
function esc(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function toMin(hhmm) { const m = String(hhmm || '00:00').match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1])*60 + Number(m[2]) : 0; }
function optList(arr, sel, fn) {
  const v = arr.slice();
  if (sel != null && sel !== '' && !v.some(x => String(x) === String(sel))) v.unshift(sel);
  return v.map(x => `<option value="${esc(x)}" ${String(x)===String(sel)?'selected':''}>${esc(fn ? fn(x) : x)}</option>`).join('');
}
let _tTimer = null;
function showToast(msg) { if (window.CoffeeHaptic) { var _sm = String(msg||''); if (/Неверный|Ошибка|ошибка|⚠|Недоступ|истек/i.test(_sm)) window.CoffeeHaptic.error(); else if (/✓|Сохранено|завершён|активна/i.test(_sm)) window.CoffeeHaptic.success(); } if (/Неверный PIN|PIN_INVALID/i.test(String(msg||''))) { var _pe = document.querySelector('.pin-dots, #ap-in'); if (_pe) { _pe.classList.remove('pin-shake'); void _pe.offsetWidth; _pe.classList.add('pin-shake'); } } 
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(_tTimer); _tTimer = setTimeout(() => el.classList.remove('show'), 2600);
}
function initTheme(btnId) {
  const mql = window.matchMedia('(prefers-color-scheme: dark)');
  let mode = 'auto';
  try { mode = localStorage.getItem(THEME_KEY) || 'auto'; } catch(_) {}
  function sysTheme() {
    try {
      const tgScheme = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.colorScheme;
      if (tgScheme === 'dark' || tgScheme === 'light') return tgScheme;
    } catch (_) {}
    return mql.matches ? 'dark' : 'light';
  }
  function effTheme() { return mode === 'auto' ? sysTheme() : mode; }
  function apply() {
    const eff = effTheme();
    document.documentElement.setAttribute('data-theme', eff);
    const b = document.getElementById(btnId);
    if (b) {
      b.innerHTML = mode === 'auto'
        ? '<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/></svg>'
        : (mode === 'light'
          ? '<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
          : '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>');
      b.title = mode === 'auto' ? ('Тема: Авто (' + (eff === 'dark' ? 'тёмная' : 'светлая') + ' как на устройстве)') : (mode === 'light' ? 'Тема: Светлая' : 'Тема: Тёмная');
    }
  }
  if (mql && typeof mql.addEventListener === 'function') mql.addEventListener('change', () => { if (mode === 'auto') apply(); });
  try {
    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg && typeof tg.onEvent === 'function') tg.onEvent('themeChanged', () => { if (mode === 'auto') apply(); });
  } catch (_) {}
  window.addEventListener('storage', (e) => { if (e.key === THEME_KEY) { mode = e.newValue || 'auto'; apply(); } });
  const b = document.getElementById(btnId);
  if (b) b.onclick = () => {
    mode = mode === 'auto' ? 'light' : (mode === 'light' ? 'dark' : 'auto');
    try { localStorage.setItem(THEME_KEY, mode); } catch(_) {}
    apply();
    if (typeof showToast === 'function') {
      showToast(mode === 'auto' ? '🌓 Тема: Авто (как на устройстве)' : (mode === 'light' ? '☀️ Тема: Светлая' : '🌙 Тема: Тёмная'));
    }
  };
  apply();
}

(function() {
  let state = loadSharedState();
  let tab = 'checklists';
  let authed = null;
  let checkedInAt = '';
  let welcomeBanner = '';
  let autoLoginTried = false;
  let deepLinkApplied = false;
  let pickStaff = '';
  let pinBuf = '';
  let stagesOpen = false;
  let activeBlock = null;
  let stepIdx = 0;
  const STEP_PHOTOS_KEY = 'coffee_illy_step_photos_v1';
  const CASH_DRAFT_KEY = 'coffee_illy_cash_draft_v1';
  function loadStepPhotosDraft() {
    try {
      const raw = localStorage.getItem(STEP_PHOTOS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (parsed && parsed.date === getTodayISO() && parsed.items && typeof parsed.items === 'object') {
        return parsed.items;
      }
      localStorage.removeItem(STEP_PHOTOS_KEY);
    } catch (_) {}
    return {};
  }
  function saveStepPhotosDraft() {
    try {
      const slimItems = {};
      Object.keys(stepPhotos).forEach((k) => {
        const it = stepPhotos[k];
        if (!it || typeof it !== 'object') return;
        slimItems[k] = Object.assign({}, it, { uploading: false });
      });
      localStorage.setItem(STEP_PHOTOS_KEY, JSON.stringify({ date: getTodayISO(), items: slimItems }));
    } catch (_) {
      try {
        const lightItems = {};
        Object.keys(stepPhotos).forEach((k) => {
          const it = stepPhotos[k];
          if (!it || typeof it !== 'object') return;
          lightItems[k] = { url: it.url || '', fileId: it.fileId || '', mediaType: it.mediaType || 'image', clientMediaRef: it.clientMediaRef || '', isIncident: !!it.isIncident, queued: !!it.queued };
        });
        localStorage.setItem(STEP_PHOTOS_KEY, JSON.stringify({ date: getTodayISO(), items: lightItems }));
      } catch (_2) {}
    }
  }
  function createEmptyCashDraft() {
    return { date: getTodayISO(), cash: '', card: '', checks: '', writeoff: '', openCash: '', encashment: '', factCash: '', secondBarista: '', zPhotoUrl: '', zPhotoMediaRef: '', parsedBatch: null };
  }
  function loadCashDraft() {
    try {
      const raw = sessionStorage.getItem(CASH_DRAFT_KEY);
      if (!raw) return createEmptyCashDraft();
      const parsed = JSON.parse(raw);
      if (parsed && parsed.date === getTodayISO()) {
        return Object.assign(createEmptyCashDraft(), parsed);
      }
      sessionStorage.removeItem(CASH_DRAFT_KEY);
    } catch (_) {}
    return createEmptyCashDraft();
  }
  let stepPhotos = loadStepPhotosDraft();
  let cashDraft = loadCashDraft();
  function saveCashDraft() {
    try {
      cashDraft.date = getTodayISO();
      sessionStorage.setItem(CASH_DRAFT_KEY, JSON.stringify(cashDraft));
    } catch (_) {}
  }
  function resetCashDraft() {
    cashDraft = createEmptyCashDraft();
    try { sessionStorage.removeItem(CASH_DRAFT_KEY); } catch (_) {}
  }
  let instOpen = true;
  let confirmFinish = false;
  let finishedBlock = '';
  let baseCat = '';
  let ttkQ = '';

  initTheme('btn-theme');
  let _lastModalFocus = null;
  function hasTopOverlay() {
    return !!document.querySelector('.lg-cam-overlay, .m3-sel-overlay.open, .m3-tp-overlay, .app-confirm-bg.open');
  }
  function getModalFocusables(card) {
    if (!card) return [];
    return Array.from(card.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]):not(.m3-select-native), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      .filter(el => el.offsetParent !== null || el.getClientRects().length > 0);
  }
  function openModal(t, h) {
    const mb = document.getElementById('modal-bg');
    if (mb && !mb.classList.contains('open')) _lastModalFocus = document.activeElement;
    document.getElementById('modal-title').textContent = t;
    document.getElementById('modal-body').innerHTML = h;
    if (mb) mb.classList.add('open');
    setTimeout(() => {
      const card = mb && mb.querySelector('.modal-card');
      const fList = getModalFocusables(card);
      const bodyFirst = fList.find(el => el.id !== 'modal-close') || fList[0];
      if (bodyFirst && typeof bodyFirst.focus === 'function') {
        try { bodyFirst.focus(); } catch (_) {}
      }
    }, 20);
    try { const tgB = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.BackButton; if (tgB) { if (!window._tgBackBtnBound) { window._tgBackBtnBound = true; tgB.onClick(() => { const mb2 = document.getElementById('modal-bg'); if (mb2 && mb2.classList.contains('open')) closeModal(); }); } tgB.show(); } } catch (_) {}
  }
  function closeModal() {
    const mb = document.getElementById('modal-bg');
    if (mb) mb.classList.remove('open');
    if (_lastModalFocus && _lastModalFocus.isConnected && typeof _lastModalFocus.focus === 'function') {
      try { _lastModalFocus.focus(); } catch (_) {}
    }
    _lastModalFocus = null;
    try { const tgB = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.BackButton; if (tgB) tgB.hide(); } catch (_) {}
  }
  function appConfirm(title, message, okLabel, isDanger) {
    return new Promise((resolve) => {
      const prevEl = document.activeElement;
      const bg = document.createElement('div');
      bg.className = 'modal-bg open app-confirm-bg';
      bg.style.zIndex = '9999';
      bg.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" style="max-width:400px;">
        <div class="card-head" style="margin-bottom:8px;"><h3 class="card-title">${esc(title || 'Подтвердите действие')}</h3><button type="button" class="chip-btn" data-cf="0" aria-label="Закрыть окно">✕</button></div>
        <div style="font-size:13.5px;line-height:1.45;color:var(--ink);margin-bottom:16px;">${esc(message || '')}</div>
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="chip-btn" data-cf="0" style="padding:10px 16px;">Отмена</button>
          <button type="button" class="chip-btn ${isDanger ? 'bad' : 'accent'}" data-cf="1" style="padding:10px 18px;font-weight:700;">${esc(okLabel || 'Подтвердить')}</button>
        </div>
      </div>`;
      const finish = (val) => {
        document.removeEventListener('keydown', onKey, true);
        if (bg.parentNode) bg.parentNode.removeChild(bg);
        if (prevEl && prevEl.isConnected && typeof prevEl.focus === 'function') {
          try { prevEl.focus(); } catch (_) {}
        }
        resolve(!!val);
      };
      const onKey = (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
          finish(false);
        }
      };
      document.addEventListener('keydown', onKey, true);
      bg.addEventListener('click', (ev) => { if (ev.target === bg) finish(false); });
      bg.querySelectorAll('[data-cf]').forEach(b => b.onclick = () => finish(b.dataset.cf === '1'));
      document.body.appendChild(bg);
      const okBtn = bg.querySelector('[data-cf="1"]');
      if (okBtn && typeof okBtn.focus === 'function') setTimeout(() => { try { okBtn.focus(); } catch (_) {} }, 10);
    });
  }
  document.getElementById('modal-close').onclick = closeModal;
  document.addEventListener('keydown', (e) => {
    const mb = document.getElementById('modal-bg');
    if (!mb || !mb.classList.contains('open')) return;
    if (hasTopOverlay()) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
    if (e.key === 'Tab') {
      const fList = getModalFocusables(mb.querySelector('.modal-card'));
      if (!fList.length) return;
      const first = fList[0], last = fList[fList.length - 1];
      if (e.shiftKey && (document.activeElement === first || !mb.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  document.getElementById('modal-bg').onclick = (e) => { if (e.target.id === 'modal-bg') closeModal(); };

  function activeStaff() { return state.staff.filter(s=>s.active!==false); }
  function getSt(nm) { return state.staff.find(s=>s.name===nm); }
  function normTaskKey(title) {
    return String(title || '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, ' ')
      .replace(/\bфото\b/gi, ' ')
      .replace(/[+\-—·•:().,!?\d]+/g, ' ')
      .replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function blockTasks(nm) {
    const raw = (state.tasks || []).filter(t => t && t.block === nm && t.active !== false);
    const seen = new Map();
    const out = [];
    raw.forEach((t) => {
      const k = normTaskKey(t.title);
      if (!k || !seen.has(k)) {
        seen.set(k, out.length);
        out.push(t);
      } else {
        const idx0 = seen.get(k);
        const prev = out[idx0];
        if ((t.photo && !prev.photo) || (String(t.instruction||'').length > String(prev.instruction||'').length + 30 && t.photo === prev.photo)) {
          out[idx0] = t;
        }
      }
    });
    return out;
  }
  function normBlkName(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); }
  function findDoneToday(blk) {
    const target = normBlkName(blk);
    if (!target) return null;
    const todayLocal = getTodayISO();
    const todaySrv = String(state.serverDate || '').slice(0, 10);
    const match = (state.checklists || []).find((c) => {
      if (!c) return false;
      const cd = String(c.date || '').slice(0, 10);
      if (cd !== todayLocal && (!todaySrv || cd !== todaySrv)) return false;
      return normBlkName(c.block) === target;
    });
    if (match) return match;
    if (state.shiftCompletedBlocksToday && typeof state.shiftCompletedBlocksToday === 'object') {
      const keys = Object.keys(state.shiftCompletedBlocksToday);
      for (let i = 0; i < keys.length; i++) {
        if (normBlkName(keys[i]) === target) {
          const rec = state.shiftCompletedBlocksToday[keys[i]];
          if (rec && (!rec.date || rec.date === todayLocal || rec.date === todaySrv)) return rec;
        }
      }
    }
    return null;
  }
  function isDoneToday(blk) { return !!findDoneToday(blk); }
  function isBlockScheduledForBarista(b) {
    if (!b || b.active === false) return false;
    const assignee = String(b.assignee || '').trim().toLowerCase();
    if (assignee && authed && String(authed).trim().toLowerCase() !== assignee && !String(authed).trim().toLowerCase().includes(assignee) && !assignee.includes(String(authed).trim().toLowerCase())) {
      return false;
    }
    const st = String(b.scheduleType || 'daily').trim().toLowerCase();
    if (st === 'weekly' && Array.isArray(b.scheduleDays) && b.scheduleDays.length) {
      const wd = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][new Date().getDay()];
      if (!b.scheduleDays.includes(wd)) return false;
    }
    if (st === 'date' && b.scheduleDate) {
      if (String(b.scheduleDate).slice(0, 10) !== getTodayISO()) return false;
    }
    return true;
  }
  function getBlkSt(b) {
    if (!b || b.active === false) return { code:'off', label:'Отключён', cls:'', open:false };
    if (!isBlockScheduledForBarista(b)) {
      const assignee = String(b.assignee || '').trim().toLowerCase();
      const me = String(authed || '').trim().toLowerCase();
      const wrongUser = !!(assignee && me && me !== assignee && !me.includes(assignee) && !assignee.includes(me));
      const lbl = wrongUser
        ? ('Назначен: ' + b.assignee)
        : (b.scheduleType === 'date' && b.scheduleDate ? ('На дату ' + b.scheduleDate) : 'Не по графику сегодня');
      return { open: false, code: 'sched', cls: '', label: lbl };
    }
    const doneRec = authed ? findDoneToday(b.name) : null;
    if (doneRec) {
      const meta = [doneRec.time, doneRec.who].filter(Boolean).join(' · ');
      return { code:'done', label: (doneRec.isLate ? 'Выполнено с опозд.' : 'Выполнено') + (meta ? ' (' + meta + ')' : ''), cls: doneRec.isLate ? 'warn' : 'good', open:false };
    }
    if (state.extensions[b.name] && state.extensions[b.name].forceOpen) return { code:'open', label:'Открыт админом', cls:'good', open:true };
    const now = toMin(window.CoffeeCloudV94 ? window.CoffeeCloudV94.localHHMM() : (state.simTime || '13:25'));
    if (now < toMin(b.openTime)) return { code:'soon', label:'С ' + b.openTime, cls:'', open:false };
    if (now > toMin(b.deadline)) return { code:'closed', label:'Закрыт', cls:'bad', open:false };
    return { code:'open', label:'До ' + b.deadline, cls:'accent', open:true };
  }
  function ensureBlk() {
    const nc = state.blocks.filter(b=>!b.isCash && b.active!==false);
    if (activeBlock) { const c = nc.find(b=>b.name===activeBlock); if (c && getBlkSt(c).open) return c; }
    const f = nc.find(b=>getBlkSt(b).open); activeBlock = f ? f.name : null; stepIdx = 0; return f || null;
  }

  function applyDeepLinkIfNeeded() {
    if (deepLinkApplied || !window.CoffeeCloudV93) return;
    const dlBlock = window.CoffeeCloudV93.getDeepLinkBlock();
    if (!dlBlock) { deepLinkApplied = true; return; }
    const found = state.blocks.find(b => b.name.toLowerCase() === dlBlock.toLowerCase() || b.name.toLowerCase().includes(dlBlock.toLowerCase()));
    if (found) {
      tab = 'checklists';
      activeBlock = found.name;
      stepIdx = 0;
      deepLinkApplied = true;
      showToast('📋 Открыт чек-лист «' + found.name + '»');
    }
  }

  function completeStaffSignIn(staffName, checkTime, greetingText, tgIdVal) {
    authed = staffName;
    checkedInAt = checkTime || (window.CoffeeCloudV93 ? window.CoffeeCloudV93.localHHMM() : '08:00');
    welcomeBanner = 'Добро пожаловать, ' + staffName + ' · на работе с ' + checkedInAt;
    state.staffPresence = state.staffPresence || {};
    state.staffPresence[staffName] = { staffName: staffName, status: 'on_shift', checkedInAt: checkedInAt, date: getTodayISO(), tgId: tgIdVal || '' };
    applyDeepLinkIfNeeded();
    saveSharedState(state, staffName, 'Отмечен на работе (' + checkedInAt + ')');
    showToast('🟢 ' + welcomeBanner);
    if (window.CoffeeCameraV94) { window.CoffeeCameraV94.prewarm({ keepAlive: true }); }
    render();
  }

  async function runAutoLogin() {
    if (authed || !window.CoffeeCloudV93) return;
    autoLoginTried = true;
    const res = await window.CoffeeCloudV93.autoLoginEmployee(state);
    if (res && res.ok && res.staffName && (!res.role || res.role === 'staff')) {
      completeStaffSignIn(res.staffName, res.checkedInAt, res.welcomeMessage, res.tgId);
    }
  }

  let loginPending = false;
  let activePhotoUploads = 0;
  function pluralFiles(n) {
    const a = Math.abs(Number(n) || 0) % 100;
    const b = a % 10;
    if (a >= 11 && a <= 19) return n + ' файлов';
    if (b === 1) return n + ' файл';
    if (b >= 2 && b <= 4) return n + ' файла';
    return n + ' файлов';
  }
  function updateSyncPill() {
    const pill = document.getElementById('hdr-sync-pill');
    const revEl = document.getElementById('hdr-rev');
    if (!revEl) return;
    const stInfo = (window.CoffeeCloudV94 && window.CoffeeCloudV94.getSyncStatus)
      ? window.CoffeeCloudV94.getSyncStatus(state)
      : { online: (navigator.onLine !== false && state.liveConnected !== false), pendingCount: (state.pendingSyncCount || 0), failedCount: 0, totalUnsynced: (state.pendingSyncCount || 0) };
    const unsynced = (stInfo.totalUnsynced || 0) + (activePhotoUploads || 0);
    const isOnline = !!stInfo.online;
    if (pill) {
      pill.classList.remove('is-online', 'is-offline', 'is-syncing');
      if (!isOnline) pill.classList.add('is-offline');
      else if (unsynced > 0) pill.classList.add('is-syncing');
      else pill.classList.add('is-online');
    }
    const narrow = typeof window !== 'undefined' && window.innerWidth <= 440;
    if (!isOnline) {
      revEl.textContent = unsynced > 0 ? (narrow ? ('Офлайн (' + unsynced + ')') : ('Офлайн · не синхр.: ' + pluralFiles(unsynced))) : 'Офлайн';
    } else if (unsynced > 0) {
      revEl.textContent = narrow ? ('Синхр. (' + unsynced + ')') : ('Синхр. · осталось ' + pluralFiles(unsynced));
    } else {
      revEl.textContent = 'Онлайн';
    }
  }
  window.addEventListener('coffee-sync-status', updateSyncPill);
  window.addEventListener('online', updateSyncPill);
  window.addEventListener('offline', updateSyncPill);
  window.addEventListener('beforeunload', (e) => {
    const pend = (window.CoffeeCloudV94 && window.CoffeeCloudV94.getPendingCount) ? window.CoffeeCloudV94.getPendingCount() : 0;
    if (activePhotoUploads > 0 || pend > 0) { e.preventDefault(); e.returnValue = ''; }
  });
  function formatAuthError(res) {
    const raw = String((res && res.error) || '');
    if (res && res.offline) return 'Сервер недоступен — вход невозможен без интернета';
    if (/RATE_LIMIT/i.test(raw)) return 'Слишком много неверных попыток. Подождите немного';
    if (/DISABLED|INACTIVE|отключ/i.test(raw)) return 'Сотрудник отключён';
    if (/PIN_CHANGE_REQUIRED/i.test(raw)) return 'Требуется смена PIN-кода';
    if (/EXPIRED|INVALID_SESSION|AUTH_REQUIRED/i.test(raw)) return 'Сессия истекла — войдите заново';
    if (/PIN_INVALID|Неверный PIN/i.test(raw)) return 'Неверный PIN';
    return raw || 'Ошибка серверной авторизации';
  }

  async function tryLogin() {
    if (loginPending) return;
    const st = getSt(pickStaff);
    if (!st || st.active === false) { showToast('Сотрудник отключён'); pinBuf = ''; render(); return; }
    if (!/^\d{4,12}$/.test(pinBuf)) { showToast('Введите PIN (от 4 цифр)'); return; }
    if (!window.CoffeeCloudV93 || typeof window.CoffeeCloudV93.authLogin !== 'function') {
      showToast('Сервер авторизации недоступен'); pinBuf = ''; render(); return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast('Нет интернета — локальный вход отключён из соображений безопасности'); pinBuf = ''; render(); return;
    }
    const _tgu = window.CoffeeCloudV93.getTelegramUser ? window.CoffeeCloudV93.getTelegramUser() : null;
    const liveTg = _tgu ? _tgu.id : '';
    if (liveTg && st.tgId && st.tgId.replace(/^TG-/i,'') !== liveTg.replace(/^TG-/i,'')) {
      showToast('⛔ Профиль привязан к другому Telegram ID'); pinBuf = ''; render(); return;
    }
    const enteredPin = pinBuf;
    pinBuf = '';
    loginPending = true;
    render();
    try {
      const res = await window.CoffeeCloudV93.authLogin('staff', {
        name: st.name, pin: enteredPin, tgId: liveTg || st.tgId || '', initData: (_tgu && _tgu.initData) || ''
      });
      const srvRole = String((res && res.role) || '').toLowerCase();
      const srvName = String((res && (res.staffName || res.userName)) || st.name).trim();
      const roleValid = !srvRole || srvRole === 'staff' || srvRole === 'admin';
      const nameValid = srvName.toLowerCase() === st.name.toLowerCase();
      if (!res || res.ok !== true || !res.sessionToken || !roleValid || !nameValid) {
        showToast(formatAuthError(res));
        return;
      }
      const srvTime = (res.checkedInAt) || window.CoffeeCloudV93.localHHMM();
      const srvMsg = res.welcomeMessage || '';
      if (liveTg && !st.tgId) {
        st.tgId = liveTg;
        saveSharedState(state, st.name, 'Привязан Telegram ID ' + liveTg + ' при входе');
      }
      completeStaffSignIn(st.name, srvTime, srvMsg, liveTg || st.tgId || '');
      if (res.pinChangeRequired) {
        showToast('Требуется сменить временный PIN-код');
      }
    } finally {
      loginPending = false;
      render();
    }
  }

  
  function updateBnavAmbientGlow() {
    const nav = document.querySelector('.bnav');
    const activeBtn = document.querySelector('.bnav button.active');
    if (nav && activeBtn) {
      const nr = nav.getBoundingClientRect();
      const br = activeBtn.getBoundingClientRect();
      if (nr.width > 0) {
        const cx = Math.max(8, Math.min(92, ((br.left + br.width / 2 - nr.left) / nr.width) * 100));
        nav.style.setProperty('--lg-bnav-ambient-x', cx.toFixed(1) + '%');
      }
    }
  }
  function renderTerminalFailedOpsBanner() {
    const shell = document.querySelector('.shell');
    if (!shell || !window.CoffeeCloudV94 || !window.CoffeeCloudV94.getFailedOps) return;
    let bar = document.getElementById('term-failed-ops-banner');
    const failed = window.CoffeeCloudV94.getFailedOps() || [];
    if (!failed.length) {
      if (bar) bar.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'term-failed-ops-banner';
      bar.className = 'failed-ops-banner';
      shell.insertBefore(bar, shell.firstChild);
    }
    bar.innerHTML = '<span>Не отправлено: ' + failed.length + '</span><button type="button" class="chip-btn bad" id="term-retry-failed">Повторить</button>';
    const rbtn = document.getElementById('term-retry-failed');
    if (rbtn) rbtn.onclick = () => {
      window.CoffeeCloudV94.retryFailedOps();
      showToast('Повторная отправка запущена');
      setTimeout(renderTerminalFailedOpsBanner, 600);
    };
  }

function render() {
  requestAnimationFrame(updateBnavAmbientGlow);
  renderTerminalFailedOpsBanner();
    if (!state.location || state.location === 'Кофейня №1') state.location = 'ILLY';
    document.getElementById('hdr-loc').textContent = state.location;
    updateSyncPill();
    const _hc = document.getElementById('hdr-clock'); if (_hc) _hc.textContent = (window.CoffeeCloudV93 ? window.CoffeeCloudV93.localHHMM() : (state.simTime || '13:25'));
    const body = document.getElementById('body'), nav = document.getElementById('bnav'), uc = document.getElementById('user-ctl');

    if (!authed) {
      nav.style.display = 'none'; uc.innerHTML = '';
      const tgu = window.CoffeeCloudV93 ? window.CoffeeCloudV93.getTelegramUser() : null;
      const liveTg = tgu ? tgu.id : '';
      const bound = liveTg ? activeStaff().find(s=>s.tgId && s.tgId.replace(/^TG-/i,'')===liveTg.replace(/^TG-/i,'')) : null;
      const names = activeStaff().map(s=>s.name);
      if (bound) pickStaff = bound.name;
      else if (!names.includes(pickStaff)) pickStaff = names[0]||'Соня';
      const cur = getSt(pickStaff);
      body.innerHTML = `
        <div class="step-card">
          <div class="step-counter"><span>Вход</span><span>${liveTg?'Telegram':''}</span></div>
          <h2 class="step-title">${bound?'Привет, '+esc(bound.name):'Вход в смену'}</h2>
          <div class="field"><label>Сотрудник</label><select id="st-sel" ${bound?'disabled':''}>${optList(names, pickStaff)}</select></div>
          <div class="pin-dots">${Array.from({length: Math.max(4, pinBuf.length)}, (_, i) => `<span class="pin-dot ${pinBuf.length>i?'filled':''}"></span>`).join('')}</div>
          <div style="text-align:center;font-size:12px;color:var(--muted);margin-bottom:8px;">${loginPending ? 'Проверка PIN на сервере...' : 'Введите PIN и нажмите ✓'}</div>
          <div class="pin-pad">${['1','2','3','4','5','6','7','8','9','⌫','0','✓'].map(k=>`<button class="pin-key" data-k="${k}" ${loginPending?'disabled':''}>${k}</button>`).join('')}</div>
        </div>`;
      const ss = document.getElementById('st-sel'); if (ss) ss.onchange = e => { pickStaff = e.target.value; pinBuf=''; render(); };
      body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
        if (loginPending) return;
        const k = b.dataset.k;
        if (k==='⌫') { pinBuf = pinBuf.slice(0,-1); render(); return; }
        if (k==='✓') { tryLogin(); return; }
        if (pinBuf.length < 12) { pinBuf += k; render(); }
      });
      return;
    }

    nav.style.display = 'grid';
    document.querySelectorAll('#bnav button').forEach(b=>b.classList.toggle('active', b.dataset.t===tab));
    const _npOn = !(state.myNotifPrefs && state.myNotifPrefs.enabled === false);
    const doLogoutShift = async () => {
      if (!(await appConfirm('Завершить смену?', 'Выйти из аккаунта «' + (authed || 'Бариста') + '» и отметить завершение смены?', 'Выйти', false))) return;
      const prevName = authed;
      if (window.CoffeeCameraV94) window.CoffeeCameraV94.stop();
      if (window.CoffeeCloudV93) {
        try { await window.CoffeeCloudV93.checkOutStaff(prevName); } catch (_) {}
        if (window.CoffeeCloudV93.authLogout) await window.CoffeeCloudV93.authLogout('staff');
        if (window.CoffeeCloudV93.scrubSensitiveState) {
          state = window.CoffeeCloudV93.scrubSensitiveState(state);
          try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) {}
        }
      }
      if (state.staffPresence && state.staffPresence[prevName]) state.staffPresence[prevName].status = 'off_shift';
      stepPhotos = {}; saveStepPhotosDraft(); resetCashDraft();
      authed = null; checkedInAt = ''; welcomeBanner = ''; pinBuf = ''; closeModal(); render();
    };
    uc.innerHTML = `<span class="badge good uc-shift"><span class="shift-dot"></span> <span class="hide-xs">На работе · </span>${esc(checkedInAt||state.simTime||'08:00')}</span><button class="chip-btn uc-notif" id="b-notif" aria-label="Настройки уведомлений" title="Настройки уведомлений Telegram">${_npOn ? '🔔' : '🔕'}</button><button class="chip-btn uc-pin" id="b-pin" title="Профиль, тема, PIN и выход">${esc(authed)} ▾</button>`;
    const _bnBtn = document.getElementById('b-notif');
    if (_bnBtn) _bnBtn.onclick = () => {
      const s = getSt(authed) || { name: authed, tgId: '' };
      const g = state.globalNotifPrefs || {};
      const mp = Object.assign({
        enabled: true,
        preStart: !!g.preStart,
        onOpen: g.onOpen !== false,
        preDeadline: g.preDeadline !== false,
        overdue: g.overdue !== false,
        quietEnd: g.quietEnd || '07:30',
        quietStart: g.quietStart || '23:30',
        cooldownMin: (g.cooldownMin !== undefined ? Number(g.cooldownMin) : 30)
      }, state.myNotifPrefs || {});
      openModal('🔔 Уведомления (' + s.name + ')', `
        <div class="card-soft" style="margin-bottom:10px;font-size:12.5px;">
          Telegram ID: <b>${esc(s.tgId || 'Не привязан')}</b><br>
          <span style="color:var(--muted);">Одновременные чек-листы автоматически склеиваются в одно сообщение, а пройденные блоки больше не беспокоят.</span>
        </div>
        <label class="chip-btn" style="width:100%;justify-content:flex-start;cursor:pointer;margin-bottom:8px;padding:10px 12px;">
          <input type="checkbox" id="tn-en" ${mp.enabled!==false?'checked':''} style="width:auto;margin-right:8px;"><b>Получать уведомления в Telegram</b>
        </label>
        <div class="stack" style="gap:6px;margin-bottom:10px;">
          <label class="chip-btn" style="width:100%;justify-content:flex-start;cursor:pointer;"><input type="checkbox" id="tn-open" ${mp.onOpen!==false?'checked':''} style="width:auto;margin-right:8px;">При открытии чек-листов</label>
          <label class="chip-btn" style="width:100%;justify-content:flex-start;cursor:pointer;"><input type="checkbox" id="tn-dead" ${mp.preDeadline!==false?'checked':''} style="width:auto;margin-right:8px;">За 15 мин до дедлайна</label>
          <label class="chip-btn" style="width:100%;justify-content:flex-start;cursor:pointer;"><input type="checkbox" id="tn-over" ${mp.overdue!==false?'checked':''} style="width:auto;margin-right:8px;">При просрочке (если не сдан)</label>
          <label class="chip-btn" style="width:100%;justify-content:flex-start;cursor:pointer;"><input type="checkbox" id="tn-pre" ${mp.preStart===true?'checked':''} style="width:auto;margin-right:8px;">За 15 мин до старта окна</label>
        </div>
        <div class="grid-2" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
          <div class="field" style="margin-bottom:0;"><label>Не беспокоить до</label><input id="tn-qe" class="ios-tp-input" type="text" inputmode="numeric" maxlength="5" data-time-picker="1" value="${esc(mp.quietEnd || '07:30')}"></div>
          <div class="field" style="margin-bottom:0;"><label>Не беспокоить после</label><input id="tn-qs" class="ios-tp-input" type="text" inputmode="numeric" maxlength="5" data-time-picker="1" value="${esc(mp.quietStart || '23:30')}"></div>
        </div>
        <div class="field"><label>Антиспам-пауза (несрочные сообщения)</label>
          <select id="tn-cool">
            <option value="0" ${Number(mp.cooldownMin)===0?'selected':''}>Без паузы</option>
            <option value="15" ${Number(mp.cooldownMin)===15?'selected':''}>Не чаще раза в 15 мин</option>
            <option value="30" ${Number(mp.cooldownMin)===30?'selected':''}>Не чаще раза в 30 мин (рекомендуется)</option>
            <option value="60" ${Number(mp.cooldownMin)===60?'selected':''}>Не чаще раза в 60 мин</option>
          </select>
        </div>
        <button class="btn-lg primary" id="tn-save">Сохранить настройки</button>
      `);
      document.getElementById('tn-save').onclick = async () => {
        const btn = document.getElementById('tn-save');
        const _ft = (v) => (window.CoffeeTimePicker && window.CoffeeTimePicker.formatTimeInput ? window.CoffeeTimePicker.formatTimeInput(v) : String(v || '').trim());
        const payload = {
          staffName: s.name,
          enabled: !!(document.getElementById('tn-en') && document.getElementById('tn-en').checked),
          onOpen: !!(document.getElementById('tn-open') && document.getElementById('tn-open').checked),
          preDeadline: !!(document.getElementById('tn-dead') && document.getElementById('tn-dead').checked),
          overdue: !!(document.getElementById('tn-over') && document.getElementById('tn-over').checked),
          preStart: !!(document.getElementById('tn-pre') && document.getElementById('tn-pre').checked),
          quietEnd: _ft((document.getElementById('tn-qe') && document.getElementById('tn-qe').value) || '07:30'),
          quietStart: _ft((document.getElementById('tn-qs') && document.getElementById('tn-qs').value) || '23:30'),
          cooldownMin: Number((document.getElementById('tn-cool') && document.getElementById('tn-cool').value) || 30)
        };
        if (!window.CoffeeCloudV93 || !window.CoffeeCloudV93.saveStaffNotifPrefs) {
          showToast('Сервер недоступен'); return;
        }
        btn.disabled = true; btn.textContent = 'Сохранение...';
        try {
          const res = await window.CoffeeCloudV93.saveStaffNotifPrefs(payload);
          if (res && res.ok) {
            state.myNotifPrefs = Object.assign({}, payload, res.prefs || {});
            closeModal();
            showToast('✓ Настройки уведомлений сохранены');
            render();
          } else {
            showToast('Ошибка: ' + ((res && res.error) || 'повторите позже'));
            btn.disabled = false; btn.textContent = 'Сохранить настройки';
          }
        } catch (_) {
          showToast('Ошибка сети при сохранении');
          btn.disabled = false; btn.textContent = 'Сохранить настройки';
        }
      };
    };
    document.getElementById('b-pin').onclick = () => {
      const s = getSt(authed) || { name: authed, tgId: '' };
      openModal('Сменить мой PIN (' + s.name + ')', `
        <div class="card-soft" style="margin-bottom:10px;font-size:12.5px;">Telegram ID: <b>${esc(s.tgId||'Не привязан')}</b></div>
        <div class="field"><label>Текущий PIN</label><input id="po" type="password" inputmode="numeric" autocomplete="current-password" enterkeyhint="next"></div>
        <div class="field"><label>Новый PIN (4–12 цифр)</label><input id="pn" type="password" inputmode="numeric" autocomplete="new-password" enterkeyhint="next"></div>
        <div class="field"><label>Повторите новый PIN</label><input id="pn2" type="password" inputmode="numeric" autocomplete="new-password" enterkeyhint="done"></div>
        <button class="btn-lg primary" id="ps">Сохранить PIN на сервере</button>
        <div style="display:flex;gap:8px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border);flex-wrap:wrap;">
          <button type="button" class="chip-btn bad" id="b-out" style="flex:1;justify-content:center;padding:10px;">🚪 Выйти из смены</button>
        </div>
      `);
      const _bo = document.getElementById('b-out');
      if (_bo) _bo.onclick = doLogoutShift;
      document.getElementById('ps').onclick = async () => {
        const btn = document.getElementById('ps');
        const o = document.getElementById('po').value.trim();
        const n = document.getElementById('pn').value.trim();
        const n2 = document.getElementById('pn2').value.trim();
        if (!/^\d{4,12}$/.test(o)) { showToast('Введите текущий PIN (от 4 цифр)'); return; }
        if (!/^\d{4,12}$/.test(n) || /^(\d)\1{3,}$/.test(n)) { showToast('Новый PIN: 4–12 цифр, не из одинаковых цифр'); return; }
        if (n !== n2) { showToast('Новый PIN и повтор не совпадают'); return; }
        if (o === n) { showToast('Новый PIN должен отличаться от текущего'); return; }
        if (!window.CoffeeCloudV93 || !window.CoffeeCloudV93.changeStaffPin) {
          showToast('Сервер недоступен'); return;
        }
        btn.disabled = true; btn.textContent = 'Сохранение...';
        try {
          const res = await window.CoffeeCloudV93.changeStaffPin({ staffName: s.name, oldPin: o, newPin: n });
          if (res && res.ok === true) {
            closeModal();
            authed = null; checkedInAt = ''; welcomeBanner = ''; pinBuf = '';
            showToast('PIN обновлён на сервере. Войдите заново с новым PIN.');
            render();
          } else {
            showToast(formatAuthError(res));
            btn.disabled = false; btn.textContent = 'Сохранить PIN на сервере';
          }
        } catch (err) {
          showToast('Ошибка связи с сервером');
          btn.disabled = false; btn.textContent = 'Сохранить PIN на сервере';
        }
      };
    };

    if (tab === 'checklists') {
      const welcomeHtml = welcomeBanner ? `<div class="card-soft" id="welcome-card" style="margin-bottom:4px;border:1px solid var(--good);display:flex;justify-content:space-between;align-items:center;gap:10px;"><div style="font-size:13px;"><b>👋 ${esc(welcomeBanner)}</b></div><button class="chip-btn" id="w-close" style="padding:3px 8px;">✕</button></div>` : '';
      const nc = state.blocks.filter(b=>!b.isCash && b.active!==false);
      const doneCnt = nc.filter(b=>isDoneToday(b.name, authed)).length;
      const curBlk = finishedBlock ? null : ensureBlk();

      // Screenshot 1: Таймлайн + clean ▾ chevron
      let h = `<button class="chip-btn" id="tg-st" style="width:100%;justify-content:space-between;padding:11px 16px;"><span>Таймлайн (${doneCnt}/${nc.length})</span><span style="font-size:14px;">${stagesOpen?'▴':'▾'}</span></button>`;
      if (stagesOpen) {
        h += `<div class="stack">` + nc.map(b => {
          const st = getBlkSt(b);
          return `<div class="card-soft" style="display:flex;justify-content:space-between;align-items:center;"><div><b>${esc(b.name)}</b> <span style="font-size:12px;color:var(--muted);">(${blockTasks(b.name).length})</span><div style="font-size:11.5px;color:var(--muted);">${b.openTime}–${b.deadline} · ${st.label}</div></div>${st.open?`<button class="chip-btn accent" data-pk="${esc(b.name)}">Открыть</button>`:`<span class="badge ${st.cls}">${st.code==='done'?'✓':'🔒'}</span>`}</div>`;
        }).join('') + `</div>`;
      }

      if (finishedBlock) {
        // Explicit completion screen — NEVER auto-jumps to next checklist!
        const nextOpen = nc.find(b => getBlkSt(b).open);
        h += `<div class="step-card" style="text-align:center;padding:28px 18px;">
          <div style="font-size:36px;">✅</div>
          <h3 class="step-title">Чек-лист «${esc(finishedBlock)}» завершён</h3>
          <div style="font-size:13px;color:var(--muted);">Данные и медиа синхронизированы с Google Таблицей.</div>
          <button class="btn-lg primary" id="fin-timeline">Открыть таймлайн</button>
          ${nextOpen ? `<button class="btn-lg soft" id="fin-next">Перейти к «${esc(nextOpen.name)}»</button>` : ''}
        </div>`;
      } else if (!curBlk) {
        h += `<div class="step-card" style="text-align:center;padding:28px 18px;"><div style="font-size:30px;">☕</div><div class="step-title">Нет активных чек-листов</div></div>`;
      } else {
        const tasks = blockTasks(curBlk.name);
        if (confirmFinish) {
          // Screenshots 4 & 5: Dedicated confirmation step before finishing checklist
          const mediaCount = tasks.filter(tk => !!stepPhotos[curBlk.name+':'+tk.id]).length;
          h += `<div class="step-card" style="text-align:center;padding:24px 18px;">
            <div class="step-counter"><span>${esc(curBlk.name)}</span><span>Финал</span></div>
            <div class="pbar good"><div style="width:100%"></div></div>
            <h3 class="step-title" style="margin-top:6px;">Вы уверены, что хотите завершить чек-лист?</h3>
            <div style="font-size:13px;color:var(--muted);">Пройдено пунктов: <b>${tasks.length}</b> · Фото/видео: <b>${mediaCount}</b></div>
            <button class="btn-lg primary" id="b-confirm-yes">✓ Да, завершить</button>
            <button class="btn-lg soft" id="b-confirm-back">← Вернуться к пункту</button>
          </div>`;
        } else {
          const idx = Math.min(stepIdx, Math.max(0, tasks.length-1));
          const task = tasks[idx];
          if (!task) h += `<div class="step-card"><div class="step-title">${esc(curBlk.name)}</div><div>Нет задач</div></div>`;
          else {
            const needPh = !!(task.photo || state.photoAll), pk = curBlk.name+':'+task.id, mediaObj = stepPhotos[pk], hasPh = !!mediaObj;
            let mediaPreviewHtml = '';
            const safeMediaUrl = (u) => {
              const s = String(u || '').trim();
              if (/^(?:data:(?:image\/(?:jpeg|png|webp|gif|svg\+xml)|video\/(?:mp4|webm|quicktime));base64,|blob:|https:\/\/)/i.test(s)) return s;
              return '';
            };
            const safePreview = (hasPh && typeof mediaObj === 'object' && mediaObj.preview) ? safeMediaUrl(mediaObj.preview) : '';
            if (safePreview) {
              if (mediaObj.mediaType === 'video') {
                mediaPreviewHtml = `<video src="${esc(safePreview)}" controls playsinline style="width:100%;max-height:200px;border-radius:14px;background:#000"></video>`;
              } else {
                mediaPreviewHtml = `<img src="${esc(safePreview)}" alt="Фото шага" style="width:100%;max-height:190px;object-fit:cover;border-radius:14px">`;
              }
            }
            // Screenshots 1 & 2: Description shown by default + centered ▾/▴ toggle button on screen
            const stepDotsHtml = tasks.length > 1
              ? `<div class="step-dots-nav" aria-label="Шаги чек-листа">${tasks.map((tk, si) => {
                  const hasMedia = !!stepPhotos[curBlk.name + ':' + tk.id];
                  const cls = si === idx ? 'active' : (hasMedia ? 'done' : '');
                  return `<button type="button" class="step-dot-btn ${cls}" data-jump-step="${si}" title="${esc(tk.title)}">${si + 1}</button>`;
                }).join('')}</div>`
              : '';
            h += `<div class="step-card">
              <div class="step-counter"><span>${esc(curBlk.name)}</span><span>Шаг ${idx+1} из ${tasks.length}</span></div>
              <div class="pbar"><div style="width:${Math.round(((idx+1)/tasks.length)*100)}%"></div></div>
              ${stepDotsHtml}
              <h3 class="step-title">${esc(task.title)}</h3>
              <div class="inst-toggle-wrap"><button type="button" class="inst-toggle-btn" id="b-inst" aria-label="Инструкция">${instOpen?'▴':'▾'}</button></div>
              ${instOpen?`<div class="step-inst">${esc(String(task.instruction||'').trim()||'Выполнить по стандарту Coffee Illy.')}</div>`:''}
              ${needPh?`<div class="photo-box ${hasPh?'done':''} ${mediaPreviewHtml?'has-media':''}" style="display:flex;flex-direction:column;gap:8px;align-items:center">${hasPh?(
                mediaPreviewHtml
                  ? '<div class="photo-preview-frame">' + mediaPreviewHtml +
                      '<div class="photo-overlay-bar">' +
                        '<span class="photo-status-pill">'+(mediaObj.uploading?'Загрузка…':(mediaObj.url?(mediaObj.mediaType==='video'?'✓ Видео сохранено':'✓ Фото сохранено'):'✓ Снято (в очереди)'))+'</span>' +
                        '<button class="photo-retake-btn" id="b-ph"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/></svg> Переснять</button>' +
                      '</div>' +
                    '</div>'
                  : '<div style="display:flex;align-items:center;justify-content:space-between;width:100%;gap:8px;flex-wrap:wrap">' +
                      '<b style="font-size:13px">'+(mediaObj.uploading?'Загрузка на Диск…':'✓ Снято (в очереди)')+'</b>' +
                      '<button class="chip-btn" id="b-ph" style="font-size:12px"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/></svg> Переснять</button>' +
                    '</div>'
              ):'<button class="chip-btn accent" id="b-ph" style="padding:10px 18px;"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/></svg> Фото / Видео (до 15с)</button><div style="font-size:11.5px;color:var(--muted);">Только живая камера · без галереи</div>'}</div>`:''}
              <div class="step-actions-row ${idx > 0 ? 'has-prev' : ''}">
                ${idx > 0 ? `<button type="button" class="btn-lg soft step-prev-btn" id="b-prev" aria-label="Предыдущий шаг" title="Назад к предыдущему шагу">←</button>` : ''}
                <button class="btn-lg primary" id="b-nx" ${needPh && !hasPh?'disabled':''}>${idx===tasks.length-1?'<svg class="ui-ico" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg> Завершить':'<svg class="ui-ico" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg> Далее'}</button>
                <button class="btn-lg danger" id="b-is"><svg class="ui-ico" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/></svg> Проблема</button>
              </div>
            </div>`;
          }
        }
      }
      body.innerHTML = welcomeHtml + h;
      const wc = document.getElementById('w-close'); if (wc) wc.onclick = () => { welcomeBanner = ''; render(); };
      document.getElementById('tg-st').onclick = () => { stagesOpen = !stagesOpen; render(); };
      body.querySelectorAll('[data-pk]').forEach(b=>b.onclick=()=>{ activeBlock=b.dataset.pk; finishedBlock=''; confirmFinish=false; stepIdx=0; instOpen=true; stagesOpen=false; render(); });
      const ft = document.getElementById('fin-timeline'); if (ft) ft.onclick = () => { stagesOpen = true; render(); };
      const fnx = document.getElementById('fin-next'); if (fnx) fnx.onclick = () => {
        const nextOpen = nc.find(b => getBlkSt(b).open);
        if (nextOpen) { activeBlock = nextOpen.name; finishedBlock = ''; confirmFinish = false; stepIdx = 0; instOpen = true; render(); }
      };
      const bi = document.getElementById('b-inst'); if (bi) bi.onclick = () => { instOpen = !instOpen; render(); };
      const bPrev = document.getElementById('b-prev'); if (bPrev && curBlk) bPrev.onclick = () => { if (stepIdx > 0) { stepIdx--; instOpen = true; render(); } };
      body.querySelectorAll('[data-jump-step]').forEach(b => b.onclick = () => { const targetIdx = Number(b.dataset.jumpStep); if (!isNaN(targetIdx) && targetIdx >= 0) { stepIdx = targetIdx; instOpen = true; render(); } });
      const bp = document.getElementById('b-ph'); if (bp && curBlk) {
        const t = blockTasks(curBlk.name)[Math.min(stepIdx, blockTasks(curBlk.name).length-1)];
        bp.onclick = () => {
          const key = curBlk.name + ':' + t.id;
          const isSelfie = /селфи|selfie/i.test(String(t.title || ''));
          if (window.CoffeeCameraV94) {
            window.CoffeeCameraV94.open({
              title: t.title || 'Камера',
              multi: false,
              preferFront: isSelfie,
              onCaptured: async (dataUri, meta) => {
                const mType = (meta && meta.mediaType) || (String(dataUri||'').startsWith('data:video/') ? 'video' : 'image');
                const stepMediaRef = 'st_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
                stepPhotos[key] = { preview: dataUri, dataUri: dataUri, mediaType: mType, clientMediaRef: stepMediaRef, uploading: true, url: '' };
                saveStepPhotosDraft();
                showToast(mType === 'video' ? '☁ Сохранение видео…' : '☁ Сохранение фото…');
                render();
                if (window.CoffeeCloudV94) {
                  activePhotoUploads++;
                  try {
                    const up = await window.CoffeeCloudV94.uploadMediaToDrive({
                    dataUri: dataUri,
                    userName: authed || 'Бариста',
                    block: curBlk.name,
                    taskId: t.id,
                    clientMediaRef: stepMediaRef,
                    kind: mType === 'video' ? 'checklist_video' : 'checklist'
                  });
                    stepPhotos[key] = { preview: dataUri, dataUri: dataUri, mediaType: mType, clientMediaRef: stepMediaRef, uploading: false, url: (up && up.url) || '', fileId: (up && up.fileId) || '', queued: !!(up && up.queued) };
                    saveStepPhotosDraft();
                    showToast(mType === 'video' ? '✓ Видео сохранено' : '✓ Фото сохранено');
                  } catch (upErr) {
                    stepPhotos[key] = { preview: dataUri, dataUri: dataUri, mediaType: mType, clientMediaRef: stepMediaRef, uploading: false, url: '', queued: true };
                    saveStepPhotosDraft();
                    showToast('⚠️ Фото сохранено локально (проверьте интернет)');
                  } finally {
                    activePhotoUploads = Math.max(0, activePhotoUploads - 1);
                  }
                } else {
                  stepPhotos[key] = { preview: dataUri, dataUri: dataUri, mediaType: mType, clientMediaRef: stepMediaRef, uploading: false, url: '' };
                  saveStepPhotosDraft();
                }
                render();
              }
            });
          }
        };
      }
      const bn = document.getElementById('b-nx'); if (bn && curBlk) bn.onclick = () => {
        const tasks = blockTasks(curBlk.name);
        if (stepIdx < tasks.length-1) {
          stepIdx++; instOpen = true;
          state.liveProgress[authed] = { block:curBlk.name, done:stepIdx, total:tasks.length };
          if (window.CoffeeCloudV94 && window.CoffeeCloudV94.sendStepProgress) window.CoffeeCloudV94.sendStepProgress(authed, curBlk.name, stepIdx, tasks.length);
          saveSharedState(state, authed, ''); render();
        } else {
          confirmFinish = true;
          render();
        }
      };
      const bcy = document.getElementById('b-confirm-yes'); if (bcy && curBlk) bcy.onclick = async () => {
        if (bcy.disabled) return;
        bcy.disabled = true;
        const prevTxt = bcy.textContent;
        bcy.textContent = '⏳ Отправка в таблицу...';
        try {
          const tasks = blockTasks(curBlk.name);
          const _blkItems = tasks.map(tk => { const p = stepPhotos[curBlk.name+':'+tk.id]; return { id: tk.id, title: tk.title, photo_url: (p && p.url) || '', clientMediaRef: (p && p.clientMediaRef) || '', isIncident: !!(p && p.isIncident) }; });
          const _blkPhotos = _blkItems.map(x=>x.photo_url).filter(Boolean);
          const _blkProblems = _blkItems.filter(x => x.isIncident).length;
          const _nowHm = window.CoffeeCloudV94 ? window.CoffeeCloudV94.localHHMM() : '13:25';
          const _ext = state.extensions && state.extensions[curBlk.name];
          const _effDead = (_ext && _ext.until) ? _ext.until : curBlk.deadline;
          const _isLate = toMin(_nowHm) > toMin(_effDead);
          const _todayStr = getTodayISO();
          state.checklists.unshift({ items:_blkItems, photos:_blkPhotos, date:_todayStr, time:_nowHm, block:curBlk.name, who:authed, problems:_blkProblems, deadline:_effDead, status:_isLate?'Просрочено':'Выполнено', isLate:_isLate });
          if (!state.shiftCompletedBlocksToday || typeof state.shiftCompletedBlocksToday !== 'object') state.shiftCompletedBlocksToday = {};
          state.shiftCompletedBlocksToday[curBlk.name] = { date:_todayStr, time:_nowHm, who:authed, status:_isLate?'Просрочено':'Выполнено', isLate:_isLate };
          state.liveProgress[authed] = { block:curBlk.name, done:tasks.length, total:tasks.length };
          const finishedName = curBlk.name;
          finishedBlock = finishedName;
          confirmFinish = false;
          stepIdx = 0;
          Object.keys(stepPhotos).forEach(k => { if (k.indexOf(finishedName + ':') === 0) delete stepPhotos[k]; });
          saveStepPhotosDraft();
          saveSharedState(state, authed, 'Сдан чек-лист «' + finishedName + '»');
          let syncedNow = false;
          if (window.CoffeeCloudV94 && window.CoffeeCloudV94.flushOutbox && navigator.onLine !== false) {
            try {
              const fl = await window.CoffeeCloudV94.flushOutbox(true);
              syncedNow = !!(fl && fl.pending === 0);
            } catch (_) {}
          }
          showToast(syncedNow ? ('✓ Чек-лист «' + finishedBlock + '» сохранён в Google Таблице') : ('⏳ Чек-лист «' + finishedBlock + '» сохранён локально — отправится при связи'));
          render();
        } finally {
          if (bcy && bcy.isConnected) { bcy.disabled = false; bcy.textContent = prevTxt; }
        }
      };
      const bcb = document.getElementById('b-confirm-back'); if (bcb) bcb.onclick = () => { confirmFinish = false; render(); };
      const bis = document.getElementById('b-is'); if (bis && curBlk) bis.onclick = () => {
        const tasks = blockTasks(curBlk.name);
        const t = tasks[Math.min(stepIdx, tasks.length - 1)];
        const stepKey = curBlk.name + ':' + t.id;
        const existingPh = stepPhotos[stepKey];
        const hasExistingPhoto = !!(existingPh && (existingPh.url || existingPh.dataUri || existingPh.preview));
        openModal('Проблема: ' + t.title, `
          <div class="field"><label>Срочность</label><select id="ip"><option>Критично</option><option>Терпит</option></select></div>
          <div class="field"><label>Быстрый выбор</label><div id="prob-quick-chips" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
            <button type="button" class="btn-sm" data-quick-prob="Заканчивается молоко">🥛 Заканчивается молоко</button>
            <button type="button" class="btn-sm" data-quick-prob="Проблема с кофемолкой">⚙️ Кофемолка</button>
            <button type="button" class="btn-sm" data-quick-prob="Опаздывает поставка">🚚 Поставка</button>
            <button type="button" class="btn-sm" data-quick-prob="Заканчиваются стаканы/крышки">🥤 Стаканы/крышки</button>
            <button type="button" class="btn-sm" data-quick-prob="Сбой кассы / терминала">💳 Касса</button>
          </div></div>
          <div class="field"><label>Описание проблемы</label><textarea id="it" rows="3" placeholder="Опишите, что случилось..." enterkeyhint="done"></textarea></div>
          <div class="card-soft" style="margin-bottom:12px;text-align:center;border:1px dashed var(--accent);">
            <div id="prob-ph-status" style="font-size:12.5px;color:${hasExistingPhoto?'var(--good)':'var(--muted)'};margin-bottom:8px;">
              ${hasExistingPhoto ? '✓ Фото уже снято для этой задачи' : '📸 Для фиксации проблемы обязательно сделайте фото — после отправки откроется следующая задача'}
            </div>
            <button type="button" class="btn-lg primary" id="prob-cam-send" style="width:100%;"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg> Сделать фото и отправить</button>
          </div>
          ${hasExistingPhoto ? '<button type="button" class="btn-lg" id="is" style="width:100%;background:var(--surface-2);">Отправить с текущим фото →</button>' : ''}
        `);

        function finalizeProblemAndAdvance(photoUrl, dataUri) {
          const priorityVal = (document.getElementById('ip') && document.getElementById('ip').value) || 'Критично';
          const textVal = (document.getElementById('it') && document.getElementById('it').value.trim()) || 'Проблема по чек-листу';
          const resolvedPreview = dataUri || (existingPh && (existingPh.preview || existingPh.dataUri)) || '';
          const resolvedUrl = photoUrl || (existingPh && existingPh.url) || '';
          const resolvedRef = (existingPh && existingPh.clientMediaRef) || '';
          stepPhotos[stepKey] = Object.assign({}, stepPhotos[stepKey] || {}, {
            url: resolvedUrl,
            preview: resolvedPreview,
            dataUri: resolvedPreview,
            clientMediaRef: resolvedRef,
            isIncident: true
          });
          saveStepPhotosDraft();
          state.incidents.unshift({
            id: 'INC-' + Math.floor(100 + Math.random() * 899),
            date: getTodayISO(),
            time: (window.CoffeeCloudV94 ? window.CoffeeCloudV94.localHHMM() : '13:25'),
            block: curBlk.name,
            step: t.title,
            text: textVal,
            priority: priorityVal,
            status: 'Новая проблема',
            who: authed,
            owner: 'Администратор',
            clientMediaRef: resolvedRef,
            photoUrl: resolvedUrl
          });
          if (stepIdx < tasks.length - 1) {
            stepIdx++;
            instOpen = true;
            state.liveProgress[authed] = { block: curBlk.name, done: stepIdx, total: tasks.length };
            if (window.CoffeeCloudV94 && window.CoffeeCloudV94.sendStepProgress) window.CoffeeCloudV94.sendStepProgress(authed, curBlk.name, stepIdx, tasks.length);
          } else {
            confirmFinish = true;
          }
          saveSharedState(state, authed, 'Проблема: ' + t.title);
          closeModal();
          showToast('✓ Проблема с фото отправлена — следующая задача');
          render();
        }

        document.querySelectorAll('#prob-quick-chips [data-quick-prob]').forEach((chip) => {
          chip.onclick = () => {
            const ta = document.getElementById('it');
            if (!ta) return;
            const val = chip.getAttribute('data-quick-prob') || '';
            ta.value = ta.value.trim() ? (ta.value.trim() + '. ' + val) : val;
            ta.focus();
          };
        });
        const camBtn = document.getElementById('prob-cam-send');
        if (camBtn) camBtn.onclick = () => {
          if (!window.CoffeeCameraV94) {
            showToast('Камера недоступна на этом устройстве');
            return;
          }
          window.CoffeeCameraV94.open({
            title: 'Фото проблемы: ' + t.title,
            multi: false,
            onCaptured: (dataUri, meta) => {
              const mType = (meta && meta.mediaType) || 'image';
              const incId = 'INC-' + Math.floor(100 + Math.random() * 899);
              const priorityVal = (document.getElementById('ip') && document.getElementById('ip').value) || 'Критично';
              const textVal = (document.getElementById('it') && document.getElementById('it').value.trim()) || 'Проблема по чек-листу';
              const blkName = curBlk.name;
              const taskTitle = t.title;
              const taskId = t.id;
              const actorName = authed || 'Бариста';

              const incMediaRef = 'inc_' + String(incId);
              stepPhotos[stepKey] = Object.assign({}, stepPhotos[stepKey] || {}, {
                url: '',
                preview: dataUri,
                dataUri: dataUri,
                clientMediaRef: incMediaRef,
                isIncident: true
              });
              saveStepPhotosDraft();
              state.incidents.unshift({
                id: incId,
                date: getTodayISO(),
                time: (window.CoffeeCloudV94 ? window.CoffeeCloudV94.localHHMM() : '13:25'),
                block: blkName,
                step: taskTitle,
                text: textVal,
                priority: priorityVal,
                status: 'Новая проблема',
                who: actorName,
                owner: 'Администратор',
                clientMediaRef: incMediaRef,
                photoUrl: ''
              });
              if (stepIdx < tasks.length - 1) {
                stepIdx++;
                instOpen = true;
                state.liveProgress[authed] = { block: blkName, done: stepIdx, total: tasks.length };
                if (window.CoffeeCloudV94 && window.CoffeeCloudV94.sendStepProgress) window.CoffeeCloudV94.sendStepProgress(authed, blkName, stepIdx, tasks.length);
              } else {
                confirmFinish = true;
              }
              saveSharedState(state, authed, '');
              closeModal();
              showToast('✓ Проблема зафиксирована — следующая задача');
              render();

              (async () => {
                let uploadedUrl = '';
                try {
                  if (window.CoffeeCloudV94 && window.CoffeeCloudV94.uploadMediaToDrive) {
                    const up = await window.CoffeeCloudV94.uploadMediaToDrive({
                      dataUri,
                      userName: actorName,
                      block: blkName,
                      taskId: taskId,
                      clientMediaRef: incMediaRef,
                      kind: mType === 'video' ? 'incident_video' : 'incident'
                    });
                    uploadedUrl = (up && up.url) || '';
                  }
                } catch (_) {}
                if (uploadedUrl) {
                  if (stepPhotos[stepKey]) { stepPhotos[stepKey].url = uploadedUrl; saveStepPhotosDraft(); }
                  const incObj = (state.incidents || []).find(x => x.id === incId);
                  if (incObj) incObj.photoUrl = uploadedUrl;
                }
                if (window.CoffeeCloudV94 && window.CoffeeCloudV94.enqueueOp) {
                  window.CoffeeCloudV94.enqueueOp('report_standalone_incident', {
                    id: incId,
                    block: blkName,
                    step: taskTitle,
                    zone: taskTitle,
                    comment: textVal,
                    text: textVal,
                    priority: priorityVal,
                    who: actorName,
                    userName: actorName,
                    date: getTodayISO(),
                    clientMediaRef: incMediaRef,
                    photoUrl: uploadedUrl,
                    photo_url: uploadedUrl,
                    photo: uploadedUrl
                  });
                }
                saveSharedState(state, actorName, '');
              })();
            }
          });
        };

        const existingSubmitBtn = document.getElementById('is');
        if (existingSubmitBtn) existingSubmitBtn.onclick = () => {
          finalizeProblemAndAdvance((existingPh && existingPh.url) || '', (existingPh && (existingPh.preview || existingPh.dataUri)) || '');
        };
      };
      return;
    }

    if (tab === 'cash') {
      if (cashDraft.date !== getTodayISO()) resetCashDraft();
      const staffPairOpts = (state.staff || []).filter(s => s.active !== false && String(s.name || '').trim() && String(s.name || '').trim().toLowerCase() !== String(authed || '').trim().toLowerCase() && String(s.role || '').toLowerCase() !== 'администратор').map(s => `<option value="${esc(s.name)}" ${cashDraft.secondBarista===s.name?'selected':''}>${esc(s.name)}</option>`).join('');
      const hasCsvAttached = !!(cashDraft.parsedBatch && cashDraft.parsedBatch.days && cashDraft.parsedBatch.days.length);
      const csvBadgeText = hasCsvAttached ? ('✓ Прикреплён POS CSV: ' + cashDraft.parsedBatch.summary.daysCount + ' дн. · ' + fmtRub(cashDraft.parsedBatch.summary.totalRevenue) + ' · Позиций: ' + cashDraft.parsedBatch.summary.totalProducts) : '';
      const zStText = cashDraft.zPhotoUrl ? '✓ Фото Z-отчёта сохранено' : (cashDraft.zPhotoMediaRef ? '✓ Снято (в очереди)' : 'Фото не прикреплено');
      body.innerHTML = `<div class="step-card">
        <div class="step-counter"><span>Закрытие кассы</span><span>${getTodayISO()}</span></div>
        <h3 class="step-title">Отчёт (${esc(authed)})</h3>
        <div class="grid-2"><div class="field"><label>Наличные (₽)</label><input id="cc" type="number" inputmode="decimal" enterkeyhint="done" min="0" placeholder="0" value="${esc(cashDraft.cash)}"></div><div class="field"><label>Безнал (₽)</label><input id="cd" type="number" inputmode="decimal" enterkeyhint="done" min="0" placeholder="0" value="${esc(cashDraft.card)}"></div></div>
        <div class="grid-2"><div class="field"><label>Чеков</label><input id="ck" type="number" inputmode="numeric" enterkeyhint="done" min="0" placeholder="0" value="${esc(cashDraft.checks)}"></div><div class="field"><label>Списания (₽)</label><input id="cw" type="number" inputmode="decimal" enterkeyhint="done" min="0" placeholder="0" value="${esc(cashDraft.writeoff)}"></div></div>
        <div class="field" style="margin-bottom:8px;"><label style="font-size:12px;">👥 Второй бариста на смене (для сдвоенной смены в табеле)</label><select id="c-barista2"><option value="">— Работал(а) один(одна) —</option>${staffPairOpts}</select></div>
        <div class="card-soft" style="margin:8px 0 10px;padding:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;">
            <b style="font-size:12.5px;">🧾 Сверка наличных и фото Z-отчёта</b>
            <span id="c-diff-badge" class="badge">Введите факт в ящике</span>
          </div>
          <div class="grid-3" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px;">
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Размен утром</label><input id="c-open" type="number" inputmode="decimal" min="0" placeholder="0" value="${esc(cashDraft.openCash)}"></div>
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Инкассация</label><input id="c-enc" type="number" inputmode="decimal" min="0" placeholder="0" value="${esc(cashDraft.encashment)}"></div>
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Факт в ящике</label><input id="c-fact" type="number" inputmode="decimal" min="0" placeholder="₽" value="${esc(cashDraft.factCash)}"></div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <button type="button" class="chip-btn accent" id="c-zphoto-btn">📷 Фото Z-отчёта</button>
            <span id="c-zphoto-st" style="font-size:11.5px;color:var(--muted);">${esc(zStText)}</span>
          </div>
        </div>
        <div class="center-action-wrap">
          <label class="chip-btn accent" style="cursor:pointer;padding:10px 22px;">CSV / XLS<input id="t-csv-in" type="file" accept=".csv,.xls,.xlsx,text/csv" multiple style="display:none;"></label>
          <div id="t-csv-info" style="font-size:12px;color:var(--muted);margin-top:6px;text-align:center;display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;">${hasCsvAttached ? `<span>${esc(csvBadgeText)}</span><button type="button" class="chip-btn" id="t-csv-detach" style="padding:3px 9px;font-size:11px;">✕ Открепить</button>` : ''}</div>
        </div>
        <button class="btn-lg primary" id="cs">Сохранить</button>
      </div>`;
      const syncCashInputsToDraft = () => {
        cashDraft.cash = (document.getElementById('cc') || {}).value ?? '';
        cashDraft.card = (document.getElementById('cd') || {}).value ?? '';
        cashDraft.checks = (document.getElementById('ck') || {}).value ?? '';
        cashDraft.writeoff = (document.getElementById('cw') || {}).value ?? '';
        cashDraft.openCash = (document.getElementById('c-open') || {}).value ?? '';
        cashDraft.encashment = (document.getElementById('c-enc') || {}).value ?? '';
        cashDraft.factCash = (document.getElementById('c-fact') || {}).value ?? '';
        cashDraft.secondBarista = (document.getElementById('c-barista2') || {}).value || '';
        saveCashDraft();
      };
      const bindDetachBtn = () => {
        const dtBtn = document.getElementById('t-csv-detach');
        if (dtBtn) dtBtn.onclick = () => {
          cashDraft.parsedBatch = null;
          saveCashDraft();
          const info = document.getElementById('t-csv-info');
          if (info) info.innerHTML = '';
          showToast('POS CSV откреплён');
        };
      };
      bindDetachBtn();
      const updateCashDiffUi = () => {
        syncCashInputsToDraft();
        const bEl = document.getElementById('c-diff-badge');
        if (!bEl) return;
        const cashVal = Number((document.getElementById('cc') || {}).value) || 0;
        const opVal = Number((document.getElementById('c-open') || {}).value) || 0;
        const encVal = Number((document.getElementById('c-enc') || {}).value) || 0;
        const factRaw = (document.getElementById('c-fact') || {}).value;
        if (factRaw === undefined || String(factRaw).trim() === '') {
          bEl.className = 'badge'; bEl.textContent = 'Ожидается: ' + fmtRub(opVal + cashVal - encVal);
          return;
        }
        const diff = Math.round((Number(factRaw) - (opVal + cashVal - encVal)) * 100) / 100;
        if (Math.abs(diff) < 1) { bEl.className = 'badge good'; bEl.textContent = '✓ Касса сошлась (0 ₽)'; }
        else if (Math.abs(diff) < 50) { bEl.className = 'badge warn'; bEl.textContent = 'Расхождение: ' + (diff > 0 ? '+' : '') + diff + ' ₽'; }
        else { bEl.className = 'badge bad'; bEl.textContent = '⚠️ Расхождение: ' + (diff > 0 ? '+' : '') + diff + ' ₽'; }
      };
      ['cc','cd','ck','cw','c-open','c-enc','c-fact'].forEach(id => { const el = document.getElementById(id); if (el) el.oninput = updateCashDiffUi; });
      const b2El = document.getElementById('c-barista2'); if (b2El) b2El.onchange = syncCashInputsToDraft;
      updateCashDiffUi();
      const zpBtn = document.getElementById('c-zphoto-btn');
      if (zpBtn) zpBtn.onclick = () => {
        if (!window.CoffeeCameraV94) { showToast('Камера недоступна'); return; }
        window.CoffeeCameraV94.open({
          title: 'Фото Z-отчёта',
          multi: false,
          preferFront: false,
          onCaptured: async (dataUri) => {
            const stEl = document.getElementById('c-zphoto-st');
            if (stEl) stEl.textContent = '☁ Загрузка Z-отчёта...';
            cashDraft.zPhotoMediaRef = 'z_' + getTodayISO() + '_' + Date.now().toString(36);
            saveCashDraft();
            if (window.CoffeeCloudV94 && window.CoffeeCloudV94.uploadMediaToDrive) {
              activePhotoUploads++;
              updateSyncPill();
              try {
                const up = await window.CoffeeCloudV94.uploadMediaToDrive({ dataUri, userName: authed || 'Бариста', block: 'Касса', taskId: 'z_report', clientMediaRef: cashDraft.zPhotoMediaRef, kind: 'z_report' });
                cashDraft.zPhotoUrl = (up && up.url) || '';
                saveCashDraft();
                if (stEl) stEl.textContent = cashDraft.zPhotoUrl ? '✓ Фото Z-отчёта сохранено' : '✓ Снято (в очереди)';
                showToast('✓ Фото Z-отчёта прикреплено');
              } catch (_) {
                if (stEl) stEl.textContent = '⚠️ Сохранено локально';
              } finally {
                activePhotoUploads = Math.max(0, activePhotoUploads - 1);
                updateSyncPill();
              }
            }
          }
        });
      };
      const tCsvIn = document.getElementById('t-csv-in');
      if (tCsvIn) tCsvIn.onchange = async (ev) => {
        const files = Array.from(ev.target.files || []);
        if (!files.length) return;
        if (!window.CoffeePosCsvV93) { showToast('Модуль парсера CSV не загружен'); return; }
        const loaded = await Promise.all(files.map(f => (window.CoffeePosCsvV93 && window.CoffeePosCsvV93.readCsvFile ? window.CoffeePosCsvV93.readCsvFile(f) : f.text()).then(text => ({ name: f.name, text }))));
        const staffNames = (state.staff || []).map(s => s.name).filter(Boolean);
        const batch = window.CoffeePosCsvV93.parsePosBatch(loaded, staffNames);
        cashDraft.parsedBatch = batch;
        ev.target.value = '';
        const info = document.getElementById('t-csv-info');
        if (!batch.days.length) {
          cashDraft.parsedBatch = null;
          saveCashDraft();
          const errMsg = (batch.errors && batch.errors[0] && batch.errors[0].error) || 'Проверьте формат выписки (Транзакции / Продажи CSV)';
          if (info) info.textContent = '⚠️ ' + errMsg;
          openModal('Ошибка чтения выписки', `<div class="card-soft" style="border:1px solid var(--bad);font-size:13px;">${esc(errMsg)}</div>`);
          return;
        }
        const d0 = batch.days[batch.days.length - 1];
        document.getElementById('cc').value = d0.cash;
        document.getElementById('cd').value = d0.card;
        document.getElementById('ck').value = d0.checks;
        cashDraft.cash = String(d0.cash);
        cashDraft.card = String(d0.card);
        cashDraft.checks = String(d0.checks);
        saveCashDraft();
        updateCashDiffUi();
        if (info) {
          info.innerHTML = `<span>✓ Распознано: ${batch.summary.daysCount} дн. · ${fmtRub(batch.summary.totalRevenue)} · Позиций: ${batch.summary.totalProducts}</span><button type="button" class="chip-btn" id="t-csv-detach" style="padding:3px 9px;font-size:11px;">✕ Открепить</button>`;
          bindDetachBtn();
        }
        openModal('Выписка кассы распознана ✓', `
          <div class="card-soft" style="margin-bottom:10px;border:1px solid var(--accent);">
            <div style="font-size:12px;color:var(--muted);">Файлов: ${batch.summary.filesCount} · Дней: ${batch.summary.daysCount}</div>
            <div style="font-size:20px;font-weight:800;margin:4px 0;">${fmtRub(batch.summary.totalRevenue)}</div>
            <div style="font-size:12.5px;">💵 Нал: <b>${fmtRub(batch.summary.totalCash)}</b> · 💳 Безнал/Моб.: <b>${fmtRub(batch.summary.totalCard)}</b></div>
            <div style="font-size:12.5px;margin-top:2px;">🧾 Чеков: <b>${batch.summary.totalChecks}</b> · ☕ Позиций: <b>${batch.summary.totalProducts}</b>${batch.summary.totalRefunds ? (' · ↩️ Возвраты: <b>−' + fmtRub(batch.summary.totalRefunds) + '</b>') : ''}</div>
          </div>
          <div class="stack" style="max-height:220px;overflow-y:auto;margin-bottom:12px;">
            ${batch.days.map(d => `<div class="card-soft" style="font-size:12.5px;">
              <div><b>${d.date}</b> · ${esc(d.barista || authed)}</div>
              <div style="margin-top:2px;">Выручка: <b>${fmtRub(d.revenue)}</b> (Нал ${fmtRub(d.cash)} / Безнал ${fmtRub(d.card)}) · Чеков: ${d.checks}${d.coffeeQty ? ' · Кофе: ' + d.coffeeQty + ' шт.' : ''}</div>
              ${d.topItems ? `<div style="font-size:11.5px;color:var(--muted);margin-top:2px;">Хиты: ${esc(d.topItems)}</div>` : ''}
              ${d.warnings && d.warnings.length ? `<div style="color:var(--warn);font-size:11.5px;margin-top:3px;">⚠️ ${d.warnings.map(esc).join(' · ')}</div>` : ''}
            </div>`).join('')}
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button class="btn-lg primary" id="csv-modal-save">✓ Сохранить выписку в Google Таблицу</button>
            <button class="btn-lg soft" id="csv-modal-fill">Заполнить поля и проверить вручную</button>
          </div>
        `);
        document.getElementById('csv-modal-fill').onclick = () => {
          saveCashDraft();
          closeModal();
          showToast('Поля заполнены — товарный срез CSV прикреплён к отчёту');
        };
        document.getElementById('csv-modal-save').onclick = async () => {
          const btn = document.getElementById('csv-modal-save');
          if (btn) { btn.disabled = true; btn.textContent = '⏳ Сохраняем в таблицу...'; }
          const activeBatch = cashDraft.parsedBatch;
          if (!activeBatch || !activeBatch.days || !activeBatch.days.length) { closeModal(); return; }
          const lastIdx = activeBatch.days.length - 1;
          const dLast = activeBatch.days[lastIdx];
          const wVal = Number((document.getElementById('cw') || {}).value) || 0;
          const opVal = (document.getElementById('c-open') || {}).value;
          const encVal = (document.getElementById('c-enc') || {}).value;
          const fRaw = (document.getElementById('c-fact') || {}).value;
          const sbVal = String((document.getElementById('c-barista2') || {}).value || '').trim();
          if (wVal) dLast.writeoff = wVal;
          if (opVal !== undefined && String(opVal).trim() !== '') dLast.cashOpening = Number(opVal) || 0;
          if (encVal !== undefined && String(encVal).trim() !== '') dLast.cashEncashment = Number(encVal) || 0;
          if (fRaw !== undefined && String(fRaw).trim() !== '') dLast.cashFact = Number(fRaw) || 0;
          if (sbVal) dLast.secondBarista = sbVal;
          if (cashDraft.zPhotoUrl) dLast.zPhotoUrl = cashDraft.zPhotoUrl;
          if (cashDraft.zPhotoMediaRef) dLast.clientMediaRef = cashDraft.zPhotoMediaRef;
          const api = window.CoffeeCloudV94 || window.CoffeeCloudV93;
          const res = api && api.importPosBatch ? await api.importPosBatch(activeBatch.days, 'sum') : { ok: false };
          if (res && res.ok) {
            activeBatch.days.forEach(d => {
              const ex = state.cash.find(x => x.date === d.date);
              if (ex) { ex.cash = d.cash; ex.card = d.card; ex.revenue = d.revenue; ex.checks = d.checks; ex.barista = d.barista; ex.topItems = d.topItems; if (d.zPhotoUrl) ex.zPhotoUrl = d.zPhotoUrl; if (d.secondBarista) ex.secondBarista = d.secondBarista; }
              else state.cash.unshift({ date: d.date, cash: d.cash, card: d.card, revenue: d.revenue, checks: d.checks, writeoff: Number(d.writeoff)||0, topItems: d.topItems, barista: d.barista, zPhotoUrl: d.zPhotoUrl || '', secondBarista: d.secondBarista || '' });
            });
            saveSharedState(state, authed, '');
            resetCashDraft();
            closeModal();
            showToast('✓ Выписка загружена! Чеков: ' + (res.txAdded || 0));
            render();
          } else {
            if (btn) { btn.disabled = false; btn.textContent = '✓ Сохранить выписку в Google Таблицу'; }
            showToast('Ошибка загрузки: ' + ((res && res.error) || 'проверьте сеть'));
          }
        };
      };
      document.getElementById('cs').onclick = async () => {
        if (document.activeElement) try { document.activeElement.blur(); } catch(_) {}
        const c=Number(document.getElementById('cc').value)||0, d=Number(document.getElementById('cd').value)||0, k=Number(document.getElementById('ck').value)||0, w=Number(document.getElementById('cw').value)||0;
        const cOpenRaw = (document.getElementById('c-open') || {}).value;
        const cEncRaw = (document.getElementById('c-enc') || {}).value;
        const cOpen = Number(cOpenRaw) || 0;
        const cEnc = Number(cEncRaw) || 0;
        const factRaw = (document.getElementById('c-fact') || {}).value;
        const hasFact = (factRaw !== undefined && String(factRaw).trim() !== '');
        const cFact = hasFact ? (Number(factRaw) || 0) : null;
        const cDiff = hasFact ? Math.round((cFact - (cOpen + c - cEnc)) * 100) / 100 : null;
        const ex = state.cash.find(x=>x.date===getTodayISO());
        const secBarista = String((document.getElementById('c-barista2') || {}).value || '').trim();
        const metaObj = { zPhotoUrl: cashDraft.zPhotoUrl || (ex && ex.zPhotoUrl) || '', clientMediaRef: cashDraft.zPhotoMediaRef || '', cashOpening: cOpen, cashEncashment: cEnc, cashFact: cFact, cashDiff: cDiff, secondBarista: secBarista };
        if (cashDraft.parsedBatch && cashDraft.parsedBatch.days.length && window.CoffeeCloudV94 && window.CoffeeCloudV94.importPosBatch) {
          const daysPayload = cashDraft.parsedBatch.days;
          const dLast = daysPayload[daysPayload.length - 1];
          dLast.cash = c;
          dLast.card = d;
          dLast.revenue = c + d;
          dLast.total = c + d;
          dLast.checks = k;
          dLast.writeoff = w;
          Object.assign(dLast, metaObj);
          const res = await window.CoffeeCloudV94.importPosBatch(daysPayload, 'sum');
          if (res && res.ok) {
            daysPayload.forEach(dp => {
              const e2 = state.cash.find(x => x.date === dp.date);
              if (e2) { Object.assign(e2, { cash: dp.cash, card: dp.card, revenue: dp.revenue, checks: dp.checks, writeoff: Number(dp.writeoff)||0, topItems: dp.topItems, barista: dp.barista }, dp === dLast ? metaObj : {}); }
              else state.cash.unshift(Object.assign({ date: dp.date, cash: dp.cash, card: dp.card, revenue: dp.revenue, checks: dp.checks, writeoff: Number(dp.writeoff)||0, topItems: dp.topItems, barista: dp.barista }, dp === dLast ? metaObj : {}));
            });
            saveSharedState(state, authed, '');
            showToast('✓ Касса и выписка CSV сохранены' + (cDiff !== null && Math.abs(cDiff) >= 50 ? ' (⚠️ расхождение отправлено владельцу)' : ''));
            resetCashDraft();
            render();
            return;
          }
        }
        if (ex) { ex.cash=c; ex.card=d; ex.revenue=c+d; ex.checks=k; ex.writeoff=w; ex.barista=authed; Object.assign(ex, metaObj); }
        else state.cash.unshift(Object.assign({ date:getTodayISO(), cash:c, card:d, revenue:c+d, checks:k, writeoff:w, topItems:'', barista:authed }, metaObj));
        saveSharedState(state, authed, 'Закрыта касса: ' + fmtRub(c+d));
        resetCashDraft();
        showToast('✓ Касса сохранена' + (cDiff !== null && Math.abs(cDiff) >= 50 ? ' (⚠️ расхождение отправлено владельцу)' : ''));
        render();
      };
      return;
    }

    if (tab === 'ttk') {
      // Screenshot 8: 4 Categories instead of flat list + Search bar moved to BOTTOM without re-creating <input>
      const shiftItems = state.blocks.filter(b => !b.isCash && b.active !== false && b.name !== 'Карта добрых дел');
      const deedsBlk = (state.blocks || []).find(b => b && b.name === 'Карта добрых дел');
      const deedsItems = (deedsBlk && deedsBlk.active === false) ? [] : blockTasks('Карта добрых дел');
      const ttkItems = state.ttk || [];
      const otherItems = (state.announcements || []).map(a => ({ title: a.title || 'Стандарт', text: a.text || a.body || '' }));

      const buildTtkResultsHtml = () => {
        const q = ttkQ.trim().toLowerCase();
        if (q) {
          const hits = [];
          ttkItems.filter(k => (k.name + ' ' + k.recipe + ' ' + k.cat).toLowerCase().includes(q)).forEach(k => {
            hits.push(`<div class="card-soft"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"><b>${esc(k.name)}</b><span class="badge accent">${k.price} ₽</span></div><div style="font-size:11.5px;color:var(--muted);margin:2px 0 4px;">Рецептура · ${esc(k.vol)}</div><div style="font-size:12.5px;">${esc(k.recipe)}</div></div>`);
          });
          deedsItems.filter(d => (d.title + ' ' + d.instruction).toLowerCase().includes(q)).forEach(d => {
            hits.push(`<div class="card-soft"><b>${esc(d.title)}</b><div style="font-size:11.5px;color:var(--muted);margin:2px 0 4px;">Карта добрых дел</div><div style="font-size:12.5px;">${esc(d.instruction)}</div></div>`);
          });
          shiftItems.filter(b => b.name.toLowerCase().includes(q)).forEach(b => {
            hits.push(`<div class="card-soft" style="display:flex;justify-content:space-between;align-items:center;"><div><b>${esc(b.name)}</b><div style="font-size:11.5px;color:var(--muted);">Сделать на смене · ${b.openTime}–${b.deadline}</div></div><button class="chip-btn accent" data-go-blk="${esc(b.name)}">Открыть</button></div>`);
          });
          return `<div class="stack" style="padding-bottom:64px;">${hits.length ? hits.join('') : '<div class="card-soft" style="text-align:center;color:var(--muted);">Ничего не найдено</div>'}</div>`;
        }
        if (!baseCat) {
          return `<div class="cat-grid" style="padding-bottom:64px;">
            <button type="button" class="cat-card" data-cat="shift"><span class="cat-ico-wrap"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect width="6" height="4" x="9" y="3" rx="1"/><path d="m9 14 2 2 4-4"/></svg></span><span class="cat-name">Сделать на смене</span><span class="cat-cnt">${shiftItems.length} этапов</span></button>
            <button type="button" class="cat-card" data-cat="deeds"><span class="cat-ico-wrap"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg></span><span class="cat-name">Карта добрых дел</span><span class="cat-cnt">${deedsItems.length} пунктов</span></button>
            <button type="button" class="cat-card" data-cat="ttk"><span class="cat-ico-wrap"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v2M10 2v2M14 2v2"/></svg></span><span class="cat-name">Рецептура</span><span class="cat-cnt">${ttkItems.length} позиций</span></button>
            <button type="button" class="cat-card" data-cat="other"><span class="cat-ico-wrap"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/></svg></span><span class="cat-name">Прочее</span><span class="cat-cnt">${otherItems.length || 'Стандарты'}</span></button>
          </div>`;
        }
        const catTitles = { shift: 'Сделать на смене', deeds: 'Карта добрых дел', ttk: 'Рецептура', other: 'Прочее' };
        let listHtml = '';
        if (baseCat === 'shift') {
          listHtml = shiftItems.map(b => {
            const st = getBlkSt(b);
            return `<div class="card-soft" style="display:flex;justify-content:space-between;align-items:center;"><div><b>${esc(b.name)}</b><div style="font-size:11.5px;color:var(--muted);">${b.openTime}–${b.deadline} · ${st.label}</div></div>${st.open?`<button class="chip-btn accent" data-go-blk="${esc(b.name)}">Открыть</button>`:`<span class="badge ${st.cls}">${st.code==='done'?'✓':'🔒'}</span>`}</div>`;
          }).join('');
        } else if (baseCat === 'deeds') {
          listHtml = deedsItems.length
            ? deedsItems.map(d => `<div class="card-soft"><b>${esc(d.title)}</b><div style="font-size:12.5px;color:var(--muted);margin-top:4px;">${esc(d.instruction||'')}</div></div>`).join('')
            : '<div class="card-soft" style="color:var(--muted);text-align:center;">Пункты появятся из Google Таблицы</div>';
        } else if (baseCat === 'ttk') {
          listHtml = ttkItems.map(k => `<div class="card-soft"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"><b>${esc(k.name)}</b><span class="badge accent">${k.price} ₽</span></div><div style="font-size:11.5px;color:var(--muted);margin:2px 0 5px;">${esc(k.vol)} · ${esc(k.cat)}</div><div style="font-size:12.5px;">${esc(k.recipe)}</div></div>`).join('');
        } else {
          listHtml = otherItems.length
            ? otherItems.map(o => `<div class="card-soft"><b>${esc(o.title)}</b><div style="font-size:12.5px;color:var(--muted);margin-top:4px;">${esc(o.text)}</div></div>`).join('')
            : '<div class="card-soft"><b>Стандарты Coffee Illy</b><div style="font-size:12.5px;color:var(--muted);margin-top:4px;">Чистота стойки, свежий помол, улыбка каждому гостю.</div></div>';
        }
        return `<div style="display:flex;align-items:center;gap:8px;"><button type="button" class="chip-btn" id="cat-back">← Категории</button><b style="font-size:15px;">${esc(catTitles[baseCat]||'')}</b></div><div class="stack" style="padding-bottom:64px;">${listHtml}</div>`;
      };

      const bindTtkResultsHandlers = (scope) => {
        if (!scope) return;
        scope.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { baseCat = b.dataset.cat; updateTtkResultsView(); });
        const cb = scope.querySelector('#cat-back'); if (cb) cb.onclick = () => { baseCat = ''; updateTtkResultsView(); };
        scope.querySelectorAll('[data-go-blk]').forEach(b => b.onclick = () => { tab = 'checklists'; activeBlock = b.dataset.goBlk; finishedBlock = ''; confirmFinish = false; stepIdx = 0; instOpen = true; render(); });
      };
      const updateTtkResultsView = () => {
        const resEl = document.getElementById('ttk-results');
        if (resEl) {
          resEl.innerHTML = buildTtkResultsHtml();
          bindTtkResultsHandlers(resEl);
        }
        const clrBtn = document.getElementById('tq-clr');
        if (clrBtn) clrBtn.style.display = ttkQ ? '' : 'none';
      };

      body.innerHTML = `<div id="ttk-results">${buildTtkResultsHtml()}</div><div class="bottom-search-wrap"><div class="bottom-search-inner"><span class="bottom-search-ico"><svg class="ui-ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span><input id="tq" value="${esc(ttkQ)}" placeholder="Найти блюдо, рецепт или этап..." enterkeyhint="search"><button type="button" class="bottom-search-clear" id="tq-clr" aria-label="Очистить поиск" style="${ttkQ?'':'display:none;'}">✕</button></div></div>`;
      bindTtkResultsHandlers(document.getElementById('ttk-results'));
      const tqClr = document.getElementById('tq-clr');
      if (tqClr) tqClr.onclick = () => {
        ttkQ = '';
        const el = document.getElementById('tq');
        if (el) { el.value = ''; el.focus(); }
        updateTtkResultsView();
      };
      const tq = document.getElementById('tq');
      if (tq) {
        tq.oninput = e => {
          ttkQ = e.target.value;
          updateTtkResultsView();
        };
      }
      return;
    }

    if (tab === 'issues') {
      const openIss = state.incidents.filter(i=>i.status!=='Решена').slice(0,20);
      body.innerHTML = `<div class="stack" style="padding-bottom:74px;">${openIss.length ? openIss.map(i=>`<div class="card-soft"><b>${esc(i.step)}</b> <span class="badge ${i.priority==='Критично'?'bad':'warn'}">${esc(i.priority)}</span><div style="font-size:12px;color:var(--muted);margin-top:2px;">${i.date} · ${esc(i.text||'—')}</div></div>`).join('') : '<div class="card-soft" style="text-align:center;color:var(--muted);">Активных задач нет</div>'}</div><div class="bottom-action-wrap"><button class="btn-lg primary" id="ni">+ Задача</button></div>`;
      document.getElementById('ni').onclick = () => {
        openModal('Новая задача', `
          <div class="field"><label>Участок / зона</label><select id="nz">${optList(EQUIP_ZONES, EQUIP_ZONES[0])}</select></div>
          <div class="field"><label>Срочность</label><select id="np"><option>Критично</option><option>Терпит</option></select></div>
          <div class="field"><label>Описание</label><textarea id="nt" rows="3" enterkeyhint="done"></textarea></div>
          <div style="margin-bottom:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button type="button" class="chip-btn accent" id="n-cam">📷 Фото / 🎬 Видео (15с)</button>
            <span id="n-cam-st" style="font-size:12px;color:var(--muted);"></span>
          </div>
          <button class="btn-lg primary" id="ns">Сохранить</button>
        `);
        let incPhotoUrl = '';
        let incMediaRef = 'ninc_' + Date.now().toString(36);
        document.getElementById('n-cam').onclick = () => {
          if (!window.CoffeeCameraV94) return;
          window.CoffeeCameraV94.open({
            title: 'Медиа к задаче',
            multi: false,
            onCaptured: async (dataUri, meta) => {
              const mType = (meta && meta.mediaType) || 'image';
              const stEl = document.getElementById('n-cam-st');
              const nsBtn = document.getElementById('ns');
              if (stEl) stEl.textContent = '☁ Загрузка…';
              if (nsBtn) nsBtn.disabled = true;
              if (window.CoffeeCloudV94) {
                activePhotoUploads++;
                try {
                  const up = await window.CoffeeCloudV94.uploadMediaToDrive({ dataUri, userName: authed || 'Бариста', block: 'Задача', clientMediaRef: incMediaRef, kind: mType === 'video' ? 'incident_video' : 'incident' });
                  incPhotoUrl = (up && up.url) || '';
                  if (stEl) stEl.textContent = incPhotoUrl ? (mType === 'video' ? '✓ Видео прикреплено' : '✓ Фото прикреплено') : '✓ В очереди на отправку';
                } catch (_) {
                  if (stEl) stEl.textContent = '⚠️ Ошибка загрузки — сохранено локально';
                } finally {
                  activePhotoUploads = Math.max(0, activePhotoUploads - 1);
                  const nsAfter = document.getElementById('ns');
                  if (nsAfter) nsAfter.disabled = false;
                }
              } else if (nsBtn) {
                nsBtn.disabled = false;
              }
            }
          });
        };
        document.getElementById('ns').onclick = () => {
          const z = document.getElementById('nz').value;
          const incId = 'INC-' + Math.floor(100 + Math.random() * 899);
          const incTxt = document.getElementById('nt').value.trim() || 'Задача';
          const incPrio = document.getElementById('np').value;
          state.incidents.unshift({ id: incId, date: getTodayISO(), time: (window.CoffeeCloudV94 ? window.CoffeeCloudV94.localHHMM() : '13:25'), step: z, text: incTxt, priority: incPrio, status: 'Новая проблема', who: authed, owner: 'Администратор', photoUrl: incPhotoUrl });
          if (window.CoffeeCloudV94 && window.CoffeeCloudV94.enqueueOp) {
            window.CoffeeCloudV94.enqueueOp('report_standalone_incident', {
              id: incId, block: 'Задача', step: z, zone: z, text: incTxt, comment: incTxt,
              priority: incPrio, who: authed, userName: authed, date: getTodayISO(),
              clientMediaRef: incMediaRef, photoUrl: incPhotoUrl, photo_url: incPhotoUrl, photo: incPhotoUrl
            });
          } else {
            saveSharedState(state, authed, 'Внеплановая поломка: ' + z);
          }
          closeModal(); showToast('✓ Задача сохранена'); render();
        };
      };
    }
  }

  // Screenshot 7: Global mobile keyboard dismiss (tap outside input, Enter key, or floating Готово button)
  document.addEventListener('focusin', (e) => {
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'file') {
      document.body.classList.add('kb-open');
    }
  });
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      const ae = document.activeElement;
      if (!ae || !/^(INPUT|TEXTAREA)$/.test(ae.tagName)) document.body.classList.remove('kb-open');
    }, 80);
  });
  document.addEventListener('pointerdown', (e) => {
    const ae = document.activeElement;
    if (ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName)) {
      if (!e.target.closest('input,textarea,select,.kb-dismiss-btn')) {
        try { ae.blur(); } catch(_) {}
      }
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') {
      const hint = (e.target.getAttribute('enterkeyhint') || '').toLowerCase();
      if (hint === 'next') {
        const container = e.target.closest('.modal-card, .step-card') || document;
        const fields = Array.from(container.querySelectorAll('input:not([disabled]):not([type="hidden"]), select:not([disabled]):not(.m3-select-native), textarea:not([disabled]), button.btn-lg.primary:not([disabled])'));
        const curIdx = fields.indexOf(e.target);
        if (curIdx >= 0 && curIdx < fields.length - 1) {
          e.preventDefault();
          try { fields[curIdx + 1].focus(); } catch (_) {}
          return;
        }
      }
      try { e.target.blur(); } catch(_) {}
      return;
    }
    if (!authed && !loginPending && !hasTopOverlay()) {
      const mb = document.getElementById('modal-bg');
      if (mb && mb.classList.contains('open')) return;
      if (e.target && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || (e.target.classList && e.target.classList.contains('m3-select-trigger')))) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        if (pinBuf.length < 12) { pinBuf += e.key; render(); }
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        if (pinBuf.length) { pinBuf = pinBuf.slice(0, -1); render(); }
      } else if (e.key === 'Enter' && pinBuf.length > 0) {
        e.preventDefault();
        tryLogin();
      } else if (e.key === 'Escape' && pinBuf.length > 0) {
        e.preventDefault();
        pinBuf = ''; render();
      }
    }
  });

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
  document.querySelectorAll('#bnav button').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); var bd = document.getElementById('body'); if (bd) { bd.classList.remove('tab-enter'); void bd.offsetWidth; bd.classList.add('tab-enter'); } });
  render();

  setInterval(() => { const _c = document.getElementById('hdr-clock'); if (_c && window.CoffeeCloudV93) _c.textContent = window.CoffeeCloudV93.localHHMM(); }, 15000);
  function openSyncStatusModal() {
    const api = window.CoffeeCloudV94;
    const stInfo = (api && api.getSyncStatus) ? api.getSyncStatus(state) : { online: navigator.onLine !== false, pendingCount: 0, failedCount: 0, foreignPendingCount: 0, totalUnsynced: 0, lastRttMs: 0 };
    const pend = (api && api.getPendingOps) ? api.getPendingOps() : [];
    const failed = (api && api.getFailedOps) ? api.getFailedOps() : [];
    const labels = {
      upload_photo: '📷 Фото/видео на Drive',
      submit_checklist: '✅ Сдача чек-листа',
      save_checklist_draft: '📝 Прогресс чек-листа',
      submit_cash: '💰 Закрытие кассы',
      report_standalone_incident: '⚠️ Поломка',
      staff_checkin: '👋 Вход на смену',
      save_staff_notif_prefs: '🔔 Настройки уведомлений'
    };
    const renderRow = (op, isFail) => {
      const title = labels[op.action] || op.action;
      const blk = (op.payload && op.payload.block) ? (' · «' + esc(op.payload.block) + '»') : '';
      const who = op.ownerName ? (' · ' + esc(op.ownerName)) : '';
      const err = op.lastError ? ('<div style="font-size:11px;color:var(--bad);margin-top:2px;">' + esc(String(op.lastError).slice(0, 90)) + '</div>') : '';
      return `<div class="card-soft" style="padding:8px 10px;font-size:12.5px;"><div style="display:flex;justify-content:space-between;gap:8px;"><b>${title}${blk}</b><span class="badge ${isFail?'bad':'warn'}">${isFail?'Ошибка':'В очереди'}</span></div><div style="font-size:11px;color:var(--muted);">${who.replace(/^ · /,'') || 'Система'} · попыток: ${op.attempts||0}</div>${err}</div>`;
    };
    const listHtml = (pend.length || failed.length)
      ? `<div class="stack" style="max-height:220px;overflow-y:auto;margin-bottom:10px;">${pend.map(x=>renderRow(x,false)).join('')}${failed.map(x=>renderRow(x,true)).join('')}</div>`
      : `<div class="card-soft" style="text-align:center;padding:14px;margin-bottom:10px;color:var(--good);font-weight:600;">✓ Все данные и файлы сохранены на сервере</div>`;
    const errBanner = state.syncError ? `<div class="card-soft" style="margin-bottom:10px;font-size:12px;color:var(--bad);border:1px solid rgba(239,68,68,.35);">⚠️ Причина: <b>${esc(String(state.syncError).slice(0, 140))}</b></div>` : '';
    const verInfo = `<div style="font-size:11.5px;color:var(--muted);margin-bottom:8px;">Приложение: <b>${esc((window.COFFEE_CONFIG && window.COFFEE_CONFIG.APP_VERSION) || 'v99.13.0')}</b>${state.serverVersion ? (' · Сервер: <b>' + esc(state.serverVersion) + '</b>') : ''}${state.lastSyncAt ? (' · Обновлено: ' + esc(state.lastSyncAt)) : ''}</div>`;
    openModal('Статус синхронизации', `
      <div class="card-soft" style="margin-bottom:10px;font-size:12.5px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span>Связь: <b style="color:${stInfo.online?'var(--good)':'var(--warn)'};">${stInfo.online?'Онлайн':'Офлайн'}</b>${stInfo.lastRttMs?' · отклик ~'+(stInfo.lastRttMs/1000).toFixed(1)+' с':''}</span>
        <span>В очереди: <b>${pend.length}</b> · Ошибок: <b>${failed.length}</b></span>
      </div>
      ${verInfo}
      ${errBanner}
      ${listHtml}
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-lg primary" id="sync-now-btn" style="flex:1;">⚡ Синхронизировать сейчас</button>
        ${(pend.length || failed.length) ? '<button class="btn-lg soft" id="sync-clear-btn">🗑 Очистить застрявшие</button>' : ''}
      </div>
      <button type="button" class="chip-btn" id="sync-hard-reload" style="width:100%;margin-top:8px;justify-content:center;">🔄 Обновить приложение (сброс кэша)</button>
    `);
    const snb = document.getElementById('sync-now-btn');
    if (snb) snb.onclick = async () => {
      if (navigator.onLine === false) { showToast('Нет интернета — данные отправятся автоматически при подключении'); return; }
      snb.disabled = true; snb.textContent = 'Синхронизация...';
      try {
        if (api && api.retryFailedOps && failed.length) await api.retryFailedOps();
        if (api && api.flushOutbox) await api.flushOutbox(true);
        if (terminalCloudLoop && terminalCloudLoop.pullNow) await terminalCloudLoop.pullNow(true);
        updateSyncPill();
        render();
        const after = (api && api.getSyncStatus) ? api.getSyncStatus(state) : { totalUnsynced: 0, online: true };
        if (after.totalUnsynced === 0 && after.online) { closeModal(); showToast('✓ Данные обновлены из Google Таблицы!'); }
        else { openSyncStatusModal(); showToast(after.online ? ('⏳ Осталось: ' + pluralFiles(after.totalUnsynced)) : '⚠️ Нет ответа от сервера — проверьте VPN/сеть'); }
      } catch (_) {
        showToast('Ошибка связи с сервером');
      } finally {
        if (snb && snb.isConnected) { snb.disabled = false; snb.textContent = '⚡ Синхронизировать сейчас'; }
      }
    };
    const scb = document.getElementById('sync-clear-btn');
    if (scb) scb.onclick = async () => {
      if (!(await appConfirm('Очистить очередь?', 'Удалить зависшие неотправленные элементы из локальной очереди? Убедитесь, что они уже не нужны.', 'Очистить', true))) return;
      if (api && api.clearStaleOps) api.clearStaleOps();
      updateSyncPill();
      closeModal();
      showToast('✓ Зависшие элементы очищены');
    };
    const hrb = document.getElementById('sync-hard-reload');
    if (hrb) hrb.onclick = async () => {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(r => r.unregister()));
        }
        if ('caches' in window) {
          const ks = await caches.keys();
          await Promise.all(ks.filter(k => k.indexOf('coffee-illy-') === 0).map(k => caches.delete(k)));
        }
      } catch (_) {}
      location.reload();
    };
  }
  const _sp = document.getElementById('hdr-sync-pill');
  if (_sp) _sp.onclick = () => { updateSyncPill(); openSyncStatusModal(); };
  let terminalCloudLoop = null;
  runAutoLogin();
  if (window.CoffeeCloudV93) {
    terminalCloudLoop = window.CoffeeCloudV93.startCloudLoop({
      mode: 'terminal',
      getState: () => state,
      onAuthRequired: () => {
        if (authed) {
          authed = null;
          try { sessionStorage.removeItem('coffee_illy_authed'); } catch (_) {}
          showToast('🔒 Сессия истекла — введите PIN для синхронизации');
          render();
        }
      },
      onSynced: (st, srvRev) => {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch(_) {}
        if (!authed) runAutoLogin();
        else applyDeepLinkIfNeeded();
        const ae = document.activeElement;
        const bodyEl = document.getElementById('body');
        const isEditingBody = !!(ae && bodyEl && bodyEl.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
        const modalOpen = !!(document.getElementById('modal-bg') && document.getElementById('modal-bg').classList.contains('open'));
        if (isEditingBody || modalOpen) {
          updateSyncPill();
          if (isEditingBody && !ae.dataset.syncBlurBound) {
            ae.dataset.syncBlurBound = '1';
            ae.addEventListener('blur', () => { render(); }, { once: true });
          }
          return;
        }
        render();
      }
    });
  }
})();
