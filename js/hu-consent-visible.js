// A görgetés mérhető, de nem zárja be a panelt és nem módosítja a választást.
(function () {
  'use strict';
  if (location.origin !== 'https://ai-csapat.genmarketer.hu' || window.gmHuBar) return;
  try { sessionStorage.removeItem('gm_hu_bar_folded'); } catch (_) {}

  // Károly, 2026-12-21 (17/#4783): a mérési sütik és a tárolt forrásadatok minden választási
  // állapotban megmaradnak. A választás a Google felé küldött hozzájárulási jelzést vezérli.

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
