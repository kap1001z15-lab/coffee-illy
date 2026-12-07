(function () {
  try {
    var mode = localStorage.getItem('coffee_illy_v90_theme') || 'auto';
    var eff = mode;
    if (mode !== 'light' && mode !== 'dark') {
      var tgScheme = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.colorScheme;
      if (tgScheme === 'dark' || tgScheme === 'light') eff = tgScheme;
      else eff = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', eff);
    if (typeof location !== 'undefined' && /dashboard|owner/i.test(String(location.pathname || ''))) {
      var rawSess = '';
      try { rawSess = localStorage.getItem('coffee_illy_v93_session') || ''; } catch (_) {}
      var hasAdm = false;
      try { hasAdm = !!(rawSess && JSON.parse(rawSess).adminToken); } catch (_) {}
      document.documentElement.setAttribute('data-dash-locked', hasAdm ? '0' : '1');
    }
  } catch (_) {}
})();
