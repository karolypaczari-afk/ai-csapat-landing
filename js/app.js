/* ============================================================
   Az AI csapatod — MISSION CONTROL showcase · vezérlés
   GSAP + ScrollTrigger + Flip (global), Three.js hero (dyn import),
   ágens-kártyák, adat-viz, spec-sheet modal, tracking.
   ============================================================ */
(function () {
  "use strict";

  // A három GSAP-fájl 2026-08-05 óta LUSTÁN töltődik (ld. loadGsap lent), ezért ezek
  // a változók induláskor még undefined-ok, és a betöltés után kapnak értéket. Minden
  // használati helyük igazságkapun megy át (`if (gsap && ST)`, `Flip ? … : null`), így
  // az oldal akkor is teljes értékű, ha a vendor-fájl sosem érkezik meg.
  var gsap = window.gsap, ST = window.ScrollTrigger, Flip = window.Flip;
  var REDUCE = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var TEAM = window.GM_TEAM || [], AGENTS = window.GM_AGENTS || [];
  // A látható létszám a DEKLARÁLT landoló-tényből jön (js/data.js →
  // `window.GM_LANDING_FACTS`), nem az ágens-tömbből számolva. 2026-08-03 óta a
  // hirdetett csapatlétszám üzleti döntés, nem az élesített skillek darabszáma —
  // az egyes tagok állapota a kártyájukon látszik. A bedrótozott szám továbbra
  // sem szabad: a kapu (tests/roster-counts.mjs) a prózát EHHEZ az értékhez méri.
  var FACTS = window.GM_LANDING_FACTS || {};
  var TEAM_COUNT = FACTS.team || AGENTS.length;
  var AV = "/assets/img/avatars/";
  // Nyelv: a <html lang> dönti el (HU a gyökéren, EN a /en/-en).
  var EN = (document.documentElement.getAttribute("lang") || "hu").slice(0, 2).toLowerCase() === "en";
  function tr(hu, en) { return EN ? en : hu; }
  /* 2026-11-03, V5 (Figma 1448:470): a magyar oldalon minden portré a B irány (halványkék alap,
     színes arc, saját színű ruha); a csapatrács portrékártyát kap, a hero egy keretszínt. Az angol
     oldal a régi készlettel és kártyával fut tovább. */
  var V5 = !EN;
  if (V5) AV = "/assets/img/avatars-b/";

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
  var ATTR_KEYS = ["gclid", "gbraid", "wbraid", "fbclid", "msclkid", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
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
      out.first_seen = out.first_seen || new Date().toISOString();
      out.last_seen = new Date().toISOString();
      out.landing_page = location.pathname;
      try { out.referrer = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : (out.referrer || ""); } catch (e) { out.referrer = ""; }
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
      var directTrial = ["pricing-pro", "pricing-table-pro", "header", "hero", "sticky", "modal"];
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
    var adAttrib = ensureAdAttribution();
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
    adAttrib = Object.assign({ gm_source: adAttrib.utm_source || "ai-csapat-landing" }, adAttrib);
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
      var adAttrib = ensureAdAttribution();
      var out = new URL(url, location.href);
      var isV3 = out.origin === "https://ai-csapat.genmarketer.hu" && out.pathname.replace(/\/+$/, "") === "/penztar";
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
  /* ── Havi ↔ hosszabb számlázási ciklus ─────────────────────────────────────
   *
   * EGY implementáció mindkét nyelvre, és MINDEN ciklus-függő értéket a MARKUP
   * DEKLARÁL — a script nem következtet, nem számol és nem alakít sztringet.
   *
   * ⚠️ A `yearly` KULCS, nem állítás (2026-08-27). A magyar landolón a hosszabb
   * ciklus azóta 6 HÓNAP (négy havidíj), az angolon még 12 hónap. A kulcs azért
   * marad `yearly`, mert a script úgysem tud róla semmit: a felirat, az ár és a
   * kosárlink is a markupból jön. Átnevezni csak MINDKÉT nyelven, a tesztekkel
   * és a telemetria-dimenzióval együtt szabad — a `gm_cycle_switch` eddigi
   * sorai különben elszakadnának az utánuk jövőktől.
   *
   * ☠️ Miért nem sztring-átalakítás (az első, angol változat így indult):
   *  1. az árformátum nyelvfüggő. A `/(\d+)/` első találata a magyar
   *     „9 990 Ft/hó"-ban a **9**, tehát a csere „99 990"-et gyártana — néma,
   *     tízszeres tévedés a fő pénzúton;
   *  2. az egységcímke is nyelvfüggő (`/month` vs. `Ft/hó`);
   *  3. a GOMB FELIRATA is árat hordoz, és arról külön meg kell emlékezni.
   * Deklarált értékkel mindhárom eltűnik: ami a kártyán áll, azt a markup mondja ki.
   *
   * FAIL-CLOSED: ha egy CTA-ból hiányzik a `data-yearly-href`, a kapcsoló NEM
   * kapcsol. Éves árat hirdetni havi kosárral rosszabb, mint nem kapcsolni.
   *
   * A havi értékeket az ELSŐ kapcsoláskor jegyezzük meg, nem betöltéskor: addigra a
   * `wireCtas` már ráírta a hrefre a marketing-attribúciót, és azt az éves ágnak is
   * meg kell tartania. */
  /* Létszám-tengely (2026-08-11). Ugyanaz az elv, mint a ciklusváltónál: minden
   * értéket a MARKUP deklarál (`data-seat-offer` a CTA-n, `data-seat-price` az
   * áron), a script nem számol és nem alakít sztringet — a per-férőhelyes ár
   * NEM lineáris, tehát bármilyen számolás néma tévedést gyártana.
   * Csak ott jelenik meg, ahol a markup kéri: a magyar landolón nincs
   * `[data-gm-seats]`, ezért ott ez a teljes ág holt kód marad. */
  function seatEntry(el, key, n) {
    var raw = el.dataset[key];
    if (!raw) return null;
    if (!el._gmSeat) { try { el._gmSeat = JSON.parse(raw); } catch (e) { el._gmSeat = {}; } }
    var hit = el._gmSeat[n];
    return hit && hit.monthly && hit.yearly ? hit : null;
  }
  function wireBillingCycle() {
    var box = document.querySelector("[data-gm-cycle]");
    if (!box) return;
    var links = [], amounts = [];
    document.querySelectorAll("a[data-gm-checkout][data-yearly-href]").forEach(function (a) { links.push(a); });
    document.querySelectorAll("[data-gm-price][data-yearly]").forEach(function (x) { amounts.push(x); });
    if (!links.length) return;

    /* FAIL-CLOSED a létszámra is: ha akár EGY ajánlott férőhelyhez hiányzik a
     * deklaráció bármelyik CTA-n vagy áron, a választót ELTÁVOLÍTJUK. Egy
     * vezérlő, ami néha rossz kosarat nyit, rosszabb, mint a hiánya. */
    var seatBox = document.querySelector("[data-gm-seats]");
    /* 6–10 fő (17/#3307): a második sor a választó ALATT, saját kapcsolóval. A
     * teljesség-próba a két sor gombjait EGYÜTT méri: ha a 6–10 bármelyikéhez
     * hiányzik a deklaráció, mindkettő eltűnik — fél választó nem marad. */
    var extraBox = seatBox ? document.querySelector("[data-gm-seats-extra]") : null;
    var extraSeg = extraBox ? extraBox.querySelector(".gm-cycle__seg") : null;
    var extraToggle = extraBox ? extraBox.querySelector(".gm-seats-extra__toggle") : null;
    if (extraBox && (!extraSeg || !extraToggle)) { extraBox.parentNode.removeChild(extraBox); extraBox = extraSeg = extraToggle = null; }
    var seats = "1";
    function seatButtons() {
      var out = [];
      [seatBox, extraBox].forEach(function (root) {
        if (root) root.querySelectorAll("button[data-seats]").forEach(function (b) { out.push(b); });
      });
      return out;
    }
    if (seatBox) {
      var offered = seatButtons().map(function (b) { return b.dataset.seats; });
      var complete = offered.length > 1 && offered.every(function (n) {
        if (n === "1") return true;
        return links.every(function (a) { return !!seatEntry(a, "seatOffer", n); })
            && amounts.every(function (x) { return !!seatEntry(x, "seatPrice", n); });
      });
      if (!complete) {
        [seatBox, extraBox].forEach(function (el) { if (el && el.parentNode) el.parentNode.removeChild(el); });
        seatBox = extraBox = extraSeg = extraToggle = null;
      }
    }

    function apply(cycle) {
      var yearly = cycle === "yearly";
      links.forEach(function (a) {
        // A megjegyzés MINDIG az első: ekkor a DOM még az 1 fős értéket tartja,
        // és a `wireCtas` attribúciója már rajta van.
        if (!a.dataset.monthlyHref) a.dataset.monthlyHref = a.getAttribute("href");
        if (!a.dataset.monthlyLabel) a.dataset.monthlyLabel = a.innerHTML;
        var pick = seats !== "1" ? seatEntry(a, "seatOffer", seats) : null;
        pick = pick ? pick[cycle] : null;
        // A markupban deklarált ciklus-/seat-cél csak az ajánlat paramétereit
        // tartalmazza. Minden újraválasztás után vissza kell tenni a landing
        // attribúcióját is; különben a kapcsoló ledobja az UTM-et, click ID-ket
        // és a Meta match kulcsait még a pénztárba lépés előtt.
        var target = pick ? pick.href : (yearly ? a.dataset.yearlyHref : a.dataset.monthlyHref);
        a.setAttribute("href", withAttribution(target));
        var label = pick ? pick.label : (yearly ? a.dataset.yearlyLabel : a.dataset.monthlyLabel);
        if (label) a.innerHTML = label;
      });
      amounts.forEach(function (x) {
        if (!x.dataset.monthly) x.dataset.monthly = x.innerHTML;
        var sp = seats !== "1" ? seatEntry(x, "seatPrice", seats) : null;
        x.innerHTML = sp ? sp[cycle] : (yearly ? x.dataset.yearly : x.dataset.monthly);
      });
      box.querySelectorAll("button[data-cycle]").forEach(function (b) {
        var on = b.dataset.cycle === cycle;
        b.classList.toggle("is-on", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      box.setAttribute("data-gm-cycle", cycle);
    }

    box.addEventListener("click", function (ev) {
      var b = ev.target.closest("button[data-cycle]");
      if (!b) return;
      apply(b.dataset.cycle);
      // MIÉRT MÉRJÜK: az éves ág két hónapnyi kedvezményt ad, és a kapcsoló a
      // legolcsóbb árbevétel-emelő elemünk — de eddig semmi nem mondta meg,
      // hányan nyúlnak hozzá egyáltalán. A `begin_checkout` már a kapcsolás
      // UTÁNI hrefet viszi, tehát a szándékot nem, csak az eredményt látjuk.
      // Metára NEM megy: a ciklusválasztás elemzési kérdés (mennyien akarnak
      // éveset), nem közönség — a szándékot a `PricingReached` már lefedi.
      signal("gm_cycle_switch", { billing_cycle: b.dataset.cycle }, { clarityKey: "billing_cycle", clarityValue: b.dataset.cycle });
    });

    function pickSeats(n) {
      seats = n;
      seatButtons().forEach(function (x) {
        var on = x.dataset.seats === seats;
        x.classList.toggle("is-on", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      seatBox.setAttribute("data-gm-seats", seats);
      if (extraToggle) extraToggle.classList.toggle("is-on", Number(seats) > 5);
      apply(box.getAttribute("data-gm-cycle") || "monthly");
    }
    function onSeatClick(ev) {
      var b = ev.target.closest("button[data-seats]");
      if (!b) return;
      pickSeats(b.dataset.seats);
      // MIÉRT MÉRJÜK: a férőhely a legnagyobb kosárérték-emelő, és eddig
      // semmi nem mondta meg, hányan gondolkodnak egynél több licencben.
      signal("gm_seats_switch", { seats: seats }, { clarityKey: "seats", clarityValue: seats });
    }
    if (seatBox) seatBox.addEventListener("click", onSeatClick);
    if (extraBox) {
      extraSeg.addEventListener("click", onSeatClick);
      extraToggle.addEventListener("click", function () {
        var open = extraSeg.hasAttribute("hidden");
        if (open) extraSeg.removeAttribute("hidden"); else extraSeg.setAttribute("hidden", "");
        extraToggle.setAttribute("aria-expanded", open ? "true" : "false");
        // Becsukáskor a 6–10-es választás nem maradhat láthatatlanul érvényben:
        // a kártya ára és a kosár a rejtett gombot követné. Vissza az alapra (1 fő).
        if (!open && Number(seats) > 5) {
          pickSeats("1");
          signal("gm_seats_switch", { seats: seats }, { clarityKey: "seats", clarityValue: seats });
        }
      });
    }
  }
  function wireCtas() {
    var pendingNavigation;
    document.querySelectorAll("[data-gm-cta]").forEach(function (el) {
      var key = el.getAttribute("data-gm-checkout");
      if (key && CHECKOUT[key]) {
        el.setAttribute("href", el.hasAttribute("data-a2-six") ? checkoutTarget(el, key) : withAttribution(CHECKOUT[key]));
      }
      el.addEventListener("click", function (ev) {
        // A kulcsot KATTINTÁSKOR olvassuk: az A2-kalkulátor (`wireA2Pricing`) menet közben
        // vált `pro` ↔ `pro_trial` között, egyedi ajánlatnál pedig leveszi (mailto).
        var key = el.getAttribute("data-gm-checkout");
        var isCheckout = !!(key && CHECKOUT[key]);
        if (isCheckout && pendingNavigation) { ev.preventDefault(); return; }
        var nav = window.performance && performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
        if (isCheckout && !EN && nav && nav.type === "reload" && performance.now() < 5000 && !adChoiceGranted()) {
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
        if (isCheckout) { ev.preventDefault(); navigateToCheckout(checkoutTarget(el, key)); }
      });
    });
  }

  /* Ingyenes csomag (17/#3644 I6): az „Ingyen kezdem” link 0 Ft-os rendelésre visz, ezért SZÁNDÉKOSAN nem
   * `data-gm-cta`/`data-gm-checkout`: se `begin_checkout`, se `add_to_cart`, se Meta `InitiateCheckout`, se
   * Ads-konverzió, és semmi `value`. Csak egy saját, érték nélküli jel megy (`gm_free_start`, a helyével), a
   * regisztrációt a pénztár köszönőoldala méri (docs/69 F19). Az UTM/gclid a linkre kerül, mint a pénztár-CTA-kra.
   * 17/#3731: a Meta is kap egy érték nélküli egyedi `FreeStart` jelet, mert a kampány CTA-kattintásait eddig csak a
   * GA4 látta; nem standard esemény, a `CompleteRegistration` optimalizálásába nem szól bele. */
  function wireFreeCtas() {
    document.querySelectorAll("a[data-gm-free]").forEach(function (a) {
      var href = a.getAttribute("href");
      if (href) a.setAttribute("href", withAttribution(href));
      a.addEventListener("click", function () {
        signal("gm_free_start", { free_cta: a.getAttribute("data-gm-free") }, { meta: "FreeStart", clarityKey: "free_start", clarityValue: a.getAttribute("data-gm-free") });
      });
    });
  }

  /* ── A2 csomagválasztó, kártyák és táblázat (17/#3611 S8; V10 elrendezés: Tibor Figma 1186:2 / 1243:2, 2026-11-02) ──
   * A statikus markup (generált, 1 fő · 1 cég · havi) JS nélkül is teljes ajánlat; ez a függvény csak az állapotot
   * követi. Választó: ciklus + létszám + cégek. Ajánlás: a legolcsóbb fizetős csomag, de ha egy nagyobb legfeljebb
   * `tie` (2000 Ft) forinttal drágább, az nyer (docs/67 §3.1). Az Ingyenes kártya nem kap kiemelést; 1 fő / 1 cég
   * fölött halványul (is-out). Próba-CTA csak 1 fő, ≤ 3 cég, havi állásnál; plafon fölött e-mailes ajánlatkérés.
   * Mobilon a táblázat egy csomag oszlopát mutatja: a fülek (`[data-a2-tabs]`) a `data-a2-view` attribútumot állítják. */
  function wireA2Pricing() {
    var A = a2Data(), root = document.querySelector("[data-gm-a2]");
    if (!A || !root) return;
    var NB = "\u00a0";
    // A képlet mezői (act, kreativ, csapatfunk) a kereső kérdéseivel együtt kikerültek a lapról (V10); fix értéken maradnak,
    // így az ajánló ugyanazzal a képlettel dönt, mint a generátor (`recommend`), és az Ingyenes sosem az ajánlott.
    var st = { fo: 1, ceg: 1, act: "vegrehajt", kreativ: 0, csapatfunk: 0, cycle: "havi" };
    var six = A.cycles["6havi"];
    var MAIL = "mailto:info@genmarketer.hu?subject=Egyedi%20aj%C3%A1nlat%20-%20AI-csapat";
    var CTA_NAME = { pro: "Pro előfizetés", premium: "Prémium előfizetés", team: "Team előfizetés" };
    var cmp = root.querySelector(".gm-a2-cmp"), viewPick = null;
    function ft(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, NB) + NB + "Ft"; }
    function lvl(k) { return A.order.indexOf(k) + 1; }
    function custom() { return st.fo > A.maxSeats || st.ceg > A.maxCompanies; }
    function freeFit() { return !!(A.free && A.free.seats > 0 && A.free.companies > 0) && st.fo <= A.free.seats && st.ceg <= A.free.companies; }
    function gaps(k) {
      var out = [];
      if (lvl(k) < 2 && st.kreativ) out.push("Nincs benne hirdetéskép, videó és beépített webkutatás");
      if (lvl(k) < 3 && st.csapatfunk) out.push("Nincs benne ütemezett riport és konzultáció");
      return out;
    }
    function q(k) { return a2Quote(k, Math.min(st.fo, A.maxSeats), Math.min(st.ceg, A.maxCompanies), st.cycle); }
    function match() {
      if (custom()) return A.order[A.order.length - 1];
      var cand = A.order.filter(function (k) { return !gaps(k).length; }).map(q);
      var rec = cand.reduce(function (m, r) { return r.monthly < m.monthly ? r : m; }, cand[0]);
      cand.forEach(function (r) {
        var d = r.monthly - rec.monthly;
        if (lvl(r.key) > lvl(rec.key) && d > 0 && d <= A.tie) rec = r;
      });
      return rec.key;
    }
    function per(monthly) { return st.cycle === "6havi" ? monthly * six.multiplier / six.months : monthly; }
    function per6(monthly) { return monthly * six.multiplier / six.months; }
    function extraText(k, r) {
      var ext = [];
      if (r.xSeats) ext.push(r.xSeats + NB + "fő");
      if (r.xCompanies) ext.push(r.xCompanies + NB + "cég");
      return ext.length ? ft(per(A.tiers[k].base)) + " alapdíj + " + ext.join(" + ") : "";
    }
    function setCta(a, k) {
      var href, label, key;
      if (custom()) { href = MAIL; label = "Ajánlatot kérek"; key = null; }
      else if (k === A.trial.tier && a2TrialOk(st.fo, st.ceg, st.cycle)) { href = a2TrialLink(); label = "3 nap próba: " + ft(A.trial.fee); key = k + "_trial"; }
      else { href = a2Link(k, st.fo, st.ceg, st.cycle); label = CTA_NAME[k] || k; key = k; }
      if (key) { a.setAttribute("data-gm-checkout", key); a.setAttribute("href", withAttribution(href)); }
      else { a.removeAttribute("data-gm-checkout"); a.setAttribute("href", href); }
      a.setAttribute("data-gm-package", key || k);
      a.textContent = label;
    }
    function tierOf(a) {
      var box = a.closest("[data-a2-tier]") || a.closest("[data-a2-col]");
      return box ? (box.getAttribute("data-a2-tier") || box.getAttribute("data-a2-col")) : null;
    }
    function setSixLink(a, key, customOffer) {
      if (customOffer) {
        a.removeAttribute("data-gm-checkout");
        a.setAttribute("href", MAIL);
      } else {
        a.setAttribute("data-gm-checkout", key);
        a.setAttribute("href", withAttribution(a2Link(key, st.fo, st.ceg, "6havi")));
      }
    }
    function render() {
      var cu = custom(), m = match();
      root.querySelectorAll("[data-a2-input]").forEach(function (inp) {
        var k = inp.getAttribute("data-a2-input");
        if (document.activeElement !== inp) inp.value = String(st[k]);
      });
      A.order.forEach(function (k) {
        var card = root.querySelector('[data-a2-tier="' + k + '"]');
        if (!card) return;
        var r = q(k);
        card.classList.toggle("is-match", k === m);
        card.classList.toggle("is-out", gaps(k).length > 0);
        var price = card.querySelector("[data-a2-price]");
        if (price) price.innerHTML = cu ? "<b>Egyedi ár</b>" : "<b>" + ft(per(r.monthly)) + "</b><small>/hó</small>" + (st.cycle === "6havi" ? "<s>" + ft(r.monthly) + "</s>" : "");
        var sixLink = card.querySelector("[data-a2-six]");
        var billed = card.querySelector(sixLink ? "[data-a2-billed-text]" : "[data-a2-billed]");
        if (billed) billed.innerHTML = cu ? "e-mailben küldünk ajánlatot"
          : st.cycle === "6havi" ? "Bruttó ár · 6 havonta " + ft(r.total) + " egyben"
          : sixLink ? "Bruttó ár ·"
          : 'Bruttó ár · <span class="gm-a2-card__tip">6 havival ' + ft(per6(r.monthly)) + "/hó</span>";
        if (sixLink) {
          sixLink.hidden = cu || st.cycle === "6havi";
          sixLink.textContent = "6 havival " + ft(per6(r.monthly)) + "/hó";
          setSixLink(sixLink, k, cu);
        }
        var ex = card.querySelector("[data-a2-extra]");
        if (ex) ex.textContent = cu ? "" : extraText(k, r);
        var fo = card.querySelector("[data-a2-fo]");
        if (fo) fo.innerHTML = cu && st.fo > A.maxSeats ? A.maxSeats + "+" + NB + "fő" : r.seats + NB + "fő" + (r.xSeats ? "<small>(+" + r.xSeats + ")</small>" : "");
        var cg = card.querySelector("[data-a2-ceg]");
        if (cg) cg.innerHTML = cu && st.ceg > A.maxCompanies ? A.maxCompanies + "+" + NB + "cég" : r.companies + NB + "cég" + (r.xCompanies ? "<small>(+" + r.xCompanies + ")</small>" : "");
        // A táblázat két ársora rögzített ciklusú (havi, 6 havi), csak a létszám és a cégszám mozgatja.
        var td = root.querySelector('[data-a2-tprice="' + k + '"]');
        if (td) td.textContent = cu ? "Egyedi ár" : ft(r.monthly) + "/hó";
        var td6 = root.querySelector('[data-a2-tprice6="' + k + '"]');
        if (td6) td6.textContent = cu ? "Egyedi ár" : ft(per6(r.monthly)) + "/hó";
        if (td6 && td6.hasAttribute("data-a2-six")) setSixLink(td6, k, cu);
      });
      root.querySelectorAll("a[data-a2-cta]").forEach(function (a) {
        var k = tierOf(a);
        if (!k) return;
        setCta(a, k);
        a.classList.toggle("gm-btn--primary", k === m);
        a.classList.toggle("gm-a2-btn--out", k !== m);
      });
      root.querySelectorAll("[data-a2-col]").forEach(function (c) { c.classList.toggle("is-match", c.getAttribute("data-a2-col") === m); });
      var fcard = root.querySelector("[data-a2-free]");
      if (fcard) fcard.classList.toggle("is-out", !freeFit());
      // Mobil táblázat-fülek: amíg a látogató nem választ, az ajánlott csomag oszlopa látszik.
      if (cmp) {
        var view = viewPick || m;
        cmp.setAttribute("data-a2-view", view);
        root.querySelectorAll("[data-a2-tabs] button[data-v]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === view ? "true" : "false"); });
      }
      root.setAttribute("data-a2-state", [st.fo, st.ceg, st.act, st.kreativ, st.csapatfunk, st.cycle, m, cu ? "custom" : "list"].join("|"));
    }
    function setNum(k, v, why) {
      var max = k === "fo" ? A.maxSeats + 1 : A.maxCompanies + 1;
      var n = Math.min(why === "type" ? 999 : max, Math.max(1, parseInt(v, 10) || 1));
      if (n === st[k]) return false;
      st[k] = n;
      return true;
    }
    // Jel csak VALÓDI változásra: a mezőbe a régi értéket visszaírva és kilépve nem megy új esemény
    // (Haiku-review U2-R4). Az `input` esemény menet közben frissít, a jel a `change`-kor (véglegesítés) megy.
    var lastSig = { fo: st.fo, ceg: st.ceg };
    function signalNum(k) {
      if (st[k] === lastSig[k]) return;
      lastSig[k] = st[k];
      if (k === "fo") signal("gm_seats_switch", { seats: String(st.fo) }, { clarityKey: "seats", clarityValue: st.fo });
      else signal("gm_companies_switch", { companies: String(st.ceg) }, { clarityKey: "companies", clarityValue: st.ceg });
    }
    root.addEventListener("click", function (ev) {
      var step = ev.target.closest("button[data-a2-step]");
      if (step) {
        var k = step.getAttribute("data-a2-step");
        if (setNum(k, st[k] + Number(step.getAttribute("data-d")), "step")) { render(); signalNum(k); }
        return;
      }
      var tab = ev.target.closest("[data-a2-tabs] button[data-v]");
      if (tab) { viewPick = tab.getAttribute("data-v"); render(); return; }
      var chip = ev.target.closest("[data-a2-q] button[data-v]");
      if (!chip) return;
      var g = chip.closest("[data-a2-q]"), qk = g.getAttribute("data-a2-q"), v = chip.getAttribute("data-v");
      g.querySelectorAll("button[data-v]").forEach(function (b) { b.setAttribute("aria-pressed", b === chip ? "true" : "false"); });
      if (st[qk] === v) return;
      st[qk] = v;
      render();
      // A ciklus-dimenzió értékei a régi HU-sorokkal folytonosak maradnak (havi = "monthly", 6 havi = "yearly").
      if (qk === "cycle") signal("gm_cycle_switch", { billing_cycle: v === "6havi" ? "yearly" : "monthly" }, { clarityKey: "billing_cycle", clarityValue: v });
    });
    root.querySelectorAll("[data-a2-input]").forEach(function (inp) {
      var k = inp.getAttribute("data-a2-input");
      inp.addEventListener("input", function () { if (/^\d+$/.test(inp.value) && setNum(k, inp.value, "type")) render(); });
      inp.addEventListener("change", function () { setNum(k, inp.value, "type"); inp.value = String(st[k]); render(); signalNum(k); });
    });
    render();
  }

  /* ── Connector-szekció fülei (Tibor Figma C-terv 1260:8, 2026-11-02) ─────────────────────────────────────────
   * JS nélkül mind a hét terület panelje egymás alatt látszik (crawler, LLM-bot); JS-sel a kártya egy panelt mutat,
   * a fülek váltanak (kattintás, nyilak, Home/End). A statikus „n / 7” lapozó panelenként a markupban áll. */
  function wireConnTabs() {
    var root = document.querySelector("[data-gm-cx]");
    if (!root) return;
    var tabs = Array.prototype.slice.call(root.querySelectorAll("[role=tab][data-cx]"));
    var panels = Array.prototype.slice.call(root.querySelectorAll("[data-cx-panel]"));
    if (!tabs.length || tabs.length !== panels.length) return;
    function show(key, focus) {
      tabs.forEach(function (t) {
        var on = t.getAttribute("data-cx") === key;
        t.setAttribute("aria-selected", on ? "true" : "false");
        t.tabIndex = on ? 0 : -1;
        if (on && focus) t.focus();
      });
      panels.forEach(function (p) { p.hidden = p.getAttribute("data-cx-panel") !== key; });
    }
    root.setAttribute("data-cx-ready", "");
    show(tabs[0].getAttribute("data-cx"));
    // V5 mobil: a kerek nyílgomb a vízszintesen görgethető fülsort lapozza; a sor végén elrejtjük
    var more = root.querySelector("[data-cx-more]"), bar = root.querySelector(".gm-cx__tabs");
    if (more && bar) {
      var sync = function () { more.classList.toggle("is-end", bar.scrollLeft + bar.clientWidth >= bar.scrollWidth - 4); };
      more.addEventListener("click", function () { bar.scrollBy({ left: Math.round(bar.clientWidth * 0.7), behavior: "smooth" }); });
      bar.addEventListener("scroll", sync, { passive: true });
      window.addEventListener("resize", sync);
      sync();
    }
    root.addEventListener("click", function (ev) {
      var t = ev.target.closest("[role=tab][data-cx]");
      if (t) show(t.getAttribute("data-cx"));
    });
    root.addEventListener("keydown", function (ev) {
      var t = ev.target.closest("[role=tab][data-cx]");
      if (!t) return;
      var i = tabs.indexOf(t), n = tabs.length, j = null;
      if (ev.key === "ArrowDown" || ev.key === "ArrowRight") j = (i + 1) % n;
      else if (ev.key === "ArrowUp" || ev.key === "ArrowLeft") j = (i - 1 + n) % n;
      else if (ev.key === "Home") j = 0;
      else if (ev.key === "End") j = n - 1;
      if (j === null) return;
      ev.preventDefault();
      show(tabs[j].getAttribute("data-cx"), true);
    });
  }

  // Per-ágens SZEREP-SPECIFIKUS animáció + sebesség — minden szakember a saját
  // munkáját idéző vizuált kapja (mind egyedi). A drawerek: js/dashboards.js.
  // ⚠️ ÚJ specialista felvételekor IDE is kell egy [drawer, sebesség] sor (relevánssal),
  //    különben a kártya a semleges fallbackra esik — a gépi kapu: tests/viz-coverage.mjs (test:all).
  /* A kulcs a data.js `code` mezője (ASCII). A drawer-nevek a dashboards.js DRAW mapjéből. */
  var VIZ = {
    // 2026-11-01 (Tibor, Tudástár 2.0 névsor): PARCITAS (volt KOLTSEGOR), BREVIA (volt TIKTOK) + 9 új tag.
    PARCITAS: ["gauge", 1.0], BREVIA: ["reticle", 1.0], IDENTITAS: ["swatch", 0.9], VALOR: ["score", 0.95], INCRESCO: ["diagnostics", 1.0],
    ARGUSZ: ["inspect", 1.0], FAMA: ["timeline", 0.95], OVIDIUS: ["ingest", 1.0], ACCESSUS: ["funnel", 0.95], ETALON: ["audit", 1.0], PURITAS: ["typead", 1.0],
    SHERLOCK: ["scan", 1.0],   "SUN-TZU": ["versus", 1.0], ATHENE: ["tree", 0.9],  PERPETUUM: ["loop", 1.0],
    MIDASZ: ["wireframe", 1.0], ROBINSON: ["build", 1.0],
    KEPLER: ["funnel", 1.0], CYRANO: ["typead", 1.1], LEONARDO: ["swatch", 1.0], VECTOR: ["reflow", 1.0], APOLLON: ["gauge", 0.95], AURORA: ["reticle", 1.0],
    HERMESZ: ["mailseq", 1.0],
    FIGARO: ["network", 1.0],
    ATLASZ: ["orchestrate", 0.9],
    MATISSE: ["artboards", 1.0], NEXUS: ["code", 1.1], SENTRY: ["inspect", 1.0],
    LUMIERE: ["filmstrip", 1.1], SEHEREZADE: ["script", 1.0], GUTENBERG: ["render", 1.0], KRONOSZ: ["timeline", 1.0],
    VERITAS: ["audit", 0.9], KOLUMBUSZ: ["keywords", 1.0], PARETO: ["score", 0.95], MERIDIAN: ["diagnostics", 1.0], ARTEMISZ: ["mappin", 1.0]
  };
  function vizOf(code, fb) { return (VIZ[code] && VIZ[code][0]) || fb; }
  function speedOf(code) { return (VIZ[code] && VIZ[code][1]) || 1; }

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmtNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " "); }

  /* ---- „Egy hétköznapi reggel" — animált, méretstabil munkanapló ---- */
  var MORNING_FEED = [
    { time: "07:12", agent: "SUN-TZU", hu: "Átnézett 4 versenytársat és 38 futó hirdetést. Megvan, mi működik.", en: "Reviewed 4 competitors and 38 live ads. You can see what is working.", chipHu: "Kész ✓", chipEn: "Done ✓" },
    { time: "07:26", agent: "AURORA", hu: "Leállított 3 hirdetést, amely 94 000 Ft-ot költött vásárlás nélkül.", en: "Paused 3 ads that spent 94,000 Ft without producing a purchase.", chipHu: "Éles ✓", chipEn: "Applied ✓" },
    { time: "07:41", agent: "CYRANO", hu: "9 hirdetésszöveg elkészült három különböző megközelítéssel.", en: "9 ad-copy variants are ready across three different approaches.", chipHu: "Átnézésre vár", chipEn: "Ready to review", wait: true },
    { time: "07:55", agent: "HERMESZ", hu: "A háromrészes kosárelhagyó levélsorozat időzítésre kész.", en: "The three-part abandoned-cart email sequence is ready to schedule.", chipHu: "Jóváhagyásra vár", chipEn: "Awaiting approval", wait: true },
    { time: "08:08", agent: "INCRESCO", hu: "A heti riport megmutatja, melyik csatorna hozta a bevétel 71%-át.", en: "The weekly report shows which channel produced 71% of revenue.", chipHu: "Kész ✓", chipEn: "Done ✓" }
  ];

  function feedAgentName(code) {
    for (var i = 0; i < AGENTS.length; i++) if (AGENTS[i].code === code) return AGENTS[i].name;
    return code === "SUN-TZU" ? "SUN TZU" : code;
  }

  function wireMorningFeed() {
    var host = document.querySelector("[data-gm-feed]");
    if (!host || !MORNING_FEED.length) return;
    var list = host.querySelector("[data-gm-feed-list]");
    var count = host.querySelector("[data-gm-feed-count]");
    var bar = host.querySelector("[data-gm-feed-progress]");
    if (!list) return;

    list.innerHTML = MORNING_FEED.map(function (row, i) {
      return '<li class="gm-feed__row' + (i === 0 ? " is-on" : "") + '" data-i="' + i + '">' +
        '<time datetime="' + esc(row.time) + '">' + esc(row.time) + '</time>' +
        '<img src="' + AV + esc(row.agent) + '.webp" width="34" height="34" alt="' + esc(feedAgentName(row.agent)) + '" loading="eager" decoding="async">' +
        '<span><b>' + esc(feedAgentName(row.agent)) + '</b><small>' + esc(EN ? row.en : row.hu) + '</small></span>' +
        '<i class="' + (row.wait ? "is-waiting" : "") + '">' + esc(EN ? row.chipEn : row.chipHu) + '</i></li>';
    }).join("");

    var items = list.querySelectorAll(".gm-feed__row");
    var shown = 1, timer = null;
    var windowSize = Math.max(1, Number(host.getAttribute("data-gm-feed-window")) || 3);

    function sizeWindow() {
      var width = list.getBoundingClientRect().width;
      if (!width) return;
      var max = 0;
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        var old = { display: item.style.display, position: item.style.position, visibility: item.style.visibility, width: item.style.width, blockSize: item.style.blockSize };
        item.style.display = "grid";
        item.style.position = "absolute";
        item.style.visibility = "hidden";
        item.style.width = width + "px";
        item.style.blockSize = "auto";
        max = Math.max(max, item.getBoundingClientRect().height);
        item.style.display = old.display;
        item.style.position = old.position;
        item.style.visibility = old.visibility;
        item.style.width = old.width;
        item.style.blockSize = old.blockSize;
      }
      var gap = parseFloat(getComputedStyle(list).rowGap) || 0;
      max = Math.ceil(max);
      list.style.setProperty("--gm-feed-row-h", max + "px");
      list.style.setProperty("--gm-feed-window-h", Math.ceil(max * windowSize + gap * (windowSize - 1)) + "px");
    }

    function render() {
      var from = Math.max(0, shown - windowSize);
      for (var i = 0; i < items.length; i++) {
        var on = i < shown && i >= from;
        items[i].classList.toggle("is-on", on);
        items[i].style.display = on ? "" : "none";
      }
      if (count) count.textContent = shown + " / " + MORNING_FEED.length;
      if (bar) bar.style.width = Math.round((shown / MORNING_FEED.length) * 100) + "%";
      host.setAttribute("data-gm-feed-shown", String(shown));
    }

    function tick() { shown = shown >= MORNING_FEED.length ? 1 : shown + 1; render(); }
    function start() {
      sizeWindow();
      render();
      if (REDUCE) { shown = MORNING_FEED.length; render(); return; }
      if (timer) clearInterval(timer);
      timer = setInterval(function () { if (!document.hidden) tick(); }, 2100);
    }

    host.addEventListener("gm-feed-tick", tick);
    var resizeTimer = null;
    window.addEventListener("resize", function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { sizeWindow(); render(); }, 120);
    });
    sizeWindow();
    render();

    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { if (entry.isIntersecting) { start(); io.disconnect(); } });
      }, { threshold: 0.25 });
      io.observe(host);
    } else {
      start();
    }
  }

  /* ---- Count-up ---- */
  function countUp(el, target, suffix) {
    if (REDUCE || !isFinite(target) || target <= 0) { el.textContent = fmtNum(target) + (suffix || ""); return; }
    var dur = 1100, start = null;
    function step(ts) {
      if (start === null) start = ts;
      var p = Math.min((ts - start) / dur, 1), e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmtNum(Math.round(target * e)) + (suffix || "");
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function wireProofbar() {
    /* 2026-11-03 (Tibor): a tény-doboz számai „pörögjenek fel”, amikor a doboz látszik. Egy figyelő a sorra
       (60 % látszik), a számok egymás után indulnak (120 ms), 1,6 s alatt, lassuló végével. A HTML-ben a végső
       érték áll (crawler, JS nélkül), az animáció csak a megjelenéskor nulláz; ezres tagolás nélkül, ahogy a
       végső szöveg („4400+”), így a szélesség nem ugrik. */
    var row = document.querySelector(".gm-proofbar__row") || document.querySelector(".gm-proofbar");
    if (!row) return;
    var items = [];
    row.querySelectorAll(".gm-proofbar__item strong").forEach(function (el) {
      var raw = el.textContent, m = raw.match(/^(\D*)(\d[\d\s]*)(.*)$/); if (!m) return;
      items.push({ el: el, raw: raw, pre: m[1], suf: m[3], target: parseInt(m[2].replace(/\s/g, ""), 10) });
    });
    if (!items.length || REDUCE || !("IntersectionObserver" in window)) return;
    function run() {
      items.forEach(function (it, i) {
        var t0 = null, dur = 1600, delay = i * 120;
        it.el.textContent = it.pre + "0" + it.suf;
        function st(ts) {
          if (t0 === null) t0 = ts + delay;
          var p = Math.max(0, Math.min((ts - t0) / dur, 1)), e = 1 - Math.pow(1 - p, 4);
          it.el.textContent = p < 1 ? it.pre + Math.round(it.target * e) + it.suf : it.raw;
          if (p < 1) requestAnimationFrame(st);
        }
        requestAnimationFrame(st);
      });
    }
    var io = new IntersectionObserver(function (es) {
      if (es.some(function (en) { return en.isIntersecting; })) { run(); io.disconnect(); }
    }, { threshold: 0.6 });
    io.observe(row);
  }

  /* ---- Mission Control kártyák ---- */
  function renderAgents() {
    var host = document.getElementById("gm-mc-grid"); if (!host) return;
    var html = "";
    AGENTS.forEach(function (a, i) {
      var soon = a.status === "soon";
      // A magyar oldalon a státusz-badge is magyarul szól — a látogató magyar,
      // a „NOMINAL"/„STANDBY" neki üres zaj. Az angol oldalon marad az eredeti.
      var statusCls = soon ? "soon" : "live", statusTxt = soon ? tr("HAMAROSAN", "STANDBY") : tr("AKTÍV", "NOMINAL");
      var role = EN ? a.roleEn : a.role, task = EN ? a.currentTaskEn : a.currentTask;
      var label = a.name || a.code;   // megjelenítendő (ékezetes) név; a.code marad az ASCII fájl-/adatkulcs
      if (V5) {
        // V5 portrékártya (Figma 1387:1563): 208 px-es kép halványkék alapon, alatta név és szerep;
        // számsor, diagram és státusz nélkül, a kiemelés hoverre jön (v5.css).
        html += '<button type="button" class="gm-agent gm-agent--v5' + (soon ? " is-soon" : "") + '" data-code="' + esc(a.code) + '" data-cat="' + esc((a.cats || [a.cat]).join("|")) + '">';
        html += '<span class="gm-agent__av"><img src="' + esc(AV + "lg/" + a.code + ".webp") + '" alt="' + esc(label + " – " + role) + '" loading="lazy" decoding="async" width="416" height="416"></span>';
        html += '<span class="gm-agent__code">' + esc(label) + '</span>';
        html += '<span class="gm-agent__role">' + esc(role) + '</span>';
        html += '</button>';
        return;
      }
      html += '<button type="button" class="gm-agent' + (soon ? " is-soon" : "") + '" data-code="' + esc(a.code) + '" data-cat="' + esc((a.cats || [a.cat]).join("|")) + '" style="--c:' + esc(a.color) + '">';
      html += '<span class="gm-agent__top">';
      html += '<span class="gm-agent__av"><img src="' + esc(a.avatar || AV + a.code + '.webp') + '" alt="' + esc(label + " – " + role) + '" loading="lazy" width="60" height="60"></span>';
      html += '<span class="gm-agent__meta"><span class="gm-agent__code">' + esc(label) + ' <span class="gm-status gm-status--' + statusCls + '">' + statusTxt + '</span></span>';
      html += '<span class="gm-agent__role">' + esc(role) + '</span></span>';
      html += '</span>';
      html += '<canvas class="gm-agent__viz" data-viz="' + esc(vizOf(a.code, a.vizType)) + '" aria-hidden="true"></canvas>';
      html += '<span class="gm-agent__task"><span class="gm-caret">▸</span><span>' + esc(task) + '</span></span>';
      html += '<span class="gm-agent__metrics">';
      (a.metrics || []).slice(0, 2).forEach(function (mt) {
        html += '<span class="gm-agent__metric"><b data-target="' + mt.target + '" data-suffix="' + esc(mt.suffix || "") + '">0</b><span>' + esc(EN ? (mt.labelEn || mt.label) : mt.label) + '</span></span>';
      });
      html += '</span>';
      html += '<span class="gm-agent__open">SPEC ▸</span>';
      html += '</button>';
    });
    host.innerHTML = html;

    // viz mount + metric count-up (lazy, amikor látszik)
    host.querySelectorAll(".gm-agent").forEach(function (card, i) {
      var cv = card.querySelector(".gm-agent__viz");
      var a = AGENTS[i];
      if (cv && window.GM_Dashboards) window.GM_Dashboards.mount(cv, cv.getAttribute("data-viz"), a.color, i, speedOf(a.code));
    });
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          if (!en.isIntersecting) return;
          en.target.querySelectorAll("b[data-target]").forEach(function (b) {
            countUp(b, parseInt(b.getAttribute("data-target"), 10), b.getAttribute("data-suffix"));
          });
          io.unobserve(en.target);
        });
      }, { threshold: 0.4 });
      host.querySelectorAll(".gm-agent").forEach(function (c) { io.observe(c); });
    }

    host.querySelectorAll(".gm-agent").forEach(function (card) {
      card.addEventListener("click", function () { openModal(card.getAttribute("data-code")); });
    });
  }

  /* ---- A munkaköri blokk szakember-kártyái ----
     Ugyanazt az adatlapot nyitják, mint a teljes csapatrács. A data-code-ot az
     avatar kanonikus ASCII fájlnevéből képezzük, így a látható ékezetes név és
     az AGENTS adatkulcsa nem tud szétcsúszni. */
  function wireRoleReliefPeople() {
    document.querySelectorAll("#munkakorok .gm-relief-person").forEach(function (card) {
      var img = card.querySelector("img");
      var code = img ? (img.getAttribute("src") || "").split("/").pop().replace(/\.webp$/i, "") : "";
      if (!code || !AGENTS.some(function (agent) { return agent.code === code; })) return;
      var label = card.querySelector("b");
      card.setAttribute("data-code", code);
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("aria-haspopup", "dialog");
      card.setAttribute("aria-label", (label ? label.textContent : code) + " csapattag részleteinek megnyitása");
      card.addEventListener("click", function () { openModal(code); });
      card.addEventListener("keydown", function (event) {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        openModal(code);
      });
    });
  }

  /* ---- Filter chipek (Flip) ---- */
  function wireFilters() {
    var chips = document.querySelectorAll(".gm-chip"); if (!chips.length) return;
    var cards = Array.prototype.slice.call(document.querySelectorAll(".gm-agent"));
    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        chips.forEach(function (c) { c.classList.remove("is-active"); });
        chip.classList.add("is-active");
        var cat = chip.getAttribute("data-cat");
        var state = (Flip && !REDUCE) ? Flip.getState(cards) : null;
        cards.forEach(function (c) {
          var show = cat === "all" || c.getAttribute("data-cat").split("|").indexOf(cat) !== -1;
          c.style.display = show ? "" : "none";
        });
        if (state) Flip.from(state, { duration: 0.5, ease: "power2.out", scale: true, absolute: true, onEnter: function (els) { return gsap.fromTo(els, { opacity: 0, scale: 0.8 }, { opacity: 1, scale: 1, duration: 0.4 }); }, onLeave: function (els) { return gsap.to(els, { opacity: 0, scale: 0.8, duration: 0.3 }); } });
      });
    });
  }

  /* ---- Spec-sheet modal ---- */
  var modal = document.getElementById("gm-modal");
  var lastFocus = null;
  var specialistOpens = 0;
  function openModal(code) {
    lastFocus = document.activeElement;
    var a = AGENTS.filter(function (x) { return x.code === code; })[0]; if (!a || !modal) return;
    // MIÉRT MÉRJÜK: a csapatrács a landoló legtöbbet nyitogatott felülete, és a
    // termékfejlesztésnek is ez a legjobb inputja — melyik szakember érdekli
    // ténylegesen a vevőt a vásárlás ELŐTT. Ma erről nulla adatunk van.
    // Metára CSAK az ELSŐ nyitás megy látogatónként: a kártyákat sorban szokás
    // végignézni, tehát a 6. megnyitás már nem új szándék, csak böngészés.
    specialistOpens += 1;
    signal("gm_specialist_open", {
      specialist_code: a.code, specialist_name: a.name || a.code, specialist_open_order: specialistOpens
    }, {
      meta: specialistOpens === 1 ? "SpecialistOpen" : null,
      clarityKey: "specialist_open", clarityValue: a.code
    });
    var panel = modal.querySelector(".gm-modal__panel");
    panel.style.setProperty("--c", a.color);
    modal.querySelector(".gm-modal__av img").src = a.avatar || AV + a.code + ".webp";
    var role = EN ? a.roleEn : a.role;
    modal.querySelector(".gm-modal__title h3").textContent = a.name || a.code;
    modal.querySelector(".gm-modal__title p").textContent = role;
    modal.querySelector(".gm-modal__benefit").textContent = EN ? a.benefitEn : a.benefit;
    var prof = EN ? a.profileEn : a.profile;
    var helpUl = modal.querySelector(".gm-modal__help");
    if (prof && helpUl) {
      // Szakember-adatlap: „Miben segít?" + „Milyen tudás van mögötte?" (data.js GM_PROFILE)
      var li = function (arr) { return arr.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join(""); };
      helpUl.innerHTML = li(prof.help || []);
      var basis = prof.experts
        ? "<strong>" + prof.experts + " szakértő " + esc(prof.sources) + "</strong> táplálkozik, olyan témákban, mint:"
        : esc(prof.basis) + tr(", olyan témákban, mint:", ", covering:");
      modal.querySelector(".gm-modal__basis").innerHTML = basis;
      modal.querySelector(".gm-modal__topics").innerHTML = li(prof.topics || []);
    } else {
      // Tartalék (EN oldal / profil nélküli tag): a korábbi spec-lap, ha a markupban van.
      var specEl = modal.querySelector(".gm-spec");
      if (specEl) {
        var soon = a.status === "soon";
        var spec = (EN ? a.specEn : a.spec) || {};
        var rows = "";
        rows += '<dt>' + tr("Státusz", "Status") + '</dt><dd class="is-accent">' + (soon ? tr("HAMAROSAN", "STANDBY · soon") : tr("AKTÍV", "NOMINAL · active")) + '</dd>';
        rows += '<dt>' + tr("Aktuális feladat", "Current task") + '</dt><dd>' + esc(EN ? a.currentTaskEn : a.currentTask) + '</dd>';
        rows += '<dt>' + tr("Folyamat", "Pipeline") + '</dt><dd>' + esc(spec.pipeline || "–") + '</dd>';
        rows += '<dt>' + tr("Ütem", "Cadence") + '</dt><dd>' + esc(spec.cadence || "–") + '</dd>';
        rows += '<dt>' + tr("Ütemező", "Scheduler") + '</dt><dd>' + esc(spec.scheduler || "–") + '</dd>';
        specEl.innerHTML = rows;
      }
    }

    var proofWrap = modal.querySelector(".gm-modal__proofzone");
    if (prof && !a.proof) {
      proofWrap.innerHTML = "";
    } else if (a.proof) {
      proofWrap.innerHTML = '<div class="gm-modal__prooflabel">' + tr("Így néz ki, amit kapsz", "Here's what you get") + '</div>' + proofMarkup(a);
    } else {
      proofWrap.innerHTML = '<div class="gm-modal__prooflabel">' + tr("Mit csinál a gyakorlatban", "What it does in practice") + '</div><div class="gm-modal__placeholder">' + esc(role.charAt(0).toUpperCase() + role.slice(1)) + tr(" – éles mintát a képzésben kapsz.", " – you get a live sample in the course.") + '</div>';
    }
    modal.classList.add("is-open");
    document.body.style.overflow = "hidden";
    if (gsap && !REDUCE) gsap.fromTo(panel, { y: 30, opacity: 0, scale: 0.97 }, { y: 0, opacity: 1, scale: 1, duration: 0.4, ease: "power3.out" });
    modal.querySelector(".gm-modal__close").focus();
  }
  // A minta típusa a kiterjesztésből jön: .mp4 → loopoló videó (plakáttal), .html → a
  // munkaállomás animált demója (önskálázó iframe), minden más → kép (2026-10-05).
  function proofMarkup(a) {
    var src = a.proof, alt = esc(a.code + (EN ? " sample output" : " minta-kimenet"));
    if (/\.mp4$/.test(src)) {
      var poster = src.replace(/\.mp4$/, "-poster.webp");
      return '<video class="gm-modal__proof gm-modal__proof--video" src="' + esc(src) + '" poster="' + esc(poster) + '"' + (REDUCE ? " controls" : " autoplay") + ' muted loop playsinline preload="metadata" aria-label="' + alt + '"></video>';
    }
    if (/\.html$/.test(src)) {
      return '<div class="gm-modal__proof gm-modal__proof--demo" style="aspect-ratio:' + esc(a.proofRatio || "1070 / 720") + '"><iframe src="' + esc(src) + '" title="' + alt + '" loading="lazy" scrolling="no"></iframe></div>';
    }
    return '<img class="gm-modal__proof" src="' + esc(src) + '" alt="' + alt + '" loading="lazy">';
  }
  function closeModal() {
    if (!modal) return;
    modal.classList.remove("is-open"); document.body.style.overflow = "";
    // a videó / demó ne fusson tovább a háttérben
    var pz = modal.querySelector(".gm-modal__proofzone"); if (pz) pz.innerHTML = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  if (modal) {
    modal.querySelector(".gm-modal__close").addEventListener("click", closeModal);
    modal.querySelector(".gm-modal__backdrop").addEventListener("click", closeModal);
    // belső linkre kattintva (CTA) zárjon, hogy a horgony-görgetés látszódjon
    modal.querySelectorAll(".gm-modal__cta a").forEach(function (a) { a.addEventListener("click", closeModal); });
    document.addEventListener("keydown", function (e) {
      if (!modal.classList.contains("is-open")) return;
      if (e.key === "Escape") { closeModal(); return; }
      if (e.key === "Tab") { // egyszerű fókusz-csapda
        var f = modal.querySelectorAll('a[href], button:not([disabled])');
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  /* ---- GSAP scroll-animációk ---- */
  // Reveal-effekt ELTÁVOLÍTVA (lassúnak érződött): a blokkok azonnal láthatóak.
  // Az .is-in-t mégis hozzáadjuk, mert a .gm-dash__bars (riport-oszlopok) CSS-e arra épül.
  // 2026-08-05: ez KIVÁLT a gsap-ágból — nem függhet egy lustán töltődő vendor-fájltól,
  // különben a riport-oszlopok addig összecsuklott állapotban állnának.
  function applyRevealState() {
    document.querySelectorAll(".gm-reveal").forEach(function (el) { el.classList.add("is-in"); });
  }

  function wireScrollAnims() {
    if (!gsap || !ST || REDUCE) return;
    gsap.registerPlugin(ST, Flip);
    document.documentElement.classList.add("gm-anim-ready");

    // hero copy parallax + 3D scroll-átadás
    var hero = document.getElementById("hero");
    if (hero) {
      gsap.to(".gm-hero__copy", { yPercent: -18, opacity: 0.2, ease: "none",
        scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true } });
      ST.create({ trigger: hero, start: "top top", end: "bottom top", scrub: true,
        onUpdate: function (self) { if (window.__gmHero) window.__gmHero.setScroll(self.progress); } });
    }

    // orchestration lépések — pin/scrub effekt ELTÁVOLÍTVA (folytonos, hagyományos görgetés).
    // A lépések alapból teljesen láthatóak (index.html: nincs rajtuk opacity:.25).
  }

  /* ---- Sticky header + mobil CTA ---- */
  function wireScrollState() {
    var header = document.getElementById("gm-header"), sticky = document.getElementById("gm-sticky-cta"),
        hero = document.getElementById("hero"), pricing = document.getElementById("arazas"),
        finalCta = document.getElementById("csatlakozas");
    function onScroll() {
      var y = window.pageYOffset || 0;
      if (header) header.classList.toggle("is-stuck", y > 24);
      if (sticky && hero) {
        var pastHero = y > hero.offsetTop + hero.offsetHeight - 160;
        var atPricing = pricing && pricing.getBoundingClientRect().top < window.innerHeight * 0.9 && pricing.getBoundingClientRect().bottom > 0;
        // a záró CTA-blokknál és az alatta lévő láblécnél se duplázzon / takarjon (2026-10-05)
        var atFinal = finalCta && finalCta.getBoundingClientRect().top < window.innerHeight * 0.9;
        sticky.classList.toggle("is-visible", pastHero && !atPricing && !atFinal);
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
  }
  function wireSmoothScroll() {
    document.querySelectorAll('.gm-lp a[href^="#"]').forEach(function (a) {
      a.addEventListener("click", function (ev) {
        var id = a.getAttribute("href"); if (id.length < 2) return;
        var t = document.querySelector(id); if (!t) return;
        ev.preventDefault(); t.scrollIntoView({ behavior: REDUCE ? "auto" : "smooth", block: "start" }); history.replaceState(null, "", id);
        // A görgetés közben betöltődő (lusta) tartalom eltolhatja a célt — a végén egyszer utánaigazítunk.
        var settle = function () {
          window.removeEventListener("scrollend", settle);
          var off = t.getBoundingClientRect().top - (parseFloat(getComputedStyle(t).scrollMarginTop) || 0);
          if (Math.abs(off) > 4) t.scrollIntoView({ behavior: "auto", block: "start" });
        };
        if ("onscrollend" in window) window.addEventListener("scrollend", settle); else setTimeout(settle, 900);
      });
    });
  }
  /* ---- Viselkedés-jelzés: GA4 + Meta + Clarity + dataLayer ----
   * KÖZÖS jelzőfüggvény a nem-konverziós eseményekhez. Négy csatorna, mindegyik
   * más munkára — és szándékosan NEM mind a négyre megy minden jel:
   *
   * · **dataLayer** — mindig. Ez a nyers csatorna: a GTM-ből bárhova
   *   továbbköthető később anélkül, hogy a landolóhoz hozzá kellene nyúlni.
   * · **GA4** (`gtag('event', …)` `send_to`-val) — mindig. Egyedi esemény, NEM
   *   kulcsesemény: az elemzés helye, de a konverziós riportot nem hígítja.
   *   Az Ads-optimalizálásba sem szól bele, mert `conversion`-t nem küldünk.
   * · **Meta Pixel** (`trackCustom`) — CSAK a hirdetési szempontból értékes,
   *   ALACSONY darabszámú jelekre (`meta` mező). Ez a szűrés nem óvatosság,
   *   hanem üzemtan: a szekció-nézettség látogatónként ~12-szer sülne el, és
   *   egy ilyen mennyiségű egyedi esemény a Meta-oldalon zaj, nem célközönség.
   *   Amit átadunk, abból viszont VALÓDI remarketing-közönség épül: „megnyitotta
   *   az árazási kifogást, de nem vásárolt".
   * · **Clarity-címke** — a FELVÉTELT teszi szűrhetővé: „mutasd azokat, akik a
   *   »költhet a pénzemből« kérdést nyitották meg". Ebből kiderül, mi állította
   *   meg őket; a puszta darabszámból nem.
   *
   * Nem lassíthat: nincs új script-betöltés, nincs `scroll`-figyelő, minden
   * listener passzív vagy IntersectionObserver, és egyik hívásra sem VÁRUNK —
   * ha egy címke nincs betöltve, a jel némán kimarad (`typeof` őr + try/catch).
   */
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


  /* ── Menedzselt szint: érdeklődés-űrlap ────────────────────────────────────
   *
   * Az űrlap JS NÉLKÜL is működik: sima POST a végpontra, ami 302-vel viszi
   * tovább a látogatót. A JS csak annyit tesz hozzá, hogy a lap nem ugrik el —
   * a visszajelzés az űrlap HELYÉN jelenik meg —, és hogy mérünk.
   *
   * FAIL-OPEN a vevő felé: ha a fetch elhasal (hálózat, CORS, bármi), NEM
   * nyelünk el semmit — engedjük a natív beküldést, hogy a vevő útja akkor is
   * végigmenjen, ha a mi rétegünk hibázik.
   */
  function wireManagedForm() {
    // A szekció LÁTHATÓSÁGA, nem a DOM-beli léte: a lap alján ülő blokkot a
    // látogatók nagy része sosem éri el, és ezt tudni kell a konverzió mellé.
    // (2026-10-02: az űrlap helyén konzultáció-foglalás áll, ezért a láthatóság-mérés
    // az űrlap-ellenőrzés ELŐTT fut — különben űrlap nélkül elveszne.)
    var section = document.getElementById("managed");
    if (section && "IntersectionObserver" in window) {
      var seen = false;
      var io2 = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting || seen) return;
          seen = true;
          io2.disconnect();
          signal("gm_managed_view", { section: "managed" }, { meta: "ManagedTierViewed" });
        });
      }, { threshold: 0.35 });
      io2.observe(section);
    }

    var form = document.getElementById("gm-managed-form");
    if (!form) return;
    var err = document.getElementById("gm-managed-err");
    var started = false;

    form.addEventListener("input", function () {
      if (started) return;
      started = true;
      signal("gm_managed_start", { form: "managed-interest" }, {});
    });

    form.addEventListener("submit", function (ev) {
      if (!form.reportValidity()) { ev.preventDefault(); return; }
      ev.preventDefault();
      var btn = form.querySelector("button[type=submit]");
      if (btn) { btn.disabled = true; }
      if (err) { err.hidden = true; }

      fetch(form.getAttribute("action"), {
        method: "POST",
        body: new FormData(form),
        headers: { "Accept": "application/json", "X-Requested-With": "fetch" },
        credentials: "same-origin"
      }).then(function (r) {
        return r.json().catch(function () { return { ok: r.ok }; });
      }).then(function (data) {
        if (!data || !data.ok) throw new Error((data && data.error) || "failed");
        signal("gm_managed_submit", { form: "managed-interest" }, { meta: "Lead" });
        var done = document.createElement("div");
        done.className = "gm-form__done";
        done.setAttribute("role", "status");
        var h = document.createElement("h3");
        h.textContent = form.dataset.doneTitle || "Köszönjük – megkaptuk.";
        var pEl = document.createElement("p");
        pEl.textContent = form.dataset.doneText || "";
        done.appendChild(h);
        done.appendChild(pEl);
        if (data.booking_url) {
          var a = document.createElement("a");
          a.className = "gm-btn gm-btn--gold";
          a.href = data.booking_url;
          a.target = "_blank";
          a.rel = "noopener";
          a.setAttribute("data-gm-cta", "managed-booking");
          a.textContent = form.dataset.doneCta || "Időpontot foglalok";
          done.appendChild(a);
        }
        form.parentNode.replaceChild(done, form);
      }).catch(function () {
        // A mi hibánk nem a vevő hibája: visszaadjuk a gombot, és kimondjuk,
        // mi történt — nem hagyjuk néma, letiltott gombbal állni.
        if (btn) { btn.disabled = false; }
        if (err) {
          err.textContent = form.dataset.errText || "Nem sikerült elküldeni. Kérlek, próbáld újra.";
          err.hidden = false;
        }
      });
    });
  }

  function wireFaq() {
    var items = document.querySelectorAll(".gm-faq__item");
    var opened = 0;
    items.forEach(function (item) {
      item.addEventListener("toggle", function () {
        if (!item.open) return;
        items.forEach(function (o) { if (o !== item) o.open = false; });
        // MIÉRT MÉRJÜK: a GYIK a fizetés előtti utolsó kifogás-felület, és eddig
        // NÉMA volt — nem tudtuk, melyik kérdés állítja meg a vevőt, tehát a
        // következő copy-kör találgatásból dolgozott volna. A `faq_id` STABIL
        // azonosító (content/faq.*.json), nem a kérdés szövege: egy fogalmazási
        // javítás nem esik szét a riportban két külön sorra.
        opened += 1;
        var q = item.querySelector("summary");
        var id = item.getAttribute("data-faq-id") || "?";
        // Metára IS megy: egy megnyitott GYIK-tétel kimondott kifogás, tehát a
        // legpontosabb remarketing-jelünk a vásárlás előtti pillanatból — az
        // „árazást nézte" közönségre más hirdetés való, mint a „biztonságot".
        signal("gm_faq_open", {
          faq_id: id,
          faq_category: item.getAttribute("data-faq-cat") || null,
          faq_question: q ? (q.textContent || "").trim() : null,
          faq_open_order: opened
        }, { meta: "FAQOpen", clarityKey: "faq_open", clarityValue: id });
      });
    });
  }

  /* ---- Szekció-láthatóság: meddig jutott el a látogató ----
   * Ez váltja ki a klasszikus 25/50/75/100%-os görgetés-mérést, és többet mond
   * nála: a százalék az oldal HOSSZÁTÓL függ (egy szekció betoldásától
   * elcsúszik minden korábbi adat), a szekció-azonosító viszont ugyanaz marad.
   * Így megválaszolható a landoló legfontosabb kérdése: hányan érnek el
   * egyáltalán az árazásig — és melyik szekció előtt fordulnak vissza.
   *
   * Egy megfigyelő, szekciónként EGY jel, találat után azonnal `unobserve`:
   * a fő szálon mérhetetlen a költsége.
   *
   * ☠️ MIÉRT SÁV (`rootMargin`) ÉS NEM KÜSZÖB (`threshold`) — mérve, nem elméletben.
   * Az első változat `threshold: 0.35`-tel indult, ami egy rövid szekción helyes.
   * Csakhogy az `IntersectionRatio` a CÉLELEM területéhez viszonyít, a landoló
   * szekciói pedig sokszorosan magasabbak a képernyőnél: `use-casek` 11 351 px,
   * `gyik` 6 606 px, `arazas` 4 958 px. Egy 800 px-es ablakban az `arazas` 35%-a
   * 1 735 px — SOHA nem fér bele, tehát a jel sosem sült volna el. Pont a
   * legfontosabb szekciókról maradtunk volna némák, miközben a rövid `hero`-ra
   * működik: a mérés „félig jó" lett volna, ami rosszabb a nyilvánvalóan rossznál.
   * A sávos megoldás magasság-független: a szekció akkor számít megnézettnek, ha
   * belelóg a képernyő középső 50%-ába. */
  function wireSectionViews() {
    var secs = document.querySelectorAll("section[id]");
    if (!secs.length || !("IntersectionObserver" in window)) return;
    var seen = 0;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        seen += 1;
        signal("gm_section_view", { section_id: e.target.id, section_order: seen });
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

  /* ---- Főmenü (fejléc, 17/#4558, Károly 2026-12-07) ----
   * A nyitás/zárás NATÍV (Popover API): JS nélkül is teljes, Esc-re és kívülre kattintásra
   * zár, a felső rétegben ül. Itt csak három dolog kerül rá:
   *  · `aria-expanded` a gombon (a popover ezt nem tükrözi magától);
   *  · tartalék a Popover API nélküli böngészőre (osztály-kapcsoló, ugyanazzal a viselkedéssel);
   *  · az aktív szekció jelölése (`aria-current`) IntersectionObserverrel, görgetés-figyelő nélkül.
   * Mérés: minden menüpont `gm_nav_click` (a régi menü eseményneve maradt), `nav_place` = header
   * (kiírt sor) | menu (nyitott mobilpanel) | footer. Az „Árak” pont a Meta próba-jelet
   * (`gm_trial_pricing_click`) is viszi. A „Konzultáció” menüpont is `gm_nav_click`, a foglaló
   * megnyitását pedig a `wireConsult` méri (`gm_consult_open`). */
  function wireHeaderNav() {
    var nav = document.getElementById("gm-nav");
    if (!nav) return;
    var panel = document.getElementById("gm-nav-panel");
    var btn = nav.querySelector(".gm-nav__toggle");
    var native = !!(panel && typeof panel.showPopover === "function");
    var desktop = window.matchMedia("(min-width: 1024px)");
    function isOpen() { return native ? panel.matches(":popover-open") : panel.classList.contains("is-open"); }
    function close() {
      if (!isOpen()) return;
      if (native) panel.hidePopover(); else { panel.classList.remove("is-open"); btn.setAttribute("aria-expanded", "false"); }
    }
    if (native) {
      // A `beforetoggle` szinkron fut, így az aria-expanded már a nyitás pillanatában igaz
      // (a `toggle` csak a következő taszkban jönne); régebbi böngészőben a `toggle` pótolja.
      var sync = function (ev) { btn.setAttribute("aria-expanded", String(ev.newState === "open")); };
      panel.addEventListener("beforetoggle", sync);
      panel.addEventListener("toggle", function (ev) {
        sync(ev);
        if (ev.newState === "open") trackInteraction("gm_nav_open", { nav_place: "menu" });
      });
    } else if (btn) {
      nav.classList.add("gm-nav--nopopover");
      btn.addEventListener("click", function () {
        var open = !panel.classList.contains("is-open");
        panel.classList.toggle("is-open", open);
        btn.setAttribute("aria-expanded", String(open));
        if (open) trackInteraction("gm_nav_open", { nav_place: "menu" });
      });
      document.addEventListener("click", function (ev) { if (!nav.contains(ev.target)) close(); });
      document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && isOpen()) { close(); btn.focus(); } });
    }
    // Desktopra váltáskor a nyitott mobilpanel ne ragadjon a felső rétegben.
    if (desktop.addEventListener) desktop.addEventListener("change", function (e) { if (e.matches) close(); });

    [].slice.call(nav.querySelectorAll(".gm-nav__link")).forEach(function (a) {
      a.addEventListener("click", function () {
        var href = a.getAttribute("href");
        trackInteraction("gm_nav_click", { nav_target: href, nav_label: (a.textContent || "").trim(), nav_place: isOpen() ? "menu" : "header" });
        if (href === "#arazas") trialMetaSignal("gm_trial_pricing_click", "nav-arazas");
        // A konzultáció-pont a foglaló dialógust nyitja: a panelt a `wireConsult` zárja (a helyet is ő méri).
        if (!a.hasAttribute("data-gm-consult")) close();
      });
    });
    var links = [].slice.call(nav.querySelectorAll('.gm-nav__link[href^="#"]'));

    // Aktív szekció: a viewport középső sávját metsző szekció kapja az `aria-current`-et.
    if (!("IntersectionObserver" in window)) return;
    var byId = {};
    links.forEach(function (a) { byId[a.getAttribute("href").slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var a = byId[e.target.id];
        if (!a) return;
        if (e.isIntersecting) {
          links.forEach(function (o) { if (o !== a) { o.removeAttribute("aria-current"); o.classList.remove("is-active"); } });
          a.setAttribute("aria-current", "true");
          a.classList.add("is-active");
        } else if (a.classList.contains("is-active")) {
          a.removeAttribute("aria-current");
          a.classList.remove("is-active");
        }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    Object.keys(byId).forEach(function (id) { var s = document.getElementById(id); if (s) io.observe(s); });
  }

  /* A lábléc linkjei (köztük a régi menüből költözött pontok): ugyanaz a `gm_nav_click`, `nav_place: footer`.
   * A `nav_label` a régi menü formáját követi (a teljes szöveg), hogy a riport-sor ne szakadjon. */
  function wireFooterNav() {
    if (EN) return; // csak a magyar ág (Károly, 2026-11-27): az angol oldal mérése változatlan marad
    document.querySelectorAll(".gm-footer a[href]").forEach(function (a) {
      if (a.hasAttribute("data-gm-consult") || a.hasAttribute("data-gm-login")) return;
      a.addEventListener("click", function () {
        trackInteraction("gm_nav_click", { nav_target: a.getAttribute("href"), nav_label: (a.textContent || "").trim(), nav_place: "footer" });
      });
    });
  }

  /* Meta próba-jel (a `track()` régi ágából kiemelve, hogy a menü „Árak” pontja is használhassa). */
  function trialMetaSignal(name, ctaType) {
    if (typeof window.gmTrialMetaAdsAllowed !== "function" || !window.gmTrialMetaAdsAllowed()) return;
    try {
      var p = { cta_type: ctaType };
      if (!trackGtm("metaTrial", name, p) && typeof window.fbq === "function") window.fbq("trackSingleCustom", "1866401038098751", name, p);
    } catch (e) {}
  }

  /* ---- Belépés (17/#4558) ----
   * Ugyanazon a lapon a tudástár /fiokom/ oldalára visz (kijelentkezve belépőlap, belépve a fiók).
   * Mérés: `gm_login_click` (GA4 + Meta egyedi `LoginClick` + Clarity + szerveres számláló), és a régi
   * menü „Fiókom”/„Tudástár belépés” pontjainak sora miatt `gm_nav_click` is. A `returning_customer`
   * BELÉPÉSI SZÁNDÉK-jelző (nem igazolt vevő): a hirdetési hozzájárulás mellett a böngészőben marad,
   * és a további oldalbetöltéseken a dataLayerbe kerül (GTM: felhasználói tulajdonság, közönség-kizárás). */
  var RETURNING_KEY = "gm_returning_customer";
  function wireLogin() {
    try {
      if (localStorage.getItem(RETURNING_KEY) === "1") {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push({ returning_customer: "1" });
      }
    } catch (e) {}
    document.querySelectorAll("[data-gm-login]").forEach(function (a) {
      a.addEventListener("click", function () {
        try { if (trackingStorageAllowed()) localStorage.setItem(RETURNING_KEY, "1"); } catch (e) {}
        var panel = a.closest && a.closest("[popover]");
        var inMenu = false;
        try { inMenu = !!panel && panel.matches(":popover-open"); } catch (e) {}
        trackInteraction("gm_nav_click", { nav_target: a.getAttribute("href"), nav_label: (a.textContent || "").trim(), nav_place: inMenu ? "menu" : a.getAttribute("data-gm-login") });
        signal("gm_login_click", { placement: a.getAttribute("data-gm-login"), returning_customer: "1" },
          { meta: "LoginClick", clarityKey: "login", clarityValue: a.getAttribute("data-gm-login") });
      });
    });
  }

  /* ---- Ingyenes konzultáció: TidyCal-foglaló a landolón belül (17/#4558) ----
   * A gomb natív <dialog>-ban nyitja a TidyCal HIVATALOS beágyazását (`embed.js`, csak megnyitáskor
   * töltődik). A foglalás végét a TidyCal `bookingComplete` postMessage-e jelzi — ezt csak a beágyazás
   * küldi, közvetlen linknél nem —, tehát a böngészős foglalásmérés EZEN az úton áll.
   * Források: help.tidycal.com/article/141 (embed + postMessage), /article/1103 (webhook, 2. fázis).
   *
   * Események (mind dataLayer + GTM; a GTM a fő út, a közvetlen gtag/fbq csak tartalék):
   *  · `gm_consult_open`  {placement}          GA4 + Meta szabványos `Contact` + Clarity + számláló
   *  · `consultation_booked` {booking_id, …}   GA4 kulcsesemény + Meta `Schedule` + Google Ads
   *                                            „Konzultáció foglalás” (másodlagos, 10 000 Ft, Károly 12-07)
   *                                            + Clarity + számláló. Ismétlésvédelem: event_id =
   *                                            `tidycal_<booking.id>`, és egy foglalás csak egyszer tüzel.
   *  · `gm_consult_close` {placement, booked, open_ms}  a lemorzsolódás mérése
   *  · `gm_consult_fallback`                   az „új lapon” tartalék-link
   * Ha a <dialog> nem támogatott, a link a natív módon új lapon nyílik (mérés: `gm_consult_open`,
   * `mode: new_tab`); ott a foglalást a szerveres webhook méri (2. fázis). */
  var CONSULT_VALUE = 10000; // Ft, Károly 2026-12-07: a foglalás→vásárlás arány mérése után újraszámolandó
  var CONSULT_PATH = "team/genmarketer/ai-intro-meeting-30p";
  function wireConsult() {
    var links = document.querySelectorAll("[data-gm-consult]");
    var dlg = document.getElementById("gm-consult");
    if (!links.length) return;
    var canDialog = !!(dlg && typeof dlg.showModal === "function");
    var body = dlg && dlg.querySelector("[data-gm-consult-body]");
    var placement = null, openedAt = 0, bookedThisOpen = false, embedLoaded = false;
    function loadEmbed() {
      if (embedLoaded || !body) return;
      embedLoaded = true;
      var holder = document.createElement("div");
      holder.className = "tidycal-embed";
      holder.setAttribute("data-path", CONSULT_PATH);
      body.appendChild(holder);
      var s = document.createElement("script");
      s.src = "https://asset-tidycal.b-cdn.net/js/embed.js";
      s.async = true;
      document.body.appendChild(s);
    }
    function consultPayload(extra) {
      return Object.assign({ placement: placement || "unknown", consult_type: "ai_intro_30" }, extra || {});
    }
    links.forEach(function (a) {
      if (canDialog) {
        a.setAttribute("aria-haspopup", "dialog");
        var sr = a.querySelector(".gm-sr");
        if (sr) sr.remove();
        a.removeAttribute("target");
      }
      a.addEventListener("click", function (ev) {
        placement = a.getAttribute("data-gm-consult");
        // A mobil menüpanelből nyitva a hely „menu”, és a panel bezárul, hogy a dialógus után ne maradjon nyitva.
        var panel = a.closest && a.closest(".gm-nav__panel");
        if (panel) {
          var open = false;
          try { open = panel.matches(":popover-open"); } catch (_) {}
          if (open) { placement = "menu"; try { panel.hidePopover(); } catch (_) {} }
          else if (panel.classList.contains("is-open")) {
            placement = "menu";
            panel.classList.remove("is-open");
            var t = document.querySelector(".gm-nav__toggle");
            if (t) t.setAttribute("aria-expanded", "false");
          }
        }
        var eid = eventId("contact", "consult");
        var payload = consultPayload({ event_id: eid, mode: canDialog ? "dialog" : "new_tab" });
        signal("gm_consult_open", payload, { clarityKey: "consult", clarityValue: "open_" + placement });
        try {
          if (!trackGtm("meta", "Contact", { content_name: "AI Intro Meeting (30p)" }, eid) && typeof window.fbq === "function") {
            window.fbq("track", "Contact", { content_name: "AI Intro Meeting (30p)" }, { eventID: eid });
          }
        } catch (e) {}
        if (!canDialog) return; // natív link, új lapon
        ev.preventDefault();
        loadEmbed();
        openedAt = Date.now();
        bookedThisOpen = false;
        dlg.showModal();
      });
    });
    if (!canDialog) return;
    dlg.querySelector("[data-gm-consult-close]").addEventListener("click", function () { dlg.close(); });
    // Kattintás a háttérre (a dialog saját területén kívül) = bezárás.
    dlg.addEventListener("click", function (ev) { if (ev.target === dlg) dlg.close(); });
    dlg.addEventListener("close", function () {
      signal("gm_consult_close", consultPayload({ booked: bookedThisOpen ? "1" : "0", open_ms: Date.now() - openedAt }), {});
    });
    var fb = dlg.querySelector("[data-gm-consult-fallback]");
    if (fb) fb.addEventListener("click", function () { signal("gm_consult_fallback", consultPayload(), {}); });

    window.addEventListener("message", function (e) {
      if (e.origin !== "https://tidycal.com" || !e.data || e.data.event !== "bookingComplete") return;
      var booking = (e.data.data && e.data.data.booking) || {};
      var id = booking.id != null ? String(booking.id) : "";
      // Azonosító nélküli üzenetnél az időpont + típus a kulcs, hogy az ismétlés akkor is kiszűrődjön.
      var slot = [booking.booking_type_id, booking.starts_at].join("_").replace(/[^\w-]/g, "");
      var key = id || (slot.replace(/_/g, "") ? slot : String(Date.now()));
      var seenKey = "gm_consult_booked_" + key;
      try { if (sessionStorage.getItem(seenKey)) return; sessionStorage.setItem(seenKey, "1"); } catch (_) {}
      bookedThisOpen = true;
      var eid = "tidycal_" + key;
      var adAttrib = ensureAdAttribution();
      var base = { event_id: eid, booking_id: id || null, booking_type_id: booking.booking_type_id != null ? String(booking.booking_type_id) : null, value: CONSULT_VALUE, currency: "HUF" };
      var ga4 = Object.assign(consultPayload(base), { gm_source: adAttrib.utm_source || "ai-csapat-landing" }, adAttrib);
      if (window.gmCountHuEvent) window.gmCountHuEvent("consultation_booked");
      try { window.dataLayer = window.dataLayer || []; window.dataLayer.push(Object.assign({ event: "consultation_booked" }, ga4)); } catch (_) {}
      try { if (!trackGtm("ga4", "consultation_booked", ga4) && typeof window.gtag === "function") window.gtag("event", "consultation_booked", Object.assign({ send_to: GA4_ID }, ga4)); } catch (_) {}
      try {
        var meta = { value: CONSULT_VALUE, currency: "HUF", content_name: "AI Intro Meeting (30p)" };
        if (!trackGtm("meta", "Schedule", meta, eid) && typeof window.fbq === "function") window.fbq("track", "Schedule", meta, { eventID: eid });
      } catch (_) {}
      // Google Ads „Konzultáció foglalás”: a GTM-bootstrap `adsConsultation` csatornája küldi; a
      // `transaction_id` a TidyCal-foglalás ID-je, így az Ads is kiszűri az ismétlést.
      try { trackGtm("adsConsultation", "conversion", { value: CONSULT_VALUE, currency: "HUF", transaction_id: eid }); } catch (_) {}
      try { if (!trackGtm("clarity", "consult", "booked") && typeof window.clarity === "function") window.clarity("set", "consult", "booked"); } catch (_) {}
      // Szerveres Meta CAPI-párosítás: minden foglalásnál kimegy (Károly, 2026-12-21, 17/#4783).
      // A `consent` mező rögzített protokolljelző, nem a látogató választása. A szerver a
      // TidyCal-webhook hash-elt e-mailjét ehhez köti, ugyanazzal az event_id-vel, és csak akkor,
      // ha a foglalt időpont is egyezik (a puszta azonosító kitalálható; api/_hu-tidycal.php).
      try {
        if (id && typeof booking.starts_at === "string" && trackingStorageAllowed() && location.origin === "https://ai-csapat.genmarketer.hu") {
          window.fetch("/api/hu-consult-attribution.php", {
            method: "POST", mode: "same-origin", redirect: "error", credentials: "omit", referrerPolicy: "no-referrer", keepalive: true,
            headers: { "Content-Type": "application/json" },
            // 17/#4783: a külső azonosító is megy, mint a pixel `init`-jében és a vásárlásnál.
            body: JSON.stringify({ key: key, starts_at: booking.starts_at, consent: "ads", fbp: readCookie("_fbp") || undefined, fbc: readCookie("_fbc") || undefined, external_id: readCookie(META_EXT_COOKIE) || undefined })
          }).catch(function () {});
        }
      } catch (_) {}
    });
  }

  /* ---- Demó-videók (.gm-video): --loop in-view, --click poszteres ---- */
  // A `preload="none"` a POSZTERT nem tartja vissza: azt a böngésző azonnal lehúzza,
  // amint a <video> layoutba kerül. Mérve 2026-08-05-én: 5 hajtás alatti poszter
  // 191 KB-ot töltött a kritikus ablakban, még az app.js lefutása előtt. Ezért a
  // `poster` a HTML-ben `data-poster`, és csak a viewport közelében kerül a helyére.
  function wireLazyPosters() {
    var vids = document.querySelectorAll("video[data-poster]");
    if (!vids.length) return;
    function apply(v) {
      var p = v.getAttribute("data-poster");
      if (!p) return;
      v.setAttribute("poster", p);
      v.removeAttribute("data-poster");
    }
    function applyAllIn(root) {
      var list = root.querySelectorAll ? root.querySelectorAll("video[data-poster]") : [];
      for (var i = 0; i < list.length; i++) apply(list[i]);
      if (root.tagName === "VIDEO") apply(root);
    }
    // Nincs IntersectionObserver (régi böngésző) → mindet betesszük. Ott a lassú,
    // de HELYES viselkedés a cél; a poszter nélküli fekete doboz hiba lenne.
    if (!("IntersectionObserver" in window)) {
      for (var i = 0; i < vids.length; i++) apply(vids[i]);
      return;
    }
    // ⚠️ NEM magát a <video>-t figyeljük, hanem a legközelebbi, a normál layoutban látható
    // ŐSÉT (karusszel vagy médiakeret). A videók egy része karusszel-lapon ül; az inaktív lap
    // `visibility:hidden; opacity:0`. Ha laponként figyelnénk, a látogató a lapozás
    // PILLANATÁBAN kezdené tölteni a posztert → üres/fekete doboz villanna fel. Így viszont
    // amikor a karusszel beér a képbe, az alatta lévő ÖSSZES poszter a helyére kerül —
    // lapozáskor nincs villanás, a kritikus betöltési ablakot pedig ugyanúgy elkerüljük.
    var anchors = [], map = [];
    for (var j = 0; j < vids.length; j++) {
      var a = vids[j].closest(".gm-carousel") || vids[j].closest(".gm-uc__media") || vids[j].parentElement || vids[j];
      var k = anchors.indexOf(a);
      if (k === -1) { anchors.push(a); map.push([vids[j]]); } else { map[k].push(vids[j]); }
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        applyAllIn(en.target);
        io.unobserve(en.target);
      });
    }, { rootMargin: "300px 0px" });
    for (var m = 0; m < anchors.length; m++) io.observe(anchors[m]);
  }

  // Régi eszköz / mért adatkapcsolat: a hurok-videók 0,7–3,0 MB-osak. A `saveData`
  // és a 2g/3g `effectiveType` mellett NEM indítjuk őket maguktól — a lejátszógomb
  // marad, tehát semmi nem vész el, csak a látogató dönt róla.
  function autoplayAllowed() {
    var c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (!c) return true;
    if (c.saveData) return false;
    var t = c.effectiveType || "";
    return !(t === "slow-2g" || t === "2g" || t === "3g");
  }

  function wireVideos() {
    var figs = document.querySelectorAll(".gm-video"); if (!figs.length) return;
    var mayAutoplay = autoplayAllowed();
    figs.forEach(function (fig) {
      var video = fig.querySelector("video"); if (!video) return;
      var btn = fig.querySelector(".gm-video__play");
      if (REDUCE) { video.controls = true; if (btn) btn.remove(); var mb0 = fig.querySelector(".gm-video__mute"); if (mb0) mb0.remove(); return; }
      if (mayAutoplay && fig.classList.contains("gm-video--loop") && "IntersectionObserver" in window) {
        var io = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting && en.intersectionRatio >= 0.5) video.play().catch(function () {}); else video.pause(); }); }, { threshold: [0, 0.5] });
        io.observe(video);
      }
      if (btn) {
        btn.addEventListener("click", function () {
          btn.remove(); video.controls = true; video.muted = false; video.play().catch(function () {});
          trackInteraction("gm_video_play", { video_id: video.getAttribute("data-gm-video") || null });
        });
      }
      var muteBtn = fig.querySelector(".gm-video__mute");
      if (muteBtn) {
        muteBtn.addEventListener("click", function () {
          video.muted = !video.muted;
          muteBtn.classList.toggle("is-on", !video.muted);
          muteBtn.setAttribute("aria-pressed", video.muted ? "false" : "true");
          muteBtn.setAttribute("aria-label", video.muted
            ? tr("Hang bekapcsolása", "Turn sound on")
            : tr("Hang kikapcsolása", "Mute sound"));
          if (!video.muted && video.paused) video.play().catch(function () {});
        });
      }
    });
  }

  /* ---- Carousel (.gm-carousel): egy elem egyszerre, nyilak + csík-pillek ---- */
  function wireCarousels() {
    var roots = document.querySelectorAll("[data-gm-carousel]");
    if (!roots.length) return;
    Array.prototype.forEach.call(roots, function (root) {
      var track = root.querySelector("[data-gm-track]");
      if (!track) return;
      var slides = Array.prototype.slice.call(track.querySelectorAll("[data-gm-slide]"));
      if (slides.length < 1) return;
      var prev = root.querySelector("[data-gm-prev]");
      var next = root.querySelector("[data-gm-next]");
      var pillsWrap = root.querySelector("[data-gm-pills]");
      var pills = [];
      var active = -1;
      var WRAP = true;

      if (slides.length < 2) {
        if (prev) prev.style.display = "none";
        if (next) next.style.display = "none";
        if (pillsWrap) pillsWrap.style.display = "none";
      }

      if (pillsWrap && slides.length > 1) {
        pillsWrap.innerHTML = "";
        slides.forEach(function (s, i) {
          var pill = document.createElement("button");
          pill.type = "button";
          pill.className = "gm-carousel__pill";
          pill.setAttribute("aria-label", tr((i + 1) + ". dia megjelenítése", "Show slide " + (i + 1)));
          if (s.id) pill.setAttribute("aria-controls", s.id);
          pill.addEventListener("click", function () { goTo(i); });
          pillsWrap.appendChild(pill);
          pills.push(pill);
        });
      }

      function pauseVideoIn(slide) {
        if (!slide) return;
        var v = slide.querySelector("video");
        if (v && !v.paused) { try { v.pause(); } catch (e) {} }
      }
      function playVideoIn(slide) {
        if (!slide) return;
        var v = slide.querySelector("video");
        if (v && v.muted) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
      }

      function setActive(i) {
        if (i === active) return;
        active = i;
        slides.forEach(function (s, k) {
          var on = k === i;
          s.classList.toggle("is-active", on);
          s.setAttribute("aria-hidden", on ? "false" : "true");
          if (!on) pauseVideoIn(s); // minden nem-aktív dia videója álljon meg (több videós carouselnél is)
        });
        pills.forEach(function (p, k) {
          var on = k === i;
          p.classList.toggle("is-active", on);
          p.setAttribute("aria-current", on ? "true" : "false");
        });
        playVideoIn(slides[i]);
        if (!WRAP) {
          if (prev) prev.disabled = (i === 0);
          if (next) next.disabled = (i === slides.length - 1);
        }
      }

      function goTo(i) {
        if (WRAP) i = ((i % slides.length) + slides.length) % slides.length;
        else i = Math.max(0, Math.min(i, slides.length - 1));
        setActive(i);
      }

      if (prev) prev.addEventListener("click", function () { goTo(active - 1); });
      if (next) next.addEventListener("click", function () { goTo(active + 1); });

      root.addEventListener("keydown", function (e) {
        if (slides.length < 2) return;
        if (e.key === "ArrowLeft") { e.preventDefault(); goTo(active - 1); }
        else if (e.key === "ArrowRight") { e.preventDefault(); goTo(active + 1); }
      });

      var sx = null, sy = null;
      root.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
      root.addEventListener("touchend", function (e) {
        if (sx === null) return;
        var dx = e.changedTouches[0].clientX - sx;
        var dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) goTo(active + (dx < 0 ? 1 : -1));
        sx = null; sy = null;
      }, { passive: true });

      var startIdx = 0;
      for (var k = 0; k < slides.length; k++) {
        if (slides[k].classList.contains("is-active")) { startIdx = k; break; }
      }
      setActive(startIdx);
    });
  }

  /* ---- Eredmény-lapozó (#bizonyitek) ---- */
  function wireProofSlider() {
    var root = document.querySelector("[data-gm-slider]"); if (!root) return;
    var track = root.querySelector("[data-gm-track]");
    var slides = track ? track.querySelectorAll(".gm-slide") : [];
    if (!track || !slides.length) return;
    var prev = root.querySelector("[data-gm-prev]"), next = root.querySelector("[data-gm-next]");
    var dotsWrap = root.querySelector("[data-gm-dots]"), count = root.querySelector("[data-gm-count]");
    var behavior = REDUCE ? "auto" : "smooth", active = -1, dots = [];
    Array.prototype.forEach.call(slides, function (slide, i) {
      slide.setAttribute("role", "group"); slide.setAttribute("aria-roledescription", "munka");
      slide.setAttribute("aria-label", (i + 1) + " / " + slides.length);
      if (dotsWrap) { var dot = document.createElement("button"); dot.type = "button"; dot.className = "gm-slider__dot";
        dot.setAttribute("aria-label", (i + 1) + ". munka megtekintése");
        dot.addEventListener("click", function () { goTo(i); }); dotsWrap.appendChild(dot); dots.push(dot); }
    });
    function goTo(i) { i = ((i % slides.length) + slides.length) % slides.length; var s = slides[i];
      track.scrollTo({ left: s.offsetLeft - (track.clientWidth - s.offsetWidth) / 2, behavior: behavior }); }
    function setActive(i) { if (i === active) return; active = i;
      Array.prototype.forEach.call(slides, function (s, k) { s.classList.toggle("is-active", k === i); });
      dots.forEach(function (d, k) { d.classList.toggle("is-active", k === i); });
      if (count) count.textContent = (i + 1) + " / " + slides.length; }
    var raf = null;
    function onScroll() { if (raf) return; raf = requestAnimationFrame(function () { raf = null;
      var center = track.scrollLeft + track.clientWidth / 2, best = 0, bestDist = Infinity;
      Array.prototype.forEach.call(slides, function (s, k) { var d = Math.abs(s.offsetLeft + s.offsetWidth / 2 - center); if (d < bestDist) { bestDist = d; best = k; } });
      setActive(best); }); }
    track.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    if (prev) prev.addEventListener("click", function () { goTo(active - 1); });
    if (next) next.addEventListener("click", function () { goTo(active + 1); });
    track.addEventListener("keydown", function (e) { if (e.key === "ArrowLeft") { e.preventDefault(); goTo(active - 1); } if (e.key === "ArrowRight") { e.preventDefault(); goTo(active + 1); } });
    setActive(0);
  }

  /* ---- Lightbox (proof nagyítás) ---- */
  function wireLightbox() {
    var lb = document.getElementById("gm-lightbox"); if (!lb) return;
    var img = lb.querySelector("img"), cap = lb.querySelector(".gm-lightbox__cap"), lbLast = null;
    function open(src, alt, caption) { lbLast = document.activeElement; img.src = src; img.alt = alt || ""; cap.textContent = caption || "";
      lb.classList.add("is-open"); document.body.style.overflow = "hidden"; lb.querySelector(".gm-lightbox__close").focus(); }
    function close() { lb.classList.remove("is-open"); document.body.style.overflow = ""; img.removeAttribute("src"); if (lbLast && lbLast.focus) lbLast.focus(); }
    document.querySelectorAll("[data-gm-zoom]").forEach(function (im) {
      function trigger() { var fig = im.closest(".gm-slide"); var c = fig ? fig.querySelector(".gm-slide__cap") : null; open(im.src, im.alt, c ? c.textContent : ""); }
      im.addEventListener("click", trigger);
      var zb = im.parentNode.querySelector(".gm-slide__zoom"); if (zb) zb.addEventListener("click", trigger);
    });
    lb.querySelector(".gm-lightbox__close").addEventListener("click", close);
    lb.addEventListener("click", function (e) { if (e.target === lb) close(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && lb.classList.contains("is-open")) close(); });
  }

  /* ---- WebGL hero (csak desktop) ---- */
  // A dinamikus `import()` SZINTAKTIKAI hiba minden 2018 előtti motorban (Chrome <63,
  // Safari <11.1, régi Android-stock/UC böngésző). Szó szerint a fájlban hagyva az EGÉSZ
  // app.js parse-olhatatlan lett volna ott — vagyis nem a 3D-hero esett volna ki, hanem
  // a teljes oldal-logika: ágens-kártyák, CTA-mérés, GYIK, szűrő, minden. A `new Function`
  // a parse-t FUTÁSIDŐRE tolja, ahol a hiba elkapható; ami nem tudja, az egyszerűen nem
  // kapja meg a 3D-hátteret. (Az csak ≥1024 px + `pointer:fine` mellett futna amúgy is.)
  var dynImport = null;
  try { dynImport = new Function("u", "return import(u);"); } catch (e) { dynImport = null; }

  // A 3D-hero hibája nem töri az oldalt (a statikus háttér marad), ezért elkapjuk —
  // de a látogató böngészőjében hal meg, tehát a jelzőn át jelentjük is (17/#3133).
  function heroFailed(e) {
    console.warn("hero3d nem indult:", e);
    if (typeof window.gmReportError === "function") window.gmReportError(e, "hero3d");
  }

  function maybeHero() {
    if (!dynImport) return;
    var wide = window.matchMedia("(min-width: 1024px)").matches;
    var fine = window.matchMedia("(pointer: fine)").matches;
    if (!wide || !fine || REDUCE) return;
    var canvas = document.getElementById("gm-hero-canvas"); if (!canvas) return;
    try { var probe = document.createElement("canvas"); var gl = probe.getContext("webgl") || probe.getContext("experimental-webgl"); if (!gl) return; } catch (e) { return; }
    document.documentElement.classList.add("gm-webgl");
    document.querySelector(".gm-lp").classList.add("gm-webgl");
    try {
      // ABSZOLÚT útvonal kell: a `new Function` törzse globális kontextusban fut, ott a
      // relatív `./hero3d.js` a DOKUMENTUMHOZ képest oldódna fel (→ `/hero3d.js`, 404).
      dynImport("/js/hero3d.js").then(function (mod) {
        window.__gmHero = mod.initHero({ canvas: canvas, agents: AGENTS, avBase: AV, en: EN, v5: V5 });
      })["catch"](function (e) { heroFailed(e); });
    } catch (e) { heroFailed(e); }
  }

  /* ---- Boot ----
     2026-08-05: a boot-réteg MÉRT-EN 1070–1790 ms-ig (medián 1430) tartotta magát a
     tartalom előtt, + 600 ms fade — és mivel `position:fixed; inset:0` átlátszatlan
     réteg volt `pointer-events` korlátozás nélkül, addig a CTA-ra KATTINTANI SEM lehetett.
     Ez tiszta, mesterséges késleltetés volt: a haladás-sáv nem mért semmit, csak
     `Math.random()`-mal telt. Mostantól a sáv CSS-animációval fut VALÓDI betöltés alatt
     (parse → DOMContentLoaded), és amint a JS elindul, a réteg azonnal megy le. A
     `pointer-events: none` a hud.css-ben már a kiindulási állapotban rajta van. */
  function boot() {
    var b = document.getElementById("gm-boot");
    if (!b) return;
    var log = b.querySelector(".gm-boot__log"), fill = b.querySelector(".gm-boot__fill");
    if (log) log.textContent = EN ? "mission control ready." : "parancsnoki pult kész.";
    if (fill) fill.style.width = "100%";
    b.classList.add("is-done");
    setTimeout(function () { b.style.display = "none"; }, 400);
  }

  /* ---- GSAP: lusta betöltés (2026-08-05) ----
     A három vendor-fájl 53 KB brotli / ~180 KB parse-olandó JS volt a KRITIKUS úton,
     miközben pontosan két dolgot szolgál ki: a hero-parallaxot és a csapat-szűrő
     átrendezését. Régi, lassú CPU-n a parse-idő a legdrágább tétel, ezért a betöltés
     az első paint utánra csúszik. Ha valamelyik fájl nem érkezik meg, az oldal
     hiánytalanul működik — csak animáció nélkül, ugyanazon az ágon, mint reduced-motion mellett. */
  function loadScript(src, cb) {
    var s = document.createElement("script");
    s.src = src;
    s.async = false; // dinamikus scripteknél ez tartja a beszúrási sorrendet: a pluginok a core UTÁN futnak
    s.onload = function () { cb(); };
    s.onerror = function () { cb(); };
    document.head.appendChild(s);
  }
  function loadGsap(done) {
    if (REDUCE || !window.Promise) { done(); return; }
    var files = ["gsap.min.js", "ScrollTrigger.min.js", "Flip.min.js"], left = files.length;
    function step() {
      if (--left > 0) return;
      gsap = window.gsap; ST = window.ScrollTrigger; Flip = window.Flip;
      done();
    }
    for (var i = 0; i < files.length; i++) loadScript("/js/vendor/" + files[i], step);
  }
  function whenIdle(fn) {
    if (window.requestIdleCallback) window.requestIdleCallback(fn, { timeout: 2000 });
    else setTimeout(fn, 200);
  }

  // A landolón eddig CSAK `PageView` tüzelt. A `ViewContent` az a jel, amiből a Meta
  // termék-érdeklődést tud építeni (remarketing-közönség, DPA), és nélküle a tölcsér
  // első valódi foka hiányzott. A pénztár-aldomain ezt NEM pótolja: oda csak az jut el,
  // aki már kattintott, tehát pont az érdeklődő-réteg veszett el.
  // 2026-08-07 óta MINDKÉT nyelven fut. A korábbi „a magyar landoló mérése stabil,
  // nem nyúlunk hozzá" indoklás óvatosságnak látszott, valójában rést hagyott: a magyar
  // oldal ~3900 látogatójából a Meta 20 nap alatt 8 `view_content`-et látott, és az a 8
  // is a PÉNZTÁRRÓL jött. Vagyis a tölcsér első foka a fizetős forgalmunk fő oldalán
  // egyáltalán nem létezett — nem volt miből érdeklődő-remarketing közönséget építeni,
  // és a kosárelhagyó-közönségnek sem volt előzménye.
  function trackViewContent() {
    try {
      var metaCookies = ensureMetaCookies();
      var adAttrib = ensureAdAttribution();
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

  /* ---- Munkaállomás ([data-gm-ws]): use-case fülek + lépés → „A munka állása" panel ---- */
  function wireWorkstation() {
    var host = document.querySelector("[data-gm-ws]");
    if (!host) return;
    var tabs = host.querySelectorAll("[data-ws-tab]");
    var panels = host.querySelectorAll("[data-ws-panel]");
    // fülsor: egérrel is húzható vízszintes görgetés (érintésen a natív pan él tovább)
    var tabbar = host.querySelector(".gm-ws__tabs");
    if (tabbar) {
      var dragOn = false, dragMoved = 0, dragX = 0, dragL = 0;
      tabbar.addEventListener("pointerdown", function (e) {
        if (e.pointerType !== "mouse") return;
        dragOn = true; dragMoved = 0; dragX = e.clientX; dragL = tabbar.scrollLeft;
      });
      window.addEventListener("pointermove", function (e) {
        if (!dragOn) return;
        var dx = e.clientX - dragX;
        dragMoved = Math.max(dragMoved, Math.abs(dx));
        tabbar.scrollLeft = dragL - dx;
      });
      window.addEventListener("pointerup", function () { dragOn = false; });
      tabbar.addEventListener("click", function (e) {
        if (dragMoved > 6) { e.stopPropagation(); e.preventDefault(); }
      }, true);
    }
    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        var key = tab.getAttribute("data-ws-tab");
        tab.scrollIntoView({ block: "nearest", inline: "nearest" });
        tabs.forEach(function (t) { t.setAttribute("aria-selected", t === tab ? "true" : "false"); });
        panels.forEach(function (p) {
          var on = p.getAttribute("data-ws-panel") === key;
          p.classList.toggle("is-active", on);
          if (on) p.removeAttribute("hidden"); else p.setAttribute("hidden", "");
        });
        trackInteraction("gm_ws_tab", { ws_tab: key });
      });
    });
    panels.forEach(function (panel) {
      var steps = panel.querySelectorAll("[data-ws-step]");
      var works = panel.querySelectorAll("[data-ws-work]");
      // mobil nézethez: a lépés címét bemásoljuk a panel tetejére (CSS csak ≤640px-en mutatja)
      works.forEach(function (w) {
        if (w.querySelector(".gm-ws__mtitle")) return;
        var btn = panel.querySelector('[data-ws-step="' + w.getAttribute("data-ws-work") + '"]');
        var t = btn && btn.querySelector(".gm-ws__stitle");
        if (t) {
          var d = document.createElement("div");
          d.className = "gm-ws__mtitle";
          d.innerHTML = t.innerHTML;
          w.insertBefore(d, w.firstChild);
        }
      });
      steps.forEach(function (step) {
        step.addEventListener("click", function () {
          var idx = step.getAttribute("data-ws-step");
          steps.forEach(function (s) { s.classList.toggle("is-active", s === step); });
          works.forEach(function (w) {
            var on = w.getAttribute("data-ws-work") === idx;
            w.classList.toggle("is-active", on);
            if (on) {
              // rejtett panelben álló videó poszterét a megnyitáskor hidratáljuk
              var v = w.querySelector("video[data-poster]:not([poster])");
              if (v) v.setAttribute("poster", v.getAttribute("data-poster"));
              // mobilon/tableten gördüljünk a panelhez — de csak ha tényleg kilóg a képernyőről
              if (window.innerWidth < 900) requestAnimationFrame(function () {
                var r = w.getBoundingClientRect();
                if (r.top > window.innerHeight * 0.6 || r.bottom < 120 || r.top < 0) {
                  w.scrollIntoView({ behavior: "smooth", block: "start" });
                }
              });
            }
          });
        });
      });
    });
    // TOP 3 kártyák (.gm-top3): a gomb a megfelelő fület + lépést nyitja, és a munkaállomáshoz görget.
    // A meglévő fül/lépés kattintás-kezelőket hívjuk — egy út, nem kettő (a mérés és a mobil cím is ott él).
    document.querySelectorAll("[data-ws-jump]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.getAttribute("data-ws-jump");
        var stepIdx = btn.getAttribute("data-ws-jump-step") || "0";
        var tab = host.querySelector('[data-ws-tab="' + key + '"]');
        var panel = host.querySelector('[data-ws-panel="' + key + '"]');
        if (!tab || !panel) return;
        tab.click();
        var step = panel.querySelector('[data-ws-step="' + stepIdx + '"]');
        if (step) step.click();
        trackInteraction("gm_top3_click", { ws_tab: key, ws_step: stepIdx });
        requestAnimationFrame(function () {
          var target = window.innerWidth < 900 ? (panel.querySelector('[data-ws-work="' + stepIdx + '"]') || panel) : host;
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      });
    });
  }

  /* ---- TOP 3 kompakt (2026-11-01, Tibor): harmonika-kártyák bal oldalt, EGY színpad jobb oldalt.
     A kártya fejléce fület vált: a saját szövege nyílik, a színpadon a saját animációja látszik.
     2026-11-02: a „További konkrét példák” (data-ws-jump) gombok kikerültek a kártyákból (Tibor). */
  function wireTop3Compact() {
    var root = document.querySelector("[data-gm-top3]"); if (!root) return;
    var cards = Array.prototype.slice.call(root.querySelectorAll(".gm-top3__card"));
    var panels = Array.prototype.slice.call(root.querySelectorAll("[data-top3-panel]"));
    function activate(key) {
      cards.forEach(function (c) {
        var on = c.getAttribute("data-top3") === key;
        c.classList.toggle("is-active", on);
        var b = c.querySelector(".gm-top3__pick");
        if (b) b.setAttribute("aria-expanded", on ? "true" : "false");
      });
      panels.forEach(function (p) { p.hidden = p.getAttribute("data-top3-panel") !== key; });
    }
    cards.forEach(function (c) {
      var b = c.querySelector(".gm-top3__pick"); if (!b) return;
      b.addEventListener("click", function () { activate(c.getAttribute("data-top3")); });
    });
  }

  /* ---- Csapatrács (2026-11-01, Tibor): a 38 kártyából alapból 12 látszik, a gomb a többit nyitja.
     Bármelyik szűrő-chip is kinyitja, hogy a szűrt találat sose legyen csonka. Csak a magyar oldalon. */
  function wireRosterMore() {
    var grid = document.getElementById("gm-mc-grid"), btn = document.querySelector("[data-gm-mc-more]");
    if (!grid || !btn || EN) return;
    var cards = grid.querySelectorAll(".gm-agent");
    // V5: öt kártya soronként, három sor látszik (15); a régi rácson 12
    var FIRST = V5 ? 15 : 12;
    if (cards.length <= FIRST) return;
    grid.classList.add("is-collapsed");
    btn.hidden = false;
    function expand() { grid.classList.remove("is-collapsed"); btn.hidden = true; }
    btn.addEventListener("click", function () {
      expand();
      if (cards[FIRST]) cards[FIRST].focus({ preventScroll: true });
    });
    document.querySelectorAll(".gm-chip").forEach(function (chip) { chip.addEventListener("click", expand); });
  }

  function init() {
    // 1) Minden, ami a tartalom HASZNÁLHATÓSÁGÁHOZ kell — azonnal, vendor-függés nélkül.
    boot();
    applyRevealState();
    renderAgents();
    wireRosterMore();
    wireRoleReliefPeople();
    wireWorkstation();
    wireTop3Compact();
    wireConnTabs();
    wireFilters();
    wireCtas();
    wireFreeCtas();
    wireA2Pricing();
    wireBillingCycle();
    wireManagedForm();
    trackViewContent();
    wireProofbar();
    wireMorningFeed();
    wireSmoothScroll();
    wireScrollState();
    wireFaq();
    wireSectionViews();
    wireHeaderNav();
    wireFooterNav();
    wireLogin();
    wireConsult();
    wireLazyPosters();
    wireVideos();
    wireCarousels();
    wireProofSlider();
    wireLightbox();

    // 2) Ami CSAK dísz — az első paint után, üresjáratban. Ha sosem fut le, az oldal ép.
    whenIdle(function () {
      loadGsap(function () {
        wireScrollAnims();
        maybeHero();
      });
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
