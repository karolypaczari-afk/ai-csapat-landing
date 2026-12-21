// Magyar V5 — mérés, ajánlat és pénztári átadás.
(function () {
  "use strict";

  var EN = (document.documentElement.getAttribute("lang") || "hu").slice(0, 2).toLowerCase() === "en";
  function tr(hu, en) { return EN ? en : hu; }

  /* ---- Tracking (portolva a prod script.js-ből) ---- */
  // Mindkét nyelv árul előfizetést (2026-07-31 óta), de KÜLÖN pénztáron — és ez a
  // szétválasztás a vezérlő tervezési elv, nem kényelmi kérdés:
  //   HU → a tudástár WooCommerce/CartFlows pénztára, forintban (1992/1993);
  //   EN → a vip.genmarketer.eu saját EUR-os WooCommerce/CartFlows pénztára.
  // A két bolt külön WordPress/Woo környezet, ezért a termék-, variáció- és
  // pénznem-igazság nem keverhető közöttük.
  //
  // MINDKÉT nyelv 2026-08-27 óta KÉT ajánlatot visz: Standard/Planner és Pro/Autopilot,
  // mindkettő havi vagy 6 havi számlázással. Az EGYSZERI díjas csomag (HU „Skillpakk",
  // EN „Training") ekkor kivezetésre került — a Woo-termékek draftba mentek, és a
  // landolóról minden hivatkozása eltűnt.
  var CHECKOUT = EN ? {
    planner:   "https://vip.genmarketer.eu/checkout/?add-to-cart=45&variation_id=46&attribute_billing-period=Monthly",
    autopilot: "https://vip.genmarketer.eu/checkout/?add-to-cart=48&variation_id=49&attribute_billing-period=Monthly",
    premium: "https://vip.genmarketer.eu/checkout/?add-to-cart=614&variation_id=615&attribute_billing-period=Monthly&attribute_seats=1",
    autopilot_trial: "https://vip.genmarketer.eu/checkout/?add-to-cart=48&variation_id=625&attribute_billing-period=Monthly%2C+3-day+trial&attribute_seats=1"
  } : a2Checkout();
  /* ── A2 árazás (17/#3611 S8, docs/67 §3.1, §4.5, §4.10) ─────────────────────
   *
   * A magyar ág MINDEN ára, plafonja és termék-ID-je a generált `js/a2-pricing.js`-ből
   * (`window.GM_A2`) jön, ami a `_dev/pricing/ai-csapat-a2.json` SSOT-ból készül
   * (`node _dev/build-landing-a2.mjs --write`, kapu: `--check`). Itt kézzel írt ár nincs.
   *
   * Az éles fizetős ajánlatok a V3 pénztárra mennek. A termékazonosítók a
   * kosár és a mérés egyeztetéséhez megmaradnak a linkben.
   *
   * Az ár-képlet UGYANAZ, mint a `_dev/validate-a2-pricing.mjs` `price()`-é és a generátor
   * `quote()`-ja: alapdíj + max(0, fő − benne) × fő-ár + max(0, cég − benne) × cég-ár; 6 havi = 4×.
   * A `tests/a2-calculator.mjs` minden állásra a generátorral veti össze. */
  function a2Data() { return !EN && window.GM_A2 && window.GM_A2.tiers ? window.GM_A2 : null; }
  function a2Quote(k, fo, ceg, cycle) {
    var A = a2Data(), t = A.tiers[k];
    var s = Math.max(fo, t.minSeats), c = Math.max(ceg, t.includedCompanies);
    var xs = Math.max(0, s - t.includedSeats), xc = Math.max(0, c - t.includedCompanies);
    var monthly = t.base + xs * A.seatPrice + xc * A.companyPrice;
    return { key: k, seats: s, companies: c, xSeats: xs, xCompanies: xc, monthly: monthly, total: monthly * A.cycles[cycle].multiplier };
  }
  function a2PaidCheckout(A, tier, cycle, seats, companies, products, trial) {
    if (!A.paidCheckout) return "https://" + A.host + A.checkoutPath + "?products=" + products;
    var params = new URLSearchParams({ products: products, csomag: "a2_" + tier, ciklus: cycle, fo: seats, ceg: companies });
    if (trial) params.set("proba", "1");
    return A.paidCheckout + "?" + params;
  }
  function a2Link(k, fo, ceg, cycle) {
    var A = a2Data(), q = a2Quote(k, fo, ceg, cycle);
    var parts = [A.tiers[k].variations[cycle][q.seats] + ":1"];
    if (q.xCompanies > 0) parts.push(A.extra.variations[cycle] + ":" + q.xCompanies);
    return a2PaidCheckout(A, k, cycle, q.seats, q.companies, parts.join(","));
  }
  function a2TrialLink() {
    var A = a2Data(), trial = A.trial;
    return a2PaidCheckout(A, trial.tier, trial.cycle, trial.seats, trial.companies, trial.id + ":1", true);
  }
  function a2TrialOk(fo, ceg, cycle) { var tr = a2Data().trial; return fo <= tr.seats && ceg <= tr.companies && cycle === tr.cycle; }
  function a2Each(fn) { var A = a2Data(); if (A) A.order.forEach(function (k) { fn(k, A.tiers[k], A); }); return A; }
  function a2Checkout() {
    var out = {};
    var A = a2Each(function (k, t) { out[k] = a2Link(k, t.minSeats, t.includedCompanies, "havi"); });
    if (A) out[A.trial.tier + "_trial"] = a2TrialLink();
    return out;
  }
  function a2Prices() {
    var out = {};
    var A = a2Each(function (k, t) { out[k] = t.base; });
    if (A) out[A.trial.tier + "_trial"] = A.trial.fee;
    return out;
  }
  function a2ContentIds() {
    var out = {};
    var A = a2Each(function (k, t) { out[k] = String(t.variations.havi[t.minSeats]); });
    if (A) out[A.trial.tier + "_trial"] = String(A.trial.id);
    return out;
  }
  function a2Values() {
    var out = {};
    var A = a2Each(function (k, t) {
      Object.keys(t.variations).forEach(function (c) {
        Object.keys(t.variations[c]).forEach(function (s) { out[t.variations[c][s]] = t.prices[c][s]; });
      });
    });
    if (A) {
      Object.keys(A.extra.variations).forEach(function (c) { out[A.extra.variations[c]] = A.extra.prices[c]; });
      // A próba értéke az ELSŐ terhelés (990), nem a 3 nap utáni havidíj: a licit a mai pénzt kapja.
      out[A.trial.id] = A.trial.fee;
    }
    return out;
  }
  function a2IsExtra(id) {
    var A = a2Data();
    if (!A) return false;
    return Object.keys(A.extra.variations).some(function (c) { return String(A.extra.variations[c]) === String(id); });
  }
  /* A `/checkout-link/` `products` paraméterének sorai: [{ id, qty }]. Nincs ilyen param → null
   * (az EN ág és minden régi link útja így bájtra a régi marad). */
  function a2Lines(el) {
    try {
      var href = el && el.getAttribute && el.getAttribute("href");
      if (!href) return null;
      var p = new URL(href, location.href).searchParams.get("products");
      if (!p) return null;
      var lines = p.split(",").map(function (pair) {
        var x = pair.split(":");
        return { id: String(x[0] || "").trim(), qty: parseInt(x[1] == null ? "1" : x[1], 10) || 0 };
      }).filter(function (l) { return l.id && l.qty > 0; });
      return lines.length ? lines : null;
    } catch (e) { return null; }
  }
  var GA4_ID = "G-1EV18K1256";
  var ADS_ADD_TO_CART_SEND_TO = "AW-18242534961/ygdLCJ_J6sccELH82_pD";
  var PRICE = EN ? { planner: 29, autopilot: 59, premium: 119, autopilot_trial: 3 } : a2Prices();
  var CURRENCY = EN ? "EUR" : "HUF";
  /* ── KI A TULAJDONOSA A TÖLCSÉR-ESEMÉNYNEK: a landoló vagy a pénztár? ─────────
   *
   * Mindkét nyelv pénztára WooCommerce + PixelYourSite Pro, és a pénztár MAGA is
   * tüzeli a kosár- és pénztár-eseményt. Ha a landoló is tüzelné, a platform KÉT
   * eseményt látna egyetlen vevői szándékra — és a dedup elvileg sem foghatna, mert
   * az `event_id`-ket más rendszer generálja.
   *
   * ☠️ DE EZT PLATFORMONKÉNT KELL ELDÖNTENI, NEM EGYBEN. 2026-08-07-én élőben mérve
   * a `wp_pys_options` visszaolvasásával: a tudástár PYS-e a Metát (browser + CAPI)
   * ÉS a GA4-et küldi — a **`pys_google_ads`** blokkjában viszont a `conversion_id`
   * és a `conversion_label` ÜRES, és egyetlen `AW-` azonosító sincs benne. Vagyis a
   * Google Ads add-to-cart konverziónak a landoló az EGYETLEN forrása. Egy közös
   * boolean tehát a duplikációval együtt a teljes Ads-mérést is kikapcsolta volna.
   *
   * A `meta`/`ga4` a pénztáré (ott browser+szerver párban, közös dedup-kulccsal megy,
   * tehát ERŐSEBB jel), az `ads` a landolóé, amíg a pénztár nem küldi.
   * A tábla mellé gépi kapu áll: `tests/funnel-ownership.mjs`. */
  var DOWNSTREAM_OWNS = EN
    ? { meta: true, ga4: true, ads: true }
    : { meta: true, ga4: true, ads: false };
  // Csomagcímke és GA4 `item_id`. Az `item_id` szándékosan UGYANAZ, mint az
  // aicsapat.genmarketer.hu előfizetéses landolón (`ai-csapatod-elofizetes-<pkg>`):
  // ugyanaz a Woo-termék (1992/1993), tehát a termék-szintű riport ne hasadjon
  // ketté landolónként. A két landoló szétválasztása a `content_group` /
  // `source` dimenzión megy — ez a bevált minta, nem az item_id csonkítása.
  //
  // Az EN `item_id` szándékosan KÜLÖN marad a magyartól (`-en-` taggel): más a
  // Woo-termék (2197/2198 vs. 1992/1993), más a pénznem és más a fizetési út,
  // tehát egy közös azonosító két különböző terméket olvasztana egy sorba.
  var PKG = EN ? {
    planner:   { label: "Planner subscription",   itemId: "ai-csapatod-en-elofizetes-planner" },
    autopilot: { label: "Pro subscription", itemId: "ai-csapatod-en-elofizetes-autopilot" },
    premium: { label: "Premium subscription", itemId: "ai-csapatod-en-elofizetes-premium" },
    autopilot_trial: { label: "Pro 3-day trial", itemId: "ai-csapatod-en-elofizetes-autopilot-trial" }
  } : {
    // A2 (17/#3611 S8, docs/67 §4.10): új `item_id`-k, hogy az A2 sorai ne olvadjanak a régi
    // Standard/Pro/Prémium sorokba. A fő-szám a variáció (a Meta `content_ids`-ben látszik),
    // az Extra cég külön tétel (`A2_EXTRA_ITEM`), valós darabszámmal.
    pro: { label: "Pro előfizetés", itemId: "ai-csapatod-a2-pro" },
    premium: { label: "Prémium előfizetés", itemId: "ai-csapatod-a2-premium" },
    team: { label: "Team előfizetés", itemId: "ai-csapatod-a2-team" },
    // KÜLÖN `item_id`: a próba más árú és más ajánlat, mint a teljes árú Pro — egy
    // közös azonosító a 990-et és a 19 990-et egyetlen sorba olvasztaná, és a
    // „próba → fizető" arány, a valódi KPI, mérhetetlenné válna.
    pro_trial: { label: "Pro előfizetés – 3 napos próba", itemId: "ai-csapatod-a2-pro-proba" }
  };
  var PKG_DEFAULT = EN ? "planner" : "pro";
  var A2_EXTRA_ITEM = { label: "Extra cég", itemId: "ai-csapatod-a2-extra-ceg" };
  var ATTR_COOKIE = "gm_ads_attrib";
  var META_EXT_COOKIE = "gm_meta_ext_id";
  var ATTR_KEYS = ["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id", "utm_source_platform", "utm_creative_format", "utm_marketing_tactic"];
  var ATTR_VALUE_MAX = 512;
  var INTERNAL_ROOT_DOMAINS = ["genmarketer.hu", "genmarketer.eu"];
  var ORGANIC_REFERRERS = [
    { test: /(^|\.)google\./, source: "google" },
    { test: /(^|\.)bing\.com$/, source: "bing" },
    { test: /(^|\.)search\.yahoo\.com$/, source: "yahoo" },
    { test: /(^|\.)duckduckgo\.com$/, source: "duckduckgo" },
    { test: /(^|\.)ecosia\.org$/, source: "ecosia" }
  ];
  function isLocal() { return location.hostname === "localhost" || location.hostname === "127.0.0.1"; }
  // A süti-scope-ot a REGISZTRÁLHATÓ domainre kell emelni, különben a landolón írt
  // `_fbc` / `_fbp` / `gm_meta_ext_id` host-only marad, és a pénztár-aldomain NEM látja.
  // A `.eu`-n ez élesben azt jelentette, hogy a hirdetés-kattintás `fbclid`-je a
  // landolón rekedt, és a `vip.genmarketer.eu`-n történő vásárlás elvesztette a
  // kattintás-attribúciót — miközben az oldal hibátlanul működött (néma hiba).
  // A `.hu` ág szándékosan bájtra változatlan: a magyar út stabil, nem nyúlunk hozzá.
  function cookieDomain() {
    if (/\.genmarketer\.hu$/i.test(location.hostname)) return ";domain=.genmarketer.hu";
    if (/(^|\.)genmarketer\.eu$/i.test(location.hostname)) return ";domain=.genmarketer.eu";
    return "";
  }
  function secureFlag() { return location.protocol === "https:" ? ";Secure" : ""; }
  function readCookie(name) {
    var m = document.cookie.match(new RegExp("(?:^|; )" + name.replace(/[.$?*|{}()[\]\\/+^]/g, "\\$&") + "=([^;]*)"));
    try { return m ? decodeURIComponent(m[1]) : ""; } catch (e) { return ""; }
  }
  function writeCookie(name, value, days) {
    var maxAge = days === 0 ? 0 : Math.max(1, days || 90) * 86400;
    document.cookie = name + "=" + encodeURIComponent(value) + ";path=/;max-age=" + maxAge + ";SameSite=Lax" + cookieDomain() + secureFlag();
  }
  function uid() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + "-" + Math.random().toString(36).slice(2);
  }
  /* ☠️ 2026-08-08 — a `creation_time` MÁSODPERCBEN ment, a Meta MILLISZEKUNDUMOT ír elő.
   *
   * A specifikáció: `fb.<subdomain_index>.<creation_time>.<fbclid>`, ahol a creation_time
   * „the UNIX time since epoch **in milliseconds**" — a doksi példája 13 jegyű
   * (`fb.1.1554763741205.…`). A kódunk `Math.floor(Date.now()/1000)`-rel 10 jegyűt írt.
   *
   * Miért nem kozmetika: a Meta a `_fbc`-ből olvassa ki a kattintás IDEJÉT az attribúciós
   * ablakhoz. Egy másodperc-alapú bélyeg ezredére kisebb, azaz 1970 közelére esik —
   * vagyis pont az a mező romlik el, ami a kattintást a konverzióhoz kötné. Ez a 2026-08-08-i
   * audit fő leletének (a Meta 7 rendelésből 1-et attribuált) egyik valószínű társ-oka.
   *
   * A tesztek VAKON voltak rá: a `tests/meta-pixel.mjs` csak az `^fb\.1\.` prefixet és az
   * fbclid meglétét nézte, a bélyeg nagyságrendjét soha — ugyanaz a minta, mint
   * [[reference_landing_test_asserted_the_tracking_defect]]. A javítással együtt megy a kapu.
   *
   * A ROMLOTT sütit migráljuk: a doksi szerint a `_fbc`-t csak akkor szabad újraírni, ha
   * nincs cookie VAGY az URL fbclid-je eltér a tároltól — de egy hibás formátumú bélyeg
   * rosszabb, mint egy reset, ezért azt is javítjuk. Jól formált sütit nem bántunk. */
  var FB_COOKIE_RE = /^fb\.\d+\.(\d+)\.(.+)$/;
  function fbCookieMalformed(value) {
    var m = FB_COOKIE_RE.exec(String(value || ""));
    return !m || String(m[1]).length !== 13;
  }
  function fbCookieClickId(value) {
    var m = FB_COOKIE_RE.exec(String(value || ""));
    return m ? m[2] : "";
  }
  function repairLegacyFbc(value) {
    var m = /^fb\.(\d+)\.(\d{10})\.(.+)$/.exec(String(value || ""));
    return m ? "fb." + m[1] + "." + (Number(m[2]) * 1000) + "." + m[3] : "";
  }
  // Károly, 2026-12-21 (17/#4783): a mérési azonosítók és a forrásadatok minden választási
  // állapotban megmaradnak. A választás a Google felé küldött hozzájárulási jelzést vezérli.
  function trackingStorageAllowed() { return true; }
  // A hirdetési választás elutasítása után a címke újratölti az oldalt; a várakozás ehhez igazodik.
  function adChoiceGranted() {
    if (EN || location.origin !== 'https://ai-csapat.genmarketer.hu') return true;
    try {
      var choice = JSON.parse(localStorage.getItem('gm_checkout_privacy'));
      return !!choice && typeof choice.analytics === 'boolean' && choice.ads === true;
    } catch (_) { return false; }
  }
  function ensureMetaCookies() {
    if (!trackingStorageAllowed()) return {};
    var now = Date.now(), qs = new URLSearchParams(location.search); // MILLISZEKUNDUM
    // A HU pénztár PixelYourSite vendégazonosítójával közös identitás.
    // A meglévő pbid az elsődleges; az EN pénztár külön release-felület.
    var externalId = (!EN && readCookie("pbid")) || readCookie(META_EXT_COOKIE);
    if (!externalId) {
      externalId = "gm_" + uid();
    }
    if (readCookie(META_EXT_COOKIE) !== externalId) writeCookie(META_EXT_COOKIE, externalId, 390);
    if (!EN && !readCookie("pbid")) writeCookie("pbid", externalId, 390);
    var fbp = readCookie("_fbp");
    if (!fbp) {
      fbp = "fb.1." + now + "." + Math.floor(Math.random() * 10000000000);
      writeCookie("_fbp", fbp, 390);
    } else if (fbCookieMalformed(fbp)) {
      // A véletlen utótagot MEGTARTJUK — csak a hibás bélyeget javítjuk, hogy a
      // böngésző-azonosító a lehető legkevesebbet mozduljon.
      fbp = "fb.1." + now + "." + (fbCookieClickId(fbp) || Math.floor(Math.random() * 10000000000));
      writeCookie("_fbp", fbp, 390);
    }
    var fbc = readCookie("_fbc"), fbclid = qs.get("fbclid");
    // Doksi: csak akkor írjuk, ha nincs süti, VAGY az URL fbclid-je eltér a tároltól.
    // Plusz: a romlott (másodperc-alapú) bélyeget akkor is javítjuk, ha nincs új fbclid.
    if (fbclid && (!fbc || fbCookieClickId(fbc) !== fbclid || fbCookieMalformed(fbc))) {
      fbc = fbCookieClickId(fbc) === fbclid && repairLegacyFbc(fbc) || "fb.1." + now + "." + fbclid;
      writeCookie("_fbc", fbc, 90);
    } else if (fbc && fbCookieMalformed(fbc)) {
      fbc = repairLegacyFbc(fbc);
      writeCookie("_fbc", fbc, fbc ? 90 : 0);
    }
    return { fbp: fbp, fbc: fbc, externalId: externalId };
  }
  function eventId(name, pkg) {
    return ["gm", name, pkg || "unknown", Date.now(), Math.random().toString(36).slice(2, 10)].join("-");
  }
  // A Meta `content_ids` SZÁNDÉKOSAN eltér a GA4 `item_id`-tól.
  //
  // 2026-08-07, élesben mérve: a tudástár pénztárán a PixelYourSite a Woo VARIÁCIÓ-ID-t
  // küldi (`content_ids: ["2342"]`), a landoló viszont a saját slugját
  // (`ai-csapatod-elofizetes-planner`). Ugyanaz a vevő, ugyanaz a termék — a Metának
  // KÉT KÜLÖNBÖZŐ termék. Ezért sem a tartalom-alapú közönség, sem a dinamikus hirdetés
  // nem tud a landoló jeléről a pénztár jelére illeszkedni.
  //
  // A GA4 `item_id`-hoz NEM nyúlunk: az a riport-folytonosságot hordozza (a 872 sora
  // hetek óta `ai-csapatod-basic`), és egy csere két sorra hasítaná ugyanazt a terméket.
  // A kettő két külön rendszer kulcsa — a Metáé a Woo-ID, a GA4-é a beszédes slug.
  var META_CONTENT_ID = EN
    ? { planner: "46", autopilot: "49", premium: "615", autopilot_trial: "625" }
    : a2ContentIds();
  // A GOMBON ÁLLÓ href az igazság, nem a konstans: a ciklusváltó átírja (havi 2342 →
  // éves 2343), és a kosárba is az kerül — ugyanaz az elv, mint a `checkoutTarget`-nél.
  // A konstans csak ott kell, ahol nincs pénztár-href (anchor-CTA, `ViewContent`);
  // ilyenkor a HAVI variáció a helyes alapértelmezés, mert a markup is azt viseli.
  /* ☠️ A KONVERZIÓS ÉRTÉK a VARIÁCIÓ-ból jön, nem a csomag fix havidíjából.
   *
   * 2026-08-27-ig a `track()` a `PRICE[pkg]`-t küldte — vagyis MINDIG a havi árat,
   * akkor is, ha a vevő 6 havit vagy több férőhelyet tett a kosárba. Mérve: egy
   * Pro / 6 havi / 5 fős vásárlás 19 990-et jelentett 191 800 helyett — 9,6-szeres
   * ALULMÉRÉS. Ez nem kozmetika: a Meta és a Google EZEN az értéken licitál, tehát
   * az alulmért érték rosszabb ajánlatot és torz ROAS-t okoz.
   *
   * A kulcs a variáció-ID, mert az a CTA élő `href`-jében amúgy is ott van — a
   * `metaContentId` már ma is onnan olvassa a `content_id`-t. Egy forrás, egy kulcs.
   *
   * NEM a látható árszövegből számolunk: a „Ft/6 hó" egység maga is tartalmaz
   * számjegyet, és a nyers számjegy-szűrés pont ezen bukott el ma egy kapuban.
   *
   * Gépi kapu: tests/tracking-value.mjs — a markupban deklarált variáció↔ár párokat
   * veti össze ezzel a térképpel, fail-closed. Ha egy ár változik és ez nem, PIROS. */
  var VALUE_BY_VARIATION = EN ? { "46": 29, "47": 116, "49": 59, "50": 236, "337": 44, "338": 176, "339": 55, "340": 220, "341": 64, "342": 256, "343": 69, "344": 276, "345": 89, "346": 356, "347": 111, "348": 444, "349": 129, "350": 516, "351": 139, "352": 556, "615": 119, "616": 476, "617": 179, "618": 716, "619": 227, "620": 908, "621": 263, "622": 1052, "623": 287, "624": 1148, "625": 3 }
                              /* A2 (17/#3611 S8): a magyar ág minden variáció-ára a generált `js/a2-pricing.js`-ből jön
                                 (`window.GM_A2`, forrás: `_dev/pricing/ai-csapat-a2.json`). A régi 2342…7629 térkép az
                                 A2 előtti CartFlows-variációké volt; a git-történetben visszakereshető. */
                              : a2Values();
  function offerValue(pkg, el) {
    // A2: a `/checkout-link/` minden sora darabszámmal (docs/67 §4.10 1.). Ha akár egy
    // sor ára ismeretlen, NEM adunk részösszeget: a tartalék a csomag alapdíja.
    var lines = a2Lines(el);
    if (lines) {
      var sum = 0, known = true;
      lines.forEach(function (l) { var v = VALUE_BY_VARIATION[l.id]; if (v == null) known = false; else sum += v * l.qty; });
      if (known && sum > 0) return sum;
    }
    try {
      var href = el && el.getAttribute && el.getAttribute("href");
      if (href) {
        var q = new URL(href, location.href).searchParams;
        var v = q.get("wcf-add-to-cart") || q.get("variation_id") || q.get("add-to-cart");
        if (v && VALUE_BY_VARIATION[v] != null) return VALUE_BY_VARIATION[v];
      }
    } catch (e) {}
    // Tartalék: a csomag havi ára. Rosszabb, mint a pontos érték, de nulla
    // sosem lehet — egy 0 értékű konverzió a licitnek azt mondaná, hogy semmit sem ér.
    return PRICE[pkg] || 0;
  }
  /* ☠️ 2026-09-11 — EZ A FÜGGVÉNY VAK VOLT A MAGYAR PÉNZTÁR-LINKRE.
   *
   * A 2026-08-08-i CartFlows-javítás óta MINDEN magyar CTA a natív
   * `?wcf-add-to-cart=<variáció>` formát viseli — a régi `variation_id` /
   * `add-to-cart` paraméter egyetlen magyar hrefen sincs többé. A `offerValue`
   * testvérfüggvényt akkor átvezették rá, EZT nem: azóta minden magyar hívás a
   * `try` ágon átesett, és a bedrótozott HAVI alapértelmezésre bukott vissza.
   *
   * Némán rossz, nem hibás: a havi nézetben a fallback VÉLETLENÜL a helyes ID-t
   * adja (2342/2344), ezért a kapuk zöldek maradtak. A ciklus- vagy létszámváltó
   * után viszont a `ViewContent` továbbra is a havi 1 fős variációt hirdeti, míg
   * a pénztár PYS-e a ténylegesen kosárba tett variációt küldi (élőben mérve:
   * `InitiateCheckout content_ids:["5809"]` a 990 Ft-os próbán) — vagyis a Meta
   * a tölcsér két fokán KÉT KÜLÖNBÖZŐ terméket lát, és sem a katalógus, sem a
   * tartalom-alapú közönség nem tud a landoló jeléről a pénztár jelére illeszkedni.
   *
   * A paraméter-sorrend ugyanaz, mint az `offerValue`-ban — egy forrás, egy kulcs. */
  function metaContentId(pkg, el) {
    var lines = a2Lines(el);
    if (lines) return String(lines[0].id);
    try {
      var href = el && el.getAttribute && el.getAttribute("href");
      if (href) {
        var q = new URL(href, location.href).searchParams;
        var v = q.get("wcf-add-to-cart") || q.get("variation_id") || q.get("add-to-cart");
        if (v) return String(v);
      }
    } catch (e) {}
    return META_CONTENT_ID[pkg] || META_CONTENT_ID[PKG_DEFAULT];
  }
  function metaPayload(item, value, metaCookies, contentId, lines) {
    var cid = contentId || item.item_id;
    var contents = lines
      ? lines.map(function (l) { return { id: l.id, quantity: l.qty, item_price: VALUE_BY_VARIATION[l.id] }; })
      : [{ id: cid, quantity: 1, item_price: value }];
    return {
      content_name: item.item_name,
      content_category: item.item_category,
      content_ids: lines ? lines.map(function (l) { return l.id; }) : [cid],
      content_type: "product",
      contents: contents,
      num_items: lines ? lines.reduce(function (n, l) { return n + l.qty; }, 0) : 1,
      value: value,
      currency: CURRENCY,
      action_source: "website",
      event_source_url: location.href,
      language: (document.documentElement.lang || "hu").slice(0, 2).toLowerCase(),
      external_id: metaCookies.externalId || undefined,
      fbp: metaCookies.fbp || undefined,
      fbc: metaCookies.fbc || undefined
    };
  }
  function cleanStoredAttribution(value) {
    var out = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return out;
    ATTR_KEYS.concat(["first_seen", "last_seen", "landing_page", "referrer", "gm_source_original", "gm_attrib_normalized"]).forEach(function (key) {
      if (typeof value[key] === "string") out[key] = cleanAttributionValue(value[key]);
    });
    return out;
  }
  function readStoredAttribution() {
    if (!trackingStorageAllowed()) return {};
    var raw = readCookie(ATTR_COOKIE);
    if (!raw && window.localStorage) {
      try { raw = localStorage.getItem(ATTR_COOKIE) || ""; } catch (e) {}
    }
    if (!raw) return {};
    try { return cleanStoredAttribution(JSON.parse(raw)); } catch (e) { return {}; }
  }
  function writeStoredAttribution(value) {
    if (!trackingStorageAllowed()) return;
    var json = JSON.stringify(cleanStoredAttribution(value));
    writeCookie(ATTR_COOKIE, json, 90);
    if (window.localStorage) {
      try { localStorage.setItem(ATTR_COOKIE, json); } catch (e) {}
    }
  }
  function cleanAttributionValue(value) {
    return String(value || "").trim().slice(0, ATTR_VALUE_MAX);
  }
  function isInternalHostname(hostname) {
    var host = String(hostname || "").toLowerCase().replace(/^www\./, "");
    return INTERNAL_ROOT_DOMAINS.some(function (root) {
      return host === root || host.slice(-(root.length + 1)) === "." + root;
    });
  }
  // A referrerből kizárólag a hostot tartjuk meg: útvonal, query és fragment nem
  // kerül sem sütibe, sem checkout-URL-be. A saját root domainek belső navigációk,
  // ezért sosem válhatnak megszerzési forrássá.
  function attributionFromReferrer(referrer) {
    try {
      var parsed = new URL(referrer);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return {};
      var host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      if (!host || isInternalHostname(host)) return {};
      for (var i = 0; i < ORGANIC_REFERRERS.length; i += 1) {
        if (ORGANIC_REFERRERS[i].test.test(host)) {
          return { utm_source: ORGANIC_REFERRERS[i].source, utm_medium: "organic", gm_attrib_inferred: "referrer_host" };
        }
      }
      return { utm_source: cleanAttributionValue(host), utm_medium: "referral", gm_attrib_inferred: "referrer_host" };
    } catch (e) { return {}; }
  }
  // First-party order context across internal V5 pages and noreferrer links.
  // Never save the full query, external path or browser identifiers here.
  var orderKeys = ["dclid", "gad_source", "gad_campaignid", "ttclid", "li_fat_id", "twclid", "epik", "sccid", "yclid"];
  function orderCampaign(query) {
    var campaign = {};
    ATTR_KEYS.concat(orderKeys).forEach(function (key) {
      var value = cleanAttributionValue(query.get(key));
      if (!value) return;
      if (key.indexOf("utm_") === 0) campaign[key] = value.slice(0, 300);
    });
    var clicks = Object.assign({}, CLICK_ID_SOURCE, {
      dclid: {utm_source:"google", utm_medium:"display"}, ttclid: {utm_source:"tiktok", utm_medium:"paid_social"},
      li_fat_id: {utm_source:"linkedin", utm_medium:"paid_social"}, twclid: {utm_source:"x", utm_medium:"paid_social"},
      epik: {utm_source:"pinterest", utm_medium:"paid_social"}, sccid: {utm_source:"snapchat", utm_medium:"paid_social"},
      yclid: {utm_source:"yandex", utm_medium:"cpc"},
      gad_source: {utm_source:"google", utm_medium:"cpc"}, gad_campaignid: {utm_source:"google", utm_medium:"cpc"}
    });
    var click = Object.keys(clicks).find(function (key) { return /^[A-Za-z0-9._~-]{1,300}$/.test(query.get(key) || ""); });
    if (click) {
      if (!campaign.utm_source || SELF_DESCRIBING_SOURCE.test(campaign.utm_source)) campaign.utm_source = clicks[click].utm_source;
      if (!campaign.utm_medium) campaign.utm_medium = clicks[click].utm_medium;
    }
    return campaign;
  }
  function captureV5Entry() {
    try {
      if (EN || location.origin !== "https://ai-csapat.genmarketer.hu") return;
      var query = new URLSearchParams(location.search);
      var entry = { at: Date.now(), path: location.pathname, campaign: {} };
      var tagged = ATTR_KEYS.concat(orderKeys).some(function (key) { return !!query.get(key); });
      entry.campaign = orderCampaign(query);
      var inferred = attributionFromReferrer(document.referrer);
      if (inferred.utm_source) {
        entry.ref = new URL(document.referrer).origin + "/";
        if (!tagged) {
          entry.campaign.utm_source = inferred.utm_source;
          entry.campaign.utm_medium = inferred.utm_medium;
        }
      }
      var previous = JSON.parse(sessionStorage.getItem("gm_v5_entry"));
      if (!entry.ref && previous && entry.at >= previous.at && entry.at - previous.at < 1800000 &&
          ((document.referrer && new URL(document.referrer).origin === location.origin) ||
            performance.getEntriesByType("navigation")[0]?.type === "reload") &&
          (!tagged || JSON.stringify(previous.campaign) === JSON.stringify(entry.campaign))) return;
      sessionStorage.setItem("gm_v5_entry", JSON.stringify(entry));
    } catch (ignore) { /* Link parameters still work without storage. */ }
  }
  function ensureAdAttribution() {
    var qs = new URLSearchParams(location.search), current = readStoredAttribution(), incoming = {}, hasClickId = false;
    ATTR_KEYS.forEach(function (k) {
      var v = cleanAttributionValue(qs.get(k));
      if (v) {
        incoming[k] = v;
        if (/^(gclid|gbraid|wbraid|fbclid|msclkid)$/.test(k)) hasClickId = true;
      }
    });
    var out = Object.assign({}, current);
    if (Object.keys(incoming).length) {
      // Új, név szerint megadott forrás vagy paid click új last-click. A régi
      // medium/campaign nem keveredhet az új source mellé; részparaméter csak a
      // már élő attributiont egészítheti ki.
      out = (hasClickId || incoming.utm_source) ? Object.assign({}, incoming) : Object.assign({}, current, incoming);
      // Ne indítsuk újra a forrást azonos kampány belső navigációjakor.
      var same = ATTR_KEYS.every(function (k) { return current[k] === out[k]; });
      out.first_seen = (same && current.first_seen) || out.first_seen || new Date().toISOString();
      out.last_seen = new Date().toISOString();
      var ref = "";
      try { if (document.referrer) ref = new URL(document.referrer).hostname.toLowerCase(); } catch (_) {}
      var internal = same && ref === location.hostname;
      out.landing_page = (internal && current.landing_page) || location.pathname;
      out.referrer = internal ? current.referrer || "" : ref;
      writeStoredAttribution(out);
    } else {
      var inferred = attributionFromReferrer(document.referrer);
      if (inferred.utm_source) {
        out = Object.assign({}, inferred, {
          first_seen: out.first_seen || new Date().toISOString(),
          last_seen: new Date().toISOString(),
          landing_page: location.pathname,
          referrer: inferred.utm_source
        });
        writeStoredAttribution(out);
      }
    }
    ["gclid", "gbraid", "wbraid", "msclkid"].forEach(function (k) {
      if (out[k] && trackingStorageAllowed()) writeCookie("gm_" + k, out[k], 90);
    });
    return normalizeAttribution(out);
  }
  // Attribúció-helyreállítás a landolásnál.
  //
  // Mérési előzmény (2026-07-27 lifetime audit): a tudástár-checkouton 308 session
  // `ai-csapat-landing / (not set)` forrással landolt, és ezek vitték a GA4 vásárlások
  // 40%-át (230 967 Ft) — vagyis a legértékesebb konverziók csatorna nélkül maradtak.
  //
  // Két külön ok van, és mindkettőt itt lehet a leghamarabb elkapni:
  //   1. Kattintásazonosító (fbclid) érkezik UTM nélkül → nincs mit továbbadni a
  //      checkoutra, ezért a medium `(not set)` lesz.
  //   2. A `utm_source` a **célt** nevezi meg (a landing saját címkéjét), nem a
  //      forgalom forrását. A GA4 Paid Social szabálya felismert social forrásra
  //      illeszkedik, ezért az ilyen session Paid Other csoportba esik.
  //
  // Ez a függvény csak akkor pótol, ha az érték hiányzik vagy önmagát nevezi meg —
  // valódi, kézzel címkézett kampány-UTM-et soha nem ír felül.
  var CLICK_ID_SOURCE = {
    fbclid: { utm_source: "meta", utm_medium: "paid_social" },
    gclid: { utm_source: "google", utm_medium: "cpc" },
    gbraid: { utm_source: "google", utm_medium: "cpc" },
    wbraid: { utm_source: "google", utm_medium: "cpc" },
    msclkid: { utm_source: "bing", utm_medium: "cpc" }
  };
  // A landing saját címkéi: ezek célt jelölnek, nem forrást, ezért felülírhatók.
  var SELF_DESCRIBING_SOURCE = /^(ai-csapat-landing|ai-csapat|landing|genmarketer(\.hu)?)$/i;
  function normalizeAttribution(attrib) {
    var out = Object.assign({}, attrib || {});
    var derived = null;
    for (var key in CLICK_ID_SOURCE) {
      if (Object.prototype.hasOwnProperty.call(CLICK_ID_SOURCE, key) && out[key]) { derived = CLICK_ID_SOURCE[key]; break; }
    }
    if (!derived) return out;
    var changed = false;
    if (!out.utm_source || SELF_DESCRIBING_SOURCE.test(String(out.utm_source))) {
      // A felülírt eredetit megőrizzük, hogy a riportban visszakereshető maradjon.
      if (out.utm_source && !out.gm_source_original) out.gm_source_original = out.utm_source;
      out.utm_source = derived.utm_source;
      changed = true;
    }
    if (!out.utm_medium) { out.utm_medium = derived.utm_medium; changed = true; }
    if (changed) {
      out.gm_attrib_normalized = "1";
      writeStoredAttribution(out);
    }
    return out;
  }
  function trackGtm(channel, name, payload, eventID) {
    var tracking = !EN && window.gmAicsManagedTracking;
    if (!tracking || !tracking.sendEvent) return false;
    tracking.sendEvent(channel, name, payload, eventID);
    return true;
  }
  function measuredAttribution() {
    var data = ensureAdAttribution();
    // A rendelési mezők átadhatók a pénztárnak. Mérési paraméterként csak engedélyezett azonosító mehet.
    if (!trackingStorageAllowed()) {
      ["gclid","gbraid","wbraid","fbclid","msclkid"].forEach(function (key) { delete data[key]; });
    }
    return data;
  }
  function trackInteraction(event, payload) {
    if (window.gmCountHuEvent) window.gmCountHuEvent(event);
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(Object.assign({ event: event }, payload));
      if (!trackGtm("ga4", event, payload)) {
        var tracking = !EN && window.gmAicsManagedTracking;
        if (tracking && tracking.pendingEvents) tracking.pendingEvents.push(["ga4", event, payload]);
      }
    } catch (e) {}
  }
  function track(pkg, ctaId, isCheckout, el, afterGa4) {
    if (window.gmCountHuEvent) window.gmCountHuEvent(isCheckout ? 'checkout_click' : 'offer_click');
    if (pkg === "pro_trial" && typeof window.gmTrialMetaAdsAllowed === "function" && window.gmTrialMetaAdsAllowed()) {
      var trialClicks = [];
      // 17/#4558 (Károly, 2026-12-07): a fejléc, a hero, a ragadós sáv és a modal gombja EGYBŐL a
      // pénztárba visz, tehát ezek is a pénztár-jelet (`gm_trial_checkout_click`) kapják. A fejléc és a
      // hero a régi `gm_trial_pricing_click`-et is TOVÁBB küldi, hogy a meglévő Meta-sor (egyedi
      // konverzió, közönség) ne szakadjon meg; az „Árak” menüpont ugyanezt viszi (`wireHeaderNav`).
      if (ctaId === "header" || ctaId === "hero") trialClicks.push("gm_trial_pricing_click");
      var directTrial = ["work", "final", "pricing-pro", "pricing-table-pro", "header", "hero", "sticky", "modal"];
      if (isCheckout && directTrial.indexOf(ctaId) >= 0) trialClicks.push("gm_trial_checkout_click");
      trialClicks.forEach(function (trialClick) {
        try {
          var trialPayload = { cta_type: ctaId };
          if (!trackGtm("metaTrial", trialClick, trialPayload) && typeof window.fbq === "function") {
            window.fbq("trackSingleCustom", "1866401038098751", trialClick, trialPayload);
          }
        } catch (e) {}
      });
    }
    var meta = PKG[pkg] || PKG[PKG_DEFAULT];
    var value = offerValue(pkg, el), label = meta.label;
    var itemId = meta.itemId, cartEid = eventId("add_to_cart", pkg), eid = eventId("initiate_checkout", pkg);
    var contentId = metaContentId(pkg, el);
    var metaCookies = ensureMetaCookies();
    var adAttrib = measuredAttribution();
    // A landoló saját forrás-címkéje custom dimensionként megy — hogy a lead- és
    // vásárlásforrás eseményszinten is bontható legyen (2026-07-27 audit: 62 érintett
    // form/purchase esemény volt forrás nélkül).
    //
    // ☠️ 2026-08-08: a kulcs `source` volt, és ez FELÜLÍRTA a GA4 valódi forgalmi
    //    forrását. A `source`/`medium`/`campaign`/`term`/`content` a GA4-nek FOGLALT
    //    név (manual traffic source) — custom dimensionnek tilos. Mérve: a landoló
    //    munkameneteinek `sessionSource`-a 653-ban `ai-csapat-landing`, 4-ben `meta`,
    //    miközben a `utm_medium`/`campaign`/`content` helyesen átjött, és a kontroll
    //    host (genmarketer.hu, nincs rajta ilyen kulcs) normálisan attribuál.
    //    A prefix ezért nem stílus-kérdés: ez a védelem maga.
    var offer = new URL(el.href, location.href).searchParams;
    adAttrib = Object.assign({ gm_source: adAttrib.utm_source || "ai-csapat-landing",
      landing_page_id: window.gmV5Page?.(location.pathname), billing_cycle: offer.get("ciklus"),
      seats: Number(offer.get("fo")), companies: Number(offer.get("ceg")) }, adAttrib);
    var item = { item_id: itemId, item_name: "Az AI csapatod - " + label, item_brand: "GENmarketer", item_category: "AI marketing training", price: value, quantity: 1 };
    // A2: a `products` minden sora külön tétel, valós darabszámmal (az Extra cég saját
    // `item_id`-val). Régi/EN linkre `lines` null, és minden a régi egytételes alak marad.
    var lines = a2Lines(el);
    if (lines && lines.some(function (l) { return VALUE_BY_VARIATION[l.id] == null; })) lines = null;
    var items = lines ? lines.map(function (l) {
      if (a2IsExtra(l.id)) return { item_id: A2_EXTRA_ITEM.itemId, item_name: "Az AI csapatod - " + A2_EXTRA_ITEM.label, item_brand: "GENmarketer", item_category: "AI marketing training", item_variant: l.id, price: VALUE_BY_VARIATION[l.id], quantity: l.qty };
      return Object.assign({}, item, { item_variant: l.id, price: VALUE_BY_VARIATION[l.id], quantity: l.qty });
    }) : [item];
    var lineItems = lines ? { items: items } : {};
    if (isCheckout) {
      try { window.dataLayer = window.dataLayer || []; window.dataLayer.push(Object.assign({ event: "gm_add_to_cart", event_id: cartEid, cta_id: ctaId || null, package: pkg, item_id: itemId, item_name: item.item_name, value: value, currency: CURRENCY }, lineItems, adAttrib)); } catch (e) {}
      if (!DOWNSTREAM_OWNS.ga4) {
        try {
          var cartPayload = Object.assign({ event_id: cartEid, currency: CURRENCY, value: value, cta_type: ctaId || "checkout", items: items }, adAttrib);
          if (!trackGtm("ga4", "add_to_cart", cartPayload) && typeof window.gtag === "function") window.gtag("event", "add_to_cart", Object.assign({ send_to: GA4_ID }, cartPayload));
        } catch (e) {}
      }
      // A Google Ads konverzió KÜLÖN ágon dől el: a tudástár PYS-ében nincs Ads
      // conversion ID, tehát a magyar ágon ez az EGYETLEN forrás. Ha ezt a
      // Meta/GA4 kapcsolóval együtt némítanánk, a teljes Ads-mérés eltűnne.
      if (!DOWNSTREAM_OWNS.ads) {
        try {
          var adsPayload = Object.assign({ event_id: cartEid, currency: CURRENCY, value: value, cta_type: ctaId || "checkout" }, adAttrib);
          if (!trackGtm("ads", "conversion", adsPayload) && typeof window.gtag === "function") window.gtag("event", "conversion", Object.assign({ send_to: ADS_ADD_TO_CART_SEND_TO }, adsPayload));
        } catch (e) {}
      }
      if (!DOWNSTREAM_OWNS.meta) {
        try {
          var metaCart = metaPayload(item, value, metaCookies, contentId, lines);
          if (!trackGtm("meta", "AddToCart", metaCart, cartEid) && typeof window.fbq === "function") window.fbq("track", "AddToCart", metaCart, { eventID: cartEid });
        } catch (e) {}
      }
    }
    try { window.dataLayer = window.dataLayer || []; window.dataLayer.push(Object.assign({ event: "gm_cta_click", event_id: eid, cta_id: ctaId || null, package: pkg, item_id: itemId, item_name: item.item_name, value: value, currency: CURRENCY }, lineItems, adAttrib)); } catch (e) {}
    // ☠️ 2026-08-07, élesben mérve: a 18 CTA-ból 12 CSAK a `#arazas`-ra görget
    // (`hero`, `header`, `sticky`, `modal`, 8× `usecase-*`) — és mindegyik
    // `InitiateCheckout`-ot + `begin_checkout`-ot tüzelt. „Görgess az árakhoz" ≠
    // „megkezdtem a fizetést": a látogató el sem hagyta a landolót.
    //
    // Ez nem riport-szépséghiba. Az aktív adset `custom_event_type` értéke
    // `INITIATED_CHECKOUT` (10 000 Ft/nap), tehát a Meta PONTOSAN erre a jelre
    // optimalizált — és a jel nagyobb része görgetés volt. A számok, amikből ez
    // kiderült: Meta 08-01→08-07 `add_to_cart` 43 vs. `initiate_checkout` 105;
    // GA4 ugyanebben a szeletben `CartFlows_checkout` 111 vs. `begin_checkout` 445.
    //
    // A CRO-jel NEM vész el: a görgető CTA-k ugyanazt a `gm_cta_click` eseményt
    // kapják, amit az angol ág már használ — csak nem szabványos ecommerce néven,
    // tehát nem hígítja a tölcsér-riportot és nem tanítja félre az optimalizálót.
    //
    // 2026-08-07, második kör: a magyar ágon a PÉNZTÁR is tüzeli ugyanezt
    // (`woo_initiate_checkout` → Meta `InitiateCheckout` + GA4 `begin_checkout`,
    // saját PYS-GUID-dal), tehát a valódi pénztár-CTA is duplázott. Innentől a
    // pénztár az igazság-forrás, és a landoló MINDEN CTA-ra a `gm_cta_click`-et
    // küldi — a CRO-mérés így teljes marad, tölcsér-torzítás nélkül.
    //
    // 2026-12-07 (17/#4558, Károly): a `header`, `hero`, `sticky` és `modal` gomb már NEM görget,
    // hanem a Pro-próba pénztárába visz, tehát valódi pénztár-CTA: ugyanazt a pénztár-ágat kapja,
    // mint a csomagkártyák (gm_add_to_cart, Ads add_to_cart-konverzió, `checkout_click` számláló).
    // Az Ads-konverzió számának ugrása ettől a naptól a CTA-csere, nem a forgalom változása.
    if (isCheckout && !DOWNSTREAM_OWNS.ga4) {
      try {
        var checkoutPayload = Object.assign({ event_id: eid, currency: CURRENCY, value: value, cta_type: ctaId || "cta", items: items }, adAttrib);
        if (!trackGtm("ga4", "begin_checkout", checkoutPayload) && typeof window.gtag === "function") window.gtag("event", "begin_checkout", Object.assign({ send_to: GA4_ID }, checkoutPayload));
      } catch (e) {}
    } else {
      var ctaPayload = Object.assign({ event_id: eid, currency: CURRENCY, value: value, cta_type: ctaId || "cta", package: pkg }, adAttrib);
      if (afterGa4) ctaPayload.event_callback = afterGa4;
      var handledByGtm = trackGtm("ga4", "gm_cta_click", ctaPayload);
      if (!handledByGtm && !EN && typeof window.gmAicsGtmGa4Cta === "function") {
        try { handledByGtm = window.gmAicsGtmGa4Cta(ctaPayload) === true; } catch (e) {}
      }
      if (!handledByGtm) {
        try { if (typeof window.gtag === "function") window.gtag("event", "gm_cta_click", Object.assign({ send_to: GA4_ID }, ctaPayload)); } catch (e) {}
      }
    }
    if (isCheckout && !DOWNSTREAM_OWNS.meta) {
      try {
        var metaCheckout = metaPayload(item, value, metaCookies, contentId, lines);
        if (!trackGtm("meta", "InitiateCheckout", metaCheckout, eid) && typeof window.fbq === "function") window.fbq("track", "InitiateCheckout", metaCheckout, { eventID: eid });
      } catch (e) {}
    }
  }
  // A landoló URL marketing-paramjait átvisszük a tudástár-checkoutra, hogy a
  // vásárlás-session NE (direct)-ként attribútálódjon (cross-subdomain attribúció).
  function withAttribution(url) {
    try {
      var inq = new URLSearchParams(location.search);
      var out = new URL(url, location.href);
      var isV3 = out.origin === "https://ai-csapat.genmarketer.hu" && out.pathname.replace(/\/+$/, "") === "/penztar";
      // A new platform click must not inherit another campaign's stored UTMs.
      var orderClick = isV3 && orderKeys.some(function (key) {
        return /^[A-Za-z0-9._~-]{1,300}$/.test(inq.get(key) || "");
      });
      var adAttrib = orderClick ? orderCampaign(inq) : ensureAdAttribution();
      // A VIP CartFlows natív variation-linkje megőrzi a teljes query stringet.
      // A Woo szülő+variation formája előbb tiszta /checkout/ URL-re irányított,
      // és a redirect során a Woo/PYS forrásolvasó már (direct)/(none) értéket látott.
      // A magyar pénztár is ezt a natív formát használja; a VIP-en élőben mérve
      // ugyanígy a helyes terméket teszi kosárba, redirect nélkül.
      if (EN && out.hostname === "vip.genmarketer.eu" && out.pathname === "/checkout/" && out.searchParams.get("variation_id")) {
        var variationId = out.searchParams.get("variation_id");
        out.searchParams.delete("add-to-cart");
        out.searchParams.delete("variation_id");
        out.searchParams.delete("attribute_billing-period");
        out.searchParams.delete("attribute_seats");
        out.searchParams.set("wcf-add-to-cart", variationId);
        out.searchParams.set("wcf-qty", "1");
      }
      ATTR_KEYS.forEach(function (k) {
        // A normalizált tárolt érték az erősebb: az `ensureAdAttribution` már
        // beolvasztotta az aktuális URL paramjait ÉS helyreállította a hiányzó vagy
        // önmagát megnevező source/medium értéket. A nyers URL-paramot előnyben
        // részesíteni visszahozná a `(not set)` mediumot a checkoutra.
        var v = adAttrib[k] || inq.get(k);
        if (v && !out.searchParams.has(k)) out.searchParams.set(k, v);
      });
      if (isV3) {
        orderKeys.forEach(function (key) {
          var value = cleanAttributionValue(inq.get(key));
          if (value && !out.searchParams.has(key)) out.searchParams.set(key, value);
        });
        ["fbp", "fbc", "external_id"].forEach(function (key) { out.searchParams.delete(key); });
      } else {
        var metaCookies = ensureMetaCookies();
        if (metaCookies.fbp && !out.searchParams.has("fbp")) out.searchParams.set("fbp", metaCookies.fbp);
        if (metaCookies.fbc && !out.searchParams.has("fbc")) out.searchParams.set("fbc", metaCookies.fbc);
        if (metaCookies.externalId && !out.searchParams.has("external_id")) out.searchParams.set("external_id", metaCookies.externalId);
      }
      return out.toString();
    } catch (e) { return url; }
  }
  /* A kattintás CÉLJA a GOMBON ÁLLÓ href, nem a `CHECKOUT` konstans.
   *
   * ☠️ 2026-08-03, élesben mérve: a `wireCtas` kattintáskor `ev.preventDefault()`-tal
   * a beépített `CHECKOUT[key]`-re navigált, és ezzel ELDOBTA azt a hrefet, amit az
   * oldal futásidőben írt rá. A havi↔éves ciklusváltó pontosan ezt teszi → a vevő az
   * ÉVES gombot látta (a hover-URL is az éves variációt mutatta), a kosárba mégis a
   * HAVI került. A hiba osztálya: KÉT igazság-forrás ugyanarra a célra, és a néma
   * vesztes az volt, amelyiket a vevő látta.
   *
   * A `href` mostantól nyer — de FAIL-CLOSED: csak akkor hisszük el, ha ugyanarra az
   * originre ÉS ugyanarra az útvonalra megy, mint a beépített cél (tehát csak a query
   * térhet el, mint a ciklusváltónál). Minden más esetben a beépített cél marad, így
   * egy elrontott vagy idegen href nem tudja elvinni a vevőt máshova.
   *
   * A `withAttribution` idempotens (csak hiányzó paramot ír), ezért ha semmi nem írja
   * át a hrefet, a viselkedés bájtra a régi. */
  function checkoutTarget(el, key) {
    var built = CHECKOUT[key];
    var live = el.getAttribute("href");
    if (!live) return withAttribution(built);
    try {
      var a = new URL(live, location.href), b = new URL(built, location.href);
      if (a.origin !== b.origin || a.pathname !== b.pathname) return withAttribution(built);
      return withAttribution(live);
    } catch (e) { return withAttribution(built); }
  }
  // A Woo checkout ne a landing aldomaint lássa referralnak. A valódi külső
  // forrás már UTM-ként a cél-URL-ben van; jel nélküli érkezésnél pedig a Woo így
  // natív Direct forrást rögzíthet a hamis belső referral helyett.
  function navigateToCheckout(url) {
    var link = document.createElement("a");
    link.href = url;
    link.rel = "noreferrer";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
  var pendingNavigation;
  // A Pixel konfigurációja és az első átjáró hibájára induló tartalék kérés
  // a dokumentum bezárásával elveszhet. Az SDK küld, mi nem ismétlünk eseményt.
  function metaHandoffMs() {
    try {
      if (EN || !window.gmV5Page?.(location.pathname) || !trackingStorageAllowed() ||
          !window.gmAicsManagedTracking?.sendEvent) return 0;
      var ready = window.fbq?.callMethod && performance.getEntriesByType("resource").some(function (r) {
        return r.name.startsWith("https://connect.facebook.net/signals/config/1866401038098751");
      });
      return ready ? 150 : 430;
    } catch (_) { return 0; }
  }
  window.addEventListener("pagehide", function () { pendingNavigation = null; });
  function wireCtas() {
    document.querySelectorAll("[data-gm-cta]:not([data-bound])").forEach(function (el) { el.dataset.bound="1";
      var key = el.getAttribute("data-gm-checkout");
      if (key && CHECKOUT[key] && !el.hasAttribute("href")) {
        el.setAttribute("href", el.hasAttribute("data-a2-six") ? checkoutTarget(el, key) : withAttribution(CHECKOUT[key]));
      }
      el.addEventListener("click", function (ev) {
        // A kulcsot KATTINTÁSKOR olvassuk: az A2-kalkulátor (`wireA2Pricing`) menet közben
        // vált `pro` ↔ `pro_trial` között, egyedi ajánlatnál pedig leveszi (mailto).
        var key = el.getAttribute("data-gm-checkout");
        var isCheckout = !!(key && CHECKOUT[key]);
        var sameTab = isCheckout && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey && !ev.button && (!el.target || el.target === "_self");
        if (sameTab && pendingNavigation) { ev.preventDefault(); return; }
        var nav = window.performance && performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
        if (sameTab && !EN && nav && nav.type === "reload" && performance.now() < 5000 && !adChoiceGranted()) {
          ev.preventDefault();
          var target = checkoutTarget(el, key);
          function proceed() {
            if (pendingNavigation !== proceed) return;
            pendingNavigation = null;
            clearTimeout(timer);
            navigateToCheckout(target);
          }
          // A döntés miatti újratöltés után a GTM késhet; a pénztár blokkolt SDK-val is megnyílik.
          pendingNavigation = proceed;
          var timer = setTimeout(proceed, 1200);
          track(el.getAttribute("data-gm-package") || PKG_DEFAULT, el.getAttribute("data-gm-cta"), true, el, proceed);
          return;
        }
        track(el.getAttribute("data-gm-package") || PKG_DEFAULT, el.getAttribute("data-gm-cta"), isCheckout, el);
        if (isCheckout) {
          if (!sameTab) {
            var old = el.href;
            el.href = checkoutTarget(el,key);
            setTimeout(function () { el.href = old; }, 0);
          } else {
            ev.preventDefault();
            var url = checkoutTarget(el, key);
            var dispatchMs = metaHandoffMs();
            if (!dispatchMs) return navigateToCheckout(url);
            var forward = function () {
              if (pendingNavigation !== forward) return;
              pendingNavigation = null;
              navigateToCheckout(url);
            };
            pendingNavigation = forward;
            setTimeout(forward, dispatchMs);
          }
        }
      });
    });
  }

  function signal(event, data, opt) {
    if (window.gmCountHuEvent) window.gmCountHuEvent(event);
    opt = opt || {};
    var payload = {};
    for (var k in data) if (Object.prototype.hasOwnProperty.call(data, k)) payload[k] = data[k];

    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(Object.assign({ event: event }, payload));
    } catch (e) {}

    try {
      if (!trackGtm("ga4", event, payload) && typeof window.gtag === "function") {
        window.gtag("event", event, Object.assign({ send_to: GA4_ID }, payload));
      }
    } catch (e) {}

    if (opt.meta) {
      try { if (!trackGtm("metaCustom", opt.meta, payload) && typeof window.fbq === "function") window.fbq("trackCustom", opt.meta, payload); } catch (e) {}
    }
    if (opt.clarityKey) {
      try {
        var clarityValue = String(opt.clarityValue);
        if (!trackGtm("clarity", opt.clarityKey, clarityValue) && typeof window.clarity === "function") window.clarity("set", opt.clarityKey, clarityValue);
      } catch (e) {}
    }
  }
  function wireSectionViews() {
    var secs = document.querySelectorAll("section");
    if (!secs.length || !("IntersectionObserver" in window)) return;
    var seen = 0;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        seen += 1;
        signal("gm_section_view", { landing_page_id: window.gmV5Page(location.pathname), section_id: e.target.id || "section_" + (Array.prototype.indexOf.call(secs,e.target)+1), section_order: seen });
        // Metára CSAK az árazás megy, és látogatónként egyszer: ez az egyetlen
        // szekció, ami önmagában szándékot jelent. „Eljutott az árazásig, de nem
        // vásárolt" — ebből épül a legerősebb remarketing-közönségünk. A többi
        // 11 szekció-nézet a Meta-oldalon csak zaj lenne (ld. a `signal` fejét).
        if (e.target.id === "arazas") {
          try {
            var priceSection = { section_order: seen };
            if (!trackGtm("metaCustom", "PricingReached", priceSection) && typeof window.fbq === "function") window.fbq("trackCustom", "PricingReached", priceSection);
          } catch (err) {}
          try {
            if (!trackGtm("clarity", "reached_pricing", "1") && typeof window.clarity === "function") window.clarity("set", "reached_pricing", "1");
          } catch (err) {}
        }
      });
    }, { rootMargin: "-25% 0px -25% 0px", threshold: 0 });
    secs.forEach(function (s) { io.observe(s); });
  }
  function trialMetaSignal(name, ctaType) {
    if (typeof window.gmTrialMetaAdsAllowed !== "function" || !window.gmTrialMetaAdsAllowed()) return;
    try {
      var p = { cta_type: ctaType };
      if (!trackGtm("metaTrial", name, p) && typeof window.fbq === "function") window.fbq("trackSingleCustom", "1866401038098751", name, p);
    } catch (e) {}
  }
  function trackViewContent() {
    try {
      var metaCookies = ensureMetaCookies();
      var adAttrib = measuredAttribution();
      // A Metának a Woo-ID kell (ld. `META_CONTENT_ID`), és lehetőleg az ÉLŐ árazás-CTA
      // hrefjéből, hogy a ciklusváltó utáni állapotot vigye — különben a `ViewContent`
      // havi variációt hirdetne egy éves nézetben.
      // A csomag-kulcs ALULVONÁSOS (`autopilot_trial`), a `data-gm-cta` címke
      // KÖTŐJELES (`pricing-autopilot-trial`) — a nyers összefűzés a próbára néma
      // `null`-t adott, és a `metaContentId` fallbackjára bízta a variáció-ID-t.
      // Ma az véletlenül a helyes 5809-et adja, de a következő ajánlat már nem lesz
      // ilyen szerencsés; a ciklusváltó élő hrefjét meg eleve nem látná.
      // A2 (17/#3611 S8): a magyar ágon a csomagok ALAP-ajánlata (legkisebb fő-szám, havi),
      // a generált `GM_A2`-ből — a kártya-CTA alapállásban a próbát viseli, ami nem a csomag.
      var a2Base = !!a2Data();
      var ids = Object.keys(PKG).map(function (k) {
        if (a2Base) return META_CONTENT_ID[k];
        return metaContentId(k, document.querySelector('[data-gm-cta="pricing-' + k.replace(/_/g, "-") + '"]'));
      });
      var value = PRICE[PKG_DEFAULT] || 0;
      var items = Object.keys(PKG).map(function (k) {
        var cta = document.querySelector('[data-gm-cta="pricing-' + k.replace(/_/g, "-") + '"]');
        return { item_id: PKG[k].itemId, item_name: "Az AI csapatod - " + PKG[k].label, item_brand: "GENmarketer", item_category: "AI marketing training", price: a2Base ? PRICE[k] : offerValue(k, cta), quantity: 1 };
      });
      var eid = eventId("view_content", PKG_DEFAULT);
      // 2026-08-07: a landoló EGYETLEN Meta tölcsér-eseménye a `ViewContent` lett
      // (a kosár- és pénztár-eseményt a pénztár PYS-e küldi, browser+CAPI párban),
      // ezért ez a jel kapja a maximumot, amit egy szerver nélküli oldal adhat:
      // `contents` tömb per csomag (a Dynamic Ads ezt kéri, nem csak a `content_ids`-t),
      // `num_items`, és a teljes első-fél azonosító-hármas (external_id/fbp/fbc).
      var contents = Object.keys(PKG).map(function (k, i) {
        return { id: ids[i], quantity: 1, item_price: items[i].price };
      });
      var metaView = {
          content_name: document.title,
          content_category: "AI marketing training",
          content_ids: ids,
          content_type: "product",
          contents: contents,
          num_items: contents.length,
          value: value,
          currency: CURRENCY,
          action_source: "website",
          event_source_url: location.href,
          language: (document.documentElement.lang || "en").slice(0, 2).toLowerCase(),
          external_id: metaCookies.externalId || undefined,
          fbp: metaCookies.fbp || undefined,
          fbc: metaCookies.fbc || undefined
      };
      if (!trackGtm("meta", "ViewContent", metaView, eid) && typeof window.fbq === "function") {
        window.fbq("track", "ViewContent", metaView, { eventID: eid });
      }
      var viewPayload = Object.assign({ event_id: eid, currency: CURRENCY, value: value, items: items }, adAttrib);
      if (!trackGtm("ga4", "view_item", viewPayload) && typeof window.gtag === "function") {
        window.gtag("event", "view_item", Object.assign({ send_to: GA4_ID }, viewPayload));
      }
    } catch (e) {}
  }
  function wireInteractions() {
    var page = window.gmV5Page(location.pathname);
    function report(event, element, data) {
      var section = element.closest("section");
      var place = element.closest("header") ? "header" : element.closest("footer") ? "footer" :
        section && section.id || "main";
      trackInteraction(event, Object.assign({landing_page_id: page, cta_place: place}, data));
    }
    function position(el, selector) {
      return Array.prototype.indexOf.call(document.querySelectorAll(selector), el) + 1;
    }
    document.addEventListener("click", function (event) {
      var el = event.target.closest("button,a[href],summary");
      if (!el || el.disabled || el.closest("#gm-ad-consent")) return;
      var link = el.matches("a") && el;
      if (link) {
        if (link.hasAttribute("data-gm-checkout")) return;
        var internal = link.origin === location.origin && window.gmV5Page(link.pathname);
        var target = internal || "external";
        if (internal && /^#[a-z0-9_-]{1,40}$/i.test(link.hash)) target += link.hash;
        if (link.hostname === "tidycal.com") {
          target = "consultation";
          report("gm_consult_open", link, {booking_mode:"external", link_index:position(link,'a[href^="https://tidycal.com/"]')});
        } else if (link.hostname === "tudastar.genmarketer.hu" && link.pathname === "/fiokom/") {
          target = "login";
          report("gm_login_click", link);
          if (trackingStorageAllowed()) trackGtm("metaCustom", "LoginClick", {landing_page_id:page});
        } else if (link.protocol === "mailto:" && link.closest(".buy")) {
          report("gm_quote_click", link, selection());
        } else if (link.origin === location.origin && link.pathname === "/aurora/") {
          report("gm_aurora_click", link);
        } else if (link.origin === location.origin && link.pathname.startsWith("/assets/demo/")) {
          report("gm_demo_click", link, {demo_index:position(link,'a[href*="/assets/demo/"]')});
        } else if (internal && /^#[gc][0-9]+$/.test(link.hash)) {
          report("gm_team_filter", link, {filter_id:target});
        }
        if (link.closest("header,footer")) {
          report("gm_nav_click",link,{nav_target:target,nav_place:link.closest("footer")?"footer":link.closest("#nav.open")?"menu":"header"});
          if (internal && link.hash === "#arazas") trialMetaSignal("gm_trial_pricing_click","nav");
        }
      } else if (el.id === "menu") {
        if (el.getAttribute("aria-expanded") !== "true") report("gm_nav_open", el);
      } else if (el.matches(".portrait")) {
        report("gm_specialist_open", el, {specialist_id:el.getAttribute("aria-controls")});
      } else if (el.matches("summary") && !el.parentElement.open && el.closest("section")) {
        if (el.closest(".connector")) report("gm_connector_open", el, {connector_id:el.parentElement.id});
        else report("gm_faq_open", el, {faq_index:position(el,"section details summary")});
      } else if (el.matches("[data-inc],[data-cycle]")) {
        var before = selection();
        document.addEventListener("click", function () {
          var after = selection();
          if (before.billing_cycle !== after.billing_cycle) report("gm_cycle_switch",el,after);
          if (before.seats !== after.seats) report("gm_seats_switch",el,after);
          if (before.companies !== after.companies) report("gm_companies_switch",el,after);
        }, {once:true});
      } else if (el.matches(".tabs button,.advance,#sizes") && event.isTrusted) {
        report("gm_ws_tab",el,{ws_tab:position(el,".tabs button,.advance,#sizes")});
      }
    }, true);
    function selection() {
      return {
        billing_cycle: document.querySelector('[data-cycle][aria-pressed="true"]')?.dataset.cycle,
        seats: parseInt(document.querySelector("#fo")?.textContent, 10),
        companies: parseInt(document.querySelector("#ceg")?.textContent, 10)
      };
    }
    document.querySelectorAll("video").forEach(function (video, index) {
      var started = false, requested = false, milestone = 0;
      function emit(name, percent) { report(name, video, {video_index:index+1, video_percent:percent}); }
      function start() {
        if (!requested || started || video.paused || video.readyState < 2) return;
        started = true;
        emit("gm_video_play", 0);
      }
      function intent(e) {
        if (e.isTrusted && (e.type !== "keydown" || e.key === " " || e.key === "Enter")) requested = true;
      }
      video.addEventListener("click", intent, true);
      video.addEventListener("keydown", intent, true);
      video.parentElement.querySelector(".movie-play")?.addEventListener("click", intent, true);
      video.addEventListener("playing", start);
      video.addEventListener("timeupdate", function () {
        if (!started || video.seeking || !(video.duration > 0)) return;
        var pct = Math.floor(video.currentTime / video.duration * 4) * 25;
        if (pct > milestone && pct < 100) emit("gm_video_progress", milestone = pct);
      });
      video.addEventListener("ended", function () {
        if (started) emit("gm_video_progress",100);
        requested = started = false;
        milestone = 0;
      });
    });
  }

  // Csak oldalankénti eloszlás. Nincs látogatókulcs vagy nyers időzítés.
  function observePerformance() {
    if (!window.PerformanceObserver || document.visibilityState !== "visible") return;
    var metrics = {}, observers = [], first, last, total = 0, interactions = new Map();
    function observe(type, consume) {
      if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return;
      var observer = new PerformanceObserver(function (list) { list.getEntries().forEach(consume); });
      observer.observe(type === "event" ? {type:type, buffered:true, durationThreshold:16} : {type:type, buffered:true});
      observers.push(function () { observer.takeRecords().forEach(consume); observer.disconnect(); });
    }
    observe("largest-contentful-paint", function (e) { metrics.lcp = e.startTime; });
    if (PerformanceObserver.supportedEntryTypes?.includes("layout-shift")) metrics.cls = 0;
    observe("layout-shift", function (e) {
      if (e.hadRecentInput) return;
      if (first === undefined || e.startTime-last >= 1000 || e.startTime-first >= 5000) {
        first = e.startTime;
        total = 0;
      }
      last = e.startTime;
      total += e.value;
      metrics.cls = Math.max(metrics.cls,total);
    });
    observe("event", function (e) {
      if (e.interactionId) interactions.set(e.interactionId, Math.max(interactions.get(e.interactionId)||0,e.duration));
    });
    function flush() {
      if (document.visibilityState !== "hidden") return;
      document.removeEventListener("visibilitychange",flush);
      observers.forEach(function (finish) { finish(); });
      var durations = Array.from(interactions.values()).sort(function (a,b) { return b-a; });
      if (durations.length) metrics.inp = durations[Math.min(durations.length-1,Math.floor((performance.interactionCount||durations.length)/50))];
      interactions.clear();
      function count(metric, good, mid) {
        var value = metrics[metric];
        if (value !== undefined) window.gmCountHuEvent("gm_perf_"+metric+"_"+(value<=good?"good":value<=mid?"mid":"poor"));
      }
      count("lcp",2500,4000);
      count("cls",0.10,0.25);
      count("inp",200,500);
    }
    document.addEventListener("visibilitychange",flush);
  }

  if (window.gmV5Page?.(location.pathname)) captureV5Entry();
  window.gmBindV5 = wireCtas; wireCtas();
  if (window.gmV5Page?.(location.pathname)) {
    if (document.body.matches(".home,.csomagok")) trackViewContent();
    wireSectionViews();
    wireInteractions();
    observePerformance();
  }
})();