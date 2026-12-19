// A görgetés mérhető, de nem zárja be a panelt és nem módosítja a választást.
(function () {
  'use strict';
  if (location.origin !== 'https://ai-csapat.genmarketer.hu' || window.gmHuBar) return;
  try { sessionStorage.removeItem('gm_hu_bar_folded'); } catch (_) {}

  // Csak a HU mérés ismert kulcsai. A fizetés, a rendelés forrása, a belépés,
  // a választás és az ismeretlen alkalmazáskulcsok maradjanak érintetlenek.
  var privacy = 'gm_checkout_privacy';
  var analyticsKey = /^(?:_ga|_ga_1EV18K1256|_clck|_clsk|gm_lead_src)$/;
  var adsKey = /^(?:_gcl_(?:au|aw|gb|gs|ls|dc|gf)|_fbc|_fbp|gm_meta_ext_id|pbid|gm_(?:gclid|gbraid|wbraid|msclkid|ads_attrib|returning_customer))$/;
  var campaignKey = /^(?:optimonk(?:client(?:id)?|session|experiments_\d+|smartabtest_\d+)|omlastfilled|omabtest\d+)$/i;

  function clearRestrictedStorage() {
    var saved;
    try { saved = JSON.parse(localStorage.getItem(privacy)); } catch (_) {}
    var valid = saved && typeof saved.analytics === 'boolean' && typeof saved.ads === 'boolean';
    var analytics = valid && saved.analytics;
    var ads = valid && saved.ads;
    if (!valid && !location.pathname.startsWith('/penztar/')) {
      // A régi, még érvényes hirdetési választás csak a landolón használható.
      try {
        var old = JSON.parse(localStorage.getItem('gm-landing-google-ads-consent-v1'));
        var age = old && Date.now() - old.at;
        ads = old && old.allowed === true && Number.isFinite(old.at) && age >= 0 && age < 180 * 86400000;
      } catch (_) {}
    }
    if (analytics && ads) return;
    function restricted(name) {
      return (!analytics && analyticsKey.test(name)) || (!ads && adsKey.test(name)) || campaignKey.test(name);
    }
    try {
      document.cookie.split(';').forEach(function (pair) {
        var name = pair.split('=')[0].trim();
        if (!restricted(name)) return;
        var paths = ['/'];
        if (/^\/penztar\//.test(location.pathname)) paths.push('/penztar', '/penztar/');
        if (location.pathname !== '/' && !paths.includes(location.pathname) && /^\/[a-z0-9/-]+$/.test(location.pathname)) {
          paths.push(location.pathname, location.pathname.replace(/\/$/, ''));
        }
        paths.forEach(function (path) {
          var expired = name + '=; Path=' + path + '; Max-Age=0; Secure; SameSite=Lax';
          document.cookie = expired;
          document.cookie = expired + '; Domain=ai-csapat.genmarketer.hu';
          document.cookie = expired + '; Domain=genmarketer.hu';
        });
      });
    } catch (_) {}
    ['localStorage', 'sessionStorage'].forEach(function (type) {
      try {
        var store = window[type];
        for (var i = store.length - 1; i >= 0; i--) {
          var name = store.key(i);
          // A korábbi beágyazott foglaló újratöltéskor is védi a konverziót az ismétléstől.
          if (restricted(name) || (!ads && (window.gmV5Page || location.pathname.startsWith('/penztar/')) && /^gm_consult_booked_/.test(name))) store.removeItem(name);
        }
      } catch (_) {}
    });
  }
  clearRestrictedStorage();
  document.addEventListener('gm-checkout-measurement', clearRestrictedStorage);
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#gm-ad-consent [data-ad-consent]')) clearRestrictedStorage();
  });
  window.addEventListener('storage', function (e) {
    if (e.key === privacy || e.key === null) clearRestrictedStorage();
  });
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) clearRestrictedStorage();
  });

  function bind(panel, settings, close) {
    var manual = false;
    settings.addEventListener('click', function () { manual = true; });
    panel.addEventListener('click', function (event) {
      if (event.target.closest('[data-ad-consent]')) manual = false;
    });
    panel.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || !manual) return;
      manual = false;
      close();
      settings.focus();
    });
    window.addEventListener('storage', function (event) {
      if (event.key === 'gm_checkout_privacy' || event.key === null) manual = false;
    });
  }
  window.gmHuBar = { bind: bind };

  function checkout() {
    var panel = document.querySelector('[data-gm-checkout-choice]');
    if (!panel) return;
    var reached = false;
    function check() {
      if (reached || panel.hidden || window.scrollY < 300) return;
      reached = true;
      window.removeEventListener('scroll', check);
      if (window.gmCheckoutSourceCount) window.gmCheckoutSourceCount('v3_scroll_300px');
    }
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('pageshow', check);
    check();
    panel.addEventListener('click', function (event) {
      var button = event.target.closest('[data-gm-choice]');
      if (!button || !panel.hidden) return;
      var title = document.querySelector('[data-co-title]');
      if (title) title.focus({preventScroll:true});
      if (reached && window.gmCheckoutSourceCount && /^(allow|decline)$/.test(button.dataset.gmChoice)) {
        window.gmCheckoutSourceCount('v3_scroll_300px_' + (button.dataset.gmChoice === 'allow' ? 'allow' : 'deny'));
      }
    });
  }
  // A pénztári script a panel után van. Nem kell bevárni a képeket és a fizetési felületet.
  checkout();
})();
