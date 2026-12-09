(function () {
  var ver = String((typeof window !== 'undefined' && window.COFFEE_APP_VERSION) || 'v100.7.0').replace(/^v/i, '');
  var reloadKey = 'coffee_sw_reloaded_' + ver;
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    var hadController = !!navigator.serviceWorker.controller;
    var _swReg = null;
    var _lastSwCheck = 0;

    function showUpdateBanner(newVer) {
      try {
        if (typeof document === 'undefined' || !document.body) return;
        if (document.getElementById('sw-update-banner')) return;
        var bar = document.createElement('div');
        bar.id = 'sw-update-banner';
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top, 0px) + 56px);left:50%;transform:translateX(-50%);z-index:100400;display:flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;background:var(--lg-glass-chrome,var(--card,#1c1a18));color:var(--ink,#fff);border:1px solid var(--lg-glass-rim,rgba(255,255,255,0.16));backdrop-filter:blur(22px) saturate(180%);-webkit-backdrop-filter:blur(22px) saturate(180%);box-shadow:0 8px 24px rgba(0,0,0,0.22);font-size:12.5px;font-weight:600;max-width:calc(100vw - 24px);';
        var txt = document.createElement('span');
        txt.textContent = '✨ Доступна версия ' + newVer;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Обновить';
        btn.style.cssText = 'background:var(--accent,#9A4A24);color:var(--accent-ink,#fff);border:none;border-radius:999px;padding:5px 12px;font-size:12px;font-weight:700;cursor:pointer;min-height:30px;';
        btn.onclick = function () { location.reload(); };
        var cls = document.createElement('button');
        cls.type = 'button';
        cls.setAttribute('aria-label', 'Закрыть');
        cls.textContent = '✕';
        cls.style.cssText = 'background:transparent;color:var(--muted,#888);border:none;font-size:13px;padding:4px 6px;cursor:pointer;min-height:30px;';
        cls.onclick = function () { bar.remove(); };
        bar.appendChild(txt);
        bar.appendChild(btn);
        bar.appendChild(cls);
        document.body.appendChild(bar);
      } catch (_) {}
    }

    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
      _swReg = reg;
      _lastSwCheck = Date.now();
      try { reg.update(); } catch (_) {}
    }).catch(function () {});

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && _swReg && (Date.now() - _lastSwCheck > 300000)) {
          _lastSwCheck = Date.now();
          try { _swReg.update(); } catch (_) {}
        }
      });
    }

    var _swRel = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController) {
        hadController = true;
        return;
      }
      var alreadyReloaded = false;
      try { alreadyReloaded = !!sessionStorage.getItem(reloadKey); } catch (_) {}
      if (_swRel || alreadyReloaded) return;
      _swRel = true;
      try { sessionStorage.setItem(reloadKey, '1'); } catch (_) {}
      if (window.__COFFEE_BUSY_EDITING__) {
        showUpdateBanner(ver);
        return;
      }
      location.reload();
    });
  }

  function bindKbDismiss() {
    document.querySelectorAll('.kb-dismiss-btn').forEach(function (btn) {
      if (btn.dataset.kbBound) return;
      btn.dataset.kbBound = '1';
      btn.addEventListener('click', function () {
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          document.activeElement.blur();
        }
      });
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindKbDismiss);
  } else {
    bindKbDismiss();
  }
})();
