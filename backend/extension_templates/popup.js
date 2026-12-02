// The generic popup shell. It knows how to size itself, read its settings,
// resolve the mvmOS server and host the app's public page in an iframe — and
// nothing about what any particular app does with that page.
//
// Everything app-specific (filling a field, unlocking a vault, answering a
// WebAuthn request) lives in the app's own popup script, which core copies into
// the archive from apps/<id>/extension/ and which talks to this shell through
// globalThis.mvmExt. Core never learns what those scripts do.
(function () {
  var config = globalThis.MVM_EXTENSION_CONFIG;
  var api = globalThis.browser || globalThis.chrome;
  var frame = document.getElementById('frame');
  var errorEl = document.getElementById('error');
  var activeTab = null;
  var runtimeSettings = null;
  var serverOrigin = '';
  var TEXTS = {
    en: { settings: 'Settings', loadError: 'The page could not be loaded.' },
    bg: { settings: 'Настройки', loadError: 'Публичната страница не може да бъде заредена.' },
    fr: { settings: 'Paramètres', loadError: "La page n'a pas pu être chargée." },
    es: { settings: 'Ajustes', loadError: 'No se pudo cargar la página.' },
    de: { settings: 'Einstellungen', loadError: 'Die Seite konnte nicht geladen werden.' },
    ru: { settings: 'Настройки', loadError: 'Не удалось загрузить страницу.' },
    'zh-CN': { settings: '设置', loadError: '页面加载失败。' },
    'pt-BR': { settings: 'Configurações', loadError: 'Não foi possível carregar a página.' },
    ja: { settings: '設定', loadError: 'ページを読み込めませんでした。' }
  };
  function detectLang() {
    var codes = Object.keys(TEXTS);
    var nl = (navigator.language || 'en').toLowerCase();
    for (var i = 0; i < codes.length; i++) if (nl === codes[i].toLowerCase()) return codes[i];
    var base = nl.split('-')[0];
    if (base === 'zh') return 'zh-CN';
    if (base === 'pt') return 'pt-BR';
    for (var j = 0; j < codes.length; j++) if (codes[j].toLowerCase().split('-')[0] === base) return codes[j];
    return 'en';
  }
  var lang = detectLang();
  var text = TEXTS[lang] || TEXTS.en;
  var frameHandlers = {};
  var readyHandlers = [];
  var frameQuery = null;
  var framePath = null;

  // Only a page on the same mvmOS server may be put in the frame, and only a
  // public one: a remembered or requested path that is anything else falls
  // back to the app's own public page.
  function publicPath(value) {
    if (typeof value !== 'string' || !/^\/(?:api\/)?pub\//.test(value) || /^\/\//.test(value)) return null;
    return value;
  }
  function frameUrl(path) {
    var base = serverOrigin + (publicPath(path) || config.publicUrl);
    if (config.surface.public_chrome && !frameQuery) return base;
    // ext=1 tells the server this page is a popup's whole interface, so it is
    // served without the Apps Hub header/footer chrome. The same URL opened in
    // a normal tab still gets it. A popup browsed from page to page keeps the
    // chrome instead, since that is how the user moves between apps.
    var query = config.surface.public_chrome ? frameQuery : 'ext=1' + (frameQuery ? '&' + frameQuery : '');
    return base + (base.indexOf('?') >= 0 ? '&' : '?') + query;
  }

  function applyWidth(value) {
    var width = Math.min(800, Math.max(300, Number(value) || config.surface.width));
    document.documentElement.style.width = width + 'px';
    document.body.style.width = width + 'px';
    document.body.style.maxWidth = width + 'px';
  }

  // Height is deliberately never set here. A browser action popup sizes itself
  // to its content up to the browser's own limit (600px), and it is the browser
  // that knows how much room the screen actually has. Writing a height onto the
  // document overrides that measurement with a guess: ask for more than the
  // browser will grant and the popup is still drawn at the limit while the
  // document believes it is taller, leaving the surplus off-screen with no
  // viewport left to scroll it back — which is how the list and the dialog both
  // ended up cut off at the bottom. Letting html/body stay auto-height and
  // giving the frame a fixed pixel height below keeps the two in agreement.
  applyWidth(config.surface.width);
  document.getElementById('icon').textContent = config.appIcon;
  document.getElementById('name').textContent = config.appName;
  document.getElementById('settings').title = text.settings;
  document.getElementById('settings').onclick = function () { api.runtime.openOptionsPage(); };

  function defaults() {
    var values = {server_url: config.initialServer, extension_width: config.surface.width};
    (config.settings || []).forEach(function (setting) { values[setting.key] = setting.default; });
    return values;
  }
  function getStorage(values) {
    var result = api.storage.local.get(values);
    return result && typeof result.then === 'function' ? result :
      new Promise(function (resolve) { api.storage.local.get(values, resolve); });
  }
  // The tab the user is on, as the browser reports it.
  function queryActiveTab() {
    var result = api.tabs.query({active: true, currentWindow: true});
    return result && typeof result.then === 'function'
      ? result.then(function (tabs) { return tabs[0] || null; })
      : new Promise(function (resolve) {
          api.tabs.query({active: true, currentWindow: true}, function (tabs) { resolve(tabs[0] || null); });
        });
  }
  function isHostTab(tab) { return !!tab && /^https?:/i.test(tab.url || ''); }
  // The mvmOS Desktop app opens the popup with the page behind it in the
  // popup's own address. Nothing has to run inside the popup for that to
  // arrive, so it holds even when the app cannot reach into the page.
  function tabFromAddress() {
    var params = new URLSearchParams(location.search);
    var id = Number(params.get('mvmos_tab_id'));
    var tab = {id: id, url: params.get('mvmos_tab_url') || ''};
    return Number.isInteger(id) && id > 0 && isHostTab(tab) ? tab : null;
  }
  function getActiveTab() {
    var params = new URLSearchParams(location.search);
    // Explicit empty context is authoritative too: without an open site the
    // host must not fall back to treating the focused popup as a browser tab.
    if (params.has('mvmos_tab_id') || params.has('mvmos_tab_url')) return Promise.resolve(tabFromAddress());
    // A host that embeds the popup (the mvmOS Desktop app) can answer which
    // page the user is on better than tabs.query, which there may name the
    // popup itself. It offers __mvmosActiveTab, which answers with an http(s)
    // page or null, and may only install it after the page has loaded.
    function fromHost() {
      return Promise.resolve(globalThis.__mvmosActiveTab())
        .then(function (tab) { return isHostTab(tab) ? tab : null; })
        .catch(function () { return null; });
    }
    if (typeof globalThis.__mvmosActiveTab === 'function') return fromHost();
    return queryActiveTab().then(function (tab) {
      // Only web pages provide site context. If the focused extension page
      // was returned, give the embedding host a moment to supply the site.
      if (isHostTab(tab)) return tab;
      if (!tab || String(tab.url || '').indexOf(location.origin) !== 0) return null;
      return new Promise(function (resolve) {
        var waited = 0;
        (function poll() {
          if (typeof globalThis.__mvmosActiveTab === 'function') { resolve(fromHost()); return; }
          waited += 100;
          if (waited >= 3000) { resolve(null); return; }
          setTimeout(poll, 100);
        })();
      });
    });
  }
  function postToFrame(message) {
    if (!frame.contentWindow || !serverOrigin) return false;
    frame.contentWindow.postMessage(
      Object.assign({source: 'mvmos-extension', appId: config.appId}, message), serverOrigin);
    return true;
  }
  function sendContext(settings) {
    var url = activeTab && activeTab.url ? activeTab.url : '';
    var hostname = '';
    try { hostname = new URL(url).hostname.toLowerCase(); } catch (_) {}
    postToFrame({type: 'context', context: {url: url, hostname: hostname}, settings: settings});
  }

  // The surface an app's popup script is written against. Nothing here names a
  // capability or a feature: the shell offers browser plumbing, the app decides
  // what to do with it.
  globalThis.mvmExt = {
    api: api,
    config: config,
    lang: lang,
    // How this popup was opened. Which query flags mean what is the app's
    // business — the shell only forwards them.
    query: new URLSearchParams(location.search),
    get activeTab() { return activeTab; },
    get settings() { return runtimeSettings; },
    get serverOrigin() { return serverOrigin; },
    postToFrame: postToFrame,
    // Extra query string for the hosted page's URL, decided before it loads.
    setFrameQuery: function (value) { frameQuery = value; },
    // Which public page to open first instead of the app's own — a path, or a
    // promise of one, e.g. the page the user was on last time. Anything that
    // is not a public page of this server is ignored.
    setFramePath: function (value) { framePath = value; },
    // Move the hosted frame to another public page of this server.
    navigateFrame: function (path) { if (serverOrigin) frame.src = frameUrl(path); },
    // Fired once the hosted page has announced that it is listening.
    onFrameReady: function (fn) { readyHandlers.push(fn); },
    // Messages the hosted page sends up, keyed by their action name.
    onFrameMessage: function (action, fn) { frameHandlers[action] = fn; },
    // Run a function inside the page the user was looking at.
    executeScript: function (func, args) {
      if (!activeTab || !activeTab.id || !api.scripting) return Promise.resolve(null);
      try {
        var result = api.scripting.executeScript({target: {tabId: activeTab.id}, func: func, args: args || []});
        return Promise.resolve(result).catch(function () { return null; });
      } catch (_) { return Promise.resolve(null); }
    },
    // Storage that outlives the browser, for the rare thing an app is entitled
    // to keep that long — a "stay unlocked for 24 hours" choice is the case it
    // exists for. Same shape and same namespacing as `session` below, so an app
    // picks one or the other by how long the value is allowed to live and
    // nothing else changes.
    persist: {
      get: function (key) {
        var name = config.appId + ':' + key;
        var query = {}; query[name] = null;
        var result = api.storage.local.get(query);
        return (result && typeof result.then === 'function' ? result
          : new Promise(function (resolve) { api.storage.local.get(query, resolve); })
        ).then(function (value) { return value[name]; }).catch(function () { return null; });
      },
      set: function (key, value) {
        var payload = {}; payload[config.appId + ':' + key] = value;
        var result = api.storage.local.set(payload);
        if (result && typeof result.catch === 'function') result.catch(function () {});
      },
      clear: function (key) {
        var result = api.storage.local.remove(config.appId + ':' + key);
        if (result && typeof result.catch === 'function') result.catch(function () {});
      }
    },
    // Session storage, namespaced per app so two extensions cannot collide.
    session: {
      get: function (key) {
        if (!api.storage.session) return Promise.resolve(null);
        var name = config.appId + ':' + key;
        var query = {}; query[name] = null;
        var result = api.storage.session.get(query);
        return (result && typeof result.then === 'function' ? result
          : new Promise(function (resolve) { api.storage.session.get(query, resolve); })
        ).then(function (value) { return value[name]; }).catch(function () { return null; });
      },
      set: function (key, value) {
        if (!api.storage.session) return;
        var payload = {}; payload[config.appId + ':' + key] = value;
        var result = api.storage.session.set(payload);
        if (result && typeof result.catch === 'function') result.catch(function () {});
      },
      clear: function (key) {
        if (!api.storage.session) return;
        var result = api.storage.session.remove(config.appId + ':' + key);
        if (result && typeof result.catch === 'function') result.catch(function () {});
      }
    },
    setBadge: function (text, color) {
      if (!activeTab || !activeTab.id || !api.action || !api.action.setBadgeText) return;
      try {
        var result = api.action.setBadgeText({tabId: activeTab.id, text: String(text || '')});
        if (result && result.catch) result.catch(function () {});
        if (text && api.action.setBadgeBackgroundColor) {
          var applied = api.action.setBadgeBackgroundColor({tabId: activeTab.id, color: color || '#3671e9'});
          if (applied && applied.catch) applied.catch(function () {});
        }
      } catch (_) {}
    },
    close: function () { window.close(); },
    sendToBackground: function (message) {
      try {
        var result = api.runtime.sendMessage(message);
        if (result && result.then) return result.then(function (value) { return value; }, function () { return null; });
      } catch (_) {}
      return Promise.resolve(null);
    },
    onBackgroundMessage: function (fn) {
      if (api.runtime && api.runtime.onMessage) api.runtime.onMessage.addListener(fn);
    }
  };

  window.addEventListener('message', function (event) {
    if (event.source !== frame.contentWindow || event.origin !== serverOrigin) return;
    var message = event.data || {};
    if (message.source !== 'mvmos-public-app' || message.appId !== config.appId) return;
    if (message.action === 'ready') {
      if (runtimeSettings && !config.surface.local) sendContext(runtimeSettings);
      readyHandlers.forEach(function (fn) { try { fn(); } catch (_) {} });
      return;
    }
    var handler = frameHandlers[message.action];
    if (handler) { try { handler(message); } catch (_) {} }
  });

  // The iframe only needs server_url to start loading, so that one setting is
  // read on its own and the page begins fetching while the remaining settings
  // and the active tab are still being resolved. Waiting for all of them first
  // left the popup blank for the whole round trip — the app's page, its scripts
  // and its own data all queued behind a tabs.query that the frame never needed.
  var frameLoaded = false;
  frame.addEventListener('load', function () { frameLoaded = true; });

  // App scripts are separate <script> tags after this one and may still call
  // setFrameQuery() or setFramePath(), so the src waits for DOMContentLoaded:
  // it fires only once every one of those scripts has run. A zero timeout is
  // not enough — the browser may run it before it has even fetched the next
  // script, and the popup then opens on the default page.
  var scriptsRun = document.readyState === 'loading'
    ? new Promise(function (resolve) { document.addEventListener('DOMContentLoaded', resolve, {once: true}); })
    : Promise.resolve();
  var serverReady = Promise.all([
    getStorage({server_url: config.initialServer}),
    scriptsRun.then(function () {
      return Promise.resolve(framePath).catch(function () { return null; });
    })
  ]).then(function (values) {
    var parsed = new URL(String(values[0].server_url || '').trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
    serverOrigin = parsed.origin;
    document.getElementById('server').textContent = new URL(serverOrigin).host;
    if (!config.surface.local) frame.src = frameUrl(values[1]);
  });

  serverReady.catch(function () {
    api.runtime.openOptionsPage();
    window.close();
  });

  Promise.all([serverReady, getStorage(defaults()), getActiveTab()]).then(function (values) {
    var settings = values[1];
    runtimeSettings = settings;
    activeTab = values[2];
    applyWidth(settings.extension_width);
    // The frame may already have loaded while these were resolving, in which
    // case its load event is long gone and the context has to be sent straight
    // away; otherwise it goes as soon as the frame is there.
    if (!config.surface.local) {
      if (frameLoaded) sendContext(settings);
      else frame.addEventListener('load', function () { sendContext(settings); });
    }
  }).catch(function () {
    frame.style.display = 'none';
    errorEl.style.display = 'block';
    errorEl.textContent = text.loadError;
  });
})();
