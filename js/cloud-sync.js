/* Coffee Illy v94.0 — Fast Bidirectional Cloud Sync (Google Sheets + Drive Photos + Offline Outbox + Telegram) */
(function () {
  const CFG = window.COFFEE_CONFIG || {};
  const API_URL = CFG.API_URL || '';
  const OUTBOX_KEY = 'coffee_illy_v93_outbox';
  const SESSION_KEY = 'coffee_illy_v93_session';
  const STORE_KEY = CFG.STORE_KEY || 'coffee_illy_v90_live_state';
  const MAX_OFFLINE_WORK_MS = 6 * 60 * 60 * 1000;
  const MAX_MEDIA_BLOB_CACHE = 40;
  const _mediaBlobCache = new Map();
  let _memCryptoKey = null;

  function hashSealDigest(str) {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }

  function sealCanonicalInput(sess) {
    return [
      sess.staffName || '',
      sess.staffToken || '',
      sess.staffExpiresAt || '',
      sess.offlineAssertion || '',
      sess.clientId || getClientId(),
      STORE_KEY,
      'coffee_illy_offline_v99_14'
    ].join('|');
  }

  function computeLocalSessionSeal(sess) {
    if (!sess || typeof sess !== 'object') return '';
    return hashSealDigest(sealCanonicalInput(sess));
  }

  async function getDeviceHmacKey() {
    if (typeof crypto === 'undefined' || !crypto.subtle || typeof indexedDB === 'undefined') return null;
    if (_memCryptoKey) return _memCryptoKey;
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open('coffee_illy_crypto_v1', 1);
        req.onupgradeneeded = () => {
          try { if (!req.result.objectStoreNames.contains('keys')) req.result.createObjectStore('keys'); } catch (_) {}
        };
        req.onerror = () => resolve(null);
        req.onsuccess = async () => {
          const db = req.result;
          try {
            const tx = db.transaction('keys', 'readonly');
            const gReq = tx.objectStore('keys').get('offline_hmac_v1');
            gReq.onsuccess = async () => {
              if (gReq.result) { _memCryptoKey = gReq.result; resolve(gReq.result); return; }
              try {
                const generated = await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
                const wTx = db.transaction('keys', 'readwrite');
                wTx.objectStore('keys').put(generated, 'offline_hmac_v1');
                _memCryptoKey = generated;
                resolve(generated);
              } catch (_) { resolve(null); }
            };
            gReq.onerror = () => resolve(null);
          } catch (_) { resolve(null); }
        };
      } catch (_) { resolve(null); }
    });
  }

  async function computeWebCryptoSessionSeal(sess) {
    try {
      const key = await getDeviceHmacKey();
      if (!key || typeof TextEncoder === 'undefined' || typeof btoa !== 'function') return '';
      const bytes = new TextEncoder().encode(sealCanonicalInput(sess));
      const sig = await crypto.subtle.sign('HMAC', key, bytes);
      const arr = new Uint8Array(sig);
      let bin = '';
      for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
      return btoa(bin);
    } catch (_) {
      return '';
    }
  }

  async function verifyWebCryptoSessionSeal(sess) {
    if (!sess || !sess.webCryptoSeal) return true;
    try {
      const expected = await computeWebCryptoSessionSeal(sess);
      return !expected || expected === sess.webCryptoSeal;
    } catch (_) {
      return false;
    }
  }


  // v99.14.0: Антигоночный счётчик локальных мутаций и экспоненциальная задержка outbox
  let _localMutationSeq = 0;
  let _pullInFlight = false;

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
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || '{}') || {}; } catch (_) { return {}; }
  }
  function setSession(patch) {
    const cur = Object.assign(getSession(), patch || {});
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
  let _idbDb = null;
  let _outboxMem = null;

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

  // Hydrate memory cache from IndexedDB on startup if available
  openOutboxIdb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction('kv', 'readonly');
      const req = tx.objectStore('kv').get(OUTBOX_KEY);
      req.onsuccess = () => {
        if (Array.isArray(req.result) && req.result.length) {
          const lsArr = readOutbox();
          const seen = new Set(lsArr.map((x) => x && x.payload && x.payload.operationId).filter(Boolean));
          const merged = lsArr.slice();
          req.result.forEach((it) => {
            const oid = it && it.payload && it.payload.operationId;
            if (!oid || !seen.has(oid)) merged.push(it);
          });
          _outboxMem = merged;
        }
      };
    } catch (_) {}
  }).catch(() => {});

  function readOutbox() {
    if (Array.isArray(_outboxMem)) return _outboxMem.slice();
    try {
      const arr = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]') || [];
      _outboxMem = Array.isArray(arr) ? arr : [];
      return _outboxMem.slice();
    } catch (_) { return []; }
  }

  function writeOutbox(arr) {
    const list = Array.isArray(arr) ? arr.slice() : [];
    // Никогда не удаляем неподтверждённые финансовые операции автоматически;
    // при росте > 500 нефинансовых записей обрезаем только старые черновики/прогресс.
    const safeList = list.length > 500
      ? list.filter((it, idx) => FINANCIAL_ACTIONS.has(it && it.action) || idx >= list.length - 500)
      : list;
    _outboxMem = safeList;
    persistIdbKey(OUTBOX_KEY, safeList);
    try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(safeList)); } catch (_) {
      // При QuotaExceededError в localStorage (например, из-за фото base64) данные сохранены в IndexedDB
    }
  }

  function readFailedOutbox() {
    try { return JSON.parse(localStorage.getItem(FAILED_OUTBOX_KEY) || '[]') || []; } catch (_) { return []; }
  }
  function writeFailedOutbox(arr) {
    const list = (Array.isArray(arr) ? arr : []).slice(-100);
    persistIdbKey(FAILED_OUTBOX_KEY, list);
    try { localStorage.setItem(FAILED_OUTBOX_KEY, JSON.stringify(list)); } catch (_) {}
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
    const qs = Object.keys(params || {}).map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(params[k])).join('&');
    const url = API_URL + (API_URL.indexOf('?') >= 0 ? '&' : '?') + qs + '&t=' + Date.now();
    const tOut = (params && params.action === 'get_rev') ? 20000 : 28000;
    const r = await fetchWithTimeout(url, { cache: 'no-store' }, tOut);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  const ADMIN_ONLY_ACTIONS = {
    admin: 1, dashboard: 1, report: 1,
    change_admin_pin: 1, admin_cash: 1,
    save_staff: 1, delete_staff: 1, save_staff_pins: 1, save_payroll_rate: 1,
    save_checklist_blocks: 1, add_checklist_block: 1, delete_checklist_block: 1,
    save_task: 1, save_tasks_batch: 1, delete_task: 1, reorder_tasks: 1, reorder_task: 1,
    extend_deadline: 1, clear_deadline_extension: 1, save_block_windows: 1, simulate_overdue: 1,
    review_checklist_photo: 1, save_daily_plans: 1, save_shift_roster: 1, save_ttk: 1, delete_ttk: 1,
    save_all_settings: 1, save_setting: 1, save_shops: 1, save_shop: 1,
    save_inventory: 1, restock_inventory: 1, writeoff_inventory: 1, delete_inventory: 1,
    submit_inventory_audit: 1, save_foodcost_meta: 1, audit_inventory_ids: 1,
    delete_cash: 1, add_expense: 1, update_expense: 1, delete_expense: 1,
    update_incident: 1, resolve_incident: 1, delete_incident: 1,
    grant_photo_reader_access: 1, revoke_public_photo_links: 1,
    send_direct_tg: 1, send_telegram_alert: 1, test_telegram_alert: 1,
    save_telegram_settings: 1, save_telegram_credentials: 1, setup_autonomous_triggers: 1,
    run_checklist_notifications_now: 1, send_daily_digest: 1,
    save_announcement: 1, add_announcement: 1, delete_announcement: 1,
    save_good_deed: 1, delete_good_deed: 1, save_service_audit: 1, delete_service_audit: 1,
    sync_all_to_sheet: 1, create_server_backup: 1,
    archive_old_logs: 1, create_spreadsheet_backup: 1, export_backup_bundle: 1, issue_staff_reset_code: 1
  };
  const STAFF_ONLY_ACTIONS = {
    staff_bootstrap: 1, delta_sync: 1, submit_checklist: 1, save_checklist_draft: 1,
    toggle_personal_task: 1, save_nomenclature_rule: 1, get_media: 1,
    save_staff_notif_prefs: 1, submit_cash: 1, batch_submit_cash: 1, upload_photo: 1,
    report_standalone_incident: 1, bind_telegram_user: 1, change_staff_pin: 1,
    staff_checkin: 1, staff_checkout: 1, ack_announcement: 1,
    add_expiry_item: 1, dispose_expiry_item: 1, switch_shop_location: 1
  };

  function resolveTokenForAction(action, payload, sess) {
    if (payload && payload.sessionToken) return String(payload.sessionToken);
    if (payload && payload._role === 'admin') return sess.adminToken || '';
    if (payload && payload._role === 'staff') return sess.staffToken || '';
    if (action === 'get_media') {
      const onDash = (typeof window !== 'undefined' && window.location && /dashboard|owner/i.test(String(window.location.pathname || '')));
      if (onDash) return sess.adminToken || '';
      if (sess.staffToken) return sess.staffToken;
      return sess.adminToken ? sess.adminToken : '';
    }
    if (ADMIN_ONLY_ACTIONS[action]) return sess.adminToken || '';
    if (action === 'batch_submit_cash' || action === 'staff_bootstrap') {
      return sess.staffToken || sess.adminToken || '';
    }
    if (STAFF_ONLY_ACTIONS[action]) return sess.staffToken || '';
    return '';
  }

  async function gasPost(action, payload) {
    if (!API_URL) return { ok: false, offline: true };
    const sess = getSession();
    const body = Object.assign({
      action: action,
      operationId: (payload && payload.operationId) || ('op_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7))
    }, payload || {});
    delete body._role;
    if (!body.sessionToken) body.sessionToken = resolveTokenForAction(action, payload, sess);
    if (STAFF_ONLY_ACTIONS[action] && !body.staffSessionToken && sess.staffToken) {
      body.staffSessionToken = sess.staffToken;
    }
    const isReadOnly = (action === 'admin' || action === 'dashboard' || action === 'report' || action === 'staff_bootstrap' || action === 'auth_login' || action === 'auth_logout' || action === 'version' || action.indexOf('get_') === 0);
    if (!isReadOnly) {
      markLocalMutation();
      _activeMutations++;
    }
    const postTimeout = (action === 'upload_photo' || action === 'batch_submit_cash') ? 45000 : 25000;
    try {
      const r = await fetchWithTimeout(API_URL, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body)
      }, postTimeout);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!isReadOnly && j && j.ok) {
        markLocalMutation();
        if (j.rev != null) _lastServerRev = String(j.rev);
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
  }
  async function flushOutbox(forceRetry) {
    if (!API_URL || (typeof navigator !== 'undefined' && navigator.onLine === false)) return { flushed: 0, pending: readOutbox().length };
    if (_flushPromise) {
      if (forceRetry) _needFollowupFlush = true;
      return _flushPromise;
    }
    if (!readOutbox().length) return { flushed: 0, pending: 0 };
    _needFollowupFlush = false;
    const run = (async () => {
      let flushed = 0;
      const now = Date.now();
      const q = readOutbox();
      if (!q.length) return { flushed: 0, pending: 0 };
      const doneIds = new Set();
      const retryPatches = new Map();
      const uploadedPhotoUrls = {}; // key: block + '|' + taskId -> Drive URL
      const curSess = getSession();

      // Разделяем на: 1) фото (можно грузить параллельно по 3 — GAS не держит Sheets Lock), 2) остальные операции
      const photoBatch = [];
      const seqBatch = [];
      for (let i = 0; i < q.length; i++) {
        const item = q[i];
        const opId = (item.payload && item.payload.operationId) || (item.action + '_' + item.ts + '_' + i);
        // Автоочистка устаревших (>24ч) технических черновиков прогресса
        if ((item.action === 'save_checklist_draft' || item.action === 'staff_checkin') && item.ts && (now - Number(item.ts)) > 86400000) {
          doneIds.add(opId);
          continue;
        }
        if (!forceRetry && item.nextRetryAt && Number(item.nextRetryAt) > now) continue;
        // P1-7 / BUG-010: Никогда не отправляем операцию бариста А под токеном/от имени бариста Б или по неподписанному staffName
        if (item.ownerRole === 'staff') {
          if (curSess.staffName && !curSess.staffToken) continue;
          if (item.ownerName && curSess.staffName && item.ownerName !== curSess.staffName) continue;
        }
        if (item.action === 'upload_photo') photoBatch.push({ item, opId });
        else seqBatch.push({ item, opId });
      }

      async function sendOne(item, opId) {
        if (item.action === 'submit_checklist' && item.payload && Array.isArray(item.payload.items)) {
          const blk = String(item.payload.block || '');
          item.payload.items.forEach((stepIt) => {
            if (!stepIt || stepIt.photo_url) return;
            const uKey = blk + '|' + String(stepIt.id || '');
            const mRef = String(stepIt.clientMediaRef || '');
            if (uploadedPhotoUrls[uKey]) stepIt.photo_url = uploadedPhotoUrls[uKey];
            else if (mRef && uploadedPhotoUrls['ref|' + mRef]) stepIt.photo_url = uploadedPhotoUrls['ref|' + mRef];
          });
        }
        if (item.action === 'report_standalone_incident' && item.payload && item.payload.clientMediaRef) {
          const incUrl = uploadedPhotoUrls['ref|' + String(item.payload.clientMediaRef)];
          if (incUrl) {
            item.payload.photo = incUrl;
            item.payload.photoUrl = incUrl;
          }
        }
        if (item.action === 'submit_cash' && item.payload && item.payload.clientMediaRef) {
          const cashUrl = uploadedPhotoUrls['ref|' + String(item.payload.clientMediaRef)];
          if (cashUrl) {
            item.payload.zPhotoUrl = cashUrl;
          }
        }
        try {
          const t0 = Date.now();
          let res = await gasPost(item.action, item.payload);
          _lastRttMs = Math.max(1, Date.now() - t0);
          if (res && res.ok === false && /STAFF_AUTH_REQUIRED|AUTH_REQUIRED|EXPIRED|INVALID_SESSION/i.test(String(res.error || '')) && item.ownerRole !== 'admin') {
            const tgLive = getTelegramUser();
            if (tgLive && tgLive.initData) {
              try {
                setSession({ staffToken: '' });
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
          if (res && res.ok === false) {
            const errMsg = String(res.error || 'SERVER_ERROR');
            const attempts = (Number(item.attempts) || 0) + 1;
            const isAuthErr = /STAFF_AUTH_REQUIRED|AUTH_REQUIRED|EXPIRED|INVALID_SESSION/i.test(errMsg);
            if ((isRetryableServerError(errMsg) || isAuthErr) && attempts < 20) {
              retryPatches.set(opId, { attempts: attempts, nextRetryAt: Date.now() + (isAuthErr ? 15000 : computeBackoffMs(attempts)), lastError: errMsg });
              return;
            }
            const failedList = readFailedOutbox();
            failedList.push(Object.assign({}, item, { status: 'failed', attempts: attempts, lastError: errMsg, failedAt: Date.now() }));
            writeFailedOutbox(failedList);
            doneIds.add(opId);
            return;
          }
          if (item.action === 'upload_photo' && res && res.ok && (res.url || res.viewUrl) && item.payload) {
            const uUrl = res.url || res.viewUrl;
            const uKey = String(item.payload.block || '') + '|' + String(item.payload.taskId || '');
            uploadedPhotoUrls[uKey] = uUrl;
            if (item.payload.clientMediaRef) {
              uploadedPhotoUrls['ref|' + String(item.payload.clientMediaRef)] = uUrl;
            }
          }
          doneIds.add(opId);
          flushed++;
        } catch (err) {
          const attempts = (Number(item.attempts) || 0) + 1;
          if (attempts < 12 || FINANCIAL_ACTIONS.has(item.action)) {
            retryPatches.set(opId, { status: 'pending', attempts: attempts, nextRetryAt: Date.now() + computeBackoffMs(attempts), lastError: String((err && err.message) || err) });
          } else {
            const failedList = readFailedOutbox();
            failedList.push(Object.assign({}, item, { status: 'failed', attempts: attempts, lastError: String((err && err.message) || err), failedAt: Date.now() }));
            writeFailedOutbox(failedList);
            doneIds.add(opId);
          }
        }
      }

      // 1. Параллельная отправка фото по 3 одновременно (ускоряет синхронизацию в 3 раза)
      for (let i = 0; i < photoBatch.length; i += 3) {
        await Promise.all(photoBatch.slice(i, i + 3).map((x) => sendOne(x.item, x.opId)));
      }
      // 2. Последовательная отправка остальных операций (чек-листы получают уже готовые Drive URL!)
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
    if (!action) return;
    const opId = 'op_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const sessNow = getSession();
    const ownerRole = ADMIN_ONLY_ACTIONS[action] ? 'admin' : 'staff';
    const ownerName = ownerRole === 'admin' ? 'Администратор' : String((payload && (payload.userName || payload.staffName || payload.barista)) || sessNow.staffName || '').trim();
    let q = readOutbox();
    // v97.22: Схлопываем повторяющиеся черновики прогресса и чек-ины, чтобы очередь не раздувалась при быстром прокликивании
    if (action === 'save_checklist_draft' && payload && payload.block) {
      const bLow = String(payload.block).trim().toLowerCase();
      q = q.filter((x) => !(x && x.action === 'save_checklist_draft' && x.ownerName === ownerName && String((x.payload && x.payload.block) || '').trim().toLowerCase() === bLow));
    } else if (action === 'staff_checkin') {
      q = q.filter((x) => !(x && x.action === 'staff_checkin' && x.ownerName === ownerName));
    }
    q.push({ action: action, status: 'pending', ownerRole: ownerRole, ownerName: ownerName, payload: Object.assign({ operationId: opId }, payload || {}), ts: Date.now(), attempts: 0, nextRetryAt: 0 });
    writeOutbox(q);
    _emitSyncStatusEvent();
    flushOutbox(true).then((res) => {
      if (res && res.flushed > 0) { _lastServerRev = ''; notifyOtherTabs(''); }
      if (_syncCallbacks && _syncCallbacks.pullNow) _syncCallbacks.pullNow(!!(res && res.flushed > 0));
    }).catch(() => {});
  }

  async function uploadPhotoToDrive(opts) {
    const payload = {
      dataUri: opts.dataUri,
      userName: opts.userName || (getSession().staffName || 'Бариста'),
      block: opts.block || 'Смена',
      taskId: opts.taskId || '',
      kind: opts.kind || 'checklist',
      clientMediaRef: opts.clientMediaRef ? String(opts.clientMediaRef) : '',
      operationId: 'ph_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOp('upload_photo', payload);
      return { ok: true, queued: true, url: '' };
    }
    try {
      const t0 = Date.now();
      const res = await gasPost('upload_photo', payload);
      _lastRttMs = Math.max(1, Date.now() - t0);
      if (res && res.ok) {
        return { ok: true, fileId: res.fileId || '', url: res.url || res.viewUrl || '', fileName: res.fileName || '' };
      }
      // If session expired or transient error, queue it
      if (res && /STAFF_AUTH_REQUIRED/i.test(String(res.error || ''))) {
        return { ok: false, error: res.error };
      }
      enqueueOp('upload_photo', payload);
      return { ok: true, queued: true, url: '' };
    } catch (err) {
      enqueueOp('upload_photo', payload);
      return { ok: true, queued: true, url: '', error: String(err && err.message || err) };
    }
  }

  async function authLogin(role, opts) {
    try {
      const payloadAuth = Object.assign({ role: role, clientId: getClientId() }, opts || {});
      if (payloadAuth.name) {
        if (!payloadAuth.staffName) payloadAuth.staffName = payloadAuth.name;
        if (!payloadAuth.userName) payloadAuth.userName = payloadAuth.name;
      }
      const res = await gasPost('auth_login', payloadAuth);
      if (res && res.ok === true && res.sessionToken) {
        const srvRole = String(res.role || role || '').toLowerCase();
        if (role === 'admin' && srvRole !== 'admin' && srvRole !== 'manager') {
          return { ok: false, error: 'FORBIDDEN: Требуются права владельца или управляющего' };
        }
        if (role === 'admin') {
          setSession({
            adminToken: res.sessionToken,
            adminRole: srvRole,
            adminName: res.staffName || '',
            adminExpiresAt: Number(res.expiresAt) || (Date.now() + 8 * 3600 * 1000)
          });
        } else {
          const cid = getClientId();
          const draftSess = {
            staffToken: res.sessionToken,
            staffName: res.staffName || (opts && opts.name) || '',
            tgId: res.tgId || (opts && opts.tgId) || '',
            staffIssuedAt: Number(res.serverIssuedAt) || Date.now(),
            staffExpiresAt: Number(res.expiresAt) || (Date.now() + MAX_OFFLINE_WORK_MS),
            offlineAssertion: String(res.offlineAssertion || ''),
            lastOnlineVerifiedAt: Date.now(),
            clientId: cid
          };
          draftSess.sessionSeal = computeLocalSessionSeal(draftSess);
          setSession(draftSess);
          computeWebCryptoSessionSeal(draftSess).then((wcSig) => {
            if (wcSig) setSession({ webCryptoSeal: wcSig });
          }).catch(() => {});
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
    if (newPin === undefined) {
      return { ok: false, error: 'PIN_REQUIRED: Для смены PIN владельца укажите текущий и новый PIN' };
    }
    const cleanOld = String(oldPin || '').trim();
    const cleanNew = String(newPin || '').trim();
    if (!cleanOld) return { ok: false, error: 'Укажите текущий PIN владельца' };
    if (!/^\d{6,12}$/.test(cleanNew) || /^(\d)\1{5,}$/.test(cleanNew)) {
      return { ok: false, error: 'Новый PIN владельца должен содержать от 6 до 12 цифр и не состоять из одинаковых цифр' };
    }
    const res = await gasPost('change_admin_pin', { _role: 'admin', oldPin: cleanOld, newPin: cleanNew });
    if (res && res.ok && res.sessionToken) {
      setSession({ adminToken: res.sessionToken, adminRole: 'admin', adminName: res.staffName || 'Администратор' });
    }
    return res;
  }


  const SENSITIVE_STATE_KEYS = ['salesLog', 'cash', 'expenses', 'payroll', 'payrollRates', 'payrollPayouts', 'cashMeta'];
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
    const tok = role === 'admin' ? cur.adminToken : cur.staffToken;
    try {
      if (tok && API_URL && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        await gasPost('auth_logout', { role: role || 'staff', sessionToken: tok });
      }
    } catch (_) {}
    if (role === 'admin') setSession({ adminToken: '', adminRole: '', adminName: '', adminExpiresAt: 0 });
    else setSession({ staffToken: '', staffName: '', tgId: '', staffExpiresAt: 0, staffIssuedAt: 0, offlineAssertion: '', lastOnlineVerifiedAt: 0, sessionSeal: '', checkedInAt: '', checkedInDate: '' });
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
        setSession({ staffToken: '', staffName: '' });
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
            .replace(/\bфото\b/gi, ' ')
            .replace(/[+\-—·•:().,!?\d]+/g, ' ')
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
          nonCoffeeQty: Number(c.nonCoffeeQty || 0),
          reviewQty: Number(c.reviewQty || 0),
          writeoffShots: Number(c.writeoffShots || 0),
          unaccountedShots: Number(c.unaccountedShots || 0),
          counterStart: c.counterStart != null ? c.counterStart : null,
          counterEnd: c.counterEnd != null ? c.counterEnd : null,
          cashOpening: c.cashOpening != null ? Number(c.cashOpening) : 0,
          cashEncashment: c.cashEncashment != null ? Number(c.cashEncashment) : 0,
          cashFact: (c.cashFact !== undefined && c.cashFact !== null) ? Number(c.cashFact) : null,
          cashDiff: (c.cashDiff !== undefined && c.cashDiff !== null) ? Number(c.cashDiff) : null,
          zPhotoUrl: c.zPhotoUrl || '',
          secondBarista: c.secondBarista || '',
          shifts: Array.isArray(c.shifts) ? c.shifts : [],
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
          incType: x.incType || 'Поломка оборудования',
          history: Array.isArray(x.history) ? x.history : [],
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
        ttkRecipes: Object.assign({}, data.foodCostMeta.ttkRecipes || {}),
        ttkPosAliases: Object.assign({}, data.foodCostMeta.ttkPosAliases || {}),
        ttkReturnIngredients: Object.assign({}, data.foodCostMeta.ttkReturnIngredients || {})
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
    if (data.systemHealth !== undefined) {
      state.systemHealth = data.systemHealth;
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
        costBeans: Number(k.costBeans || 0),
        costMilk: Number(k.costMilk || 0),
        costSyrup: Number(k.costSyrup || 0),
        costCup: Number(k.costCup || 0),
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
      state.salesLog = data.salesLog.map((x) => {
        const kRaw = String(x.kind || '').trim();
        const kLow = kRaw.toLowerCase();
        const kindLabel = kLow === 'coffee'
          ? 'Кофе'
          : (kLow === 'non_coffee'
            ? 'Не-кофе'
            : (kLow === 'review' ? 'На проверку' : (kLow === 'на проверке' || kLow === 'на проверку' ? 'На проверку' : (kRaw || 'Прочее'))));
        return {
          date: String(x.date || '').slice(0, 10),
          shift: x.shift || '',
          barista: x.barista || 'Бариста',
          name: x.name || '',
          kind: kindLabel,
          price: Number(x.price || 0),
          qty: Number(x.qty || 0),
          sum: Number(x.sum !== undefined && x.sum !== '' ? x.sum : ((Number(x.price || 0)) * (Number(x.qty || 0))))
        };
      }).filter((x) => x.date && x.name && x.qty !== 0);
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
        disposed: !!(x.disposed || x.status === 'disposed'),
        status: x.status || (x.disposed ? 'disposed' : 'active'),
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
        ? last.items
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
      const last = st.cash[0];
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
        zPhotoUrl: last.zPhotoUrl || '',
        clientMediaRef: last.clientMediaRef || '',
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
        clientMediaRef: inc.clientMediaRef || '',
        photoUrl: inc.photoUrl || '',
        photo_url: inc.photoUrl || '',
        photo: inc.photoUrl || ''
      });
    } else if (desc.indexOf('Решён инцидент') === 0) {
      enqueueOp('update_incident', { id: desc.replace('Решён инцидент ', '').trim(), status: 'Решена' });
    } else if ((desc.indexOf('Добавлен расход') === 0 || desc.indexOf('Выплата зарплаты') === 0) && st.expenses && st.expenses.length) {
      const e = st.expenses[0];
      enqueueOp('add_expense', { id: e.id, date: e.date || localISO(), category: e.category, amount: e.amount, comment: e.comment, who: e.who || actor });
    } else if (desc.indexOf('Удалён расход') === 0) {
      enqueueOp('delete_expense', { id: desc.replace('Удалён расход ', '').trim() });
    } else if (desc.indexOf('Обновлены настройки точки') === 0) {
      enqueueOp('save_all_settings', { items: [
        { id: 'LOCATION', value: String(st.location || 'ILLY') },
        { id: 'WO_NORM', value: String(st.woNorm || 15) },
        { id: 'INIT_COUNTER', value: String(st.initCounter || 600) },
        { id: 'PHOTO_ALL', value: st.photoAll ? 'да' : 'нет' }
      ] });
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
      if (s && s.tgId) enqueueOp('bind_telegram_user', { name: s.name, tgId: s.tgId, initData: (tgCur && tgCur.initData) || '', tgInitData: (tgCur && tgCur.initData) || '' });
    } else if (desc.indexOf('Обновлён сотрудник') === 0) {
      const nm = desc.replace('Обновлён сотрудник ', '').trim();
      const s = (st.staff || []).find((x) => x.name === nm);
      if (s) {
        enqueueOp('save_staff', { id: s.id, name: s.name, role: s.role, shop: s.shop || st.location || 'ILLY', active: s.active === false ? 'нет' : 'да', tgId: s.tgId || '' });
        if (s.pin) {
      enqueueOp('save_staff_pins', { pins: [{ name: s.name, pin: s.pin }] });
      s.pin = '';
      try {
        const curSt = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
        if (curSt && Array.isArray(curSt.staff)) {
          curSt.staff.forEach((x) => { if (x && x.pin) x.pin = ''; });
          localStorage.setItem(STORE_KEY, JSON.stringify(curSt));
        }
      } catch (_) {}
    }
      }
    } else if (desc.indexOf('Обновлена ТТК') === 0) {
      const nm = desc.replace('Обновлена ТТК ', '').trim();
      const k = (st.ttk || []).find((x) => x.name === nm);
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
  let _activePullPromise = null;

  function startCloudLoop(opts) {
    const mode = (opts && opts.mode) || 'terminal';
    const getState = opts && opts.getState;
    const onSynced = opts && opts.onSynced;
    const onAuthRequired = opts && opts.onAuthRequired;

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
      } catch (_) {}
    }

    function initTelegramWebAppSafe() {
      try {
        const tg = window.Telegram && window.Telegram.WebApp;
        if (tg) {
          tg.ready();
          tg.expand();
          if (tg.initData || (tg.initDataUnsafe && tg.initDataUnsafe.user)) {
            document.documentElement.classList.add('is-tg-webapp');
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
        if (forceFull && _activePullPromise) {
          _pullPendingForce = true;
          try { await _activePullPromise; } catch (_) {}
          if (!_pullInFlight) return pullNow(true);
        }
        if (forceFull) _pullPendingForce = true;
        return { skipped: true, inFlight: true };
      }
      if (_activeMutations > 0) {
        _pullPendingForce = true;
        return { skipped: true, reason: 'mutation_in_flight' };
      }

      _pullInFlight = true;
      const runPull = (async () => {
      try {
        const fl = await flushOutbox(!!forceFull);
        if (fl && fl.flushed > 0) _lastServerRev = '';
        if (fl && fl.pending > 0 && getState) {
          getState().pendingSyncCount = fl.pending;
        }
        const seqBefore = _localMutationSeq;
        const t0 = Date.now();
        const revRes = await gasGet({ action: 'get_rev', sinceRev: _lastServerRev });
        _lastRttMs = Math.max(1, Date.now() - t0);
        const srvRev = revRes && (revRes.rev != null ? String(revRes.rev) : '');
        if (revRes && revRes.serverVersion && getState) { getState().serverVersion = String(revRes.serverVersion); }
        if (!forceFull && srvRev && srvRev === _lastServerRev) {
          if (getState) {
            const stOk = getState();
            stOk.liveConnected = true;
            stOk.syncError = '';
            stOk.pendingSyncCount = readOutbox().length;
          }
          return { changed: false, rev: srvRev };
        }

        let data = null;
        const sess = getSession();
        if (mode === 'owner' && sess.adminToken) {
          data = await gasPost('admin', { sessionToken: sess.adminToken });
          if (data && data.ok === false && /PIN_REQUIRED|PIN_INVALID|FORBIDDEN|SETUP_REQUIRED|AUTH_REQUIRED|EXPIRED|INVALID_SESSION/i.test(String(data.error || ''))) {
            setSession({ adminToken: '' });
            if (onAuthRequired) onAuthRequired(String(data.error || 'PIN_REQUIRED'));
            if (getState) {
              const stAuth = getState();
              stAuth.liveConnected = true;
              stAuth.syncError = '';
              stAuth.pendingSyncCount = readOutbox().length;
            }
            return { changed: false, authRequired: true, rev: srvRev };
          }
        } else if (mode === 'owner' && !sess.adminToken) {
          if (onAuthRequired) onAuthRequired('PIN_REQUIRED');
          if (getState) {
            const stAuth = getState();
            stAuth.liveConnected = true;
            stAuth.syncError = '';
            stAuth.pendingSyncCount = readOutbox().length;
          }
          return { changed: false, authRequired: true, rev: srvRev };
        } else if (mode === 'terminal') {
          let activeStaffTok = sess.staffToken || '';
          if (!activeStaffTok) {
            const tgPre = getTelegramUser();
            if (tgPre && tgPre.initData) {
              try {
                const rePre = await autoLoginEmployee(getState ? getState() : null);
                if (rePre && rePre.ok) activeStaffTok = getSession().staffToken || '';
              } catch (_) {}
            }
          }
          if (activeStaffTok) {
            data = await gasPost('staff_bootstrap', { sessionToken: activeStaffTok });
            if (data && data.ok === false && /AUTH_REQUIRED|EXPIRED|INVALID_SESSION/i.test(String(data.error || ''))) {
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
              if (!data || data.ok === false) {
                if (onAuthRequired) onAuthRequired(String((data && data.error) || 'STAFF_AUTH_REQUIRED'));
                data = await gasGet({ action: 'get_checklists', nocache: '1' });
              }
            }
          } else {
            if (onAuthRequired) onAuthRequired('STAFF_AUTH_REQUIRED');
            data = await gasGet({ action: 'get_checklists', nocache: '1' });
          }
        } else {
          data = await gasGet({ action: 'get_checklists', nocache: '1' });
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
        _activePullPromise = null;
        if (_pullPendingForce) {
          _pullPendingForce = false;
          setTimeout(() => { pullNow(true); }, 150);
        }
      }
      return null;
      })();
      _activePullPromise = runPull;
      return runPull;
    }

    function nextDelay() {
      if (typeof document !== 'undefined' && document.hidden) return Number(CFG.SYNC_HIDDEN_MS) || 45000;
      const idle = Date.now() - _lastActive;
      const a = Number(CFG.SYNC_ACTIVE_MS) || 2000;
      const w = Number(CFG.SYNC_WARM_MS) || 4500;
      const idl = Number(CFG.SYNC_IDLE_MS) || 10000;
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
        if (now - _lastWakeAt < 400) return;
        _lastWakeAt = now;
        _lastActive = now;
        flushOutbox(true).catch(() => {}).then(() => pullNow(true)).finally(schedule);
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
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
      }
      try {
        if (window.Telegram && window.Telegram.WebApp && typeof window.Telegram.WebApp.onEvent === 'function') {
          window.Telegram.WebApp.onEvent('activated', wake);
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
        return {
          id: 'TG-' + tg.initDataUnsafe.user.id,
          rawId: String(tg.initDataUnsafe.user.id),
          initData: tg.initData || '',
          tgInitData: tg.initData || '',
          clientId: getClientId(),
          name: tg.initDataUnsafe.user.first_name || ''
        };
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

  function clearStaffSessionAuth() {
    setSession({
      staffToken: '', staffName: '', tgId: '', staffExpiresAt: 0,
      staffIssuedAt: 0, offlineAssertion: '', lastOnlineVerifiedAt: 0,
      sessionSeal: '', checkedInAt: '', checkedInDate: ''
    });
  }

  function hasValidBoundedOfflineSession(sess) {
    if (!sess || !sess.staffName || !sess.staffToken) return { ok: false, reason: 'NO_TOKEN' };
    const tok = String(sess.staffToken).trim();
    if (!tok.startsWith('st_') || tok.startsWith('st_local_')) return { ok: false, reason: 'INVALID_TOKEN_PREFIX' };
    if (!sess.sessionSeal) return { ok: false, reason: 'SESSION_SEAL_MISSING' };
    const now = Date.now();
    if (!sess.staffExpiresAt || Number(sess.staffExpiresAt) <= now) return { ok: false, expired: true, reason: 'SESSION_EXPIRED' };
    if (sess.lastOnlineVerifiedAt && (now - Number(sess.lastOnlineVerifiedAt)) > MAX_OFFLINE_WORK_MS) {
      return { ok: false, expired: true, reason: 'OFFLINE_WINDOW_EXPIRED' };
    }
    if (sess.sessionSeal !== computeLocalSessionSeal(sess)) {
      return { ok: false, reason: 'SESSION_TAMPERED' };
    }
    if (!sess.offlineAssertion) return { ok: false, reason: 'SESSION_SEAL_MISSING' };
    return { ok: true };
  }

  async function autoLoginEmployee(state) {
    const tg = getTelegramUser();
    const sess = getSession();
    // BUG-010: Новый авто-вход через Telegram разрешён ТОЛЬКО при наличии криптографически подписанного tg.initData!
    if (tg && (tg.id || tg.rawId) && tg.initData) {
      try {
        const res = await gasPost('auth_login', {
          role: 'staff',
          autoLogin: true,
          tgId: tg.id,
          rawTgId: tg.rawId,
          initData: tg.initData,
          tgInitData: tg.initData,
          clientId: getClientId()
        });
        if (res && res.ok && res.sessionToken) {
          const nextSess = {
            staffToken: res.sessionToken,
            staffName: res.staffName,
            tgId: res.tgId || tg.id,
            staffIssuedAt: Number(res.serverIssuedAt) || Date.now(),
            staffExpiresAt: Number(res.expiresAt) || (Date.now() + MAX_OFFLINE_WORK_MS),
            offlineAssertion: String(res.offlineAssertion || ''),
            lastOnlineVerifiedAt: Date.now(),
            clientId: getClientId(),
            checkedInAt: res.checkedInAt || localHHMM(),
            checkedInDate: localISO()
          };
          nextSess.sessionSeal = computeLocalSessionSeal(nextSess);
          setSession(nextSess);
          computeWebCryptoSessionSeal(nextSess).then((wcSig) => {
            if (wcSig) setSession({ webCryptoSeal: wcSig });
          }).catch(() => {});
          if (_syncCallbacks && _syncCallbacks.pullNow) _syncCallbacks.pullNow(true);
          return res;
        }
      } catch (_) {}
    }

    // Ограниченная офлайн-работа ТОЛЬКО для ранее авторизованного сотрудника с действующей неподделанной сессией
    const offlineCheck = hasValidBoundedOfflineSession(sess);
    if (!offlineCheck.ok) {
      if (sess && (sess.staffToken || sess.staffName)) clearStaffSessionAuth();
      return { ok: false, expired: !!offlineCheck.expired, error: offlineCheck.reason };
    }
    if (!(await verifyWebCryptoSessionSeal(sess))) {
      clearStaffSessionAuth();
      return { ok: false, error: 'SESSION_TAMPERED' };
    }

    const hm = (sess.checkedInDate === localISO() && sess.checkedInAt) ? sess.checkedInAt : localHHMM();
    const isOnline = (typeof navigator === 'undefined' || navigator.onLine !== false) && !!API_URL;
    if (isOnline) {
      try {
        const ci = await gasPost('staff_checkin', { staffName: sess.staffName, tgId: sess.tgId || '', source: 'Авто-вход (устройство)' });
        if (ci && ci.ok) {
          const patch = {
            lastOnlineVerifiedAt: Date.now(),
            checkedInAt: ci.checkedInAt || hm,
            checkedInDate: localISO()
          };
          const updated = Object.assign({}, sess, patch);
          updated.sessionSeal = computeLocalSessionSeal(updated);
          setSession(updated);
          computeWebCryptoSessionSeal(updated).then((wcSig) => {
            if (wcSig) setSession({ webCryptoSeal: wcSig });
          }).catch(() => {});
          return {
            ok: true,
            autoLoggedIn: true,
            staffName: sess.staffName,
            tgId: sess.tgId || '',
            onShift: true,
            checkedInAt: patch.checkedInAt,
            welcomeMessage: 'С возвращением на смену, ' + sess.staffName + '! Вы отмечены на работе с ' + patch.checkedInAt + '.'
          };
        }
        if (ci && ci.ok === false && /AUTH|PIN_REQUIRED|FORBIDDEN|EXPIRED/i.test(String(ci.error || ''))) {
          clearStaffSessionAuth();
          return { ok: false, expired: true, error: String(ci.error) };
        }
      } catch (_) {}
    }

    return {
      ok: true,
      offline: true,
      autoLoggedIn: true,
      staffName: sess.staffName,
      tgId: sess.tgId || '',
      onShift: true,
      checkedInAt: hm,
      welcomeMessage: 'С возвращением на смену (офлайн), ' + sess.staffName + '! Вы отмечены на работе с ' + hm + '.'
    };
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
    return safeMutateWithOutbox('save_shops', { shops: Array.isArray(shops) ? shops : [] });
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
  async function sendTelegramAlert(payload, targetOpt) {
    const body = (typeof payload === 'string')
      ? { text: payload, target: targetOpt || '' }
      : Object.assign({}, payload || {});
    return gasPost('send_telegram_alert', body);
  }
  function releaseMediaCaches() {
    _mediaBlobCache.forEach((entry) => {
      try {
        if (entry && entry.blobUrl && String(entry.blobUrl).indexOf('blob:') === 0 && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(entry.blobUrl);
        }
      } catch (_) {}
    });
    _mediaBlobCache.clear();
  }
  async function getMedia(fileIdOrUrl) {
    const key = String(fileIdOrUrl || '').trim();
    if (!key) return { ok: false, error: 'EMPTY_MEDIA_REF' };
    if (_mediaBlobCache.has(key)) {
      const hit = _mediaBlobCache.get(key);
      _mediaBlobCache.delete(key);
      _mediaBlobCache.set(key, hit);
      return hit;
    }
    const res = await gasPost('get_media', { fileId: key, url: key });
    if (!res || !res.ok || !res.base64) return res || { ok: false, error: 'MEDIA_FETCH_FAILED' };
    const mime = String(res.mimeType || 'image/jpeg');
    let objUrl = '';
    try {
      if (typeof atob === 'function' && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const bin = atob(String(res.base64));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        objUrl = URL.createObjectURL(new Blob([bytes], { type: mime }));
      }
    } catch (_) {}
    if (!objUrl) objUrl = 'data:' + mime + ';base64,' + res.base64;
    const out = { ok: true, fileId: res.fileId || '', mimeType: mime, fileName: res.fileName || '', url: objUrl, blobUrl: objUrl };
    if (_mediaBlobCache.size >= MAX_MEDIA_BLOB_CACHE) {
      const oldestKey = _mediaBlobCache.keys().next().value;
      if (oldestKey !== undefined) {
        const oldestVal = _mediaBlobCache.get(oldestKey);
        _mediaBlobCache.delete(oldestKey);
        try {
          if (oldestVal && oldestVal.blobUrl && String(oldestVal.blobUrl).indexOf('blob:') === 0 && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
            URL.revokeObjectURL(oldestVal.blobUrl);
          }
        } catch (_) {}
      }
    }
    _mediaBlobCache.set(key, out);
    return out;
  }
  async function auditInventoryIds() {
    return gasPost('audit_inventory_ids', {});
  }
  async function exportBackupBundle(includeRaw) {
    return gasPost('export_backup_bundle', { includeRaw: !!includeRaw });
  }
  async function revokePublicPhotoLinks() {
    return gasPost('revoke_public_photo_links', {});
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
    const res = await gasPost('batch_submit_cash', {
      days: days || [],
      mergeMode: mergeMode || 'sum'
    });
    if (res && res.ok && _syncCallbacks && _syncCallbacks.pullNow) {
      _syncCallbacks.pullNow(true);
    }
    return res;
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
          payload: it.payload,
          ownerRole: it.ownerRole || (ADMIN_ONLY_ACTIONS[it.action] ? 'admin' : 'staff'),
          ownerName: it.ownerName || '',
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
    STORE_KEY: STORE_KEY,
    scrubSensitiveState: scrubSensitiveState,
    getSession: getSession,
    getDeepLinkBlock: getDeepLinkBlock,
    autoLoginEmployee: autoLoginEmployee,
    getMedia: getMedia,
    releaseMediaCaches: releaseMediaCaches,
    auditInventoryIds: auditInventoryIds,
    exportBackupBundle: exportBackupBundle,
    revokePublicPhotoLinks: revokePublicPhotoLinks,
    checkOutStaff: checkOutStaff,
    saveTelegramSettings: saveTelegramSettings,
    saveStaffNotifPrefs: saveStaffNotifPrefs,
    savePayrollRate: savePayrollRate,
    reviewChecklistPhoto: reviewChecklistPhoto,
    saveFoodCostMeta: saveFoodCostMeta,
    submitInventoryAudit: submitInventoryAudit,
    saveShops: saveShops,
    archiveOldLogs: archiveOldLogs,
    createSpreadsheetBackup: createSpreadsheetBackup,
    testTelegramAlert: testTelegramAlert,
    sendTelegramAlert: sendTelegramAlert,
    saveDailyPlans: saveDailyPlans,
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
    sendStepProgress: (function () {
      let _tm = null;
      return function (userName, block, done, total) {
        if (!userName || !block) return;
        if (_tm) clearTimeout(_tm);
        _tm = setTimeout(() => {
          _tm = null;
          const tsNow = Date.now();
          enqueueOp('save_checklist_draft', {
            userName: userName,
            block: block,
            done: Number(done || 0),
            total: Number(total || 0),
            activeState: { userName: userName, block: block, done: Number(done || 0), total: Number(total || 0), updatedAt: tsNow },
            updatedAt: tsNow
          });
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
