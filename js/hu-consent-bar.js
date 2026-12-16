// Közös megjelenítés a magyar landolókon és a V3 pénztárban.
// Az összecsukás csak felületi állapot. A mérési választást a meglévő gombok kezelik.
(function () {
  'use strict';
  if (location.origin !== 'https://ai-csapat.genmarketer.hu' || window.gmHuBar) return;
  var key = 'gm_hu_bar_folded';
  var privacy = 'gm_checkout_privacy';
  function folded() {
    try { return sessionStorage.getItem(key) === '1'; } catch (_) { return false; }
  }
  function clearFold() {
    try { sessionStorage.removeItem(key); } catch (_) {}
  }
  function rememberFold() {
    try { sessionStorage.setItem(key, '1'); } catch (_) {}
  }
  function bind(panel, settings, close, count) {
    var manual = false;
    var dismissed = false;
    var scrolled = false;
    var notice = false;
    function check() {
      if (manual || dismissed || panel.hidden || panel.contains(document.activeElement) ||
          panel.querySelector('details[open]')) return;
      if (window.scrollY < 300 && !folded()) return;
      dismissed = true;
      scrolled = window.scrollY >= 300 && !folded();
      notice = panel.classList.contains('gm-scroll-notice');
      rememberFold();
      close();
      settings.setAttribute('aria-expanded', 'false');
      if (scrolled && count) count('scroll_fold');
    }
    settings.addEventListener('click', function () { manual = true; }, true);
    panel.addEventListener('click', function (event) {
      var selected = event.target.closest('[data-ad-consent],[data-gm-choice]');
      if (!selected) return;
      var action = selected.dataset.adConsent || selected.dataset.gmChoice;
      if (action === 'decline') action = 'deny';
      var afterFold = scrolled || folded();
      // A kétmezős pénztári mentés önmagában nem jelent sem összecsukást, sem új engedélyt.
      if (selected.dataset.gmChoice !== 'allow') clearFold();
      // Részhalmazok. A küszöböt ezen az oldalon, az összecsukást a fülön belül követjük.
      if (notice) count('scroll_notice_' + action);
      if (afterFold) count('scroll_fold_' + action);
      notice = false;
      scrolled = false;
      manual = false;
      dismissed = false;
    });
    panel.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || !manual) return;
      manual = false;
      dismissed = true;
      close();
      settings.setAttribute('aria-expanded', 'false');
      settings.focus();
    });
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('pageshow', check);
    window.addEventListener('storage', function (event) {
      if (event.key === privacy || event.key === null) {
        dismissed = manual = scrolled = notice = false;
      }
    });
    check();
  }
  window.gmHuBar = { folded: folded, bind: bind };
  window.addEventListener('storage', function (event) {
    if (event.key === privacy || event.key === null) clearFold();
  });

  // A pénztár saját gombjai és fizetési kódja a közös fájl nélkül is működnek.
  function checkout() {
    var panel = document.querySelector('[data-gm-checkout-choice]');
    if (!panel) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'gm-btn';
    button.textContent = 'Mérési beállítások';
    button.hidden = true;
    panel.id = panel.id || 'gm-checkout-choice';
    button.setAttribute('aria-controls', panel.id);
    panel.before(button);
    bind(panel, button, function () {
      var before = panel.getBoundingClientRect();
      var next = panel.nextElementSibling;
      while (next && !next.offsetHeight) next = next.nextElementSibling;
      var anchor = next && next.getBoundingClientRect().top;
      panel.hidden = true;
      button.hidden = false;
      // Az űrlap látható része maradjon a helyén, ha a panel fölötte csukódik össze.
      if (before.top < 0 && next) window.scrollBy({top: next.getBoundingClientRect().top - anchor, behavior: 'instant'});
    }, function (name) {
      if (window.gmCheckoutSourceCount) window.gmCheckoutSourceCount('v3_' + name);
    });
    button.addEventListener('click', function () {
      button.hidden = true;
      button.setAttribute('aria-expanded', 'true');
      panel.hidden = false;
      panel.querySelector('[data-gm-choice]').focus();
    });
    panel.addEventListener('click', function (event) {
      if (panel.hidden && event.target.closest('[data-gm-choice]')) {
        var title = document.querySelector('[data-co-title]');
        if (title) title.focus({preventScroll:true});
      }
    });
    window.addEventListener('storage', function (event) {
      if (event.key === privacy || event.key === null) button.hidden = true;
    });
  }
  if (document.readyState === 'complete') checkout();
  else window.addEventListener('load', checkout, {once:true});
})();
