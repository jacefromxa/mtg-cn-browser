// ==UserScript==
// @name         万智牌中文悬浮翻译助手
// @name:zh-CN   万智牌中文悬浮翻译助手
// @name:en      mtg-cn-browser
// @namespace    https://play.manabrew.app/
// @version      1.6.1
// @description  在 Manabrew、MTGGoldfish、MTGDecks.net、Scryfall、EDHREC、Moxfield、MTGTop8、CubeCobra 悬停 MTG 卡牌时显示简体中文翻译浮窗——卡名、类别、规则文本、风味文字、费用、攻防（含 MTG 符号图标）。
// @description:zh-CN 在 Manabrew、MTGGoldfish、MTGDecks.net、Scryfall、EDHREC、Moxfield、MTGTop8、CubeCobra 悬停万智牌卡牌时显示简体中文翻译浮窗——卡名、类别、规则文本、风味文字、费用（右上角）、攻防（右下角，*/* 形式），MTG 符号图标。
// @description:en Show Simplified Chinese card info on hover for Manabrew, MTGGoldfish, MTGDecks.net, Scryfall, EDHREC, Moxfield, MTGTop8 and CubeCobra — name, type, rules text, flavor text, cost (top-right), P/T (bottom-right), and MTG mana-symbol icons.
// @author       jacefromxa
// @license      GPL-3.0
// @match        https://play.manabrew.app/*
// @match        https://www.mtggoldfish.com/*
// @match        https://mtggoldfish.com/*
// @match        https://www.mtgdecks.net/*
// @match        https://mtgdecks.net/*
// @match        https://scryfall.com/*
// @match        https://www.scryfall.com/*
// @match        https://edhrec.com/*
// @match        https://www.edhrec.com/*
// @match        https://moxfield.com/*
// @match        https://www.moxfield.com/*
// @match        https://mtgtop8.com/*
// @match        https://www.mtgtop8.com/*
// @match        https://cubecobra.com/*
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/jacefromxa/mtg-cn-browser/main/mtg-cn-browser.user.js
// @downloadURL  https://raw.githubusercontent.com/jacefromxa/mtg-cn-browser/main/mtg-cn-browser.user.js
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        GM_addStyle
// @connect      raw.githubusercontent.com
// @connect      mtgch.com
// @connect      api.scryfall.com
// ==/UserScript==

