(function () {
      if (typeof window.render === 'function' && !window.__renderFocusPatchedV97) {
        window.__renderFocusPatchedV97 = true;
        var origRender = window.render;
        window.render = function () {
          var ae = document.activeElement;
          var activeId = (ae && ae.id && /^(INPUT|TEXTAREA)$/.test(ae.tagName)) ? ae.id : '';
          var selStart = (activeId && typeof ae.selectionStart === 'number') ? ae.selectionStart : null;
          var selEnd = (activeId && typeof ae.selectionEnd === 'number') ? ae.selectionEnd : null;
          var res = origRender.apply(this, arguments);
          if (activeId) {
            var nextEl = document.getElementById(activeId);
            if (nextEl && document.activeElement !== nextEl) {
              try {
                nextEl.focus({ preventScroll: true });
                if (selStart !== null && typeof nextEl.setSelectionRange === 'function') {
                  nextEl.setSelectionRange(selStart, selEnd !== null ? selEnd : selStart);
                }
              } catch (_) {}
            }
          }
          return res;
        };
      }
    })();
