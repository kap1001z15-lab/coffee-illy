/* Coffee Illy v101.2.1 — Fast Bidirectional Cloud Sync (Google Sheets + Drive Photos + Offline Outbox + Telegram) */
(function () {
  const CFG = window.COFFEE_CONFIG || {};
  const API_URL = CFG.API_URL || '';
  const OUTBOX_KEY = 'coffee_illy_v93_outbox';
  const PHOTO_URLS_KEY = 'coffee_illy_v100_photo_urls';
  const SESSION_KEY = 'coffee_illy_v93_session';
  const LEGACY_STORE_KEY = 'coffee_illy_v19';


  // v101.2.1: Антигоночный счётчик локальных мутаций, поколение сессии и экспоненциальная задержка outbox
  let _localMutationSeq = 0;
  let _pullInFlight = false;
  let _sessionGen = 0;
  let _activeMode = 'terminal';

  const ACTIVE_SHOP_KEY = 'coffee_illy_active_shop_id';
  function resolveInitialShopId() {
    try {
      if (typeof window !== 'undefined' && window.location && window.location.search) {
        const sp = new URLSearchParams(window.location.search);
        const sParam = String(sp.get('shop') || '').trim();
        if (sParam && /^[a-zA-Z0-9_-]{2,48}$/.test(sParam)) {
          try { localStorage.setItem(ACTIVE_SHOP_KEY, sParam); } catch (_) {}
          return sParam;
        }
      }
      const tg = typeof window !== 'undefined' ? (window.Telegram && window.Telegram.WebApp) : null;
      const startParam = String((tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || '').trim();
      const sm = startParam.match(/^shop_([a-zA-Z0-9_-]{2,48})$/);
      if (sm && sm[1]) {
        const sid = 'shop_' + sm[1];
        try { localStorage.setItem(ACTIVE_SHOP_KEY, sid); } catch (_) {}
        return sid;
      }
      if (typeof localStorage !== 'undefined') {
        const saved = String(localStorage.getItem(ACTIVE_SHOP_KEY) || '').trim();
        if (saved && /^[a-zA-Z0-9_-]{2,48}$/.test(saved)) return saved;
      }
    } catch (_) {}
    return 'illy_main';
  }
  let _activeShopId = resolveInitialShopId();
  function getActiveShopId() { return _activeShopId || 'illy_main'; }
  function setActiveShopId(sid) {
    const next = String(sid || '').trim() || 'illy_main';
    _activeShopId = next;
    _lastServerRev = '';
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(ACTIVE_SHOP_KEY, next); } catch (_) {}
    return next;
  }

  function computeBackoffMs(attempt, baseMs, maxMs) {
    const base = Number(baseMs) || (window.COFFEE_CONFIG && window.COFFEE_CONFIG.OFFLINE_BASE_DELAY_MS) || 1500;
    const cap = Number(maxMs) || 60000;
    const exp = Math.min(cap, base * Math.pow(2, Math.max(0, Number(attempt) || 0)));
    return Math.round(exp);
  }

  let _activeMutations = 0;
  let _lastMutationAt = 0;
  function markLocalMutation() {
    _localMutationSeq++;
    _lastMutationAt = Date.now();
    return _localMutationSeq;
  }

  function formatLocalISO(dt) {
    const d = (dt && typeof dt.getTime === 'function' && !isNaN(dt.getTime())) ? dt : new Date();
    try {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Chisinau', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const day = parts.find((p) => p.type === 'day')?.value;
      if (y && m && day) return `${y}-${m}-${day}`;
    } catch (_) {}
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function localISO(dt) {
    return formatLocalISO(dt != null ? dt : new Date());
  }
  function localHHMM() {
    const d = new Date();
    try {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Chisinau', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
      const h = parts.find((p) => p.type === 'hour')?.value;
      const m = parts.find((p) => p.type === 'minute')?.value;
      if (h && m) return `${h}:${m}`;
    } catch (_) {}
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  let _memSession = {};
  function getSession() {
    let ls = {};
    try { ls = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}') || {}; } catch (_) { ls = {}; }
    return Object.assign({}, _memSession, ls);
  }
  function setSession(patch) {
    const cur = Object.assign({}, getSession(), patch || {});
    _memSession = cur;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(cur)); } catch (_) {}
    return cur;
  }
  function getClientId() {
    const KEY = 'coffee_illy_v97_client_id';
    try {
      let cid = localStorage.getItem(KEY);
      if (cid) return cid;
      cid = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(KEY, cid);
      return cid;
    } catch (_) {
      return 'dev_mem';
    }
  }

  const FAILED_OUTBOX_KEY = 'coffee_illy_v93_failed_outbox';
  const FINANCIAL_ACTIONS = new Set([
    'submit_cash', 'batch_submit_cash', 'add_expense', 'delete_expense',
    'save_inventory', 'restock_inventory', 'writeoff_inventory', 'delete_inventory'
  ]);
  const CRITICAL_ACTIONS = new Set([
    'submit_cash', 'batch_submit_cash', 'add_expense', 'delete_expense',
    'save_inventory', 'restock_inventory', 'writeoff_inventory', 'delete_inventory',
    'submit_checklist', 'report_standalone_incident',
    'save_daily_overrides', 'save_daily_plans', 'save_checklist_blocks',
    'save_task', 'save_tasks_batch', 'save_staff', 'save_ttk',
    'update_incident', 'resolve_incident', 'save_all_settings'
  ]);
  function createOpId(prefix) {
    return (prefix || 'op') + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }
  const _inFlightPhotoOps = new Set();
  let _idbDb = null;
  let _outboxMem = null;
  let _failedOutboxMem = null;
  let _photoUrlsMem = {};

  function cleanOutboxArr(arr) {
    return (Array.isArray(arr) ? arr : []).filter((it) => {
      if (!it) return false;
      if (it.action === 'bind_telegram_user' && ((Number(it.attempts) || 0) > 0 || !(it.payload && (it.payload.staffName || it.payload.name)))) {
        return false;
      }
      return true;
    });
  }

  function openOutboxIdb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (_idbDb) return Promise.resolve(_idbDb);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open('coffee_illy_outbox_v1', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        };
        req.onsuccess = () => { _idbDb = req.result; resolve(_idbDb); };
        req.onerror = () => resolve(null);
      } catch (_) { resolve(null); }
    });
  }

  function persistIdbKey(key, val) {
    openOutboxIdb().then((db) => {
      if (!db) return;
      try {
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(val, key);
      } catch (_) {}
    }).catch(() => {});
  }

  function readIdbKey(db, key) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('kv', 'readonly');
        const req = tx.objectStore('kv').get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(undefined);
      } catch (_) { resolve(undefined); }
    });
  }

  // Барьер гидратации IndexedDB (v101.2.1): flushOutbox ждёт завершения чтения IDB до старта отправки
  const outboxReady = (async () => {
    const db = await openOutboxIdb();
    if (!db) return;
    try {
      const [idbOutbox, idbFailed, idbPhotos] = await Promise.all([
        readIdbKey(db, OUTBOX_KEY),
        readIdbKey(db, FAILED_OUTBOX_KEY),
        readIdbKey(db, PHOTO_URLS_KEY)
      ]);
      const lsArr = readOutbox();
      if (Array.isArray(idbOutbox) && idbOutbox.length) {
        const seen = new Set(lsArr.map((x) => x && x.payload && x.payload.operationId).filter(Boolean));
        const merged = lsArr.slice();
        cleanOutboxArr(idbOutbox).forEach((it) => {
          const oid = it && it.payload && it.payload.operationId;
          if (!oid || !seen.has(oid)) merged.push(it);
        });
        _outboxMem = merged;
      }
      if (Array.isArray(idbFailed) && idbFailed.length) {
        const lsFailed = readFailedOutbox();
        const seenF = new Set(lsFailed.map((x) => x && x.payload && x.payload.operationId).filter(Boolean));
        const mergedF = lsFailed.slice();
        idbFailed.forEach((it) => {
          const oid = it && it.payload && it.payload.operationId;
          if (!oid || !seenF.has(oid)) mergedF.push(it);
        });
        _failedOutboxMem = mergedF.slice(-100);
      }
      if (idbPhotos && typeof idbPhotos === 'object') {
        _photoUrlsMem = Object.assign({}, idbPhotos, _photoUrlsMem);
      }
    } catch (_) {}
  })();

  function readOutbox() {
    if (Array.isArray(_outboxMem)) return _outboxMem.slice();
    try {
      const arr = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]') || [];
      const cleaned = cleanOutboxArr(arr);
      _outboxMem = cleaned;
      if (Array.isArray(arr) && cleaned.length !== arr.length) {
        try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(cleaned)); } catch (_) {}
      }
      return _outboxMem.slice();
    } catch (_) { return []; }
  }

  function writeOutbox(arr) {
    const list = Array.isArray(arr) ? arr.slice() : [];
    const safeList = list.length > 500
      ? list.filter((it, idx) => CRITICAL_ACTIONS.has(it && it.action) || idx >= list.length - 500)
      : list;
    _outboxMem = safeList;
    persistIdbKey(OUTBOX_KEY, safeList);
    // Keep heavy (>80KB) media dataUris out of 5MB localStorage so financial/checklist ops never hit QuotaExceededError
    const lsCopy = safeList.filter((it) => {
      if (!it || it.action !== 'upload_photo' || !it.payload || typeof it.payload.dataUri !== 'string') return true;
      return it.payload.dataUri.length <= 80000;
    });
    try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(lsCopy)); } catch (_) {}
  }

  function readFailedOutbox() {
    if (Array.isArray(_failedOutboxMem)) return _failedOutboxMem.slice();
    try {
      _failedOutboxMem = JSON.parse(localStorage.getItem(FAILED_OUTBOX_KEY) || '[]') || [];
      return _failedOutboxMem.slice();
    } catch (_) { return []; }
  }
  function writeFailedOutbox(arr) {
    const list = (Array.isArray(arr) ? arr : []).slice(-100);
    _failedOutboxMem = list;
    persistIdbKey(FAILED_OUTBOX_KEY, list);
    try { localStorage.setItem(FAILED_OUTBOX_KEY, JSON.stringify(list)); } catch (_) {}
  }
  function savePhotoUrlCache(key, url) {
    if (!key || !url) return;
    _photoUrlsMem[String(key)] = String(url);
    const keys = Object.keys(_photoUrlsMem);
    if (keys.length > 150) {
      keys.slice(0, keys.length - 150).forEach((k) => { delete _photoUrlsMem[k]; });
    }
    persistIdbKey(PHOTO_URLS_KEY, _photoUrlsMem);
  }

  async function fetchWithTimeout(url, opts, timeoutMs) {
    const ms = Number(timeoutMs) || 20000;
    const reqOpts = Object.assign({ cache: 'no-store', credentials: 'omit', redirect: 'follow' }, opts || {});
    if (typeof AbortController === 'undefined') {
      return fetch(url, reqOpts);
    }
    const ctrl = new AbortController();
    reqOpts.signal = ctrl.signal;
    const timer = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, ms);
    try {
      return await fetch(url, reqOpts);
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('TIMEOUT_' + ms + 'MS');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // Cross-tab instant sync signal (Windows/macOS multi-tab + Safari storage fallback)
  let _bc = null;
  const SYNC_PING_KEY = 'coffee_illy_v97_sync_ping';
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      _bc = new BroadcastChannel('coffee_illy_sync_v1');
      if (_bc && typeof _bc.unref === 'function') _bc.unref();
    }
  } catch (_) {}

  function notifyOtherTabs(rev) {
    const msg = { type: 'sync_bump', rev: String(rev || ''), ts: Date.now() };
    try { if (_bc) _bc.postMessage(msg); } catch (_) {}
    try { localStorage.setItem(SYNC_PING_KEY, JSON.stringify(msg)); } catch (_) {}
  }

  async function gasGet(params) {
    if (!API_URL || (typeof navigator !== 'undefined' && navigator.onLine === false)) return null;
    const pObj = Object.assign({ shopId: getActiveShopId() }, params || {});
    const qs = Object.keys(pObj).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(pObj[k])).join('&');
    const url = API_URL + (API_URL.indexOf('?') >= 0 ? '&' : '?') + qs + '&t=' + Date.now();
    const tOut = (params && params.action === 'get_rev') ? 20000 : 28000;
    let r;
    try {
      r = await fetchWithTimeout(url, { cache: 'no-store' }, tOut);
    } catch (e1) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw e1;
      await new Promise((res) => setTimeout(res, 500));
      r = await fetchWithTimeout(url + '&r=1', { cache: 'no-store' }, tOut);
    }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  const ADMIN_ONLY_ACTIONS = {
    admin: 1, dashboard: 1, report: 1, change_admin_pin: 1, switch_shop_location: 1,
    save_staff: 1, delete_staff: 1, save_staff_pins: 1, save_payroll_rate: 1,
    save_checklist_blocks: 1, add_checklist_block: 1, delete_checklist_block: 1,
    save_task: 1, save_tasks_batch: 1, delete_task: 1, reorder_tasks: 1, reorder_task: 1,
    extend_deadline: 1, clear_deadline_extension: 1, review_checklist_photo: 1,
    save_daily_plans: 1, save_daily_overrides: 1, save_shift_roster: 1, save_ttk: 1, delete_ttk: 1,
    save_all_settings: 1, save_setting: 1, save_shops: 1, create_shop: 1, network_summary: 1,
    save_inventory: 1, restock_inventory: 1, writeoff_inventory: 1, delete_inventory: 1,
    submit_inventory_audit: 1, save_foodcost_meta: 1,
    delete_cash: 1, add_expense: 1, delete_expense: 1,
    resolve_incident: 1, update_incident: 1, delete_incident: 1, grant_photo_reader_access: 1,
    send_direct_tg: 1, send_telegram_alert: 1, test_telegram_alert: 1,
    save_telegram_settings: 1, setup_autonomous_triggers: 1,
    run_checklist_notifications_now: 1, send_daily_digest: 1,
    save_announcement: 1, add_announcement: 1, delete_announcement: 1,
    archive_old_logs: 1, create_spreadsheet_backup: 1, issue_staff_reset_code: 1,
    send_discipline_summary: 1
  };
  const STAFF_ONLY_ACTIONS = {
    staff_bootstrap: 1, delta_sync: 1, submit_checklist: 1, save_checklist_draft: 1,
    save_staff_notif_prefs: 1, submit_cash: 1, batch_submit_cash: 1, upload_photo: 1,
    report_standalone_incident: 1, bind_telegram_user: 1, change_staff_pin: 1,
    staff_checkin: 1, staff_checkout: 1, ack_announcement: 1,
    add_expiry_item: 1, dispose_expiry_item: 1, log_good_deed_status: 1
  };

  function resolveTokenForAction(action, payload, sess) {
    if (payload && payload.sessionToken) return String(payload.sessionToken);
    if (payload && payload._role === 'admin') return sess.adminToken || '';
    if (payload && payload._role === 'staff') return sess.staffToken || '';
    if (ADMIN_ONLY_ACTIONS[action]) return sess.adminToken || '';
    if (action === 'batch_submit_cash' || action === 'staff_bootstrap' || action === 'save_staff_notif_prefs' || action === 'delta_sync') {
      return _activeMode === 'owner'
        ? (sess.adminToken ? sess.adminToken : (sess.staffToken || ''))
        : (sess.staffToken ? sess.staffToken : (sess.adminToken || ''));
    }
    if (STAFF_ONLY_ACTIONS[action]) return sess.staffToken || '';
    return '';
  }

  async function gasPost(action, payload) {
    if (!API_URL) return { ok: false, offline: true };
    const sess = getSession();
    const body = Object.assign({
      action: action,
      shopId: (payload && payload.shopId) || getActiveShopId(),
      operationId: (payload && payload.operationId) || ('op_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7))
    }, payload || {});
    delete body._role;
    const fromOutbox = !!body._fromOutbox;
    delete body._fromOutbox;
    if (!body.sessionToken) body.sessionToken = resolveTokenForAction(action, payload, sess);
    if (STAFF_ONLY_ACTIONS[action] && !body.staffSessionToken && sess.staffToken) {
      body.staffSessionToken = sess.staffToken;
    }
    const isReadOnly = (action === 'admin' || action === 'dashboard' || action === 'report' || action === 'network_summary' || action === 'staff_bootstrap' || action === 'auth_login' || action === 'auth_logout' || action === 'version' || action.indexOf('get_') === 0);
    if (!isReadOnly) {
      markLocalMutation();
      _activeMutations++;
    }
    const postTimeout = (action === 'upload_photo' || action === 'batch_submit_cash') ? 45000 : 25000;
    try {
      const bodyStr = JSON.stringify(body);
      const reqOpts = {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyStr
      };
      if (!isReadOnly && bodyStr.length <= 58000) {
        reqOpts.keepalive = true;
      }
      let r;
      try {
        r = await fetchWithTimeout(API_URL, reqOpts, postTimeout);
      } catch (e1) {
        if (reqOpts.keepalive && e1 instanceof TypeError && /keepalive|body/i.test(String(e1.message || ''))) {
          delete reqOpts.keepalive;
          r = await fetchWithTimeout(API_URL, reqOpts, postTimeout);
        } else {
          if (!isReadOnly || (typeof navigator !== 'undefined' && navigator.onLine === false)) throw e1;
          await new Promise((res) => setTimeout(res, 500));
          r = await fetchWithTimeout(API_URL, reqOpts, postTimeout);
        }
      }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      let j = await r.json();
      if (!isReadOnly && !fromOutbox && action !== 'auth_login' && j && j.ok === false && /SERVER_BUSY|LOCK_TIMEOUT/i.test(String(j.error || '')) && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        for (let bTry = 0; bTry < 2 && j && j.ok === false && /SERVER_BUSY|LOCK_TIMEOUT/i.test(String(j.error || '')); bTry++) {
          await new Promise((res) => setTimeout(res, 700 + bTry * 600));
          const rRetry = await fetchWithTimeout(API_URL, reqOpts, postTimeout);
          if (rRetry.ok) j = await rRetry.json();
        }
      }
      if (!isReadOnly && j && j.ok) {
        markLocalMutation();
        if (j.rev != null && _lastServerRev && Number(j.rev) === Number(_lastServerRev) + 1) {
          _lastServerRev = String(j.rev);
        } else {
          _lastServerRev = '';
        }
        notifyOtherTabs(j.rev || '');
      }
      return j;
    } finally {
      if (!isReadOnly) _activeMutations = Math.max(0, _activeMutations - 1);
    }
  }

  let _flushPromise = null;
  let _lastRttMs = 0;
  let _lastServerRev = '';
  let _syncCallbacks = null;
  let _pullPendingForce = false;

  function isRetryableServerError(errStr) {
    return /LOCK|BUSY|RATE_LIMIT|TIMEOUT|TEMPORARY|UNAVAILABLE/i.test(String(errStr || ''));
  }

  let _needFollowupFlush = false;
  function _emitSyncStatusEvent() {
    try { if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new CustomEvent('coffee-sync-status')); } catch (_) {}
    try {
      const tg = typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp;
      if (tg) {
        const hasPending = readOutbox().length > 0 || _inFlightPhotoOps.size > 0;
        if (hasPending && typeof tg.enableClosingConfirmation === 'function') tg.enableClosingConfirmation();
        else if (!hasPending && typeof tg.disableClosingConfirmation === 'function') tg.disableClosingConfirmation();
      }
    } catch (_) {}
  }
  async function flushOutbox(forceRetry) {
    await outboxReady;
    if (!API_URL || (typeof navigator !== 'undefined' && navigator.onLine === false)) return { flushed: 0, pending: readOutbox().length };
    if (_flushPromise) {
      const prev = _flushPromise;
      if (forceRetry) {
        _needFollowupFlush = true;
        const prevRes = await prev;
        if (readOutbox().length > 0) return flushOutbox(true);
        return prevRes;
      }
      return prev;
    }
    if (!readOutbox().length) return { flushed: 0, pending: 0 };
    _needFollowupFlush = false;
    const run = (async () => {
      let flushed = 0;
      const now = Date.now();
      const q = readOutbox();
      if (!q.length) return { flushed: 0, pending: 0 };
      const doneIds = new Set();
      const failedIds = new Set();
      const retryPatches = new Map();
      const uploadedPhotoUrls = Object.assign({}, _photoUrlsMem);
      const curSess = getSession();

      const photoBatch = [];
      const seqBatch = [];
      for (let i = 0; i < q.length; i++) {
        const item = q[i];
        const opId = (item.payload && item.payload.operationId) || (item.action + '_' + item.ts + '_' + i);
        if ((item.action === 'save_checklist_draft' || item.action === 'staff_checkin') && item.ts && (now - Number(item.ts)) > 86400000) {
          doneIds.add(opId);
          continue;
        }
        if (!forceRetry && item.nextRetryAt && Number(item.nextRetryAt) > now) continue;
        if (item.ownerRole === 'staff' && item.ownerName && curSess.staffName && item.ownerName !== curSess.staffName) {
          continue;
        }
        if (item.action === 'upload_photo') {
          if (_inFlightPhotoOps.has(opId)) continue;
          photoBatch.push({ item, opId });
        } else {
          seqBatch.push({ item, opId });
        }
      }

      async function sendOne(item, opId) {
        if (item.action === 'submit_checklist' && item.payload && Array.isArray(item.payload.items)) {
          const blk = String(item.payload.block || '');
          let waitingPhoto = false;
          let failedPhoto = false;
          item.payload.items.forEach((stepIt) => {
            if (!stepIt || stepIt.photo_url) return;
            const pOpId = String(stepIt.photoOpId || stepIt.photo_op_id || '').trim();
            const byOp = pOpId && uploadedPhotoUrls[pOpId];
            const uKey = blk + '|' + String(stepIt.id || '');
            const byKey = uploadedPhotoUrls[uKey];
            if (byOp || byKey) {
              const resolved = byOp || byKey;
              stepIt.photo_url = resolved;
              stepIt.photoUrl = resolved;
            } else if (pOpId) {
              if (failedIds.has(pOpId)) failedPhoto = true;
              else if (_inFlightPhotoOps.has(pOpId) || photoBatch.some((p) => p.opId === pOpId && !doneIds.has(p.opId))) waitingPhoto = true;
            }
          });
          if (waitingPhoto) {
            retryPatches.set(opId, { attempts: Number(item.attempts) || 0, nextRetryAt: Date.now() + 1500, lastError: 'WAITING_PHOTO_UPLOAD' });
            return;
          }
          if (failedPhoto && !item.payload.items.some((s) => s && s.photo_url)) {
            retryPatches.set(opId, { attempts: (Number(item.attempts) || 0) + 1, nextRetryAt: Date.now() + 10000, lastError: 'PHOTO_UPLOAD_FAILED' });
            return;
          }
        }
        if (item.action === 'report_standalone_incident' && item.payload && !item.payload.photoUrl) {
          const incOp = String(item.payload.photoOpId || item.payload.photo_op_id || '').trim();
          if (incOp) {
            const pUrl = uploadedPhotoUrls[incOp];
            if (pUrl) {
              item.payload.photoUrl = pUrl;
              item.payload.photo_url = pUrl;
              item.payload.photo = pUrl;
            } else if (_inFlightPhotoOps.has(incOp) || photoBatch.some((p) => p.opId === incOp && !doneIds.has(p.opId))) {
              retryPatches.set(opId, { attempts: Number(item.attempts) || 0, nextRetryAt: Date.now() + 1500, lastError: 'WAITING_PHOTO_UPLOAD' });
              return;
            }
          }
        }
        if (item.action === 'submit_cash' && item.payload) {
          let waitCashPhoto = false;
          const resolveCashOp = (urlKey, opKey) => {
            if (item.payload[urlKey]) return;
            const opRef = String(item.payload[opKey] || '').trim();
            if (!opRef) return;
            const u = uploadedPhotoUrls[opRef];
            if (u) item.payload[urlKey] = u;
            else if (_inFlightPhotoOps.has(opRef) || photoBatch.some((p) => p.opId === opRef && !doneIds.has(p.opId))) waitCashPhoto = true;
          };
          resolveCashOp('zPhotoUrl', 'zPhotoOpId');
          if (!item.payload.zPhotoUrl && item.payload.z_photo_op_id) {
            const u2 = uploadedPhotoUrls[String(item.payload.z_photo_op_id).trim()];
            if (u2) item.payload.zPhotoUrl = u2;
            else if (_inFlightPhotoOps.has(String(item.payload.z_photo_op_id).trim()) || photoBatch.some((p) => p.opId === String(item.payload.z_photo_op_id).trim() && !doneIds.has(p.opId))) waitCashPhoto = true;
          }
          resolveCashOp('grinderPhotoUrl', 'grinderPhotoOpId');
          resolveCashOp('grinder2PhotoUrl', 'grinder2PhotoOpId');
          if (waitCashPhoto) {
            retryPatches.set(opId, { attempts: Number(item.attempts) || 0, nextRetryAt: Date.now() + 1500, lastError: 'WAITING_PHOTO_UPLOAD' });
            return;
          }
        }
        try {
          const usedTok = resolveTokenForAction(item.action, item.payload, getSession());
          const t0 = Date.now();
          const outboxPayload = Object.assign({}, item.payload, { _fromOutbox: true });
          let res = await gasPost(item.action, outboxPayload);
          _lastRttMs = Math.max(1, Date.now() - t0);
          if (res && res.ok === false && /STAFF_AUTH_REQUIRED|AUTH_REQUIRED|EXPIRED|INVALID_SESSION/i.test(String(res.error || '')) && item.ownerRole !== 'admin') {
            const latestTok = getSession().staffToken || '';
            if (latestTok && usedTok && latestTok !== usedTok) {
              const retryFresh = Object.assign({}, item.payload);
              delete retryFresh.sessionToken;
              delete retryFresh.staffSessionToken;
              res = await gasPost(item.action, retryFresh);
            } else {
              const tgLive = getTelegramUser();
              if (tgLive && tgLive.initData) {
                try {
                  if (!usedTok || getSession().staffToken === usedTok) setSession({ staffToken: '' });
                  const reAuth = await autoLoginEmployee(null);
                  if (reAuth && reAuth.ok && getSession().staffToken) {
                    const retryPayload = Object.assign({}, item.payload);
                    delete retryPayload.sessionToken;
                    delete retryPayload.staffSessionToken;
                    res = await gasPost(item.action, retryPayload);
                  }
                } catch (_) {}
              }
            }
          }
          if (res && res.ok === false) {
            const errMsg = String(res.error || 'SERVER_ERROR');
            const attempts = (Number(item.attempts) || 0) + 1;
            const isAuthErr = /STAFF_AUTH_REQUIRED|AUTH_REQUIRED|EXPIRED|INVALID_SESSION/i.test(errMsg);
            const isPermanentErr = /VALIDATION_FAILED|FORBIDDEN|BAD_REQUEST|AUTH_INVALID_PIN|STAFF_DISABLED/i.test(errMsg);
            if (item.action === 'bind_telegram_user') {
              doneIds.add(opId);
              return;
            }
            if (!isPermanentErr && (isRetryableServerError(errMsg) || isAuthErr) && attempts < 20) {
              retryPatches.set(opId, { attempts: attempts, nextRetryAt: Date.now() + (isAuthErr ? 15000 : computeBackoffMs(attempts)), lastError: errMsg });
              return;
            }
            const failedList = readFailedOutbox();
            failedList.push(Object.assign({}, item, { status: 'failed', attempts: attempts, lastError: errMsg, failedAt: Date.now() }));
            writeFailedOutbox(failedList);
            failedIds.add(opId);
            doneIds.add(opId);
            return;
          }
          if (item.action === 'upload_photo' && res && res.ok && (res.url || res.viewUrl) && item.payload) {
            const finalPhotoUrl = res.url || res.viewUrl;
            const uKey = String(item.payload.block || '') + '|' + String(item.payload.taskId || '');
            uploadedPhotoUrls[uKey] = finalPhotoUrl;
            uploadedPhotoUrls[opId] = finalPhotoUrl;
            savePhotoUrlCache(uKey, finalPhotoUrl);
            savePhotoUrlCache(opId, finalPhotoUrl);
          }
          doneIds.add(opId);
          flushed++;
        } catch (err) {
          const attempts = (Number(item.attempts) || 0) + 1;
          const maxAtt = CRITICAL_ACTIONS.has(item.action) ? 25 : 12;
          if (attempts < maxAtt) {
            retryPatches.set(opId, { status: 'pending', attempts: attempts, nextRetryAt: Date.now() + computeBackoffMs(attempts), lastError: String((err && err.message) || err) });
          } else {
            const failedList = readFailedOutbox();
            failedList.push(Object.assign({}, item, { status: 'failed', attempts: attempts, lastError: String((err && err.message) || err), failedAt: Date.now() }));
            writeFailedOutbox(failedList);
            failedIds.add(opId);
            doneIds.add(opId);
          }
        }
      }

      for (let i = 0; i < photoBatch.length; i += 3) {
        await Promise.all(photoBatch.slice(i, i + 3).map((x) => sendOne(x.item, x.opId)));
      }
      for (let i = 0; i < seqBatch.length; i++) {
        await sendOne(seqBatch[i].item, seqBatch[i].opId);
      }

      const latest = readOutbox();
      const remaining = [];
      for (let i = 0; i < latest.length; i++) {
        const item = latest[i];
        const opId = (item.payload && item.payload.operationId) || (item.action + '_' + item.ts + '_' + i);
        if (doneIds.has(opId)) continue;
        if (retryPatches.has(opId)) {
          remaining.push(Object.assign({}, item, retryPatches.get(opId)));
        } else {
          remaining.push(item);
        }
      }
      writeOutbox(remaining);
      _emitSyncStatusEvent();
      if (flushed > 0) notifyOtherTabs('');
      return { flushed: flushed, pending: remaining.length };
    })();
    const p = run.finally(() => {
      if (_flushPromise === p) _flushPromise = null;
      if (_needFollowupFlush && readOutbox().length > 0) {
        _needFollowupFlush = false;
        setTimeout(() => { flushOutbox(true).catch(() => {}); }, 80);
      }
    });
    _flushPromise = p;
    return p;
  }

  function enqueueOp(action, payload) {
    markLocalMutation();
    if (!action) return '';
    const opId = (payload && payload.operationId) || ('op_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
    const sessNow = getSession();
    const isAdminAct = ADMIN_ONLY_ACTIONS[action] || (payload && payload._role === 'admin') || (_activeMode === 'owner' && action === 'batch_submit_cash');
    const ownerRole = isAdminAct ? 'admin' : 'staff';
    const ownerName = ownerRole === 'admin' ? (sessNow.adminName || 'Администратор') : String((payload && (payload.userName || payload.staffName || payload.barista)) || sessNow.staffName || '').trim();
    const cleanPayload = Object.assign({ operationId: opId, shopId: (payload && payload.shopId) || getActiveShopId() }, payload || {});
    let q = readOutbox();
    if (action === 'save_checklist_draft' && cleanPayload.block) {
      const bLow = String(cleanPayload.block).trim().toLowerCase();
      q = q.filter((x) => !(x && x.action === 'save_checklist_draft' && x.ownerName === ownerName && String((x.payload && x.payload.block) || '').trim().toLowerCase() === bLow));
    } else if (action === 'staff_checkin') {
      q = q.filter((x) => !(x && x.action === 'staff_checkin' && x.ownerName === ownerName));
    }
    q.push({ action: action, status: 'pending', ownerRole: ownerRole, ownerName: ownerName, payload: cleanPayload, ts: Date.now(), attempts: 0, nextRetryAt: 0 });
    writeOutbox(q);
    _emitSyncStatusEvent();
    flushOutbox(true).then((res) => {
      if (res && res.flushed > 0) { _lastServerRev = ''; notifyOtherTabs(''); }
      if (_syncCallbacks && _syncCallbacks.pullNow) _syncCallbacks.pullNow(!!(res && res.flushed > 0));
    }).catch(() => {});
    return opId;
  }

  async function uploadPhotoToDrive(opts) {
    const opId = (opts && opts.operationId) || createOpId('ph');
    const sessNow = getSession();
    const payload = {
      dataUri: opts.dataUri,
      userName: opts.userName || (sessNow.staffName || 'Бариста'),
      block: opts.block || 'Смена',
      taskId: opts.taskId || '',
      kind: opts.kind || 'checklist',
      operationId: opId
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOp('upload_photo', payload);
      return { ok: true, queued: true, operationId: opId, url: '' };
    }
    const ownerName = String(payload.userName || sessNow.staffName || '').trim();
    const cleanPayload = Object.assign({ shopId: getActiveShopId() }, payload);
    _inFlightPhotoOps.add(opId);
    const qPre = readOutbox().filter((x) => !(x && x.payload && x.payload.operationId === opId));
    qPre.push({ action: 'upload_photo', status: 'pending', ownerRole: 'staff', ownerName: ownerName, payload: cleanPayload, ts: Date.now(), attempts: 0, nextRetryAt: 0 });
    writeOutbox(qPre);
    _emitSyncStatusEvent();
    try {
      const t0 = Date.now();
      const res = await gasPost('upload_photo', payload);
      _lastRttMs = Math.max(1, Date.now() - t0);
      if (res && res.ok) {
        const finalUrl = res.url || res.viewUrl || '';
        if (finalUrl) {
          savePhotoUrlCache(opId, finalUrl);
          savePhotoUrlCache(String(payload.block || '') + '|' + String(payload.taskId || ''), finalUrl);
        }
        writeOutbox(readOutbox().filter((x) => !(x && x.payload && x.payload.operationId === opId)));
        _emitSyncStatusEvent();
        if (readOutbox().length > 0) flushOutbox(true).catch(() => {});
        return { ok: true, operationId: opId, fileId: res.fileId || '', url: finalUrl, fileName: res.fileName || '' };
      }
      if (res && /STAFF_AUTH_REQUIRED/i.test(String(res.error || ''))) {
        writeOutbox(readOutbox().filter((x) => !(x && x.payload && x.payload.operationId === opId)));
        _emitSyncStatusEvent();
        return { ok: false, error: res.error };
      }
      _emitSyncStatusEvent();
      return { ok: true, queued: true, operationId: opId, url: '' };
    } catch (err) {
      _emitSyncStatusEvent();
      return { ok: true, queued: true, operationId: opId, url: '', error: String(err && err.message || err) };
    } finally {
      _inFlightPhotoOps.delete(opId);
      _emitSyncStatusEvent();
    }
  }

  async function authLogin(role, opts) {
    try {
      const payloadAuth = Object.assign({ role: role, clientId: getClientId() }, opts || {});
      if (payloadAuth.name) {
        if (!payloadAuth.staffName) payloadAuth.staffName = payloadAuth.name;
        if (!payloadAuth.userName) payloadAuth.userName = payloadAuth.name;
      }
      let res = await gasPost('auth_login', payloadAuth);
      for (let _attempt = 0; _attempt < 3 && res && res.ok === false && (/SERVER_BUSY|LOCK|BUSY/i.test(String(res.error || '')) || res.retryable); _attempt++) {
        await new Promise((r) => setTimeout(r, 650 + _attempt * 450));
        res = await gasPost('auth_login', payloadAuth);
      }
      if (res && res.ok === true && res.sessionToken) {
        const srvRole = String(res.role || role || '').toLowerCase();
        if ((role === 'admin' || role === 'manager') && srvRole !== 'admin' && srvRole !== 'manager') {
          return { ok: false, error: 'FORBIDDEN: Требуются права владельца или управляющего' };
        }
        _sessionGen++;
        if (role === 'admin' || role === 'manager' || srvRole === 'admin' || srvRole === 'manager') {
          setSession({ adminToken: res.sessionToken, adminRole: srvRole, adminName: res.staffName || '' });
        } else {
          setSession({ staffToken: res.sessionToken, staffName: res.staffName || (opts && opts.name) || '', tgId: res.tgId || '', checkedInAt: res.checkedInAt || localHHMM(), checkedInDate: localISO() });
          setTimeout(() => { flushOutbox(true).catch(() => {}); }, 150);
        }
        if (_syncCallbacks && _syncCallbacks.pullNow) _syncCallbacks.pullNow(true);
      }
      return res || { ok: false, error: 'Пустой ответ сервера авторизации' };
    } catch (e) {
      return { ok: false, offline: true, error: String(e && e.message || e) };
    }
  }

  async function changeAdminPin(oldPin, newPin) {
    // Support both (oldPin, newPin) via change_admin_pin and legacy 1-arg (newPin) fallback
    if (newPin === undefined) {
      const clean = String(oldPin || '').trim();
      if (!/^\d{6,12}$/.test(clean) || /^(\d)\1{5,}$/.test(clean)) {
        return { ok: false, error: 'PIN владельца должен содержать от 6 до 12 цифр и не состоять из одинаковых цифр' };
      }
      return gasPost('save_setting', { id: 'ADMIN_PIN', value: clean });
    }
    const cleanOld = String(oldPin || '').trim();
    const cleanNew = String(newPin || '').trim();
    if (!cleanOld) return { ok: false, error: 'Укажите текущий PIN владельца' };
    if (!/^\d{6,12}$/.test(cleanNew) || /^(\d)\1{5,}$/.test(cleanNew)) {
      return { ok: false, error: 'Новый PIN владельца должен содержать от 6 до 12 цифр и не состоять из одинаковых цифр' };
    }
    const res = await gasPost('change_admin_pin', { oldPin: cleanOld, newPin: cleanNew });
    if (res && res.ok && res.sessionToken) {
      setSession({ adminToken: res.sessionToken, adminRole: 'admin', adminName: res.staffName || 'Администратор' });
    }
    return res;
  }


  const SENSITIVE_STATE_KEYS = ['salesLog', 'txAnalytics', 'cash', 'expenses', 'payroll', 'payrollRates', 'payrollPayouts', 'cashMeta'];
  function scrubSensitiveState(st) {
    if (!st || typeof st !== 'object') return st;
    const out = Object.assign({}, st);
    SENSITIVE_STATE_KEYS.forEach((k) => {
      if (Array.isArray(out[k])) out[k] = [];
      else if (out[k] && typeof out[k] === 'object') out[k] = {};
    });
    if (Array.isArray(out.staff)) {
      out.staff = out.staff.map((x) => {
        if (!x || typeof x !== 'object') return x;
        const copy = Object.assign({}, x);
        delete copy.pin;
        delete copy.tgId;
        return copy;
      });
    }
    return out;
  }

  async function authLogout(role) {
    const cur = getSession();
    const tok = (role === 'admin' || role === 'manager') ? cur.adminToken : cur.staffToken;
    _sessionGen++;
    if (role === 'admin' || role === 'manager') {
      setSession({ adminToken: '', adminRole: '', adminName: '' });
    } else {
      setSession({ staffToken: '', staffName: '', tgId: '', checkedInAt: '', checkedInDate: '' });
    }
    try {
      if (tok && API_URL && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        await gasPost('auth_logout', { role: role || 'staff', sessionToken: tok });
      }
    } catch (_) {}
    return { ok: true };
  }

  async function changeStaffPin(opts) {
    const o = opts || {};
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, offline: true, error: 'Нет подключения к интернету. Смена PIN требует связи с сервером.' };
    }
    try {
      const sessNow = getSession();
      const res = await gasPost('change_staff_pin', {
        staffName: o.staffName || o.name || (sessNow.staffName || ''),
        oldPin: o.oldPin || '',
        newPin: o.newPin || '',
        resetCode: o.resetCode || '',
        sessionToken: o.asAdmin ? (sessNow.adminToken || '') : (sessNow.staffToken || '')
      });
      if (res && res.ok === true) {
        _sessionGen++;
        setSession({ staffToken: '', staffName: '', tgId: '', checkedInAt: '', checkedInDate: '' });
      }
      return res || { ok: false, error: 'Пустой ответ сервера' };
    } catch (e) {
      return { ok: false, offline: true, error: String(e && e.message || e) };
    }
  }

  function mergeServerIntoState(state, data) {
    if (!data || typeof data !== 'object') return false;
    let changed = false;
    if (data.location) { const _loc = String(data.location).trim(); state.location = (_loc === 'Кофейня №1' || !_loc) ? 'ILLY' : _loc; changed = true; }
    if (Number(data.plan) > 0) { state.plan = Number(data.plan); changed = true; }
    if (data.photoAll !== undefined) {
      state.photoAll = String(data.photoAll).toLowerCase() === 'да' || data.photoAll === true;
      changed = true;
    }
    if (Array.isArray(data.settings) && data.settings.length) {
      const sMap = {};
      data.settings.forEach((x) => { if (x && x.id) sMap[String(x.id).toUpperCase()] = x.value; });
      if (sMap.LOCATION) { const _sloc = String(sMap.LOCATION).trim(); state.location = (_sloc === 'Кофейня №1' || !_sloc) ? 'ILLY' : _sloc; }
      if (Number(sMap.PLAN) > 0) state.plan = Number(sMap.PLAN);
      if (Number(sMap.MIN_AVG_CHECK) > 0) state.minAvgCheck = Number(sMap.MIN_AVG_CHECK);
      if (Number(sMap.PLAN_CHECKS) > 0) state.planChecks = Number(sMap.PLAN_CHECKS);
      if (sMap.WO_NORM !== undefined && Number(sMap.WO_NORM) >= 0) state.woNorm = Number(sMap.WO_NORM);
      if (sMap.INIT_COUNTER !== undefined && Number(sMap.INIT_COUNTER) >= 0) state.initCounter = Number(sMap.INIT_COUNTER);
      if (sMap.PHOTO_ALL !== undefined) state.photoAll = String(sMap.PHOTO_ALL).toLowerCase() === 'да';
      if (sMap.TG_NOTIFY_PRE_START !== undefined) state.tgNotifyPreStart = String(sMap.TG_NOTIFY_PRE_START).toLowerCase() === 'да';
      if (sMap.TG_NOTIFY_OPEN !== undefined) state.tgNotifyOpen = String(sMap.TG_NOTIFY_OPEN).toLowerCase() !== 'нет';
      if (sMap.TG_NOTIFY_PRE_DEADLINE !== undefined) state.tgNotifyPreDeadline = String(sMap.TG_NOTIFY_PRE_DEADLINE).toLowerCase() !== 'нет';
      if (sMap.TG_NOTIFY_OVERDUE !== undefined) state.tgNotifyOverdue = String(sMap.TG_NOTIFY_OVERDUE).toLowerCase() !== 'нет';
      if (sMap.TG_QUIET_END) state.tgQuietEnd = String(sMap.TG_QUIET_END);
      if (sMap.TG_QUIET_START) state.tgQuietStart = String(sMap.TG_QUIET_START);
      if (sMap.TG_NOTIFY_COOLDOWN_MIN !== undefined) state.tgNotifyCooldownMin = Math.max(0, Math.min(180, parseInt(sMap.TG_NOTIFY_COOLDOWN_MIN, 10) || 0));
      if (sMap.DASHBOARD_LAYOUT_JSON) {
        try {
          const parsedLayout = JSON.parse(String(sMap.DASHBOARD_LAYOUT_JSON));
          if (parsedLayout && typeof parsedLayout === 'object') state.dashboardLayout = parsedLayout;
        } catch (_) {}
      }
      changed = true;
    }
    const rawBlocks = Array.isArray(data.checklistBlocks)
      ? data.checklistBlocks
      : (Array.isArray(data.blocks) && (!data.blocks.length || typeof data.blocks[0] === 'object') ? data.blocks : null);
    if (rawBlocks) {
      state.blocks = rawBlocks.map((b, idx) => ({
        id: b.id || ('blk_' + idx),
        name: b.name || b.block || '',
        openTime: b.openTime || b.start || '08:00',
        deadline: b.deadline || b.end || '22:00',
        isCash: !!(b.isCash || String(b.name || '').toLowerCase() === 'касса'),
        active: b.active !== false && b.active !== 0 && String(b.active == null ? 'да' : b.active).trim().toLowerCase() !== 'нет' && String(b.active == null ? 'да' : b.active).trim().toLowerCase() !== 'false' && String(b.active == null ? 'да' : b.active).trim() !== '0',
        assignee: String(b.assignee || '').trim(),
        scheduleType: String(b.scheduleType || 'daily').trim(),
        scheduleDays: Array.isArray(b.scheduleDays) ? b.scheduleDays.slice() : [],
        scheduleDate: String(b.scheduleDate || '').trim()
      })).filter((b) => b.name);
      changed = true;
    }
    if (data.deadlineExtensions && typeof data.deadlineExtensions === 'object') {
      const todayKey = localISO();
      const srvDateKey = data.serverDate ? String(data.serverDate).slice(0, 10) : '';
      const nextExt = {};
      Object.keys(data.deadlineExtensions).forEach((k) => {
        const val = data.deadlineExtensions[k];
        if (!val || typeof val !== 'object') return;
        const colonIdx = k.indexOf(':');
        if (colonIdx === 10 && /^\d{4}-\d{2}-\d{2}$/.test(k.slice(0, 10))) {
          const dtPart = k.slice(0, 10);
          const blkName = k.slice(11);
          if ((dtPart === todayKey || (srvDateKey && dtPart === srvDateKey)) && blkName) nextExt[blkName] = Object.assign({}, val);
        } else if (k) {
          nextExt[k] = Object.assign({}, val);
        }
      });
      state.extensions = nextExt;
      changed = true;
    }
    if (Array.isArray(data.tasks) && !data.requiresAuthForDetails) {
      const clean = data.tasks.filter((t) => t && t.title && !String(t.id || '').startsWith('__SYS'));
      if (clean.length) {
        const mapped = clean.map((t) => ({
          id: t.id || ('t_' + Math.random().toString(36).slice(2, 6)),
          block: t.block || 'Открытие',
          group: t.groupName || t.group || '',
          title: t.title || '',
          instruction: t.instruction || '',
          photo: String(t.photo || 'нет').toLowerCase() === 'да' || t.photo === true,
          owner: t.responsible || t.owner || 'Бариста',
          active: String(t.active || 'да').toLowerCase() !== 'нет'
        }));
        const seen = new Map();
        const deduped = [];
        mapped.forEach((t) => {
          const normTitle = String(t.title || '')
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, ' ')
            .replace(/(^|\s)фото(?=\s|$)/gi, ' ')
            .replace(/[+\-—·•:().,!?]+/g, ' ')
            .replace(/\s+/g, ' ').trim().toLowerCase();
          const key = String(t.block || '').trim().toLowerCase() + '|' + normTitle;
          if (!normTitle || !seen.has(key)) {
            seen.set(key, deduped.length);
            deduped.push(t);
          } else {
            const idx0 = seen.get(key);
            const prev = deduped[idx0];
            if ((t.photo && !prev.photo) || (t.instruction.length > prev.instruction.length + 30 && t.photo === prev.photo)) {
              deduped[idx0] = t;
            }
          }
        });
        state.tasks = deduped;
        changed = true;
      }
    }
    if (Array.isArray(data.cash)) {
      state.cash = data.cash.map((c) => {
        const rev = Number(c.revenue || c.total || ((Number(c.cash) || 0) + (Number(c.card) || 0)) || 0);
        const who = c.barista || c.who || 'Бариста';
        return {
          date: String(c.date || '').slice(0, 10),
          who: who,
          barista: who,
          revenue: rev,
          total: rev,
          cash: Number(c.cash || 0),
          card: Number(c.card || 0),
          checks: Number(c.checks || 0),
          writeoff: Number(c.writeoff || 0),
          topItems: c.topItems || '',
          coffeeQty: Number(c.coffeeQty || 0),
          counterStart: c.counterStart != null ? c.counterStart : null,
          counterEnd: c.counterEnd != null ? c.counterEnd : null,
          csvHashes: Array.isArray(c.csvHashes) ? c.csvHashes : [],
          products: Array.isArray(c.products) ? c.products : [],
          avgCheck: Number(c.avgCheck || c.avg || (Number(c.checks) > 0 ? Math.round(rev / Number(c.checks)) : 0))
        };
      }).filter((c) => c.date);
      changed = true;
    }
    if (Array.isArray(data.expenses)) {
      state.expenses = data.expenses.map((x) => ({
        id: x.id || ('e_' + Math.random().toString(36).slice(2, 6)),
        date: String(x.date || '').slice(0, 10),
        category: x.category || 'Прочее',
        amount: Number(x.amount || 0),
        comment: x.comment || '',
        who: x.who || ''
      }));
      changed = true;
    }
    if (Array.isArray(data.incidents)) {
      state.incidents = data.incidents.map((x) => {
        const step = x.step || x.zone || 'Поломка';
        return {
          id: x.id || ('INC-' + Math.random().toString(36).slice(2, 6)),
          date: String(x.date || '').slice(0, 10),
          time: x.time || '',
          block: x.block || '',
          step: step,
          zone: step,
          text: x.text || x.comment || '',
          priority: x.priority || 'Терпит',
          status: x.status || 'Новая проблема',
          who: x.who || '',
          owner: x.owner || x.responsible || 'Администратор',
          photoUrl: x.photoUrl || x.photo || ''
        };
      });
      changed = true;
    }
    const rawLogs = Array.isArray(data.checklistsLog) ? data.checklistsLog : (Array.isArray(data.checklists) ? data.checklists : null);
    if (rawLogs) {
      state.checklists = rawLogs.map((c) => {
        let phList = [];
        if (Array.isArray(c.photos)) {
          phList = c.photos.map((p) => (typeof p === 'string' ? p : (p && p.url ? p.url : ''))).filter(Boolean);
        } else if (typeof c.photos === 'string' && c.photos.trim().startsWith('[')) {
          try {
            const parsed = JSON.parse(c.photos);
            if (Array.isArray(parsed)) phList = parsed.map((p) => (typeof p === 'string' ? p : (p && p.url ? p.url : ''))).filter(Boolean);
          } catch (_) {}
        } else if (c.photoUrl) {
          phList = [c.photoUrl];
        }
        return {
          date: String(c.date || '').slice(0, 10),
          time: c.time || '',
          block: c.block || '',
          who: c.who || '',
          problems: Number(c.problems || 0),
          deadline: c.deadline || '',
          status: c.status || 'Выполнено',
          isLate: !!c.isLate,
          done: Number(c.done || 0),
          total: Number(c.total || 0),
          photos: phList
        };
      });
      // v97.20: Дополняем пройденными черновиками и ещё не синхронизированными записями из очереди,
      // чтобы только что сданный чек-лист никогда не «откатывался» в невыполненные
      const _seenDone = new Set(state.checklists.map((x) => String(x.date || '').slice(0, 10) + '|' + String(x.block || '').trim().toLowerCase()));
      if (data.userDrafts && typeof data.userDrafts === 'object') {
        Object.keys(data.userDrafts).forEach((dk) => {
          const d = data.userDrafts[dk];
          if (!d || d.completed !== true || !d.block) return;
          const dDate = String(d.date || '').slice(0, 10);
          const dKey = dDate + '|' + String(d.block || '').trim().toLowerCase();
          if (dDate && !_seenDone.has(dKey)) {
            _seenDone.add(dKey);
            state.checklists.unshift({
              date: dDate,
              time: d.time || '',
              block: String(d.block).trim(),
              who: String(d.userName || '').trim() || 'Бариста',
              problems: 0,
              deadline: '',
              status: 'Выполнено',
              isLate: false,
              done: 0,
              total: 0,
              photos: []
            });
          }
        });
      }
      try {
        const _pendOps = readOutbox();
        _pendOps.forEach((op) => {
          if (!op || op.action !== 'submit_checklist' || !op.payload || !op.payload.block) return;
          const pDate = String(op.payload.date || localISO()).slice(0, 10);
          const pKey = pDate + '|' + String(op.payload.block || '').trim().toLowerCase();
          if (!_seenDone.has(pKey)) {
            _seenDone.add(pKey);
            state.checklists.unshift({
              date: pDate,
              time: op.payload.time || localHHMM(),
              block: String(op.payload.block).trim(),
              who: String(op.payload.who || op.payload.userName || 'Бариста').trim(),
              problems: Array.isArray(op.payload.items) ? op.payload.items.filter((x) => x && x.isIncident).length : 0,
              deadline: op.payload.deadline || '',
              status: op.payload.isLate ? 'Просрочено' : 'Выполнено',
              isLate: !!op.payload.isLate,
              done: 0,
              total: 0,
              photos: [],
              _pendingSync: true
            });
          }
        });
      } catch (_) {}
      changed = true;
    }
    if (data.shiftCompletedBlocksToday && typeof data.shiftCompletedBlocksToday === 'object') {
      state.shiftCompletedBlocksToday = Object.assign({}, data.shiftCompletedBlocksToday);
      changed = true;
    }
    if (data.globalNotifPrefs && typeof data.globalNotifPrefs === 'object') {
      state.globalNotifPrefs = Object.assign({}, data.globalNotifPrefs);
      changed = true;
    }
    if (data.myNotifPrefs && typeof data.myNotifPrefs === 'object') {
      state.myNotifPrefs = Object.assign({}, data.myNotifPrefs);
      changed = true;
    }
    if (data.staffNotifPrefs && typeof data.staffNotifPrefs === 'object') {
      state.staffNotifPrefs = Object.assign({}, data.staffNotifPrefs);
      changed = true;
    }
    if (data.payrollRates && typeof data.payrollRates === 'object') {
      state.payrollRates = Object.assign({}, data.payrollRates);
      changed = true;
    }
    if (data.photoReviews && typeof data.photoReviews === 'object') {
      state.photoReviews = Object.assign({}, data.photoReviews);
      changed = true;
    }
    if (data.foodCostMeta && typeof data.foodCostMeta === 'object') {
      state.foodCostMeta = {
        itemPrices: Object.assign({}, data.foodCostMeta.itemPrices || {}),
        ttkRecipes: Object.assign({}, data.foodCostMeta.ttkRecipes || {})
      };
      changed = true;
    }
    if (Array.isArray(data.inventoryAudits)) {
      state.inventoryAudits = data.inventoryAudits.slice();
      changed = true;
    }
    if (Array.isArray(data.shops) && data.shops.length) {
      state.shops = data.shops.slice();
      changed = true;
    }
    if (data.lastBackup !== undefined) {
      state.lastBackup = data.lastBackup;
      changed = true;
    }
    if (data.dailyOverrides && typeof data.dailyOverrides === 'object') {
      state.dailyOverrides = Object.assign({}, data.dailyOverrides);
      changed = true;
    }
    if (Array.isArray(data.todayShiftStaff)) {
      state.todayShiftStaff = data.todayShiftStaff.slice();
      changed = true;
    }
    if (data.todayDayOff !== undefined) {
      state.todayDayOff = !!data.todayDayOff;
      changed = true;
    }
    if (data.completedByBlockAndWho && typeof data.completedByBlockAndWho === 'object') {
      state.completedByBlockAndWho = Object.assign({}, data.completedByBlockAndWho);
      changed = true;
    }
    if (data.standardFlags002 && typeof data.standardFlags002 === 'object') {
      state.standardFlags002 = Object.assign({}, data.standardFlags002);
      changed = true;
    }
    if (data.goodDeedsLog && typeof data.goodDeedsLog === 'object') {
      state.goodDeedsLog = Object.assign({}, data.goodDeedsLog);
      changed = true;
    }
    if (data.disciplineOtch02 && typeof data.disciplineOtch02 === 'object') {
      state.disciplineOtch02 = Object.assign({}, data.disciplineOtch02);
      changed = true;
    }
    if (data.sessionRole) {
      state.sessionRole = String(data.sessionRole);
      if (data.sessionName) state.sessionName = String(data.sessionName);
      changed = true;
    }
    if (data.cashMeta && typeof data.cashMeta === 'object') {
      state.cashMeta = Object.assign({}, data.cashMeta);
      if (Array.isArray(state.cash)) {
        state.cash.forEach((c) => {
          const m = c && c.date ? data.cashMeta[String(c.date).slice(0, 10)] : null;
          if (m) {
            if (m.zPhotoUrl) c.zPhotoUrl = m.zPhotoUrl;
            if (m.cashOpening !== undefined) c.cashOpening = Number(m.cashOpening) || 0;
            if (m.cashEncashment !== undefined) c.cashEncashment = Number(m.cashEncashment) || 0;
            if (m.cashFact !== undefined && m.cashFact !== null) c.cashFact = Number(m.cashFact);
            if (m.cashDiff !== undefined && m.cashDiff !== null) c.cashDiff = Number(m.cashDiff);
            if (m.secondBarista !== undefined) c.secondBarista = String(m.secondBarista || '').trim();
          }
        });
      }
      changed = true;
    }
    if (Array.isArray(data.staff) && data.staff.length) {
      const prevMap = {};
      (state.staff || []).forEach((s) => { prevMap[s.name] = s; });
      state.staff = data.staff.map((s, idx) => {
        const prev = prevMap[s.name] || {};
        return Object.assign({}, prev, {
          id: s.id || prev.id || ('st_' + idx),
          name: s.name,
          role: s.role || prev.role || 'Бариста',
          shift: s.shift || prev.shift || '08:00–20:00',
          tgId: (s.tgId !== undefined && s.tgId !== null) ? String(s.tgId) : (prev.tgId || ''),
          active: s.active !== false && String(s.active || 'да').toLowerCase() !== 'нет',
          pin: '',
          pinIsDefault: prev.pinIsDefault !== false
        });
      });
      changed = true;
    }
    if (Array.isArray(data.ttk) && !data.requiresAuthForDetails) {
      state.ttk = data.ttk.map((k) => ({
        id: k.id || ('ttk_' + Math.random().toString(36).slice(2, 6)),
        name: k.name || '',
        vol: k.vol || k.volume || '250 мл (M)',
        cat: k.cat || k.category || 'Классика',
        price: Number(k.price || 0),
        avgPrice: Number(k.avgPrice != null ? k.avgPrice : (k.price || 0)),
        cost: Number(k.cost || 0),
        recipe: k.recipe || '',
        serve: k.serve || k.serving || ''
      }));
      changed = true;
    }
    if (data.dailyPlans && typeof data.dailyPlans === 'object') {
      const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
      const prevByDay = {};
      (state.plans || []).forEach((p) => { prevByDay[p.day] = p; });
      state.plans = days.map((d) => {
        const p = data.dailyPlans[d] || {};
        const prev = prevByDay[d] || {};
        const hasRev = (p.revenue !== undefined && p.revenue !== '') || (p.rev !== undefined && p.rev !== '');
        const rev = hasRev ? Math.max(0, Number(p.revenue !== undefined && p.revenue !== '' ? p.revenue : p.rev)) : (prev.rev !== undefined ? Number(prev.rev) : Number(state.plan || 2200));
        const hasAvg = (p.avgCheck !== undefined && p.avgCheck !== '') || (p.avg !== undefined && p.avg !== '');
        const avg = hasAvg ? Math.max(0, Number(p.avgCheck !== undefined && p.avgCheck !== '' ? p.avgCheck : p.avg)) : (prev.avg !== undefined ? Number(prev.avg) : 35);
        const hasChk = (p.checks !== undefined && p.checks !== '');
        const checks = hasChk ? Math.max(0, Number(p.checks)) : (prev.checks !== undefined ? Number(prev.checks) : 75);
        return {
          day: d,
          rev: isNaN(rev) ? 2200 : rev,
          revenue: isNaN(rev) ? 2200 : rev,
          avg: isNaN(avg) ? 35 : avg,
          avgCheck: isNaN(avg) ? 35 : avg,
          checks: isNaN(checks) ? 75 : checks,
          roster: (data.shiftRoster && data.shiftRoster[d] !== undefined ? data.shiftRoster[d] : (p.roster !== undefined ? p.roster : (prev.roster || '')))
        };
      });
      changed = true;
    }
    if (data.userActiveState && typeof data.userActiveState === 'object') {
      state.liveProgress = state.liveProgress || {};
      Object.keys(data.userActiveState).forEach((k) => {
        const rec = data.userActiveState[k];
        if (rec && rec.block && Number(rec.total) > 0) {
          const who = rec.userName || k.split(':')[0] || k;
          state.liveProgress[who] = { block: rec.block, done: Number(rec.done || 0), total: Number(rec.total || 0), updatedAt: rec.updatedAt || '' };
        }
      });
      changed = true;
    }
    if (data.staffPresence && typeof data.staffPresence === 'object') {
      state.staffPresence = data.staffPresence;
      changed = true;
    }
    if (data.tgConfiguredOnServer !== undefined) {
      state.tgConfiguredOnServer = !!data.tgConfiguredOnServer;
      changed = true;
    }
    if (data.tgChat !== undefined) {
      state.tgChat = String(data.tgChat || '');
      changed = true;
    }
    if (data.webappUrl !== undefined) {
      state.webappUrl = String(data.webappUrl || '');
      changed = true;
    }
    if (data.autopilotEnabled !== undefined) {
      state.autopilotEnabled = !!data.autopilotEnabled;
      changed = true;
    }
    if (Array.isArray(data.salesLog)) {
      state.salesLog = data.salesLog.map((x) => ({
        date: String(x.date || '').slice(0, 10),
        shift: x.shift || '',
        barista: x.barista || 'Бариста',
        name: x.name || '',
        kind: (String(x.kind||'').toLowerCase()==='coffee'?'Кофе':(String(x.kind||'').toLowerCase()==='non_coffee'?'Не-кофе':(x.kind||'Прочее'))),
        price: Number(x.price || 0),
        qty: Number(x.qty || 0),
        sum: Number(x.sum || ((Number(x.price || 0)) * (Number(x.qty || 0))))
      })).filter((x) => x.date && x.name && x.qty > 0);
      changed = true;
    }
    if (data.txAnalytics && typeof data.txAnalytics === 'object') {
      state.txAnalytics = data.txAnalytics;
      changed = true;
    }
    if (Array.isArray(data.inventory)) {
      state.inventory = data.inventory.map((it, idx) => ({
        id: it.id || ('inv_' + idx),
        name: it.name || '',
        category: it.category || 'Сырьё',
        unit: it.unit || 'г',
        stock: Number(it.stock || 0),
        minStock: Number(it.minStock || 0),
        updatedAt: String(it.updatedAt || '').slice(0, 10)
      })).filter((it) => it.name);
      changed = true;
    }
    if (Array.isArray(data.inventoryMoves)) {
      state.inventoryMoves = data.inventoryMoves.map((m) => ({
        id: m.id || ('mv_' + Math.random().toString(36).slice(2, 6)),
        itemId: m.itemId || '',
        name: m.name || '',
        category: m.category || 'Сырьё',
        type: m.type || 'edit',
        delta: Number(m.delta || 0),
        stockAfter: Number(m.stockAfter || 0),
        unit: m.unit || 'шт',
        date: String(m.date || '').slice(0, 10),
        time: m.time || '',
        actor: m.actor || 'Администратор',
        note: m.note || ''
      }));
      changed = true;
    }
    if (Array.isArray(data.expiryItems)) {
      state.expiryItems = data.expiryItems.map((x) => ({
        id: x.id || ('exp_' + Math.random().toString(36).slice(2, 6)),
        title: x.title || x.name || '',
        category: x.category || 'Бар',
        openedAtMs: Number(x.openedAtMs || 0),
        expiresAtMs: Number(x.expiresAtMs || 0),
        date: String(x.date || (x.openedAtMs ? formatLocalISO(new Date(Number(x.openedAtMs))) : '')).slice(0, 10),
        expiresDate: String(x.expiresDate || (x.expiresAtMs ? formatLocalISO(new Date(Number(x.expiresAtMs))) : '')).slice(0, 10),
        status: x.status || 'active',
        who: x.who || x.openedBy || ''
      }));
      changed = true;
    }
    if (Array.isArray(data.auditLog) && data.auditLog.length) {
      state.auditLog = data.auditLog.map((a) => ({
        date: String(a.date || '').slice(0, 10),
        time: a.time || '',
        actor: a.actor || 'Система',
        text: a.text || a.action || '',
        rev: a.rev || state.cloudRev || state.rev || 1
      }));
      changed = true;
    }
    if (Array.isArray(data.announcements)) {
      state.announcements = data.announcements;
      changed = true;
    }
    if (data.serverTime) {
      state.serverTime = String(data.serverTime);
      changed = true;
    }
    return changed;
  }

  function dispatchStateChange(st, actor, desc) {
    if (!desc || !st) return;
    if (desc.indexOf('Сдан чек-лист') === 0 && st.checklists && st.checklists.length) {
      const last = st.checklists[0];
      const items = Array.isArray(last.items) && last.items.length
        ? last.items.map((it) => {
            const opRef = (it && (it.photoOpId || it.photo_op_id)) || '';
            return Object.assign({}, it, {
              photoOpId: opRef,
              photo_op_id: opRef,
              photo_url: (it && (it.photo_url || it.photoUrl)) || '',
              isIncident: !!(it && it.isIncident),
              incidentReported: !!(it && it.incidentReported),
              incidentId: (it && it.incidentId) || '',
              comment: (it && it.comment) || '',
              priority: (it && it.priority) || ''
            });
          })
        : (Array.isArray(last.photos) ? last.photos.map((u, idx) => ({ title: 'Фото ' + (idx + 1), photo_url: u, isIncident: false })) : []);
      enqueueOp('submit_checklist', {
        block: last.block,
        who: last.who || actor,
        userName: last.who || actor,
        date: last.date || localISO(),
        deadline: last.deadline || '22:00',
        isLate: !!last.isLate,
        items: items
      });
    } else if (desc.indexOf('Закрыта касса') === 0 && st.cash && st.cash.length) {
      const mDt = desc.match(/(\d{4}-\d{2}-\d{2})/);
      const targetDt = mDt ? mDt[1] : '';
      const last = (targetDt ? st.cash.find((c) => c && c.date === targetDt) : null) || st.cash[0];
      const rev = Number(last.revenue || last.total || ((Number(last.cash) || 0) + (Number(last.card) || 0)));
      enqueueOp('submit_cash', {
        date: last.date || localISO(),
        who: last.barista || last.who || actor,
        userName: last.barista || last.who || actor,
        total: rev,
        revenue: rev,
        cash: Number(last.cash || 0),
        card: Number(last.card || 0),
        checks: Number(last.checks || 0),
        writeoff: Number(last.writeoff || 0),
        writeoffShots: last.writeoffShots != null ? Number(last.writeoffShots) : undefined,
        writeoffShotsBreakdown: last.writeoffShotsBreakdown || undefined,
        counterStart: last.counterStart != null ? Number(last.counterStart) : undefined,
        counterEnd: last.counterEnd != null ? Number(last.counterEnd) : undefined,
        grinderHouseCounter: last.grinderHouseCounter != null ? Number(last.grinderHouseCounter) : undefined,
        grinderSecondCounter: last.grinderSecondCounter != null ? Number(last.grinderSecondCounter) : undefined,
        zPhotoUrl: last.zPhotoUrl || '',
        zPhotoOpId: last.zPhotoOpId || '',
        grinderPhotoUrl: last.grinderPhotoUrl || '',
        grinderPhotoOpId: last.grinderPhotoOpId || '',
        grinder2PhotoUrl: last.grinder2PhotoUrl || '',
        grinder2PhotoOpId: last.grinder2PhotoOpId || '',
        cashOpening: last.cashOpening !== undefined ? Number(last.cashOpening) : '',
        cashEncashment: last.cashEncashment !== undefined ? Number(last.cashEncashment) : '',
        cashFact: (last.cashFact !== undefined && last.cashFact !== '' && last.cashFact !== null) ? Number(last.cashFact) : null,
        secondBarista: String(last.secondBarista || '').trim()
      });
    } else if (desc.indexOf('Проблема:') === 0 || desc.indexOf('Внеплановая поломка:') === 0) {
      const inc = st.incidents && st.incidents[0];
      if (inc) enqueueOp('report_standalone_incident', {
        id: inc.id,
        block: inc.block || '',
        step: inc.step || inc.zone || 'Поломка',
        zone: inc.zone || inc.step || 'Поломка',
        comment: inc.text || '',
        text: inc.text || '',
        priority: inc.priority || 'Терпит',
        who: inc.who || actor,
        userName: inc.who || actor,
        date: inc.date || localISO(),
        photoUrl: inc.photoUrl || '',
        photo_url: inc.photoUrl || '',
        photo: inc.photoUrl || '',
        photoOpId: inc.photoOpId || ''
      });
    } else if (desc.indexOf('Решён инцидент') === 0) {
      enqueueOp('update_incident', { id: desc.replace('Решён инцидент ', '').trim(), status: 'Решена' });
    } else if ((desc.indexOf('Добавлен расход') === 0 || desc.indexOf('Выплата зарплаты') === 0) && st.expenses && st.expenses.length) {
      const e = st.expenses[0];
      enqueueOp('add_expense', { id: e.id, date: e.date || localISO(), category: e.category, amount: e.amount, comment: e.comment, who: e.who || actor });
    } else if (desc.indexOf('Удалён расход') === 0) {
      enqueueOp('delete_expense', { id: desc.replace('Удалён расход ', '').trim() });
    } else if (desc.indexOf('Обновлены настройки точки') === 0) {
      const sItems = [
        { id: 'LOCATION', value: String(st.location || 'ILLY') },
        { id: 'WO_NORM', value: String(st.woNorm || 15) },
        { id: 'INIT_COUNTER', value: String(st.initCounter || 600) },
        { id: 'PHOTO_ALL', value: st.photoAll ? 'да' : 'нет' }
      ];
      if (st.standardFlags002 && typeof st.standardFlags002 === 'object') {
        sItems.push({ id: 'DISCIPLINE_TARGET_PCT', value: String(st.standardFlags002.DISCIPLINE_TARGET_PCT || 90) });
        sItems.push({ id: 'GRINDER_COUNTERS_MODE', value: String(st.standardFlags002.GRINDER_COUNTERS_MODE || 'house_only') });
        sItems.push({ id: 'WC_LINECHECK_MEDIA', value: String(st.standardFlags002.WC_LINECHECK_MEDIA || 'photo') });
        sItems.push({ id: 'GOOD_DEEDS_SATURDAY_ENABLED', value: st.standardFlags002.GOOD_DEEDS_SATURDAY_ENABLED === false ? 'false' : 'true' });
      }
      enqueueOp('save_all_settings', { items: sItems });
    } else if (desc.indexOf('Окно «') === 0 || desc.indexOf('Создан блок') === 0) {
      enqueueOp('save_checklist_blocks', { blocks: st.blocks || [] });
    } else if (desc.indexOf('Открыт блок') === 0) {
      const m = desc.match(/«([^»]+)»/);
      if (m) enqueueOp('extend_deadline', { date: localISO(), block: m[1], openFrom: '00:00', until: '23:59', reason: 'Открыто владельцем' });
    } else if (desc.indexOf('Обновлён план') === 0 && st.plans) {
      const plansObj = {};
      const rosterObj = {};
      (st.plans || []).forEach((p) => {
        plansObj[p.day] = {
          revenue: Number(p.rev || p.revenue || st.plan || 2200),
          avgCheck: Number(p.avg || p.avgCheck || st.minAvgCheck || 35),
          checks: Number(p.checks || st.planChecks || 75)
        };
        if (p.roster !== undefined) rosterObj[p.day] = String(p.roster || '');
      });
      enqueueOp('save_daily_plans', { plans: plansObj, roster: rosterObj });
    /* P0.2: смена PIN выполняется только напрямую через changeStaffPin() без локальной очереди */
    } else if (desc.indexOf('Привязан Telegram ID') === 0) {
      const s = (st.staff || []).find((x) => x.name === actor);
      const tgCur = getTelegramUser();
      if (s && s.tgId && getSession().staffToken) enqueueOp('bind_telegram_user', { staffName: s.name, name: s.name, tgId: s.tgId, tgUsername: (tgCur && tgCur.username) || '', tgFirstName: (tgCur && tgCur.firstName) || '', initData: (tgCur && tgCur.initData) || '', tgInitData: (tgCur && tgCur.initData) || '' });
    } else if (desc.indexOf('Обновлён сотрудник') === 0) {
      const nm = desc.replace('Обновлён сотрудник ', '').trim();
      const s = (st.staff || []).find((x) => x.name === nm);
      if (s) {
        enqueueOp('save_staff', { id: s.id, name: s.name, role: s.role, shop: s.shop || st.location || 'ILLY', active: s.active === false ? 'нет' : 'да', tgId: s.tgId || '' });
        if (s.pin) {
          enqueueOp('save_staff_pins', { pins: [{ name: s.name, pin: s.pin }] });
          s.pin = '';
          try {
            const curSt = JSON.parse(localStorage.getItem(LEGACY_STORE_KEY) || 'null');
            if (curSt && Array.isArray(curSt.staff)) {
              curSt.staff.forEach((x) => { if (x && x.pin) x.pin = ''; });
              localStorage.setItem(LEGACY_STORE_KEY, JSON.stringify(curSt));
            }
          } catch (_) {}
        }
      }
    } else if (desc.indexOf('Обновлена ТТК') === 0) {
      const nm = desc.replace('Обновлена ТТК ', '').trim();
      const k = (st.ttk || []).find((x) => String(x.id) === nm || x.name === nm);
      if (k) enqueueOp('save_ttk', Object.assign({}, k, {
        volume: k.vol || k.volume || '250 мл (M)',
        category: k.cat || k.category || 'Классика',
        serving: k.serve || k.serving || '',
        avgPrice: k.avgPrice != null ? Number(k.avgPrice) : Number(k.price || 0)
      }));
    } else if (desc.indexOf('Добавлена задача') === 0 && st.tasks && st.tasks.length) {
      const t = st.tasks[st.tasks.length - 1];
      enqueueOp('save_task', Object.assign({}, t, { photo: t.photo ? 'да' : 'нет', responsible: t.owner || 'Бариста', active: 'да' }));
    } else if (desc.indexOf('Обновлена задача ') === 0) {
      const tid = desc.replace('Обновлена задача ', '').trim();
      const t = (st.tasks || []).find((x) => String(x.id) === tid);
      if (t) enqueueOp('save_task', Object.assign({}, t, { photo: t.photo ? 'да' : 'нет', responsible: t.owner || 'Бариста', active: t.active === false ? 'нет' : 'да' }));
    } else if (desc.indexOf('Удалена задача ') === 0) {
      const tid = desc.replace('Удалена задача ', '').trim();
      if (tid) enqueueOp('delete_task', { id: tid });
    } else if (desc.indexOf('Возвращено окно «') === 0) {
      const m = desc.match(/«([^»]+)»/);
      if (m) enqueueOp('extend_deadline', { date: localISO(), block: m[1], clear: true });
    } else if (desc.indexOf('Удалён сотрудник ') === 0) {
      const nm = desc.replace('Удалён сотрудник ', '').trim();
      if (nm) enqueueOp('delete_staff', { name: nm });
    } else if (desc.indexOf('Удалена ТТК ') === 0) {
      const kid = desc.replace('Удалена ТТК ', '').trim();
      if (kid) enqueueOp('delete_ttk', { id: kid });
    }
  }

  let _lastActive = Date.now();
  let _pollTimer = null;

  function startCloudLoop(opts) {
    const mode = (opts && opts.mode) || 'terminal';
    _activeMode = mode;
    const getState = opts && opts.getState;
    const onSynced = opts && opts.onSynced;
    const onAuthRequired = opts && opts.onAuthRequired;
    let _lastAuthPromptedAt = 0;

    // Full Telegram WebApp native adaptation (viewport, safe-area, swipe-lock, theme colors, BackButton)
    function syncTelegramChromeColors(tg) {
      try {
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const bg = isDark ? '#121110' : '#F6F3EF';
        if (typeof tg.setHeaderColor === 'function') tg.setHeaderColor(bg);
        if (typeof tg.setBackgroundColor === 'function') tg.setBackgroundColor(bg);
        if (typeof tg.setBottomBarColor === 'function') tg.setBottomBarColor(bg);
      } catch (_) {}
    }

    function syncTelegramViewport(tg) {
      try {
        const root = document.documentElement;
        if (tg.viewportStableHeight) {
          root.style.setProperty('--app-vh', Math.round(tg.viewportStableHeight) + 'px');
        }
        const sa = tg.safeAreaInset || {};
        const csa = tg.contentSafeAreaInset || {};
        const topPx = (Number(sa.top) || 0) + (Number(csa.top) || 0);
        const botPx = (Number(sa.bottom) || 0) + (Number(csa.bottom) || 0);
        if (topPx > 0) root.style.setProperty('--tg-safe-top', topPx + 'px');
        if (botPx > 0) root.style.setProperty('--tg-safe-bottom', botPx + 'px');
        if (window.CoffeeShared && typeof window.CoffeeShared.initResponsiveEnv === 'function') {
          window.CoffeeShared.initResponsiveEnv();
        }
      } catch (_) {}
    }

    function initTelegramWebAppSafe() {
      try {
        const tg = window.Telegram && window.Telegram.WebApp;
        if (tg) {
          tg.ready();
          tg.expand();
          let tgSess = '';
          try { tgSess = sessionStorage.getItem('__telegram__initParams') || ''; } catch (_) {}
          const hasTgUrl = /tgWebApp(?:Data|Platform|Version)=/i.test((window.location && (window.location.hash + '&' + window.location.search)) || '');
          if (tg.initData || (tg.initDataUnsafe && tg.initDataUnsafe.user) || (tg.platform && tg.platform !== 'unknown') || hasTgUrl || tgSess.trim().length > 2) {
            document.documentElement.classList.add('is-tg-webapp');
          }
          if (window.CoffeeShared && typeof window.CoffeeShared.initResponsiveEnv === 'function') {
            window.CoffeeShared.initResponsiveEnv();
          }
          if (typeof tg.disableVerticalSwipes === 'function') {
            try { tg.disableVerticalSwipes(); } catch (_) {}
          }
          syncTelegramChromeColors(tg);
          syncTelegramViewport(tg);
          if (!window._tgWebAppEventsBound && typeof tg.onEvent === 'function') {
            window._tgWebAppEventsBound = true;
            tg.onEvent('viewportChanged', () => syncTelegramViewport(tg));
            tg.onEvent('safeAreaChanged', () => syncTelegramViewport(tg));
            tg.onEvent('contentSafeAreaChanged', () => syncTelegramViewport(tg));
            tg.onEvent('themeChanged', () => syncTelegramChromeColors(tg));
            // Sync Telegram header/bg color when user switches app theme manually
            if (typeof MutationObserver !== 'undefined') {
              new MutationObserver(() => syncTelegramChromeColors(tg)).observe(document.documentElement, {
                attributes: true,
                attributeFilter: ['data-theme']
              });
            }
          }
          return true;
        }
      } catch (_) {}
      return false;
    }
    if (!initTelegramWebAppSafe() && typeof window !== 'undefined') {
      window.addEventListener('DOMContentLoaded', initTelegramWebAppSafe, { once: true });
      window.addEventListener('load', initTelegramWebAppSafe, { once: true });
    }

    async function pullNow(forceFull) {
      if (!API_URL || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        if (getState) {
          const stOff = getState();
          stOff.liveConnected = false;
          stOff.pendingSyncCount = readOutbox().length;
        }
        return null;
      }
      if (_pullInFlight) {
        if (forceFull) _pullPendingForce = true;
        return { skipped: true, inFlight: true };
      }
      if (_activeMutations > 0) {
        _pullPendingForce = true;
        return { skipped: true, reason: 'mutation_in_flight' };
      }

      _pullInFlight = true;
      const genAtStart = _sessionGen;
      try {
        const fl = await flushOutbox(!!forceFull);
        if (fl && fl.flushed > 0) _lastServerRev = '';
        if (fl && fl.pending > 0 && getState) {
          getState().pendingSyncCount = fl.pending;
        }
        const seqBefore = _localMutationSeq;
        const t0 = Date.now();
        let srvRev = '';
        if (!forceFull) {
          const revRes = await gasGet({ action: 'get_rev', sinceRev: _lastServerRev });
          _lastRttMs = Math.max(1, Date.now() - t0);
          srvRev = revRes && (revRes.rev != null ? String(revRes.rev) : '');
          if (revRes && revRes.serverVersion && getState) { getState().serverVersion = String(revRes.serverVersion); }
          if (srvRev && srvRev === _lastServerRev) {
            if (getState) {
              const stOk = getState();
              stOk.liveConnected = true;
              stOk.syncError = '';
              stOk.pendingSyncCount = readOutbox().length;
            }
            return { changed: false, rev: srvRev };
          }
        }

        let data = null;
        const sess = getSession();
        if (mode === 'owner' && sess.adminToken) {
          const usedAdminTok = sess.adminToken;
          data = await gasPost('admin', { sessionToken: usedAdminTok });
          if (data && data.ok === false && /PIN_REQUIRED|PIN_INVALID|FORBIDDEN|SETUP_REQUIRED/i.test(String(data.error || ''))) {
            const latestAdminTok = getSession().adminToken || '';
            if (latestAdminTok && latestAdminTok !== usedAdminTok) {
              data = await gasPost('admin', { sessionToken: latestAdminTok });
            } else if (genAtStart === _sessionGen) {
              setSession({ adminToken: '', adminRole: '', adminName: '' });
              if (onAuthRequired) onAuthRequired(String(data.error || 'PIN_REQUIRED'));
              data = await gasGet({ action: 'get_checklists', nocache: '1' });
            }
          }
        } else if (mode === 'owner' && !sess.adminToken) {
          const nowP = Date.now();
          if (onAuthRequired && nowP - _lastAuthPromptedAt > 15000) {
            _lastAuthPromptedAt = nowP;
            onAuthRequired('PIN_REQUIRED');
          }
          data = await gasGet({ action: 'get_checklists', nocache: '1' });
        } else if (mode === 'terminal') {
          let activeStaffTok = (getSession().staffToken) || sess.staffToken || '';
          if (!activeStaffTok) {
            const tgPre = getTelegramUser();
            if (tgPre && tgPre.initData) {
              try {
                const rePre = await autoLoginEmployee(getState ? getState() : null);
                if (rePre && rePre.ok) activeStaffTok = getSession().staffToken || '';
              } catch (_) {}
            }
            if (!activeStaffTok) activeStaffTok = getSession().staffToken || '';
          }
          if (activeStaffTok) {
            data = await gasPost('staff_bootstrap', { sessionToken: activeStaffTok });
            if (data && data.ok === false && /AUTH_REQUIRED|EXPIRED|INVALID_SESSION/i.test(String(data.error || ''))) {
              const latestTok = getSession().staffToken || '';
              if (latestTok && latestTok !== activeStaffTok) {
                data = await gasPost('staff_bootstrap', { sessionToken: latestTok });
              } else if (genAtStart === _sessionGen) {
                setSession({ staffToken: '' });
                const tgLive = getTelegramUser();
                if (tgLive && tgLive.initData) {
                  try {
                    const reAuth = await autoLoginEmployee(getState ? getState() : null);
                    const freshSess = getSession();
                    if (reAuth && reAuth.ok && freshSess.staffToken) {
                      data = await gasPost('staff_bootstrap', { sessionToken: freshSess.staffToken });
                    }
                  } catch (_) {}
                }
                if ((!data || data.ok === false) && !getSession().staffToken) {
                  if (onAuthRequired) onAuthRequired(String((data && data.error) || 'STAFF_AUTH_REQUIRED'));
                  data = await gasGet({ action: 'get_checklists', nocache: '1' });
                }
              }
            }
          } else {
            if (getSession().staffName && onAuthRequired && Date.now() - _lastAuthPromptedAt > 15000) {
              _lastAuthPromptedAt = Date.now();
              onAuthRequired('STAFF_AUTH_REQUIRED');
            }
            data = await gasGet({ action: 'get_checklists', nocache: '1' });
          }
        } else {
          data = await gasGet({ action: 'get_checklists', nocache: '1' });
        }
        if (forceFull) {
          _lastRttMs = Math.max(1, Date.now() - t0);
          if (data && data.rev != null) srvRev = String(data.rev);
          if (data && data.serverVersion && getState) { getState().serverVersion = String(data.serverVersion); }
        }
        // Если за время сетевого запроса сменился пользователь/токен — не применяем устаревший ответ
        if (genAtStart !== _sessionGen) {
          _pullPendingForce = true;
          return { skipped: true, reason: 'session_changed' };
        }
        // Anti-race guard: skip merge only if an active save or very recent (<10s) own outbox op is in flight.
        // Foreign-staff or older retrying outbox items must NEVER deadlock cross-device sync!
        const curOutbox = readOutbox();
        const nowTs = Date.now();
        const hasRecentOwnOutbox = curOutbox.some((it) => {
          if (!it) return false;
          if (it.ownerRole === 'staff' && it.ownerName && sess.staffName && it.ownerName !== sess.staffName) return false;
          return it.ts && (nowTs - Number(it.ts)) < 10000;
        });
        if (_localMutationSeq !== seqBefore || _activeMutations > 0) {
          _pullPendingForce = true;
          return { skipped: true, reason: 'local_mutation_race' };
        }
        if (hasRecentOwnOutbox) {
          return { skipped: true, reason: 'recent_outbox_pending' };
        }
        const prevRev = _lastServerRev;
        if (srvRev && data && data.ok !== false) _lastServerRev = srvRev;
        if (data && getState) {
          const st = getState();
          const changed = mergeServerIntoState(st, data);
          if (srvRev) st.cloudRev = srvRev;
          st.lastSyncAt = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
          st.lastRttMs = _lastRttMs;
          st.liveConnected = true;
          st.syncError = '';
          st.pendingSyncCount = readOutbox().length;
          if ((changed || forceFull || (srvRev && srvRev !== prevRev)) && onSynced) onSynced(st, srvRev, _lastRttMs);
          return { changed: changed, rev: srvRev, rttMs: _lastRttMs };
        }
      } catch (err) {
        if (getState) {
          const stErr = getState();
          stErr.liveConnected = false;
          stErr.syncError = String((err && err.message) || err || 'SYNC_ERROR');
          stErr.pendingSyncCount = readOutbox().length;
          if (onSynced) onSynced(stErr, _lastServerRev, _lastRttMs);
        }
      } finally {
        _pullInFlight = false;
        if (_pullPendingForce) {
          _pullPendingForce = false;
          setTimeout(() => { pullNow(true); }, 150);
        }
      }
      return null;
    }

    function nextDelay() {
      if (typeof document !== 'undefined' && document.hidden) {
        return Number(CFG.SYNC_HIDDEN_MS) || 60000;
      }
      const idle = Date.now() - _lastActive;
      const a = Number(CFG.SYNC_ACTIVE_MS) || Number(CFG.SYNC_INTERVAL_MS) || 5000;
      const w = Number(CFG.SYNC_WARM_MS) || 10000;
      const idl = Number(CFG.SYNC_IDLE_MS) || Number(CFG.SYNC_IDLE_INTERVAL_MS) || 30000;
      return idle < 120000 ? a : (idle < 600000 ? w : idl);
    }

    function schedule() {
      clearTimeout(_pollTimer);
      _pollTimer = setTimeout(async () => {
        await pullNow(false);
        schedule();
      }, nextDelay());
    }

    if (typeof window !== 'undefined') {
      ['pointerdown', 'keydown', 'touchstart'].forEach((ev) =>
        window.addEventListener(ev, () => { _lastActive = Date.now(); }, { passive: true })
      );
      let _lastWakeAt = 0;
      const wake = () => {
        const now = Date.now();
        if (now - _lastWakeAt < 600) return;
        _lastWakeAt = now;
        _lastActive = now;
        flushOutbox(true).catch(() => {}).then(() => pullNow(false)).finally(schedule);
      };
      window.addEventListener('focus', wake);
      window.addEventListener('online', () => {
      try {
        const st = getState();
        if (st) st.liveConnected = true;
        if (typeof window.dispatchEvent === 'function') window.dispatchEvent(new CustomEvent('coffee-sync-status'));
      } catch (_) {}
      wake();
    });
    window.addEventListener('offline', () => {
      try {
        const st = getState();
        if (st) st.liveConnected = false;
        if (typeof window.dispatchEvent === 'function') window.dispatchEvent(new CustomEvent('coffee-sync-status'));
      } catch (_) {}
    });
      window.addEventListener('pageshow', (ev) => { if (ev && ev.persisted) wake(); });
      const flushOnLeave = () => { if (readOutbox().length > 0) flushOutbox(true).catch(() => {}); };
      window.addEventListener('pagehide', flushOnLeave);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') wake();
          else if (document.visibilityState === 'hidden') flushOnLeave();
        });
      }
      try {
        if (window.Telegram && window.Telegram.WebApp && typeof window.Telegram.WebApp.onEvent === 'function') {
          window.Telegram.WebApp.onEvent('activated', wake);
          window.Telegram.WebApp.onEvent('deactivated', flushOnLeave);
        }
      } catch (_) {}
      if (_bc) {
        _bc.onmessage = (ev) => {
          if (ev && ev.data && ev.data.type === 'sync_bump') {
            _lastServerRev = '';
            pullNow(true);
          }
        };
      }
      window.addEventListener('storage', (ev) => {
        if (ev && ev.key === SYNC_PING_KEY && ev.newValue) {
          _lastServerRev = '';
          pullNow(true);
        }
      });
    }

    _syncCallbacks = { pullNow: pullNow, flushOutbox: flushOutbox };
    pullNow(true).finally(schedule);
    return _syncCallbacks;
  }

  function getTelegramUser() {
    try {
      const tg = window.Telegram && window.Telegram.WebApp;
      if (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
        const u = tg.initDataUnsafe.user;
        return {
          id: 'TG-' + u.id,
          rawId: String(u.id),
          username: String(u.username || '').replace(/^@+/, '').trim(),
          initData: tg.initData || '',
          tgInitData: tg.initData || '',
          clientId: getClientId(),
          firstName: u.first_name || '',
          name: u.first_name || ''
        };
      }
      // Fallback до полной загрузки async telegram-web-app.js: читаем #tgWebAppData из location.hash или sessionStorage
      let rawInitData = '';
      if (window.location && window.location.hash && window.location.hash.indexOf('tgWebAppData=') >= 0) {
        const hp = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        rawInitData = hp.get('tgWebAppData') || '';
      }
      if (!rawInitData) {
        try {
          const ssParams = JSON.parse(sessionStorage.getItem('__telegram__initParams') || 'null');
          if (ssParams && ssParams.tgWebAppData) rawInitData = String(ssParams.tgWebAppData);
        } catch (_) {}
      }
      if (rawInitData) {
        const sp = new URLSearchParams(rawInitData);
        const userStr = sp.get('user');
        if (userStr) {
          const u = JSON.parse(userStr);
          if (u && u.id != null) {
            return {
              id: 'TG-' + u.id,
              rawId: String(u.id),
              username: String(u.username || '').replace(/^@+/, '').trim(),
              initData: rawInitData,
              tgInitData: rawInitData,
              clientId: getClientId(),
              firstName: u.first_name || '',
              name: u.first_name || ''
            };
          }
        }
      }
    } catch (_) {}
    return null;
  }

  function getDeepLinkBlock() {
    try {
      if (typeof window !== 'undefined' && window.location && window.location.search) {
        const sp = new URLSearchParams(window.location.search);
        const b = sp.get('block') || sp.get('checklist') || '';
        if (b) return b.trim();
      }
      const tg = typeof window !== 'undefined' && window.Telegram && window.Telegram.WebApp;
      const startParam = tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param;
      if (startParam) {
        const raw = String(startParam).trim();
        if (raw.indexOf('block_') === 0) return decodeURIComponent(raw.slice(6));
        return raw;
      }
    } catch (_) {}
    return '';
  }

  function normTgNum(val) {
    return String(val || '').replace(/^TG-/i, '').replace(/[^0-9-]/g, '').trim();
  }

  let _autoLoginInFlight = null;
  async function autoLoginEmployee(state) {
    if (_autoLoginInFlight) return _autoLoginInFlight;
    _autoLoginInFlight = _autoLoginEmployeeImpl(state).finally(() => { _autoLoginInFlight = null; });
    return _autoLoginInFlight;
  }
  async function _autoLoginEmployeeImpl(state) {
    const tg = getTelegramUser();
    const sess = getSession();
    const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);
    // 1. Telegram Mini App auto-login by Telegram User ID or @username (с автоповтором SERVER_BUSY)
    if (tg && (tg.id || tg.rawId || tg.username)) {
      let tgNetFailed = isOffline;
      if (!isOffline && tg.initData) {
        try {
          const authPayload = {
            role: 'staff',
            autoLogin: true,
            tgId: tg.id,
            rawTgId: tg.rawId,
            initData: tg.initData || '',
            tgInitData: tg.initData || '',
            clientId: getClientId()
          };
          let res = await gasPost('auth_login', authPayload);
          for (let t = 0; t < 2 && res && res.ok === false && /SERVER_BUSY|LOCK|BUSY/i.test(String(res.error || '')); t++) {
            await new Promise((r) => setTimeout(r, 650 + t * 500));
            res = await gasPost('auth_login', authPayload);
          }
          if (res && res.ok && res.sessionToken) {
            _sessionGen++;
            setSession({ staffToken: res.sessionToken, staffName: res.staffName, tgId: res.tgId || tg.id, checkedInAt: res.checkedInAt || localHHMM(), checkedInDate: localISO() });
            if (_syncCallbacks && _syncCallbacks.pullNow) _syncCallbacks.pullNow(true);
            return res;
          }
        } catch (_) {
          tgNetFailed = true;
        }
      }
      // Офлайн-фоллбэк запускается ТОЛЬКО при отсутствии интернета (никогда при отказе онлайн-сервера)
      if (tgNetFailed && state && Array.isArray(state.staff)) {
        const num = normTgNum(tg.rawId || tg.id);
        const uname = String(tg.username || '').replace(/^@+/, '').trim().toLowerCase();
        const found = state.staff.find((s) => {
          if (!s || s.active === false) return false;
          if (num && normTgNum(s.tgId) === num) return true;
          const sH = String(s.tgId || '').replace(/^@+/, '').trim().toLowerCase().split(/[\s(]/)[0];
          return !!(uname && sH && sH === uname);
        });
        if (found) {
          const hm = localHHMM();
          setSession({ staffName: found.name, tgId: found.tgId || tg.id, checkedInAt: hm, checkedInDate: localISO() });
          return {
            ok: true,
            offline: true,
            autoLoggedIn: true,
            staffName: found.name,
            tgId: found.tgId || tg.id,
            onShift: true,
            checkedInAt: hm,
            welcomeMessage: 'Добро пожаловать на смену, ' + found.name + '! Вы отмечены на работе с ' + hm + '.'
          };
        }
      }
    }
    // 2. Remembered staff session on this device — ТОЛЬКО при наличии действующего серверного токена
    if (sess && sess.staffName && sess.staffToken) {
      const hm = (sess.checkedInDate === localISO() && sess.checkedInAt) ? sess.checkedInAt : localHHMM();
      if (!isOffline) {
        const usedTok = sess.staffToken;
        try {
          let ci = await gasPost('staff_checkin', { staffName: sess.staffName, tgId: sess.tgId || '', source: 'Авто-вход (устройство)' });
          for (let t = 0; t < 2 && ci && ci.ok === false && /SERVER_BUSY|LOCK|BUSY/i.test(String(ci.error || '')); t++) {
            await new Promise((r) => setTimeout(r, 650 + t * 500));
            ci = await gasPost('staff_checkin', { staffName: sess.staffName, tgId: sess.tgId || '', source: 'Авто-вход (устройство)' });
          }
          if (ci && ci.ok) {
            const cTime = ci.checkedInAt || hm;
            setSession({ checkedInAt: cTime, checkedInDate: localISO() });
            if (_syncCallbacks && _syncCallbacks.pullNow) _syncCallbacks.pullNow(true);
            return {
              ok: true,
              autoLoggedIn: true,
              staffName: sess.staffName,
              tgId: sess.tgId || '',
              onShift: true,
              checkedInAt: cTime,
              welcomeMessage: 'С возвращением на смену, ' + sess.staffName + '! Вы отмечены на работе с ' + cTime + '.'
            };
          }
          const errStr = String((ci && ci.error) || '');
          // Сбрасываем токен ТОЛЬКО при явной ошибке авторизации (никогда при SERVER_BUSY!)
          if (/STAFF_AUTH_REQUIRED|AUTH_REQUIRED|EXPIRED|INVALID_SESSION|PIN_REQUIRED|STAFF_DISABLED/i.test(errStr)) {
            if (getSession().staffToken === usedTok) setSession({ staffToken: '' });
            return { ok: false, error: errStr || 'STAFF_AUTH_REQUIRED' };
          }
          return {
            ok: true,
            autoLoggedIn: true,
            staffName: sess.staffName,
            tgId: sess.tgId || '',
            onShift: true,
            checkedInAt: hm,
            welcomeMessage: 'С возвращением на смену, ' + sess.staffName + '!'
          };
        } catch (_) {
          // Сетевой сбой: НЕ допускаем онлайн-режим без проверки, но если сеть реально упала — пускаем офлайн с сохранённой сессией
          if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
            return { ok: false, error: 'NETWORK_ERROR' };
          }
        }
      }
      return {
        ok: true,
        offline: true,
        autoLoggedIn: true,
        staffName: sess.staffName,
        tgId: sess.tgId || '',
        onShift: true,
        checkedInAt: hm,
        welcomeMessage: 'С возвращением на смену, ' + sess.staffName + '! Вы отмечены на работе с ' + hm + '.'
      };
    }
    return { ok: false };
  }

  async function checkOutStaff(staffName) {
    try {
      await gasPost('staff_checkout', { staffName: staffName });
    } catch (_) {}
    setSession({ staffToken: '', staffName: '', checkedInAt: '', checkedInDate: '' });
    return { ok: true };
  }

  async function saveTelegramSettings(opts) {
    return gasPost('save_telegram_settings', opts || {});
  }
  async function saveStaffNotifPrefs(opts) {
    return gasPost('save_staff_notif_prefs', opts || {});
  }
  async function savePayrollRate(opts) {
    return gasPost('save_payroll_rate', opts || {});
  }
  async function reviewChecklistPhoto(opts) {
    return gasPost('review_checklist_photo', opts || {});
  }
  async function saveFoodCostMeta(opts) {
    markLocalMutation();
    return safeMutateWithOutbox('save_foodcost_meta', opts || {});
  }
  async function submitInventoryAudit(opts) {
    markLocalMutation();
    const res = await gasPost('submit_inventory_audit', opts || {});
    if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); }
    return res;
  }
  async function saveShops(shops) {
    markLocalMutation();
    return safeMutateWithOutbox('save_shops', { shops: Array.isArray(shops) ? shops : [], shopId: 'illy_main' });
  }
  async function createShop(cfg) {
    markLocalMutation();
    const res = await gasPost('create_shop', Object.assign({ shopId: 'illy_main' }, cfg || {}));
    if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); }
    return res;
  }
  async function fetchNetworkSummary(days) {
    return gasPost('network_summary', { shopId: 'illy_main', days: days == null ? 30 : Number(days) });
  }
  async function archiveOldLogs(olderThanDays) {
    markLocalMutation();
    const res = await gasPost('archive_old_logs', { olderThanDays: Number(olderThanDays) || 180 });
    if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); }
    return res;
  }
  async function createSpreadsheetBackup() {
    const res = await gasPost('create_spreadsheet_backup', {});
    if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); }
    return res;
  }
  async function testTelegramAlert(opts) {
    return gasPost('test_telegram_alert', opts || {});
  }
  async function sendTelegramAlert(payload) {
    return gasPost('send_telegram_alert', payload || {});
  }
  async function saveStaff(payload) {
    const p = Object.assign({}, payload || {});
    try {
      const res = await gasPost('save_staff', p);
      if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); return res; }
      if (res && res.ok === false) return res;
    } catch (_) {}
    enqueueOp('save_staff', p);
    return { ok: true, queued: true };
  }
  async function deleteStaff(id, name) {
    const p = { id: String(id || '').trim(), name: String(name || '').trim() };
    try {
      const res = await gasPost('delete_staff', p);
      if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); return res; }
      if (res && res.ok === false) return res;
    } catch (_) {}
    enqueueOp('delete_staff', p);
    return { ok: true, queued: true };
  }
  async function deleteTtk(id, name) {
    const p = { id: String(id || '').trim() };
    if (name) p.name = String(name).trim();
    try {
      const res = await gasPost('delete_ttk', p);
      if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); return res; }
      if (res && res.ok === false) return res;
    } catch (_) {}
    enqueueOp('delete_ttk', p);
    return { ok: true, queued: true };
  }
  async function saveChecklistBlocks(blocks, renamedBlocks) {
    const p = { blocks: Array.isArray(blocks) ? blocks : [] };
    if (renamedBlocks && Object.keys(renamedBlocks).length) p.renamedBlocks = renamedBlocks;
    try {
      const res = await gasPost('save_checklist_blocks', p);
      if (res && res.ok) { if (res.rev) _lastServerRev = String(res.rev); markLocalMutation(); notifyOtherTabs(res.rev || ''); return res; }
      if (res && res.ok === false) return res;
    } catch (_) {}
    enqueueOp('save_checklist_blocks', p);
    return { ok: true, queued: true };
  }
  async function extendDeadline(block, clear) {
    const p = clear
      ? { date: localISO(), block: block, clear: true }
      : { date: localISO(), block: block, openFrom: '00:00', until: '23:59', reason: 'Открыто владельцем' };
    try {
      const res = await gasPost('extend_deadline', p);
      if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); return res; }
      if (res && res.ok === false) return res;
    } catch (_) {}
    enqueueOp('extend_deadline', p);
    return { ok: true, queued: true };
  }
  async function saveDailyOverrides(dateIso, rosterArr, assigneesMap) {
    const p = {
      date: dateIso || localISO(),
      roster: rosterArr === undefined ? undefined : rosterArr,
      assignees: assigneesMap || {}
    };
    const res = await gasPost('save_daily_overrides', p);
    if (res && res.ok && _syncCallbacks && _syncCallbacks.pullNow) {
      _syncCallbacks.pullNow(true);
    }
    return res;
  }
  async function resolveIncident(id, actor) {
    const p = { id: String(id || '').trim(), actor: String(actor || 'Администратор') };
    if (!p.id) return { ok: false, error: 'INVALID_INCIDENT_ID' };
    markLocalMutation();
    try {
      const res = await gasPost('resolve_incident', p);
      if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); return res; }
      if (res && res.ok === false) return res;
    } catch (_) {}
    enqueueOp('resolve_incident', p);
    return { ok: true, queued: true };
  }
  async function deleteIncident(id, actor) {
    const p = { id: String(id || '').trim(), actor: String(actor || 'Администратор') };
    if (!p.id) return { ok: false, error: 'INVALID_INCIDENT_ID' };
    markLocalMutation();
    try {
      const res = await gasPost('delete_incident', p);
      if (res && res.ok) { _lastServerRev = ''; notifyOtherTabs(res.rev || ''); return res; }
      if (res && res.ok === false) return res;
    } catch (_) {}
    enqueueOp('delete_incident', p);
    return { ok: true, queued: true };
  }
  async function saveDashboardLayout(layoutObj) {
    markLocalMutation();
    try {
      const res = await gasPost('save_setting', { id: 'DASHBOARD_LAYOUT_JSON', value: JSON.stringify(layoutObj || {}) });
      if (res && res.ok) {
        if (res.rev) _lastServerRev = String(res.rev);
        notifyOtherTabs(res.rev || '');
      }
      return res;
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err || 'LAYOUT_SAVE_FAILED') };
    }
  }
  async function grantPhotoReaderAccess() {
    return gasPost('grant_photo_reader_access', {});
  }
  async function reorderTasks(block, orderedIds) {
    const payload = { block: String(block || '').trim(), orderedIds: Array.isArray(orderedIds) ? orderedIds.map(String) : [] };
    if (!payload.block || !payload.orderedIds.length) return { ok: false, error: 'INVALID_REORDER_PAYLOAD' };
    try {
      const res = await gasPost('reorder_tasks', payload);
      if (res && res.ok) return res;
      if (res && res.error && /AUTH_REQUIRED|FORBIDDEN/i.test(String(res.error))) return res;
    } catch (_) {}
    enqueueOp('reorder_tasks', payload);
    return { ok: true, queued: true };
  }
  async function saveTasksBatch(block, tasks, deleteIds) {
    const blk = String(block || '').trim();
    if (!blk) return { ok: false, error: 'INVALID_BATCH_PAYLOAD' };
    const payload = {
      block: blk,
      tasks: Array.isArray(tasks) ? tasks : [],
      deleteIds: Array.isArray(deleteIds) ? deleteIds.map(String) : []
    };
    markLocalMutation();
    _activeMutations++;
    try {
      const res = await gasPost('save_tasks_batch', payload);
      if (res && res.ok) {
        markLocalMutation();
        if (res.rev != null) _lastServerRev = String(res.rev);
        else _lastServerRev = '';
        notifyOtherTabs(res.rev || '');
        return res;
      }
      if (res && res.ok === false) return res;
    } catch (_) {} finally {
      _activeMutations = Math.max(0, _activeMutations - 1);
    }
    enqueueOp('save_tasks_batch', payload);
    return { ok: true, queued: true };
  }
  async function saveDailyPlans(plansObj, rosterObj) {
    markLocalMutation();
    _activeMutations++;
    const payload = { plans: plansObj || {}, roster: rosterObj || {} };
    try {
      const res = await gasPost('save_daily_plans', payload);
      if (res && res.ok) {
        markLocalMutation();
        if (res.rev != null) _lastServerRev = String(res.rev);
        else _lastServerRev = '';
        notifyOtherTabs(res.rev || '');
        return res;
      }
      if (res && res.error && /AUTH_REQUIRED|FORBIDDEN/i.test(String(res.error))) return res;
    } catch (_) {} finally {
      _activeMutations = Math.max(0, _activeMutations - 1);
    }
    enqueueOp('save_daily_plans', payload);
    return { ok: true, queued: true };
  }
  async function setupTriggers() {
    return gasPost('setup_autonomous_triggers', {});
  }
  async function runChecklistNotificationsNow(opts) {
    return gasPost('run_checklist_notifications_now', opts || {});
  }
  async function sendDailyDigest(dateStr) {
    return gasPost('send_daily_digest', dateStr ? { date: dateStr } : {});
  }
  async function safeMutateWithOutbox(action, payload) {
    markLocalMutation();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOp(action, payload);
      return { ok: true, queued: true };
    }
    _activeMutations++;
    try {
      const res = await gasPost(action, payload);
      if (res && res.ok === false && isRetryableServerError(res.error)) {
        enqueueOp(action, payload);
        return { ok: true, queued: true };
      }
      if (res && res.ok) {
        markLocalMutation();
        if (res.rev != null) _lastServerRev = String(res.rev);
        else _lastServerRev = '';
        notifyOtherTabs(res.rev || '');
      }
      return res;
    } catch (_) {
      enqueueOp(action, payload);
      return { ok: true, queued: true };
    } finally {
      _activeMutations = Math.max(0, _activeMutations - 1);
    }
  }
  async function saveInventoryItem(opts) {
    return safeMutateWithOutbox('save_inventory', opts || {});
  }
  async function restockInventory(id, delta, note) {
    return safeMutateWithOutbox('restock_inventory', { id: id, delta: Math.abs(Number(delta) || 0), note: note || '' });
  }
  async function deleteInventory(id) {
    return safeMutateWithOutbox('delete_inventory', { id: id });
  }
  async function writeoffInventory(id, delta, note) {
    return safeMutateWithOutbox('writeoff_inventory', { id: id, delta: Math.abs(Number(delta) || 0), note: note || '' });
  }
  async function addExpiryItem(opts) {
    return gasPost('add_expiry_item', opts || {});
  }
  async function disposeExpiryItem(id) {
    return gasPost('dispose_expiry_item', { id: id });
  }
  async function importPosBatch(days, mergeMode) {
    const payload = {
      days: days || [],
      mergeMode: mergeMode || 'sum'
    };
    try {
      const res = await gasPost('batch_submit_cash', payload);
      if (res && res.ok) {
        if (_syncCallbacks && _syncCallbacks.pullNow) _syncCallbacks.pullNow(true);
        return res;
      }
      if (!res || res.offline || isRetryableServerError(res.error)) {
        enqueueOp('batch_submit_cash', payload);
        return { ok: true, queued: true };
      }
      return res;
    } catch (err) {
      enqueueOp('batch_submit_cash', payload);
      return { ok: true, queued: true, error: String((err && err.message) || err) };
    }
  }

  const API_OBJ = {
    localISO: localISO,
    formatLocalISO: formatLocalISO,
    localHHMM: localHHMM,
    authLogin: authLogin,
    changeAdminPin: changeAdminPin,
    scrubSensitiveState,
    authLogout,
    changeStaffPin: changeStaffPin,
    resolveTokenForAction: resolveTokenForAction,
    createOpId: createOpId,
    enqueueOp: enqueueOp,
    flushOutbox: flushOutbox,
    uploadPhotoToDrive: uploadPhotoToDrive,
    uploadMediaToDrive: uploadPhotoToDrive,
    mergeServerIntoState: mergeServerIntoState,
    dispatchStateChange: dispatchStateChange,
    dispatchOperation: function (op) {
      const TYPE_TO_ACTION = {
        'cash.submit': 'submit_cash',
        'cash.import': 'batch_submit_cash',
        'checklist.submit': 'submit_checklist',
        'incident.create': 'report_standalone_incident',
        'incident.resolve': 'update_incident',
        'expense.create': 'add_expense',
        'expense.delete': 'delete_expense',
        'inventory.save': 'save_inventory',
        'inventory.restock': 'restock_inventory',
        'inventory.writeoff': 'writeoff_inventory',
        'inventory.delete': 'delete_inventory',
        'staff.update': 'save_staff',
        'ttk.update': 'save_ttk',
        'settings.update': 'save_all_settings',
        'extensions.open': 'extend_deadline',
        'extensions.clear': 'clear_deadline_extension',
        'announcement.create': 'save_announcement',
        'tasks.reorder': 'reorder_tasks',
        'tasks.batchSave': 'save_tasks_batch'
      };
      const act = TYPE_TO_ACTION[op && op.type];
      if (!act) return { ok: false, error: 'UNKNOWN_OPERATION_TYPE: ' + String(op && op.type) };
      const p = Object.assign({}, (op && op.payload) || {});
      if (op && op.actor && !p.userName) p.userName = op.actor;
      enqueueOp(act, p);
      return { ok: true, queued: true, action: act };
    },
    getFailedOps: readFailedOutbox,
    retryFailedOps: function () {
      const failed = readFailedOutbox();
      if (!failed.length) return { retried: 0 };
      const q = readOutbox();
      failed.forEach((it) => {
        q.push({
          action: it.action,
          status: 'pending',
          ownerRole: it.ownerRole || (ADMIN_ONLY_ACTIONS[it.action] ? 'admin' : 'staff'),
          ownerName: it.ownerName || '',
          payload: it.payload,
          ts: Date.now(),
          attempts: 0,
          nextRetryAt: 0
        });
      });
      writeFailedOutbox([]);
      writeOutbox(q);
      flushOutbox(true).catch(() => {});
      return { retried: failed.length };
    },
    startCloudLoop: startCloudLoop,
    getTelegramUser: getTelegramUser,
    getPendingCount: function () { return readOutbox().length; },
    getPendingOps: function () { return readOutbox(); },
    clearStaleOps: function () {
      const curSess = getSession();
      const q = readOutbox();
      // Оставляем только свежие финансовые/чек-лист операции текущего пользователя
      const kept = q.filter((x) => x && (FINANCIAL_ACTIONS.has(x.action) || x.action === 'submit_checklist') && (!x.ownerName || !curSess.staffName || x.ownerName === curSess.staffName) && (Date.now() - Number(x.ts || 0)) < 86400000);
      writeOutbox(kept);
      writeFailedOutbox([]);
      _emitSyncStatusEvent();
      return { remaining: kept.length };
    },
    getSyncStatus: function (st) {
      const curSess = getSession();
      const allPending = readOutbox();
      let activePending = 0;
      let foreignPending = 0;
      for (let i = 0; i < allPending.length; i++) {
        const it = allPending[i];
        if (it && it.ownerRole === 'staff' && it.ownerName && curSess.staffName && it.ownerName !== curSess.staffName) foreignPending++;
        else activePending++;
      }
      const failed = readFailedOutbox().length;
      const browserOnline = (typeof navigator === 'undefined' || navigator.onLine !== false);
      const srvConnected = st ? (st.liveConnected !== false) : true;
      return {
        online: browserOnline && srvConnected,
        browserOnline: browserOnline,
        liveConnected: srvConnected,
        pendingCount: activePending,
        foreignPendingCount: foreignPending,
        failedCount: failed,
        totalUnsynced: activePending + failed,
        lastRttMs: _lastRttMs || 0
      };
    },
    getLastRttMs: function () { return _lastRttMs; },
    getLastRev: function () { return _lastServerRev; },
    getSession: getSession,
    getDeepLinkBlock: getDeepLinkBlock,
    autoLoginEmployee: autoLoginEmployee,
    checkOutStaff: checkOutStaff,
    saveTelegramSettings: saveTelegramSettings,
    saveStaffNotifPrefs: saveStaffNotifPrefs,
    savePayrollRate: savePayrollRate,
    reviewChecklistPhoto: reviewChecklistPhoto,
    saveFoodCostMeta: saveFoodCostMeta,
    submitInventoryAudit: submitInventoryAudit,
    getActiveShopId: getActiveShopId,
    setActiveShopId: setActiveShopId,
    saveShops: saveShops,
    createShop: createShop,
    fetchNetworkSummary: fetchNetworkSummary,
    archiveOldLogs: archiveOldLogs,
    createSpreadsheetBackup: createSpreadsheetBackup,
    testTelegramAlert: testTelegramAlert,
    sendTelegramAlert: sendTelegramAlert,
    saveDailyPlans: saveDailyPlans,
    saveDailyOverrides: saveDailyOverrides,
    resolveIncident: resolveIncident,
    deleteIncident: deleteIncident,
    saveDashboardLayout: saveDashboardLayout,
    reorderTasks: reorderTasks,
    saveTasksBatch: saveTasksBatch,
    saveStaff: saveStaff,
    deleteStaff: deleteStaff,
    deleteTtk: deleteTtk,
    saveChecklistBlocks: saveChecklistBlocks,
    extendDeadline: extendDeadline,
    grantPhotoReaderAccess: grantPhotoReaderAccess,
    setupTriggers: setupTriggers,
    runChecklistNotificationsNow: runChecklistNotificationsNow,
    sendDailyDigest: sendDailyDigest,
    saveInventoryItem: saveInventoryItem,
    restockInventory: restockInventory,
    writeoffInventory: writeoffInventory,
    deleteInventory: deleteInventory,
    computeBackoffMs: computeBackoffMs,
    fetchWithTimeout: fetchWithTimeout,
    markLocalMutation: markLocalMutation,
    getLocalMutationSeq: function () { return _localMutationSeq; },
    addExpiryItem: addExpiryItem,
    disposeExpiryItem: disposeExpiryItem,
    importPosBatch: importPosBatch,
    logGoodDeedStatus: function (payload) {
      return enqueueOp('log_good_deed_status', payload || {});
    },
    sendDisciplineSummary: function (scope, date) {
      return gasPost('send_discipline_summary', { scope: scope || 'day', date: date || localISO() });
    },
    sendStepProgress: (function () {
      let _tm = null;
      return function (userName, block, done, total) {
        if (!userName || !block) return;
        if (_tm) clearTimeout(_tm);
        _tm = setTimeout(() => {
          _tm = null;
          enqueueOp('save_checklist_draft', { userName: userName, block: block, done: Number(done || 0), total: Number(total || 0), updatedAt: new Date().toISOString() });
        }, 1200);
      };
    })()
  };
  window.CoffeeCloudV94 = API_OBJ;
  window.CoffeeCloudV93 = API_OBJ;
  window.CoffeeCloudV92 = API_OBJ;
  window.CoffeeCloud = window.CoffeeCloudV93;
})();



if (typeof module !== 'undefined' && module.exports) { module.exports = (typeof window !== 'undefined' ? window : globalThis).CoffeeCloudV94; }
