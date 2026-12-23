/* Redirect legacy architecture.html URL to the multilingual gallery (external script for strict CSP compliance). */
(function () {
  'use strict';
  var target = (location.protocol === 'file:' ? '../01-standard/diagrams/index.html' : '01-standard/diagrams/index.html');
  location.replace(target + location.search + location.hash);
})();
