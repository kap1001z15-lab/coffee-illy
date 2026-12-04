(function () {
  var target = 'dashboard.html' + (window.location.search || '') + (window.location.hash || '');
  window.location.replace(target);
})();
