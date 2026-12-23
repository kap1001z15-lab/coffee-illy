/* Coffee Illy ERP — Shared UI Helpers v101.2.0 */
(function (root) {
  'use strict';

  var DEFAULT_THEME_KEY = 'coffee_illy_v90_theme';
  var DEFAULT_TZ = 'Europe/Chisinau';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeMediaUrl(url) {
    var raw = String(url == null ? '' : url).trim();
    if (!raw) return '';
    if (/^https:\/\//i.test(raw)) return raw;
    if (/^blob:/i.test(raw)) return raw;
    if (/^data:image\/(?:png|jpe?g|webp|gif|bmp|svg\+xml);base64,/i.test(raw)) return raw;
    if (/^data:video\/(?:mp4|webm|quicktime);base64,/i.test(raw)) return raw;
    return '';
  }

  function formatLocalISO(dt) {
    var d = dt instanceof Date ? dt : (dt ? new Date(dt) : new Date());
    if (Number.isNaN(d.getTime())) d = new Date();
    try {
      var parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: DEFAULT_TZ,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(d);
      var y = '', m = '', day = '';
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === 'year') y = parts[i].value;
        else if (parts[i].type === 'month') m = parts[i].value;
        else if (parts[i].type === 'day') day = parts[i].value;
      }
      if (y && m && day) return y + '-' + m + '-' + day;
    } catch (_) {}
    var yr = d.getFullYear();
    var mo = String(d.getMonth() + 1).padStart(2, '0');
    var da = String(d.getDate()).padStart(2, '0');
    return yr + '-' + mo + '-' + da;
  }

  function getTodayISO() {
    return formatLocalISO(new Date());
  }

  function toMin(hhmm) {
    var m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return 0;
    var h = parseInt(m[1], 10);
    var min = parseInt(m[2], 10);
    if (h < 0 || h > 23 || min < 0 || min > 59) return 0;
    return h * 60 + min;
  }

  function optList(arr, sel, labelFn) {
    var list = Array.isArray(arr) ? arr.slice() : [];
    var selStr = sel == null ? '' : String(sel);
    if (sel != null && selStr !== '' && !list.some(function (item) {
      var val = (item && typeof item === 'object' && 'id' in item) ? String(item.id) : String(item);
      return val === selStr;
    })) {
      list.unshift(sel);
    }
    return list.map(function (item) {
      var val = (item && typeof item === 'object' && 'id' in item) ? String(item.id) : String(item);
      var lbl = typeof labelFn === 'function'
        ? labelFn(item)
        : ((item && typeof item === 'object') ? (item.name || item.title || item.label || val) : String(item));
      var selected = selStr === val ? ' selected' : '';
      return '<option value="' + esc(val) + '"' + selected + '>' + esc(lbl) + '</option>';
    }).join('');
  }

  function fmtRub(n) {
    return (Number(n) || 0).toLocaleString('ru-RU') + ' ₽';
  }

  function pluralFiles(n) {
    var num = Math.abs(parseInt(n, 10) || 0);
    var mod10 = num % 10;
    var mod100 = num % 100;
    if (mod10 === 1 && mod100 !== 11) return num + ' файл';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return num + ' файла';
    return num + ' файлов';
  }

  function normTaskKey(title) {
    var s = String(title || '').toLowerCase();
    try {
      s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, ' ');
    } catch (_) {}
    s = s.replace(/(?:^|[^a-zа-яё0-9_])фото(?=$|[^a-zа-яё0-9_])/gi, ' ');
    s = s.replace(/[+\-—·•:().,!?]+/g, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  var _toastTimer = null;
  function showToast(msg, typeOrOpts, ms) {
    if (typeof document === 'undefined') return;
    var el = document.getElementById('toast') || document.querySelector('.toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    var opts = (typeOrOpts && typeof typeOrOpts === 'object') ? typeOrOpts : { type: typeOrOpts, ms: ms };
    var tType = opts.type ? String(opts.type).replace(/[^a-z0-9_-]/gi, '') : '';
    var hasAction = typeof opts.onAction === 'function';
    var dur = Number(opts.ms) > 0 ? Number(opts.ms) : (hasAction ? 5200 : 3200);

    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.className = 'toast show' + (tType ? ' toast-' + tType : '') + (hasAction ? ' has-action' : '');
    el.innerHTML = '';

    var span = document.createElement('span');
    span.className = 'toast-msg';
    span.textContent = String(msg == null ? '' : msg);
    el.appendChild(span);

    if (hasAction) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-undo-btn';
      btn.textContent = String(opts.actionLabel || 'Отменить');
      btn.onclick = function () {
        if (_toastTimer) { clearTimeout(_toastTimer); _toastTimer = null; }
        haptic('light');
        el.classList.remove('show', 'has-action');
        try { opts.onAction(); } catch (_) {}
      };
      el.appendChild(btn);

      var prog = document.createElement('span');
      prog.className = 'toast-progress';
      prog.style.animationDuration = dur + 'ms';
      el.appendChild(prog);
    }

    if (_toastTimer) clearTimeout(_toastTimer);
    _toastTimer = setTimeout(function () {
      el.classList.remove('show', 'has-action');
    }, dur);
  }

  function showUndoToast(msg, onUndo, opts) {
    var o = Object.assign({ actionLabel: 'Отменить', onAction: onUndo, ms: 5200 }, opts || {});
    showToast(msg, o);
  }

  function initTheme(btnId, themeKey) {
    if (typeof document === 'undefined') return { get: function () { return 'light'; }, set: function () {} };
    var key = themeKey || DEFAULT_THEME_KEY;
    var mql = (typeof window !== 'undefined' && window.matchMedia) ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    var mode = 'auto';
    try { mode = localStorage.getItem(key) || 'auto'; } catch (_) {}
    if (mode !== 'auto' && mode !== 'light' && mode !== 'dark') mode = 'auto';

    function sysTheme() {
      try {
        var tgScheme = root.Telegram && root.Telegram.WebApp && root.Telegram.WebApp.colorScheme;
        if (tgScheme === 'dark' || tgScheme === 'light') return tgScheme;
      } catch (_) {}
      return (mql && mql.matches) ? 'dark' : 'light';
    }

    function applyTheme(nextMode) {
      if (nextMode === 'auto' || nextMode === 'light' || nextMode === 'dark') mode = nextMode;
      var eff = mode === 'auto' ? sysTheme() : mode;
      document.documentElement.setAttribute('data-theme', eff);
      try { localStorage.setItem(key, mode); } catch (_) {}
      var btn = btnId ? document.getElementById(btnId) : null;
      if (btn) {
        btn.innerHTML = mode === 'auto'
          ? '<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/></svg>'
          : (mode === 'light'
            ? '<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
            : '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>');
        btn.title = mode === 'auto'
          ? ('Тема: Авто (' + (eff === 'dark' ? 'тёмная' : 'светлая') + ' как на устройстве)')
          : (mode === 'light' ? 'Тема: Светлая' : 'Тема: Тёмная');
        btn.setAttribute('aria-label', btn.title);
      }
      try {
        var twa = root.Telegram && root.Telegram.WebApp;
        if (twa && typeof twa.setHeaderColor === 'function') {
          twa.setHeaderColor(eff === 'dark' ? '#12151a' : '#f4f6fa');
        }
      } catch (_) {}
      return eff;
    }

    if (mql && typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', function () { if (mode === 'auto') applyTheme(); });
    }
    try {
      var tg = root.Telegram && root.Telegram.WebApp;
      if (tg && typeof tg.onEvent === 'function') tg.onEvent('themeChanged', function () { if (mode === 'auto') applyTheme(); });
    } catch (_) {}
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', function (e) {
        if (e.key === key) { mode = e.newValue || 'auto'; applyTheme(); }
      });
    }

    var btn = btnId ? document.getElementById(btnId) : null;
    if (btn && !btn.dataset.themeBound) {
      btn.dataset.themeBound = '1';
      btn.addEventListener('click', function () {
        var next = mode === 'auto' ? 'light' : (mode === 'light' ? 'dark' : 'auto');
        applyTheme(next);
        showToast(next === 'auto' ? '🌓 Тема: Авто (как на устройстве)' : (next === 'light' ? '☀️ Тема: Светлая' : '🌙 Тема: Тёмная'));
      });
    }
    applyTheme();
    return {
      get: function () { return document.documentElement.getAttribute('data-theme') || 'light'; },
      getMode: function () { return mode; },
      set: applyTheme
    };
  }

  function appConfirm(titleOrOpts, message, okLabel, isDanger) {
    if (typeof document === 'undefined') return Promise.resolve(false);
    var opts = (titleOrOpts && typeof titleOrOpts === 'object')
      ? titleOrOpts
      : { title: titleOrOpts, message: message, okLabel: okLabel, danger: !!isDanger };

    var title = String(opts.title || 'Подтвердите действие');
    var msg = String(opts.message || '');
    var okTxt = String(opts.okLabel || 'Подтвердить');
    var cancelTxt = String(opts.cancelLabel || 'Отмена');
    var danger = !!opts.danger;

    return new Promise(function (resolve) {
      var prev = document.getElementById('app-confirm-overlay');
      if (prev) prev.remove();

      var prevActive = document.activeElement;
      var ov = document.createElement('div');
      ov.id = 'app-confirm-overlay';
      ov.className = 'modal-bg open app-confirm-ov';
      ov.style.zIndex = '100200';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.innerHTML =
        '<div class="modal-card app-confirm-card" style="max-width:400px">' +
          '<div class="card-head" style="margin-bottom:8px;">' +
            '<h3 class="card-title" style="margin:0">' + esc(title) + '</h3>' +
            '<button type="button" class="chip-btn" id="app-cfm-x" aria-label="Закрыть">✕</button>' +
          '</div>' +
          (msg ? '<div style="font-size:13.5px;line-height:1.45;color:var(--ink);margin-bottom:16px;white-space:pre-line">' + esc(msg) + '</div>' : '<div style="height:12px"></div>') +
          '<div style="display:flex;gap:8px;justify-content:flex-end">' +
            '<button type="button" class="chip-btn" id="app-cfm-cancel" style="padding:10px 16px;">' + esc(cancelTxt) + '</button>' +
            '<button type="button" class="chip-btn ' + (danger ? 'bad' : 'accent') + '" id="app-cfm-ok" style="padding:10px 18px;font-weight:700;">' + esc(okTxt) + '</button>' +
          '</div>' +
        '</div>';

      var settled = false;
      function done(ans) {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKey, true);
        if (ov.parentNode) ov.parentNode.removeChild(ov);
        if (prevActive && typeof prevActive.focus === 'function') {
          try { prevActive.focus(); } catch (_) {}
        }
        resolve(ans);
      }
      function onKey(e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          done(false);
        }
      }

      document.body.appendChild(ov);
      document.addEventListener('keydown', onKey, true);
      ov.addEventListener('click', function (e) {
        if (e.target === ov) done(false);
      });
      var xBtn = ov.querySelector('#app-cfm-x');
      var cancelBtn = ov.querySelector('#app-cfm-cancel');
      var okBtn = ov.querySelector('#app-cfm-ok');
      if (xBtn) xBtn.onclick = function () { done(false); };
      if (cancelBtn) cancelBtn.onclick = function () { done(false); };
      if (okBtn) {
        okBtn.onclick = function () { done(true); };
        try { okBtn.focus(); } catch (_) {}
      }
    });
  }

  var ACTION_LABELS = {
    upload_photo: '📷 Фото/видео на Drive',
    submit_checklist: '✅ Сдача чек-листа',
    save_checklist_draft: '📝 Прогресс чек-листа',
    submit_cash: '💰 Закрытие кассы',
    report_standalone_incident: '⚠️ Поломка',
    staff_checkin: '👋 Вход на смену',
    save_staff_notif_prefs: '🔔 Настройки уведомлений',
    resolve_incident: '✓ Закрытие поломки',
    ack_incident: '🔧 Принятие поломки',
    save_staff: '👤 Сохранение сотрудника',
    save_checklist_blocks: '📋 Настройка чек-листов',
    save_daily_plans: '📅 Планы и график',
    save_ttk: '☕ Сохранение ТТК',
    delete_ttk: '🗑 Удаление ТТК',
    save_food_cost_meta: '🧮 Себестоимость ТТК',
    save_inventory_item: '📦 Обновление склада',
    delete_inventory_item: '🗑 Удаление позиции склада',
    save_all_settings: '⚙️ Сохранение настроек'
  };

  function openSyncStatusModal(ctx) {
    if (!ctx || typeof ctx.openModal !== 'function') return;
    var cloud = ctx.cloudApi || root.CoffeeCloudV94 || root.CoffeeCloudV93;
    var state = ctx.state || {};
    var notify = typeof ctx.showToast === 'function' ? ctx.showToast : showToast;
    var stInfo = (cloud && typeof cloud.getSyncStatus === 'function')
      ? cloud.getSyncStatus(state)
      : { online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true, pendingCount: 0, failedCount: 0, foreignPendingCount: 0, totalUnsynced: 0, lastRttMs: 0 };
    var pend = (cloud && typeof cloud.getPendingOps === 'function') ? cloud.getPendingOps() : [];
    var failed = (cloud && typeof cloud.getFailedOps === 'function') ? cloud.getFailedOps() : [];
    var appVer = String((root.COFFEE_CONFIG && root.COFFEE_CONFIG.APP_VERSION) || (root.COFFEE_VERSION && root.COFFEE_VERSION.version) || 'v101.2.0');

    function renderRow(op, isFail) {
      var title = esc(ACTION_LABELS[op.action] || op.action || 'Операция');
      var blk = (op.payload && op.payload.block) ? (' · «' + esc(op.payload.block) + '»') : '';
      var who = op.ownerName ? (' · ' + esc(op.ownerName)) : '';
      var err = op.lastError ? ('<div style="font-size:11px;color:var(--bad);margin-top:2px;">' + esc(String(op.lastError).slice(0, 90)) + '</div>') : '';
      return '<div class="card-soft" style="padding:8px 10px;font-size:12.5px;">' +
        '<div style="display:flex;justify-content:space-between;gap:8px;"><b>' + title + blk + '</b><span class="badge ' + (isFail ? 'bad' : 'warn') + '">' + (isFail ? 'Ошибка' : 'В очереди') + '</span></div>' +
        '<div style="font-size:11px;color:var(--muted);">' + (who.replace(/^ · /, '') || 'Система') + ' · попыток: ' + esc(op.attempts || 0) + '</div>' +
        err +
      '</div>';
    }

    var listHtml = (pend.length || failed.length)
      ? '<div class="stack" style="max-height:220px;overflow-y:auto;margin-bottom:10px;">' + pend.map(function (x) { return renderRow(x, false); }).join('') + failed.map(function (x) { return renderRow(x, true); }).join('') + '</div>'
      : '<div class="card-soft" style="text-align:center;padding:14px;margin-bottom:10px;color:var(--good);font-weight:600;">✓ Все данные и файлы сохранены на сервере</div>';
    var errBanner = state.syncError
      ? '<div class="card-soft" style="margin-bottom:10px;font-size:12px;color:var(--bad);border:1px solid rgba(239,68,68,.35);">⚠️ Причина: <b>' + esc(String(state.syncError).slice(0, 140)) + '</b></div>'
      : '';
    var verInfo = '<div style="font-size:11.5px;color:var(--muted);margin-bottom:8px;">Приложение: <b>' + esc(appVer) + '</b>' +
      (state.serverVersion ? (' · Сервер: <b>' + esc(state.serverVersion) + '</b>') : '') +
      (state.lastSyncAt ? (' · Обновлено: ' + esc(state.lastSyncAt)) : '') + '</div>';

    ctx.openModal('Статус синхронизации',
      '<div class="card-soft" style="margin-bottom:10px;font-size:12.5px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<span>Связь: <b style="color:' + (stInfo.online ? 'var(--good)' : 'var(--warn)') + ';">' + (stInfo.online ? 'Онлайн' : 'Офлайн') + '</b>' + (stInfo.lastRttMs ? (' · отклик ~' + (stInfo.lastRttMs / 1000).toFixed(1) + ' с') : '') + '</span>' +
        '<span>В очереди: <b>' + pend.length + '</b> · Ошибок: <b>' + failed.length + '</b></span>' +
      '</div>' +
      verInfo + errBanner + listHtml +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button class="btn-lg primary" id="sync-now-btn" style="flex:1;">⚡ Синхронизировать сейчас</button>' +
        ((pend.length || failed.length) ? '<button class="btn-lg soft" id="sync-clear-btn">🗑 Очистить застрявшие</button>' : '') +
      '</div>' +
      '<button type="button" class="chip-btn" id="sync-hard-reload" style="width:100%;margin-top:8px;justify-content:center;">🔄 Обновить приложение (сброс кэша)</button>'
    );

    var snb = document.getElementById('sync-now-btn');
    if (snb) snb.onclick = async function () {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        notify('Нет интернета — данные отправятся автоматически при подключении');
        return;
      }
      snb.disabled = true;
      snb.textContent = 'Синхронизация...';
      try {
        if (cloud && cloud.retryFailedOps && failed.length) await cloud.retryFailedOps();
        if (cloud && cloud.flushOutbox) await cloud.flushOutbox(true);
        if (ctx.pullNow) await ctx.pullNow(true);
        else if (cloud && cloud.pullNow) await cloud.pullNow(true);
        if (typeof ctx.onAfterSync === 'function') ctx.onAfterSync();
        var after = (cloud && cloud.getSyncStatus) ? cloud.getSyncStatus(state) : { totalUnsynced: 0, online: true };
        if (after.totalUnsynced === 0 && after.online) {
          if (typeof ctx.closeModal === 'function') ctx.closeModal();
          notify('✓ Данные обновлены из Google Таблицы!');
        } else {
          openSyncStatusModal(ctx);
          notify(after.online ? ('⏳ Осталось: ' + pluralFiles(after.totalUnsynced)) : '⚠️ Нет ответа от сервера — проверьте сеть/VPN');
        }
      } catch (_) {
        notify('Ошибка связи с сервером');
      } finally {
        if (snb && snb.isConnected) {
          snb.disabled = false;
          snb.textContent = '⚡ Синхронизировать сейчас';
        }
      }
    };

    var scb = document.getElementById('sync-clear-btn');
    if (scb) scb.onclick = async function () {
      if (!(await appConfirm('Очистить очередь?', 'Удалить зависшие неотправленные элементы из локальной очереди? Убедитесь, что они уже не нужны.', 'Очистить', true))) return;
      if (cloud && cloud.clearStaleOps) cloud.clearStaleOps();
      if (typeof ctx.onAfterSync === 'function') ctx.onAfterSync();
      if (typeof ctx.closeModal === 'function') ctx.closeModal();
      notify('✓ Зависшие элементы очищены');
    };

    var hrb = document.getElementById('sync-hard-reload');
    if (hrb) hrb.onclick = async function () {
      try {
        if ('serviceWorker' in navigator) {
          var regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(function (r) { return r.unregister(); }));
        }
        if ('caches' in window) {
          var ks = await caches.keys();
          await Promise.all(ks.filter(function (k) { return k.indexOf('coffee-illy-') === 0; }).map(function (k) { return caches.delete(k); }));
        }
      } catch (_) {}
      location.reload();
    };
  }

  function shiftIsoDate(baseIso, deltaDays) {
    var m = String(baseIso || getTodayISO()).match(/^(\d{4})-(\d{2})-(\d{2})/);
    var dt = m
      ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (Number(deltaDays) || 0), 12, 0, 0)
      : new Date(Date.now() + (Number(deltaDays) || 0) * 86400000);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  }

  function lastClosedShiftsRange(cashList, todayIso, n) {
    var limit = Math.max(1, parseInt(n, 10) || 2);
    var today = String(todayIso || getTodayISO()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) today = getTodayISO();
    var seen = Object.create(null);
    var dates = [];
    var rows = Array.isArray(cashList) ? cashList : [];
    for (var i = 0; i < rows.length; i++) {
      var c = rows[i];
      var d = String(c && c.date ? c.date : '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today && !seen[d]) {
        seen[d] = true;
        dates.push(d);
      }
    }
    dates.sort(function (a, b) { return a > b ? -1 : (a < b ? 1 : 0); });
    var picked = dates.slice(0, limit);
    if (picked.length > 0) {
      return { from: picked[picked.length - 1], to: picked[0], count: picked.length };
    }
    return { from: shiftIsoDate(today, -limit), to: shiftIsoDate(today, -1), count: 0 };
  }

  function round1(v) {
    var n = Number(v);
    return Number.isFinite(n) ? (Math.round(n * 10) / 10) : 0;
  }

  function pct1(num, denom) {
    var a = Number(num);
    var b = Number(denom);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) return 0;
    return Math.round((a / b) * 1000) / 10;
  }

  function fmtPct1(val, showSign) {
    var n = round1(val);
    if (Object.is(n, -0)) n = 0;
    var sign = '';
    if (n < 0) sign = '−';
    else if (showSign && n > 0) sign = '+';
    return sign + Math.abs(n).toFixed(1).replace('.', ',') + '%';
  }

  function salesCogs(salesRows, ttkCostMap) {
    var rows = Array.isArray(salesRows) ? salesRows : [];
    var map = ttkCostMap && typeof ttkCostMap === 'object' ? ttkCostMap : {};
    var cogs = 0;
    var matchedQty = 0;
    var totalQty = 0;
    for (var i = 0; i < rows.length; i++) {
      var s = rows[i] || {};
      var nm = String(s.item || s.name || '').trim().toLowerCase();
      var cost = Number(map[nm]) || 0;
      var qty = Number(s.qty) || 1;
      totalQty += qty;
      if (cost > 0) {
        cogs += cost * qty;
        matchedQty += qty;
      }
    }
    return { cogs: Math.round(cogs), matchedQty: matchedQty, totalQty: totalQty };
  }

  function detectDeviceEnvironment(env) {
    var e = env && typeof env === 'object' ? env : null;
    var nav = (typeof navigator !== 'undefined' && navigator) ? navigator : {};
    var win = (typeof window !== 'undefined' && window) ? window : {};
    var loc = (win && win.location) ? win.location : {};
    var ua = e && e.ua != null ? String(e.ua) : String(nav.userAgent || '');
    var maxTouch = e && e.maxTouchPoints != null ? Number(e.maxTouchPoints) : Number(nav.maxTouchPoints || 0);
    var width = e && e.width != null
      ? Number(e.width)
      : Number((typeof document !== 'undefined' && document.documentElement && document.documentElement.clientWidth) || win.innerWidth || 1024);
    var hash = e && e.hash != null ? String(e.hash) : String(loc.hash || '');
    var search = e && e.search != null ? String(e.search) : String(loc.search || '');
    var tgWebApp = (e && 'tgWebApp' in e)
      ? e.tgWebApp
      : (root && root.Telegram && root.Telegram.WebApp) || null;
    var tgSess = (e && 'tgSessionParams' in e) ? e.tgSessionParams : '';
    if (!e) {
      try {
        if (typeof sessionStorage !== 'undefined' && sessionStorage) {
          tgSess = sessionStorage.getItem('__telegram__initParams') || '';
        }
      } catch (_) {}
    }

    var standalone = e && 'standalone' in e
      ? !!e.standalone
      : Boolean((nav && nav.standalone === true) || (win && typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches));
    var coarsePointer = e && 'coarsePointer' in e
      ? !!e.coarsePointer
      : Boolean(win && typeof win.matchMedia === 'function' && win.matchMedia('(pointer: coarse)').matches);

    var isTg = Boolean(
      (tgWebApp && (tgWebApp.initData || (tgWebApp.initDataUnsafe && tgWebApp.initDataUnsafe.user) || (tgWebApp.platform && tgWebApp.platform !== 'unknown'))) ||
      /tgWebApp(?:Data|Platform|Version)=/i.test(hash + '&' + search) ||
      (tgSess && String(tgSess).trim().length > 2)
    );

    var os = (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1))
      ? 'ios'
      : (/Android/i.test(ua) ? 'android' : 'desktop');
    var isTouch = Boolean(coarsePointer || maxTouch > 0 || os === 'ios' || os === 'android');
    var viewport = isTg ? 'phone' : (width <= 600 ? 'phone' : (width < 1024 ? 'tablet' : 'desktop'));

    return {
      isTelegramMiniApp: isTg,
      os: os,
      isTouch: isTouch,
      isPwa: standalone,
      viewport: viewport
    };
  }

  var _respEnvBound = false;
  function initResponsiveEnv() {
    if (typeof document === 'undefined' || !document.documentElement) return null;
    var info = detectDeviceEnvironment();
    var cls = document.documentElement.classList;
    cls.toggle('is-tg-webapp', !!info.isTelegramMiniApp);
    cls.toggle('os-ios', info.os === 'ios');
    cls.toggle('os-android', info.os === 'android');
    cls.toggle('os-desktop', info.os === 'desktop');
    cls.toggle('is-touch', !!info.isTouch);
    cls.toggle('is-pwa', !!info.isPwa);
    cls.toggle('vp-phone', info.viewport === 'phone');
    cls.toggle('vp-tablet', info.viewport === 'tablet');
    cls.toggle('vp-desktop', info.viewport === 'desktop');

    try {
      var tg = root && root.Telegram && root.Telegram.WebApp;
      if (!(tg && tg.viewportStableHeight)) {
        var vh = (typeof window !== 'undefined' && window.visualViewport && window.visualViewport.height) || (typeof window !== 'undefined' && window.innerHeight) || 0;
        if (vh > 0) document.documentElement.style.setProperty('--app-vh', Math.round(vh) + 'px');
      }
    } catch (_) {}

    if (!_respEnvBound && typeof window !== 'undefined') {
      _respEnvBound = true;
      var sync = function () { initResponsiveEnv(); };
      window.addEventListener('resize', sync, { passive: true });
      window.addEventListener('orientationchange', sync, { passive: true });
      if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
        window.visualViewport.addEventListener('resize', sync, { passive: true });
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', sync, { once: true });
      }
      window.addEventListener('load', sync, { once: true });
    }
    initIosTouchFeedback();
    return info;
  }

  function haptic(kind) {
    try {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      }
      var hf = root && root.Telegram && root.Telegram.WebApp && root.Telegram.WebApp.HapticFeedback;
      if (hf) {
        if (kind === 'select' && typeof hf.selectionChanged === 'function') {
          hf.selectionChanged();
          return true;
        }
        if ((kind === 'success' || kind === 'warning' || kind === 'error') && typeof hf.notificationOccurred === 'function') {
          hf.notificationOccurred(kind);
          return true;
        }
        if (typeof hf.impactOccurred === 'function') {
          hf.impactOccurred(kind || 'light');
          return true;
        }
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        var env = detectDeviceEnvironment();
        if (env && env.isTouch) {
          navigator.vibrate(kind === 'medium' || kind === 'heavy' ? 12 : 6);
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  var _iosTouchBound = false;
  function initIosTouchFeedback() {
    if (_iosTouchBound || typeof document === 'undefined' || !document.addEventListener) return;
    _iosTouchBound = true;
    var sel = '.btn-lg, .chip-btn, .pin-key, .bnav button, .admin-nav button, .date-pill, .seg button, .cat-card, .m3-radio-card, .m3-sel-opt, .m3-select-trigger';
    document.addEventListener('pointerdown', function (e) {
      try {
        var t = e && e.target && typeof e.target.closest === 'function' ? e.target.closest(sel) : null;
        if (!t || t.disabled || t.getAttribute('aria-disabled') === 'true') return;
        haptic('light');
      } catch (_) {}
    }, { passive: true });
  }

  var api = {
    esc: esc,
    safeMediaUrl: safeMediaUrl,
    formatLocalISO: formatLocalISO,
    getTodayISO: getTodayISO,
    lastClosedShiftsRange: lastClosedShiftsRange,
    salesCogs: salesCogs,
    detectDeviceEnvironment: detectDeviceEnvironment,
    initResponsiveEnv: initResponsiveEnv,
    haptic: haptic,
    toMin: toMin,
    optList: optList,
    fmtRub: fmtRub,
    round1: round1,
    pct1: pct1,
    fmtPct1: fmtPct1,
    pluralFiles: pluralFiles,
    normTaskKey: normTaskKey,
    showToast: showToast,
    showUndoToast: showUndoToast,
    initTheme: initTheme,
    appConfirm: appConfirm,
    openSyncStatusModal: openSyncStatusModal,
    ACTION_LABELS: ACTION_LABELS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CoffeeShared = api;
  if (typeof document !== 'undefined') initResponsiveEnv();
})(typeof window !== 'undefined' ? window : globalThis);
