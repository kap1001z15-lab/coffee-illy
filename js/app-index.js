const LIVE_SNAPSHOT = {"location":"ILLY","plan":2200,"minAvgCheck":35,"planChecks":75,"staff":[],"blocks":[],"tasks":[],"cash":[],"expenses":[],"checklists":[],"incidents":[],"plans":[{"day":"Пн","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Вт","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Ср","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Чт","rev":2200,"avg":35,"checks":70,"roster":""},{"day":"Пт","rev":2500,"avg":35,"checks":80,"roster":""},{"day":"Сб","rev":2800,"avg":35,"checks":85,"roster":""},{"day":"Вс","rev":2400,"avg":35,"checks":75,"roster":""}],"goodDeeds":[],"ttk":[],"audits":[],"salesLog":[],"inventory":[],"inventoryMoves":[],"expiryItems":[]};
const _shopIdForStore = (window.CoffeeCloudV93 && window.CoffeeCloudV93.getActiveShopId) ? window.CoffeeCloudV93.getActiveShopId() : 'illy_main';
const STORE_KEY = (_shopIdForStore && _shopIdForStore !== 'illy_main') ? ('coffee_illy_v101_state_' + _shopIdForStore) : 'coffee_illy_v90_live_state';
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
function fmtRub(n) { return (window.CoffeeShared && window.CoffeeShared.fmtRub) ? window.CoffeeShared.fmtRub(n) : ((Number(n) || 0).toLocaleString('ru-RU') + ' ₽'); }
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
  let stepPhotos = {};
  let instOpen = true;
  let confirmFinish = false;
  let submittingChecklist = false;
  let finishedBlock = '';
  let baseCat = '';
  let ttkQ = '';
  let stepPhotoPromises = {};
  let cashDraft = null;
  let _autoLoginInFlight = false;
  let _modalTriggerEl = null;

  const CHK_DRAFT_KEY = 'coffee_illy_chk_draft_v1';
  let _restoredDraftKey = '';
  function saveChecklistLocalDraft() {
    if (!authed || !activeBlock) return;
    try {
      const photosSlim = {};
      const prefix = activeBlock + ':';
      Object.keys(stepPhotos).forEach((k) => {
        if (k.indexOf(prefix) !== 0) return;
        const p = stepPhotos[k];
        if (!p || typeof p !== 'object') return;
        photosSlim[k] = {
          url: p.url || '',
          fileId: p.fileId || '',
          photoOpId: p.photoOpId || '',
          mediaType: p.mediaType || 'image',
          isIncident: !!p.isIncident,
          incidentId: p.incidentId || '',
          incidentReported: !!p.incidentReported,
          queued: !!p.queued
        };
      });
      const payload = {
        date: getTodayISO(),
        staff: authed,
        block: activeBlock,
        stepIdx: stepIdx,
        confirmFinish: !!confirmFinish,
        photos: photosSlim,
        updatedAt: Date.now()
      };
      const raw = JSON.stringify(payload);
      try { localStorage.setItem(CHK_DRAFT_KEY, raw); } catch (_) {
        try { sessionStorage.setItem(CHK_DRAFT_KEY, raw); } catch (__) {}
      }
    } catch (_) {}
  }
  function loadChecklistLocalDraft(blockName) {
    if (!authed || !blockName) return null;
    try {
      let raw = '';
      try { raw = localStorage.getItem(CHK_DRAFT_KEY) || ''; } catch (_) {}
      if (!raw) try { raw = sessionStorage.getItem(CHK_DRAFT_KEY) || ''; } catch (_) {}
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (!d || d.date !== getTodayISO() || d.staff !== authed || d.block !== blockName) return null;
      return d;
    } catch (_) { return null; }
  }
  function clearChecklistLocalDraft() {
    _restoredDraftKey = '';
    try { localStorage.removeItem(CHK_DRAFT_KEY); } catch (_) {}
    try { sessionStorage.removeItem(CHK_DRAFT_KEY); } catch (_) {}
  }
  function restoreChecklistDraftIfMatches(blockName) {
    if (!authed || !blockName) return;
    const rKey = getTodayISO() + '|' + authed + '|' + blockName;
    if (_restoredDraftKey === rKey) return;
    _restoredDraftKey = rKey;
    const d = loadChecklistLocalDraft(blockName);
    if (!d) return;
    if (typeof d.stepIdx === 'number' && d.stepIdx >= 0) stepIdx = d.stepIdx;
    confirmFinish = !!d.confirmFinish;
    if (d.photos && typeof d.photos === 'object') {
      Object.keys(d.photos).forEach((k) => {
        if (!stepPhotos[k] && d.photos[k]) stepPhotos[k] = d.photos[k];
      });
    }
  }

  function syncBusyEditingFlag() {
    const ae = document.activeElement;
    const isInput = !!(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
    const mb = document.getElementById('modal-bg');
    const modalOpen = !!(mb && mb.classList.contains('open'));
    window.__COFFEE_BUSY_EDITING__ = !!(activePhotoUploads > 0 || loginPending || modalOpen || isInput);
  }
  document.addEventListener('focusin', syncBusyEditingFlag, true);
  document.addEventListener('focusout', () => setTimeout(syncBusyEditingFlag, 80), true);

  initTheme('btn-theme');
  function openModal(t, h) {
    _modalTriggerEl = document.activeElement;
    document.getElementById('modal-title').textContent = t;
    const bodyEl = document.getElementById('modal-body');
    bodyEl.innerHTML = h;
    document.getElementById('modal-bg').classList.add('open');
    syncBusyEditingFlag();
    const firstFocus = bodyEl.querySelector('input,select,textarea,button');
    if (firstFocus) { try { firstFocus.focus(); } catch (_) {} }
    try { const tgB = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.BackButton; if (tgB) { if (!window._tgBackBtnBound) { window._tgBackBtnBound = true; tgB.onClick(() => { const mb = document.getElementById('modal-bg'); if (mb && mb.classList.contains('open')) closeModal(); }); } tgB.show(); } } catch (_) {}
  }
  let _pendingSyncRender = false;
  function closeModal() {
    document.getElementById('modal-bg').classList.remove('open');
    syncBusyEditingFlag();
    if (_modalTriggerEl && typeof _modalTriggerEl.focus === 'function') {
      try { _modalTriggerEl.focus(); } catch (_) {}
    }
    _modalTriggerEl = null;
    try { const tgB = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.BackButton; if (tgB) tgB.hide(); } catch (_) {}
    if (_pendingSyncRender) {
      _pendingSyncRender = false;
      render();
    }
  }
  function appConfirm(title, message, okLabel, isDanger) {
    if (window.CoffeeShared && window.CoffeeShared.appConfirm) {
      return window.CoffeeShared.appConfirm(title, message, okLabel, isDanger);
    }
    return Promise.resolve(false);
  }
  document.getElementById('modal-close').onclick = closeModal;
  if (window.CoffeeFluid) {
    window.CoffeeFluid.initFluidPress();
    window.CoffeeFluid.bindFluidSheet(document.getElementById('modal-bg'), document.querySelector('#modal-bg .modal-card'), {
      canDismiss: () => true,
      onDismiss: () => closeModal()
    });
  }
  document.addEventListener('keydown', (e) => {
    const mb = document.getElementById('modal-bg');
    const modalOpen = !!(mb && mb.classList.contains('open'));
    if (e.key === 'Escape' && document.getElementById('app-confirm-overlay')) return;
    if (e.key === 'Escape' && modalOpen) { closeModal(); return; }
    if (!authed && !modalOpen && !loginPending) {
      const ae = document.activeElement;
      if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
      if (/^[0-9]$/.test(e.key) && pinBuf.length < 12) { loginErrorMsg = ''; pinBuf += e.key; render(); }
      else if (e.key === 'Backspace' && pinBuf.length > 0) { loginErrorMsg = ''; pinBuf = pinBuf.slice(0, -1); render(); }
      else if (e.key === 'Enter' && pinBuf.length >= 4) { tryLogin(); }
    }
  });
  document.getElementById('modal-bg').onclick = (e) => { if (e.target.id === 'modal-bg') closeModal(); };

  function activeStaff() { return state.staff.filter(s=>s.active!==false); }
  function getSt(nm) { return state.staff.find(s=>s.name===nm); }
  function normTaskKey(title) {
    if (window.CoffeeShared && window.CoffeeShared.normTaskKey) return window.CoffeeShared.normTaskKey(title);
    return String(title || '').toLowerCase().replace(/(?:^|[^a-zа-яё0-9_])фото(?=$|[^a-zа-яё0-9_])/gi, ' ').replace(/[+\-—·•:().,!?]+/g, ' ').replace(/\s+/g, ' ').trim();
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
  function isIncidentResolved(inc) {
    return /реш|закр|resolved|closed/i.test(String((inc && inc.status) || ''));
  }
  function normBlkName(s) {
    if (window.CoffeeStandards002 && window.CoffeeStandards002.normBlockName002) {
      return window.CoffeeStandards002.normBlockName002(s);
    }
    return String(s || '').trim().toLowerCase().replace(/[\s\-–—]+/g, ' ');
  }
  function getStdFlags002() {
    if (window.CoffeeStandards002 && window.CoffeeStandards002.getStandardFlags) {
      return window.CoffeeStandards002.getStandardFlags(state.standardFlags002);
    }
    return { DISCIPLINE_TARGET_PCT: 90, GRINDER_COUNTERS_MODE: 'house_only', WC_LINECHECK_MEDIA: 'photo', GOOD_DEEDS_SATURDAY_ENABLED: true };
  }
  function getEffWin002(b) {
    const wd = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][new Date().getDay()];
    if (window.CoffeeStandards002 && window.CoffeeStandards002.getEffectiveBlockWindow) {
      return window.CoffeeStandards002.getEffectiveBlockWindow(b, wd);
    }
    return { openTime: (b && b.openTime) || '07:00', deadline: (b && b.deadline) || '23:59' };
  }
  function namesMatchStaff(a, b) {
    const sa = String(a || '').trim().toLowerCase().replace(/[«»"'()]/g, '');
    const sb = String(b || '').trim().toLowerCase().replace(/[«»"'()]/g, '');
    if (!sa || !sb) return false;
    if (sa === sb || sa.includes(sb) || sb.includes(sa)) return true;
    const fa = sa.split(/\s+/)[0];
    const fb = sb.split(/\s+/)[0];
    return !!(fa && fb && fa === fb);
  }
  function getEffectiveAssignee(b) {
    if (!b) return '';
    const today = getTodayISO();
    const ov = (state.dailyOverrides && state.dailyOverrides[today]) || null;
    const ovMap = (ov && ov.assignees && typeof ov.assignees === 'object') ? ov.assignees : {};
    const target = normBlkName(b.name);
    const keys = Object.keys(ovMap);
    for (let i = 0; i < keys.length; i++) {
      if (normBlkName(keys[i]) === target) {
        const val = String(ovMap[keys[i]] || '').trim();
        if (val === '__SHIFT__') return '';
        if (val) return val;
      }
    }
    return String(b.assignee || '').trim();
  }
  function isAuthedOnShiftToday() {
    if (!authed) return false;
    const today = getTodayISO();
    const ov = (state.dailyOverrides && state.dailyOverrides[today]) || null;
    if (ov && Array.isArray(ov.roster) && ov.roster.length) {
      return ov.roster.some(n => namesMatchStaff(n, authed));
    }
    if (Array.isArray(state.todayShiftStaff) && state.todayShiftStaff.length) {
      return state.todayShiftStaff.some(n => namesMatchStaff(n, authed));
    }
    if (state.todayDayOff === true) return false;
    const wd = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][new Date().getDay()];
    const dayPlan = (state.plans || []).find(p => p && p.day === wd);
    const rawR = String((dayPlan && dayPlan.roster) || '').trim();
    if (/^выходной$/i.test(rawR)) return false;
    const cleaned = rawR.replace(/\([^)]*\)/g, ' ').trim();
    if (!cleaned) return true;
    const parts = cleaned.split(/[,;/+&]+/).map(x => x.trim()).filter(Boolean);
    return !parts.length || parts.some(n => namesMatchStaff(n, authed));
  }
  function findDoneToday(blk, blkObj) {
    const target = normBlkName(blk);
    if (!target) return null;
    const effA = blkObj ? getEffectiveAssignee(blkObj) : '';
    const todayLocal = getTodayISO();
    const todaySrv = String(state.serverDate || '').slice(0, 10);
    const match = (state.checklists || []).find((c) => {
      if (!c) return false;
      const cd = String(c.date || '').slice(0, 10);
      if (cd !== todayLocal && (!todaySrv || cd !== todaySrv)) return false;
      if (normBlkName(c.block) !== target) return false;
      if (effA && !namesMatchStaff(c.who, effA)) return false;
      return true;
    });
    if (match) return match;
    if (effA && state.completedByBlockAndWho && typeof state.completedByBlockAndWho === 'object') {
      const byKeys = Object.keys(state.completedByBlockAndWho);
      for (let i = 0; i < byKeys.length; i++) {
        const rec = state.completedByBlockAndWho[byKeys[i]];
        if (!rec) continue;
        const kBlk = normBlkName(byKeys[i].split('|')[0]);
        if (kBlk === target && namesMatchStaff(rec.who, effA) && (!rec.date || rec.date === todayLocal || rec.date === todaySrv)) {
          return rec;
        }
      }
      return null;
    }
    if (state.shiftCompletedBlocksToday && typeof state.shiftCompletedBlocksToday === 'object') {
      const keys = Object.keys(state.shiftCompletedBlocksToday);
      for (let i = 0; i < keys.length; i++) {
        if (normBlkName(keys[i]) === target) {
          const rec = state.shiftCompletedBlocksToday[keys[i]];
          if (rec && (!rec.date || rec.date === todayLocal || rec.date === todaySrv)) {
            if (effA && !namesMatchStaff(rec.who, effA)) continue;
            return rec;
          }
        }
      }
    }
    return null;
  }
  function isDoneToday(blk, blkObj) { return !!findDoneToday(blk, blkObj); }
  function isBlockScheduledForBarista(b) {
    if (!b || b.active === false) return false;
    const isForced = !!(state.extensions && state.extensions[b.name] && state.extensions[b.name].forceOpen);
    if (!isForced && blockTasks(b.name).length === 0) return false;
    const st = String(b.scheduleType || 'daily').trim().toLowerCase();
    if (st === 'weekly' && Array.isArray(b.scheduleDays) && b.scheduleDays.length) {
      const wd = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][new Date().getDay()];
      if (!b.scheduleDays.includes(wd)) return false;
    }
    if (st === 'date' && b.scheduleDate) {
      if (String(b.scheduleDate).slice(0, 10) !== getTodayISO()) return false;
    }
    const effAssignee = getEffectiveAssignee(b);
    if (effAssignee) {
      return !!(authed && namesMatchStaff(authed, effAssignee));
    }
    return isAuthedOnShiftToday();
  }
  function getBlkSt(b) {
    if (!b || b.active === false) return { code:'off', label:'Отключён', cls:'', open:false };
    if (!isBlockScheduledForBarista(b)) {
      const effAssignee = getEffectiveAssignee(b);
      const wrongUser = !!(effAssignee && authed && !namesMatchStaff(authed, effAssignee));
      const lbl = wrongUser
        ? ('Назначен: ' + effAssignee)
        : (b.scheduleType === 'date' && b.scheduleDate ? ('На дату ' + b.scheduleDate) : 'Не по графику сегодня');
      return { open: false, code: 'sched', cls: '', label: lbl };
    }
    const doneRec = authed ? findDoneToday(b.name, b) : null;
    if (doneRec) {
      const meta = [doneRec.time, doneRec.who].filter(Boolean).join(' · ');
      return { code:'done', label: (doneRec.isLate ? 'Выполнено с опозд.' : 'Выполнено') + (meta ? ' (' + meta + ')' : ''), cls: doneRec.isLate ? 'warn' : 'good', open:false };
    }
    if (state.extensions[b.name] && state.extensions[b.name].forceOpen) return { code:'open', label:'Открыт админом', cls:'good', open:true };
    const now = toMin(window.CoffeeCloudV94 ? window.CoffeeCloudV94.localHHMM() : (state.simTime || '13:25'));
    const effWin = getEffWin002(b);
    if (now < toMin(effWin.openTime)) return { code:'soon', label:'С ' + effWin.openTime, cls:'', open:false };
    if (now > toMin(effWin.deadline)) return { code:'closed', label:'Закрыт', cls:'bad', open:false };
    return { code:'open', label:'До ' + effWin.deadline, cls:'accent', open:true };
  }
  function ensureBlk() {
    const nc = state.blocks.filter(b=>!b.isCash && b.active!==false);
    if (activeBlock) {
      const c = nc.find(b=>b.name===activeBlock);
      if (c && getBlkSt(c).open) { restoreChecklistDraftIfMatches(c.name); return c; }
    }
    const f = nc.find(b=>getBlkSt(b).open);
    activeBlock = f ? f.name : null;
    stepIdx = 0;
    if (f) restoreChecklistDraftIfMatches(f.name);
    return f || null;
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
    if (window.CoffeeCameraV94) { window.CoffeeCameraV94.prewarm({ keepAlive: false }); }
    if (typeof terminalCloudLoop !== 'undefined' && terminalCloudLoop && terminalCloudLoop.pullNow) {
      terminalCloudLoop.pullNow(true);
    }
    render();
  }

  async function runAutoLogin() {
    if (authed || _autoLoginInFlight || !window.CoffeeCloudV93) return;
    _autoLoginInFlight = true;
    autoLoginTried = true;
    try {
      const res = await window.CoffeeCloudV93.autoLoginEmployee(state);
      if (res && res.ok && res.staffName && (!res.role || res.role === 'staff')) {
        completeStaffSignIn(res.staffName, res.checkedInAt, res.welcomeMessage, res.tgId);
      }
    } finally {
      _autoLoginInFlight = false;
    }
  }

  let loginPending = false;
  let loginErrorMsg = '';
  let activePhotoUploads = 0;
  function pluralFiles(n) {
    return (window.CoffeeShared && window.CoffeeShared.pluralFiles) ? window.CoffeeShared.pluralFiles(n) : (n + ' файлов');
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
    const narrow = typeof window !== 'undefined' && (window.innerWidth <= 440 || (typeof document !== 'undefined' && document.documentElement.classList.contains('is-tg-webapp')));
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
    if (/SERVER_BUSY|LOCK/i.test(raw)) return 'Сервер занят, повторите через пару секунд';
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
    // Вход по PIN разрешён без ограничения по Telegram ID — сотрудник может войти с любого устройства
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
        loginErrorMsg = formatAuthError(res);
        showToast(loginErrorMsg);
        return;
      }
      loginErrorMsg = '';
      const srvTime = (res.checkedInAt) || window.CoffeeCloudV93.localHHMM();
      const srvMsg = res.welcomeMessage || '';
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
    document.body.classList.toggle('term-locked', !authed);
    if (!state.location || state.location === 'Кофейня №1') state.location = 'ILLY';
    document.getElementById('hdr-loc').textContent = state.location;
    updateSyncPill();
    const _hc = document.getElementById('hdr-clock'); if (_hc) _hc.textContent = (window.CoffeeCloudV93 ? window.CoffeeCloudV93.localHHMM() : (state.simTime || '13:25'));
    const body = document.getElementById('body'), nav = document.getElementById('bnav'), uc = document.getElementById('user-ctl');

    if (!authed) {
      nav.style.display = 'none'; uc.innerHTML = '';
      const tgu = window.CoffeeCloudV93 ? window.CoffeeCloudV93.getTelegramUser() : null;
      const liveTg = tgu ? tgu.id : '';
      const liveUser = (tgu && tgu.username) ? String(tgu.username).replace(/^@+/, '').trim().toLowerCase() : '';
      const staffList = activeStaff();
      const bound = (liveTg || liveUser) ? staffList.find(s => {
        if (!s || !s.tgId) return false;
        const cleanSaved = String(s.tgId).replace(/^TG-/i, '').replace(/^@+/, '').trim().toLowerCase();
        if (liveTg && cleanSaved === liveTg.replace(/^TG-/i, '').trim().toLowerCase()) return true;
        if (liveUser && cleanSaved === liveUser) return true;
        return false;
      }) : null;
      const names = staffList.map(s=>s.name);
      if (!names.includes(pickStaff)) pickStaff = (bound && bound.name) || names[0] || '';
      const hasStaff = names.length > 0;
      body.innerHTML = `
        <div class="step-card" id="staff-login-card">
          <div class="step-counter"><span>Терминал бариста</span><span>${liveUser ? ('@' + esc(liveUser)) : (liveTg ? 'Telegram' : 'Вход по PIN')}</span></div>
          <h2 class="step-title">${bound?'Привет, '+esc(bound.name):'Вход в смену'}</h2>
          ${hasStaff ? `
            <div class="field">
              <label>Сотрудник (${names.length})</label>
              <select id="st-sel">${optList(names, pickStaff)}</select>
            </div>
          ` : `
            <div class="card-soft" style="margin-bottom:12px;text-align:center;font-size:13px;color:${state.syncError ? 'var(--bad)' : 'var(--muted)'};">
              ${state.syncError ? ('⚠️ Не удалось загрузить список сотрудников: ' + esc(String(state.syncError).slice(0, 120))) : 'Список сотрудников загружается из Google Таблицы...'}
              <div style="margin-top:8px;"><button type="button" class="chip-btn" id="btn-reload-staff">🔄 Обновить список сотрудников</button></div>
            </div>
          `}
          ${loginErrorMsg ? `<div id="login-err-box" style="margin:0 0 10px;padding:9px 12px;border-radius:12px;background:rgba(217,45,32,.12);border:1px solid rgba(217,45,32,.35);color:var(--bad);font-size:12.5px;font-weight:600;text-align:center;">⚠️ ${esc(loginErrorMsg)}</div>` : ''}
          <div class="pin-dots">${Array.from({length: Math.max(4, pinBuf.length)}, (_, i) => `<span class="pin-dot ${pinBuf.length>i?'filled':''}"></span>`).join('')}</div>
          <div style="text-align:center;font-size:12px;color:var(--muted);margin-bottom:8px;">${loginPending ? 'Проверка PIN на сервере...' : (hasStaff ? 'Введите PIN (4+ цифр) и нажмите ✓' : 'Дождитесь загрузки списка сотрудников')}</div>
          <div class="pin-pad">${['1','2','3','4','5','6','7','8','9','⌫','0','✓'].map(k=>`<button type="button" class="pin-key" data-k="${k}" ${(loginPending || !hasStaff)?'disabled':''}>${k}</button>`).join('')}</div>
          <div style="margin-top:14px;padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;">
            <button type="button" class="chip-btn" id="btn-login-refresh-staff" style="padding:5px 10px;font-size:12px;">🔄 Обновить список</button>
            <a href="dashboard.html" style="color:var(--accent);font-weight:600;text-decoration:none;">Панель владельца →</a>
          </div>
        </div>`;
      const ss = document.getElementById('st-sel');
      if (ss) ss.onchange = e => { pickStaff = e.target.value; pinBuf=''; loginErrorMsg=''; render(); };
      const reloadStaffFn = async () => {
        loginErrorMsg = '';
        showToast('🔄 Обновление списка сотрудников...');
        if (terminalCloudLoop && terminalCloudLoop.pullNow) await terminalCloudLoop.pullNow(true);
        render();
      };
      const rlBtn = document.getElementById('btn-reload-staff');
      if (rlBtn) rlBtn.onclick = reloadStaffFn;
      const rlBtn2 = document.getElementById('btn-login-refresh-staff');
      if (rlBtn2) rlBtn2.onclick = reloadStaffFn;
      body.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
        if (loginPending || !hasStaff) return;
        const k = b.dataset.k;
        loginErrorMsg = '';
        if (k==='⌫') { pinBuf = pinBuf.slice(0,-1); render(); return; }
        if (k==='✓') { tryLogin(); return; }
        if (pinBuf.length < 12) { pinBuf += k; render(); }
      });
      return;
    }

    nav.style.display = 'grid';
    document.querySelectorAll('#bnav button').forEach(b=>b.classList.toggle('active', b.dataset.t===tab));
    if (window.CoffeeFluid && typeof window.CoffeeFluid.syncFluidTabbar === 'function') {
      requestAnimationFrame(() => window.CoffeeFluid.syncFluidTabbar(nav));
    }
    const _npOn = !(state.myNotifPrefs && state.myNotifPrefs.enabled === false);
    const doLogoutShift = async () => {
      if (!(await appConfirm('Завершить смену?', 'Выйти из аккаунта «' + (authed || 'Бариста') + '» и отметить завершение смены?', 'Выйти', false))) return;
      const prevName = authed;
      if (window.CoffeeCameraV94) window.CoffeeCameraV94.stop();
      if (window.CoffeeCloudV93) {
        try { await window.CoffeeCloudV93.checkOutStaff(prevName); } catch (_) {}
        if (window.CoffeeCloudV93.authLogout) await window.CoffeeCloudV93.authLogout('staff');
      }
      if (state.staffPresence && state.staffPresence[prevName]) state.staffPresence[prevName].status = 'off_shift';
      authed = null; checkedInAt = ''; welcomeBanner = ''; pinBuf = '';
      stepPhotos = {}; stepPhotoPromises = {}; activeBlock = null; stepIdx = 0; confirmFinish = false; finishedBlock = ''; cashDraft = null;
      try { sessionStorage.removeItem('coffee_illy_cash_draft_v1'); } catch (_) {}
      closeModal(); render();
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
      const schedBlocks = nc.filter(b => isBlockScheduledForBarista(b));
      const doneCnt = schedBlocks.filter(b=>isDoneToday(b.name, b)).length;
      const curBlk = finishedBlock ? null : ensureBlk();

      // Screenshot 1: Таймлайн + clean ▾ chevron (strictly personal/on-shift blocks only)
      let h = `<button class="chip-btn" id="tg-st" style="width:100%;justify-content:space-between;padding:11px 16px;"><span>Таймлайн (${doneCnt}/${schedBlocks.length})</span><span style="font-size:14px;">${stagesOpen?'▴':'▾'}</span></button>`;
      if (stagesOpen) {
        h += `<div class="stack">` + (schedBlocks.length ? schedBlocks.map(b => {
          const st = getBlkSt(b);
          const effA = getEffectiveAssignee(b);
          const ew = getEffWin002(b);
          return `<div class="card-soft" style="display:flex;justify-content:space-between;align-items:center;gap:8px;"><div><b>${esc(b.name)}</b> <span style="font-size:12px;color:var(--muted);">(${blockTasks(b.name).length})</span> ${effA?'<span class="badge accent">👤 Личный</span>':''}<div style="font-size:11.5px;color:var(--muted);">${ew.openTime}–${ew.deadline} · ${st.label}</div></div>${st.open?`<button class="chip-btn accent" data-pk="${esc(b.name)}">Открыть</button>`:`<span class="badge ${st.cls}">${st.code==='done'?'✓':'🔒'}</span>`}</div>`;
        }).join('') : `<div class="card-soft" style="text-align:center;font-size:13px;color:var(--muted);">${isAuthedOnShiftToday()?'На сегодня нет назначенных чек-листов':'Сегодня вы не в смене по графику'}</div>`) + `</div>`;
      }

      if (finishedBlock) {
        // Explicit completion screen — NEVER auto-jumps to next checklist!
        const nextOpen = schedBlocks.find(b => getBlkSt(b).open);
        h += `<div class="step-card" style="text-align:center;padding:28px 18px;">
          <div style="font-size:36px;">✅</div>
          <h3 class="step-title">Чек-лист «${esc(finishedBlock)}» завершён</h3>
          <div style="font-size:13px;color:var(--muted);">Данные и медиа синхронизированы с Google Таблицей.</div>
          <button class="btn-lg primary" id="fin-timeline">Открыть таймлайн</button>
          ${nextOpen ? `<button class="btn-lg soft" id="fin-next">Перейти к «${esc(nextOpen.name)}»</button>` : ''}
        </div>`;
      } else if (!curBlk) {
        h += `<div class="step-card" style="text-align:center;padding:28px 18px;"><div style="font-size:30px;">☕</div><div class="step-title">${schedBlocks.length ? 'Нет активных чек-листов' : (isAuthedOnShiftToday() ? 'На сегодня нет чек-листов' : 'Сегодня у вас выходной по графику')}</div></div>`;
      } else {
        const tasks = blockTasks(curBlk.name);
        if (confirmFinish) {
          // Screenshots 4 & 5: Dedicated confirmation step before finishing checklist
          const mediaCount = tasks.filter(tk => !!stepPhotos[curBlk.name+':'+tk.id]).length;
          h += `<div class="step-card" style="text-align:center;padding:24px 18px;">
            <div class="step-counter"><span>${esc(curBlk.name)}</span><span>Финал</span></div>
            <div class="pbar good"><div style="width:100%"></div></div>
            <h3 class="step-title" style="margin-top:6px;">Завершить чек-лист?</h3>
            <div style="font-size:12.5px;color:var(--warn);font-weight:600;margin:4px 0 8px;">⚠️ Чек-лист ещё не отправлен — нажмите кнопку ниже</div>
            <div style="font-size:13px;color:var(--muted);">Пройдено пунктов: <b>${tasks.length}</b> · Фото/видео: <b>${mediaCount}</b></div>
            ${activePhotoUploads > 0 ? '<div style="font-size:12px;color:var(--accent);margin-top:4px;">☁ Фото догружается в фоне — можно нажимать, отправится автоматически</div>' : ''}
            <button class="btn-lg primary" id="b-confirm-yes">✓ Да, сдать чек-лист</button>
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
              if (window.CoffeeShared && window.CoffeeShared.safeMediaUrl) return window.CoffeeShared.safeMediaUrl(u);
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
            const isOpeningWarn = normBlkName(curBlk.name) === 'открытие';
            const stdFlagsNow = getStdFlags002();
            const isWcVideoHint = (stdFlagsNow.WC_LINECHECK_MEDIA === 'video_3s') && (task.mediaKind === 'wc_linecheck' || task.mediaKind === 'wc_sunday' || /санузел/i.test(String(task.title || '')));
            const mediaHintTxt = isWcVideoHint
              ? (task.mediaKind === 'wc_sunday' || /воскресн/i.test(curBlk.name) ? '🎬 По стандарту СУ-01: запишите видео 5–7 сек' : '🎬 По стандарту СУ-01: запишите видео 2–3 сек')
              : 'Только живая камера · без галереи';
            h += (isOpeningWarn ? `<div class="card-soft" style="border:1.5px solid var(--warn);background:var(--warn-soft);font-size:12.5px;font-weight:700;color:var(--ink);">⚠️ Свет и оборудование включаем по очереди, не всё сразу — иначе выбьет автоматы.</div>` : '') +
              `<div class="step-card">
              <div class="step-counter"><span>${esc(curBlk.name)}</span><span>Шаг ${idx+1} из ${tasks.length}</span></div>
              <div class="pbar"><div style="width:${Math.round(((idx+1)/tasks.length)*100)}%"></div></div>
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
              ):'<button class="chip-btn accent" id="b-ph" style="padding:10px 18px;"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/></svg> '+(isWcVideoHint?'Видео / Фото':'Фото / Видео (до 15с)')+'</button><div style="font-size:11.5px;color:var(--muted);">'+mediaHintTxt+'</div>'}</div>`:''}
              <div class="step-actions-row">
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
      body.querySelectorAll('[data-pk]').forEach(b=>b.onclick=()=>{ activeBlock=b.dataset.pk; finishedBlock=''; confirmFinish=false; stepIdx=0; instOpen=true; stagesOpen=false; restoreChecklistDraftIfMatches(activeBlock); render(); });
      const ft = document.getElementById('fin-timeline'); if (ft) ft.onclick = () => { stagesOpen = true; render(); };
      const fnx = document.getElementById('fin-next'); if (fnx) fnx.onclick = () => {
        const nextOpen = schedBlocks.find(b => getBlkSt(b).open);
        if (nextOpen) { activeBlock = nextOpen.name; finishedBlock = ''; confirmFinish = false; stepIdx = 0; instOpen = true; restoreChecklistDraftIfMatches(activeBlock); render(); }
      };
      const bi = document.getElementById('b-inst'); if (bi) bi.onclick = () => { instOpen = !instOpen; render(); };
      const bp = document.getElementById('b-ph'); if (bp && curBlk) {
        const t = blockTasks(curBlk.name)[Math.min(stepIdx, blockTasks(curBlk.name).length-1)];
        bp.onclick = () => {
          const key = curBlk.name + ':' + t.id;
          const isSelfie = /селфи|selfie/i.test(String(t.title || ''));
          if (window.CoffeeCameraV94) {
            window.CoffeeCameraV94.open({
              title: t.title || 'Камера',
              preferFront: isSelfie,
              onCaptured: async (dataUri, meta) => {
                const mType = (meta && meta.mediaType) || (String(dataUri||'').startsWith('data:video/') ? 'video' : 'image');
                const preOpId = (window.CoffeeCloudV94 && window.CoffeeCloudV94.createOpId) ? window.CoffeeCloudV94.createOpId('ph') : ('ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
                const blkSnapshot = curBlk.name;
                stepPhotos[key] = Object.assign({}, stepPhotos[key] || {}, { preview: dataUri, mediaType: mType, uploading: true, url: '', photoOpId: preOpId });
                saveChecklistLocalDraft();
                showToast(mType === 'video' ? '☁ Сохранение видео…' : '☁ Сохранение фото…');
                syncBusyEditingFlag();
                render();
                if (window.CoffeeCloudV94) {
                  activePhotoUploads++;
                  syncBusyEditingFlag();
                  const upProm = (async () => {
                    try {
                      const up = await window.CoffeeCloudV94.uploadMediaToDrive({
                        dataUri: dataUri,
                        userName: authed || 'Бариста',
                        block: blkSnapshot,
                        taskId: t.id,
                        kind: mType === 'video' ? 'checklist_video' : 'checklist',
                        operationId: preOpId
                      });
                      stepPhotos[key] = Object.assign({}, stepPhotos[key] || {}, {
                        preview: dataUri,
                        mediaType: mType,
                        uploading: false,
                        url: (up && up.url) || '',
                        fileId: (up && up.fileId) || '',
                        photoOpId: (up && up.operationId) || preOpId,
                        queued: !!(up && up.queued)
                      });
                      saveChecklistLocalDraft();
                      showToast(mType === 'video' ? '✓ Видео сохранено' : '✓ Фото сохранено');
                    } catch (_) {
                      stepPhotos[key] = Object.assign({}, stepPhotos[key] || {}, { preview: dataUri, mediaType: mType, uploading: false, url: '', photoOpId: preOpId, queued: true });
                      saveChecklistLocalDraft();
                      showToast('⚠️ Фото сохранено локально (проверьте интернет)');
                    } finally {
                      activePhotoUploads = Math.max(0, activePhotoUploads - 1);
                      delete stepPhotoPromises[key];
                      syncBusyEditingFlag();
                    }
                  })();
                  stepPhotoPromises[key] = upProm;
                  await upProm;
                } else {
                  stepPhotos[key] = Object.assign({}, stepPhotos[key] || {}, { preview: dataUri, mediaType: mType, uploading: false, url: '', photoOpId: preOpId });
                  saveChecklistLocalDraft();
                }
                if (!confirmFinish && !submittingChecklist && !finishedBlock) render();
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
          saveChecklistLocalDraft();
          saveSharedState(state, authed, ''); render();
        } else {
          confirmFinish = true;
          saveChecklistLocalDraft();
          render();
        }
      };
      const bcy = document.getElementById('b-confirm-yes'); if (bcy && curBlk) bcy.onclick = async () => {
        if (bcy.disabled || submittingChecklist) return;
        submittingChecklist = true;
        bcy.disabled = true;
        const prevTxt = bcy.textContent;
        bcy.textContent = '⏳ Отправка в таблицу...';
        try {
          const tasks = blockTasks(curBlk.name);
          const pendingUploads = tasks.map(tk => stepPhotoPromises[curBlk.name + ':' + tk.id]).filter(Boolean);
          const _blkItems = tasks.map(tk => {
            const k = curBlk.name + ':' + tk.id;
            const p = stepPhotos[k];
            const opIdVal = (p && p.photoOpId) || '';
            return {
              id: tk.id,
              title: tk.title,
              photo_url: (p && p.url) || '',
              photoOpId: opIdVal,
              photo_op_id: opIdVal,
              isIncident: !!(p && p.isIncident),
              incidentReported: !!(p && p.incidentReported),
              incidentId: (p && p.incidentId) || ''
            };
          });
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
          clearChecklistLocalDraft();
          saveSharedState(state, authed, 'Сдан чек-лист «' + curBlk.name + '»');

          if (pendingUploads.length) {
            await Promise.race([
              Promise.allSettled(pendingUploads),
              new Promise(res => setTimeout(res, 6000))
            ]);
          }
          let syncedNow = false;
          if (window.CoffeeCloudV94 && window.CoffeeCloudV94.flushOutbox && navigator.onLine !== false) {
            try {
              const fl = await Promise.race([
                window.CoffeeCloudV94.flushOutbox(true),
                new Promise(res => setTimeout(() => res({ pending: 1 }), 8000))
              ]);
              syncedNow = !!(fl && fl.pending === 0);
            } catch (_) {}
          }
          finishedBlock = curBlk.name;
          confirmFinish = false;
          stepIdx = 0;
          showToast(syncedNow ? ('✓ Чек-лист «' + finishedBlock + '» сохранён в Google Таблице') : ('⏳ Чек-лист «' + finishedBlock + '» сохранён локально — отправится автоматически'));
          render();
        } finally {
          submittingChecklist = false;
          if (bcy && bcy.isConnected) { bcy.disabled = false; bcy.textContent = prevTxt; }
        }
      };
      const bcb = document.getElementById('b-confirm-back'); if (bcb) bcb.onclick = () => { confirmFinish = false; saveChecklistLocalDraft(); render(); };
      const bis = document.getElementById('b-is'); if (bis && curBlk) bis.onclick = () => {
        const tasks = blockTasks(curBlk.name);
        const t = tasks[Math.min(stepIdx, tasks.length - 1)];
        const stepKey = curBlk.name + ':' + t.id;
        const existingPh = stepPhotos[stepKey];
        const hasExistingPhoto = !!(existingPh && (existingPh.url || existingPh.dataUri));
        openModal('Проблема: ' + t.title, `
          <div class="field"><label>Срочность</label><select id="ip"><option>Критично</option><option>Терпит</option></select></div>
          <div class="field"><label>Описание проблемы</label><textarea id="it" rows="3" placeholder="Опишите, что случилось..." enterkeyhint="done"></textarea></div>
          <div class="card-soft" style="margin-bottom:12px;text-align:center;border:1px dashed var(--accent);">
            <div id="prob-ph-status" style="font-size:12.5px;color:${hasExistingPhoto?'var(--good)':'var(--muted)'};margin-bottom:8px;">
              ${hasExistingPhoto ? '✓ Фото уже снято для этой задачи' : '📸 Для фиксации проблемы обязательно сделайте фото — после отправки откроется следующая задача'}
            </div>
            <button type="button" class="btn-lg primary" id="prob-cam-send" style="width:100%;"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg> Сделать фото и отправить</button>
          </div>
          ${hasExistingPhoto ? '<button type="button" class="btn-lg" id="is" style="width:100%;background:var(--surface-2);">Отправить с текущим фото →</button>' : ''}
        `);

        function finalizeProblemAndAdvance(photoUrl, dataUri, photoOpId) {
          const incId = 'INC-' + Math.floor(100 + Math.random() * 899);
          const priorityVal = (document.getElementById('ip') && document.getElementById('ip').value) || 'Критично';
          const textVal = (document.getElementById('it') && document.getElementById('it').value.trim()) || 'Проблема по чек-листу';
          stepPhotos[stepKey] = Object.assign({}, stepPhotos[stepKey] || {}, {
            url: photoUrl || (existingPh && existingPh.url) || '',
            dataUri: dataUri || (existingPh && existingPh.dataUri) || '',
            photoOpId: photoOpId || (existingPh && existingPh.photoOpId) || '',
            isIncident: true,
            incidentId: incId,
            incidentReported: true
          });
          state.incidents.unshift({
            id: incId,
            date: getTodayISO(),
            time: (window.CoffeeCloudV94 ? window.CoffeeCloudV94.localHHMM() : '13:25'),
            block: curBlk.name,
            step: t.title,
            text: textVal,
            priority: priorityVal,
            status: 'Новая проблема',
            who: authed,
            owner: 'Администратор',
            photoUrl: photoUrl || (existingPh && existingPh.url) || '',
            photoOpId: photoOpId || (existingPh && existingPh.photoOpId) || ''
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
              const preOpId = (window.CoffeeCloudV94 && window.CoffeeCloudV94.createOpId) ? window.CoffeeCloudV94.createOpId('ph') : ('ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
              const incId = 'INC-' + Math.floor(100 + Math.random() * 899);
              const priorityVal = (document.getElementById('ip') && document.getElementById('ip').value) || 'Критично';
              const textVal = (document.getElementById('it') && document.getElementById('it').value.trim()) || 'Проблема по чек-листу';
              const blkName = curBlk.name;
              const taskTitle = t.title;
              const taskId = t.id;
              const actorName = authed || 'Бариста';

              stepPhotos[stepKey] = Object.assign({}, stepPhotos[stepKey] || {}, {
                url: '',
                preview: dataUri,
                dataUri: dataUri,
                photoOpId: preOpId,
                isIncident: true,
                incidentId: incId,
                incidentReported: true
              });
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
                photoUrl: '',
                photoOpId: preOpId
              });
              if (stepIdx < tasks.length - 1) {
                stepIdx++;
                instOpen = true;
                state.liveProgress[authed] = { block: blkName, done: stepIdx, total: tasks.length };
                if (window.CoffeeCloudV94 && window.CoffeeCloudV94.sendStepProgress) window.CoffeeCloudV94.sendStepProgress(authed, blkName, stepIdx, tasks.length);
              } else {
                confirmFinish = true;
              }
              saveChecklistLocalDraft();
              saveSharedState(state, authed, '');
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
                  photoUrl: '',
                  photo_url: '',
                  photo: '',
                  photoOpId: preOpId
                });
              }
              closeModal();
              showToast('✓ Проблема зафиксирована — следующая задача');
              render();

              (async () => {
                let uploadedUrl = '';
                try {
                  if (window.CoffeeCloudV94 && window.CoffeeCloudV94.uploadMediaToDrive) {
                    activePhotoUploads++;
                    syncBusyEditingFlag();
                    try {
                      const up = await window.CoffeeCloudV94.uploadMediaToDrive({
                        dataUri,
                        userName: actorName,
                        block: blkName,
                        taskId: taskId,
                        kind: mType === 'video' ? 'incident_video' : 'incident',
                        operationId: preOpId
                      });
                      uploadedUrl = (up && up.url) || '';
                    } finally {
                      activePhotoUploads = Math.max(0, activePhotoUploads - 1);
                      syncBusyEditingFlag();
                    }
                  }
                } catch (_) {}
                if (stepPhotos[stepKey] && uploadedUrl) {
                  stepPhotos[stepKey].url = uploadedUrl;
                  saveChecklistLocalDraft();
                }
                const incObj = (state.incidents || []).find(x => x.id === incId);
                if (incObj && uploadedUrl) incObj.photoUrl = uploadedUrl;
                saveSharedState(state, actorName, '');
              })();
            }
          });
        };

        const existingSubmitBtn = document.getElementById('is');
        if (existingSubmitBtn) existingSubmitBtn.onclick = () => {
          finalizeProblemAndAdvance((existingPh && existingPh.url) || '', (existingPh && existingPh.dataUri) || '');
        };
      };
      return;
    }

    if (tab === 'cash') {
      const CASH_DRAFT_KEY = 'coffee_illy_cash_draft_v1';
      const saveCashDraftStorage = (d) => {
        try {
          if (!d) return;
          const slim = Object.assign({}, d, { parsedBatch: null });
          const raw = JSON.stringify(slim);
          try { localStorage.setItem(CASH_DRAFT_KEY, raw); } catch (_) {
            try { sessionStorage.setItem(CASH_DRAFT_KEY, raw); } catch (__) {}
          }
        } catch (_) {}
      };
      const loadCashDraftStorage = (dt) => {
        try {
          let raw = '';
          try { raw = localStorage.getItem(CASH_DRAFT_KEY) || ''; } catch (_) {}
          if (!raw) try { raw = sessionStorage.getItem(CASH_DRAFT_KEY) || ''; } catch (_) {}
          if (!raw) return null;
          const parsed = JSON.parse(raw);
          return (parsed && parsed.date === dt) ? parsed : null;
        } catch (_) { return null; }
      };
      const clearCashDraftStorage = () => {
        try { localStorage.removeItem(CASH_DRAFT_KEY); } catch (_) {}
        try { sessionStorage.removeItem(CASH_DRAFT_KEY); } catch (_) {}
      };
      const cashToday = getTodayISO();
      const stdFlagsCash = getStdFlags002();
      const grinderBoth = stdFlagsCash.GRINDER_COUNTERS_MODE === 'both';
      const savedCashToday = (state.cash || []).find(x => String(x && x.date || '').slice(0, 10) === cashToday);
      const prevCashRow = (state.cash || []).find(x => x && String(x.date || '').slice(0, 10) < cashToday && x.counterEnd != null && x.counterEnd !== '');
      const prevHouseCounter = prevCashRow ? Number(prevCashRow.counterEnd) : (state.initCounter != null ? Number(state.initCounter) : null);
      if (!cashDraft || cashDraft.date !== cashToday) {
        const svBrk = (savedCashToday && savedCashToday.writeoffShotsBreakdown) || {};
        cashDraft = loadCashDraftStorage(cashToday) || {
          date: cashToday,
          c: savedCashToday && savedCashToday.cash != null ? String(savedCashToday.cash) : '',
          d: savedCashToday && savedCashToday.card != null ? String(savedCashToday.card) : '',
          k: savedCashToday && savedCashToday.checks != null ? String(savedCashToday.checks) : '',
          w: savedCashToday && savedCashToday.writeoff != null ? String(savedCashToday.writeoff) : '0',
          shStaff: svBrk.staff != null ? String(svBrk.staff) : '0',
          shPromo: svBrk.promo != null ? String(svBrk.promo) : '0',
          shCheck: svBrk.check != null ? String(svBrk.check) : '0',
          shOther: svBrk.other != null ? String(svBrk.other) : '0',
          gHouse: savedCashToday && savedCashToday.grinderHouseCounter != null ? String(savedCashToday.grinderHouseCounter) : (savedCashToday && savedCashToday.counterEnd != null ? String(savedCashToday.counterEnd) : ''),
          g2: savedCashToday && savedCashToday.grinderSecondCounter != null ? String(savedCashToday.grinderSecondCounter) : '',
          cOpen: savedCashToday && savedCashToday.cashOpening != null ? String(savedCashToday.cashOpening) : '',
          cEnc: savedCashToday && savedCashToday.cashEncashment != null ? String(savedCashToday.cashEncashment) : '',
          cFact: savedCashToday && savedCashToday.cashFact != null ? String(savedCashToday.cashFact) : '',
          secBarista: (savedCashToday && savedCashToday.secondBarista) || '',
          parsedBatch: null,
          zPhotoUrl: (savedCashToday && savedCashToday.zPhotoUrl) || '',
          zPhotoOpId: '',
          grinderPhotoUrl: (savedCashToday && savedCashToday.grinderPhotoUrl) || '',
          grinderPhotoOpId: '',
          grinder2PhotoUrl: (savedCashToday && savedCashToday.grinder2PhotoUrl) || '',
          grinder2PhotoOpId: ''
        };
      }
      body.innerHTML = `<div class="step-card">
        <div class="step-counter"><span>Закрытие кассы (22:00–23:59)</span><span>${esc(cashToday)}</span></div>
        <h3 class="step-title">Отчёт (${esc(authed)})</h3>
        <div class="grid-2"><div class="field"><label>Наличные (₽)</label><input id="cc" type="number" inputmode="decimal" enterkeyhint="done" min="0" placeholder="0" value="${esc(cashDraft.c)}"></div><div class="field"><label>Безнал (₽)</label><input id="cd" type="number" inputmode="decimal" enterkeyhint="done" min="0" placeholder="0" value="${esc(cashDraft.d)}"></div></div>
        <div class="grid-2"><div class="field"><label>Чеков</label><input id="ck" type="number" inputmode="numeric" enterkeyhint="done" min="0" placeholder="0" value="${esc(cashDraft.k)}"></div><div class="field"><label>Списания (₽)</label><input id="cw" type="number" inputmode="decimal" enterkeyhint="done" min="0" placeholder="0" value="${esc(cashDraft.w)}"></div></div>
        <div class="card-soft" style="margin:6px 0 8px;padding:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;">
            <b style="font-size:12.5px;">☕ Списано шотов (4 категории)</b>
            <span id="c-shots-sum" class="badge">Всего: 0</span>
          </div>
          <div class="grid-2" style="gap:6px;">
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Персонал</label><input id="c-sh-staff" type="number" inputmode="numeric" min="0" placeholder="0" value="${esc(cashDraft.shStaff || '0')}"></div>
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Акция</label><input id="c-sh-promo" type="number" inputmode="numeric" min="0" placeholder="0" value="${esc(cashDraft.shPromo || '0')}"></div>
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Проверка</label><input id="c-sh-check" type="number" inputmode="numeric" min="0" placeholder="0" value="${esc(cashDraft.shCheck || '0')}"></div>
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Прочее</label><input id="c-sh-other" type="number" inputmode="numeric" min="0" placeholder="0" value="${esc(cashDraft.shOther || '0')}"></div>
          </div>
        </div>
        <div class="card-soft" style="margin:6px 0 8px;padding:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;">
            <b style="font-size:12.5px;">⚙️ Счётчик гриндера «Хаус» 📸</b>
            <span id="c-grinder-delta" class="badge">${prevHouseCounter != null ? ('Пред: ' + prevHouseCounter) : '000–999'}</span>
          </div>
          <div class="${grinderBoth ? 'grid-2' : ''}" style="gap:6px;margin-bottom:8px;">
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Счётчик «Хаус» (0–999) *</label><input id="c-grinder-house" type="number" inputmode="numeric" min="0" max="999999" placeholder="Например: 012" value="${esc(cashDraft.gHouse || '')}"></div>
            ${grinderBoth ? `<div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Счётчик 2-й гриндер</label><input id="c-grinder-2" type="number" inputmode="numeric" min="0" max="999999" placeholder="0" value="${esc(cashDraft.g2 || '')}"></div>` : ''}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <button type="button" class="chip-btn accent" id="c-gphoto-btn">📷 Фото счётчика «Хаус» *</button>
            <span id="c-gphoto-st" style="font-size:11.5px;color:var(--muted);">${cashDraft.grinderPhotoUrl ? '✓ Фото счётчика сохранено' : (cashDraft.grinderPhotoOpId ? '✓ Снято (в очереди)' : 'Обязательно')}</span>
          </div>
          ${grinderBoth ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:6px;"><button type="button" class="chip-btn" id="c-gphoto2-btn">📷 Фото 2-го гриндера</button><span id="c-gphoto2-st" style="font-size:11.5px;color:var(--muted);">${cashDraft.grinder2PhotoUrl ? '✓ Сохранено' : (cashDraft.grinder2PhotoOpId ? '✓ В очереди' : 'Опционально')}</span></div>` : ''}
        </div>
        <div class="field" style="margin-bottom:8px;"><label style="font-size:12px;">👥 Второй бариста на смене (для сдвоенной смены в табеле)</label><select id="c-barista2"><option value="">— Работал(а) один(одна) —</option>${(state.staff || []).filter(s => s.active !== false && String(s.name || '').trim() && String(s.name || '').trim().toLowerCase() !== String(authed || '').trim().toLowerCase() && String(s.role || '').toLowerCase() !== 'администратор').map(s => `<option value="${esc(s.name)}" ${cashDraft.secBarista === s.name ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
        <div class="card-soft" style="margin:8px 0 10px;padding:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:6px;flex-wrap:wrap;">
            <b style="font-size:12.5px;">🧾 Сверка наличных и фото кассового отчёта *</b>
            <span id="c-diff-badge" class="badge">Введите факт в ящике</span>
          </div>
          <div class="grid-3" style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px;">
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Размен утром</label><input id="c-open" type="number" inputmode="decimal" min="0" placeholder="0" value="${esc(cashDraft.cOpen)}"></div>
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Инкассация</label><input id="c-enc" type="number" inputmode="decimal" min="0" placeholder="0" value="${esc(cashDraft.cEnc)}"></div>
            <div class="field" style="margin-bottom:0;"><label style="font-size:11px;">Факт в ящике</label><input id="c-fact" type="number" inputmode="decimal" min="0" placeholder="₽" value="${esc(cashDraft.cFact)}"></div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <button type="button" class="chip-btn accent" id="c-zphoto-btn">📷 Фото кассового отчёта *</button>
            <span id="c-zphoto-st" style="font-size:11.5px;color:var(--muted);">${cashDraft.zPhotoUrl ? '✓ Фото отчёта сохранено' : (cashDraft.zPhotoOpId ? '✓ Снято (в очереди)' : 'Обязательно')}</span>
          </div>
        </div>
        <div class="center-action-wrap">
          <label class="chip-btn accent" style="cursor:pointer;padding:10px 22px;">CSV / XLS<input id="t-csv-in" type="file" accept=".csv,.xls,.xlsx,text/csv" multiple style="display:none;"></label>
          <div id="t-csv-info" style="font-size:12px;color:var(--muted);margin-top:6px;text-align:center;">${cashDraft.parsedBatch && cashDraft.parsedBatch.summary ? ('✓ Распознано: ' + cashDraft.parsedBatch.summary.daysCount + ' дн. · ' + fmtRub(cashDraft.parsedBatch.summary.totalRevenue)) : ''}</div>
        </div>
        <button class="btn-lg primary" id="cs">Сохранить</button>
      </div>`;
      const syncCashDraftFromInputs = () => {
        if (!cashDraft) return;
        const g = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
        cashDraft.c = g('cc');
        cashDraft.d = g('cd');
        cashDraft.k = g('ck');
        cashDraft.w = g('cw');
        cashDraft.shStaff = g('c-sh-staff');
        cashDraft.shPromo = g('c-sh-promo');
        cashDraft.shCheck = g('c-sh-check');
        cashDraft.shOther = g('c-sh-other');
        cashDraft.gHouse = g('c-grinder-house');
        cashDraft.g2 = g('c-grinder-2');
        cashDraft.cOpen = g('c-open');
        cashDraft.cEnc = g('c-enc');
        cashDraft.cFact = g('c-fact');
        cashDraft.secBarista = g('c-barista2');
        saveCashDraftStorage(cashDraft);
      };
      const updateCashDiffUi = () => {
        syncCashDraftFromInputs();
        const shSumEl = document.getElementById('c-shots-sum');
        if (shSumEl) {
          const shSum = (Number(cashDraft.shStaff)||0) + (Number(cashDraft.shPromo)||0) + (Number(cashDraft.shCheck)||0) + (Number(cashDraft.shOther)||0);
          shSumEl.textContent = 'Всего: ' + shSum;
        }
        const gdEl = document.getElementById('c-grinder-delta');
        if (gdEl) {
          const gVal = (document.getElementById('c-grinder-house') || {}).value;
          const dlt = (gVal !== undefined && String(gVal).trim() !== '' && prevHouseCounter != null && window.CoffeeStandards002)
            ? window.CoffeeStandards002.calcCyclicCounterDelta(prevHouseCounter, Number(gVal))
            : null;
          gdEl.textContent = dlt !== null ? ('Δ +' + dlt + ' порц. (от ' + prevHouseCounter + ')') : (prevHouseCounter != null ? ('Пред: ' + prevHouseCounter) : '000–999');
        }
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
      updateCashDiffUi();
      ['cc','cd','ck','cw','c-open','c-enc','c-fact','c-sh-staff','c-sh-promo','c-sh-check','c-sh-other','c-grinder-house','c-grinder-2'].forEach(id => { const el = document.getElementById(id); if (el) el.oninput = updateCashDiffUi; });
      const bindCashPhotoBtn = (btnId, stId, title, taskId, kind, urlKey, opKey) => {
        const btn = document.getElementById(btnId);
        if (!btn) return;
        btn.onclick = () => {
          if (!window.CoffeeCameraV94) { showToast('Камера недоступна'); return; }
          window.CoffeeCameraV94.open({
            title: title,
            preferFront: false,
            onCaptured: async (dataUri) => {
              const stEl = document.getElementById(stId);
              const preOpId = (window.CoffeeCloudV94 && window.CoffeeCloudV94.createOpId) ? window.CoffeeCloudV94.createOpId('ph') : ('ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
              if (cashDraft) {
                cashDraft[opKey] = preOpId;
                saveCashDraftStorage(cashDraft);
              }
              if (stEl) stEl.textContent = '☁ Загрузка…';
              if (window.CoffeeCloudV94 && window.CoffeeCloudV94.uploadMediaToDrive) {
                activePhotoUploads++;
                syncBusyEditingFlag();
                updateSyncPill();
                try {
                  const up = await window.CoffeeCloudV94.uploadMediaToDrive({ dataUri, userName: authed || 'Бариста', block: 'Касса', taskId: taskId, kind: kind, operationId: preOpId });
                  if (cashDraft) {
                    cashDraft[urlKey] = (up && up.url) || '';
                    cashDraft[opKey] = (up && up.operationId) || preOpId;
                    saveCashDraftStorage(cashDraft);
                  }
                  if (stEl) stEl.textContent = (up && up.url) ? '✓ Фото сохранено' : '✓ Снято (в очереди)';
                  showToast('✓ ' + title + ' прикреплено');
                } catch (_) {
                  if (stEl) stEl.textContent = '⚠️ Сохранено локально';
                } finally {
                  activePhotoUploads = Math.max(0, activePhotoUploads - 1);
                  syncBusyEditingFlag();
                  updateSyncPill();
                }
              }
            }
          });
        };
      };
      bindCashPhotoBtn('c-gphoto-btn', 'c-gphoto-st', 'Фото счётчика «Хаус»', 'grinder_house', 'grinder_house', 'grinderPhotoUrl', 'grinderPhotoOpId');
      bindCashPhotoBtn('c-gphoto2-btn', 'c-gphoto2-st', 'Фото 2-го гриндера', 'grinder_2', 'grinder_2', 'grinder2PhotoUrl', 'grinder2PhotoOpId');
      const b2El = document.getElementById('c-barista2'); if (b2El) b2El.onchange = syncCashDraftFromInputs;
      const zpBtn = document.getElementById('c-zphoto-btn');
      if (zpBtn) zpBtn.onclick = () => {
        if (!window.CoffeeCameraV94) { showToast('Камера недоступна'); return; }
        window.CoffeeCameraV94.open({
          title: 'Фото Z-отчёта',
          preferFront: false,
          onCaptured: async (dataUri) => {
            const stEl = document.getElementById('c-zphoto-st');
            const preOpId = (window.CoffeeCloudV94 && window.CoffeeCloudV94.createOpId) ? window.CoffeeCloudV94.createOpId('ph') : ('ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
            if (cashDraft) {
              cashDraft.zPhotoOpId = preOpId;
              saveCashDraftStorage(cashDraft);
            }
            if (stEl) stEl.textContent = '☁ Загрузка Z-отчёта...';
            if (window.CoffeeCloudV94 && window.CoffeeCloudV94.uploadMediaToDrive) {
              activePhotoUploads++;
              syncBusyEditingFlag();
              updateSyncPill();
              try {
                const up = await window.CoffeeCloudV94.uploadMediaToDrive({ dataUri, userName: authed || 'Бариста', block: 'Касса', taskId: 'z_report', kind: 'z_report', operationId: preOpId });
                if (cashDraft) {
                  cashDraft.zPhotoUrl = (up && up.url) || '';
                  cashDraft.zPhotoOpId = (up && up.operationId) || preOpId;
                  saveCashDraftStorage(cashDraft);
                }
                if (stEl) stEl.textContent = (up && up.url) ? '✓ Фото Z-отчёта сохранено' : '✓ Снято (в очереди)';
                showToast('✓ Фото Z-отчёта прикреплено');
              } catch (_) {
                if (stEl) stEl.textContent = '⚠️ Сохранено локально';
              } finally {
                activePhotoUploads = Math.max(0, activePhotoUploads - 1);
                syncBusyEditingFlag();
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
          const errMsg = (batch.errors && batch.errors[0] && batch.errors[0].error) || 'Проверьте формат выписки (Транзакции / Продажи CSV)';
          if (info) info.textContent = '⚠️ ' + errMsg;
          openModal('Ошибка чтения выписки', `<div class="card-soft" style="border:1px solid var(--bad);font-size:13px;">${esc(errMsg)}</div>`);
          return;
        }
        const d0 = batch.days[batch.days.length - 1];
        document.getElementById('cc').value = d0.cash;
        document.getElementById('cd').value = d0.card;
        document.getElementById('ck').value = d0.checks;
        updateCashDiffUi();
        if (info) info.textContent = '✓ Распознано: ' + batch.summary.daysCount + ' дн. · ' + fmtRub(batch.summary.totalRevenue) + ' · Чеков: ' + batch.summary.totalChecks;
        openModal('Выписка кассы распознана ✓', `
          <div class="card-soft" style="margin-bottom:10px;border:1px solid var(--accent);">
            <div style="font-size:12px;color:var(--muted);">Файлов: ${batch.summary.filesCount} · Дней: ${batch.summary.daysCount}</div>
            <div style="font-size:20px;font-weight:800;margin:4px 0;">${fmtRub(batch.summary.totalRevenue)}</div>
            <div style="font-size:12.5px;">💵 Нал: <b>${fmtRub(batch.summary.totalCash)}</b> · 💳 Безнал/Моб.: <b>${fmtRub(batch.summary.totalCard)}</b></div>
            <div style="font-size:12.5px;margin-top:2px;">🧾 Чеков: <b>${batch.summary.totalChecks}</b> · ☕ Позиций: <b>${batch.summary.totalProducts}</b></div>
          </div>
          <div class="stack" style="max-height:220px;overflow-y:auto;margin-bottom:12px;">
            ${batch.days.map(d => `<div class="card-soft" style="font-size:12.5px;">
              <div><b>${esc(d.date)}</b> · ${esc(d.barista || authed)}</div>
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
        document.getElementById('csv-modal-fill').onclick = () => { closeModal(); showToast('Поля кассы заполнены из выписки'); };
        document.getElementById('csv-modal-save').onclick = async () => {
          const btn = document.getElementById('csv-modal-save');
          const curBatch = cashDraft && cashDraft.parsedBatch;
          if (!curBatch || !curBatch.days.length) return;
          if (btn) { btn.disabled = true; btn.textContent = '⏳ Сохраняем в таблицу...'; }
          const api = window.CoffeeCloudV94 || window.CoffeeCloudV93;
          const res = api && api.importPosBatch ? await api.importPosBatch(curBatch.days, 'sum') : { ok: false };
          if (res && res.ok) {
            curBatch.days.forEach(d => {
              const ex = state.cash.find(x => x.date === d.date);
              if (ex) { ex.cash = d.cash; ex.card = d.card; ex.revenue = d.revenue; ex.checks = d.checks; ex.barista = d.barista; ex.topItems = d.topItems; }
              else state.cash.unshift({ date: d.date, cash: d.cash, card: d.card, revenue: d.revenue, checks: d.checks, writeoff: 0, topItems: d.topItems, barista: d.barista });
            });
            saveSharedState(state, authed, 'Импорт выписки кассы: ' + fmtRub(curBatch.summary.totalRevenue));
            cashDraft = null;
            clearCashDraftStorage();
            closeModal();
            showToast('✓ Выписка загружена! Чеков: ' + (res.txAdded || 0));
            render();
          } else {
            if (btn) { btn.disabled = false; btn.textContent = '✓ Сохранить выписку в Google Таблицу'; }
            showToast('Ошибка загрузки: ' + ((res && res.error) || 'проверьте сеть'));
          }
        };
      };
      const csBtn = document.getElementById('cs');
      if (csBtn) csBtn.onclick = async () => {
        if (csBtn.disabled) return;
        csBtn.disabled = true;
        const prevCsTxt = csBtn.textContent;
        csBtn.textContent = '⏳ Сохранение...';
        try {
          if (document.activeElement) try { document.activeElement.blur(); } catch(_) {}
          const curBatch = cashDraft && cashDraft.parsedBatch;
          if (curBatch && curBatch.days.length && window.CoffeeCloudV94 && window.CoffeeCloudV94.importPosBatch) {
            const res = await window.CoffeeCloudV94.importPosBatch(curBatch.days, 'sum');
            if (res && res.ok) {
              curBatch.days.forEach(d => {
                const ex = state.cash.find(x => x.date === d.date);
                if (ex) { ex.cash = d.cash; ex.card = d.card; ex.revenue = d.revenue; ex.checks = d.checks; ex.barista = d.barista; }
                else state.cash.unshift({ date: d.date, cash: d.cash, card: d.card, revenue: d.revenue, checks: d.checks, writeoff: 0, topItems: d.topItems, barista: d.barista });
              });
              showToast('✓ Касса сохранена');
              cashDraft = null;
              clearCashDraftStorage();
              render();
              return;
            }
          }
          const c=Number(document.getElementById('cc').value)||0, d=Number(document.getElementById('cd').value)||0, k=Number(document.getElementById('ck').value)||0, w=Number(document.getElementById('cw').value)||0;
          const shStaff = Math.max(0, Math.round(Number((document.getElementById('c-sh-staff') || {}).value) || 0));
          const shPromo = Math.max(0, Math.round(Number((document.getElementById('c-sh-promo') || {}).value) || 0));
          const shCheck = Math.max(0, Math.round(Number((document.getElementById('c-sh-check') || {}).value) || 0));
          const shOther = Math.max(0, Math.round(Number((document.getElementById('c-sh-other') || {}).value) || 0));
          const woBreakdown = { staff: shStaff, promo: shPromo, check: shCheck, other: shOther };
          const woShotsTotal = shStaff + shPromo + shCheck + shOther;
          const gHouseRaw = String((document.getElementById('c-grinder-house') || {}).value || '').trim();
          const g2Raw = String((document.getElementById('c-grinder-2') || {}).value || '').trim();
          if (gHouseRaw === '') {
            showToast('⚠️ Укажите счётчик гриндера «Хаус»');
            return;
          }
          const zPhUrl = (cashDraft && cashDraft.zPhotoUrl) || (state.cash.find(x => x.date === cashToday) && state.cash.find(x => x.date === cashToday).zPhotoUrl) || '';
          const zPhOp = (cashDraft && cashDraft.zPhotoOpId) || '';
          if (!zPhUrl && !zPhOp) {
            showToast('⚠️ Сделайте фото кассового отчёта');
            return;
          }
          const gPhUrl = (cashDraft && cashDraft.grinderPhotoUrl) || (state.cash.find(x => x.date === cashToday) && state.cash.find(x => x.date === cashToday).grinderPhotoUrl) || '';
          const gPhOp = (cashDraft && cashDraft.grinderPhotoOpId) || '';
          if (!gPhUrl && !gPhOp) {
            showToast('⚠️ Сделайте фото счётчика гриндера «Хаус»');
            return;
          }
          const gHouseVal = Number(gHouseRaw);
          const g2Val = g2Raw !== '' ? Number(g2Raw) : null;
          const cOpen = Number((document.getElementById('c-open') || {}).value) || 0;
          const cEnc = Number((document.getElementById('c-enc') || {}).value) || 0;
          const factRaw = (document.getElementById('c-fact') || {}).value;
          const hasFact = (factRaw !== undefined && String(factRaw).trim() !== '');
          const cFact = hasFact ? (Number(factRaw) || 0) : null;
          const cDiff = hasFact ? Math.round((cFact - (cOpen + c - cEnc)) * 100) / 100 : null;
          const ex = state.cash.find(x => x.date === cashToday);
          const secBarista = String((document.getElementById('c-barista2') || {}).value || '').trim();
          const metaObj = {
            zPhotoUrl: zPhUrl,
            zPhotoOpId: zPhOp,
            grinderPhotoUrl: gPhUrl,
            grinderPhotoOpId: gPhOp,
            grinder2PhotoUrl: (cashDraft && cashDraft.grinder2PhotoUrl) || (ex && ex.grinder2PhotoUrl) || '',
            grinder2PhotoOpId: (cashDraft && cashDraft.grinder2PhotoOpId) || '',
            grinderHouseCounter: gHouseVal,
            grinderSecondCounter: g2Val,
            counterStart: prevHouseCounter != null ? prevHouseCounter : undefined,
            counterEnd: gHouseVal,
            writeoffShots: woShotsTotal,
            writeoffShotsBreakdown: woBreakdown,
            cashOpening: cOpen,
            cashEncashment: cEnc,
            cashFact: cFact,
            cashDiff: cDiff,
            secondBarista: secBarista
          };
          if (ex) { ex.cash=c; ex.card=d; ex.revenue=c+d; ex.checks=k; ex.writeoff=w; ex.barista=authed; Object.assign(ex, metaObj); }
          else state.cash.unshift(Object.assign({ date: cashToday, cash:c, card:d, revenue:c+d, checks:k, writeoff:w, topItems:'', barista:authed }, metaObj));
          saveSharedState(state, authed, 'Закрыта касса (' + cashToday + '): ' + fmtRub(c+d));
          cashDraft = null;
          clearCashDraftStorage();
          let cashSynced = false;
          if (window.CoffeeCloudV94 && window.CoffeeCloudV94.flushOutbox && navigator.onLine !== false) {
            try {
              const flC = await Promise.race([
                window.CoffeeCloudV94.flushOutbox(true),
                new Promise(res => setTimeout(() => res({ pending: 1 }), 5000))
              ]);
              cashSynced = !!(flC && flC.pending === 0);
            } catch (_) {}
          }
          showToast((cashSynced ? '✓ Касса сохранена' : '⏳ Касса сохранена локально (отправится автоматически)') + (cDiff !== null && Math.abs(cDiff) >= 50 ? ' (⚠️ расхождение отправлено владельцу)' : ''));
          render();
        } finally {
          if (csBtn && csBtn.isConnected) { csBtn.disabled = false; csBtn.textContent = prevCsTxt; }
        }
      };
      return;
    }

    if (tab === 'ttk') {
      // Screenshot 8: 4 Categories instead of flat list + Search bar moved to BOTTOM
      const q = ttkQ.trim().toLowerCase();
      const shiftItems = state.blocks.filter(b => !b.isCash && b.active !== false && b.name !== 'Карта добрых дел');
      const deedsBlk = state.blocks.find(b => b.name === 'Карта добрых дел');
      const deedsItems = (deedsBlk && deedsBlk.active === false) ? [] : blockTasks('Карта добрых дел');
      const goodDeedsList = (deedsBlk && deedsBlk.active === false) ? [] : ((Array.isArray(state.goodDeeds) && state.goodDeeds.length)
        ? state.goodDeeds
        : ((window.CoffeeStandards002 && window.CoffeeStandards002.GOOD_DEEDS_002) || []));
      const ttkItems = state.ttk || [];
      const serviceScripts = (window.CoffeeStandards002 && window.CoffeeStandards002.SERVICE_SCRIPTS_002) || [];
      const otherItems = serviceScripts.concat((state.announcements || []).map(a => ({ title: a.title || 'Стандарт', say: a.text || a.body || '', avoid: '' })));

      const renderTtkContentHtml = () => {
        const q = ttkQ.trim().toLowerCase();
        if (q) {
          const hits = [];
          ttkItems.filter(k => (k.name + ' ' + k.recipe + ' ' + k.cat).toLowerCase().includes(q)).forEach(k => {
            hits.push(`<div class="card-soft"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"><b>${esc(k.name)}</b><span class="badge accent">${esc(k.price)} ₽</span></div><div style="font-size:11.5px;color:var(--muted);margin:2px 0 4px;">Рецептура · ${esc(k.vol)}</div><div style="font-size:12.5px;">${esc(k.recipe)}</div></div>`);
          });
          goodDeedsList.filter(d => (d.title + ' ' + d.instruction).toLowerCase().includes(q)).forEach(d => {
            hits.push(`<div class="card-soft"><b>${esc(d.title)}</b><div style="font-size:11.5px;color:var(--muted);margin:2px 0 4px;">Карта добрых дел</div><div style="font-size:12.5px;">${esc(d.instruction)}</div></div>`);
          });
          shiftItems.filter(b => b.name.toLowerCase().includes(q)).forEach(b => {
            hits.push(`<div class="card-soft" style="display:flex;justify-content:space-between;align-items:center;"><div><b>${esc(b.name)}</b><div style="font-size:11.5px;color:var(--muted);">Сделать на смене · ${esc(b.openTime)}–${esc(b.deadline)}</div></div><button class="chip-btn accent" data-go-blk="${esc(b.name)}">Открыть</button></div>`);
          });
          return `<div class="stack" style="padding-bottom:64px;">${hits.length ? hits.join('') : '<div class="card-soft" style="text-align:center;color:var(--muted);">Ничего не найдено</div>'}</div>`;
        }
        if (!baseCat) {
          return `<div class="cat-grid" style="padding-bottom:64px;">
            <button type="button" class="cat-card" data-cat="shift"><span class="cat-ico-wrap"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect width="6" height="4" x="9" y="3" rx="1"/><path d="m9 14 2 2 4-4"/></svg></span><span class="cat-name">Сделать на смене</span><span class="cat-cnt">${shiftItems.length} этапов</span></button>
            <button type="button" class="cat-card" data-cat="deeds"><span class="cat-ico-wrap"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg></span><span class="cat-name">Карта добрых дел</span><span class="cat-cnt">${goodDeedsList.length} пунктов</span></button>
            <button type="button" class="cat-card" data-cat="ttk"><span class="cat-ico-wrap"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v2M10 2v2M14 2v2"/></svg></span><span class="cat-name">Рецептура</span><span class="cat-cnt">${ttkItems.length} позиций</span></button>
            <button type="button" class="cat-card" data-cat="other"><span class="cat-ico-wrap"><svg class="ui-ico" viewBox="0 0 24 24"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/></svg></span><span class="cat-name">Прочее</span><span class="cat-cnt">${otherItems.length || 'Стандарты'}</span></button>
          </div>`;
        }
        const catTitles = { shift: 'Сделать на смене', deeds: 'Карта добрых дел', ttk: 'Рецептура', other: 'Прочее' };
        let listHtml = '';
        if (baseCat === 'shift') {
          listHtml = shiftItems.map(b => {
            const st = getBlkSt(b);
            return `<div class="card-soft" style="display:flex;justify-content:space-between;align-items:center;"><div><b>${esc(b.name)}</b><div style="font-size:11.5px;color:var(--muted);">${esc(b.openTime)}–${esc(b.deadline)} · ${esc(st.label)}</div></div>${st.open?`<button class="chip-btn accent" data-go-blk="${esc(b.name)}">Открыть</button>`:`<span class="badge ${st.cls}">${st.code==='done'?'✓':'🔒'}</span>`}</div>`;
          }).join('');
        } else if (baseCat === 'deeds') {
          const todayIsoDeed = getTodayISO();
          const wdDeed = ['Вс','Пн','Вт','Ср','Чт','Пт','Сб'][new Date().getDay()];
          const stdFlagsDeed = getStdFlags002();
          const deedsLog = state.goodDeedsLog || {};
          const todayDeeds = goodDeedsList.filter(d => {
            if (window.CoffeeStandards002 && window.CoffeeStandards002.isDeedScheduledForWeekday) {
              return window.CoffeeStandards002.isDeedScheduledForWeekday(d, wdDeed, stdFlagsDeed.GOOD_DEEDS_SATURDAY_ENABLED);
            }
            return true;
          });
          listHtml = todayDeeds.length
            ? todayDeeds.map(d => {
                const ent = deedsLog[todayIsoDeed + ':' + d.id];
                const stBadge = ent ? (ent.status === 'done' ? '<span class="badge good">✓ Выполнено</span>' : '<span class="badge warn">⏭ Перенесено (не засчитано)</span>') : '<span class="badge">Запланировано</span>';
                return `<div class="card-soft"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"><b>${esc(d.title)}</b>${stBadge}</div><div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${esc(d.frequency||'')} · ${esc(d.window||'')}</div><div style="font-size:12.5px;color:var(--muted);margin-top:4px;">${esc(d.instruction||'')}</div><div style="display:flex;gap:6px;margin-top:8px;"><button type="button" class="chip-btn good" data-gd-done="${esc(d.id)}">✓ Выполнено</button><button type="button" class="chip-btn" data-gd-def="${esc(d.id)}">⏭ Перенести</button></div></div>`;
              }).join('')
            : '<div class="card-soft" style="color:var(--muted);text-align:center;">На сегодня добрых дел не запланировано</div>';
        } else if (baseCat === 'ttk') {
          listHtml = ttkItems.map(k => `<div class="card-soft"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;"><b>${esc(k.name)}</b><span class="badge accent">${esc(k.price)} ₽</span></div><div style="font-size:11.5px;color:var(--muted);margin:2px 0 5px;">${esc(k.vol)} · ${esc(k.cat)}</div><div style="font-size:12.5px;">${esc(k.recipe)}</div></div>`).join('');
        } else {
          listHtml = otherItems.length
            ? otherItems.map(o => `<div class="card-soft"><b>${esc(o.title)}</b><div style="font-size:12.5px;margin-top:4px;">${esc(o.say || o.text || '')}</div>${o.avoid ? `<div style="font-size:11.5px;color:var(--bad);margin-top:4px;">🚫 Не говорим: ${esc(o.avoid)}</div>` : ''}</div>`).join('')
            : '<div class="card-soft"><b>Стандарты Coffee Illy</b><div style="font-size:12.5px;color:var(--muted);margin-top:4px;">Чистота стойки, свежий помол, улыбка каждому гостю.</div></div>';
        }
        return `<div style="display:flex;align-items:center;gap:8px;"><button type="button" class="chip-btn" id="cat-back">← Категории</button><b style="font-size:15px;">${esc(catTitles[baseCat]||'')}</b></div><div class="stack" style="padding-bottom:64px;">${listHtml}</div>`;
      };

      const bindTtkHandlers = () => {
        body.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { baseCat = b.dataset.cat; render(); });
        const cb = document.getElementById('cat-back'); if (cb) cb.onclick = () => { baseCat = ''; render(); };
        body.querySelectorAll('[data-go-blk]').forEach(b => b.onclick = () => { tab = 'checklists'; activeBlock = b.dataset.goBlk; finishedBlock = ''; confirmFinish = false; stepIdx = 0; instOpen = true; render(); });
        const handleGdAction = (deedId, stVal) => {
          const dtGd = getTodayISO();
          if (!state.goodDeedsLog || typeof state.goodDeedsLog !== 'object') state.goodDeedsLog = {};
          state.goodDeedsLog[dtGd + ':' + deedId] = { deedId, date: dtGd, status: stVal, who: authed || 'Бариста', at: (window.CoffeeCloudV94 ? window.CoffeeCloudV94.localHHMM() : '') };
          if (window.CoffeeCloudV94 && window.CoffeeCloudV94.logGoodDeedStatus) {
            window.CoffeeCloudV94.logGoodDeedStatus({ deedId, date: dtGd, status: stVal, userName: authed || 'Бариста' });
          }
          saveSharedState(state, authed, '');
          showToast(stVal === 'done' ? '✓ Доброе дело отмечено' : '⏭ Доброе дело перенесено');
          render();
        };
        body.querySelectorAll('[data-gd-done]').forEach(b => b.onclick = () => handleGdAction(b.dataset.gdDone, 'done'));
        body.querySelectorAll('[data-gd-def]').forEach(b => b.onclick = () => handleGdAction(b.dataset.gdDef, 'deferred'));
      };

      body.innerHTML = `<div id="ttk-content">${renderTtkContentHtml()}</div><div class="bottom-search-wrap"><div class="bottom-search-inner"><span class="bottom-search-ico"><svg class="ui-ico" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span><input id="tq" value="${esc(ttkQ)}" placeholder="Найти блюдо, рецепт или этап..." enterkeyhint="search"><button type="button" class="bottom-search-clear" id="tq-clr" aria-label="Очистить поиск" style="display:${ttkQ ? 'inline-flex' : 'none'};">✕</button></div></div>`;
      bindTtkHandlers();
      const tqClr = document.getElementById('tq-clr');
      const updateTtkListOnly = () => {
        const wrap = document.getElementById('ttk-content');
        if (wrap) {
          wrap.innerHTML = renderTtkContentHtml();
          bindTtkHandlers();
        }
        if (tqClr) tqClr.style.display = ttkQ ? 'inline-flex' : 'none';
      };
      if (tqClr) tqClr.onclick = () => {
        ttkQ = '';
        const el = document.getElementById('tq');
        if (el) { el.value = ''; el.focus(); }
        updateTtkListOnly();
      };
      const tq = document.getElementById('tq');
      if (tq) {
        tq.oninput = e => {
          ttkQ = e.target.value;
          updateTtkListOnly();
        };
      }
      return;
    }

    if (tab === 'issues') {
      const openIss = state.incidents.filter(i => i && !isIncidentResolved(i)).slice(0,20);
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
        let incPhotoOpId = '';
        document.getElementById('n-cam').onclick = () => {
          if (!window.CoffeeCameraV94) return;
          window.CoffeeCameraV94.open({
            title: 'Медиа к задаче',
            onCaptured: (dataUri, meta) => {
              const mType = (meta && meta.mediaType) || 'image';
              const preOpId = (window.CoffeeCloudV94 && window.CoffeeCloudV94.createOpId) ? window.CoffeeCloudV94.createOpId('ph') : ('ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
              incPhotoOpId = preOpId;
              const stEl = document.getElementById('n-cam-st');
              if (stEl) stEl.textContent = '☁ Загрузка…';
              if (window.CoffeeCloudV94) {
                activePhotoUploads++;
                syncBusyEditingFlag();
                (async () => {
                  try {
                    const up = await window.CoffeeCloudV94.uploadMediaToDrive({ dataUri, userName: authed || 'Бариста', block: 'Задача', kind: mType === 'video' ? 'incident_video' : 'incident', operationId: preOpId });
                    incPhotoUrl = (up && up.url) || '';
                    incPhotoOpId = (up && up.operationId) || preOpId;
                    if (stEl) stEl.textContent = incPhotoUrl ? (mType === 'video' ? '✓ Видео прикреплено' : '✓ Фото прикреплено') : '✓ Снято (в очереди)';
                  } catch (_) {
                    if (stEl) stEl.textContent = '⚠️ Ошибка загрузки — сохранено локально';
                  } finally {
                    activePhotoUploads = Math.max(0, activePhotoUploads - 1);
                    syncBusyEditingFlag();
                  }
                })();
              }
            }
          });
        };
        const nsBtn = document.getElementById('ns');
        if (nsBtn) nsBtn.onclick = async () => {
          if (nsBtn.disabled) return;
          nsBtn.disabled = true;
          const prevNsTxt = nsBtn.textContent;
          nsBtn.textContent = '⏳ Сохранение...';
          try {
            const z = document.getElementById('nz').value;
            state.incidents.unshift({ id:'INC-'+Math.floor(100+Math.random()*899), date:getTodayISO(), time:(window.CoffeeCloudV94?window.CoffeeCloudV94.localHHMM():'13:25'), step:z, text:document.getElementById('nt').value.trim()||'Задача', priority:document.getElementById('np').value, status:'Новая проблема', who:authed, owner:'Администратор', photoUrl: incPhotoUrl, photoOpId: incPhotoOpId });
            saveSharedState(state, authed, 'Внеплановая поломка: ' + z);
            if (window.CoffeeCloudV94 && window.CoffeeCloudV94.flushOutbox && navigator.onLine !== false) {
              try {
                await Promise.race([
                  window.CoffeeCloudV94.flushOutbox(true),
                  new Promise(res => setTimeout(res, 4000))
                ]);
              } catch (_) {}
            }
            closeModal(); showToast('✓ Задача сохранена'); render();
          } finally {
            if (nsBtn && nsBtn.isConnected) { nsBtn.disabled = false; nsBtn.textContent = prevNsTxt; }
          }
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
      if (!e.target.closest('input,textarea,select,.kb-done-btn')) {
        try { ae.blur(); } catch(_) {}
      }
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') {
      try { e.target.blur(); } catch(_) {}
    }
  });
  const kbBtn = document.getElementById('kb-done-btn');
  if (kbBtn) kbBtn.onclick = () => { if (document.activeElement) try { document.activeElement.blur(); } catch(_) {} document.body.classList.remove('kb-open'); };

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

  if (document.getElementById('hdr-clock')) {
    setInterval(() => { const _c = document.getElementById('hdr-clock'); if (_c && window.CoffeeCloudV93) _c.textContent = window.CoffeeCloudV93.localHHMM(); }, 15000);
  }
  function openSyncStatusModal() {
    if (window.CoffeeShared && window.CoffeeShared.openSyncStatusModal) {
      window.CoffeeShared.openSyncStatusModal({
        openModal,
        closeModal,
        state,
        cloudApi: window.CoffeeCloudV94 || window.CoffeeCloudV93,
        pullNow: (force) => terminalCloudLoop && terminalCloudLoop.pullNow && terminalCloudLoop.pullNow(force),
        onAfterSync: () => { updateSyncPill(); render(); },
        showToast
      });
    }
  }
  const _sp = document.getElementById('hdr-sync-pill');
  if (_sp) {
    _sp.onclick = () => { updateSyncPill(); openSyncStatusModal(); };
    _sp.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); _sp.click(); } };
  }
  let terminalCloudLoop = null;
  runAutoLogin();
  if (window.CoffeeCloudV93) {
    terminalCloudLoop = window.CoffeeCloudV93.startCloudLoop({
      mode: 'terminal',
      getState: () => state,
      onAuthRequired: () => {
        const curTok = (window.CoffeeCloudV93 && window.CoffeeCloudV93.getSession) ? (window.CoffeeCloudV93.getSession().staffToken || '') : '';
        if (authed && !curTok) {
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
          if (modalOpen) _pendingSyncRender = true;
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

  (function syncTermTopbarOffset() {
    const apply = () => {
      const tb = document.querySelector('.terminal-topbar');
      if (tb) document.documentElement.style.setProperty('--term-topbar-h', tb.offsetHeight + 'px');
    };
    apply();
    window.addEventListener('resize', apply, { passive: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(apply);
  })();
})();