(function () {
  'use strict';

  var root = window;
  var LOG = function () {
    try { console.log.apply(console, ['[mtg-cn]'].concat(Array.prototype.slice.call(arguments))); } catch (_) {}
  };
  var WARN = function () {
    try { console.warn.apply(console, ['[mtg-cn]'].concat(Array.prototype.slice.call(arguments))); } catch (_) {}
  };
  // Verbose fiber-introspection diagnostics. Flip on for debugging the hand /
  // stack tooltips (v0.4.0 ships with it enabled; set
  // window.__MTG_CN_BROWSER_DIAG=false or localStorage['mtg-cn-browser-diag']='0'
  // to quiet the console).
  var DIAG = function () {
    if (root.__MTG_CN_BROWSER_DIAG !== false && root.__MBRW_DIAG !== false) {
      try { console.log.apply(console, ['[mtg-cn:diag]'].concat(Array.prototype.slice.call(arguments))); } catch (_) {}
    }
  };
  try {
    var diagPref = localStorage.getItem('mtg-cn-browser-diag') || localStorage.getItem('mbrw-cn-diag');
    if (diagPref === '0') root.__MTG_CN_BROWSER_DIAG = false;
  } catch (_) {}

  var DATA_BASE = 'https://raw.githubusercontent.com/jacefromxa/mtg-cn-browser/main/dist';
  var DB_MIRROR_URL = 'https://fastly.jsdelivr.net/gh/jacefromxa/mtg-cn-browser@main/dist/en2zhs.json.gz';
  var MANA_CSS_URL = 'https://cdn.jsdelivr.net/npm/mana-font@1.18.0/css/mana.css';
  // v0.9.2: bumped to mtg-cn-browser-api3- — identity-aware exact-endpoint results should
  // supersede any stale fuzzy name-only entries from before. v1.4.5 bumped this
  // again so name-only API results from before their expiry timestamp existed
  // are discarded once. v1.5.0 separates exact print caches so flavor text
  // from one printing cannot leak into another. (v0.9.1 bumped mtg-cn-browser-api- →
  // mtg-cn-browser-api2- for wrong-card name leakage.) v1.6.1 bumped api5- → api6-
  // so cached name-only misses that could mask a card's real translation are
  // discarded once and re-queried.
  var API_CACHE_PREFIX = 'mtg-cn-browser-api6-';
  var LEGACY_API_CACHE_PREFIX = 'mbrw-api5-';

  // --- Site detection ------------------------------------------------------
  // The same hover-translation panel serves eight sites:
  //   manabrew    play.manabrew.app   — canvas game, cards surface via the
  //               [data-card-preview] portal + React fiber introspection
  //   mtggoldfish www.mtggoldfish.com — card names are
  //               <a data-card-id="Name [SET]" href="/price/{set}/{num}/{slug}">;
  //               card images may expose the same identity through a wrapping
  //               price link or a nearby data-card-url marker
  //   mtgdecks    mtgdecks.net        — card names are
  //               <a href="/prices/…" image="/img/card/{SET}/{slug}-{num}.jpg">
  //   scryfall    scryfall.com        — card page h1.card-text-title + img.card,
  //               plus search-list card links and their images
  //   edhrec      edhrec.com          — <a href="/cards/{slug}"> + card-images CDN
  //   moxfield    moxfield.com        — a.table-deck-row-link + assets CDN,
  //               with a native hover preview panel (.deckview-image-wrapper)
  //   mtgtop8     mtgtop8.com         — .deck_line rows with .L14 name spans
  //   cubecobra   cubecobra.com       — .list-group-card rows + cardimages CDN,
  //               with a native hover popup (#autocardPopup)
  function detectSite() {
    var h = String(location.hostname || '').toLowerCase();
    if (h.indexOf('mtggoldfish') !== -1) return 'mtggoldfish';
    if (h.indexOf('mtgdecks') !== -1) return 'mtgdecks';
    if (h.indexOf('scryfall') !== -1) return 'scryfall';
    if (h.indexOf('edhrec') !== -1) return 'edhrec';
    if (h.indexOf('moxfield') !== -1) return 'moxfield';
    if (h.indexOf('mtgtop8') !== -1) return 'mtgtop8';
    if (h.indexOf('cubecobra') !== -1) return 'cubecobra';
    return 'manabrew';
  }
  var SITE = detectSite();
  var IS_MANABREW = SITE === 'manabrew';

  // --- Settings -----------------------------------------------------------

  var SETTINGS_DEFAULTS = {
    // 底色 / 边框：RGB 三元组（给 rgba() 用）+ 各自透明度
    bgColor: '26, 28, 33',
    bgOpacity: 0.94,
    borderColor: '255, 255, 255',
    borderOpacity: 0.18,
    // 每个文字区块的颜色（hex）与字号（上限 30px）
    nameColor: '#ffad42',
    nameSize: 15,        // 法术力费用与卡名同行，共用此字号
    enNameColor: '#71717a',
    enNameSize: 10,
    typeColor: '#a1a1aa',
    typeSize: 12,
    textColor: '#d4d4d8',
    textSize: 13,
    flavorColor: '#d4d4d8',
    flavorSize: 13,
    ptColor: '#d4d4d8',
    ptSize: 12,
    sourceColor: '#52525b',
    sourceSize: 9,
    panelMode: 'follow',
    panelPosition: null,
  };

  var settings = Object.assign({}, SETTINGS_DEFAULTS);

  function loadSettings() {
    try {
      if (typeof GM_getValue === 'function') {
        var raw = GM_getValue('mtg-cn-browser-settings', null);
        if (!raw) raw = GM_getValue('mbrw-cn-settings', null);
        if (raw) {
          // 旧存档只有 bgOpacity/fontSize/panelMode 等字段——用默认值补齐
          // 新版本逐区块字段，避免出现 undefined 样式。
          settings = Object.assign({}, SETTINGS_DEFAULTS, typeof raw === 'string' ? JSON.parse(raw) : raw);
        }
      }
    } catch (_) {}
  }

  function saveSettings() {
    try {
      if (typeof GM_setValue === 'function') GM_setValue('mtg-cn-browser-settings', JSON.stringify(settings));
    } catch (_) {}
  }

  // 存储的 "R, G, B" 三元组 → #rrggbb（原生颜色选择器只接受 hex）。
  function rgbToHex(rgb) {
    var parts = String(rgb || '').match(/\d+/g) || ['26', '28', '33'];
    var hex = '#';
    for (var i = 0; i < 3; i++) {
      var n = parseInt(parts[i] || 0, 10);
      hex += ('0' + n.toString(16)).slice(-2);
    }
    return hex;
  }

  // #rrggbb → "R, G, B" 三元组（存进设置供 rgba() 使用）。
  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    var n = parseInt(h, 16);
    if (isNaN(n)) return '26, 28, 33';
    return [n >> 16 & 255, n >> 8 & 255, n & 255].join(', ');
  }

  // --- Stylesheet ---------------------------------------------------------

  var styleTag = null;
  var gmStyleEl = null;

  function buildPanelCss(vars) {
    return ':root {' +
      '--mtg-cn-browser-bg-color:' + (vars.bgColor || '26, 28, 33') + ';' +
      '--mtg-cn-browser-bg-opacity:' + (vars.bgOpacity != null ? vars.bgOpacity : 0.94) + ';' +
      '--mtg-cn-browser-border-color:' + (vars.borderColor || '255, 255, 255') + ';' +
      '--mtg-cn-browser-border-opacity:' + (vars.borderOpacity != null ? vars.borderOpacity : 0.18) + ';' +
      '--mtg-cn-browser-name-color:' + (vars.nameColor || '#ffad42') + ';' +
      '--mtg-cn-browser-name-size:' + (vars.nameSize || 15) + 'px;' +
      '--mtg-cn-browser-en-name-color:' + (vars.enNameColor || '#71717a') + ';' +
      '--mtg-cn-browser-en-name-size:' + (vars.enNameSize || 10) + 'px;' +
      '--mtg-cn-browser-type-color:' + (vars.typeColor || '#a1a1aa') + ';' +
      '--mtg-cn-browser-type-size:' + (vars.typeSize || 12) + 'px;' +
      '--mtg-cn-browser-text-color:' + (vars.textColor || '#d4d4d8') + ';' +
      '--mtg-cn-browser-text-size:' + (vars.textSize || 13) + 'px;' +
      '--mtg-cn-browser-flavor-color:' + (vars.flavorColor || '#d4d4d8') + ';' +
      '--mtg-cn-browser-flavor-size:' + (vars.flavorSize || 13) + 'px;' +
      '--mtg-cn-browser-pt-color:' + (vars.ptColor || '#d4d4d8') + ';' +
      '--mtg-cn-browser-pt-size:' + (vars.ptSize || 12) + 'px;' +
      '--mtg-cn-browser-source-color:' + (vars.sourceColor || '#52525b') + ';' +
      '--mtg-cn-browser-source-size:' + (vars.sourceSize || 9) + 'px;' +
      '}' +
      '#mtg-cn-browser-panel::-webkit-scrollbar{width:4px}' +
      '#mtg-cn-browser-panel::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.15);border-radius:2px}' +
      // Mana-symbol glyphs (font provided by ensureManaCSS). Slight drop-shadow
      // keeps dark symbols (e.g. {B}) visible on the dark panel.
      '#mtg-cn-browser-panel .ms{filter:drop-shadow(0 0 0.4px rgba(0,0,0,0.55));}' +
      '#mtg-cn-browser-panel .mtg-cn-browser-cost-row .ms{font-size:1.05em;vertical-align:middle;margin-right:2px;}' +
      '#mtg-cn-browser-panel .mtg-cn-browser-rules .ms{font-size:0.95em;vertical-align:middle;margin-right:1px;}';
  }

  // 把所有可调样式写成 :root 上的 CSS 变量。浮窗面板与设置弹窗里的预览框
  // 都读同一组变量，因此任何改动立即同时生效（同 talishar-cn 的做法）。
  // Scryfall 的 CSP（style-src 无 'unsafe-inline'）会拦截普通 <style> 元素，
  // 导致变量未定义、面板全透明——所以优先用 GM_addStyle（由脚本管理器注入，
  // 绕过页面 CSP），无 GM_addStyle 时回退到普通 <style>。
  function applyStyleVariables(vars) {
    var css = buildPanelCss(vars);
    if (typeof GM_addStyle === 'function') {
      try {
        if (!gmStyleEl || !document.body || !document.body.contains(gmStyleEl)) {
          gmStyleEl = GM_addStyle(css);
          if (gmStyleEl && gmStyleEl.nodeType === 1) gmStyleEl.id = 'mtg-cn-browser-style';
        } else {
          gmStyleEl.textContent = css;
        }
      } catch (_) {}
    } else {
      if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = 'mtg-cn-browser-style';
        (document.head || document.documentElement).appendChild(styleTag);
      }
      styleTag.textContent = css;
    }
    applyPanelInlineColors(vars);
  }

  // Belt-and-braces: 面板核心颜色用 CSSOM 直接内联设置（实测 Scryfall 的 CSP
  // 不拦截 JS 写 element.style）——即使上面的样式注入全部失效，浮窗也绝不会
  // 全透明不可读。
  function applyPanelInlineColors(vars) {
    try {
      if (panel) {
        panel.style.background = 'rgba(' + (vars.bgColor || '26, 28, 33') + ',' + (vars.bgOpacity != null ? vars.bgOpacity : 0.94) + ')';
        panel.style.borderColor = 'rgba(' + (vars.borderColor || '255, 255, 255') + ',' + (vars.borderOpacity != null ? vars.borderOpacity : 0.18) + ')';
        panel.style.color = vars.textColor || '#d4d4d8';
      }
    } catch (_) {}
  }

  function ensureStyleTag() {
    applyStyleVariables(settings);
  }

  function writeStyleTag() {
    applyStyleVariables(settings);
  }

  // Inject the official MTG mana font (https://mana.andrewgioia.com). One-time,
  // browser-cached. Without it, .ms spans render empty but the tooltip still works.
  function ensureManaCSS() {
    try {
      if (document.getElementById('mtg-cn-browser-mana-css')) return;
      var link = document.createElement('link');
      link.id = 'mtg-cn-browser-mana-css';
      link.rel = 'stylesheet';
      link.href = MANA_CSS_URL;
      (document.head || document.documentElement).appendChild(link);
    } catch (_) {}
  }

  // --- Local database loader -----------------------------------------------

  // --- Network helper ------------------------------------------------------
  // Cross-origin fetch can be blocked by a site's Content-Security-Policy
  // (connect-src) — Scryfall sends a strict CSP that forbids
  // raw.githubusercontent.com and mtgch.com from page-context fetch.
  // GM_xmlhttpRequest is issued by the userscript manager itself and bypasses
  // both CORS and page CSP. Moxfield permits page-context requests to our data
  // hosts, and Violentmonkey's privileged request times out there, so try fetch
  // first on that site. Returns a Response-like object (DB reads body streams;
  // API paths call .json()).
  function requestViaGM(url) {
    return new Promise(function (resolve, reject) {
      GM_xmlhttpRequest({
        method: 'GET',
        url: url,
        responseType: 'arraybuffer',
        timeout: 30000,
        onload: function (r) {
          if (!r || r.status < 200 || r.status >= 300) { reject(new Error('HTTP ' + (r && r.status))); return; }
          var etag = null;
          try {
            var em = String(r.responseHeaders || '').match(/etag:\s*([^\r\n]+)/i);
            if (em) etag = em[1].trim();
          } catch (_) {}
          resolve(new Response(r.response, { status: r.status, headers: etag ? { 'ETag': etag } : {} }));
        },
        onerror: function () { reject(new Error('network')); },
        ontimeout: function () { reject(new Error('timeout')); },
      });
    });
  }

  function fetchVia(url) {
    if (SITE === 'moxfield') {
      return fetch(url).catch(function (fetchError) {
        if (typeof GM_xmlhttpRequest !== 'function') throw fetchError;
        WARN('Page fetch failed; falling back to GM_xmlhttpRequest:', fetchError.message || fetchError);
        return requestViaGM(url);
      });
    }
    if (typeof GM_xmlhttpRequest !== 'function') return fetch(url);
    return requestViaGM(url).catch(function (gmError) {
      WARN('GM_xmlhttpRequest failed; falling back to fetch:', gmError.message || gmError);
      return fetch(url);
    });
  }

  var zhDB = null;
  var zhPrints = null; // print-level flavor ("SET/NUM" -> [f, fn]) for reprints
  var dbLoadDone = false;  // true even on failure (unblocks lookup)
  var dbLoadPromise = null;

  function tryOpenIndexedDB() {
    try {
      if (typeof indexedDB === 'undefined') return Promise.reject(new Error('no indexedDB'));
      return new Promise(function (resolve, reject) {
        var req = indexedDB.open('mtg-cn-browser', 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('data'); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
    } catch (e) { return Promise.reject(e); }
  }

  function loadDBFromIndexedDB(idb) {
    return new Promise(function (resolve) {
      try {
        var tx = idb.transaction('data', 'readonly');
        var getVer = tx.objectStore('data').get('version');
        var getData = tx.objectStore('data').get('zhdb');
        var getPrints = tx.objectStore('data').get('zhprints');
        tx.oncomplete = function () {
          resolve(getData.result && getVer.result
            ? { version: getVer.result, data: getData.result, prints: getPrints.result || null }
            : null);
        };
        tx.onerror = function () { resolve(null); };
      } catch (_) { resolve(null); }
    });
  }

  function saveDBToIndexedDB(idb, version, data, prints) {
    return new Promise(function (resolve) {
      try {
        var tx = idb.transaction('data', 'readwrite');
        tx.objectStore('data').put(version, 'version');
        tx.objectStore('data').put(data, 'zhdb');
        if (prints) tx.objectStore('data').put(prints, 'zhprints');
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { resolve(); };
      } catch (_) { resolve(); }
    });
  }

  function dbFromArray(raw) {
    var m = new Map();
    for (var i = 0; i < raw.length; i++) m.set(raw[i][0], raw[i][1]);
    return m;
  }

  // Restore both the card map and the print-flavor map from a parsed DB object.
  function adoptDB(parsed) {
    zhDB = new Map(Object.entries((parsed && parsed.cards) || {}));
    zhPrints = parsed && parsed.prints ? new Map(Object.entries(parsed.prints)) : null;
  }

  function decompressAndParse(stream, version, idb) {
    try {
      var ds = new DecompressionStream('gzip');
      return new Response(stream.pipeThrough(ds)).text().then(function (json) {
        var parsed = JSON.parse(json);
        adoptDB(parsed);
        LOG('DB loaded from network (' + zhDB.size + ' cards' +
          (zhPrints ? ', ' + zhPrints.size + ' prints' : '') + ')');
        return saveDBToIndexedDB(idb, version, Array.from(zhDB.entries()),
          zhPrints ? Array.from(zhPrints.entries()) : null);
      });
    } catch (e) {
      WARN('DecompressionStream not available, using raw JSON fallback');
      // Fallback: try as plain JSON
      return new Response(stream).text().then(function (json) {
        adoptDB(JSON.parse(json));
        LOG('DB loaded (no decompress) (' + zhDB.size + ' cards)');
      });
    }
  }

  function fetchDBResponse(primaryUrl) {
    var checkResponse = function (resp) {
      if (!resp || !resp.ok) throw new Error('HTTP ' + (resp && resp.status));
      return resp;
    };
    return fetchVia(primaryUrl).then(checkResponse).catch(function (primaryError) {
      // The raw GitHub host can be closed by some Moxfield browser/network
      // paths. The same repository snapshot is mirrored by Fastly jsDelivr,
      // which serves CORS-enabled responses to the page-context fetch.
      if (SITE !== 'moxfield' || primaryUrl !== DATA_BASE + '/en2zhs.json.gz') throw primaryError;
      WARN('Primary DB fetch failed; trying CDN mirror:', primaryError.message || primaryError);
      return fetch(DB_MIRROR_URL).then(checkResponse);
    });
  }

  function fetchAndLoadDB() {
    if (dbLoadPromise) return dbLoadPromise;

    var DB_PATH;
    try {
      DB_PATH = (localStorage.getItem('mtg-cn-browser-data-url') || localStorage.getItem('mbrw-cn-data-url') || '').trim() || (DATA_BASE + '/en2zhs.json.gz');
    } catch (_) {
      DB_PATH = DATA_BASE + '/en2zhs.json.gz';
    }

    dbLoadPromise = tryOpenIndexedDB().then(function (idb) {
      return loadDBFromIndexedDB(idb).then(function (cached) {
        return fetchDBResponse(DB_PATH).then(function (resp) {
          var etag = resp.headers.get('etag') || 'live';
          if (cached && cached.version === etag) {
            zhDB = dbFromArray(cached.data);
            zhPrints = cached.prints ? dbFromArray(cached.prints) : null;
            LOG('DB from IndexedDB cache (' + zhDB.size + ' cards)');
            dbLoadDone = true;
            return;
          }
          var body = resp.body;
          if (body) return decompressAndParse(body, etag, idb).then(function () { dbLoadDone = true; });
          return resp.arrayBuffer().then(function (buf) {
            var blob = new Blob([buf]);
            return decompressAndParse(blob.stream(), etag, idb).then(function () { dbLoadDone = true; });
          });
        }).catch(function (err) {
          WARN('DB fetch failed:', err.message || err);
          if (cached) {
            zhDB = dbFromArray(cached.data);
            zhPrints = cached.prints ? dbFromArray(cached.prints) : null;
            LOG('Falling back to cached DB (' + zhDB.size + ' cards)');
            dbLoadDone = true;
            return;
          }
          dbLoadDone = true; // unblock lookup even on failure
          WARN('No DB available — will use API fallback for all cards');
        });
      });
    }).catch(function (err) {
      WARN('IndexedDB unavailable:', err.message || err);
      // Try to fetch DB without caching
      return fetchDBResponse(DB_PATH).then(function (resp) {
        var body = resp.body;
        var p = body ? Promise.resolve(body) : resp.arrayBuffer().then(function (b) { return new Blob([b]).stream(); });
        return p.then(function (stream) {
          try {
            var ds = new DecompressionStream('gzip');
            return new Response(stream.pipeThrough(ds)).text();
          } catch (e2) {
            return new Response(stream).text();
          }
        }).then(function (json) {
          adoptDB(JSON.parse(json));
          LOG('DB loaded without IndexedDB (' + zhDB.size + ' cards)');
          dbLoadDone = true;
        });
      }).catch(function (err2) {
        WARN('DB fetch also failed:', err2.message || err2);
        dbLoadDone = true;
      });
    });

    return dbLoadPromise;
  }

  // --- mtgch API fallback -------------------------------------------------

  var apiCache = new Map();
  var apiQueue = new Map();
  var scryfallCache = new Map();
  var API_CACHE_MAX = 500;
  var API_MISSING_TEXT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  var SCRYFALL_MISS_TTL_MS = 60 * 60 * 1000;

  function isExpiredApiResult(result, now) {
    if (!result) return false;
    var missingRules = !result.t && !result.o;
    var missingFlavor = result._flavorChecked && !result.f;
    if (!missingRules && !missingFlavor) return false;
    var cachedAt = Number(result._cacheAt);
    return !isFinite(cachedAt) || now - cachedAt >= API_MISSING_TEXT_TTL_MS;
  }

  function getCachedApiResult(key) {
    var cached = apiCache.get(key);
    if (cached && isExpiredApiResult(cached, Date.now())) {
      apiCache.delete(key);
      persistApiCache();
      return null;
    }
    return cached || null;
  }

  function loadApiCache() {
    try {
      var raw = localStorage.getItem(API_CACHE_PREFIX + 'cache') || localStorage.getItem(LEGACY_API_CACHE_PREFIX + 'cache');
      if (raw) {
        var now = Date.now();
        var removedExpired = false;
        JSON.parse(raw).forEach(function (e) {
          if (isExpiredApiResult(e[1], now)) removedExpired = true;
          else apiCache.set(e[0], e[1]);
        });
        if (removedExpired) persistApiCache();
      }
    } catch (_) {}
  }

  function persistApiCache() {
    try {
      localStorage.setItem(API_CACHE_PREFIX + 'cache',
        JSON.stringify(Array.from(apiCache.entries()).slice(-API_CACHE_MAX)));
    } catch (_) {}
  }

  // Flavor text belongs to a printing, so exact lookups must not share a
  // cache entry with another printing of the same card name. Name-only paths
  // keep the short key for compatibility with the existing cache.
  function apiCacheKey(name, identity) {
    var base = String(name || '').trim().toLowerCase();
    var set = String(identity && identity.setCode || '').trim().toUpperCase();
    var num = String(identity && identity.cardNumber || '').trim();
    return set && num ? base + '@' + set + '/' + num : base;
  }

  // mtgch responses can contain JSON-escaped line breaks as literal backslash
  // characters ("\\n") after parsing. Normalize both one- and two-backslash
  // forms before the text reaches the HTML renderer.
  function normalizeCardText(text) {
    return String(text == null ? '' : text)
      .replace(/\\\\n/g, '\n')
      .replace(/\\n/g, '\n');
  }

  // One exact request to the deterministic /api/v1/card/{SET}/{CN} endpoint —
  // the same "set + collector number" lookup the Scryfall-zhs plugin uses.
  // Returns null when the print isn't found (mtgch 404s on suffixed numbers
  // like "278s") or its English name doesn't match the hovered card, so the
  // caller falls back to the fuzzy name search rather than leak a wrong card.
  function fetchExactCard(identity, hoveredName) {
    var set = String(identity.setCode || '').trim().toUpperCase();
    var num = String(identity.cardNumber || '').trim();
    if (!/^[A-Z0-9]{2,6}$/.test(set) || !/^[A-Za-z0-9]+$/.test(num)) return Promise.resolve(null);
    return fetchVia('https://mtgch.com/api/v1/card/' + encodeURIComponent(set) + '/' + encodeURIComponent(num))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.name || j.detail || j.message) return null;
        // Name gate: the exact endpoint must be the card we hovered. A suffixed
        // collector number (e.g. "278s") can resolve to a plain print instead
        // (BLB/278 → Forest) — never let that wrong card's text leak in.
        var hLower = String(hoveredName || '').toLowerCase().trim();
        if (hLower && String(j.name).toLowerCase().trim() !== hLower) return null;
        return {
          n: j.atomic_translated_name || j.zhs_name || j.name,
          t: normalizeCardText(j.atomic_translated_text || j.zhs_text || '') || undefined,
          y: normalizeCardText(j.atomic_translated_type || j.zhs_type_line || '') || undefined,
          fn: normalizeCardText(j.atomic_translated_flavor_name || j.zhs_flavor_name || '') || undefined,
          f: normalizeCardText(j.atomic_translated_flavor_text || j.zhs_flavor_text || '') || undefined,
          c: j.mana_cost || undefined,
          p: j.power != null ? j.power : undefined,
          q: j.toughness != null ? j.toughness : undefined,
          l: j.loyalty != null ? j.loyalty : undefined,
          d: j.defense != null ? j.defense : undefined,
          _src: 'api'
        };
      })
      .catch(function () { return null; });
  }

  // Scryfall is a second source for print-level stats. MTGGoldfish already
  // gives us the set + collector number, and spoiler cards can appear here
  // before they are present in the MTGJSON snapshot used to build our local
  // translation DB. Only request it when the caller is missing a stat.
  function fetchScryfallCard(identity, hoveredName) {
    var set = String(identity && identity.setCode || '').trim().toUpperCase();
    var num = String(identity && identity.cardNumber || '').trim();
    if (!/^[A-Z0-9]{2,6}$/.test(set) || !/^[A-Za-z0-9]+$/.test(num)) return Promise.resolve(null);

    var cacheKey = set + '/' + num;
    var cached = scryfallCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.result);

    return fetchVia('https://api.scryfall.com/cards/' + encodeURIComponent(set) + '/' + encodeURIComponent(num))
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.name || j.object === 'error') return null;
        var hLower = String(hoveredName || '').toLowerCase().trim();
        if (hLower && String(j.name).toLowerCase().trim() !== hLower) return null;

        var face = Array.isArray(j.card_faces) ? j.card_faces[0] : null;
        var pick = function (field) {
          return j[field] != null ? j[field] : (face && face[field] != null ? face[field] : undefined);
        };
        var result = { n: j.name, _src: 'scryfall' };
        var cost = pick('mana_cost');
        var power = pick('power');
        var toughness = pick('toughness');
        var loyalty = pick('loyalty');
        var defense = pick('defense');
        if (cost) result.c = cost;
        if (power != null) result.p = power;
        if (toughness != null) result.q = toughness;
        if (loyalty != null) result.l = loyalty;
        if (defense != null) result.d = defense;
        return result.c || result.p != null || result.q != null || result.l != null || result.d != null
          ? result : null;
      })
      .catch(function () { return null; })
      .then(function (result) {
        scryfallCache.set(cacheKey, {
          result: result,
          // A miss is temporary for spoiler cards; don't permanently cache it.
          expiresAt: Date.now() + (result ? 7 * 24 * 60 * 60 * 1000 : SCRYFALL_MISS_TTL_MS),
        });
        return result;
      });
  }

  function supplementWithScryfall(result, cardName, identity) {
    if (!identity || !identity.setCode || !identity.cardNumber || (result && result.c)) {
      return Promise.resolve(result);
    }
    return fetchScryfallCard(identity, cardName).then(function (extra) {
      if (!extra) return result;
      var merged = Object.assign({}, result || {}, extra);
      var key = apiCacheKey(cardName, identity);
      if (key) {
        apiCache.set(key, merged);
        if (apiCache.size > API_CACHE_MAX) apiCache.delete(apiCache.keys().next().value);
        persistApiCache();
      }
      return merged;
    });
  }

  // Fuzzy name search (2 requests: card-names + result). Kept as the fallback
  // for alt-only paths that have no card identity, and whenever the exact
  // endpoint 404s or mismatches.
  function fuzzyQueryMtgch(name) {
    var enc = encodeURIComponent(name);
    // /card-names is a clean name lookup whose top hit is the card we want, but
    // the endpoint is best-effort: it has been observed to 404, and the /result
    // step below carries the same translated name (atomic_translated_name), so
    // a /card-names failure must not abort the whole lookup.
    var lookupName = fetchVia('https://mtgch.com/api/v1/card-names/?q=' + enc + '&size=1')
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (d) { return (d && (d.items || [])[0] || {}).translated_name || null; });
    return lookupName
      .then(function (zhName) {
        // /result is fuzzy AND paginated: with page_size=1 the first page can
        // be a different card (e.g. "reanimate" → "Madame Hydra, Reanimated"
        // while the real Reanimate sits on a later page). Ask for a large page
        // and scan every item for an exact English-name match. A non-matching
        // card's name/text/cost must never leak into the tooltip — this was
        // why hovering Reanimate showed 复生的九头蛇夫人 (wrong card).
        return fetchVia('https://mtgch.com/api/v1/result?q=%22' + enc + '%22&unique=oracle_id&page_size=20')
          .then(function (r) { return r.ok ? r.json() : Promise.reject(r); })
          .then(function (sd) {
            var nameLower = name.toLowerCase().trim();
            var items = sd.items || [];
            var exact = null;
            for (var i = 0; i < items.length; i++) {
              if (items[i] && String(items[i].name || '').toLowerCase().trim() === nameLower) {
                exact = items[i];
                break;
              }
            }
            if (!exact) {
              // No exact card among the fuzzy results — show the name alone
              // rather than a different card's oracle text.
              return { n: zhName || name, _src: 'api' };
            }
            return {
              n: exact.atomic_translated_name || exact.zhs_name || zhName || name,
              t: normalizeCardText(exact.atomic_translated_text || exact.zhs_text || '') || undefined,
              y: normalizeCardText(exact.atomic_translated_type || exact.zhs_type_line || '') || undefined,
              fn: normalizeCardText(exact.atomic_translated_flavor_name || exact.zhs_flavor_name || '') || undefined,
              f: normalizeCardText(exact.atomic_translated_flavor_text || exact.zhs_flavor_text || '') || undefined,
              c: exact.mana_cost || undefined,
              p: exact.power || undefined,
              q: exact.toughness || undefined,
              l: exact.loyalty || undefined,
              d: exact.defense || undefined,
              _src: 'api'
            };
          });
      });
  }

  // Public lookup used by the hover paths. `identity` ({setCode, cardNumber})
  // is present on the fiber paths (hand / stack / deck cover / preview) —
  // those get ONE exact request with zero wrong-card risk. Alt-only paths pass
  // no identity and use the fuzzy search. Results cache by identity when one
  // is available, otherwise under the card name.
  function queryMtgch(name, identity) {
    var key = apiCacheKey(name, identity);
    var pending = apiQueue.get(key);
    if (pending) return pending;

    pending = new Promise(function (resolve) {
      var runFuzzy = function () {
        fuzzyQueryMtgch(name).then(resolve, function () { resolve({ n: name, _src: 'miss' }); });
      };
      if (identity && identity.setCode && identity.cardNumber) {
        fetchExactCard(identity, name).then(function (r) {
          if (r) resolve(r);
          else runFuzzy();
        });
      } else {
        runFuzzy();
      }
    })
      .catch(function () { return { n: name, _src: 'miss' }; })
      .then(function (r) {
        r._flavorChecked = true;
        if ((!r.t && !r.o) || !r.f) r._cacheAt = Date.now();
        apiCache.set(key, r);
        if (apiCache.size > API_CACHE_MAX) apiCache.delete(apiCache.keys().next().value);
        persistApiCache();
        apiQueue.delete(key);
        return r;
      });

    apiQueue.set(key, pending);
    return pending;
  }

  // --- Core lookup --------------------------------------------------------

  // True when a name is an actual Chinese translation, not the English
  // fallback the DB build stores for cards that have no translation yet
  // (translation-pending spoilers, some tokens). Such a local entry must not
  // shadow the API, which can still supply the real Chinese name.
  function isTranslatedName(name) {
    return typeof name === 'string' && /[\u3400-\u9FFF\uF900-\uFAFF]/.test(name);
  }

  function lookupCard(cardName, identity) {
    if (!cardName) return Promise.resolve(null);
    var key = cardName.trim().toLowerCase();
    if (!key || key === 'face-down card') return Promise.resolve(null);

    // 1. Local DB (curated, authoritative — checked first so a stale / wrongly
    //    cached mtgch entry can never shadow a correct DB entry)
    if (zhDB) {
      var local = zhDB.get(key);
      if (local) {
        return Promise.resolve(applyPrintFlavor(entryToCard(local, 'local'), identity));
      }
    }

    // 2. mtgch cache (fastest for cards not in the DB)
    var cached = getCachedApiResult(apiCacheKey(cardName, identity));
    if (cached) return Promise.resolve(cached);

    // 3. DB still loading — wait, but don't block forever
    if (!dbLoadDone && dbLoadPromise) {
      return dbLoadPromise.then(function () {
        if (zhDB) {
          var l2 = zhDB.get(key);
          if (l2) return applyPrintFlavor(entryToCard(l2, 'local'), identity);
        }
        return queryMtgch(cardName.trim(), identity);
      });
    }

    // 4. Fallback to API
    return queryMtgch(cardName.trim(), identity);
  }

  // DB entry → display card. Fields: t=text, y=type, fn/f=flavor name/text,
  // c=mana cost, p/q=power/toughness, l=loyalty, d=defense, o=1 (intentionally
  // textless — no runtime API upgrade needed).
  function entryToCard(local, src) {
    var r = { n: local.n, _src: src };
    if (local.t) r.t = normalizeCardText(local.t);
    if (local.y) r.y = normalizeCardText(local.y);
    if (local.fn) r.fn = normalizeCardText(local.fn);
    if (local.f) r.f = normalizeCardText(local.f);
    if (local.c) r.c = local.c;
    if (local.p) r.p = local.p;
    if (local.q) r.q = local.q;
    if (local.l) r.l = local.l;
    if (local.d) r.d = local.d;
    if (local.o) r.o = 1;
    return r;
  }

  // Overlay print-level flavor for reprints whose flavor varies by set — the
  // local DB only carries a name-level flavor field when it is identical across
  // every printing, so reprinting a card never leaks another set's flavor text.
  function applyPrintFlavor(card, identity) {
    if (!card || !zhPrints || !identity) return card;
    var set = String(identity.setCode || '').trim().toUpperCase();
    var num = String(identity.cardNumber || '').trim().toLowerCase();
    if (!set || !num) return card;
    var pf = zhPrints.get(set + '/' + num);
    if (!pf) return card;
    if (pf[0]) card.f = normalizeCardText(pf[0]);
    if (pf[1]) card.fn = normalizeCardText(pf[1]);
    return card;
  }

  // --- Panel creation ------------------------------------------------------

  var panel = null;
  var dragHandle = null;

  // v1.0.0: also re-create when the panel has been detached from the document —
  // MTGGoldfish navigates via Turbo, which swaps <body>'s children, taking our
  // appended panel along with it. ensurePanel is called again on the next card
  // hover (presentCard), so the tooltip keeps working after page transitions.
  function ensurePanel() {
    if (panel && document.body.contains(panel)) return;
    panel = document.createElement('div');
    panel.id = 'mtg-cn-browser-panel';
    panel.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;display:none;visibility:hidden;max-width:320px;max-height:50vh;overflow:auto;padding:9px 11px;border:1px solid rgba(var(--mtg-cn-browser-border-color),var(--mtg-cn-browser-border-opacity));border-radius:6px;background:rgba(var(--mtg-cn-browser-bg-color),var(--mtg-cn-browser-bg-opacity));color:var(--mtg-cn-browser-text-color);box-shadow:0 4px 18px rgba(0,0,0,.45);pointer-events:none;font:13px/1.5 system-ui,-apple-system,sans-serif';

    dragHandle = document.createElement('div');
    dragHandle.textContent = '⠯ ⠯ ⠯';
    dragHandle.style.cssText = 'display:none;height:20px;cursor:grab;margin:-9px -11px 6px -11px;border-radius:6px 6px 0 0;background:rgba(255,255,255,0.06);color:rgba(255,255,255,0.45);text-align:center;font-size:11px;line-height:20px;letter-spacing:4px;user-select:none;-webkit-user-select:none';
    panel.appendChild(dragHandle);
    document.body.appendChild(panel);
    panel.addEventListener('mousedown', onPanelMouseDown);
    // Inline core colors via CSSOM — readable even when a strict CSP (Scryfall)
    // blocks the injected <style> with the CSS variables.
    applyPanelInlineColors(settings);
    applyPanelMode();
  }

  function onPanelMouseDown(e) {
    if (settings.panelMode !== 'fixed' || e.target !== dragHandle || e.button !== 0) return;
    e.preventDefault();
    dragHandle.style.cursor = 'grabbing';
    dragState = { sX: e.clientX, sY: e.clientY, pL: panel.offsetLeft, pT: panel.offsetTop };
    document.addEventListener('mousemove', onDragMove);
    document.addEventListener('mouseup', onDragUp);
  }

  function applyPanelMode() {
    if (!panel) return;
    writeStyleTag();
    if (dragHandle) dragHandle.style.display = settings.panelMode === 'fixed' ? 'block' : 'none';
    panel.style.pointerEvents = settings.panelMode === 'fixed' ? 'auto' : 'none';
    if (settings.panelMode === 'fixed' && settings.panelPosition) {
      panel.style.left = settings.panelPosition.left + 'px';
      panel.style.top = settings.panelPosition.top + 'px';
    }
  }

  // --- Drag (fixed mode) ---------------------------------------------------

  var dragState = null;

  function onDragMove(e) {
    if (!dragState) return;
    panel.style.left = (dragState.pL + e.clientX - dragState.sX) + 'px';
    panel.style.top = (dragState.pT + e.clientY - dragState.sY) + 'px';
  }

  function onDragUp() {
    if (!dragState) return;
    document.removeEventListener('mousemove', onDragMove);
    document.removeEventListener('mouseup', onDragUp);
    dragState = null;
    dragHandle.style.cursor = 'grab';
    settings.panelPosition = { left: parseInt(panel.style.left, 10) || 0, top: parseInt(panel.style.top, 10) || 0 };
    saveSettings();
  }

  // --- Positioning ---------------------------------------------------------

  function getViewport() {
    return { width: Number(root.innerWidth) || 1024, height: Number(root.innerHeight) || 768 };
  }

  function calculatePanelPosition(anchorRect, panelSize, viewport, options) {
    if (!options) options = {};
    var gap = options.gap != null ? options.gap : 12;
    var margin = options.margin != null ? options.margin : 12;
    var w = Math.max(0, panelSize.width || 0);
    var h = Math.max(0, panelSize.height || 0);
    var rightSpace = viewport.width - anchorRect.right;
    // options.preferSide ('left' / 'right') forces a side — used on
    // MTGGoldfish / MTGDecks where the site's own hover popover opens to the
    // right of the card link; fall back to the other side when it doesn't fit.
    var prefSide = options.preferSide === 'left' ? 'left'
      : options.preferSide === 'right' ? 'right'
      : (rightSpace >= w + gap ? 'right' : anchorRect.left >= w + gap ? 'left' : 'right');
    if (prefSide === 'left' && anchorRect.left < w + gap && rightSpace >= w + gap) prefSide = 'right';
    if (prefSide === 'right' && rightSpace < w + gap && anchorRect.left >= w + gap) prefSide = 'left';
    var prefLeft = prefSide === 'right' ? anchorRect.right + gap : anchorRect.left - w - gap;
    var prefTop = anchorRect.top + (anchorRect.height - h) / 2;
    return {
      left: Math.min(Math.max(prefLeft, margin), Math.max(margin, viewport.width - w - margin)),
      top: Math.min(Math.max(prefTop, margin), Math.max(margin, viewport.height - h - margin)),
    };
  }

  // --- Render --------------------------------------------------------------

  function prefixLines(text) {
    return normalizeCardText(text).split('\n').map(function (line) {
      return line.trim() === '' ? line : '· ' + line;
    }).join('\n');
  }

  function renderPanel(card, cardNameEn) {
    clearPanel();
    var doc = document;

    // Header row — card name on the left, mana cost top-right on the same line
    // (classic Magic card layout). The name column shrinks (min-width:0) so a
    // long name wraps instead of pushing the cost off-panel.
    var header = doc.createElement('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:flex-start;gap:10px';
    var nameCol = doc.createElement('div');
    nameCol.style.cssText = 'min-width:0;flex:1';
    var nameEl = doc.createElement('div');
    nameEl.textContent = card.n;
    nameEl.style.cssText = 'color:var(--mtg-cn-browser-name-color);font-size:var(--mtg-cn-browser-name-size);font-weight:700;line-height:1.25';
    nameCol.appendChild(nameEl);
    header.appendChild(nameCol);
    if (card.c) {
      var costEl = doc.createElement('div');
      costEl.className = 'mtg-cn-browser-cost-row';
      costEl.innerHTML = manaHtml(card.c);
      costEl.style.cssText = 'font-size:var(--mtg-cn-browser-name-size);line-height:1.25;white-space:nowrap;margin-top:1px';
      header.appendChild(costEl);
    }
    panel.appendChild(header);

    var enEl = doc.createElement('div');
    enEl.textContent = cardNameEn;
    enEl.style.cssText = 'color:var(--mtg-cn-browser-en-name-color);font-size:var(--mtg-cn-browser-en-name-size);margin-top:2px';
    panel.appendChild(enEl);

    if (card.y) {
      var typeEl = doc.createElement('div');
      typeEl.textContent = card.y;
      typeEl.style.cssText = 'color:var(--mtg-cn-browser-type-color);font-size:var(--mtg-cn-browser-type-size);font-style:italic;font-weight:300;margin-top:3px';
      panel.appendChild(typeEl);
    }

    if (card.t) {
      var textEl = doc.createElement('div');
      textEl.className = 'mtg-cn-browser-rules';
      // Escape first, then substitute mana symbols with icon spans — the only
      // HTML that reaches innerHTML is the <i class="ms …"> we insert.
      textEl.innerHTML = renderRulesText(prefixLines(card.t));
      textEl.style.cssText = 'color:var(--mtg-cn-browser-text-color);font-size:var(--mtg-cn-browser-text-size);font-weight:400;line-height:1.5;margin-top:6px;white-space:pre-wrap';
      panel.appendChild(textEl);
    }

    if (card.fn || card.f) {
      var flavorEl = doc.createElement('div');
      flavorEl.className = 'mtg-cn-browser-flavor';
      var flavorHtml = '';
      if (card.fn) {
        flavorHtml += '<div class="mtg-cn-browser-flavor-name">' + escapeHtml(normalizeCardText(card.fn)) + '</div>';
      }
      if (card.f) flavorHtml += renderRulesText(card.f);
      flavorEl.innerHTML = flavorHtml;
      flavorEl.style.cssText = 'color:var(--mtg-cn-browser-flavor-color);font-size:var(--mtg-cn-browser-flavor-size);font-weight:400;line-height:1.5;margin-top:7px;font-style:italic;opacity:.86;white-space:pre-wrap';
      panel.appendChild(flavorEl);
    }

    // P/T footer — bottom-right corner (power/toughness, loyalty, or defense)
    var ptHtml = cardPowerToughness(card);
    if (ptHtml) {
      var ptRow = doc.createElement('div');
      ptRow.className = 'mtg-cn-browser-pt-row';
      ptRow.innerHTML = ptHtml;
      ptRow.style.cssText = 'color:var(--mtg-cn-browser-pt-color);font-size:var(--mtg-cn-browser-pt-size);margin-top:6px;text-align:right;line-height:1.2';
      panel.appendChild(ptRow);
    }

    var srcEl = doc.createElement('div');
    srcEl.textContent = card._src === 'local' ? '📦 本地' : card._src === 'api' ? '🌐 mtgch' : card._src === 'scryfall' ? '🌐 Scryfall' : card._src === 'local+api' ? '📦+🌐' : card._src === 'local+scryfall' ? '📦+🌐 Scryfall' : '';
    srcEl.style.cssText = 'color:var(--mtg-cn-browser-source-color);font-size:var(--mtg-cn-browser-source-size);margin-top:6px;text-align:right';
    panel.appendChild(srcEl);
  }

  // --- MTG mana-symbol rendering ------------------------------------------
  // Glyphs come from the official Mana font (mana.andrewgioia.com). Known
  // symbol → class map; anything unrecognized stays as literal {…} text.

  var MANA_SPECIAL = {
    't': 'tap', 'q': 'untap', 's': 's', 'x': 'x', 'y': 'y', 'z': 'z',
    'e': 'e', '∞': 'infinity', '½': 'half', '1/2': 'half',
    'chaos': 'chaos', '1000000': '1000000'
  };

  function manaClass(sym) {
    var inner = String(sym || '').replace(/^\{/, '').replace(/\}$/, '').trim().toLowerCase();
    if (!inner) return null;
    if (MANA_SPECIAL[inner]) return 'ms-' + MANA_SPECIAL[inner];
    // Hybrid "w/u", phyrexian "w/p", hybrid-phyrexian "w/u/p", generic hybrid "2/w",
    // numbers "0".."20", "100", and the single colors w/u/b/r/g/c.
    var cleaned = inner.replace(/[^a-z0-9]/g, '');
    if (!cleaned || !/^[0-9wubrgpc]+$/.test(cleaned)) return null;
    return 'ms-' + cleaned;
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Turn a mana-cost string ("{2}{W}{W}") into icon spans (boxed, cost style).
  function manaHtml(costText) {
    if (!costText) return '';
    return String(costText).replace(/\{[^}]+\}/g, function (m) {
      var cls = manaClass(m);
      return cls ? '<i class="ms ms-cost ' + cls + '"></i>' : escapeHtml(m);
    });
  }

  // Rules text with inline mana symbols. v1.18.0 of the Mana font ships the
  // glyphs as monochrome font faces; the color version is only reachable through
  // the boxed .ms-cost class (e.g. .ms-cost.ms-w = white circle, .ms-cost.ms-u
  // = blue circle), so rules-text symbols get the same cost treatment as the
  // mana-cost row — which is also what a physical Magic card shows in its text.
  function renderRulesText(text) {
    var esc = escapeHtml(normalizeCardText(text));
    return esc.replace(/\{[^}]+\}/g, function (m) {
      var cls = manaClass(m);
      return cls ? '<i class="ms ms-cost ' + cls + '"></i>' : m;
    });
  }

  // P/T / loyalty / defense footer as plain text — "2/1", "*/4", "3" — no
  // glyph icons (per user preference; the */* form reads like the card itself).
  function cardPowerToughness(card) {
    if (card.p != null && card.q != null) {
      return escapeHtml(card.p) + '/' + escapeHtml(card.q);
    }
    if (card.l != null) return escapeHtml(card.l);
    if (card.d != null) return escapeHtml(card.d);
    return '';
  }

  function clearPanel() {
    while (panel.lastChild) {
      if (panel.lastChild === dragHandle) break;
      panel.removeChild(panel.lastChild);
    }
  }

  // --- Card hover state ----------------------------------------------------

  var currentAnchor = null;
  var currentCardName = null;
  var currentSerial = 0;
  var currentCard = null;

  function showPanel(anchorEl, card, cardNameEn) {
    currentCard = card;
    renderPanel(card, cardNameEn);
    panel.style.display = 'block';
    panel.style.visibility = 'hidden';
    if (settings.panelMode !== 'fixed') positionPanel(anchorEl);
    panel.style.visibility = 'visible';
    if (settings.panelMode === 'follow') startFollowing();
    try {
      var _r = panel.getBoundingClientRect();
      LOG('Panel shown:', cardNameEn, '@', Math.round(_r.left) + ',' + Math.round(_r.top),
        'size', Math.round(_r.width) + 'x' + Math.round(_r.height),
        'inDoc', document.body.contains(panel));
    } catch (_e) { WARN('Panel diagnostic failed:', _e); }
  }

  // True when the current card is missing info the mtgch API could supply:
  // rules text (and the card isn't an intentionally textless vanilla, o=1), a
  // mana cost on a non-land, or the stat line on a creature / planeswalker
  // (P/T or loyalty). magic-cards-zhs oracle carries no cost/P/T at all, so a
  // creature whose English name failed the MTGJSON faceName match is exactly
  // the case this catches — local data then gets its basic info filled in
  // from mtgch in the background.
  function cardNeedsUpgrade(card, identity) {
    if (!card) return false;
    if (!isTranslatedName(card.n)) return true; // name is still the English fallback — ask the API
    var y = String(card.y || '');
    var isLand = /地|Land/.test(y);
    var isToken = /衍生/.test(y); // tokens have no mana cost by nature
    var hasStatLine = /生物|Creature|鹏洛客|Planeswalker/.test(y);
    if (!card.t && !card.o) return true; // missing rules text
    if (identity && !card.f) return true; // exact API can supply translated flavor text
    if (!card.c && !isLand && !isToken) return true; // missing mana cost on a non-land, non-token
    if (hasStatLine && card.p == null && card.q == null && card.l == null && card.d == null) return true;
    return false;
  }

  // Fill in oracle text / cost / P/T the local DB lacks, in the background.
  // Fires whenever cardNeedsUpgrade() is true, not only for missing text.
  // Only missing fields are merged in (local name/type/text win), so nothing
  // local is ever overwritten. Results are cached, so each card costs the API
  // exactly once across sessions.
  function upgradeCard(cardName, serial, identity) {
    var key = apiCacheKey(cardName, identity);
    if (!key) return;
    var cached = getCachedApiResult(key);
    var done = function (result) {
      if (!result) return;
      if (currentSerial !== serial || currentCardName !== cardName) return;
      var cur = currentCard || {};
      var merged = Object.assign({}, cur);
      var changed = false;
      if (!merged.t && result.t) { merged.t = result.t; changed = true; }
      if (!merged.y && result.y) { merged.y = result.y; changed = true; }
      if (!merged.fn && result.fn) { merged.fn = result.fn; changed = true; }
      if (!merged.f && result.f) { merged.f = result.f; changed = true; }
      if (!merged.c && result.c) { merged.c = result.c; changed = true; }
      if (merged.p == null && result.p != null) { merged.p = result.p; changed = true; }
      if (merged.q == null && result.q != null) { merged.q = result.q; changed = true; }
      if (merged.l == null && result.l != null) { merged.l = result.l; changed = true; }
      if (merged.d == null && result.d != null) { merged.d = result.d; changed = true; }
      if (!merged.n) { merged.n = result.n || cardName; changed = true; }
      else if (!isTranslatedName(merged.n) && isTranslatedName(result.n)) {
        merged.n = result.n; changed = true; // replace the English fallback with the real translation
      }
      if (!changed) return; // API had nothing this card was missing
      if (cur._src === 'local' && result._src === 'scryfall') merged._src = 'local+scryfall';
      else merged._src = cur._src === 'local' ? 'local+api' : (result._src || cur._src || '');
      LOG('Upgraded:', merged.n, '(missing fields filled)');
      showPanel(currentAnchor, merged, cardName);
    };
    var enrich = function (result) {
      supplementWithScryfall(result, cardName, identity).then(done, function () { done(result); });
    };
    if (cached) { enrich(cached); return; }
    setTimeout(function () {
      queryMtgch(cardName, identity).then(enrich).catch(function () {});
    }, 60); // tiny stagger — the API is shared with the mtgch site
  }

  function hidePanel() {
    // Fixed mode pins the panel: it stays up across hovers and must never be
    // auto-hidden. pointerout, preview teardown, and the fiber poll all call
    // hidePanel — in fixed mode those are no-ops (otherwise the pinned panel
    // vanishes as soon as you stop hovering a card / the preview remounts).
    // If the cursor stops hovering, the panel keeps showing the last card's
    // translation until the next hover triggers a refresh. It only goes away
    // when the mode is switched back to follow.
    if (settings.panelMode === 'fixed') return;
    stopFollowing();
    panel.style.display = 'none';
    panel.style.visibility = 'hidden';
    currentAnchor = null;
    currentCardName = null;
    currentCard = null;
    panelOwner = null;
  }

  function getAnchorRect(anchor) {
    if (!anchor) return null;
    if (typeof anchor.getBoundingClientRect === 'function') return anchor.getBoundingClientRect();
    // DOMRect-like or {left, top, width, height} (hand-card bounds / mouse point)
    if (typeof anchor.left === 'number' && typeof anchor.top === 'number') {
      var w = anchor.width || 1;
      var h = anchor.height || 1;
      return { left: anchor.left, top: anchor.top, right: anchor.left + w, bottom: anchor.top + h, width: w, height: h };
    }
    return null;
  }

  function positionPanel(anchorEl) {
    var r = getAnchorRect(anchorEl);
    if (!r) return;
    var ps = { width: panel.offsetWidth || 300, height: panel.offsetHeight || 100 };
    // Sites with their own card-image hover panel (MTGGoldfish popover,
    // CubeCobra autocard popup): anchor to IT and place our panel beside the
    // image (right-first, never covering it). When the site popover isn't up
    // yet or on other sites, fall back to the hovered element itself.
    var pr = null;
    if (SITE === 'mtggoldfish') pr = mtggoldfishPopoverRect();
    else if (SITE === 'cubecobra') pr = cubecobraPreviewRect();
    if (pr) {
      var beside = positionBesideCard(pr, ps, getViewport());
      panel.style.left = beside.left + 'px';
      panel.style.top = beside.top + 'px';
      return;
    }
    // Moxfield: the tooltip follows the cursor (right of the mouse first,
    // then left) instead of anchoring to a fixed preview panel. Normalize the
    // point rect through getAnchorRect — rectFromPoint has no right/bottom,
    // which would make calculatePanelPosition produce NaN.
    if (SITE === 'moxfield') r = getAnchorRect(rectFromPoint(lastMouse.x, lastMouse.y));
    var opts = {};
    // Default to the RIGHT of the anchor (card name / image / cursor);
    // calculatePanelPosition falls back to the left when the right is full.
    if (!IS_MANABREW) opts.preferSide = 'right';
    var pos = calculatePanelPosition(r, ps, getViewport(), opts);
    panel.style.left = pos.left + 'px';
    panel.style.top = pos.top + 'px';
  }

  var repositionPanel = function () {
    if (settings.panelMode === 'fixed' || !currentAnchor || panel.style.display === 'none') return;
    positionPanel(currentAnchor);
  };

  // --- rAF following -------------------------------------------------------

  var followId = null;

  function scheduleTick(fn) {
    return typeof root.requestAnimationFrame === 'function' ? root.requestAnimationFrame(fn) : setTimeout(fn, 16);
  }

  function cancelTick(id) {
    if (id == null) return;
    if (typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(id);
    else clearTimeout(id);
  }

  function startFollowing() {
    stopFollowing();
    (function tick() {
      if (settings.panelMode === 'fixed' || !currentAnchor || panel.style.display === 'none') { stopFollowing(); return; }
      repositionPanel();
      followId = scheduleTick(tick);
    })();
  }

  function stopFollowing() {
    if (followId) { cancelTick(followId); followId = null; }
  }

  // --- DOM card detection --------------------------------------------------

  function isValidCardName(a) {
    if (!a) return false;
    a = a.trim();
    if (!a || a === 'Face-down card') return false;
    if (/^\{[^}]+\}$/.test(a)) return false; // a mana symbol like {T} / {2}{W}
    if (a.length < 2) return false;
    return true;
  }

  function findCardInDOM(target) {
    var el = target;
    for (var d = 0; d < 10 && el && el !== document.body; d++) {
      if (el.nodeType !== 1) { el = el.parentElement; continue; }
      if (el.tagName === 'IMG') {
        if (isCardImage(el)) return el;
      } else if (el.querySelector && isCardContainer(el)) {
        var img = el.querySelector('img');
        if (isCardImage(img)) return img;
      }
      el = el.parentElement;
    }
    return null;
  }

  // Only probe for a card image inside a container that LOOKS like a card (a
  // card tile / deck card / draft pick). Probing every ancestor with
  // querySelector('img') made hovering BLANK space inside a big page layout
  // (a deck grid, a scroll list) resolve to the FIRST card image anywhere in
  // that container — the tooltip then showed the first deck's cover card
  // ("希望之光尼科") no matter where the cursor actually was. Card-shaped
  // containers never span the whole page, so restricting the probe to them
  // keeps deck-card / card-tile hover working while empty-space hover matches
  // nothing.
  function isCardContainer(el) {
    var cn = el.className && typeof el.className === 'string' ? el.className : '';
    return cn.indexOf('rounded-lg') !== -1 || cn.indexOf('bg-card') !== -1 ||
           cn.indexOf('DraftCard') !== -1 || cn.indexOf('rounded-xl') !== -1;
  }

  function isCardImage(img) {
    return !!img && img.alt && img.alt !== 'Face-down card' && img.src && img.src.indexOf('scryfall') !== -1;
  }

  // Deck covers on the selection page (/play/offline/constructed) are card
  // images whose alt is the DECK name, not a card name. Resolve the actual
  // cover card (usually the commander) from the React fiber's `cover` prop
  // (DeckCoverImage / DeckSelectionCard memoizedProps) — `resolveCoverCard`
  // picks the commander for commander decks, else the first card. Returns the
  // full identity (name + setCode + cardNumber) so the exact API endpoint can
  // be used for covers that miss the local DB.
  function deckCoverIdentity(el) {
    var f = getFiberFromNode(el);
    var guard = 0;
    while (f && guard++ < 60) {
      var p = f.memoizedProps;
      if (p && typeof p === 'object' && p.cover && p.cover.identity && typeof p.cover.identity.name === 'string') {
        return p.cover.identity;
      }
      f = f.return;
    }
    return null;
  }

  // --- MTGGoldfish / MTGDecks card links ------------------------------------
  // Both sites render card names as text links, so hover detection works on
  // the anchor itself instead of a card image:
  //   mtggoldfish: <a data-card-id="Name [SET]" href="/price/{set-slug}/{num}/{slug}">
  //     → name = link text; identity = set code from data-card-id + collector
  //       number from the /price/ href (feeds the exact mtgch endpoint).
  //     Pure-image displays (visual deck view / article tiles) are
  //     <a href="/price/…"><img alt="Name" src="cards.mtggoldfish.com/images/…"></a>
  //     → name from the img alt; identity is recovered from the enclosing
  //       price link or data-card-url when the page exposes either one.
  //   mtgdecks:    <a href="/prices/{slug}" image="/img/card/{SET}/{slug}-{num}.jpg">
  //     → name = link text (or the inner img's alt); identity parsed from the
  //       image URL. Card tiles (staples/visual views) are <img … alt="Name"
  //       src="/img/card/{SET}/…"> — handled by the img branch, plus a small
  //       container fallback for the name label under a tile.
  // Returns a hit { el, name, identity } or null.

  // A card face image on mtggoldfish: their card-image CDN
  // (cards.mtggoldfish.com/images/…, cdn1.mtggoldfish.com/images/…) or a
  // Scryfall image — but never the generic card back or site assets.
  function isMtggoldfishCardImage(img) {
    var src = img.src || '';
    if (!src) return false;
    if (/\/gf\/back\.jpg/.test(src) || /\/assets\//.test(src)) return false;
    return /mtggoldfish\.com\/images\//.test(src) || /scryfall/.test(src);
  }

  // Strip set-code / foil / count annotations from an image alt (or
  // data-card-id) so the remaining string is the plain card name the local DB
  // keys on. MTGGoldfish price-page images use alt="Spectral Sailor [FDN]",
  // Scryfall images alt="Spectral Sailor (Foundations #746)". Card names never
  // contain [brackets]; the only paren forms stripped are trailing markers
  // like (F) / (FOIL) / (2) / (Set #Num) — real names such as
  // "B.F.M. (Big Furry Monster)" keep their parentheses.
  function cleanCardName(raw) {
    var s = String(raw || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ');
    for (var i = 0; i < 4; i++) {
      var t = s.replace(/\s*\((?:F|FOIL|NONFOIL|\d+|[^()]*#\s*[0-9A-Za-z★*-]+)\)\s*$/i, '');
      if (t === s) break;
      s = t;
    }
    return s.replace(/\s+/g, ' ').trim();
  }

  // Card URLs carry a print identity even when the hovered element is the
  // image inside the link. Accept both Scryfall's current singular /card/ form
  // and the older /cards/ form, plus suffixed collector numbers such as 209a.
  function parseScryfallIdentityFromHref(href) {
    var m = String(href || '').match(/\/cards?\/([a-z0-9]{2,6})\/([^/?#]+)(?:\/|$)/i);
    if (!m || !/\d/.test(m[2])) return null;
    var number = m[2];
    try { number = decodeURIComponent(number); } catch (_) {}
    return { setCode: m[1].toUpperCase(), cardNumber: number };
  }

  function firstAncestorAnchor(el) {
    var cur = el && el.parentElement;
    for (var i = 0; cur && i < 12; i++, cur = cur.parentElement) {
      if (cur.tagName === 'A' && cur.getAttribute('href')) return cur;
    }
    return null;
  }

  function firstAncestorCardUrl(el) {
    var cur = el;
    for (var i = 0; cur && i < 8; i++, cur = cur.parentElement) {
      if (!cur.querySelector) continue;
      var holder = cur.querySelector('[data-card-url]');
      if (holder && holder.getAttribute('data-card-url')) return holder.getAttribute('data-card-url');
    }
    return null;
  }

  function parseGoldfishIdentity(cardId, href) {
    var setM = String(cardId || '').match(/\[([A-Z0-9]{2,6})\]/i);
    var numM = String(href || '').match(/\/price\/[^/]+\/([^/]+)(?:\/|$)/i);
    if (!setM || !numM || !/\d/.test(numM[1])) return null;
    var number = numM[1];
    try { number = decodeURIComponent(number); } catch (_) {}
    return { setCode: setM[1].toUpperCase(), cardNumber: number };
  }

  function goldfishImageIdentity(img) {
    var alt = img && img.getAttribute ? img.getAttribute('alt') : '';
    var anchor = firstAncestorAnchor(img);
    var href = anchor && anchor.getAttribute('href');
    var identity = parseGoldfishIdentity(alt, href);
    if (identity) return identity;
    return parseGoldfishIdentity(alt, firstAncestorCardUrl(img));
  }

  function mtggoldfishHit(el) {
    if (el.tagName !== 'A' && el.tagName !== 'IMG') return null;

    if (el.tagName === 'A') {
      var cardId = el.getAttribute('data-card-id');
      if (!cardId) {
        // Pure-image cards (visual deck view / article tiles): the anchor has
        // no data-card-id — fall through to the image handling below.
        var wrapImg = el.querySelector('img');
        if (!wrapImg || !isMtggoldfishCardImage(wrapImg)) return null;
        el = wrapImg;
        cardId = null;
      } else {
        var name = (el.textContent || '').trim();
        if (!isValidCardName(name)) {
          // Anchors that wrap an image (hover thumbnails) have no text — take
          // the img alt, cleaned of set-code annotations.
          var innerImg = el.querySelector('img[alt]');
          if (innerImg) name = cleanCardName(innerImg.getAttribute('alt'));
        }
        if (!isValidCardName(name)) {
          // Last resort: strip "[SET]" / "<annotation>" / "(F)" from data-card-id
          name = cardId
            .replace(/<[^>]+>/g, ' ')
            .replace(/\[[A-Z0-9]{2,6}\]/g, ' ')
            .replace(/\([^)]*\)/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        }
        if (!isValidCardName(name)) return null;
        var identity = parseGoldfishIdentity(cardId, el.getAttribute('href'));
        return { el: el, name: name, identity: identity };
      }
    }

    // Pure card image: the UUID image URL exposes no identity, so recover it
    // from the enclosing price link or data-card-url when Goldfish provides it.
    if (!isMtggoldfishCardImage(el)) return null;
    var imgName = cleanCardName(el.getAttribute('alt'));
    if (!isValidCardName(imgName) || imgName === 'Generic Card Back') return null;
    return { el: el, name: imgName, identity: goldfishImageIdentity(el) };
  }

  function mtgdecksIdentity(url) {
    var setM = String(url || '').match(/\/img\/card\/([A-Z0-9]{2,6})\//);
    var numM = String(url || '').match(/-(\d+)\.jpg/);
    if (!setM || !numM) return null;
    return { setCode: setM[1], cardNumber: numM[1] };
  }

  function mtgdecksHit(el) {
    var anchor = null;
    var name = '';
    var identity = null;
    if (el.tagName === 'A' && el.getAttribute('image')) {
      // Deck view / sideboard: the name is the anchor's own text.
      anchor = el;
      name = (el.textContent || '').trim();
      if (!isValidCardName(name)) {
        var innerImg = el.querySelector('img[alt]');
        name = innerImg ? (innerImg.getAttribute('alt') || '').trim() : '';
      }
      identity = mtgdecksIdentity(el.getAttribute('image'));
    } else if (el.tagName === 'IMG' && el.getAttribute('alt') && /\/img\/card\//.test(el.src || '')) {
      // Image tile (staples / visual view): the img carries the name + identity.
      anchor = el;
      name = cleanCardName(el.getAttribute('alt'));
      identity = mtgdecksIdentity(el.src);
    } else if ((el.tagName === 'DIV' || el.tagName === 'LI' || el.tagName === 'TD') &&
               el.offsetWidth && el.offsetWidth < 420) {
      // Name label under a small card tile: the tile div holds exactly one
      // card image. The width guard keeps blank space in big page layouts from
      // matching the first card anywhere (same bug manabrew hit with grids).
      var imgs = el.querySelectorAll('img[alt]');
      var cardImg = null;
      var count = 0;
      for (var i = 0; i < imgs.length; i++) {
        if (/\/img\/card\//.test(imgs[i].src || '')) { cardImg = imgs[i]; count++; }
      }
      if (count === 1 && cardImg) {
        anchor = cardImg;
        name = cleanCardName(cardImg.getAttribute('alt'));
        identity = mtgdecksIdentity(cardImg.src);
      }
    }
    if (!anchor || !isValidCardName(name)) return null;
    return { el: anchor, name: name, identity: identity };
  }

  // --- Scryfall ------------------------------------------------------------
  // Card pages: <h1 class="card-text-title">Name {cost}</h1> and a big
  // <img class="card …" alt="Name (Set #Num)"> from cards.scryfall.io. Search
  // list rows are <a href="/card/{set}/{num}/{slug}">Name</a>. The card page
  // URL itself carries set + collector number → exact mtgch endpoint.
  function scryfallIdentity() {
    return parseScryfallIdentityFromHref(location.pathname || '');
  }

  function scryfallHit(el) {
    var name = '';
    var identity = null;
    if (el.tagName === 'IMG' && /cards\.scryfall\.io/.test(el.src || '')) {
      name = cleanCardName(el.getAttribute('alt'));
      identity = scryfallIdentity();
      if (!identity) {
        var imageAnchor = firstAncestorAnchor(el);
        identity = parseScryfallIdentityFromHref(imageAnchor && imageAnchor.getAttribute('href'));
      }
    } else if (el.tagName === 'A') {
      var href = el.getAttribute('href') || '';
      var cm = parseScryfallIdentityFromHref(href);
      name = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      if (cm && isValidCardName(name)) identity = cm;
    } else if (el.tagName === 'H1' && /card-text-title/.test(el.className || '')) {
      // "Spectral Sailor\n{U}" — take the first line, drop the trailing cost.
      name = String(el.textContent || '').split('\n')[0].trim();
      identity = scryfallIdentity();
    }
    if (!isValidCardName(name)) return null;
    return { el: el, name: name, identity: identity };
  }

  // --- EDHREC --------------------------------------------------------------
  // Card name links <a href="/cards/{slug}">Name</a> everywhere; card pages
  // show <h3>Name (Card)</h3> and <img src="card-images.edhrec.com" alt="Name">.
  // Articles render card names inside <span class="edhrecp__link"> which wraps
  // the desktop link (href may be /cards/ OR /commanders/), a mobile-only
  // <span class="fake-link"> duplicate, and embedded card blocks
  // <span class="Card_name__…">Name</span>.
  function edhrecHit(el) {
    var name = '';
    if (el.tagName === 'A') {
      var href = el.getAttribute('href') || '';
      // Card/commander links: /cards/ or /commanders/ paths, or any RELATIVE
      // link wrapped by EDHREC's .edhrecp__link card-name wrapper (articles use
      // /commanders/ for commander mentions). Absolute links inside the wrapper
      // (e.g. price links) are not card names.
      var inWrapper = !!(el.closest && el.closest('.edhrecp__link'));
      if (/^\/?(cards|commanders)\//.test(href) || (inWrapper && href.indexOf('/') === 0)) {
        name = (el.textContent || '').trim().replace(/\s+/g, ' ');
      }
    } else if (el.tagName === 'IMG' && /card-images\.edhrec\.com/.test(el.src || '')) {
      name = cleanCardName(el.getAttribute('alt'));
    } else if ((el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'H4') &&
               /\(Card\)\s*$/.test((el.textContent || '').trim())) {
      name = (el.textContent || '').trim().replace(/\s*\(Card\)\s*$/, '');
    } else if (el.tagName === 'SPAN') {
      var cls = String(el.className || '');
      if (cls.indexOf('edhrecp__link') !== -1) {
        // The card-name wrapper itself — hover its box. Name from the inner
        // link or the mobile fake-link.
        var innerA = el.querySelector('a');
        if (innerA) name = (innerA.textContent || '').trim();
        else {
          var innerFl = el.querySelector('.fake-link');
          if (innerFl) name = (innerFl.textContent || '').trim();
        }
      } else if (cls === 'fake-link' && el.closest && el.closest('.edhrecp__link, [class*="ArticlePage_content"]')) {
        // Article-prose mobile duplicate of a card link.
        name = (el.textContent || '').trim().replace(/\s+/g, ' ');
      } else if (cls.indexOf('Card_name') !== -1) {
        // Embedded card block in an article: <span class="Card_name__…">Name</span>.
        name = (el.textContent || '').trim().replace(/\s+/g, ' ');
      }
    }
    if (!isValidCardName(name)) return null;
    return { el: el, name: name, identity: null };
  }

  // --- Moxfield ------------------------------------------------------------
  // Decklist card names: <a class="table-deck-row-link" href="/cards/{id}-{slug}">
  // Card images: <img src="assets.moxfield.net/cards/card-{id}-normal.webp"
  // alt="Name"> — the alt on DFC piles is "Front"/"Back"/"Transform", which is
  // not a card name and must be ignored.
  function moxfieldHit(el) {
    var name = '';
    if (el.tagName === 'A' && (/table-deck-row-link/.test(el.className || '') || /\/cards\//.test(el.getAttribute('href') || ''))) {
      name = (el.textContent || '').trim().replace(/\s+/g, ' ');
    } else if (el.tagName === 'IMG' && /moxfield\.net\/cards/.test(el.src || '')) {
      var alt = (el.getAttribute('alt') || '').trim();
      if (/^(Front|Back|Transform)$/i.test(alt)) return null;
      name = cleanCardName(alt);
    }
    if (!isValidCardName(name)) return null;
    return { el: el, name: name, identity: null };
  }

  // --- MTGTop8 -------------------------------------------------------------
  // Decklists render in two variants:
  //   classic: <div class="deck_line hover_tr" onclick="AffCard('rev189',
  //            'Ornithopter','','');">4 <span class="L14">Ornithopter</span></div>
  //   visual:  <div onclick="AffCardV('rev189','Ornithopter','','');"><div
  //            class="S14 visual_card_name"><a>Ornithopter</a></div></div>
  // The AffCard/V id is "{set}{number}" (e.g. rev189 → REV/189; ambiguous for
  // sets with digits like mh2247) — the mtgch exact endpoint's name gate
  // rejects a wrong split and the lookup falls back to fuzzy search.
  function mtgtop8Hit(el) {
    var row = null;
    var cur = el;
    for (var d = 0; d < 6 && cur; d++) {
      if (cur.nodeType !== 1) { cur = cur.parentElement; continue; }
      var oc = cur.getAttribute ? (cur.getAttribute('onclick') || '') : '';
      if (/deck_line/.test(cur.className || '') || /AffCardV?\(/.test(oc)) { row = cur; break; }
      cur = cur.parentElement;
    }
    if (!row) return null;

    var oc = row.getAttribute('onclick') || '';
    var name = '';
    // The onclick's second argument is the exact card name — most reliable.
    var m = oc.match(/AffCardV?\(\s*'[^']*'\s*,\s*'([^']+)'/);
    if (m) name = m[1].replace(/\+/g, ' ');
    if (!isValidCardName(name)) {
      var span = row.querySelector('.L14');
      if (span) name = span.textContent.trim();
    }
    if (!isValidCardName(name)) {
      var a = row.querySelector('.S14 a, a');
      if (a) name = a.textContent.trim();
    }
    if (!isValidCardName(name)) return null;

    var identity = null;
    var im = oc.match(/AffCardV?\(\s*'([^']+)'/);
    if (im) {
      var idm = im[1].match(/^([A-Za-z]+?)(\d{1,4})$/);
      if (idm) identity = { setCode: idm[1].toUpperCase(), cardNumber: idm[2] };
    }
    return { el: row, name: name, identity: identity };
  }

  // --- CubeCobra -----------------------------------------------------------
  // Cube lists render card names as <span> inside <div class="…list-group-card…">
  // (section headings use list-group-heading instead). Card images come from
  // assets.cubecobra.com/cardimages/{uuid}/… with alt = clean card name, and
  // the site shows its own hover popup (#autocardPopup) — our panel anchors to
  // it and sits beside the image.
  function cubecobraHit(el) {
    var name = '';
    var anchor = null;
    if (el.tagName === 'A' && /\/card\//.test(el.getAttribute('href') || '')) {
      // Card links (card pages / search rows) — the link text is the name.
      name = (el.textContent || '').trim().replace(/\s+/g, ' ');
      anchor = el;
      if (!isValidCardName(name)) name = '';
    } else if (el.tagName === 'IMG' && /cubecobra\.com\/cardimages/.test(el.src || '')) {
      // Card image (search results, cube cover, grid views). Exclude the
      // site's own hover-popup image — its alt is a URL, not a card name.
      if (el.id === 'autocardImageFront' || (el.closest && el.closest('#autocardPopup'))) return null;
      name = cleanCardName(el.getAttribute('alt'));
      anchor = el;
    } else if (el.tagName === 'SPAN' || el.tagName === 'DIV') {
      // Card-name row in a cube list: walk up to the .list-group-card row.
      var row = null;
      var cur = el;
      for (var d = 0; d < 6 && cur; d++) {
        if (cur.nodeType === 1 && /list-group-card/.test(cur.className || '')) { row = cur; break; }
        cur = cur.parentElement;
      }
      if (row) {
        name = (row.textContent || '').trim().replace(/\s+/g, ' ');
        anchor = row;
      }
    }
    if (!isValidCardName(name)) return null;
    return { el: anchor, name: name, identity: null };
  }

  // CubeCobra's own card hover popup — anchor our panel beside it (right-first)
  // so the translation never covers the site's card image. The popup image
  // (#autocardImageFront) carries the visible rect; the #autocardPopup wrapper
  // keeps a stale off-screen rect even while hidden.
  function cubecobraPreviewRect() {
    try {
      var img = document.getElementById('autocardImageFront');
      if (!img) return null;
      var r = img.getBoundingClientRect();
      if (!r || r.width < 50 || r.height < 50) return null; // hidden
      var vh = Number(root.innerHeight) || 1000;
      if (r.top < -500 || r.top > vh + 500) return null; // stale off-screen rect
      return r;
    } catch (_) { return null; }
  }

  // Unified finder for the non-Manabrew sites. Walk up from the hover target
  // (≤12 levels) and stop at the first element that looks like a card.
  function findSiteCard(target) {
    var el = target;
    for (var d = 0; d < 12 && el && el !== document.body; d++) {
      if (el.nodeType !== 1) { el = el.parentElement; continue; }
      var hit = null;
      if (SITE === 'mtggoldfish') hit = mtggoldfishHit(el);
      else if (SITE === 'mtgdecks') hit = mtgdecksHit(el);
      else if (SITE === 'scryfall') hit = scryfallHit(el);
      else if (SITE === 'edhrec') hit = edhrecHit(el);
      else if (SITE === 'moxfield') hit = moxfieldHit(el);
      else if (SITE === 'mtgtop8') hit = mtgtop8Hit(el);
      else if (SITE === 'cubecobra') hit = cubecobraHit(el);
      if (hit) return hit;
      el = el.parentElement;
    }
    return null;
  }

  // MTGGoldfish shows its own card-image popover (.popover-card.popover.show)
  // to the right of the hovered name link while the pointer is on it. Return
  // its viewport rect so our translation panel can sit BESIDE the image
  // instead of covering it. null when no popover is currently visible.
  function mtggoldfishPopoverRect() {
    try {
      var p = document.querySelector('.popover-card.popover.show, .popover.show .popover-body img');
      if (!p) return null;
      var r = p.getBoundingClientRect();
      if (!r || r.width < 20 || r.height < 20) return null; // still rendering / hidden
      return r;
    } catch (_) { return null; }
  }

  // Place the panel NEXT TO `anchor` (the native card image) without covering
  // it: prefer right (user preference), then left, then below, then above;
  // only clamp as a last resort. The generic space-based placement can't
  // express this ordering.
  function positionBesideCard(anchorRect, panelSize, viewport) {
    var w = Math.max(0, panelSize.width || 0);
    var h = Math.max(0, panelSize.height || 0);
    var gap = 12;
    var margin = 12;
    var fitsRight = viewport.width - anchorRect.right - margin >= w + gap;
    var fitsLeft = anchorRect.left - margin >= w + gap;
    var fitsBelow = viewport.height - anchorRect.bottom - margin >= h + gap;
    var fitsAbove = anchorRect.top - margin >= h + gap;
    var clampX = function (x) { return Math.min(Math.max(x, margin), Math.max(margin, viewport.width - w - margin)); };
    var clampY = function (y) { return Math.min(Math.max(y, margin), Math.max(margin, viewport.height - h - margin)); };
    var centerTop = function () { return clampY(anchorRect.top + (anchorRect.height - h) / 2); };
    var left, top;
    if (fitsRight) {
      left = anchorRect.right + gap;
      top = centerTop();
    } else if (fitsLeft) {
      left = anchorRect.left - w - gap;
      top = centerTop();
    } else if (fitsBelow) {
      left = clampX(anchorRect.left);
      top = anchorRect.bottom + gap;
    } else if (fitsAbove) {
      left = clampX(anchorRect.left);
      top = anchorRect.top - h - gap;
    } else {
      // Nothing fits — clamp to the side with the most room, keep in viewport.
      left = (viewport.width - anchorRect.right >= anchorRect.left)
        ? anchorRect.right + gap : anchorRect.left - w - gap;
      left = clampX(left);
      top = centerTop();
    }
    return { left: Math.round(left), top: Math.round(top) };
  }

  // --- Unified card display ------------------------------------------------

  function presentCard(anchorEl, cardName, identity) {
    ensurePanel(); // re-create if a Turbo/SPA page transition detached it
    currentSerial++;
    var serial = currentSerial;
    currentAnchor = anchorEl;
    currentCardName = cardName;
    panelOwner = 'dom';
    LOG('Lookup:', cardName, identity ? '(' + identity.setCode + '/' + identity.cardNumber + ')' : '');

    lookupCard(cardName, identity).then(function (result) {
      if (!result || currentSerial !== serial) return;
      LOG('Found:', result.n, '(' + (result._src || '?') + ')');
      showPanel(anchorEl, result, cardName);
      if (cardNeedsUpgrade(result, identity)) upgradeCard(cardName, serial, identity);
    }).catch(function (err) {
      WARN('Lookup failed:', err);
    });
  }

  // --- MutationObserver: CardPreview portal --------------------------------

  function startMutationObserver() {
    // Mount/unmount detection for [data-card-preview] portals (battlefield,
    // deck-editor preview rail, selection page). Content changes within a live
    // portal are tracked by attachLivePreviewObserver above — card switches
    // and late image loads — so the tooltip stays in sync with what the
    // preview actually shows.
    new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];

        for (var j = 0; j < m.addedNodes.length; j++) {
          var node = m.addedNodes[j];
          if (node.nodeType !== 1) continue;
          var preview = (node.matches && node.matches('[data-card-preview]')) ? node
            : (node.querySelector ? node.querySelector('[data-card-preview]') : null);
          if (preview) onPreviewAdded(preview);
        }

        for (var k = 0; k < m.removedNodes.length; k++) {
          var rm = m.removedNodes[k];
          if (rm.nodeType !== 1) continue;
          var lost = (rm.matches && rm.matches('[data-card-preview]')) ? rm
            : (rm.querySelector ? rm.querySelector('[data-card-preview]') : null);
          if (lost) onPreviewRemoved();
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
    LOG('MutationObserver started on document.body');
  }

  function onPreviewAdded(previewEl) {
    LOG('Preview appeared');
    clearTimeout(hideTimer); // a replacement preview supersedes any pending hide
    // The body-level observer only fires when a [data-card-preview] node is
    // added/removed. manabrew reuses one mounted portal across successive
    // cards (the preview machine instant-switches and React swaps the <img>
    // alt/src in place), so a mount is not enough: also watch the live
    // preview's subtree and re-present whenever the displayed card changes.
    // This likewise catches the card image appearing late (Scryfall faces
    // still loading), which used to fall through the 5×50ms retry window and
    // leave no tooltip at all.
    attachLivePreviewObserver(previewEl);
    onLivePreviewChanged(previewEl);
  }

  var livePreviewObserver = null;

  function attachLivePreviewObserver(previewEl) {
    detachLivePreviewObserver();
    livePreviewObserver = new MutationObserver(function () {
      onLivePreviewChanged(previewEl);
    });
    livePreviewObserver.observe(previewEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['alt', 'src'],
    });
  }

  function detachLivePreviewObserver() {
    if (livePreviewObserver) { livePreviewObserver.disconnect(); livePreviewObserver = null; }
  }

  function onLivePreviewChanged(previewEl) {
    clearTimeout(hideTimer);
    var cardName = extractCardName(previewEl);
    if (!cardName || cardName === 'Face-down card') return; // still loading / facedown — keep current
    if (cardName === currentCardName && panel.style.display !== 'none') return; // no change
    LOG('Preview card → ' + cardName);
    var identity = previewIdentity(previewEl, cardName);
    presentCard(previewEl, cardName, identity);
  }

  function extractCardName(previewEl) {
    // The preview stack renders several <img>s (low-res then high-res); the
    // first may have empty alt. Prefer the img whose alt is a real card name.
    var imgs = previewEl.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      var a = imgs[i].getAttribute('alt') || '';
      a = a.trim();
      if (isValidCardName(a)) return a;
    }
    return '';
  }

  // Best-effort: the preview portal's own CardPreview component holds the
  // hovered card in memoizedProps.card.identity. Walking the fiber from the
  // portal up yields setCode + cardNumber, so the exact API endpoint can be
  // used even on battlefield / deck-editor previews. Prefer the identity whose
  // name matches the displayed alt; otherwise take the first one carrying a
  // real set code. Alt-only paths (face-down, name mismatch on a DFC back
  // face) still fall back to the fuzzy name search.
  function previewIdentity(previewEl, altName) {
    var f = getFiberFromNode(previewEl);
    var guard = 0;
    var altLower = String(altName || '').toLowerCase().trim();
    var fallback = null;
    while (f && guard++ < 80) {
      var p = f.memoizedProps;
      if (p && typeof p === 'object' && p.card && p.card.identity) {
        var id = p.card.identity;
        if (id && id.setCode && id.cardNumber) {
          var nm = String(id.name || '').toLowerCase().trim();
          if (altLower && nm === altLower) return id;
          if (!fallback) fallback = id;
        }
      }
      f = f.return;
    }
    return fallback;
  }

  var hideTimer = null;

  function onPreviewRemoved() {
    LOG('Preview removed');
    detachLivePreviewObserver();
    // React re-mounts the preview portal while hovering (image loads, phase
    // transitions). Don't blank the panel on every transient removal — only
    // hide if no new preview replaces it within a short window.
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () {
      if (panelOwner === 'fiber') return; // the fiber scanner owns the tooltip now
      hidePanel();
    }, 200);
  }

  // --- Pointerover: DOM-rendered cards -------------------------------------

  var hoverTimer = null;
  var HOVER_DELAY_MS = 100;

  function onPointerOver(e) {
    if (IS_MANABREW) {
      var img = findCardInDOM(e.target);
      if (!img) return;

      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(function () {
        var cardName = img.alt.trim();
        // Deck cover images carry the DECK name as alt; resolve the actual
        // cover card (commander) from React props when available. The full
        // identity (setCode + cardNumber) feeds the exact API endpoint.
        var identity = deckCoverIdentity(img);
        if (identity && identity.name) {
          cardName = identity.name;
          LOG('Deck cover → ' + cardName);
        }
        if (!isValidCardName(cardName)) return;
        presentCard(img, cardName, identity);
      }, HOVER_DELAY_MS);
      return;
    }

    // MTGGoldfish / MTGDecks: hover the card-name link (or a card tile).
    var hit = findSiteCard(e.target);
    if (!hit) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(function () {
      LOG('Site card → ' + hit.name + (hit.identity ? ' (' + hit.identity.setCode + '/' + hit.identity.cardNumber + ')' : ''));
      presentCard(hit.el, hit.name, hit.identity);
    }, HOVER_DELAY_MS);
  }

  function onPointerOut(e) {
    clearTimeout(hoverTimer);
    if (!currentAnchor) return;
    if (settings.panelMode === 'fixed') return;
    if (e.relatedTarget && panel.contains(e.relatedTarget)) return;
    if (IS_MANABREW) {
      // Only hide when the pointer actually leaves a DOM card; stray pointerout
      // events (moving across the PixiJS canvas, preview churn) must not dismiss
      // the panel.
      var img = findCardInDOM(e.target);
      if (!img) return;
      hidePanel();
      return;
    }
    var hit = findSiteCard(e.target);
    if (!hit) return;
    // Keep the panel while the pointer moves within the same card row (e.g.
    // from the name link to the row it sits in); hide when it truly leaves.
    if (e.relatedTarget && hit.el.contains(e.relatedTarget)) return;
    hidePanel();
  }

  // --- React fiber introspection: hand + battlefield-stack hover ------------
  // Battlefield cards surface through the [data-card-preview] portal. Hand cards
  // (HandController) and battlefield-stack cards (StackLayer) never render that
  // portal, but manabrew still tracks them in React state: BoardCanvas's
  // handHover useState holds the hovered hand card ({card, bounds}) and the
  // useStackUIStore / BoardOverlayCanvas state hold the hovered stack object id.
  // We read those by walking the React fiber tree. Best-effort: if the fiber
  // layout changes in a future build these two tooltips silently stop while the
  // DOM paths keep working.

  var lastMouse = { x: 0, y: 0 };
  var panelOwner = null; // 'dom' = MutationObserver / pointerover, 'fiber' = this scanner
  var FIBER_SCAN_MS = 150;
  var cachedGameViewNode = null;
  var lastGvScan = 0;
  var lastGvRescan = 0;

  function getFiberFromNode(el) {
    if (!el) return null;
    var keys = Object.keys(el);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      // React <18: __reactFiber$ / __reactInternalInstance$. React 19: the root
      // container exposes __reactContainer$ pointing straight at the HostRootFiber.
      if (k.indexOf('__reactFiber$') === 0 || k.indexOf('__reactInternalInstance$') === 0 || k.indexOf('__reactContainer$') === 0) {
        return el[k];
      }
    }
    return null;
  }

  function getFiberRoot() {
    var rootEl = document.querySelector('#root');
    if (!rootEl || !rootEl.firstElementChild) rootEl = document.body;
    var f = getFiberFromNode(rootEl) || getFiberFromNode(rootEl.firstElementChild);
    // Fall back to the container key if the element probe missed it.
    if (!f && rootEl) {
      var ckeys = Object.keys(rootEl);
      for (var i = 0; i < ckeys.length && !f; i++) {
        if (ckeys[i].indexOf('__reactContainer$') === 0) f = rootEl[ckeys[i]];
      }
    }
    var guard = 0;
    while (f && f.return && guard++ < 2000) f = f.return;
    if (!f) DIAG('getFiberRoot: no React fiber found (is the game mounted?)');
    else DIAG('getFiberRoot: ok (top ' + (f.tag != null ? 'tag ' + f.tag : '?') + ')');
    return f;
  }

  function walkFibers(root, visit, budget) {
    if (!root) return false;
    var stack = [root];
    var count = 0;
    var limit = budget || 150000;
    while (stack.length && count < limit) {
      var f = stack.pop();
      count++;
      if (visit(f) === true) return true;
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return false;
  }

  function hookCandidates(hook) {
    var v = hook && hook.memoizedState;
    if (v == null) return [];
    var out = [v];
    // useState → [value, dispatch]; unwrap the value
    if (Array.isArray(v) && v.length >= 2 && typeof v[1] === 'function') out.push(v[0]);
    // useRef → { current }; unwrap for good measure
    if (v && typeof v === 'object' && typeof v.current === 'object') out.push(v.current);
    return out;
  }

  // BoardCanvas's handHover useState holds the hovered hand card as
  // { card, bounds }, fed by HandController.onHoverHandCard. It is the only
  // React-visible hand signal: the CardPreviewMachine itself dismisses on hand
  // hover (screenBounds has no `buttons`, so useCardPreview treats it as a
  // drag and never opens), so a preview snapshot with zoneId "hand" never
  // appears — we must read the handHover state instead.
  function isHandHoverState(v) {
    return !!v && typeof v === 'object' &&
      !!v.card && !!v.card.identity && typeof v.card.identity.name === 'string' &&
      !!v.bounds && typeof v.bounds.x === 'number' && typeof v.bounds.y === 'number' &&
      typeof v.bounds.width === 'number' && typeof v.bounds.height === 'number';
  }

  function isGameView(v) {
    return !!v && typeof v === 'object' &&
      Array.isArray(v.players) && Array.isArray(v.stack) && Array.isArray(v.battlefield);
  }

  function getGameView() {
    var now = Date.now();
    // Re-anchor the cache to the current tree every 5s: a game→menu→game cycle
    // remounts the Game component with a fresh fiber, orphaning our cached hook.
    // Without this, the orphaned hook keeps serving the previous game's view and
    // stack tooltips silently stop matching in the new game.
    if (cachedGameViewNode && now - lastGvRescan > 5000) {
      cachedGameViewNode = null;
      lastGvRescan = now;
      lastGvScan = 0; // bypass the 2s backoff so the re-anchor walk runs now
    }
    if (cachedGameViewNode) {
      var c0 = hookCandidates(cachedGameViewNode);
      for (var i0 = 0; i0 < c0.length; i0++) if (isGameView(c0[i0])) return c0[i0];
      cachedGameViewNode = null; // hook chain changed shape — rescan
    }
    if (now - lastGvScan < 2000) return null; // back off rescans while not in a game
    lastGvScan = now;
    lastGvRescan = now; // any walk refreshes the re-anchor clock
    var root = getFiberRoot();
    if (!root) return null;
    walkFibers(root, function (f) {
      var h = f.memoizedState, d = 0;
      while (h && d < 80) {
        var c = hookCandidates(h);
        for (var j = 0; j < c.length; j++) {
          if (isGameView(c[j])) { cachedGameViewNode = h; return true; }
        }
        h = h.next; d++;
      }
      return false;
    });
    if (cachedGameViewNode) {
      var c1 = hookCandidates(cachedGameViewNode);
      for (var i1 = 0; i1 < c1.length; i1++) if (isGameView(c1[i1])) return c1[i1];
    }
    return null;
  }

  // Single walk: find a hovered hand card (BoardCanvas handHover state) or a
  // hovered stack object (a hook string matching a stack object id — the id is
  // a plain string in the useStackUIStore / BoardOverlayCanvas hooks). Stack
  // card resolution falls back to the stackSpec prop's resolved cards when
  // gameView is momentarily unavailable (getGameView's 2s backoff).
  function scanFiberHover(gameView) {
    var stackIndex = null;
    if (gameView && Array.isArray(gameView.stack) && gameView.stack.length) {
      stackIndex = {};
      for (var i = 0; i < gameView.stack.length; i++) {
        var so = gameView.stack[i];
        if (!so) continue;
        if (so.id) stackIndex[so.id] = so;
        if (so.sourceId) stackIndex[so.sourceId] = so;
      }
    }
    var root = getFiberRoot();
    if (!root) return null;
    var result = null;
    walkFibers(root, function (f) {
      // Game.tsx passes stackSpec (resolved CardDtos) down to GameBoard /
      // BoardOverlayCanvas, which also holds the hovered stack id — so a fiber
      // with memoizedProps.stackSpec lets us resolve the hovered card directly.
      var specCards = null;
      if (f.memoizedProps && f.memoizedProps.stackSpec && Array.isArray(f.memoizedProps.stackSpec.cards)) {
        specCards = f.memoizedProps.stackSpec.cards;
      }
      var h = f.memoizedState, d = 0;
      while (h && d < 80) {
        var c = hookCandidates(h);
        for (var j = 0; j < c.length; j++) {
          var v = c[j];
          if (isHandHoverState(v)) {
            result = { hand: { card: v.card, bounds: v.bounds } };
            return true;
          }
          if (typeof v === 'string') {
            if (stackIndex && stackIndex[v]) { result = { stack: stackIndex[v] }; return true; }
            if (specCards) {
              for (var k = 0; k < specCards.length; k++) {
                if (specCards[k] && specCards[k].id === v && specCards[k].card) {
                  result = { stack: specCards[k].card };
                  return true;
                }
              }
            }
          }
        }
        h = h.next; d++;
      }
      return false;
    });
    if (result) DIAG('scan → ' + (result.hand ? 'HAND ' + result.hand.card.identity.name : 'STACK ' + ((result.stack.identity && result.stack.identity.name) || result.stack.id || '?')));
    return result;
  }

  function rectFromPoint(x, y) {
    return { left: x, top: y, width: 1, height: 1 };
  }

  function presentFiberCard(cardName, rect, identity) {
    currentSerial++;
    var serial = currentSerial;
    currentAnchor = rect;
    currentCardName = cardName;
    panelOwner = 'fiber';
    clearTimeout(hideTimer);
    LOG('Lookup [fiber]:', cardName, identity ? '(' + identity.setCode + '/' + identity.cardNumber + ')' : '');
    lookupCard(cardName, identity).then(function (result) {
      if (!result || currentSerial !== serial) return;
      LOG('Found:', result.n, '(' + (result._src || '?') + ')', '[fiber]');
      showPanel(rect, result, cardName);
      if (cardNeedsUpgrade(result, identity)) upgradeCard(cardName, serial, identity);
    }).catch(function (err) {
      WARN('Fiber lookup failed:', err);
    });
  }

  function handRectFromBounds(hb) {
    // handHover.bounds is in board-canvas coordinates; convert to viewport by
    // adding the offset of the largest canvas (the board).
    var best = null, bestArea = 0, i;
    var canvases = document.querySelectorAll('canvas');
    for (i = 0; i < canvases.length; i++) {
      var w = canvases[i].width, h = canvases[i].height;
      if (w * h > bestArea) { bestArea = w * h; best = canvases[i]; }
    }
    var r = best ? best.getBoundingClientRect() : null;
    if (r && r.width > 0) {
      return { left: r.left + hb.x, top: r.top + hb.y, width: hb.width, height: hb.height };
    }
    return rectFromPoint(lastMouse.x, lastMouse.y);
  }

  function pollFiberHover() {
    try {
      // When a data-card-preview portal is live, the MutationObserver path owns
      // the tooltip — never race it.
      if (document.querySelector('[data-card-preview]')) {
        if (panelOwner === 'fiber') hidePanel();
        return true;
      }

      var gv = getGameView();
      var scan = scanFiberHover(gv);

      if (scan && scan.hand && scan.hand.card && scan.hand.card.identity && scan.hand.card.identity.name) {
        var hname = scan.hand.card.identity.name;
        var hrect = handRectFromBounds(scan.hand.bounds);
        if (panelOwner === 'fiber' && currentCardName === hname && currentAnchor) currentAnchor = hrect;
        else { DIAG('poll: HAND hover → ' + hname); presentFiberCard(hname, hrect, scan.hand.card.identity); }
        return true;
      }

      if (scan && scan.stack) {
        var so = scan.stack;
        var sname = (so.identity && so.identity.name) || (so.card && so.card.identity && so.card.identity.name);
        if (sname) {
          var srect = rectFromPoint(lastMouse.x, lastMouse.y);
          if (panelOwner === 'fiber' && currentCardName === sname && currentAnchor) currentAnchor = srect;
          else { DIAG('poll: STACK hover → ' + sname); presentFiberCard(sname, srect, so.identity || (so.card && so.card.identity)); }
          return true;
        }
      }

      if (panelOwner === 'fiber') { DIAG('poll: no hand/stack — hiding'); hidePanel(); }
      return !!gv;
    } catch (_err) {
      // Fiber introspection is best-effort — never break the DOM paths.
      return true;
    }
  }

  function startFiberPolling() {
    setTimeout(function tick() {
      var active = pollFiberHover();
      setTimeout(tick, active ? FIBER_SCAN_MS : 800);
    }, 800);
  }

  // --- Settings dialog ----------------------------------------------------

  var settingsOverlay = null;

  function openSettings() {
    if (settingsOverlay) closeSettings();
    var doc = document;

    settingsOverlay = doc.createElement('div');
    settingsOverlay.id = 'mtg-cn-browser-settings-overlay';
    settingsOverlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center';
    settingsOverlay.addEventListener('click', function (e) { if (e.target === settingsOverlay) closeSettings(); });

    var box = doc.createElement('div');
    box.id = 'mtg-cn-browser-settings-dialog';
    box.style.cssText = 'background:#1a1d24;color:#e0e0e0;border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:14px 16px;width:340px;max-width:calc(100vw - 20px);max-height:90vh;overflow-y:auto;font:13px/1.4 system-ui,sans-serif;box-shadow:0 8px 32px rgba(0,0,0,.5)';
    box.addEventListener('click', function (e) { e.stopPropagation(); });

    // --- 标题 + 实时预览框（与浮窗共用同一组 CSS 变量） ---

    var title = doc.createElement('div');
    title.textContent = '⚙ 卡牌翻译浮窗 设置';
    title.style.cssText = 'font-size:16px;font-weight:700;margin-bottom:10px;color:#ffad42;';
    box.appendChild(title);

    var previewLabel = doc.createElement('div');
    previewLabel.textContent = '效果预览';
    previewLabel.style.cssText = 'font-size:11px;font-weight:600;color:#888;margin-bottom:4px;';
    box.appendChild(previewLabel);

    var preview = doc.createElement('div');
    preview.id = 'mtg-cn-browser-preview-box';
    preview.style.cssText = 'margin-bottom:10px;padding:8px 10px;border-radius:6px;border:1px solid rgba(var(--mtg-cn-browser-border-color),var(--mtg-cn-browser-border-opacity));background:rgba(var(--mtg-cn-browser-bg-color),var(--mtg-cn-browser-bg-opacity));color:var(--mtg-cn-browser-text-color);';

    var previewHeader = doc.createElement('div');
    previewHeader.style.cssText = 'display:flex;justify-content:space-between;align-items:flex-start;gap:10px;';
    var previewName = doc.createElement('div');
    previewName.textContent = '中文卡名';
    previewName.style.cssText = 'min-width:0;flex:1;color:var(--mtg-cn-browser-name-color);font-size:var(--mtg-cn-browser-name-size);font-weight:700;line-height:1.25;';
    var previewCost = doc.createElement('div');
    previewCost.className = 'mtg-cn-browser-cost-row';
    previewCost.innerHTML = manaHtml('{2}{W}{W}');
    previewCost.style.cssText = 'font-size:var(--mtg-cn-browser-name-size);line-height:1.25;white-space:nowrap;';
    previewHeader.appendChild(previewName);
    previewHeader.appendChild(previewCost);
    preview.appendChild(previewHeader);

    var previewEn = doc.createElement('div');
    previewEn.textContent = 'English Card Name';
    previewEn.style.cssText = 'color:var(--mtg-cn-browser-en-name-color);font-size:var(--mtg-cn-browser-en-name-size);margin-top:2px;';
    preview.appendChild(previewEn);

    var previewType = doc.createElement('div');
    previewType.textContent = '生物 ～人类';
    previewType.style.cssText = 'color:var(--mtg-cn-browser-type-color);font-size:var(--mtg-cn-browser-type-size);font-style:italic;font-weight:300;margin-top:3px;';
    preview.appendChild(previewType);

    var previewText = doc.createElement('div');
    previewText.textContent = '· 示例效果文本。';
    previewText.style.cssText = 'color:var(--mtg-cn-browser-text-color);font-size:var(--mtg-cn-browser-text-size);line-height:1.5;margin-top:4px;white-space:pre-wrap;';
    preview.appendChild(previewText);

    var previewFlavor = doc.createElement('div');
    previewFlavor.textContent = '洞察未来，方能掌握现在。';
    previewFlavor.style.cssText = 'color:var(--mtg-cn-browser-flavor-color);font-size:var(--mtg-cn-browser-flavor-size);line-height:1.5;margin-top:7px;font-style:italic;opacity:.86;white-space:pre-wrap;';
    preview.appendChild(previewFlavor);

    var previewPt = doc.createElement('div');
    previewPt.textContent = '3/3';
    previewPt.style.cssText = 'color:var(--mtg-cn-browser-pt-color);font-size:var(--mtg-cn-browser-pt-size);margin-top:4px;text-align:right;';
    preview.appendChild(previewPt);

    var previewSrc = doc.createElement('div');
    previewSrc.textContent = '📦 本地';
    previewSrc.style.cssText = 'color:var(--mtg-cn-browser-source-color);font-size:var(--mtg-cn-browser-source-size);margin-top:2px;text-align:right;';
    preview.appendChild(previewSrc);

    box.appendChild(preview);

    // --- 表单控件辅助函数 ---

    function makeRow(label) {
      var row = doc.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;';
      var lbl = doc.createElement('span');
      lbl.textContent = label;
      lbl.style.cssText = 'flex:0 0 auto;font-size:12px;';
      row.appendChild(lbl);
      return row;
    }

    // 原生颜色选择器铺在色块上，点击即弹出取色器；色块实时镜像所选颜色。
    function makeColorSwatch(value, onChange) {
      var wrap = doc.createElement('span');
      wrap.style.cssText = 'position:relative;display:inline-block;width:22px;height:22px;flex:0 0 auto;';
      var swatch = doc.createElement('span');
      swatch.style.cssText = 'position:absolute;inset:0;border-radius:4px;background-color:' + value + ';border:1px solid rgba(255,255,255,.35);pointer-events:none;';
      var input = doc.createElement('input');
      input.type = 'color';
      input.value = value;
      input.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;border:none;padding:0;';
      input.addEventListener('input', function () {
        swatch.style.backgroundColor = input.value;
        onChange(input.value);
      });
      wrap.appendChild(swatch);
      wrap.appendChild(input);
      return { wrap: wrap, input: input, swatch: swatch };
    }

    function makeRange(value, onChange) {
      var wrap = doc.createElement('span');
      wrap.style.cssText = 'display:flex;align-items:center;gap:5px;';
      var input = doc.createElement('input');
      input.type = 'range';
      input.min = '0';
      input.max = '1';
      input.step = '0.05';
      input.value = String(value);
      input.style.width = '84px';
      var val = doc.createElement('span');
      val.textContent = String(value);
      val.style.cssText = 'font-size:11px;min-width:28px;text-align:right;';
      input.addEventListener('input', function () {
        val.textContent = String(parseFloat(input.value).toFixed(2));
        onChange(parseFloat(input.value));
      });
      wrap.appendChild(input);
      wrap.appendChild(val);
      return { wrap: wrap, input: input };
    }

    // 字号输入：上限 30px（与 talishar-cn 一致）。
    function makeNumber(value, onChange) {
      var wrap = doc.createElement('span');
      wrap.style.cssText = 'display:flex;align-items:center;gap:3px;';
      var input = doc.createElement('input');
      input.type = 'number';
      input.min = '8';
      input.max = '30';
      input.value = String(value);
      input.style.cssText = 'width:50px;background:#2a2d35;color:#e0e0e0;border:1px solid rgba(255,255,255,.15);border-radius:4px;padding:2px 5px;font-size:12px;';
      input.addEventListener('input', function () {
        var v = parseInt(input.value, 10);
        if (!isNaN(v)) onChange(Math.min(30, Math.max(8, v)));
      });
      var px = doc.createElement('span');
      px.textContent = 'px';
      px.style.cssText = 'font-size:11px;color:#888;';
      wrap.appendChild(input);
      wrap.appendChild(px);
      return { wrap: wrap, input: input };
    }

    function sectionTitle(text) {
      var t = doc.createElement('div');
      t.textContent = text;
      t.style.cssText = 'font-size:11px;font-weight:600;color:#888;margin:6px 0 4px;';
      return t;
    }

    // --- 底色与边框 ---

    box.appendChild(sectionTitle('底色与边框'));

    var bgRow = makeRow('底色');
    var bgColorField = makeColorSwatch(rgbToHex(settings.bgColor), function () { previewChanges(); });
    var bgOpacityField = makeRange(settings.bgOpacity, function () { previewChanges(); });
    bgRow.appendChild(bgColorField.wrap);
    bgRow.appendChild(bgOpacityField.wrap);

    var borderRow = makeRow('边框');
    var borderColorField = makeColorSwatch(rgbToHex(settings.borderColor), function () { previewChanges(); });
    var borderOpacityField = makeRange(settings.borderOpacity, function () { previewChanges(); });
    borderRow.appendChild(borderColorField.wrap);
    borderRow.appendChild(borderOpacityField.wrap);

    box.appendChild(bgRow);
    box.appendChild(borderRow);

    // --- 每个文字区块：颜色 + 字号 ---

    box.appendChild(sectionTitle('文字区块'));

    function makeFontRow(label, colorValue, sizeValue) {
      var row = makeRow(label);
      var colorField = makeColorSwatch(colorValue, function () { previewChanges(); });
      var sizeField = makeNumber(sizeValue, function () { previewChanges(); });
      row.appendChild(colorField.wrap);
      row.appendChild(sizeField.wrap);
      return { row: row, colorField: colorField, sizeField: sizeField };
    }

    var nameFont = makeFontRow('卡名', settings.nameColor, settings.nameSize);
    var enNameFont = makeFontRow('英文卡名', settings.enNameColor, settings.enNameSize);
    var typeFont = makeFontRow('类别行', settings.typeColor, settings.typeSize);
    var textFont = makeFontRow('规则文本', settings.textColor, settings.textSize);
    var flavorFont = makeFontRow('风味文字', settings.flavorColor, settings.flavorSize);
    var ptFont = makeFontRow('攻防', settings.ptColor, settings.ptSize);
    var sourceFont = makeFontRow('来源脚注', settings.sourceColor, settings.sourceSize);

    box.appendChild(nameFont.row);
    box.appendChild(enNameFont.row);
    box.appendChild(typeFont.row);
    box.appendChild(textFont.row);
    box.appendChild(flavorFont.row);
    box.appendChild(ptFont.row);
    box.appendChild(sourceFont.row);

    // --- 面板模式提示（唯一开关在脚本菜单里，这里仅展示当前状态） ---

    var modeHint = doc.createElement('div');
    modeHint.style.cssText = 'font-size:11px;color:#888;margin:4px 0 6px;';
    box.appendChild(modeHint);
    function refreshModeHint() {
      modeHint.textContent = '面板模式：' + (settings.panelMode === 'fixed' ? '固定' : '跟随') +
        '（通过脚本菜单的「固定浮窗」开关切换）';
    }
    refreshModeHint();

    // --- 读取当前控件值 → 设置对象 ---

    function readFieldValues() {
      var out = {};
      out.bgColor = hexToRgb(bgColorField.input.value);
      out.borderColor = hexToRgb(borderColorField.input.value);
      out.bgOpacity = parseFloat(bgOpacityField.input.value);
      out.borderOpacity = parseFloat(borderOpacityField.input.value);
      out.nameColor = nameFont.colorField.input.value;
      out.nameSize = parseInt(nameFont.sizeField.input.value, 10);
      out.enNameColor = enNameFont.colorField.input.value;
      out.enNameSize = parseInt(enNameFont.sizeField.input.value, 10);
      out.typeColor = typeFont.colorField.input.value;
      out.typeSize = parseInt(typeFont.sizeField.input.value, 10);
      out.textColor = textFont.colorField.input.value;
      out.textSize = parseInt(textFont.sizeField.input.value, 10);
      out.flavorColor = flavorFont.colorField.input.value;
      out.flavorSize = parseInt(flavorFont.sizeField.input.value, 10);
      out.ptColor = ptFont.colorField.input.value;
      out.ptSize = parseInt(ptFont.sizeField.input.value, 10);
      out.sourceColor = sourceFont.colorField.input.value;
      out.sourceSize = parseInt(sourceFont.sizeField.input.value, 10);
      return out;
    }

    // 实时预览：任何改动立即重写 CSS 变量，浮窗与上面的预览框同时更新。
    function previewChanges() {
      applyStyleVariables(readFieldValues());
    }

    // --- 按钮 ---

    var buttonRow = doc.createElement('div');
    buttonRow.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;margin-top:8px;';

    function makeButton(text, primary) {
      var btn = doc.createElement('button');
      btn.textContent = text;
      btn.style.cssText = [
        'padding:5px 12px;border-radius:5px;border:1px solid rgba(255,255,255,.15);',
        'cursor:pointer;font-size:12px;',
        primary
          ? 'background:#ffad42;color:#111;border-color:#ffad42;font-weight:600;'
          : 'background:transparent;color:#ccc;',
      ].join('');
      return btn;
    }

    var resetBtn = makeButton('恢复默认', false);
    var cancelBtn = makeButton('取消', false);
    var saveBtn = makeButton('保存', true);

    buttonRow.appendChild(resetBtn);
    buttonRow.appendChild(cancelBtn);
    buttonRow.appendChild(saveBtn);
    box.appendChild(buttonRow);

    resetBtn.addEventListener('click', function () {
      settings = Object.assign({}, SETTINGS_DEFAULTS);
      saveSettings();
      applyStyleVariables(settings);
      applyPanelMode();
      closeSettings();
      openSettings(); // 以默认值重新打开
    });

    cancelBtn.addEventListener('click', function () {
      applyStyleVariables(settings); // 还原已保存的样式
      closeSettings();
    });

    saveBtn.addEventListener('click', function () {
      var newVals = readFieldValues();
      // 保留非样式字段（面板模式/位置由脚本菜单控制）
      newVals.panelMode = settings.panelMode;
      newVals.panelPosition = settings.panelPosition;
      settings = newVals;
      saveSettings();
      applyStyleVariables(settings);
      applyPanelMode();
      closeSettings();
    });

    settingsOverlay.appendChild(box);
    doc.body.appendChild(settingsOverlay);

    doc.addEventListener('keydown', function onEsc(e) {
      if (e.key === 'Escape') { closeSettings(); doc.removeEventListener('keydown', onEsc); }
    });
  }

  function closeSettings() {
    if (settingsOverlay) { settingsOverlay.remove(); settingsOverlay = null; }
  }

  // --- GM menu commands ----------------------------------------------------
  //
  // 传 `{id}` 而非字符串，Tampermonkey ≥5.0.6189 与 Violentmonkey ≥2.16.0 会原地
  // 更新同 id 的菜单项——之前的字符串写法被当作 accessKey，每次调用都会新增
  // 一条菜单项，于是每次点击开关都会「冒出另一个开关」。现在同 id 覆盖，菜单里
  // 始终只有一条「固定浮窗」开关（唯一的有效开关）。

  function registerMenuCommand(label, handler, id, autoClose) {
    if (typeof GM_registerMenuCommand !== 'function') return;
    try {
      GM_registerMenuCommand(label, handler, {
        id: id,
        autoClose: autoClose !== false,
      });
    } catch (_) { /* GM menu not available */ }
  }

  function updateMenuToggles() {
    registerMenuCommand(
      (settings.panelMode === 'fixed' ? '☑ ' : '☐ ') + '固定浮窗',
      function () {
        settings.panelMode = settings.panelMode === 'fixed' ? 'follow' : 'fixed';
        saveSettings();
        applyPanelMode();
        updateMenuToggles();
      },
      'mtg-cn-browser-menu-pin',
      false
    );
    registerMenuCommand('⚙ 样式设置', openSettings, 'mtg-cn-browser-menu-style');
  }

  // Test-only access to the pure network adapter; normal userscript runs do
  // not set this flag and therefore expose nothing on window.
  if (root.__MTG_CN_BROWSER_TESTING) root.__MTG_CN_BROWSER_TEST_HOOKS = {
    buildPanelCss: buildPanelCss,
    openSettings: openSettings,
    fetchExactCard: fetchExactCard,
    entryToCard: entryToCard,
    applyPrintFlavor: applyPrintFlavor,
    setPrintsForTest: function (obj) { zhPrints = obj ? new Map(Object.entries(obj)) : null; },
    ensurePanel: ensurePanel,
    renderPanel: renderPanel,
    fetchScryfallCard: fetchScryfallCard,
    parseScryfallIdentityFromHref: parseScryfallIdentityFromHref,
    scryfallIdentity: scryfallIdentity,
    parseGoldfishIdentity: parseGoldfishIdentity,
    scryfallHit: scryfallHit,
    mtggoldfishHit: mtggoldfishHit,
    findSiteCard: findSiteCard,
    fetchDBResponse: fetchDBResponse,
    getCachedApiResult: getCachedApiResult,
    loadApiCache: loadApiCache,
    isTranslatedName: isTranslatedName,
    cardNeedsUpgrade: cardNeedsUpgrade,
  };

  // --- Init ---------------------------------------------------------------

  function init() {
    loadSettings();
    loadApiCache();
    ensureStyleTag();
    ensureManaCSS();
    ensurePanel();

    if (IS_MANABREW) {
      // [data-card-preview] portal watching + React fiber introspection are
      // Manabrew-specific; on MTGGoldfish / MTGDecks the DOM pointer paths are
      // the only card source, so skip the observers entirely.
      startMutationObserver();
      startFiberPolling();
    }

    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointerout', onPointerOut);
    document.addEventListener('pointermove', function (e) {
      lastMouse.x = e.clientX;
      lastMouse.y = e.clientY;
    }, true);

    if (typeof root.addEventListener === 'function') {
      root.addEventListener('resize', repositionPanel);
      root.addEventListener('scroll', repositionPanel, true);
    }

    fetchAndLoadDB();

    updateMenuToggles();
    LOG('v1.6.0 ready — ' + SITE + ': hover a card name or card image for the Simplified Chinese tooltip');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
