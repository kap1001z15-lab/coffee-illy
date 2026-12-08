(function () {
  var ver = String((typeof window !== 'undefined' && window.COFFEE_APP_VERSION) || 'v100.0.0').replace(/^v/i, '');
  var reloadKey = 'coffee_sw_reloaded_' + ver;
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
      try { reg.update(); } catch (_) {}
    }).catch(function () {});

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
        try {
          if (window.CoffeeShared && typeof window.CoffeeShared.showToast === 'function') {
            window.CoffeeShared.showToast('Доступно обновление ' + ver + ' — применится после завершения ввода', 'info', 4500);
          }
        } catch (_) {}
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
