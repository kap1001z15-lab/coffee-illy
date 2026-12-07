(function () {
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
        navigator.serviceWorker.register('./sw.js?v=99.13.0').then(function (reg) { try { reg.update(); } catch (_) {} }).catch(function () {});
        var _swRel = false;
        navigator.serviceWorker.addEventListener('controllerchange', function () {
          if (_swRel || sessionStorage.getItem('coffee_sw_reloaded_9990')) return;
          _swRel = true;
          try { sessionStorage.setItem('coffee_sw_reloaded_9990', '1'); } catch (_) {}
          location.reload();
        });
      }
      var kbBar = document.getElementById('kb-dismiss-bar');
      var isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
      if (kbBar && isTouch) {
        document.addEventListener('focusin', function (e) {
          if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox' && e.target.type !== 'radio' && e.target.type !== 'file') {
            kbBar.classList.add('visible');
            kbBar.setAttribute('aria-hidden', 'false');
            document.body.classList.add('kb-open');
          }
        });
        document.addEventListener('focusout', function () {
          setTimeout(function () {
            var ae = document.activeElement;
            if (!ae || !/^(INPUT|TEXTAREA)$/.test(ae.tagName)) {
              kbBar.classList.remove('visible');
              kbBar.setAttribute('aria-hidden', 'true');
              document.body.classList.remove('kb-open');
            }
          }, 120);
        });
      }
    })();

(function () {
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
