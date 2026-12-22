/**
 * AURORA csali-landoló: ai-csapat.genmarketer.hu/aurora/
 *
 * Két független rész, mindkettő csak ezen az oldalon fut:
 *   1. feliratkozó űrlap (két példány: a hero kártyájában és a záró sávban),
 *   2. az „Így töltöd be” animáció (Claude / ChatGPT váltóval).
 *
 * A fájlnév szándékosan `hu-` előtagú: a `.eu` snapshot
 * (deploy/build-eu-snapshot.mjs) a `hu-` előtagú css/js fájlokat kihagyja,
 * ez az oldal pedig csak magyarul létezik.
 *
 * A fő landoló app.js-e, data.js-e ide NEM töltődik be: az oldal önálló.
 */
(function () {
  'use strict';

  function measure(name) {
    try { if (window.gmMeasureAurora) window.gmMeasureAurora('aurora_' + name); } catch (_) {}
  }

  function initDepth() {
    if (!window.gmMeasureAurora) return;
    var levels = [10, 25, 33, 50, 75, 90], next = 0, reached = false;
    function check() {
      var y = window.scrollY, range = document.documentElement.scrollHeight - window.innerHeight;
      if (!reached && y >= 300) {
        reached = true;
        measure('scroll_300px');
      }
      while (range > 0 && next < levels.length && y * 100 >= range * levels[next]) measure('scroll_' + levels[next++]);
      if (reached && next === levels.length) window.removeEventListener('scroll', check);
    }
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('pageshow', check, { once: true });
    check();
  }

  /* ======================================================================
     1. Feliratkozó űrlap
     ----------------------------------------------------------------------
     A MailerLite beágyazott űrlapjának végpontjára küld, átirányítás nélkül.
     Siker után MINDKÉT űrlapdoboz köszönő állapotra vált, és egy
     munkamenetben csak egy sikeres küldés megy ki.

     Tesztelés: valódi feliratkozót ez a végpont HOZ LÉTRE (és levelet indít).
     Próbához hibás címet használj, a sikeres ágat a tests/aurora.mjs
     helyettesített végponttal méri.
     ====================================================================== */
  var ENDPOINT = 'https://assets.mailerlite.com/jsonp/2243260/forms/205910482391926028/subscribe';
  var EMAIL_RE = /^[^ @]+@[^ @]+[.][^ @]{2,}$/;
  var MSG_EMAIL = 'Nézd meg az e-mail-címet, valami nem stimmel benne.';
  var MSG_RETRY = 'Most nem sikerült elküldeni. Próbáld újra pár perc múlva.';
  var BTN_IDLE = 'Kérem AURORÁT ingyen';
  var BTN_BUSY = 'Küldjük...';

  function initForm() {
    var root = document.getElementById('gml');
    if (!root) return;
    var boxes = root.querySelectorAll('[data-gml-box]');
    var sent = false;
    var sending = false;

    function track() {
      if (window.gmCountAuroraEvent) window.gmCountAuroraEvent('aurora_lead');
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: 'generate_lead', lead_type: 'aurora_csali' });
    }

    // `box`: az a doboz, amelyikből a sikeres küldés indult. A küldő gomb a köszönő
    // állapotban eltűnik, ezért a fókusz a doboz köszönő blokkjára kerül (a képernyőolvasó
    // onnan olvassa fel). A fókusz görgethet: ha a blokk közben kikerült a nézetből, a
    // böngésző visszahozza.
    function done(box) {
      sent = true;
      boxes.forEach(function (b) { b.classList.add('gml-sent'); });
      var target = box && box.querySelector('.gml-done');
      if (target) {
        target.focus();
        // Kis kijelzőn a köszönő blokk magasabb lehet a nézetnél. A böngésző ilyenkor a blokk
        // alját igazítaná a nézethez; a blokk teteje (és benne a bekötési gomb) kerül előre.
        var rect = target.getBoundingClientRect();
        var go = target.querySelector('[data-gml-connect]');
        var goBottom = go ? go.getBoundingClientRect().bottom : rect.bottom;
        // A nyitott mérési sáv a nézet alját takarja: a bekötési gombnak a sáv fölött kell lennie.
        var limit = window.innerHeight;
        var bar = document.getElementById('gm-ad-consent');
        if (bar && !bar.hidden) {
          var barTop = bar.getBoundingClientRect().top;
          if (barTop > 0 && barTop < limit) limit = barTop;
        }
        if (rect.top < 0 || goBottom > limit) target.scrollIntoView({ block: 'start' });
        if (go && go.getBoundingClientRect().bottom > limit - 8) window.scrollBy(0, go.getBoundingClientRect().bottom - limit + 8);
      }
    }

    root.querySelectorAll('.gml-form').forEach(function (f, index) {
      var position = index === 0 ? 'top_' : 'bottom_';
      f.addEventListener('input', function () { measure(position + 'start'); }, { once: true });
      if (window.IntersectionObserver) {
        var observer = new IntersectionObserver(function (entries) {
          if (sent || !entries.some(function (entry) { return entry.isIntersecting; })) return;
          observer.disconnect();
          measure(position + 'view');
        });
        observer.observe(f);
      }
      f.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (sent || sending) return;
        var err = f.querySelector('.gml-err');
        var btn = f.querySelector('.gml-btn');
        var emailEl = f.elements.namedItem('email');
        var email = emailEl.value.trim();
        var name = f.elements.namedItem('name').value.trim();

        function fail(message) {
          sending = false;
          err.textContent = message;
          err.classList.add('on');
          btn.disabled = false;
          btn.textContent = BTN_IDLE;
        }

        err.classList.remove('on');
        if (!EMAIL_RE.test(email)) {
          measure('invalid');
          fail(MSG_EMAIL);
          emailEl.focus();
          return;
        }

        sending = true;
        measure(position + 'submit');
        btn.disabled = true;
        btn.textContent = BTN_BUSY;

        var fd = new FormData();
        fd.append('fields[email]', email);
        if (name) fd.append('fields[name]', name);
        fd.append('ml-submit', '1');
        fd.append('anticsrf', 'true');

        fetch(ENDPOINT, { method: 'POST', body: fd })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) {
            if (j && j.success === true) {
              // 17/#4783: a ténylegesen elküldött cím a később betöltő mérőcímkének (a mezőt a látogató átírhatja).
              try { if (window.gmAuroraTracking) window.gmAuroraTracking.leadEmail = email.toLowerCase(); } catch (_) { /* A megjegyzés hibája nem állíthatja meg a mérést. */ }
              // Count before focus or scrolling can change the observed depth.
              try { track(); } catch (_) { /* A címke hibája nem fedheti el a sikeres feliratkozást. */ }
              measure(position + 'success');
              try { done(f.closest('[data-gml-box]')); }
              catch (error) {
                if (typeof window.gmReportError === 'function') window.gmReportError(error, 'aurora-success');
              }
            } else if (j && j.errors && j.errors.fields && j.errors.fields.email) {
              measure('rejected');
              fail(MSG_EMAIL);
            } else {
              measure('failed');
              fail(MSG_RETRY);
            }
          }, function (error) {
            measure('network_error');
            // A látogató hibaüzenetet kap; a saját hibajelzőnk (a <head>-ben, csak
            // éles hoszton él) pedig megtudja, hogy az űrlap nem tudott küldeni.
            if (typeof window.gmReportError === 'function') window.gmReportError(error, 'aurora-form');
            fail(MSG_RETRY);
          });
      });
    });
  }

  /* ======================================================================
     1b. Köszönő állapot: bekötés a Claude-ba
     ----------------------------------------------------------------------
     A gomb a GENmarketer hivatalos Claude-listázására visz, új lapon. A
     Engedélyezett analitikai tárolásnál a kattintás a közös tartományon
     `gm_lead_src = v2.aurora.<csatorna>` jelölést ad át. A Hub a forrást
     és a csatornát használja a listás Ingyenes fiók méréséhez (17/#4515).

     A kattintás és a másolás a meglévő mérés MELLÉ kerül: a saját névtelen
     számlálóba és a dataLayerbe megy, a feliratkozás eseményeihez nem nyúl.
     ====================================================================== */
  var LEAD_COOKIE_DAYS = 30;
  var COPY_IDLE = 'Másolás';
  var COPY_DONE = 'Kimásolva';

  function leadChannel() {
    try {
      var q = new URLSearchParams(location.search);
      var source = q.get('utm_source') || '';
      var paid = /^(paid|paid_social|paidsocial|cpc|ppc)$/i.test(q.get('utm_medium') || '');
      if (paid && /^(facebook|fb|instagram|ig|meta)$/i.test(source)) return 'meta_paid';
      if (q.get('gclid') || q.get('gbraid') || q.get('wbraid') || (paid && /^(google|adwords|youtube)$/i.test(source))) return 'google_paid';
    } catch (_) { /* régi böngésző: marad az „other” */ }
    return 'other';
  }

  // Károly, 2026-12-21 (17/#4783): a forrásjelölő minden választási állapotban megmarad.
  function leadStorageAllowed() { return true; }

  function syncLeadStorage() {
    try {
      if (location.origin !== 'https://ai-csapat.genmarketer.hu') return;
      var source = document.cookie.match(/(?:^|;\s*)gm_lead_src=([^;]*)/);
      if (source && (!leadStorageAllowed() || source[1].indexOf('v2.') !== 0)) {
        document.cookie = 'gm_lead_src=;path=/;domain=.genmarketer.hu;max-age=0;SameSite=Lax;Secure';
      }
    } catch (_) { /* A sütik kezelése nem állíthatja meg a felületet. */ }
  }

  function rememberLeadSource() {
    try {
      if (!leadStorageAllowed()) {
        syncLeadStorage();
        return;
      }
      document.cookie = 'gm_lead_src=v2.aurora.' + leadChannel() + ';path=/;domain=.genmarketer.hu;max-age=' + (LEAD_COOKIE_DAYS * 86400) + ';SameSite=Lax;Secure';
    } catch (_) { /* A süti hibája nem állíthatja meg a kattintást. */ }
  }

  function trackStep(name) {
    if (window.gmCountAuroraEvent) window.gmCountAuroraEvent(name);
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: name, lead_type: 'aurora_csali' });
  }

  function initConnect() {
    var root = document.getElementById('gml');
    if (!root) return;
    var counted = false;

    syncLeadStorage();
    window.addEventListener('gm:aurora-lead-storage', syncLeadStorage);
    // Bal gomb, középső gomb, helyi menü és billentyű ugyanazt a forrásjelölést használja.
    // A kattintást munkamenetenként egyszer számoljuk.
    function onConnect(ev) {
      if (!ev.target.closest || !ev.target.closest('[data-gml-connect]')) return;
      // Az `auxclick` a jobb gombra is megjöhet: csak a középső gomb nyit új lapot.
      if (ev.type === 'auxclick' && ev.button !== 1) return;
      rememberLeadSource();
      if (ev.type === 'contextmenu' || counted) return;
      counted = true;
      trackStep('aurora_connect_click');
    }
    root.addEventListener('click', onConnect);
    root.addEventListener('auxclick', onConnect);
    root.addEventListener('contextmenu', onConnect);
    // Only the two internal calls to action. Never copy form fields or unrelated query parameters.
    var team = root.querySelectorAll('a.gml-btn[href="https://ai-csapat.genmarketer.hu/"]');
    function syncTeamLinks() {
      if (location.origin !== 'https://ai-csapat.genmarketer.hu') return;
      var source = new URLSearchParams(location.search);
      var dest = new URL('/', location.origin);
      // Károly, 2026-12-21 (17/#4783): a kattintásazonosítók minden választási állapotban továbbmennek.
      var ads = true;
      var known = {utm_source:'facebook',utm_medium:'paid',utm_campaign:'ai-csapat_csali-aurora_2026-12',utm_content:'aurora-video'};
      Object.keys(known).concat(['utm_term','gclid','gbraid','wbraid','msclkid','fbclid']).forEach(function (key) {
        var value = source.get(key);
        if (value && (ads || value === known[key]) && /^[A-Za-z0-9._~-]{1,512}$/.test(value)) dest.searchParams.set(key, value);
      });
      team.forEach(function (link) { link.href = dest.href; });
    }
    syncTeamLinks();
    window.addEventListener('gm:aurora-lead-storage', syncTeamLinks);
    function teamClick(ev) {
      var link = ev.target.closest && ev.target.closest('a.gml-btn');
      if (!link || !Array.prototype.includes.call(team, link)) return;
      syncTeamLinks();
      if (ev.type === 'click' || ev.button === 1) measure('team_click');
    }
    root.addEventListener('click', teamClick);
    root.addEventListener('auxclick', teamClick);

    var copied = false;
    root.addEventListener('click', function (ev) {
      var btn = ev.target.closest && ev.target.closest('[data-gml-copy]');
      if (!btn) return;
      var source = btn.parentNode.querySelector('[data-gml-prompt]');
      var text = source ? source.textContent : '';
      function shown() {
        btn.textContent = COPY_DONE;
        setTimeout(function () { btn.textContent = COPY_IDLE; }, 1800);
        if (copied) return;
        copied = true;
        trackStep('aurora_prompt_copy');
      }
      function fallback() {
        // Vágólap-API nélkül a szöveget kijelöljük: a látogató egy mozdulattal másolhatja.
        var range = document.createRange();
        range.selectNodeContents(source);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        try { if (document.execCommand('copy')) return shown(); } catch (_) { /* a kijelölés megmarad */ }
        measure('copy_fallback');
      }
      if (!source) return;
      // A vágólap-API szinkron is dobhat (fókusz nélküli lap, régi burok): ilyenkor is a kijelölés marad.
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(shown, fallback);
        else fallback();
      } catch (_) { fallback(); }
    });
  }

  /* ======================================================================
     2. „Így töltöd be” animáció
     ----------------------------------------------------------------------
     Négy lépés, lépésenként DUR ms, automatikus körforgással. A lépések és a
     Claude/ChatGPT váltó kattinthatók: kattintásra az adott lépésről indul
     újra. `prefers-reduced-motion` mellett nincs automatikus léptetés, és a
     késleltetett elemek azonnal megjelennek.

     A felületek angol menüneveit NEM fordítjuk le: a látogató ezeket a
     feliratokat keresi a saját fiókjában.
     ====================================================================== */
  var AV = '/assets/img/avatars-b/AURORA.webp';
  var DUR = 3400;

  var P = {
    claude: {
      name: 'Claude',
      side: ['New chat', 'Projects', 'Customize'],
      title: 'Customize',
      tabs: ['Skills', 'Connectors'],
      hi1: 'Skills',
      btn: '+',
      menu: ['+ Create skill', 'Upload a skill'],
      hi2: 'Upload a skill',
      state: '<span class="gma-tog gma-late" data-late="1300"></span>',
      cap: [
        'Nyisd meg: Customize → Skills',
        'Kattints a + gombra: Create skill → Upload a skill',
        'Válaszd ki a letöltött ZIP-et, kicsomagolás nélkül',
        'Nyiss új beszélgetést, és kérdezz'
      ]
    },
    chatgpt: {
      name: 'ChatGPT',
      side: ['New chat', 'Projects', 'Plugins'],
      title: 'Plugin Directory',
      tabs: ['Plugins', 'Skills'],
      hi1: 'Skills',
      btn: 'Add',
      menu: ['Create with chat', 'Create with editor', 'Upload from your computer'],
      hi2: 'Upload from your computer',
      state: '<span class="gma-badge gma-late" data-late="1300">Installed</span>',
      cap: [
        'Nyisd meg: Plugins → Skills',
        'Kattints: Add → Upload from your computer',
        'Válaszd ki a letöltött ZIP-et',
        'Nyiss új beszélgetést, és kérdezz'
      ]
    }
  };

  function initAnimation() {
    var root = document.getElementById('gma');
    if (!root) return;
    var win = root.querySelector('.gma-win');
    var side = root.querySelector('.gma-side');
    var main = root.querySelector('.gma-main');
    var cur = root.querySelector('.gma-cur');
    var stepsEl = root.querySelector('.gma-steps');
    var prog = root.querySelectorAll('.gma-prog i');
    var nameEl = root.querySelector('.gma-name');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var pf = 'claude';
    var timers = [];
    var auto = null;

    root.style.setProperty('--gma-dur', DUR + 'ms');

    function later(fn, ms) { timers.push(setTimeout(fn, reduce ? 0 : ms)); }
    function clear() { timers.forEach(clearTimeout); timers = []; clearTimeout(auto); }

    function render() {
      var c = P[pf];
      nameEl.textContent = c.name;

      side.innerHTML = c.side.map(function (s, i) {
        return '<div data-i="' + i + '">' + s + '</div>';
      }).join('');

      main.innerHTML = [
        // 1. képernyő: a Skills fül
        '<div class="gma-scr"><p class="gma-t">' + c.title + '</p><div class="gma-tabs">' +
          c.tabs.map(function (s) {
            return '<span class="gma-pill"' + (s === c.hi1 ? ' data-hi' : '') + '>' + s + '</span>';
          }).join('') +
          '</div><div class="gma-sk"></div><div class="gma-sk"></div></div>',

        // 2. képernyő: a feltöltés menüpontja
        '<div class="gma-scr"><div class="gma-row"><p class="gma-t">Skills</p><span class="gma-btn">' + c.btn + '</span></div>' +
          '<div class="gma-menu gma-late" data-late="800">' +
          c.menu.map(function (s) {
            return '<div class="gma-mi"' + (s === c.hi2 ? ' data-hi' : '') + '>' + s + '</div>';
          }).join('') +
          '</div></div>',

        // 3. képernyő: a ZIP feltöltve, a skill bekapcsolva
        '<div class="gma-scr"><p class="gma-t">Skills</p>' +
          '<div class="gma-chip gma-late" data-late="250">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7c3aed" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>AURORA.zip</div>' +
          '<div class="gma-skill gma-late" data-late="800"><img src="' + AV + '" alt="" width="36" height="36"><div><strong>AURORA</strong>Facebook Ads szakértő</div>' +
          c.state + '</div><div class="gma-sk"></div></div>',

        // 4. képernyő: az első kérdés
        '<div class="gma-scr"><div class="gma-q gma-late" data-late="250">Milyen kampánystruktúrával induljak 200&nbsp;000&nbsp;Ft/hó büdzsével?</div>' +
          '<div class="gma-a gma-late" data-late="1000"><img src="' + AV + '" alt="" width="28" height="28"><div>AURORA' +
          '<i class="gma-late" data-late="1300"></i>' +
          '<i class="gma-late" data-late="1550" style="width:86%"></i>' +
          '<i class="gma-late" data-late="1800" style="width:56%"></i></div></div></div>'
      ].join('');

      stepsEl.innerHTML = c.cap.map(function (s, i) {
        return '<li><button type="button" data-step="' + i + '"><b>' + (i + 1) + '</b><span>' + s + '</span></button></li>';
      }).join('');
    }

    // Az egérmutató helyét mérjük, nem beégetjük: a makett szélessége nézetenként más.
    function moveTo(el) {
      if (!el || !el.offsetParent) { cur.classList.remove('show'); return; }
      var r = el.getBoundingClientRect();
      var w = win.getBoundingClientRect();
      cur.style.transform = 'translate(' + (r.left - w.left + r.width - 24) + 'px,' + (r.top - w.top + r.height / 2 - 2) + 'px)';
      cur.classList.add('show');
    }

    function tap(el) {
      if (!el) return;
      el.classList.add('tap');
      setTimeout(function () { el.classList.remove('tap'); }, 180);
    }

    function go(n) {
      if (!Number.isInteger(n) || n < 0 || n >= 4) return;
      clear();
      if (!root.isConnected || !stepsEl.isConnected || !prog[n]) return;
      main = root.querySelector('.gma-main');
      side = root.querySelector('.gma-side');
      if (!main || !side) return;
      // Ha a bemutató belső elemei eltűntek két lépés között, állítsuk vissza őket.
      if (main.querySelectorAll('.gma-scr').length !== 4 || side.querySelectorAll('div').length < 3) render();
      var scr = main.querySelectorAll('.gma-scr');
      var s = scr[n];
      var sideItems = side.querySelectorAll('div');
      if (!s || !sideItems[2]) return;

      scr.forEach(function (e, i) { e.classList.toggle('on', i === n); });
      root.querySelectorAll('.gma-late').forEach(function (e) { e.classList.remove('show'); });
      root.querySelectorAll('.hi').forEach(function (e) { e.classList.remove('hi'); });
      sideItems.forEach(function (e, i) { e.classList.toggle('on', n < 3 ? i === 2 : i === 0); });
      stepsEl.querySelectorAll('button').forEach(function (e, i) { e.classList.toggle('on', i === n); });

      prog.forEach(function (e) { e.classList.remove('on'); });
      void prog[n].offsetWidth; // reflow, hogy a kitöltő-animáció elölről induljon
      prog[n].classList.add('on');

      s.querySelectorAll('[data-late]').forEach(function (e) {
        later(function () { e.classList.add('show'); }, +e.dataset.late);
      });

      var hi = s.querySelector('[data-hi]');
      if (n === 0) {
        later(function () { moveTo(sideItems[2].offsetParent ? sideItems[2] : hi); }, 150);
        later(function () { tap(sideItems[2]); }, 800);
        later(function () { moveTo(hi); }, 1100);
        if (hi) later(function () { hi.classList.add('hi'); tap(hi); }, 1750);
      } else if (n === 1) {
        var b = s.querySelector('.gma-btn');
        later(function () { moveTo(b); }, 150);
        later(function () { tap(b); }, 750);
        later(function () { moveTo(hi); }, 1250);
        if (hi) later(function () { hi.classList.add('hi'); tap(hi); }, 1900);
      } else {
        cur.classList.remove('show');
      }

      if (!reduce) auto = setTimeout(function () { go((n + 1) % 4); }, DUR);
    }

    root.querySelector('.gma-switch').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      pf = b.dataset.pf;
      if (pf === 'claude' || pf === 'chatgpt') measure('demo_' + pf);
      root.querySelectorAll('.gma-switch button').forEach(function (x) {
        x.setAttribute('aria-selected', x === b ? 'true' : 'false');
      });
      render();
      go(0);
    });

    stepsEl.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b && /^[0-3]$/.test(b.dataset.step)) {
        measure('demo_step_' + (+b.dataset.step + 1));
        go(+b.dataset.step);
      }
    });

    window.addEventListener('resize', function () { cur.classList.remove('show'); });

    render();
    go(0);
  }

  initForm();
  initConnect();
  initDepth();
  initAnimation();
})();
