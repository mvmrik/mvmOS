/* Shared header/footer chrome for every /pub/<app>/ page.
 * Auto-injected server-side (see backend/main.py) — no app ever includes
 * this manually. App switcher left (Home + the account's apps), identity +
 * logout right, thin footer. Reads the same apphub_token every app already uses. */
(function () {
  var THIS_SCRIPT = document.currentScript;
  var APP_ID = (THIS_SCRIPT && THIS_SCRIPT.getAttribute('data-mvm-app')) || '';
  var TOKEN_KEY = 'apphub_token';
  var THEME_KEY = 'apphub_theme';
  var FONT_KEY  = 'apphub_font_size';
  var LANG_KEY  = 'apphub_language';
  // A received mvmShare link is for an unknown recipient. It must render in
  // the browser language, not in an Apps Hub profile or this origin's saved
  // public-page preference.
  var BROWSER_LANGUAGE_ONLY = !!(window.mvmOS && window.mvmOS.browserLanguageOnly);

  // An app's icon as HTML: its own picture where its manifest declares one,
  // otherwise its emoji.
  function iconHTML(a, fb) {
    var img = a && (a.iconImage || a.icon_image);
    if (img && /^\/apps\/[A-Za-z0-9_-]+\//.test(img)) {
      return '<img src="' + esc(img) + '" alt="" draggable="false" style="width:1em;height:1em;object-fit:contain;vertical-align:-.15em">';
    }
    return esc((a && a.icon) || fb || '📦');
  }

  function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  }

  // This file is injected into every /pub/<app>/ page, including ones that
  // never load /i18n/i18n.js themselves, so window.t can't be relied on to
  // exist. Use it opportunistically (it works on apphub's own page and any
  // app that does load i18n) and fall back to plain English otherwise —
  // same keys as frontend/i18n/en.js so translations stay in sync when
  // window.t is present.
  function tt(key, fallback) {
    try {
      if (window.t) {
        var s = window.t(key);
        if (s && s !== key) return s;
      }
    } catch (e) {}
    return fallback;
  }

  // ── Appearance (theme + text size) ───────────────────────────────
  // Ready-made color pairs only — no free color pickers — so a user can't
  // land on an unreadable combination. Applied by overriding CSS custom
  // properties every public page already styles with. Two naming sets:
  //   --bg/--fg/... (unprefixed)   — standalone public pages with their own
  //                                  :root (apphub itself, gamehub, ...).
  //   --pub-bg/--pub-fg/... (prefixed) — the shared budget/chat/calendar
  //                                  widgets, which this same JS also mounts
  //                                  inside desktop windows (frontend/style.css
  //                                  already owns unprefixed --bg/--border/
  //                                  --accent there for the desktop shell) —
  //                                  a prefixed, unclaimed namespace keeps the
  //                                  public-theme override from ever leaking
  //                                  into the desktop UI.
  // Kept in sync with backend/apphub.py VALID_THEMES.
  var THEMES = {
    dark: null, // default palette already baked into each page's own CSS
    light: {
      '--bg': '#f6f8fa', '--surface1': '#ffffff', '--surface2': '#eaeef2',
      '--border': '#d0d7de', '--fg': '#1f2328', '--fg2': '#656d76',
      '--accent': '#0969da', '--green': '#1a7f37', '--red': '#cf222e', '--yellow': '#9a6700',

      '--pub-bg': '#f6f8fa', '--pub-surface1': '#ffffff', '--pub-surface2': '#eaeef2',
      '--pub-border': '#d0d7de', '--pub-fg': '#1f2328', '--pub-fg2': '#656d76',
      '--pub-dim': '#8c959f', '--pub-crust': '#eef1f4',
      '--pub-accent': '#0969da', '--pub-accent-hover': '#0860ca',
      '--pub-green': '#1a7f37', '--pub-red': '#cf222e', '--pub-yellow': '#9a6700', '--pub-warning': '#9a6700'
    }
  };
  var FONT_SCALE = { sm: '90%', md: '100%', lg: '112%', xl: '125%', xxl: '140%', xxxl: '155%' };

  // ── Language ──────────────────────────────────────────────────────
  // 'auto' resolution mirrors backend/main.py's pre-paint bootstrap (which
  // already set window.mvmOS.pubLang before /i18n/i18n.js ran): match
  // navigator.language against whatever core actually ships. Kept in JS
  // here too so a language change from the Settings tab takes effect
  // without a full page reload — the bootstrap script only runs on the
  // next navigation.
  function resolvedLanguage(lang, available) {
    if (lang && lang !== 'auto') return lang;
    var nav = (navigator.language || 'en').toLowerCase();
    for (var i = 0; i < available.length; i++) {
      if (nav.indexOf(available[i]) === 0) return available[i];
    }
    return 'en';
  }

  function applyLanguage(lang) {
    if (BROWSER_LANGUAGE_ONLY) {
      lang = 'auto';
    } else {
      if (!lang) return;
      localStorage.setItem(LANG_KEY, lang);
    }
    var available = (window.mvmOS && window.mvmOS.availableLangs) || ['en'];
    var resolved = resolvedLanguage(lang, available);
    // /i18n/i18n.js owns the loader whenever the page includes it. Going through
    // it keeps a single loader in charge of window._i18n — two racing over a
    // wholesale assignment is what used to leave app strings rendering as raw
    // keys — and it already knows which language is in flight, so a repeat of
    // the one being loaded costs nothing. The loader below is only for public
    // pages that don't include i18n.js at all, where tt() still needs a table.
    if (window.mvmOS && window.mvmOS.setLang) { window.mvmOS.setLang(resolved); return; }
    if (window.mvmOS && window.mvmOS.lang === resolved) return;
    if (document.querySelector('script[data-i18n-lang="' + resolved + '"]')) return;
    var script = document.createElement('script');
    var stamps = (window.mvmOS && window.mvmOS.langStamps) || null;
    var v = stamps && stamps[resolved] != null ? stamps[resolved] : Date.now();
    script.src = '/i18n/' + resolved + '.js?v=' + v;
    script.dataset.i18nLang = resolved;
    script.onload = function () {
      document.querySelectorAll('script[data-i18n-lang]').forEach(function (s) {
        if (s !== script) s.remove();
      });
      document.querySelectorAll('[data-i18n]').forEach(function (el) {
        var key = el.dataset.i18n;
        if (window._i18n && window._i18n[key]) el.textContent = window._i18n[key];
      });
      document.querySelectorAll('[data-i18n-ph]').forEach(function (el) {
        var key = el.dataset.i18nPh;
        if (window._i18n && window._i18n[key]) el.placeholder = window._i18n[key];
      });
      // The window-level 'i18n-loaded' listener registered below rebuilds
      // the header off this same event, so it isn't called again here.
      window.dispatchEvent(new CustomEvent('i18n-loaded', { detail: resolved }));
    };
    document.head.appendChild(script);
  }

  function resolvedTheme(theme) {
    if (theme !== 'auto') return theme;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(theme, fontSize) {
    if (theme) localStorage.setItem(THEME_KEY, theme);
    if (fontSize) localStorage.setItem(FONT_KEY, fontSize);
    theme = theme || localStorage.getItem(THEME_KEY) || 'dark';
    fontSize = fontSize || localStorage.getItem(FONT_KEY) || 'md';

    // main.py's pre-paint bootstrap puts the last-known light palette and
    // font size directly on <html> to prevent a flash on reload. Inline
    // properties outrank this stylesheet, so clear only those bootstrap
    // values before applying a new live preference; otherwise light → dark
    // (and text-size changes) appears stuck until the page is reloaded.
    var root = document.documentElement;
    root.style.removeProperty('font-size');
    Object.keys(THEMES.light).forEach(function (key) { root.style.removeProperty(key); });

    var vars = THEMES[resolvedTheme(theme)] || THEMES.dark;
    var css = 'html{font-size:' + (FONT_SCALE[fontSize] || FONT_SCALE.md) + '}';
    if (vars) {
      var decls = Object.keys(vars).map(function (k) { return k + ':' + vars[k]; }).join(';');
      css += ':root{' + decls + '}';
    }
    var s = document.getElementById('mvm-theme-vars');
    if (!s) {
      s = document.createElement('style');
      s.id = 'mvm-theme-vars';
      document.head.appendChild(s);
    }
    s.textContent = css;
    if (window.MvmAccentContrast) window.MvmAccentContrast.sync();
  }

  // Keep public pages in sync when the OS/browser changes appearance while
  // the page is already open. Explicit light/dark choices remain untouched.
  if (window.matchMedia) {
    var systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
    var onSystemThemeChange = function () {
      if (localStorage.getItem(THEME_KEY) === 'auto') applyTheme('auto');
    };
    if (systemTheme.addEventListener) systemTheme.addEventListener('change', onSystemThemeChange);
    else if (systemTheme.addListener) systemTheme.addListener(onSystemThemeChange);
  }

  // Apply the last-known prefs immediately (before any network round-trip)
  // so there's no flash of the wrong theme/size on load.
  applyTheme();

  // ── Several profiles in one browser ─────────────────────────────────
  // Every login makes its own token and the earlier ones stay valid, so
  // switching profile is only a matter of which token this browser presents.
  // The list lives here, in this browser; the server learns nothing new.
  var ACCOUNTS_KEY = 'apphub_accounts';
  var COOKIE_DAYS = 30;

  function loadAccounts() {
    var list = [];
    try { list = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(list)) return [];
    return list.filter(function (a) { return a && a.token && a.id; });
  }

  function saveAccounts(list) {
    try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list.slice(0, 8))); } catch (e) {}
  }

  // Called with whoever the current token belongs to, so a profile already
  // signed in before this existed joins the list on its next page load.
  function rememberAccount(user, token) {
    if (!user || !user.id || !token) return;
    var entry = { id: user.id, token: token, username: user.username || '',
                  display_name: user.display_name || user.username || '',
                  avatar_color: user.avatar_color || '',
                  avatar_svg: (user.avatar_svg && user.avatar_svg.length < 20000) ? user.avatar_svg : '' };
    // A token belongs to exactly one profile: drop any other entry holding it.
    var list = loadAccounts().filter(function (a) { return a.id === entry.id || a.token !== token; }), found = false;
    list = list.map(function (a) { if (a.id === entry.id) { found = true; return entry; } return a; });
    if (!found) list.push(entry);
    saveAccounts(list);
  }

  function setActiveToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
    document.cookie = 'apphub_token=' + encodeURIComponent(token) + '; Path=/; Max-Age=' + (COOKIE_DAYS * 86400) + '; SameSite=Lax';
  }

  async function switchAccount(id) {
    var list = loadAccounts(), acc = null;
    list.forEach(function (a) { if (a.id === id) acc = a; });
    if (!acc) return;
    var ok = false;
    try {
      var r = await fetch('/api/pub/apphub/me', { headers: { 'X-Pub-Token': acc.token } });
      ok = r.ok && (await r.json()).id === id;
    } catch (e) { return; }
    if (!ok) {
      // That sign-in has expired or was ended elsewhere: forget it.
      saveAccounts(list.filter(function (a) { return a.id !== id; }));
      renderHeader();
      return;
    }
    setActiveToken(acc.token);
    location.reload();
  }

  function renderAvatar(user, size) {
    user = user || {};
    if (user.avatar_svg) {
      return user.avatar_svg.replace(/width="\d+"/, 'width="' + size + '"').replace(/height="\d+"/, 'height="' + size + '"');
    }
    var letter = esc(((user.display_name || '?')[0] || '?').toUpperCase());
    var color = esc(user.avatar_color || '#585b70');
    return '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '" style="border-radius:50%;display:block;flex-shrink:0" xmlns="http://www.w3.org/2000/svg">'
      + '<circle cx="50" cy="50" r="50" fill="' + color + '"/>'
      + '<text x="50" y="67" font-family="system-ui,sans-serif" font-size="54" font-weight="700" fill="#1e1e2e" text-anchor="middle">' + letter + '</text></svg>';
  }

  // ── Notifications bell ────────────────────────────────────────────
  // Apps Hub's own inbox, in the public header next to the profile and the
  // credits pill. An app addresses an Apps Hub profile through
  // backend/notifications.py::notify(); this is where that profile reads it,
  // and for the many people who have an Apps Hub account but no mvmOS
  // desktop login at all, it is the only place it could ever appear.
  var _notifs = [];
  var _bellOpen = false;
  var _appI18n = {};

  function pubHeaders() {
    var token = localStorage.getItem(TOKEN_KEY);
    return token ? { 'X-Pub-Token': token } : {};
  }

  // An app's own strings are never in the core language file — they ship
  // inside the app's own zip — so a notification that arrived as a
  // translation key stays unreadable until that app's table is on the page.
  // Pull one in for every app that actually sent such a notification. An app
  // without an i18n.js simply 404s and the stored sentence keeps showing.
  function ensureAppI18n(rows) {
    var wanted = {};
    rows.forEach(function (n) {
      if ((n.title_key || n.body_key) && n.action_app) wanted[n.action_app] = 1;
    });
    Object.keys(wanted).forEach(function (id) {
      if (_appI18n[id]) return;
      _appI18n[id] = true;
      var s = document.createElement('script');
      s.src = window.asset('/apps/' + encodeURIComponent(id) + '/i18n.js');
      s.onload = function () { renderBell(); };
      s.onerror = function () {};
      document.head.appendChild(s);
    });
  }

  // A notification carries its text twice over. `title`/`body` are finished
  // sentences, which is the only sane form for genuinely free text. But the
  // reader is a different person from the sender, may well be using another
  // language, and reads it days later — so an app that knows what its
  // notification says sends a translation key and its variables instead, and
  // it is resolved here, at the moment it is rendered, in whatever language
  // the reader is on. The sentence stays as the fallback.
  function notifText(n) {
    var vars = {};
    if (n.vars) { try { vars = JSON.parse(n.vars) || {}; } catch (e) {} }
    function one(key, fallback) {
      var table = window._i18n || {};
      if (!key || !table[key]) return fallback || '';
      return String(table[key]).replace(/\{(\w+)\}/g, function (m, k) {
        return vars[k] != null ? vars[k] : '';
      });
    }
    return { title: one(n.title_key, n.title), body: one(n.body_key, n.body) };
  }

  function notifTime(iso) {
    try {
      var d = new Date(iso);
      var lang = (window.mvmOS && window.mvmOS.lang) || undefined;
      if (d.toDateString() === new Date().toDateString()) {
        return d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hour12: false });
      }
      return d.toLocaleDateString(lang, { day: 'numeric', month: 'short' });
    } catch (e) { return ''; }
  }

  function renderNotifRow(n) {
    var text = notifText(n);
    return '<button class="mvm-notif-item' + (n.is_read ? '' : ' mvm-notif-unread') + '" type="button" data-id="' + esc(n.id) + '">'
      + '<span class="mvm-notif-dot"></span>'
      + '<span class="mvm-notif-text">'
        + '<span class="mvm-notif-title">' + esc(text.title) + '</span>'
        + (text.body ? '<span class="mvm-notif-body">' + esc(text.body) + '</span>' : '')
        + '<span class="mvm-notif-time">' + esc(notifTime(n.created_at)) + '</span>'
      + '</span></button>';
  }

  function buildBell() {
    var wrap = document.createElement('div');
    wrap.className = 'mvm-bell';
    // No bell at all until there is something behind it: an empty one is
    // just noise in a header that also has to fit on a phone.
    if (!_notifs.length) return wrap;

    var unread = 0;
    _notifs.forEach(function (n) { if (!n.is_read) unread++; });
    var label = esc(tt('notif_title', 'Notifications'));

    wrap.innerHTML =
      '<button class="mvm-bell-btn" type="button" aria-haspopup="true" aria-expanded="' + (_bellOpen ? 'true' : 'false') + '" title="' + label + '" aria-label="' + label + '">'
        + '<span class="mvm-bell-icon' + (unread ? '' : ' mvm-bell-idle') + '">🔔</span>'
        + (unread ? '<span class="mvm-bell-count">' + esc(unread > 99 ? '99+' : unread) + '</span>' : '')
      + '</button>'
      + '<div class="mvm-notif"' + (_bellOpen ? '' : ' hidden') + '>'
        + '<div class="mvm-notif-hdr"><span>' + label + '</span>'
          + (unread ? '<button class="mvm-notif-all" type="button">' + esc(tt('notif_mark_all_read', 'Mark all read')) + '</button>' : '')
        + '</div>'
        + '<div class="mvm-notif-list">' + _notifs.slice(0, 30).map(renderNotifRow).join('') + '</div>'
      + '</div>';

    var btn = wrap.querySelector('.mvm-bell-btn');
    var panel = wrap.querySelector('.mvm-notif');
    btn.onclick = function (e) {
      e.stopPropagation();
      var menu = document.querySelector('.mvm-menu');
      if (menu) menu.hidden = true;
      closeSwitcher();
      closeActivity();
      _bellOpen = !_bellOpen;
      panel.hidden = !_bellOpen;
      btn.setAttribute('aria-expanded', String(_bellOpen));
    };

    var allBtn = wrap.querySelector('.mvm-notif-all');
    if (allBtn) {
      allBtn.onclick = function (e) {
        e.stopPropagation();
        _notifs.forEach(function (n) { n.is_read = 1; });
        renderBell();
        fetch('/api/notifications/read-all', { method: 'POST', headers: pubHeaders() }).catch(function () {});
      };
    }

    wrap.querySelectorAll('.mvm-notif-item').forEach(function (el) {
      el.onclick = function (e) {
        e.stopPropagation();
        var id = Number(el.dataset.id), found = null;
        _notifs.forEach(function (n) { if (n.id === id) found = n; });
        if (!found) return;
        if (!found.is_read) {
          found.is_read = 1;
          renderBell();
          fetch('/api/notifications/' + id + '/read', { method: 'POST', headers: pubHeaders() }).catch(function () {});
        }
        // `link` is how a notification points at what it is about out here.
        // action_app is a desktop instruction — "open this app in a window" —
        // and there is no desktop on a public page to carry it out.
        if (found.link) location.href = found.link;
      };
    });
    return wrap;
  }

  // The bell re-renders on its own rather than through renderHeader(), which
  // rebuilds the whole header element and would close the open panel out from
  // under whoever is reading it.
  function renderBell() {
    var existing = document.querySelector('.mvm-bell:not(.mvm-act)');
    if (existing) existing.replaceWith(buildBell());
  }

  async function refreshNotifications() {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    var rows = [];
    try {
      var r = await fetch('/api/notifications', { headers: pubHeaders() });
      if (!r.ok) return;
      rows = await r.json();
    } catch (e) { return; }
    if (!Array.isArray(rows)) return;
    _notifs = rows;
    ensureAppI18n(rows);
    renderBell();
  }

  // ── Recent activity ───────────────────────────────────────────────
  // What this person just did in an app, kept only in this browser so they
  // can pass it on in Community if they feel like it. Nothing is recorded on
  // the server and no app takes part: backend/feed.py marks a successful write
  // an app's own page made to its own routes with the name of the handler that
  // did it (X-Mvm-Action), and the suggestions are the plain values the page
  // sent and the app answered — whatever the app, the same way.
  var ACTIVITY_KEY = 'apphub_activity';
  var ACTIVITY_MAX = 30;
  var ACTIVITY_MS = 7 * 86400000;
  var MAX_CHIPS = 10;
  var _actOpen = false;

  function currentUserId() {
    return (_lastResults && _lastResults[1] && _lastResults[1].id) || null;
  }

  function loadActivity() {
    var list = [];
    try { list = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(list)) return [];
    var me = currentUserId(), now = Date.now();
    return list.filter(function (a) {
      return a && a.app && now - new Date(a.at).getTime() < ACTIVITY_MS && (!me || !a.u || a.u === me);
    });
  }

  function saveActivity(list) {
    try { localStorage.setItem(ACTIVITY_KEY, JSON.stringify(list.slice(0, ACTIVITY_MAX))); } catch (e) {}
  }

  // Values that say something to another person: names and amounts. Ids,
  // tokens, colours, dates, flags and long texts are bookkeeping, recognised by
  // their key or their shape alone.
  var SKIP_KEY = /(^|_)(id|ids|uuid|guid|token|hash|key|password|secret|salt|color|colour|icon|emoji|avatar|image|img|photo|url|path|file|created|updated|modified|deleted|at|ts|time|timestamp|date|day|week|month|year|order|position|index|idx|sort|pos|version|rev|ok|success|status|code|type|kind|lang|language|currency|tz|timezone)$/;
  var SKIP_TREE = /^(user|users|owner|author|profile|meta|settings|prefs|config|session|auth)$/;
  var UNITS = [
    [/(^|_)ml$/, ' ml'], [/(^|_)(l|liters?|litres?)$/, ' l'], [/(^|_)kg$/, ' kg'], [/(^|_)mg$/, ' mg'],
    [/(^|_)(g|grams?)$/, ' g'], [/(^|_)(kcal|calories|cal)$/, ' kcal'], [/(^|_)(percent|pct)$/, '%'],
    [/(^|_)(min|mins|minutes)$/, ' min'], [/(^|_)(sec|secs|seconds)$/, ' s'], [/(^|_)(h|hours)$/, ' h'],
    [/(^|_)km$/, ' km'], [/(^|_)cm$/, ' cm']
  ];

  function snake(k) { return String(k || '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase(); }

  function chipFor(key, v, currency) {
    if (typeof v === 'string') {
      v = v.trim();
      if (/^-?\d+(\.\d+)?$/.test(v)) v = Number(v);
      else {
        if (v.length < 2 || v.length > 60 || /\n/.test(v)) return null;
        if (/^[0-9a-f-]{8,}$/i.test(v) || /^[A-Za-z0-9_+/=-]{20,}$/.test(v)) return null;
        if (/^\d{4}-\d{2}-\d{2}/.test(v) || /^\d{1,2}:\d{2}/.test(v)) return null;
        if (/^#[0-9a-f]{3,8}$/i.test(v) || /^(rgb|hsl)a?\(/i.test(v)) return null;
        if (/^(true|false|null|none|undefined)$/i.test(v)) return null;
        return v;
      }
    }
    if (typeof v !== 'number' || !isFinite(v) || v === 0 || Math.abs(v) > 1e11) return null;
    var lang = (window.mvmOS && (window.mvmOS.lang || window.mvmOS.pubLang)) || undefined;
    // Money kept in cents ("price_cents": 5000) is 50.00, in the currency sent
    // beside it when there is one.
    if (/(^|_)cents$/.test(key)) {
      try {
        return (v / 100).toLocaleString(lang, currency ? { style: 'currency', currency: currency } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      } catch (e) { return (v / 100).toFixed(2); }
    }
    if (Math.abs(v) > 1e9) return null;
    var unit = '';
    for (var i = 0; i < UNITS.length; i++) if (UNITS[i][0].test(key)) { unit = UNITS[i][1]; break; }
    var num;
    try { num = Number(v.toFixed(2)).toLocaleString(lang); } catch (e) { num = String(Number(v.toFixed(2))); }
    return num + unit;
  }

  // out.chips holds what a button shows, out.keys the field it came from, so a
  // saved template can say "{amount_ml}" and get this time's amount next time.
  function collectChips(value, key, depth, out, budget, currency) {
    if (value == null || out.chips.length >= MAX_CHIPS * 3 || budget.n-- <= 0 || depth > 3) return;
    var k = snake(key);
    if (Array.isArray(value)) {
      // A whole list is the app's state, not what just happened.
      if (value.length <= 3) value.forEach(function (v) { collectChips(v, key, depth + 1, out, budget); });
      return;
    }
    if (typeof value === 'object') {
      if (k && SKIP_TREE.test(k)) return;
      var cur = typeof value.currency === 'string' && /^[A-Z]{3}$/.test(value.currency) ? value.currency : currency;
      Object.keys(value).forEach(function (sub) { collectChips(value[sub], sub, depth + 1, out, budget, cur); });
      return;
    }
    if (k && SKIP_KEY.test(k)) return;
    var chip = chipFor(k, value, currency);
    if (!chip || out.chips.indexOf(chip) >= 0) return;
    var name = k || 'value', n = 2;
    while (out.keys.indexOf(name) >= 0) name = (k || 'value') + '_' + n++;
    out.chips.push(chip);
    out.keys.push(name);
  }

  function sentValues(body) {
    try {
      if (typeof body === 'string') return JSON.parse(body);
      var out = {};
      if (window.FormData && body instanceof FormData || window.URLSearchParams && body instanceof URLSearchParams) {
        body.forEach(function (v, k) { if (typeof v === 'string') out[k] = v; });
        return out;
      }
    } catch (e) {}
    return null;
  }

  // An app's values are often its own codes ("black_tea") and its fields are
  // named in English; its own translations say what they read as. Every store
  // app ships them in /apps/<id>/i18n.js, so that file is run aside, against a
  // stand-in window, and whatever table it fills is read for the page's
  // language. Nothing here knows any app or its keys.
  var _appWords = {};
  function appWords(app) {
    var lang = (window.mvmOS && (window.mvmOS.lang || window.mvmOS.pubLang)) || 'en';
    var id = app + '|' + lang;
    if (!_appWords[id]) {
      _appWords[id] = fetch(window.asset('/apps/' + app + '/i18n.js')).then(function (r) {
        return r.ok ? r.text() : '';
      }).then(function (code) {
        var table = {};
        if (!code) return table;
        var aside = { _i18n: {}, mvmOS: { lang: lang, pubLang: lang, onLangChange: function () {} } };
        try { new Function('window', 'self', 'globalThis', code)(aside, aside, aside); } catch (e) {}
        var short = lang.split('-')[0];
        Object.keys(aside).forEach(function (k) {
          var v = aside[k];
          if (!v || typeof v !== 'object' || k === 'mvmOS') return;
          var t = k === '_i18n' ? v : (v[lang] || v[short] || null);
          if (t && typeof t === 'object') Object.keys(t).forEach(function (w) { if (typeof t[w] === 'string') table[w] = t[w]; });
        });
        return table;
      }).catch(function () { return {}; });
    }
    return _appWords[id];
  }

  // A code is read by the key that is named exactly like it, or else by the
  // shortest keys ending in it ("hy_p_black_tea" for "black_tea"), as long as
  // those agree. Texts with blanks to fill in are wording, not names.
  function wordFor(table, code, notExact) {
    if (!/^[a-z][a-z0-9_]*$/.test(code)) return null;
    // A name is short and is not a sentence: "Enter a number." is a message.
    var plain = function (v) { return typeof v === 'string' && v && v.length <= 40 && !/[{\n]|[.!?…:]$|—/.test(v); };
    if (!notExact && plain(table[code])) return table[code];
    var best = null, vals = [];
    Object.keys(table).forEach(function (k) {
      if (k.slice(-code.length - 1) !== '_' + code || !plain(table[k])) return;
      if (best === null || k.length < best) { best = k.length; vals = []; }
      if (k.length === best && vals.indexOf(table[k]) < 0) vals.push(table[k]);
    });
    return vals.length === 1 ? vals[0] : null;
  }

  var UNIT_WORDS = /^(cents|ml|l|liters?|litres?|kg|mg|g|grams?|kcal|cal|calories|percent|pct|min|mins|minutes|sec|secs|seconds|h|hours|km|cm)$/;
  function fieldWord(table, key) {
    var base = String(key || '').replace(/_\d+$/, function (m) { return m === '_100' ? m : ''; });
    var hit = wordFor(table, base);
    if (hit) return hit;
    // Without its units, wherever they sit: "caffeine_mg_100" is "caffeine_100".
    var words = base.split('_').filter(function (w, i) { return w && (i === 0 || !UNIT_WORDS.test(w)); });
    return words.length && words.join('_') !== base ? wordFor(table, words.join('_')) : null;
  }

  // A link the app gave to what was just made ("url": ".../?listing=5") is
  // offered as it is: whatever the field is called, a link reads as a link.
  var LINK_KEY = /^(url|link|href|permalink|public_url|share_url|web_url)$/;
  function pageLink(got) {
    if (!got || typeof got !== 'object' || Array.isArray(got)) return null;
    for (var k in got) {
      if (!LINK_KEY.test(snake(k)) || typeof got[k] !== 'string') continue;
      try {
        var u = new URL(got[k], location.href);
        // The app sees the server from behind a proxy; the reader opens it here.
        if (u.hostname === location.hostname) u = new URL(u.pathname + u.search + u.hash, location.origin);
        if (/^https?:$/.test(u.protocol)) return u.href;
      } catch (e) {}
    }
    return null;
  }

  async function captureActivity(app, action, body, res) {
    var got = null;
    try {
      if (/json/.test(res.headers.get('content-type') || '')) got = await res.json();
    } catch (e) {}
    var found = { chips: [], keys: [] }, budget = { n: 200 };
    // What the app answered names things ("Water"); what was sent may only
    // hold the id of it, but also carries the amounts the person typed.
    collectChips(got, '', 0, found, budget);
    collectChips(sentValues(body), '', 0, found, budget);
    var words = await appWords(app);
    // A field the app never names in its own translations is not one it shows
    // people, so its value is left out. A key such as "title" may name the app
    // itself there: the field is kept, under its own name.
    var appName = activityApp(app).name, labels = [], chips = [], keys = [];
    var named = Object.keys(words).length > 0;
    var link = pageLink(got), room = MAX_CHIPS - (link ? 1 : 0);
    found.keys.forEach(function (k, i) {
      var w = fieldWord(words, k);
      // Named after the app itself, the field is read from a longer key ("ad_title").
      if (w && w === appName) w = wordFor(words, k, true) || w;
      if ((named && !w) || chips.length >= room) return;
      chips.push(wordFor(words, found.chips[i]) || found.chips[i]);
      keys.push(k);
      labels.push(w && w !== appName ? w : null);
    });
    if (link) { chips.push(link); keys.push('url'); labels.push(tt('feed_link', 'Link')); }
    found.chips = chips;
    found.keys = keys;
    var list = loadActivity();
    var entry = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      app: app, action: action, at: new Date().toISOString(), chips: found.chips, keys: found.keys, labels: labels, u: currentUserId()
    };
    // The same thing again within a minute (a +1 tapped five times) is one entry.
    var last = list[0];
    if (last && last.app === app && last.action === action && !last.shared && Date.now() - new Date(last.at).getTime() < 60000) list[0] = entry;
    else list.unshift(entry);
    saveActivity(list);
    renderActivity();
  }

  (function patchFetch() {
    var original = window.fetch;
    if (!original || window.__mvmActivityFetch) return;
    window.__mvmActivityFetch = true;
    window.fetch = function (input, init) {
      var p = original.apply(window, arguments);
      try {
        var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        if (method === 'GET' || method === 'HEAD') return p;
        var url = new URL(typeof input === 'string' ? input : (input && input.url) || String(input), location.href);
        var m = /^\/pub\/([a-zA-Z0-9_-]+)\//.exec(url.pathname);
        if (url.origin !== location.origin || !m || m[1] === 'apphub') return p;
        var body = init && init.body;
        p.then(function (res) {
          var action = res.ok && res.headers.get('X-Mvm-Action');
          if (action) captureActivity(m[1], action, body, res.clone());
        }).catch(function () {});
      } catch (e) {}
      return p;
    };
  })();

  // A handler's name is the only description there is: "add_entry" reads as
  // "Add entry". The app beside it is named in the reader's language.
  function actionLabel(a) {
    var s = String(a || '').replace(/^_+/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_+/g, ' ')
      .replace(/\b(pub|public|api|endpoint|route|handler)\b/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function activityApp(id) {
    var found = (_swApps || []).filter(function (a) { return a.id === id; })[0];
    return { icon: (found && found.icon) || '📦', icon_image: found && found.icon_image, name: found ? appLabel(found) : (publicNames[id] || id) };
  }

  var _feedLoading = null;
  function loadFeed() {
    if (window.MvmFeed) return Promise.resolve(window.MvmFeed);
    if (!_feedLoading) {
      _feedLoading = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = window.asset('/pub/apphub/feed.js');
        s.onload = function () { resolve(window.MvmFeed); };
        s.onerror = function () { _feedLoading = null; reject(new Error('feed')); };
        document.head.appendChild(s);
      });
    }
    return _feedLoading;
  }

  function toast(text, href, linkText) {
    var old = document.querySelector('.mvm-toast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.className = 'mvm-toast';
    el.innerHTML = '<span>' + esc(text) + '</span>' + (href ? '<a href="' + esc(href) + '">' + esc(linkText) + '</a>' : '');
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 5000);
  }

  function shareActivity(entry) {
    closeActivity();
    loadFeed().then(function (feed) {
      feed.compose({
        app_id: entry ? entry.app : '',
        chips: entry ? entry.chips : [],
        keys: entry ? entry.keys : null,
        labels: entry ? entry.labels : null,
        onPosted: function () {
          if (entry) {
            var list = loadActivity();
            list.forEach(function (a) { if (a.id === entry.id) a.shared = true; });
            saveActivity(list);
            renderActivity();
          }
          if (window.MvmApphub && window.MvmApphub.goToTab) return;
          toast(tt('feed_posted', 'Posted to Community'), '/pub/apphub/?tab=community', tt('feed_open', 'Open'));
        }
      });
    }).catch(function () {});
  }

  function activityRow(a) {
    var app = activityApp(a.app);
    var chips = (a.chips || []).slice(0, 4).join(' · ');
    return '<div class="mvm-act-row">'
      + '<span class="mvm-act-ico">' + iconHTML(app) + '</span>'
      + '<span class="mvm-notif-text">'
        + '<span class="mvm-notif-title">' + esc(app.name) + ' · ' + esc(actionLabel(a.action)) + '</span>'
        + (chips ? '<span class="mvm-notif-body">' + esc(chips) + '</span>' : '')
        + '<span class="mvm-notif-time">' + esc(notifTime(a.at)) + '</span>'
      + '</span>'
      + (a.shared
        ? '<span class="mvm-act-done" title="' + esc(tt('feed_shared_done', 'Shared')) + '">✓</span>'
        : '<button class="mvm-act-share" type="button" data-id="' + esc(a.id) + '" title="' + esc(tt('feed_share', 'Share')) + '" aria-label="' + esc(tt('feed_share', 'Share')) + '">↗</button>')
      + '</div>';
  }

  function buildActivity() {
    var wrap = document.createElement('div');
    wrap.className = 'mvm-bell mvm-act';
    var list = loadActivity();
    // Like the bell: nothing at all until there is something behind it.
    if (!list.length && !_live.length) return wrap;
    var label = esc(tt('feed_activity_title', 'Recent activity'));
    // Something running or paused right now sits on top of the list and
    // highlights the usual icon, so it can be seen without opening the panel.
    var running = _live.some(function (i) { return i.state !== 'paused'; });
    var icon = '🕘';
    var btnLabel = _live.length ? esc(tt('ah_live_title', 'Happening now')) + ' · ' + label : label;
    wrap.innerHTML =
      '<button class="mvm-bell-btn mvm-act-btn' + (_live.length ? (running ? ' live' : ' live paused') : '') + '" type="button" aria-haspopup="true" aria-expanded="' + (_actOpen ? 'true' : 'false') + '" title="' + btnLabel + '" aria-label="' + btnLabel + '">' + icon + '</button>'
      + '<div class="mvm-notif mvm-act-panel"' + (_actOpen ? '' : ' hidden') + '>'
        + '<div class="mvm-notif-hdr"><span>' + label + '</span>'
          + '<button class="mvm-notif-all mvm-act-new" type="button">✏️ ' + esc(tt('feed_new_post', 'New post')) + '</button></div>'
        + (_live.length ? '<div class="mvm-live-sec">' + _live.map(liveRow).join('') + '</div>' : '')
        + (list.length ? '<div class="mvm-notif-list">' + list.map(activityRow).join('') + '</div>' : '')
        + '<div class="mvm-act-foot"><span>' + esc(tt('feed_activity_hint', 'Only you see this list. It stays in this browser.')) + '</span>'
          + (list.length ? '<button class="mvm-notif-all mvm-act-clear" type="button">' + esc(tt('feed_activity_clear', 'Clear')) + '</button>' : '') + '</div>'
      + '</div>';

    var btn = wrap.querySelector('.mvm-act-btn');
    var panel = wrap.querySelector('.mvm-act-panel');
    btn.onclick = function (e) {
      e.stopPropagation();
      var menu = document.querySelector('.mvm-menu');
      if (menu) menu.hidden = true;
      closeSwitcher();
      if (_bellOpen) { _bellOpen = false; renderBell(); }
      _actOpen = !_actOpen;
      panel.hidden = !_actOpen;
      btn.setAttribute('aria-expanded', String(_actOpen));
    };
    panel.onclick = function (e) { e.stopPropagation(); };
    wrap.querySelector('.mvm-act-new').onclick = function () { shareActivity(null); };
    var clr = wrap.querySelector('.mvm-act-clear');
    if (clr) clr.onclick = function () {
      saveActivity(loadActivity().filter(function (a) { return currentUserId() && a.u && a.u !== currentUserId(); }));
      closeActivity();
    };
    wrap.querySelectorAll('.mvm-live-act').forEach(function (b) { b.onclick = function () { liveAct(b); }; });
    wrap.querySelectorAll('.mvm-act-share').forEach(function (el) {
      el.onclick = function () {
        var entry = list.filter(function (a) { return a.id === el.dataset.id; })[0];
        if (entry) shareActivity(entry);
      };
    });
    return wrap;
  }

  function renderActivity() {
    var existing = document.querySelector('.mvm-act');
    if (existing) existing.replaceWith(buildActivity());
  }

  function closeActivity() {
    if (!_actOpen) return;
    _actOpen = false;
    renderActivity();
  }

  // ── Live strip ────────────────────────────────────────────────────
  // A small panel below the header leaves the app switcher and account
  // controls usable on phones. Actions stay beside the timer so one activity
  // occupies a single row; "+N" reveals any additional activities below it.
  var _live = [];
  var _liveAt = 0;       // when _live was fetched, to keep running timers ticking
  var _liveTimer = null;

  function clock(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return (h ? h + ':' : '') + p(m) + ':' + p(s);
  }

  var LIVE_ACT = {
    pause:  ['⏸', 'ah_live_act_pause', 'Pause'],
    resume: ['▶', 'ah_live_act_resume', 'Resume'],
    stop:   ['⏹', 'ah_live_act_stop', 'Stop'],
    done:   ['✓', 'ah_live_act_done', 'Done']
  };

  function liveRow(it) {
    var idx = _live.indexOf(it);
    var shown = it.elapsed_seconds == null ? '' : clock(it.elapsed_seconds + (it.state === 'running' ? (Date.now() - _liveAt) / 1000 : 0));
    var state = it.state === 'paused' ? tt('ah_live_paused', 'Paused') : tt('ah_live_running', 'Running');
    var acts = (it.actions || []).map(function (a, n) {
      var d = LIVE_ACT[a.type];
      return d ? '<button type="button" class="mvm-live-act" data-i="' + idx + '" data-a="' + n +
        '" title="' + esc(tt(d[1], d[2])) + '" aria-label="' + esc(tt(d[1], d[2])) + '">' + d[0] + '</button>' : '';
    }).join('');
    return '<div class="mvm-live-item"><a class="mvm-live-row" href="/pub/' + esc(it.app) + '/">' +
      '<span class="mvm-live-ico">' + esc(it.icon) + '</span>' +
      '<span class="mvm-live-text"><span class="mvm-live-title">' + esc(it.title) + '</span>' +
      '<span class="mvm-live-state' + (it.state === 'paused' ? ' paused' : '') + '">' + esc(state) + '</span></span>' +
      '<span class="mvm-live-time" data-i="' + idx + '">' + esc(shown) + '</span></a>' +
      (acts ? '<div class="mvm-live-acts">' + acts + '</div>' : '') + '</div>';
  }

  async function liveAct(btn) {
    var it = _live[+btn.dataset.i], a = it && it.actions[+btn.dataset.a];
    if (!a) return;
    var all = document.querySelectorAll('.mvm-live-act');
    all.forEach(function (b) { b.disabled = true; });
    try {
      var r = await fetch('/api/pub/apphub/live/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Pub-Token': localStorage.getItem(TOKEN_KEY) || '' },
        body: JSON.stringify({ app: it.app, function: a.function, args: a.args })
      });
      if (r.ok) {
        var d = await r.json();
        _live = d.items || [];
        _liveAt = Date.now();
        renderLive();
        return;
      }
    } catch (e) {}
    // Something changed meanwhile (the timer was stopped elsewhere): show the real state.
    refreshLive();
  }

  function renderLive() {
    var old = document.querySelector('.mvm-live');
    if (old) old.remove();
    renderActivity();
    if (_live.length) { if (!_liveTimer) _liveTimer = setInterval(tickLive, 1000); }
    else { clearInterval(_liveTimer); _liveTimer = null; }
  }

  function tickLive() {
    if (document.hidden) return;
    document.querySelectorAll('.mvm-live-time').forEach(function (n) {
      var it = _live[+n.dataset.i];
      if (it && it.state === 'running' && it.elapsed_seconds != null) {
        n.textContent = clock(it.elapsed_seconds + (Date.now() - _liveAt) / 1000);
      }
    });
  }

  // Apps that offer a live icon (a short symbol and text of their own); the page
  // decides where to draw them. An icon marked stale is not up to date yet and
  // its app is working on it, so the page asks for just the icons again in a
  // moment instead of waiting for the next full refresh.
  var _iconTimer = null, _iconTries = 0, _iconBusy = false;
  function applyIcons(icons) {
    window.MvmLiveIcons = icons && typeof icons === 'object' ? icons : {};
    document.dispatchEvent(new CustomEvent('mvm-live-icons'));
    clearTimeout(_iconTimer); _iconTimer = null;
    var stale = Object.keys(window.MvmLiveIcons).some(function (k) { return window.MvmLiveIcons[k].stale; });
    if (!stale) { _iconTries = 0; return; }
    if (_iconTries >= 15) return;
    _iconTries++;
    _iconTimer = setTimeout(function () { if (!document.hidden) refreshIcons(); }, 2000);
  }

  async function refreshIcons() {
    var token = localStorage.getItem(TOKEN_KEY);
    if (!token || _iconBusy) return;
    _iconBusy = true;
    try {
      var r = await fetch('/api/pub/apphub/live/icons', { headers: { 'X-Pub-Token': token } });
      if (!r.ok) return;
      var d = await r.json();
      applyIcons(d.icons);
    } catch (e) { /* the next poll tries again */ }
    finally { _iconBusy = false; }
  }

  async function refreshLive() {
    var token = localStorage.getItem(TOKEN_KEY);
    if (!token) { _live = []; renderLive(); return; }
    try {
      var r = await fetch('/api/pub/apphub/live', { headers: { 'X-Pub-Token': token } });
      if (!r.ok) return;
      var d = await r.json();
      _live = Array.isArray(d.items) ? d.items : [];
      _liveAt = Date.now();
      _iconTries = 0;
      applyIcons(d.icons);
    } catch (e) { return; }
    renderLive();
  }

  function ensureStyle() {
    if (document.getElementById('mvm-layout-css')) return;
    var s = document.createElement('style');
    s.id = 'mvm-layout-css';
    s.textContent =
      '.mvm-hdr{display:flex;align-items:center;gap:12px;padding:9px 16px;border-bottom:1px solid var(--border,#45475a);' +
      'background:var(--surface1,#181825);font-family:system-ui,sans-serif;flex-shrink:0;order:-1}' +
      '.mvm-live-sec{border-bottom:1px solid var(--border,#45475a);background:var(--surface2,#313244)}' +
      '.mvm-live-sec .mvm-live-item+.mvm-live-item{border-top:1px solid var(--border,#45475a)}' +
      '.mvm-act-btn.live{box-shadow:0 0 0 2px var(--green,#a6e3a1);background:color-mix(in srgb,var(--green,#a6e3a1) 22%,transparent)}' +
      '.mvm-act-btn.live.paused{animation:mvm-live-pulse 1.6s ease-in-out infinite}' +
      '@keyframes mvm-live-pulse{50%{box-shadow:0 0 0 2px var(--green,#a6e3a1),0 0 10px 3px var(--green,#a6e3a1)}}' +
      '.mvm-act-btn.live:after{content:"";position:absolute;top:-2px;right:-2px;width:10px;height:10px;box-sizing:border-box;border-radius:50%;background:var(--green,#a6e3a1);border:2px solid var(--surface1,#181825);pointer-events:none}' +
      '.mvm-act-btn.live:not(.paused):after{top:0;left:0;right:auto;offset-path:inset(-1px round 999px);offset-rotate:0deg;animation:mvm-live-orbit 3s linear infinite}' +
      '@keyframes mvm-live-orbit{to{offset-distance:100%}}' +
      '@media(prefers-reduced-motion:reduce){.mvm-act-btn.live.paused,.mvm-act-btn.live:not(.paused):after{animation:none}.mvm-act-btn.live:not(.paused):after{offset-path:none;top:-2px;left:auto;right:-2px}}' +
      '.mvm-live-main,.mvm-live-item{display:flex;align-items:center;min-width:0}' +
      '.mvm-live-first,.mvm-live-item{flex:1;min-width:0}' +
      '.mvm-live-acts{display:flex;gap:3px;padding:0 7px 0 0;flex-shrink:0}' +
      '.mvm-live-act{display:grid;place-items:center;width:34px;height:34px;border:1px solid var(--border,#45475a);' +
      'border-radius:8px;background:var(--surface1,#181825);color:var(--fg,#cdd6f4);font-size:16px;line-height:1;font-family:inherit;cursor:pointer}' +
      '.mvm-live-act:hover{border-color:var(--accent,#89b4fa)}.mvm-live-act:disabled{opacity:.5}' +
      '.mvm-live-row{display:flex;align-items:center;gap:8px;flex:1;min-width:0;min-height:40px;padding:3px 10px;box-sizing:border-box;' +
      'text-decoration:none;color:var(--fg,#cdd6f4)}' +
      '.mvm-live-ico{font-size:17px;line-height:1;flex-shrink:0}' +
      '.mvm-live-text{display:flex;align-items:center;gap:8px;min-width:0;flex:1}' +
      '.mvm-live-title{min-width:0;font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.mvm-live-state{display:flex;align-items:center;gap:4px;flex-shrink:0;font-size:10px;color:var(--green,#a6e3a1)}' +
      '.mvm-live-state:before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor}' +
      '.mvm-live-state.paused{color:var(--yellow,#f9e2af)}' +
      '.mvm-live-time{font-size:12.5px;font-weight:700;font-variant-numeric:tabular-nums;flex-shrink:0}' +
      '.mvm-crumbs{display:flex;align-items:center;min-width:0;font-family:system-ui,sans-serif}' +
      '.mvm-sw-btn{display:flex;align-items:center;gap:7px;min-width:0;max-width:100%;height:34px;padding:0 10px 0 8px;' +
      'background:var(--surface2,#313244);border:1px solid var(--border,#45475a);border-radius:9px;cursor:pointer;' +
      'font-family:inherit;font-size:14px;font-weight:700;color:var(--fg,#cdd6f4);box-sizing:border-box}' +
      '.mvm-sw-btn:hover,.mvm-sw-btn[aria-expanded="true"]{border-color:var(--accent,#89b4fa)}' +
      '.mvm-crumbs{gap:6px}.mvm-sw-btn.mvm-sw-icononly .mvm-sw-name{display:none}' +
      '.mvm-sw-pill{display:grid;place-items:center;width:34px;height:34px;padding:0;flex-shrink:0;background:var(--surface1,#181825);' +
      'border:1px solid var(--border,#45475a);border-radius:9px;cursor:pointer;font-size:17px;line-height:1;color:var(--fg,#cdd6f4);opacity:.85;font-family:inherit;text-decoration:none}' +
      '.mvm-sw-pill:hover{border-color:var(--accent,#89b4fa);opacity:1}' +
      '.mvm-sw-ico{font-size:17px;line-height:1;flex-shrink:0}' +
      '.mvm-sw-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}' +
      '.mvm-sw-caret{font-size:10px;color:var(--fg2,#a6adc8);flex-shrink:0;transition:transform .15s}' +
      '.mvm-sw-btn[aria-expanded="true"] .mvm-sw-caret{transform:rotate(180deg)}' +
      /* Fixed and placed from the button's own position in JS: on a phone the
       * public-app root clips absolute descendants, the same reason the bell
       * opens as a viewport panel. */
      '.mvm-sw-list{position:fixed;z-index:1002;width:min(320px,calc(100vw - 24px));box-sizing:border-box;' +
      'background:var(--surface1,#181825);border:1px solid var(--border,#45475a);border-radius:12px;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.35);padding:6px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;font-family:system-ui,sans-serif}' +
      '.mvm-sw-list[hidden]{display:none}' +
      '.mvm-sw-item{display:flex;align-items:center;gap:12px;min-height:50px;padding:6px 10px;border-radius:9px;' +
      'text-decoration:none;color:var(--fg,#cdd6f4);font-size:15px;font-weight:600;box-sizing:border-box}' +
      '.mvm-sw-item:hover{background:var(--surface2,#313244)}' +
      '.mvm-sw-item .mvm-sw-ico{width:36px;height:36px;display:flex;align-items:center;justify-content:center;' +
      'font-size:24px;border-radius:9px;background:var(--surface2,#313244)}' +
      '.mvm-sw-item .mvm-sw-name{flex:1}' +
      '.mvm-sw-item.mvm-sw-sel{background:var(--surface2,#313244);color:var(--accent,#89b4fa)}' +
      '.mvm-sw-item.mvm-sw-sel .mvm-sw-ico{background:var(--surface1,#181825)}' +
      '.mvm-sw-check{flex-shrink:0;font-weight:700}' +
      '.mvm-sw-home{border-bottom:1px solid var(--border,#45475a);border-radius:9px 9px 0 0;margin-bottom:4px;padding-bottom:9px}' +
      '.mvm-user{position:relative;display:flex;align-items:center;font-family:system-ui,sans-serif;flex-shrink:0}' +
      '.mvm-avatar-btn{display:flex;align-items:center;gap:6px;background:none;border:none;padding:3px;border-radius:999px;cursor:pointer}' +
      '.mvm-avatar-btn:hover{background:var(--surface2,#313244)}' +
      '.mvm-credits-pill{display:flex;align-items:center;gap:2px;font-size:11px;font-weight:700;line-height:1;' +
      'color:var(--fg,#cdd6f4);background:var(--surface2,#313244);border:1px solid var(--border,#45475a);' +
      'border-radius:999px;padding:4px 8px;white-space:nowrap}' +
      '.mvm-bell{position:relative;display:flex;align-items:center;flex-shrink:0;font-family:system-ui,sans-serif}' +
      '.mvm-bell-btn{position:relative;display:flex;align-items:center;background:none;border:none;padding:5px;' +
      'border-radius:999px;cursor:pointer;font-size:16px;line-height:1}' +
      '.mvm-bell-btn:hover{background:var(--surface2,#313244)}' +
      '.mvm-bell-idle{filter:grayscale(1) opacity(.5)}' +
      '.mvm-bell-count{position:absolute;top:-1px;right:-3px;min-width:16px;height:16px;padding:0 4px;box-sizing:border-box;' +
      'border-radius:999px;background:var(--red,#f38ba8);color:#1e1e2e;font-size:10px;font-weight:700;line-height:16px;text-align:center}' +
      '.mvm-notif{position:absolute;top:calc(100% + 8px);right:0;width:min(320px,calc(100vw - 24px));' +
      'background:var(--surface1,#181825);border:1px solid var(--border,#45475a);border-radius:10px;' +
      'box-shadow:0 8px 24px rgba(0,0,0,.35);z-index:1001;display:flex;flex-direction:column;overflow:hidden}' +
      '.mvm-notif[hidden]{display:none}' +
      '.mvm-notif-hdr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 11px;' +
      'border-bottom:1px solid var(--border,#45475a);font-size:12px;font-weight:700;color:var(--fg,#cdd6f4)}' +
      '.mvm-notif-all{background:none;border:none;padding:0;font-family:inherit;font-size:11px;font-weight:600;' +
      'color:var(--accent,#89b4fa);cursor:pointer;white-space:nowrap}' +
      '.mvm-notif-list{max-height:min(60vh,380px);overflow-y:auto;display:flex;flex-direction:column}' +
      '.mvm-notif-item{display:flex;align-items:flex-start;gap:8px;width:100%;padding:9px 11px;background:none;' +
      'border:none;border-bottom:1px solid var(--border,#45475a);text-align:left;font-family:inherit;cursor:pointer}' +
      '.mvm-notif-item:last-child{border-bottom:none}' +
      '.mvm-notif-item:hover{background:var(--surface2,#313244)}' +
      '.mvm-notif-dot{width:7px;height:7px;border-radius:50%;background:transparent;margin-top:5px;flex-shrink:0}' +
      '.mvm-notif-unread .mvm-notif-dot{background:var(--accent,#89b4fa)}' +
      '.mvm-notif-text{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}' +
      '.mvm-notif-title{font-size:12.5px;font-weight:600;color:var(--fg,#cdd6f4);word-break:break-word}' +
      '.mvm-notif-body{font-size:11.5px;color:var(--fg2,#a6adc8);word-break:break-word}' +
      '.mvm-notif-time{font-size:10.5px;color:var(--fg2,#a6adc8);opacity:.8}' +
      /* On a phone the public-app root clips absolute descendants. The bell
       * therefore opens as a viewport panel, not as a child of the narrow
       * header container. */
      '.mvm-act-row{display:flex;align-items:center;gap:9px;padding:9px 11px;border-bottom:1px solid var(--border,#45475a)}' +
      '.mvm-act-row:last-child{border-bottom:none}' +
      '.mvm-act-ico{font-size:20px;width:28px;text-align:center;flex-shrink:0}' +
      '.mvm-act-share{flex-shrink:0;width:32px;height:32px;border-radius:50%;border:1px solid var(--border,#45475a);' +
      'background:var(--surface2,#313244);color:var(--accent,#89b4fa);font-size:15px;font-weight:700;cursor:pointer}' +
      '.mvm-act-share:hover{border-color:var(--accent,#89b4fa)}' +
      '.mvm-act-done{flex-shrink:0;width:32px;text-align:center;color:var(--green,#a6e3a1);font-weight:700}' +
      '.mvm-act-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 11px;' +
      'border-top:1px solid var(--border,#45475a);font-size:10.5px;color:var(--fg2,#a6adc8)}' +
      '.mvm-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:3000;display:flex;gap:12px;align-items:center;' +
      'padding:10px 16px;border-radius:12px;background:var(--surface1,#181825);border:1px solid var(--border,#45475a);' +
      'box-shadow:0 8px 24px rgba(0,0,0,.35);font-family:system-ui,sans-serif;font-size:13px;color:var(--fg,#cdd6f4)}' +
      '.mvm-toast a{color:var(--accent,#89b4fa);font-weight:700;text-decoration:none}' +
      '@media(max-width:600px){.mvm-notif{position:fixed;top:72px;right:12px;left:12px;width:auto;max-width:none;max-height:calc(100dvh - 84px)}.mvm-notif-list{max-height:calc(100dvh - 132px)}}' +
      '@media(max-width:600px){.mvm-live-row{gap:5px;padding:3px 6px;min-height:42px}' +
      '.mvm-live-ico{font-size:15px}.mvm-live-text{gap:5px}.mvm-live-state{font-size:0;gap:0}.mvm-live-time{font-size:11.5px}' +
      '.mvm-live-acts{gap:2px;padding-right:4px}.mvm-live-act{width:38px;height:38px}}' +
      '.mvm-menu{position:absolute;top:calc(100% + 8px);right:0;min-width:200px;background:var(--surface1,#181825);' +
      'border:1px solid var(--border,#45475a);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);' +
      'z-index:1000;display:flex;flex-direction:column;padding:6px}' +
      '.mvm-menu[hidden]{display:none}' +
      '.mvm-menu-hdr{display:flex;align-items:center;gap:9px;padding:8px 8px 10px}' +
      '.mvm-menu-name{font-size:13px;font-weight:700;color:var(--fg,#cdd6f4);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.mvm-menu-item{display:flex;align-items:center;gap:9px;padding:9px 8px;border-radius:7px;font-size:13px;' +
      'color:var(--fg,#cdd6f4);text-decoration:none;background:none;border:none;text-align:left;width:100%;' +
      'font-family:inherit;cursor:pointer}' +
      '.mvm-menu-item:hover{background:var(--surface2,#313244)}' +
      '.mvm-menu-acct .mvm-menu-name{font-weight:500}' +
      '.mvm-menu-logout{color:var(--red,#f38ba8);border-top:1px solid var(--border,#45475a);margin-top:4px;padding-top:11px}' +
      '.mvm-ftr{display:flex;align-items:center;justify-content:center;gap:8px;padding:8px 16px;' +
      'border-top:1px solid var(--border,#45475a);background:var(--surface1,#181825);' +
      'font-family:system-ui,sans-serif;font-size:.72rem;color:var(--fg2,#a6adc8);flex-shrink:0;order:999}' +
      '.mvm-ftr a{color:inherit;text-decoration:none}' +
      '.mvm-ftr a:hover{color:var(--accent,#89b4fa)}' +
      // Small private pages traditionally put icon, title and explanation as
      // direct body children.  The chrome makes body a column, so without this
      // wrapper its first icon div gets mistaken for the app root and expands
      // to fill the page, leaving the text at the bottom.
      '.mvm-public-private{flex:1 1 auto;min-height:0;overflow:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;text-align:center;padding:24px;box-sizing:border-box}';
    document.head.appendChild(s);
  }

  function wrapPrivatePage() {
    var visual = [];
    var kids = Array.prototype.slice.call(document.body.children);
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i];
      if (el.tagName === 'DIV' && (el.classList.contains('icon') || el.classList.contains('msg') || el.classList.contains('sub'))) visual.push(el);
    }
    // Only the deliberately tiny private-page shape is wrapped. Full public
    // applications keep their own DOM structure and root exactly as before.
    if (!visual.length || !visual.some(function (el) { return el.classList.contains('msg'); })) return;
    var wrap = document.createElement('div');
    wrap.className = 'mvm-public-private';
    document.body.insertBefore(wrap, visual[0]);
    visual.forEach(function (el) { wrap.appendChild(el); });
  }

  function findRoot() {
    var kids = document.body.children;
    for (var i = 0; i < kids.length; i++) {
      if (kids[i].tagName === 'DIV') return kids[i];
    }
    return null;
  }

  function reflow() {
    document.body.style.cssText += ';display:flex;flex-direction:column;align-items:stretch;justify-content:flex-start;height:100dvh;width:100%;margin:0;overflow:hidden;box-sizing:border-box';
    wrapPrivatePage();
    var root = findRoot();
    if (root) root.style.cssText += ';flex:1 1 auto;min-height:0;overflow:auto';
  }

  // Just the avatar is always visible (name + logout used to sit right in the
  // header, which is too cramped on phones); everything else — name, credit
  // balance, profile/settings links, logout — moves into a dropdown opened by
  // tapping the avatar. The credit balance also gets a small pill next to the
  // avatar itself, so it's visible without opening the menu.
  var publicNames = {};
  var originalTitle = document.title;

  // ── App switcher ──────────────────────────────────────────────────
  // The header's left side used to be a "Home / App" breadcrumb, so moving
  // from one app to another meant going home, waiting for the grid and then
  // picking. It is now one compact button that opens the same apps the home
  // screen shows — its shelf, its category and its sort order — capped at
  // SWITCHER_LIMIT. Anything further down is a trip home away, as before.
  var SWITCHER_LIMIT = 10;
  var _singleApp = false; // this address serves one app only: nothing to switch to
  var _swApps = null;    // /apps as last fetched, with this account's usage
  var _swPrefs = {};     // the home screen's sort + category

  function homeIsCurrent() { return !APP_ID || APP_ID === 'apphub'; }
  function homeEntry() {
    return { id: 'apphub', icon: '🧩', name: publicNames.apphub || tt('ah_pub_home', 'Home'), public_url: '/pub/apphub/' };
  }
  function appLabel(a) {
    return publicNames[a.id] || (window.mvmOS && window.mvmOS.appName ? window.mvmOS.appName(a) : a.name) || a.id;
  }

  async function fetchApps() {
    try {
      var r = await fetch('/api/pub/apphub/apps', { headers: pubHeaders() });
      if (r.headers.get('X-Mvm-Single-App')) _singleApp = true;
      return r.ok ? await r.json() : [];
    } catch (e) { return []; }
  }

  async function fetchPrefs() {
    if (!localStorage.getItem(TOKEN_KEY)) return {};
    try {
      var r = await fetch('/api/pub/apphub/prefs', { headers: pubHeaders() });
      return r.ok ? await r.json() : {};
    } catch (e) { return {}; }
  }

  // Mirrors renderApps()/_sortApps() in index.html, so the list matches what
  // the home screen shows. A visitor has no shelf and no preferences, and the
  // home screen gives them every app alphabetically — so does this.
  function switcherApps() {
    var all = _swApps || [];
    var apps = localStorage.getItem(TOKEN_KEY) ? all.filter(function (a) { return a.installed; }) : all.slice();
    var cat = _swPrefs.apps_category || 'all';
    if (cat !== 'all' && apps.some(function (a) { return (a.category || 'Utilities') === cat; })) {
      apps = apps.filter(function (a) { return (a.category || 'Utilities') === cat; });
    }
    var mode = _swPrefs.apps_sort || 'alpha';
    apps.sort(function (a, b) {
      if (mode === 'recent') return new Date(b.last_opened_at || 0) - new Date(a.last_opened_at || 0);
      if (mode === 'frequent') return (b.open_count || 0) - (a.open_count || 0);
      return appLabel(a).localeCompare(appLabel(b));
    });
    var list = apps.slice(0, SWITCHER_LIMIT);
    // The app being looked at is always there to show as selected, even when
    // it is off the shelf, in another category or below the limit.
    if (!homeIsCurrent() && !list.some(function (a) { return a.id === APP_ID; })) {
      var self = all.filter(function (a) { return a.id === APP_ID; })[0];
      if (self) list.push(self);
    }
    return list;
  }

  function switcherRow(a, isHome) {
    var sel = isHome ? homeIsCurrent() : a.id === APP_ID;
    return '<a class="mvm-sw-item' + (sel ? ' mvm-sw-sel' : '') + (isHome ? ' mvm-sw-home' : '') + '" href="' + esc(a.public_url) + '" data-id="' + esc(a.id) + '"' + (sel ? ' aria-current="page"' : '') + '>'
      + '<span class="mvm-sw-ico">' + iconHTML(a) + '</span>'
      + '<span class="mvm-sw-name">' + esc(isHome ? a.name : appLabel(a)) + '</span>'
      + (sel ? '<span class="mvm-sw-check">✓</span>' : '')
      + '</a>';
  }

  function renderSwitcherList(list) {
    list.innerHTML = switcherRow(homeEntry(), true) + switcherApps().map(function (a) { return switcherRow(a, false); }).join('');
    list.querySelectorAll('.mvm-sw-item').forEach(function (el) {
      el.addEventListener('click', function (e) {
        var id = el.dataset.id;
        var isCurrent = id === 'apphub' ? homeIsCurrent() : id === APP_ID;
        if (id === 'apphub' && window.MvmApphub && window.MvmApphub.goToTab) {
          e.preventDefault();
          closeSwitcher();
          window.MvmApphub.goToTab('apps');
          return;
        }
        if (isCurrent) { e.preventDefault(); closeSwitcher(); return; }
        // Counted like a tap on the home screen's card, so recent/frequent
        // keep meaning the same thing whichever way an app was opened.
        var token = localStorage.getItem(TOKEN_KEY);
        if (id !== 'apphub' && token) {
          fetch('/api/pub/apphub/apps/' + encodeURIComponent(id) + '/open', {
            method: 'POST', headers: { 'X-Pub-Token': token }, keepalive: true
          }).catch(function () {});
        }
      });
    });
  }

  function switcherOpen() {
    var list = document.querySelector('.mvm-sw-list');
    return !!(list && !list.hidden);
  }

  function closeSwitcher() {
    var list = document.querySelector('.mvm-sw-list');
    if (list) list.hidden = true;
    var btn = document.querySelector('.mvm-sw-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function placeSwitcher(list, btn) {
    var r = btn.getBoundingClientRect();
    var width = Math.min(320, window.innerWidth - 24);
    var top = r.bottom + 8;
    list.style.top = top + 'px';
    list.style.left = Math.max(12, Math.min(r.left, window.innerWidth - width - 12)) + 'px';
    list.style.maxHeight = (window.innerHeight - top - 12) + 'px';
  }

  function openSwitcher(btn) {
    var menu = document.querySelector('.mvm-menu');
    if (menu) menu.hidden = true;
    if (_bellOpen) { _bellOpen = false; renderBell(); }
    closeActivity();
    var list = document.querySelector('.mvm-sw-list');
    if (!list) {
      list = document.createElement('nav');
      list.className = 'mvm-sw-list';
      list.setAttribute('aria-label', tt('ah_pub_switch_app', 'Switch app'));
      document.body.appendChild(list);
    }
    renderSwitcherList(list);
    placeSwitcher(list, btn);
    list.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    // What was fetched with the header is shown at once; the sort or the shelf
    // may have changed since (on Apps Hub's own page without any reload), so
    // it is asked for again and the open list is redrawn when that arrives.
    Promise.all([fetchApps(), fetchPrefs()]).then(function (res) {
      _swApps = res[0];
      _swPrefs = res[1] || {};
      if (switcherOpen()) renderSwitcherList(list);
    });
  }

  function buildHeader(appMeta, user, credits) {
    var hdr = document.createElement('header');
    hdr.className = 'mvm-hdr';

    var crumbs = document.createElement('div');
    crumbs.className = 'mvm-crumbs';
    var recent = _singleApp ? [] : rememberRecent();
    var cached = appMeta ? null : recentList().filter(function (x) { return x.id === APP_ID; })[0];
    var cur = homeIsCurrent() ? homeEntry() : {
      icon: (appMeta && appMeta.icon) || (cached && cached.icon) || '📦',
      icon_image: (appMeta && appMeta.icon_image) || (cached && cached.icon_image),
      name: appMeta ? appLabel(appMeta) : (cached && cached.name) || publicNames[APP_ID] || APP_ID
    };
    var swLabel = esc(tt('ah_pub_switch_app', 'Switch app'));
    crumbs.innerHTML = '<button class="mvm-sw-btn" type="button" aria-haspopup="true" aria-expanded="false" title="' + swLabel + '" aria-label="' + swLabel + '">'
      + '<span class="mvm-sw-ico">' + iconHTML(cur) + '</span>'
      + '<span class="mvm-sw-name">' + esc(cur.name) + '</span>'
      + '<span class="mvm-sw-caret">▼</span></button>';
    if (_singleApp) {
      var swBtn = crumbs.querySelector('.mvm-sw-btn');
      swBtn.removeAttribute('aria-haspopup');
      swBtn.removeAttribute('aria-expanded');
      swBtn.removeAttribute('title');
      swBtn.style.cursor = 'default';
      swBtn.style.pointerEvents = 'none';
      swBtn.querySelector('.mvm-sw-caret').style.display = 'none';
    } else crumbs.querySelector('.mvm-sw-btn').onclick = function (e) {
      e.stopPropagation();
      if (switcherOpen()) closeSwitcher(); else openSwitcher(this);
    };
    if (!_singleApp) {
      // Only the icon of the current app: the name is in the tooltip, and the room
      // goes to quick links to the apps used just before this one.
      var swBtn0 = crumbs.querySelector('.mvm-sw-btn');
      swBtn0.classList.add('mvm-sw-icononly');
      swBtn0.title = cur.name;
      swBtn0.setAttribute('aria-label', cur.name);
      recent.forEach(function (a) {
        var label = a.name;
        var pill = document.createElement('a');
        pill.className = 'mvm-sw-pill';
        pill.href = '/pub/' + encodeURIComponent(a.id) + '/';
        pill.title = label;
        pill.setAttribute('aria-label', label);
        pill.innerHTML = iconHTML(a);
        pill.addEventListener('click', function () {
          // Counted like a tap on the home screen's card.
          var token = localStorage.getItem(TOKEN_KEY);
          if (token) fetch('/api/pub/apphub/apps/' + encodeURIComponent(a.id) + '/open', {
            method: 'POST', headers: { 'X-Pub-Token': token }, keepalive: true
          }).catch(function () {});
        });
        crumbs.appendChild(pill);
      });
    }
    hdr.appendChild(crumbs);

    var spacer = document.createElement('div');
    spacer.style.flex = '1';
    hdr.appendChild(spacer);

    if (user) {
      hdr.appendChild(buildActivity());
      hdr.appendChild(buildBell());

      var creditsUnit = tt('ah_pub_credits_unit', 'credits');
      var creditsText = credits != null ? (credits + ' ' + creditsUnit) : creditsUnit;
      // Credits are a premium feature of the installation. Where it has no
      // licence they are left out altogether — no pill, no menu item, no lock
      // and no mention of premium. Nobody reading a public page can activate
      // anything on this machine, so a hint would only be noise.
      var hasCredits = !!(user && user.credits);

      var otherAccounts = loadAccounts().filter(function (a) { return a.id !== user.id; });

      var box = document.createElement('div');
      box.className = 'mvm-user';
      box.innerHTML =
        '<button class="mvm-avatar-btn" type="button" aria-haspopup="true" aria-expanded="false">'
          + renderAvatar(user, 28)
          + (hasCredits && credits ? '<span class="mvm-credits-pill">🪙 ' + esc(credits) + '</span>' : '')
        + '</button>'
        + '<div class="mvm-menu" hidden>'
          + '<div class="mvm-menu-hdr">' + renderAvatar(user, 32) + '<span class="mvm-menu-name">' + esc(user.display_name) + '</span></div>'
          + otherAccounts.map(function (a) {
              return '<button class="mvm-menu-item mvm-menu-acct" type="button" data-acct="' + esc(a.id) + '">'
                + renderAvatar(a, 22) + '<span class="mvm-menu-name">' + esc(a.display_name || a.username) + '</span></button>';
            }).join('')
          + '<button class="mvm-menu-item mvm-menu-add" type="button">＋ ' + esc(tt('ah_pub_add_account', 'Sign in to another profile')) + '</button>'
          + '<a class="mvm-menu-item" href="/pub/apphub/?tab=device-login" data-tab="device-login">🔑 ' + esc(tt('ah_device_menu', 'Sign in on another device')) + '</a>'
          + (hasCredits ? '<a class="mvm-menu-item" href="/pub/apphub/?tab=credits" data-tab="credits">🪙 ' + esc(creditsText) + '</a>' : '')
          + '<a class="mvm-menu-item" href="/pub/apphub/?tab=profile" data-tab="profile">👤 ' + esc(tt('ah_pub_tab_profile', 'Profile')) + '</a>'
          + '<a class="mvm-menu-item" href="/pub/apphub/?tab=favourites" data-tab="favourites">⭐ ' + esc(tt('ah_pub_tab_favourites', 'Favorites')) + '</a>'
          + '<a class="mvm-menu-item" href="/pub/apphub/?tab=settings" data-tab="settings">⚙️ ' + esc(tt('ah_pub_tab_settings', 'Settings')) + '</a>'
          + (user.invitations ? '<a class="mvm-menu-item" href="/pub/apphub/?tab=invitations" data-tab="invitations">✉ ' + esc(tt('ah_invitations_title', 'Invitations')) + '</a>' : '')
          + '<button class="mvm-menu-item mvm-menu-logout" type="button">↪ ' + esc(tt('ah_logout', 'Logout')) + '</button>'
        + '</div>';

      var menuBtn = box.querySelector('.mvm-avatar-btn');
      var menu = box.querySelector('.mvm-menu');
      menuBtn.onclick = function (e) {
        e.stopPropagation();
        closeSwitcher();
        closeActivity();
        if (_bellOpen) { _bellOpen = false; renderBell(); }
        var willOpen = menu.hidden;
        menu.hidden = !willOpen;
        menuBtn.setAttribute('aria-expanded', String(willOpen));
      };

      // On apphub's own page, switch tabs in place through its SPA router
      // (window.MvmApphub, exposed by index.html) instead of a full reload —
      // real navigation only makes sense when coming from a different app,
      // and window.MvmApphub simply won't exist there, so the <a href> below
      // falls through to a normal page load in that case.
      box.querySelectorAll('.mvm-menu-item[data-tab]').forEach(function (el) {
        el.addEventListener('click', function (e) {
          if (!(window.MvmApphub && window.MvmApphub.goToTab)) return;
          e.preventDefault();
          menu.hidden = true;
          window.MvmApphub.goToTab(el.dataset.tab);
        });
      });

      box.querySelectorAll('.mvm-menu-acct').forEach(function (el) {
        el.onclick = function () { switchAccount(el.dataset.acct); };
      });
      box.querySelector('.mvm-menu-add').onclick = function () {
        location.href = '/pub/apphub/?add=1';
      };

      box.querySelector('.mvm-menu-logout').onclick = async function () {
        var token = localStorage.getItem(TOKEN_KEY);
        try {
          await fetch('/api/pub/apphub/logout', { method: 'POST', headers: { 'X-Pub-Token': token || '' } });
        } catch (e) {}
        // Another profile still signed in here takes over instead of the
        // browser going back to the login page.
        var rest = loadAccounts().filter(function (a) { return a.id !== user.id && a.token !== token; });
        if (rest.length) {
          saveAccounts(rest);
          setActiveToken(rest[0].token);
          location.href = '/pub/apphub/';
          return;
        }
        localStorage.clear();
        location.href = '/pub/apphub/';
      };
      hdr.appendChild(box);
    }
    return hdr;
  }

  // Registered once at script load (not per header rebuild, since refresh()
  // replaces the header element every time) — closes the menu on outside
  // click or Escape, whichever header instance is currently in the DOM.
  document.addEventListener('click', function (e) {
    var menu = document.querySelector('.mvm-menu');
    var box = document.querySelector('.mvm-user');
    if (menu && !menu.hidden && box && !box.contains(e.target)) {
      menu.hidden = true;
      var btn = box.querySelector('.mvm-avatar-btn');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    }
    var bell = document.querySelector('.mvm-bell:not(.mvm-act)');
    if (_bellOpen && bell && !bell.contains(e.target)) { _bellOpen = false; renderBell(); }
    var act = document.querySelector('.mvm-act');
    if (_actOpen && act && !act.contains(e.target)) closeActivity();
    var list = document.querySelector('.mvm-sw-list');
    if (switcherOpen() && list && !list.contains(e.target)) closeSwitcher();
  });
  window.addEventListener('resize', closeSwitcher);
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var menu = document.querySelector('.mvm-menu');
    if (menu) menu.hidden = true;
    if (_bellOpen) { _bellOpen = false; renderBell(); }
    closeActivity();
    closeSwitcher();
  });

  function buildFooter() {
    var ftr = document.createElement('footer');
    ftr.className = 'mvm-ftr';
    ftr.innerHTML = '<span>mvmOS</span><span>·</span><a href="https://github.com/mvmrik/mvmOS" target="_blank" rel="noopener">GitHub</a>';
    return ftr;
  }

  async function fetchUser() {
    var token = localStorage.getItem(TOKEN_KEY);
    if (!token) return null;
    try {
      var r = await fetch('/api/pub/apphub/me', { headers: { 'X-Pub-Token': token } });
      if (!r.ok) return null;
      var me = await r.json();
      // The profile and the token it was fetched with are known to belong
      // together only here; the header can be drawn again from an older
      // answer after the token has already changed.
      rememberAccount(me, token);
      return me;
    } catch (e) { return null; }
  }

  async function fetchCredits() {
    var token = localStorage.getItem(TOKEN_KEY);
    if (!token) return null;
    try {
      var r = await fetch('/api/pub/apphub/credits', { headers: { 'X-Pub-Token': token } });
      if (!r.ok) return null;
      var d = await r.json();
      return typeof d.balance === 'number' ? d.balance : null;
    } catch (e) { return null; }
  }

  // One /apps request serves both the current app's name and icon and the
  // switcher's list, which is why it carries the token: only then does it say
  // which apps are on this account's shelf and when each was last opened.
  async function fetchAppMeta() {
    var res = await Promise.all([fetchApps(), fetchPrefs()]);
    _swApps = res[0];
    _swPrefs = res[1] || {};
    if (homeIsCurrent()) return null;
    for (var i = 0; i < _swApps.length; i++) if (_swApps[i].id === APP_ID) return _swApps[i];
    return null;
  }

  // What refresh() last fetched, so a rebuild caused purely by a language change
  // re-renders the header from it instead of repeating the three requests.
  var _lastResults = null;

  // Each entry carries its icon and name, so the very first header render (before
  // the app list arrives) already draws the final icons and nothing shifts later.
  var RECENT_KEY = 'mvm_recent_apps';
  var RECENT_SHOWN = 3;
  function entryOf(a) {
    return { id: a.id, icon: a.icon || '', icon_image: a.icon_image || a.iconImage || '', name: appLabel(a) };
  }
  function recentList() {
    var list = [];
    try { list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(list)) return [];
    return list.filter(function (x) { return x && typeof x === 'object' && typeof x.id === 'string'; });
  }
  function rememberRecent() {
    var list = recentList();
    var known = _swApps ? (_swApps.filter(function (x) { return x.id === APP_ID; })[0] || null) : null;
    if (!homeIsCurrent() && APP_ID) {
      var self = known ? entryOf(known) : (list.filter(function (x) { return x.id === APP_ID; })[0] || null);
      if (self) {
        list = [self].concat(list.filter(function (x) { return x.id !== APP_ID; })).slice(0, 12);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch (e) {}
      }
    }
    var out = [];
    list.forEach(function (e) {
      if (e.id === APP_ID || out.length >= RECENT_SHOWN) return;
      if (_swApps) {
        var a = _swApps.filter(function (x) { return x.id === e.id && x.installed; })[0];
        if (!a) return;
        e = entryOf(a);
      }
      out.push(e);
    });
    return out;
  }

  function renderHeader() {
    var r = _lastResults || [null, null, null];
    var hdr = buildHeader(r[0], r[1], r[2]);
    var existingHdr = document.querySelector('.mvm-hdr');
    closeSwitcher();
    if (existingHdr) existingHdr.replaceWith(hdr);
    else document.body.prepend(hdr);
    return hdr;
  }

  async function refresh() {
    renderHeader();   // placeholder, or the previous header while this reloads

    var base = await Promise.all([fetchAppMeta(), fetchUser(),
      fetch('/api/pub/apphub/branding').then(function(r) { return r.ok ? r.json() : {}; }).catch(function() { return {}; })]);
    publicNames = base[2].names || {};
    document.title = publicNames[APP_ID] || originalTitle;
    // The balance is only worth asking for where the installation has the
    // feature at all — /me says so, and without it the endpoint does not exist.
    var credits = base[1] && base[1].credits ? await fetchCredits() : null;
    _lastResults = [base[0], base[1], credits];
    renderHeader();

    var user = _lastResults[1];
    if (user) {
      applyTheme(user.theme, user.font_size);
      applyLanguage(user.language);
      refreshNotifications();
      refreshLive();
    } else {
      _live = [];
      renderLive();
    }
  }

  async function init() {
    if (document.querySelector('.mvm-hdr')) return; // already mounted
    ensureStyle();
    reflow();
    document.body.appendChild(buildFooter());
    await refresh();
    // A public page is often left open for a long time on a phone, so the
    // bell has to notice something arriving without a reload. One request a
    // minute, and only while the tab is actually being looked at — a
    // backgrounded tab polling forever is what drains a phone battery.
    setInterval(function () {
      if (!document.hidden) refreshNotifications();
    }, 60000);
    setInterval(function () {
      if (!document.hidden) refreshLive();
    }, 30000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { refreshNotifications(); refreshLive(); }
    });
  }

  window.MvmLayout = {
    refresh: refresh, applyTheme: applyTheme, applyLanguage: applyLanguage,
    // Apps that create a notification themselves (or act on one) can pull the
    // bell up to date instead of waiting for the next poll.
    refreshNotifications: refreshNotifications,
    refreshLive: refreshLive,
    THEMES: THEMES, FONT_SCALE: FONT_SCALE
  };

  // The header is often built (via refresh() above) before /i18n/i18n.js has
  // finished loading the actual language file, so that first buildHeader()
  // call renders with tt()'s hardcoded fallback text. i18n.js fires
  // 'i18n-loaded' once window.t is actually ready; rebuild the header then so
  // "Home" etc. pick up the real translation without needing a language
  // switch to trigger it. This re-renders from the cached fetch rather than
  // calling refresh(), which would repeat /me and /credits on every page load.
  window.addEventListener('i18n-loaded', function () {
    if (document.querySelector('.mvm-hdr')) { renderHeader(); renderLive(); }
  });

  if (document.body) init();
  else document.addEventListener('DOMContentLoaded', init);
})();
