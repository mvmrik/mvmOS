// mvmOS Plugin API
var mvmOS = (() => {
  const _apps = {};

  // An accent can be dark blue in a dark theme or pale blue in another one.
  // Derive its foreground from the actual color, independently of wallpaper.
  // Colours are resolved by the style engine, never by reading canvas pixels:
  // some browsers randomise or block canvas readback, which made every accent
  // look black and its text white.
  const _themeProbe = document.createElement('span');
  _themeProbe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
  function _resolveRgb(value) {
    value = (value || '').trim();
    if (!value) return null;
    _themeProbe.style.color = '';
    _themeProbe.style.color = value;
    if (!_themeProbe.style.color) return null;
    document.documentElement.appendChild(_themeProbe);
    const text = getComputedStyle(_themeProbe).color;
    _themeProbe.remove();
    const m = text.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/)
      || text.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/);
    if (!m) return null;
    const k = text.startsWith('color(') ? 255 : 1;
    let alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return [m[1] * k, m[2] * k, m[3] * k, alpha];
  }
  function _syncAccentInk() {
    const root = document.documentElement;
    const colors = getComputedStyle(root);
    const accent = _resolveRgb(colors.getPropertyValue('--accent'));
    if (!accent) return;
    const surface = _resolveRgb(colors.getPropertyValue('--surface')) || [255, 255, 255, 1];
    const linear = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
    // The same foreground is used while hovering. Prefer the colour whose
    // weakest contrast across both backgrounds is strongest.
    const hover = _resolveRgb(colors.getPropertyValue('--accent-hover')) || accent;
    const luminances = [accent, hover].map(color => {
      const rgb = color.slice(0, 3).map((v, i) => v * color[3] + surface[i] * (1 - color[3]));
      return linear(rgb[0]) * .2126 + linear(rgb[1]) * .7152 + linear(rgb[2]) * .0722;
    });
    const darkContrast = Math.min(...luminances.map(l => (l + .05) / .05));
    const lightContrast = Math.min(...luminances.map(l => 1.05 / (l + .05)));
    const ink = darkContrast > lightContrast ? '#000000' : '#ffffff';
    if (root.style.getPropertyValue('--on-accent') !== ink) root.style.setProperty('--on-accent', ink);
  }
  _syncAccentInk();
  const _themeContrastObserver = new MutationObserver(_syncAccentInk);
  _themeContrastObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
  _themeContrastObserver.observe(document.head, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href', 'media'] });
  document.addEventListener('load', e => { if (e.target instanceof HTMLLinkElement) _syncAccentInk(); }, true);

  // System actions (Linux users, packages, services, installing apps, core
  // update...) need root. For a sudo user the server answers 403
  // admin_required; then the password is asked once and the same request is
  // repeated with the administrator key, which stays valid for 15 minutes
  // without use, like sudo. Root never gets this answer, so nothing changes
  // for root, and no app has to know about it.
  let _adminKey = null;
  let _adminAsk = null;
  const _fetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const saved = input instanceof Request ? input.clone() : null;
    let res = await _fetch(input, init);
    // Administrator credentials belong only to this installation.
    const url = new URL(saved ? saved.url : input, location.href);
    if (url.origin !== location.origin) return res;
    for (let attempt = 0; attempt < 2 && res.status === 403; attempt++) {
      const detail = await res.clone().json().then(j => j?.detail).catch(() => null);
      if (detail !== 'admin_required') break;
      if (attempt > 0 || !_adminKey) {
        _adminKey = null;
        _adminAsk ||= mvmOS.requireRoot().finally(() => { _adminAsk = null; });
        if (!await _adminAsk || !_adminKey) break;
      }
      const base = saved ? saved.clone() : input;
      const headers = new Headers(init?.headers || saved?.headers);
      headers.set('X-Admin-Key', _adminKey);
      res = await _fetch(base, { ...init, headers });
    }
    // A backend that finds a program missing answers 424 with the ids of what it needs. The installation window
    // opens and, once everything is installed, the same request is made again.
    if (res.status === 424) {
      const detail = await res.clone().json().then(j => j?.detail).catch(() => null);
      if (detail && detail.code === 'missing_dependency' && window.mvmOS?.deps && await window.mvmOS.deps.ask(detail.deps)) {
        const base = saved ? saved.clone() : input;
        const headers = new Headers(init?.headers || saved?.headers);
        if (_adminKey) headers.set('X-Admin-Key', _adminKey);
        res = await _fetch(base, { ...init, headers });
      }
    }
    return res;
  };

  // Opens an app once the programs it needs are on the system. An app that needs none starts at once; for one
  // that does, the server is asked first and a window offers to install what is missing.
  async function _launchApp(id, app) {
    const meta = _pluginsCache.find(p => p.id === id);
    if (meta?.needs_deps && window.mvmOS?.deps) {
      if (!await window.mvmOS.deps.ensureApp(id, app.name || meta.name)) return false;
    }
    _trackOpen(id);
    app.launch();
    return true;
  }

  // Tracks an app open server-side, then refreshes the Start Menu's
  // Recent/Most-used lists so they reflect it immediately (no page reload needed).
  function _trackOpen(id) {
    fetch(`/api/plugins/${id}/open`, { method: 'POST' })
      .then(() => _renderQuickAccess())
      .catch(() => {});
  }

  // Single source of truth for built-in system apps (id, name, icon, launch).
  // Names/icons/categories are also seeded server-side (backend/db.py SYSTEM_APPS)
  // so they participate in Start Menu recent/most-used tracking; this list only
  // needs to add the `launch` binding, which must live in JS.
  function _SYSTEM_APP_DEFS() {
    return [
      { id: 'terminal',         name: t('app_terminal'),  icon: '🖥️', category: 'Developer Tools', system: true, launch: () => Terminal.openWindow() },
      { id: 'filemanager',      name: t('app_filemanager'), icon: '🗂️', category: 'Utilities', system: true, launch: () => FileManager.openWindow() },
      { id: 'msc',              name: t('app_msc'),       icon: '🛠️', category: 'Creative', system: true, launch: () => Sites.openWindow() },
      { id: 'appstore',         name: t('app_appstore'),  icon: '📦', category: 'System & Administration', system: true, launch: () => AppStore.openWindow() },
      { id: 'startup-manager',  name: t('start_startup'), icon: '🚀', category: 'System & Administration', system: true, launch: () => StartupManager.openWindow() },
      { id: 'apphub',           name: t('app_apphub'),    icon: '🧩', category: 'Communication', system: true, launch: () => AppHub.openWindow() },
      { id: 'settings',         name: t('app_settings'),  icon: '⚙️', category: 'System & Administration', system: true, launch: () => Settings.openWindow() },
      { id: 'notifications',   name: t('app_notifications'), icon: '🔔', category: 'Communication', system: true, launch: () => Notifications.openWindow() },
      { id: 'clipboard',        name: t('app_clipboard'), icon: '📋', category: 'Utilities', system: true, launch: () => ClipboardApp.openWindow() },
      { id: 'automations',      name: t('app_automations'), icon: '⚡', category: 'Utilities', system: true, launch: () => AutomationsApp.openWindow() },
      { id: 'app-builder',      name: t('app_builder'), icon: '🧱', iconImage: '/icons/app-builder.svg', category: 'Developer Tools', system: true, launch: () => AppBuilder.openWindow() },
      { id: 'forum',            name: t('app_forum'), icon: '💬', category: 'Communication', system: true, launch: () => ForumApp.openWindow() },
      { id: 'cron-manager',     name: t('app_cron_manager'), icon: '⏰', category: 'System & Administration', system: true, launch: () => CronManager.openWindow() },
    ];
  }

  // ── Storage (namespaced localStorage) ────────────────────────────────────
  function _makeStorage(ns) {
    const prefix = `mvmos_app_${ns}_`;
    return {
      get(key)        { try { return JSON.parse(localStorage.getItem(prefix + key)); } catch { return null; } },
      set(key, value) { localStorage.setItem(prefix + key, JSON.stringify(value)); },
      remove(key)     { localStorage.removeItem(prefix + key); },
    };
  }
  // global fallback (shared, avoid using in new apps)
  const storage = _makeStorage('_global');

  // ── Flyout panel (two-level: categories → apps) ───────────────────────────
  let _flyout = null;

  function _closeFlyout() {
    if (_flyout) { _flyout.remove(); _flyout = null; document.getElementById('start-menu').style.visibility = ''; }
    document.querySelector('.start-submenu-inline')?.remove();
  }

  function _openFlyout(anchorEl) {
    _closeFlyout();
    if (window.innerWidth < 768) {
      // on mobile: cover the start menu exactly
      const startMenu = document.getElementById('start-menu');
      const r = startMenu.getBoundingClientRect();
      startMenu.style.visibility = 'hidden';
      _flyout = document.createElement('div');
      _flyout.className = 'start-submenu-inline';
      _flyout.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);display:flex;flex-direction:column;z-index:9600;overflow-y:auto;box-shadow:var(--shadow)`;
      document.body.appendChild(_flyout);
    } else {
      const rect = anchorEl.getBoundingClientRect();
      _flyout = document.createElement('div');
      _flyout.className = 'start-submenu open';
      _flyout.style.left   = rect.right + 4 + 'px';
      _flyout.style.bottom = window.innerHeight - rect.bottom + 'px';
      _flyout.style.maxHeight = rect.bottom - 8 + 'px';
      document.body.appendChild(_flyout);
    }
    _renderCategories();
  }

  function _renderCategories() {
    if (!_flyout) return;
    _flyout.innerHTML = '';
    if (window.innerWidth < 768) {
      const back = document.createElement('div');
      back.className = 'start-submenu-item start-submenu-back';
      back.innerHTML = t('back');
      back.addEventListener('click', e => { e.stopPropagation(); _closeFlyout(); });
      _flyout.appendChild(back);
      const sep = document.createElement('div');
      sep.style.cssText = 'height:1px;background:var(--border);margin:2px 0';
      _flyout.appendChild(sep);
    }
    const cats = {};
    Object.values(_apps).filter(app => app.id !== 'settings').forEach(app => {
      const cat = app.category || 'Utilities';
      if (!cats[cat]) cats[cat] = [];
      cats[cat].push(app);
    });
    const catName = cat => window.mvmOS.categoryName(cat);
    Object.keys(cats).sort((a, b) => catName(a).localeCompare(catName(b))).forEach(cat => {
      const el = document.createElement('div');
      el.className = 'start-submenu-item';
      el.innerHTML = `<span class="emoji">📂</span>${catName(cat)}<span class="start-menu-item-arrow">›</span>`;
      el.addEventListener('click', e => { e.stopPropagation(); _renderApps(cats[cat], catName(cat)); });
      _flyout.appendChild(el);
    });
  }

  function _renderApps(apps, catName) {
    if (!_flyout) return;
    _flyout.innerHTML = '';
    const back = document.createElement('div');
    back.className = 'start-submenu-item start-submenu-back';
    back.innerHTML = `<span class="emoji">‹</span>${catName}`;
    back.addEventListener('click', e => { e.stopPropagation(); _renderCategories(); });
    _flyout.appendChild(back);
    const sep = document.createElement('div');
    sep.style.cssText = 'height:1px;background:var(--border);margin:2px 0';
    _flyout.appendChild(sep);
    apps.forEach(app => {
      const el = document.createElement('div');
      el.className = 'start-submenu-item';
      el.innerHTML = `<span class="emoji">${_iconHTML(app)}</span>${app.name}`;
      el.addEventListener('click', e => {
        e.stopPropagation();
        _closeFlyout();
        document.getElementById('start-menu').classList.remove('open');
        _trackOpen(app.id);
        app.launch();
      });
      el.addEventListener('contextmenu', e => {
        e.preventDefault();
        e.stopPropagation();
        _showCtxMenu(e.clientX, e.clientY, app);
      });
      _flyout.appendChild(el);
    });
  }

  // ── Start menu quick access ───────────────────────────────────────────────
  let _quickAccessEl = null;

  async function _renderQuickAccess() {
    const startMenu = document.getElementById('start-menu');
    if (!startMenu) return;
    const prefs = (await Settings.loadStartMenuPrefs?.()) || Settings.defaultStartMenuPrefs?.() || { order: ['recent','frequent','custom'], recent: 0, frequent: 0, custom: [] };
    Settings.applyStartMenuOpacity?.(prefs.opacity ?? 80);

    // fetch recent/frequent from API if needed
    let recentApps = [], frequentApps = [];
    const needsApi = (prefs.recent > 0 || prefs.frequent > 0);
    if (needsApi) {
      try {
        const res = await fetch('/api/plugins');
        const data = await res.json();
        const plugins = (data.plugins || data || []).filter(p => _apps[p.id] && p.id !== 'settings');
        // The rows only order the apps; what is shown is the registered app,
        // whose name is in the desktop language (the row has the English one).
        recentApps = [...plugins].filter(p => p.last_opened_at).sort((a, b) => b.last_opened_at - a.last_opened_at).slice(0, prefs.recent).map(p => _apps[p.id]);
        frequentApps = [...plugins].sort((a, b) => (b.open_count || 0) - (a.open_count || 0)).slice(0, prefs.frequent).map(p => _apps[p.id]);
      } catch (_) {}
    }

    // build items per block
    function _blockItems(blockId) {
      if (blockId === 'recent') return recentApps;
      if (blockId === 'frequent') return frequentApps;
      return prefs.custom.map(id => _apps[id]).filter(app => app && app.id !== 'settings');
    }

    // check if anything to show
    const hasAny = prefs.order.some(b => _blockItems(b).length > 0);

    // remove old
    _quickAccessEl?.remove();
    _quickAccessEl = null;

    if (!hasAny) return;

    _quickAccessEl = document.createElement('div');
    _quickAccessEl.id = 'start-quick-access';

    const BLOCK_LABELS = { recent: t('start_recent'), frequent: t('start_frequent'), custom: t('start_quick_access') };
    const _seen = new Set();

    prefs.order.forEach(blockId => {
      let items = _blockItems(blockId);
      if (prefs[blockId + '_dedup']) items = items.filter(a => !_seen.has(a.id));
      items.forEach(a => _seen.add(a.id));
      if (!items.length) return;
      const block = document.createElement('div');
      block.style.cssText = 'margin-bottom:2px';
      const label = document.createElement('div');
      label.style.cssText = 'font-size:.67rem;font-weight:700;color:var(--text-dim);text-transform:uppercase;letter-spacing:.07em;padding:6px 14px 2px';
      label.textContent = BLOCK_LABELS[blockId];
      block.appendChild(label);
      items.forEach(app => {
        const el = document.createElement('div');
        el.className = 'start-menu-item';
        el.innerHTML = `<span class="emoji">${_iconHTML(app)}</span>${app.name}`;
        el.addEventListener('click', () => {
          startMenu.classList.remove('open');
          _closeFlyout();
          const appDef = _apps[app.id];
          if (appDef) { _trackOpen(app.id); appDef.launch(); }
        });
        block.appendChild(el);
      });
      _quickAccessEl.appendChild(block);
    });

    // insert before Applications button (which sits before anchor)
    const appsBtn = startMenu.querySelector('#start-apps-btn');
    const anchor = startMenu.querySelector('#start-menu-apps-anchor');
    const ref = appsBtn || anchor;
    ref.parentNode.insertBefore(_quickAccessEl, ref);

    // separator between quick access and Applications
    if (!startMenu.querySelector('#start-quick-sep')) {
      const sep = document.createElement('div');
      sep.className = 'start-menu-sep';
      sep.id = 'start-quick-sep';
      ref.parentNode.insertBefore(sep, ref);
    }
  }

  window.addEventListener('startmenu-changed', () => _renderQuickAccess());

  // ── Start menu "Apps" entry ───────────────────────────────────────────────
  let _appsMenuItem = null;

  function _ensureAppsMenuItem() {
    const startMenu = document.getElementById('start-menu');
    if (!startMenu || _appsMenuItem) return;
    const sep = document.createElement('div');
    sep.className = 'start-menu-sep start-menu-apps-sep';
    _appsMenuItem = document.createElement('div');
    _appsMenuItem.className = 'start-menu-item';
    _appsMenuItem.id = 'start-apps-btn';
    _appsMenuItem.innerHTML = `<span class="emoji">⚡</span> ${t('start_applications')} <span class="start-menu-item-arrow">›</span>`;
    const anchor = startMenu.querySelector('#start-menu-apps-anchor');
    anchor.parentNode.insertBefore(sep, anchor);
    anchor.parentNode.insertBefore(_appsMenuItem, anchor);
    _appsMenuItem.addEventListener('click', e => {
      e.stopPropagation();
      if (_flyout) { _closeFlyout(); } else { _openFlyout(_appsMenuItem); }
    });
  }

  function _removeAppsMenuItem() {
    _appsMenuItem?.remove();
    document.querySelector('.start-menu-apps-sep')?.remove();
    _appsMenuItem = null;
  }

  // ── Plugin registration ───────────────────────────────────────────────────
  function registerApp(def) {
    if (!def.id || !def.launch) { console.warn('mvmOS.registerApp: missing id or launch'); return; }
    def.storage = _makeStorage(def.id);
    if (def.requires_apphub) {
      const _launch = def.launch;
      def.launch = (...args) => {
        if (typeof AppHub !== 'undefined') AppHub.requireLogin(() => _launch(...args));
        else _launch(...args);
      };
      // openFile(path) is how FileAssoc hands the app a file (see
      // fileassoc.js); it needs the same login as launching the app.
      if (typeof def.openFile === 'function') {
        const _openFile = def.openFile;
        def.openFile = (...args) => {
          if (typeof AppHub !== 'undefined') AppHub.requireLogin(() => _openFile(...args));
          else _openFile(...args);
        };
      }
    }
    // A Store app's own name may be English only; the manifest's name_i18n
    // gives it in every language and wins wherever it exists.
    const meta = _pluginsCache.find(p => p.id === def.id);
    if (meta?.name_i18n) { def.name_i18n = meta.name_i18n; def.name = window.mvmOS.appName(def); }
    if (!def.category && meta?.category) def.category = meta.category;
    // The app's own picture icon, if its manifest declares one ("icon_image").
    if (meta?.icon_image && !def.iconImage) def.iconImage = meta.icon_image;
    _apps[def.id] = def;
    _ensureAppsMenuItem();
  }

  function _removeFromStartMenu(id) {
    delete _apps[id];
    _closeFlyout();
  }

  // ── Widget registration & taskbar ─────────────────────────────────────────
  const _widgets = {};
  let _editMode = false;

  function registerWidget(def) {
    if (!def.id || !def.init) { console.warn('mvmOS.registerWidget: missing id or init'); return; }
    _widgets[def.id] = def;
    if (def.type === 'taskbar') _mountTaskbarWidget(def);
    else if (def.type === 'desktop') _mountDesktopWidget(def);
  }

  // ── App surfaces (widget, live wallpaper and screensaver offered by an installed app) ───
  // An app's main.js calls mvmOS.registerSurface(appId, {widget, wallpaper, screensaver}).
  //   widget:    {sizes?, defaultSize?, aspect?, mount(container, {mode:'widget', size}) -> {destroy()}}
  //   wallpaper: {mount(container, {mode:'wallpaper', reducedMotion}) -> {destroy(), pause?(), resume?()}}
  //   screensaver: {mount(container, {mode:'screensaver', reducedMotion}) -> {destroy()}}  (full screen, never takes input)
  // Core owns where it goes and when it is mounted; the app only draws into the container.
  // A desktop widget placed from an app is stored as a row `app.<appId>` in the widgets table.
  const _surfaces = {};
  const _appWidgetRows = new Set();
  const APP_WIDGET = 'app.';

  function registerSurface(appId, def) {
    if (!appId || !def || (!def.widget && !def.wallpaper && !def.screensaver)) { console.warn('mvmOS.registerSurface: missing app id or surface'); return; }
    _surfaces[appId] = def;
    _syncAppWidgets();
    window.dispatchEvent(new CustomEvent('surfaces-changed', { detail: { appId } }));
  }

  function _openApp(id) { const a = _apps[id]; if (a) _launchApp(id, a); }

  function _surfaceApp(appId) {
    const meta = _apps[appId] || {};
    const stored = _pluginsCache.find(p => p.id === appId) || {};
    return { name: meta.name || stored.name || appId, icon: meta.icon || stored.icon || '🔲' };
  }

  function _appWidgetDef(appId) {
    const surface = _surfaces[appId].widget;
    const info = _surfaceApp(appId);
    return {
      id: APP_WIDGET + appId,
      name: info.name,
      icon: info.icon,
      type: 'desktop',
      appId,
      defaultX: 20,
      defaultY: 80,
      sizes: surface.sizes || ['s', 'm', 'l'],
      defaultSize: surface.defaultSize || 'm',
      init(body, size) {
        const seq = (body._surfaceSeq = (body._surfaceSeq || 0) + 1);
        body._surface?.destroy?.();
        body._surface = null;
        const width = WIDGET_SIZE_WIDTHS[size] || WIDGET_SIZE_WIDTHS.m;
        body.style.cssText = `position:relative;overflow:hidden;width:${width}px;height:${Math.round(width / (surface.aspect || 1))}px;border-radius:var(--radius);background:var(--surface);color:var(--text)`;
        Promise.resolve(surface.mount(body, { mode: 'widget', size })).then(handle => {
          if (seq !== body._surfaceSeq || !body.isConnected) handle?.destroy?.();
          else body._surface = handle;
        }).catch(e => console.error('mvmOS: app widget', appId, e));
      },
    };
  }

  function _syncAppWidgets() {
    for (const id of _appWidgetRows) {
      const appId = id.slice(APP_WIDGET.length);
      if (_surfaces[appId]?.widget && !_widgets[id]) registerWidget(_appWidgetDef(appId));
    }
  }

  async function addAppWidget(appId) {
    if (!_surfaces[appId]?.widget) return false;
    const res = await fetch('/api/widgets/app', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_id: appId }),
    });
    if (!res.ok) return false;
    _appWidgetRows.add(APP_WIDGET + appId);
    _syncAppWidgets();
    return true;
  }

  async function removeAppWidget(appId) {
    const id = APP_WIDGET + appId;
    const res = await fetch(`/api/widgets/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) return false;
    _removeWidget(id);
    return true;
  }

  function _getTaskbarWidgetsEl() {
    let el = document.getElementById('taskbar-widgets');
    if (!el) {
      el = document.createElement('div');
      el.id = 'taskbar-widgets';
      el.style.cssText = 'display:flex;align-items:center;height:100%';
      const notifBtn = document.getElementById('notif-btn');
      const right = document.getElementById('taskbar-right');
      if (notifBtn) notifBtn.parentNode.insertBefore(el, notifBtn);
      else if (right) right.prepend(el);
      else document.getElementById('taskbar')?.appendChild(el);
    }
    return el;
  }

  function _mountTaskbarWidget(def) {
    if (def.type !== 'taskbar') return;
    const bar = _getTaskbarWidgetsEl();
    if (bar.querySelector(`[data-widget-id="${def.id}"]`)) return;
    const wrap = document.createElement('div');
    wrap.dataset.widgetId = def.id;
    wrap.style.cssText = 'display:flex;align-items:center;height:100%;position:relative';
    bar.appendChild(wrap);
    def.init(wrap);
    _applyEditMode(wrap);
    _attachWidgetContextMenu(wrap, def);
    if (window.innerWidth < 768) _updateMobileTaskbarWidgets();
  }

  function _updateMobileTaskbarWidgets() {
    if (window.innerWidth >= 768) return;
    const bar = document.getElementById('taskbar-widgets');
    if (!bar) return;
    // hide all widgets — they show in clock popup on mobile
    bar.querySelectorAll('[data-widget-id]').forEach(w => { w.style.display = 'none'; });
  }

  function _toggleMobileWidgetPopup(bar, wraps) {
    let popup = document.getElementById('mobile-widget-popup');
    if (popup) {
      wraps.forEach(w => { w.style.display = 'none'; bar.appendChild(w); });
      popup.remove();
      return;
    }
    popup = document.createElement('div');
    popup.id = 'mobile-widget-popup';
    popup.style.cssText = 'position:fixed;bottom:52px;right:4px;background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:8px 12px;display:flex;flex-direction:column;gap:0;z-index:10000;min-width:200px;max-width:90vw;box-shadow:0 -4px 16px rgba(0,0,0,.4)';
    wraps.forEach(w => {
      w.style.display = 'flex';
      w.style.padding = '6px 0';
      w.style.borderBottom = '1px solid var(--border)';
      w.style.minHeight = '40px';
      popup.appendChild(w);
    });
    document.body.appendChild(popup);
    setTimeout(() => document.addEventListener('click', e => {
      if (!popup.contains(e.target)) {
        wraps.forEach(w => { w.style.display = 'none'; bar.appendChild(w); });
        popup.remove();
      }
    }, { once: true }), 50);
  }

  function _applyEditMode(wrap) {
    wrap.style.cursor = _editMode ? 'grab' : 'default';
    if (_editMode) {
      wrap.style.outline = '1px dashed var(--border)';
    } else {
      wrap.style.outline = '';
    }
  }

  function _setEditMode(on) {
    _editMode = on;
    const bar = document.getElementById('taskbar-widgets');
    if (!bar) return;
    bar.querySelectorAll('[data-widget-id]').forEach(wrap => _applyEditMode(wrap));
    if (on) _enableDragSort(bar);
  }

  function _enableDragSort(bar) {
    let dragging = null;
    bar.querySelectorAll('[data-widget-id]').forEach(wrap => {
      wrap.draggable = true;
      wrap.addEventListener('dragstart', e => { dragging = wrap; wrap.style.opacity = '.4'; });
      wrap.addEventListener('dragend', e => {
        wrap.style.opacity = '';
        dragging = null;
        // save order
        const order = [...bar.querySelectorAll('[data-widget-id]')].map(w => w.dataset.widgetId);
        fetch('/api/widgets/reorder', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ order }) });
      });
      wrap.addEventListener('dragover', e => {
        e.preventDefault();
        if (dragging && dragging !== wrap) {
          const r = wrap.getBoundingClientRect();
          const mid = r.left + r.width / 2;
          if (e.clientX < mid) bar.insertBefore(dragging, wrap);
          else bar.insertBefore(dragging, wrap.nextSibling);
        }
      });
    });
  }

  const WIDGET_SIZES = { s: 's', m: 'm', l: 'l' };
  const WIDGET_SIZE_WIDTHS = { s: 180, m: 240, l: 340 };

  function _getWidgetSize(id, def) {
    return def._savedSize || localStorage.getItem(`widget-size-${id}`) || def.defaultSize || 'm';
  }
  function _setWidgetSize(id, size) {
    localStorage.setItem(`widget-size-${id}`, size);
    // update cached value on def so _getWidgetSize returns it immediately
    const def = _widgets[id];
    if (def) def._savedSize = size;
    fetch(`/api/widgets/${id}/size`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ size }),
    }).catch(() => {});
  }

  // ── Desktop widgets ───────────────────────────────────────────────────────
  async function _mountDesktopWidget(def) {
    const desktop = document.getElementById('desktop');
    if (!desktop || desktop.querySelector(`[data-desktop-widget="${def.id}"]`)) return;

    // fetch saved position from API
    let x = def.defaultX ?? 20, y = def.defaultY ?? 20;
    try {
      const res = await fetch('/api/widgets');
      const list = await res.json();
      const saved = list.find(w => w.id === def.id);
      if (saved?.desktop_x != null) { x = saved.desktop_x; y = saved.desktop_y; }
      if (saved?.size) def._savedSize = saved.size;
    } catch(_) {}

    const wrap = document.createElement('div');
    wrap.dataset.desktopWidget = def.id;
    wrap.style.cssText = `position:absolute;left:${x}px;top:${y}px;z-index:10;user-select:none;border-radius:var(--radius);overflow:visible;`;
    desktop.appendChild(wrap);

    // hover titlebar
    const titlebar = document.createElement('div');
    titlebar.className = 'widget-titlebar';
    titlebar.innerHTML = `<span class="widget-title">${def.icon || ''} ${def.name || def.id}</span><button class="widget-close-btn window-btn close">✕</button>`;
    wrap.appendChild(titlebar);
    // A widget that belongs to an app opens it from the name in the header.
    let moved = false;
    if (def.appId) {
      const title = titlebar.querySelector('.widget-title');
      title.classList.add('widget-title-link');
      title.addEventListener('click', e => {
        if (moved) return;
        e.stopPropagation();
        _openApp(def.appId);
      });
    }

    // body for widget content
    const body = document.createElement('div');
    body.className = 'widget-body';
    wrap.appendChild(body);

    // init with size if widget supports it
    const sizes = def.sizes;
    function _applySize(size) {
      if (!sizes) return;
      body.innerHTML = '';
      def.init(body, size);
    }
    if (sizes) {
      const sz = _getWidgetSize(def.id, def);
      _applySize(sz);
    } else {
      def.init(body);
    }

    _attachWidgetContextMenu(wrap, def, sizes ? () => {
      const sz = _getWidgetSize(def.id, def);
      _applySize(sz);
    } : null);

    // close button
    titlebar.querySelector('.widget-close-btn').addEventListener('click', e => {
      e.stopPropagation();
      fetch(`/api/widgets/${def.id}/position`, { method: 'DELETE' }).catch(() => {});
      fetch(`/api/widgets/${def.id}`, { method: 'DELETE' }).catch(() => {});
      wrap.remove();
      _removeWidget(def.id);
    });

    // drag to move — only from titlebar
    let dragging = false, ox = 0, oy = 0, saveTimer = null;
    titlebar.addEventListener('mousedown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      dragging = true;
      moved = false;
      ox = e.clientX - wrap.offsetLeft;
      oy = e.clientY - wrap.offsetTop;
      wrap.style.zIndex = 50;
      e.preventDefault();
    });
    document.addEventListener('mousemove', e => {
      if (!dragging) return;
      moved = true;
      const nx = Math.max(0, Math.min(e.clientX - ox, window.innerWidth - wrap.offsetWidth));
      const ny = Math.max(0, Math.min(e.clientY - oy, window.innerHeight - wrap.offsetHeight - 40));
      wrap.style.left = nx + 'px';
      wrap.style.top  = ny + 'px';
    });
    document.addEventListener('mouseup', e => {
      if (!dragging) return;
      dragging = false;
      wrap.style.zIndex = 10;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        fetch(`/api/widgets/${def.id}/position`, {
          method: 'POST',
          headers: {'Content-Type':'application/json'},
          body: JSON.stringify({ x: wrap.offsetLeft, y: wrap.offsetTop }),
        });
      }, 500);
    });
  }

  // ── Shared resource poller ────────────────────────────────────────────────
  const _resourceListeners = [];
  let _lastResources = null;

  async function _pollResources() {
    try {
      const [rRes, hRes] = await Promise.all([
        fetch('/api/system/resources'),
        fetch('/api/system/hardware'),
      ]);
      const r = await rRes.json();
      const h = await hRes.json();
      _lastResources = { ...r, ...h };
      _resourceListeners.forEach(fn => { try { fn(_lastResources); } catch(_) {} });
    } catch(_) {}
  }

    let _resourceInterval = null;
  function _startResourcePoller() {
    _pollResources();
    const sec = Math.max(1, parseInt(window._vosSettings?.widget_refresh) || 3);
    _resourceInterval = setInterval(_pollResources, sec * 1000);
  }

  window.addEventListener('settings-changed', async e => {
    const sec = Math.max(1, parseInt(e.detail?.widget_refresh) || 3);
    if (_resourceInterval) { clearInterval(_resourceInterval); _resourceInterval = setInterval(_pollResources, sec * 1000); }
    // update closeToTray for open trayable windows
    const appId = e.detail?.app;
    if (appId && _apps[appId]?.trayable) {
      try {
        const db = mvmOS.db(appId);
        const rows = await db.query("SELECT value FROM cfg WHERE key='close_to_tray'");
        const val = rows.length ? JSON.parse(rows[0].value) : false;
        Desktop.setWindowCloseToTray(appId, val);
      } catch (_) {}
    }
  });

  function onResources(fn) {
    _resourceListeners.push(fn);
    if (_lastResources) fn(_lastResources);
  }

  function _removeWidget(id) {
    const body = document.querySelector(`[data-desktop-widget="${id}"] .widget-body`);
    if (body) { body._surfaceSeq = (body._surfaceSeq || 0) + 1; body._surface?.destroy?.(); }
    _appWidgetRows.delete(id);
    window.dispatchEvent(new CustomEvent('surfaces-changed', { detail: { appId: id.startsWith(APP_WIDGET) ? id.slice(APP_WIDGET.length) : null } }));
    delete _widgets[id];
    document.querySelector(`[data-widget-id="${id}"]`)?.remove();
    document.querySelector(`[data-desktop-widget="${id}"]`)?.remove();
  }

  function widgetSetting(id, key, defaultVal = null) {
    const stored = storage.get(`widget_${id}_${key}`);
    return stored !== null ? stored : defaultVal;
  }

  function _showWidgetContextMenu(e, def, onSizeChange) {
    e.preventDefault();
    e.stopPropagation();
    document.querySelector('.widget-ctx-menu')?.remove();

    const t = k => (window._i18n?.[k] || k);
    const menu = document.createElement('div');
    menu.className = 'widget-ctx-menu ctx-menu';
    menu.style.cssText = `position:fixed;left:${e.clientX}px;top:${e.clientY}px;z-index:99999`;

    const items = [];
    // Settings — only if widget has settings defined
    if (def.settings?.length) {
      items.push({ label: t('wstore_ctx_settings'), action: () => {
        AppStore.openWindow({ section: 'widget-settings', widgetId: def.id });
      }});
    }
    // Size submenu — only if widget declares sizes
    if (def.sizes?.length && onSizeChange) {
      const SIZE_LABELS = { s: `S — ${WIDGET_SIZE_WIDTHS.s}px`, m: `M — ${WIDGET_SIZE_WIDTHS.m}px`, l: `L — ${WIDGET_SIZE_WIDTHS.l}px` };
      def.sizes.forEach(sz => {
        const cur = _getWidgetSize(def.id, def);
        items.push({ label: (cur === sz ? '✓ ' : '   ') + SIZE_LABELS[sz], action: () => {
          _setWidgetSize(def.id, sz);
          onSizeChange();
        }});
      });
    }
    if (def.appId) {
      if (items.length) items.push(null);
      items.push({ label: t('wstore_ctx_open_app'), action: () => _openApp(def.appId) });
    }
    // Custom developer items
    if (Array.isArray(def.contextMenu)) {
      if (items.length && def.contextMenu.length) items.push(null); // separator
      def.contextMenu.forEach(item => items.push(item));
    }
    // Remove
    if (items.length) items.push(null);
    items.push({ label: t('wstore_ctx_remove'), action: () => {
      fetch(`/api/widgets/${def.id}/position`, { method: 'DELETE' }).catch(() => {});
      _removeWidget(def.id);
      fetch(`/api/widgets/${def.id}`, { method: 'DELETE' }).catch(() => {});
    }});

    items.forEach(item => {
      if (!item) {
        const sep = document.createElement('div');
        sep.className = 'ctx-sep';
        menu.appendChild(sep);
      } else {
        const btn = document.createElement('div');
        btn.className = 'ctx-item';
        btn.textContent = item.label;
        btn.addEventListener('click', () => { menu.remove(); item.action(); });
        menu.appendChild(btn);
      }
    });

    document.body.appendChild(menu);

    // reposition if off-screen
    const r = menu.getBoundingClientRect();
    if (r.right > window.innerWidth) menu.style.left = (window.innerWidth - r.width - 4) + 'px';
    if (r.bottom > window.innerHeight) menu.style.top = (window.innerHeight - r.height - 4) + 'px';

    setTimeout(() => document.addEventListener('click', () => menu.remove(), { once: true }), 50);
  }

  function _attachWidgetContextMenu(wrap, def, onSizeChange) {
    wrap.addEventListener('contextmenu', e => _showWidgetContextMenu(e, def, onSizeChange));

    // long press for touch devices
    if (navigator.maxTouchPoints > 0) {
      let _lpTimer = null, _lpFired = false;
      wrap.addEventListener('touchstart', e => {
        _lpFired = false;
        _lpTimer = setTimeout(() => {
          _lpFired = true;
          _showWidgetContextMenu({ preventDefault() {}, stopPropagation() {}, clientX: e.touches[0].clientX, clientY: e.touches[0].clientY }, def, onSizeChange);
        }, 500);
      }, { passive: true });
      wrap.addEventListener('touchend', () => clearTimeout(_lpTimer));
      wrap.addEventListener('touchmove', () => clearTimeout(_lpTimer));
    }
  }

  async function _loadWidget(id) {
    try {
      const base = `/widgets/${id}`;
      let entry = 'main.js', css = null;
      try {
        const mf = await fetch(`${base}/manifest.json?_=${Date.now()}`);
        if (mf.ok) { const j = await mf.json(); entry = j.entry || 'main.js'; css = j.css || null; }
      } catch (_) {}
      if (css && !document.getElementById(`widget-css-${id}`)) {
        const link = document.createElement('link');
        link.rel = 'stylesheet'; link.id = `widget-css-${id}`;
        link.href = `${base}/${css}?_=${Date.now()}`;
        document.head.appendChild(link);
      }
      const res = await fetch(`${base}/${entry}?_=${Date.now()}`);
      if (!res.ok) {
        _pushNotif(`Widget needs reinstall: ${id}`, t('wstore_no_installed'), null, null);
        return;
      }
      const code = await res.text();
      await (window.mvmOS?.i18nReady || Promise.resolve());
      (new Function(code))();
    } catch (e) { console.error('mvmOS: failed to load widget', id, e); }
  }

  async function _loadAllWidgets() {
    try {
      const res = await fetch('/api/widgets');
      const widgets = await res.json();
      for (const w of widgets) {
        if (w.id.startsWith(APP_WIDGET)) _appWidgetRows.add(w.id);
        else await _loadWidget(w.id);
      }
      _syncAppWidgets();
    } catch (e) { console.error('mvmOS: failed to load widgets', e); }
  }

  // ── Plugin loader (from /apps/{id}/main.js file) ──────────────────────────
  async function _loadPlugin(id) {
    if (_projectNoApp.has(id)) return;
    try {
      const base = `/apps/${id}`;
      // manifest.json sits beside public/, not inside it, so it has no URL of
      // its own — /api/plugins carries entry/css and is already loaded here.
      const meta = _pluginsCache.find(p => p.id === id) || {};
      const entry = meta.entry || 'main.js';
      const css = meta.css || null;
      const res = await fetch(`${base}/${entry}?_=${Date.now()}`);
      if (!res.ok) {
        if (_projectIds.has(id)) return;
        _pushNotif(
          `App needs reinstall: ${id}`,
          'The app files are missing. Please reinstall it from the App Store.',
          () => AppStore.openWindow('store-1'),
          'Open App Store'
        );
        return;
      }
      if (css && !document.getElementById(`app-css-${id}`)) {
        const link = document.createElement('link');
        link.id = `app-css-${id}`;
        link.rel = 'stylesheet';
        link.href = `${base}/${css}?_=${Date.now()}`;
        document.head.appendChild(link);
      }
      const code = await res.text();
      await (window.mvmOS?.i18nReady || Promise.resolve());
      (new Function(code))();
    } catch (e) { console.error('mvmOS: failed to load plugin', id, e); }
  }

  let _projectIds = new Set();
  let _projectNoApp = new Set();
  let _pluginsCache = [];

  // Finds apps for the Start menu and the Terminal's quick prompt. An app is
  // matched by the name shown in the current language, by the name the server
  // stores for it (the original, English one: "Terminal" while the desktop says
  // "Терминал") and by its id, so the same word finds it in either language.
  // Case and accents are ignored.
  const _fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function _searchApps(query) {
    const q = _fold(String(query || '').trim());
    if (!q) return [];
    return Object.values(_apps).filter(app => {
      if (!app || !app.id) return false;
      const stored = _pluginsCache.find(p => p.id === app.id)?.name;
      return [app.name, stored, app.name_i18n?.en, app.id].some(x => _fold(x).includes(q));
    });
  }

  async function _refreshPlugins() {
    const res = await fetch('/api/plugins');
    if (!res.ok) throw new Error('plugins_unavailable');
    _pluginsCache = await res.json();
    return _pluginsCache;
  }

  async function _loadAllPlugins() {
    try {
      const pres = await fetch('/api/projects');
      if (pres.ok) {
        const ps = await pres.json();
        _projectIds = new Set(ps.map(p => p.id));
        _projectNoApp = new Set(ps.filter(p => !p.has_app).map(p => p.id));
      }
    } catch (_) {}
    try {
      const plugins = await _refreshPlugins();
      for (const plugin of plugins) {
        // system apps (terminal, filemanager, ...) live inline in _SYSTEM_APP_DEFS()
        // and have no apps/<id>/main.js file — loading them here would always 404
        // and falsely trigger the "needs reinstall" notification.
        if (plugin.is_system) continue;
        await _loadPlugin(plugin.id);
      }
      // re-render desktop icons now that all apps are registered
      document.dispatchEvent(new CustomEvent('mvmos-plugins-loaded'));
    } catch (e) { console.error('mvmOS: failed to load plugins', e); }
  }

  // ── Notifications ─────────────────────────────────────────────────────────
  // Persisted server-side (backend/notifications.py) so the Notifications
  // system app can show full history/read state; this bell panel is just a
  // recent-activity view on top of the same data.
  let _notifs = [];

  // In-memory only: lets mvmOS.notify(title, body, action, actionLabel) keep
  // working exactly like before the backend-persisted rewrite. A JS closure
  // can't be stored in SQLite, so callback-based notifications only run
  // their action within the session that created them (same lifetime as the
  // old fully in-memory notification system); across a reload the row is
  // still there (title/body/read state persist) but clicking it does nothing.
  const _notifCallbacks = new Map(); // id -> { fn, label }

  function _hasNotifAction(id, actionApp, link) {
    return _notifCallbacks.has(id) || !!link || (!!actionApp && actionApp !== '_callback');
  }

  function _runNotifAction(id, actionApp, link) {
    const cb = _notifCallbacks.get(id);
    if (cb) { cb.fn(); return; }
    // A `link` is the public-page form of an action (see notify() in
    // backend/notifications.py) — the app itself may well not be openable as
    // a desktop window, so honour it before falling back to action_app.
    if (link) { window.open(link, '_blank', 'noopener'); return; }
    if (!actionApp || actionApp === '_callback') return;
    if (actionApp === 'appstore') { AppStore.openWindow('store-1'); return; }
    if (actionApp === 'updates') { UpdateManager.openWindow(); return; }
    if (actionApp.startsWith('settings:')) { Settings.openWindow(actionApp.slice('settings:'.length)); return; }
    const app = _apps[actionApp];
    if (app) { _launchApp(actionApp, app); }
    else { _loadPlugin(actionApp).then(() => { if (_apps[actionApp]) _launchApp(actionApp, _apps[actionApp]); }); }
  }

  // An app's icon as HTML: its own picture where it has one, otherwise the
  // emoji. `app` is anything with icon (emoji) and iconImage / icon_image.
  function _iconHTML(app, fallback = '📦') {
    const img = app && (app.iconImage || app.icon_image);
    if (img && (/^\/apps\/[A-Za-z0-9_-]+\//.test(img) || /^\/icons\/[A-Za-z0-9_-]+\.svg$/.test(img))) {
      return `<img class="ico-img" src="${_escHtml(img)}" alt="" draggable="false">`;
    }
    return _escHtml((app && app.icon) || fallback);
  }

  function _escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // A notification carries its text twice over. `title`/`body` are finished
  // sentences — the only sane form for genuinely free text. But the sender
  // and the reader are different people who may be using different languages,
  // and a notification is read long after it was written, so an app that
  // knows what its notification says sends a translation key and its
  // variables instead (see backend/notifications.py::notify). Resolve it here,
  // at render time, in whatever language the reader is on right now; the
  // stored sentence stays as the fallback.
  function _notifText(n) {
    let vars = {};
    if (n.vars) { try { vars = JSON.parse(n.vars) || {}; } catch (_) {} }
    const one = (key, fallback) => {
      const table = window._i18n || {};
      if (!key || !table[key]) return fallback || '';
      return String(table[key]).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : ''));
    };
    return { title: one(n.title_key, n.title), body: one(n.body_key, n.body) };
  }

  // A store app's strings live in its own i18n.js, which only loads when the
  // app is launched (§11) — so a notification from an app the user has never
  // opened would show its fallback sentence for ever. Pull the table in on
  // its own, once per app, and only when a key is actually missing.
  const _notifI18nLoaded = new Set();
  function _ensureNotifI18n(rows) {
    const table = window._i18n || {};
    (rows || []).forEach(n => {
      const id = n.action_app;
      const missing = (n.title_key && !table[n.title_key]) || (n.body_key && !table[n.body_key]);
      if (!missing || !id || !/^[a-z0-9][a-z0-9_-]*$/.test(id) || _notifI18nLoaded.has(id)) return;
      _notifI18nLoaded.add(id);
      const s = document.createElement('script');
      s.src = window.asset(`/apps/${encodeURIComponent(id)}/i18n.js`);
      s.onload = () => _renderNotifPanel();
      s.onerror = () => {};
      document.head.appendChild(s);
    });
  }

  // A browser session can carry an Apps Hub identity (e.g. a Chat login)
  // alongside the mvmOS OS session — two separate account systems. Send both
  // to the backend so notifications addressed to either identity are found;
  // see backend/notifications.py's _identities().
  // X-Mvm-Surface says this is the desktop, which is both identities at once
  // and sees everything addressed to either. It cannot be inferred server-side
  // from the session cookie: a public page opened in this same browser sends
  // that cookie too, and would then be handed the OS account's system notices.
  function _pubHeaders(extra) {
    const token = localStorage.getItem('apphub_token');
    return Object.assign({ 'X-Mvm-Surface': 'desktop' },
                         token ? { 'X-Pub-Token': token } : {}, extra || {});
  }

  async function _loadNotifs() {
    try {
      const res = await fetch('/api/notifications', { headers: _pubHeaders() });
      if (!res.ok) return;
      _notifs = await res.json();
      _ensureNotifI18n(_notifs);
      _renderNotifPanel();
    } catch (_) {}
  }

  // Polls for notifications created by someone/something else (e.g. another
  // user's chat message) while this session is already open — _pushNotif's
  // toast only fires for the tab that itself made the POST, so without this
  // a "push" notification from another source would silently sit unread
  // until the next reload or bell click.
  async function _pollNotifs() {
    try {
      const res = await fetch('/api/notifications', { headers: _pubHeaders() });
      if (!res.ok) return;
      const rows = await res.json();
      const knownIds = new Set(_notifs.map(n => n.id));
      const arrived = rows.filter(n => !knownIds.has(n.id) && n.kind === 'push' && !n.is_read);
      _notifs = rows;
      _ensureNotifI18n(rows);
      _renderNotifPanel();
      arrived.forEach(n => {
        const text = _notifText(n);
        _showToast(text.title, text.body, n.id, n.action_app, n.link);
      });
    } catch (_) {}
  }

  function _renderNotifPanel() {
    const panel = document.getElementById('notif-panel');
    const badge = document.getElementById('notif-badge');
    if (!panel) return;
    // The bell is an unread inbox, not a history feed — once something is
    // read it disappears from here (it still exists in the DB and in the
    // full Notifications app, which shows everything regardless of state).
    const recent = _notifs.filter(n => !n.is_read).slice(0, 20);
    panel.innerHTML = `
      <div class="notif-header">
        ${t('notif_title')}
        <span class="notif-clear" id="notif-clear-all">${t('notif_clear_all')}</span>
      </div>
      ${recent.length === 0
        ? `<div class="notif-empty">${t('notif_empty')}</div>`
        : recent.map(n => {
          // Escaped, not interpolated raw: a notification's text can come
          // from another person entirely (someone's name, the note they
          // typed), and that must never be able to write markup into the
          // reader's desktop.
          const text = _notifText(n);
          return `
          <div class="notif-item${n.is_read ? '' : ' notif-unread'}" data-id="${n.id}">
            <div class="notif-item-title">${_escHtml(text.title)}${n.kind === 'push' ? `<span class="notif-type-badge">${t('notif_push_badge')}</span>` : ''}</div>
            <div class="notif-item-body">${_escHtml(text.body)}</div>
            ${_hasNotifAction(n.id, n.action_app, n.link) ? `<span class="notif-item-action" data-notif-action="${n.id}">${_escHtml(_notifCallbacks.get(n.id)?.label || t('notif_open'))}</span>` : ''}
          </div>`;
        }).join('')}
      <div class="notif-footer" id="notif-view-all">${t('notif_view_all')}</div>
    `;
    panel.querySelector('#notif-clear-all')?.addEventListener('click', async () => {
      // This deletes the notifications outright (same destructive action as
      // "Delete all" in the full Notifications app), so it needs the same
      // confirmation — otherwise a stray click wipes history with no warning.
      const ok = await confirm(t('notif_delete_all_confirm'));
      if (!ok) return;
      await fetch('/api/notifications', { method: 'DELETE', headers: _pubHeaders() });
      _notifs = [];
      _renderNotifPanel();
    });
    panel.querySelector('#notif-view-all')?.addEventListener('click', () => {
      panel.classList.remove('open');
      Notifications.openWindow();
    });
    // Opening a notification reads it: the whole row is clickable, and runs
    // its action too when it has one.
    panel.querySelectorAll('.notif-item').forEach(el => {
      el.style.cursor = 'pointer';
      el.addEventListener('click', async () => {
        const id = parseInt(el.dataset.id);
        const n = _notifs.find(x => x.id === id);
        if (!n) return;
        if (!n.is_read) {
          await fetch(`/api/notifications/${id}/read`, { method: 'POST', headers: _pubHeaders() });
          n.is_read = 1;
        }
        if (_hasNotifAction(n.id, n.action_app, n.link)) {
          panel.classList.remove('open');
          _runNotifAction(n.id, n.action_app, n.link);
        }
        _renderNotifPanel();
      });
    });
    panel.querySelectorAll('[data-notif-action]').forEach(el => {
      el.addEventListener('click', async e => {
        e.stopPropagation();
        const id = parseInt(el.dataset.notifAction);
        const n = _notifs.find(x => x.id === id);
        if (!n) return;
        await fetch(`/api/notifications/${id}/read`, { method: 'POST', headers: _pubHeaders() });
        n.is_read = 1;
        panel.classList.remove('open');
        _runNotifAction(n.id, n.action_app, n.link);
        _renderNotifPanel();
      });
    });
    const count = _notifs.filter(n => !n.is_read).length;
    badge.textContent = count;
    badge.style.display = count ? 'flex' : 'none';
    const icon = document.getElementById('notif-icon');
    if (icon) icon.style.filter = count ? '' : 'grayscale(1) opacity(.45)';
    const baseTitle = window._effectiveUser && window._hostname
      ? `mvmOS — ${window._effectiveUser}@${window._hostname}`
      : 'mvmOS';
    document.title = count ? `(${count}) ${baseTitle}` : baseTitle;
  }

  async function _pushNotif(title, body, actionApp, kind, source, ref) {
    kind = kind || 'persistent';
    source = source || 'system';
    // A one-off event with no `ref` (e.g. a plugin's mvmOS.notify()) dedupes
    // by title text on the client so a burst of identical calls doesn't spam
    // — same as before. A `ref` means the caller is reporting an ongoing
    // condition (e.g. "N updates available") whose title can shift between
    // polls (the count changes); the backend upserts that in place by
    // (source, ref) regardless of read state, so no client-side pre-check is
    // needed or correct here (read state must not gate it — see backend).
    if (!ref && _notifs.some(n => n.title === title && !n.is_read)) return null;
    try {
      const res = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body: body || '', kind, source, action_app: actionApp || null, ref: ref || null }),
      });
      if (!res.ok) return null;
      const row = await res.json();
      const existingIdx = _notifs.findIndex(n => n.id === row.id);
      if (existingIdx !== -1) _notifs.splice(existingIdx, 1);
      _notifs.unshift(row);
      _renderNotifPanel();
      // Only toast for a genuinely new/changed row, not a no-op upsert that
      // returned an already-read row untouched.
      if (kind === 'push' && (existingIdx === -1 || !row.is_read)) _showToast(title, body, row.id, actionApp);
      return row;
    } catch (_) { return null; }
  }

  // public notify for plugins — always persistent, matches pre-existing
  // behavior (title, body, and an optional callback + label run on click).
  async function notify(title, body, action, actionLabel) {
    const row = await _pushNotif(title, body, action ? '_callback' : null, 'persistent', 'app');
    if (row && action) _notifCallbacks.set(row.id, { fn: action, label: actionLabel });
  }

  // Lets an app clear its own unread notifications for the current user when
  // they view the underlying content directly (e.g. opening a chat thread),
  // instead of making them go through the bell icon. `source`/`ref` must
  // match what the notification (or backend.notifications.create_notification)
  // was created with.
  async function markNotifsRead(source, ref) {
    try {
      await fetch('/api/notifications/read-by-ref', {
        method: 'POST',
        headers: _pubHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ source, ref: String(ref) }),
      });
      await _loadNotifs();
    } catch (_) {}
  }

  // ── Push toasts (auto-dismissing, separate from the persistent bell panel) ──
  let _toastContainer = null;
  let _pushDurationSec = 5;
  let _pushPosition = 'top-right';

  function _ensureToastContainer() {
    if (_toastContainer) return _toastContainer;
    _toastContainer = document.createElement('div');
    _toastContainer.id = 'toast-container';
    document.body.appendChild(_toastContainer);
    _applyToastPosition();
    return _toastContainer;
  }

  function _applyToastPosition() {
    if (!_toastContainer) return;
    _toastContainer.className = `toast-pos-${_pushPosition}`;
  }

  async function _loadPushDuration() {
    try {
      const rows = await _makeDb('notifications').query("SELECT key, value FROM cfg WHERE key IN ('push_duration','push_position')");
      rows.forEach(r => {
        if (r.key === 'push_duration') _pushDurationSec = Number(JSON.parse(r.value)) || 5;
        if (r.key === 'push_position') _pushPosition = JSON.parse(r.value) || 'top-right';
      });
      _applyToastPosition();
    } catch (_) {}
  }
  window.addEventListener('settings-changed', e => { if (e.detail?.app === 'notifications') _loadPushDuration(); });

  function _showToast(title, body, id, actionApp, link) {
    const container = _ensureToastContainer();
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.innerHTML = `<div class="toast-title">${_escHtml(title)}</div>${body ? `<div class="toast-body">${_escHtml(body)}</div>` : ''}`;
    const remove = () => { el.classList.add('toast-out'); setTimeout(() => el.remove(), 200); };
    el.addEventListener('click', () => { _runNotifAction(id, actionApp, link); remove(); });
    container.appendChild(el);
    setTimeout(remove, _pushDurationSec * 1000);
  }

  async function _checkOsUpdate() {
    try {
      const res = await fetch('/api/system/check-update');
      if (!res.ok) return;
      const d = await res.json();
      if (!d.up_to_date) {
        // The news that explains a new version is asked for when the version
        // is first noticed. If it is shown, it stands in for the notification;
        // if it is closed unread, the notification comes with the next check.
        let covered = false;
        try {
          if (localStorage.getItem('mvmos_news_os') !== String(d.remote)) {
            localStorage.setItem('mvmos_news_os', String(d.remote));
            const shown = await (window.NewsFeed?.checkNow?.() || []);
            covered = shown.some(i => i.core);
          }
        } catch (_) {}
        if (covered) return;
        _pushNotif(
          'mvmOS update available',
          t('os_update_body', { behind: d.commits_behind, s: d.commits_behind !== 1 ? 's' : '', local: d.local, remote: d.remote }),
          'settings:about', 'persistent', 'system', 'os-update'
        );
      }
    } catch (_) {}
  }

  let _updatesCheckVersion = 0;
  async function _checkUpdates() {
    const version = ++_updatesCheckVersion;
    try {
      const res = await fetch('/api/updates');
      if (!res.ok) return;
      const updates = await res.json();
      if (version !== _updatesCheckVersion) return;
      if (!updates.length) {
        await markNotifsRead('system', 'app-updates');
        return;
      }
      const count = updates.length;
      // The news that explains an update is asked for when the update is
      // first noticed — only a change in WHAT is waiting does that, not the
      // same pending updates five minutes later. If the news is shown, it
      // stands in for the notification; if it is closed unread, the
      // notification comes with the next check. One or the other, never both.
      const signature = updates.map(u => `${u.type}:${u.id}@${u.new_version}`).sort().join('|');
      let known = [];
      try { known = JSON.parse(localStorage.getItem('mvmos_news_updates') || '[]'); } catch (_) {}
      const fresh = updates.some(u => !known.includes(`${u.type}:${u.id}@${u.new_version}`));
      if (fresh) {
        try { localStorage.setItem('mvmos_news_updates', JSON.stringify(signature.split('|'))); } catch (_) {}
        const shown = await (window.NewsFeed?.checkNow?.() || []);
        if (version !== _updatesCheckVersion) return;
        const waiting = new Set(updates.filter(u => u.type === 'app').map(u => u.id));
        if (shown.some(i => i.changed.some(id => waiting.has(id)))) return;
      }
      _pushNotif(
        t('updates_available', { n: count, s: count !== 1 ? 's' : '' }),
        t('updates_body'),
        'updates', 'persistent', 'system', 'app-updates'
      );
    } catch (_) {}
  }

  // ── Init ──────────────────────────────────────────────────────────────────
  document.addEventListener('click', e => {
    if (!e.target.closest('.start-submenu') && !e.target.closest('#start-apps-btn')) _closeFlyout();
  });

  let _initialized = false;
  function _init() {
    // A second startup signal used to register the bell handler twice. One
    // click then opened the panel and immediately closed it again.
    if (_initialized) return;
    _initialized = true;
    // register built-in apps so desktop icons can find their icons
    _SYSTEM_APP_DEFS().forEach(def => { _apps[def.id] = def; });

    const btn   = document.getElementById('notif-btn');
    const panel = document.getElementById('notif-panel');
    if (btn && panel) {
      _renderNotifPanel();
      _loadNotifs();
      _loadPushDuration();
      setInterval(_pollNotifs, 10000);
      // Merely opening the panel to glance at it does not mark anything
      // read — only clicking an individual notification (or "Mark all read"
      // in the full Notifications app) does. Otherwise the badge/highlight
      // would vanish the instant you looked, before you could act on it.
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const open = !panel.classList.contains('open');
        panel.classList.toggle('open', open);
        btn.setAttribute('aria-expanded', String(open));
      });
      document.addEventListener('click', e => {
        if (!e.target.closest('#notif-btn') && !e.target.closest('#notif-panel')) {
          panel.classList.remove('open');
          btn.setAttribute('aria-expanded', 'false');
        }
      });
    }
    setTimeout(() => { _checkUpdates(); setInterval(_checkUpdates, 5 * 60 * 1000); }, 10000);
    setTimeout(() => { _checkOsUpdate(); setInterval(_checkOsUpdate, 30 * 60 * 1000); }, 15000);
    _ensureAppsMenuItem();
    _loadAllWidgets().then(() => _splashProgress(80));
    _startResourcePoller();
    Wallpaper.apply();
    document.addEventListener('mvmos-plugins-loaded', () => {
      _renderQuickAccess();
      _splashProgress(100);
      setTimeout(_splashHide, 300);
    });
  }

  function _splashProgress(pct) {
    const bar = document.getElementById('splash-progress');
    if (bar) bar.style.width = pct + '%';
  }
  function _splashHide() {
    const el = document.getElementById('splash');
    if (!el) return;
    el.classList.add('hide');
    document.body.classList.remove('splashing');
    setTimeout(() => el.remove(), 450);
  }

  // The names of the built-in apps are translated when they are registered. If
  // the table arrives later (or the language is changed) they would keep the
  // earlier wording, so they are translated again on every language load.
  window.addEventListener('i18n-loaded', () => {
    _SYSTEM_APP_DEFS().forEach(def => { if (_apps[def.id]) _apps[def.id].name = def.name; });
    Object.values(_apps).forEach(app => { if (app.name_i18n) app.name = window.mvmOS.appName(app); });
  });

  document.addEventListener('DOMContentLoaded', () => {
    _splashProgress(20);
    const run = () => { _splashProgress(60); _init(); };
    if (window._i18n) { run(); return; }
    window.addEventListener('i18n-loaded', run, { once: true });
    setTimeout(() => { if (!window._i18n) run(); }, 1000);
  });

  // ── Context menu ──────────────────────────────────────────────────────────
  let _ctxMenu = null;

  function _closeCtxMenu() { _ctxMenu?.remove(); _ctxMenu = null; }

  function _showCtxMenu(x, y, app) {
    _closeCtxMenu();
    _ctxMenu = document.createElement('div');
    _ctxMenu.style.cssText = `position:fixed;left:${x}px;top:${y}px;z-index:99999;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:4px 0;min-width:140px;box-shadow:0 4px 16px rgba(0,0,0,.4)`;
    const onDesktop = window._desktopIsOn?.(app.id) ?? false;
    const items = [
      { label: `▶ ${t('start_ctx_open')}`, action: () => { _closeFlyout(); document.getElementById('start-menu').classList.remove('open'); _trackOpen(app.id); app.launch(); } },
      { sep: true },
      onDesktop
        ? { label: `🗑️ ${t('ctx_remove_from_desktop')}`, action: () => { window._desktopRemoveApp?.(app.id); } }
        : { label: `➕ ${t('ctx_add_to_desktop')}`, action: () => { window._desktopAddApp?.({ id: app.id, label: app.name, emoji: app.icon || '📦', app: app.id, x: 20, y: 20 }); } },
    ];
    if (!app.system) {
      items.push(
        { sep: true },
        { label: `🗑 ${t('start_ctx_uninstall')}`, danger: true, action: async () => {
          if (!confirm(t('start_ctx_uninstall_confirm', { name: app.name }))) return;
          await fetch(`/api/plugins/${app.id}`, { method: 'DELETE' });
          _removeFromStartMenu(app.id);
          _closeFlyout();
          document.getElementById('start-menu').classList.remove('open');
        }},
      );
    }
    items.forEach(item => {
      if (item.sep) {
        const sep = document.createElement('div');
        sep.style.cssText = 'height:1px;background:var(--border);margin:3px 0';
        _ctxMenu.appendChild(sep);
        return;
      }
      const el = document.createElement('div');
      el.textContent = item.label;
      el.style.cssText = `padding:6px 14px;cursor:pointer;font-size:.8rem;color:${item.danger ? '#f38ba8' : 'var(--text)'};white-space:nowrap`;
      el.addEventListener('mouseenter', () => el.style.background = 'var(--surface)');
      el.addEventListener('mouseleave', () => el.style.background = '');
      el.addEventListener('click', e => { e.stopPropagation(); _closeCtxMenu(); item.action(); });
      _ctxMenu.appendChild(el);
    });
    document.body.appendChild(_ctxMenu);
    // adjust if off-screen
    const r = _ctxMenu.getBoundingClientRect();
    if (r.right > window.innerWidth - 8) _ctxMenu.style.left = (x - r.width) + 'px';
    if (r.bottom > window.innerHeight - 8) _ctxMenu.style.top = (y - r.height) + 'px';
  }

  document.addEventListener('click', () => _closeCtxMenu());
  document.addEventListener('contextmenu', e => { if (!e.target.closest('.start-submenu-item')) _closeCtxMenu(); });

  // ── App DB helper ─────────────────────────────────────────────────────────
  function _makeWidgetDb(widgetId) {
    return {
      async query(sql, params = []) {
        const res = await fetch(`/api/widgets/${widgetId}/db`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sql, params }),
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        return data.rows;
      },
      async run(sql, params = []) {
        const res = await fetch(`/api/widgets/${widgetId}/db`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sql, params }),
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        return data.rowcount;
      },
    };
  }

  function _makeDb(appId) {
    return {
      async query(sql, params = []) {
        const res = await fetch(`/api/plugins/${appId}/db`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sql, params }),
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        return data.rows;
      },
      async run(sql, params = []) {
        const res = await fetch(`/api/plugins/${appId}/db`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sql, params }),
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error);
        return data.rowcount;
      },
    };
  }

  async function _applyTheme(themeId) {
    await fetch(`/api/themes/${themeId}/activate`, { method: 'POST' });
    const link = document.getElementById('theme-css');
    link.href = `/api/themes/active/css?_=${Date.now()}`;
  }

  // ── mvmOS SDK ─────────────────────────────────────────────────────────────
  const _sdk = {
    system: {
      // Current CPU, memory, disk usage + hardware info
      async resources() {
        const [rRes, hRes] = await Promise.all([
          fetch('/api/system/resources'),
          fetch('/api/system/hardware'),
        ]);
        return { ...(await rRes.json()), ...(await hRes.json()) };
      },
      // List running processes
      async processes() {
        const r = await fetch('/api/system/processes');
        return r.json();
      },
      // Kill a process by PID. signal: 'SIGTERM' | 'SIGKILL'
      async kill(pid, signal = 'SIGTERM', sudo_password = '') {
        const r = await fetch('/api/system/processes/kill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pid, signal, sudo_password }),
        });
        return r.json();
      },
      // List systemd services
      async services() {
        const r = await fetch('/api/system/services');
        return r.json();
      },
      // Control a systemd service. action: 'start' | 'stop' | 'restart' | 'enable' | 'disable'
      async serviceAction(name, action, sudo_password = '') {
        const r = await fetch('/api/system/services/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, action, sudo_password }),
        });
        return r.json();
      },
    },
    fs: {
      // List directory contents. Returns array of file/folder entries.
      async list(path) {
        const r = await fetch('/api/files/list?path=' + encodeURIComponent(path));
        return r.json();
      },
      // Read a text file
      async read(path) {
        const r = await fetch('/api/files/read?path=' + encodeURIComponent(path));
        return r.json();
      },
      // Write a text file
      async write(path, content) {
        const r = await fetch('/api/files/write', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, content }),
        });
        return r.json();
      },
      // Delete a file or folder
      async delete(path) {
        const r = await fetch('/api/files/delete', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path }),
        });
        return r.json();
      },
      // Create a folder
      async mkdir(path) {
        const r = await fetch('/api/files/mkdir', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path }),
        });
        return r.json();
      },
      // Rename/move a file or folder. The backend renames only within one
      // folder, so a new folder is reached with a move first, then the name
      // is changed there.
      async rename(from, to) {
        const split = p => {
          const trimmed = p.replace(/\/+$/, '');
          const i = trimmed.lastIndexOf('/');
          return [i > 0 ? trimmed.slice(0, i) : '/', trimmed.slice(i + 1)];
        };
        const [fromDir, fromName] = split(from);
        const [toDir, toName] = split(to);
        let path = from;
        if (toDir !== fromDir) {
          const r = await fetch('/api/files/copy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ src: from, dst_dir: toDir, move: true }),
          });
          if (!r.ok || toName === fromName) return r.json();
          path = (toDir === '/' ? '' : toDir) + '/' + fromName;
        }
        const r = await fetch('/api/files/rename', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, new_name: toName }),
        });
        return r.json();
      },
    },
  };

  const _api = {
    registerApp,
    registerWidget,
    registerSurface,
    addAppWidget,
    removeAppWidget,
    surfaces: () => _surfaces,
    appWidgetPlaced: appId => _appWidgetRows.has(APP_WIDGET + appId),
    onResources,
    system: _sdk.system,
    fs: _sdk.fs,
    createWindow: async (opts) => {
      let closeToTray = opts.closeToTray || false;
      const appDef = opts.id ? _apps[opts.id] : null;
      if (appDef?.trayable && !closeToTray) {
        try {
          const db = mvmOS.db(opts.id);
          const rows = await db.query("SELECT value FROM cfg WHERE key='close_to_tray'");
          if (rows.length) closeToTray = JSON.parse(rows[0].value);
        } catch (_) {}
      }
      return Desktop.createWindow({ ...opts, closeToTray });
    },
    initMobileSidebar: (body) => Desktop.initMobileSidebar(body),
    openSettings: (tab) => Settings.openWindow(tab),
    openApp: (id) => { const a = _apps[id]; if (a) _launchApp(id, a); },
    // Generic "which installed app claims this core widget slot" lookup —
    // e.g. the taskbar clock's calendar popup opens the Calendar app instead
    // of its built-in popup if one is installed, without core ever
    // hardcoding a specific app id. See apps/calendar/manifest.json's
    // "replaces_widget" key and backend/plugins.py's list_plugins().
    getWidgetApp: (slot) => _pluginsCache.find(p => p.replaces_widget === slot)?.id || null,
    // Window-id -> app-id can carry a "-N" instance suffix (filemanager-1,
    // filemanager-2, ...), so match the exact id first, then the plugin
    // whose id is the prefix before the dash. Used by Desktop.createWindow's
    // shared footer to show a "public page" link without every app wiring
    // it up itself.
    getPluginPublicUrl: (winId) => {
      const exact = _pluginsCache.find(p => p.id === winId);
      if (exact) return exact.public_url || null;
      const base = winId.includes('-') ? winId.slice(0, winId.lastIndexOf('-')) : null;
      return base ? (_pluginsCache.find(p => p.id === base)?.public_url || null) : null;
    },
    getPluginExtension: (winId) => {
      const exact = _pluginsCache.find(p => p.id === winId);
      if (exact) return exact.browser_extension || null;
      const base = winId.includes('-') ? winId.slice(0, winId.lastIndexOf('-')) : null;
      return base ? (_pluginsCache.find(p => p.id === base)?.browser_extension || null) : null;
    },
    getPluginMeta: (winId) => {
      const exact = _pluginsCache.find(p => p.id === winId);
      if (exact) return exact;
      const base = winId.includes('-') ? winId.slice(0, winId.lastIndexOf('-')) : null;
      return base ? (_pluginsCache.find(p => p.id === base) || null) : null;
    },
    notify,
    toast: (title, body) => _showToast(title, body || ''),
    storage,
    widgetSetting,
    db: (appId) => _makeDb(appId),
    widgetDb: (widgetId) => _makeWidgetDb(widgetId),
    requireRoot(title, message) {
      const _t = k => window._i18n?.[k] || window.mvmOS?.t?.(k) || k;
      return new Promise(async resolve => {
        const sudoRes = await fetch('/api/auth/can-sudo').then(r => r.json()).catch(() => ({ ok: false }));
        if (sudoRes.is_root) { resolve(true); return; }
        if (!sudoRes.ok) {
          const ov = document.createElement('div');
          ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center;';
          ov.innerHTML = `
            <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius,6px);padding:24px;max-width:380px;width:90%;box-shadow:var(--shadow)">
              <div style="font-size:1.05rem;font-weight:700;margin-bottom:8px">🔐 ${title || _t('require_root_title') || 'Confirmation required'}</div>
              <div style="font-size:.85rem;color:color-mix(in srgb,#f38ba8 35%,var(--text,#c9d1d9));margin-bottom:16px">${_t('require_root_no_sudo') || 'Your account does not have the necessary privileges to perform this action.'}</div>
              <div style="display:flex;justify-content:flex-end">
                <button id="_rr-close" class="s-btn s-btn-sm">${_t('close') || 'Close'}</button>
              </div>
            </div>`;
          document.body.appendChild(ov);
          ov.querySelector('#_rr-close').onclick = () => { ov.remove(); resolve(false); };
          return;
        }
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center;';
        ov.innerHTML = `
          <div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius,6px);padding:24px;max-width:380px;width:90%;box-shadow:var(--shadow)">
            <div style="font-size:1.05rem;font-weight:700;margin-bottom:8px">🔐 ${title || _t('require_root_title') || 'Root required'}</div>
            ${message ? `<div style="font-size:.85rem;color:var(--text-dim);margin-bottom:12px">${message}</div>` : ''}
            <label style="font-size:.82rem;color:var(--text-dim);display:block;margin-bottom:4px">${_t('require_root_password') || 'Your password'}</label>
            <input type="password" id="_rr-pw" style="width:100%;box-sizing:border-box;padding:7px 10px;border:1px solid var(--border);border-radius:4px;background:var(--surface2);color:var(--text);font-size:.85rem;margin-bottom:6px" placeholder="${_t('require_root_ph') || 'Enter your password…'}">
            <div id="_rr-err" style="font-size:.78rem;color:color-mix(in srgb,#f38ba8 35%,var(--text,#c9d1d9));min-height:16px;margin-bottom:12px"></div>
            <div style="display:flex;gap:8px;justify-content:flex-end">
              <button id="_rr-cancel" class="s-btn s-btn-sm">${_t('cancel') || 'Cancel'}</button>
              <button id="_rr-ok" class="s-btn s-btn-sm s-btn-primary">${_t('confirm') || 'Confirm'}</button>
            </div>
          </div>`;
        document.body.appendChild(ov);
        const pw = ov.querySelector('#_rr-pw');
        const err = ov.querySelector('#_rr-err');
        const okBtn = ov.querySelector('#_rr-ok');
        pw.focus();
        ov.querySelector('#_rr-cancel').onclick = () => { ov.remove(); resolve(false); };
        const confirm = async () => {
          if (!pw.value) { err.textContent = _t('require_root_required') || 'Password required'; return; }
          okBtn.disabled = true; okBtn.textContent = '…';
          // The password buys an administrator key, which the server itself
          // checks on every system action (see ensure_admin in backend/auth.py).
          const res = await fetch('/api/auth/admin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: pw.value }),
          });
          if (res.ok) { _adminKey = (await res.json().catch(() => ({}))).key || null; ov.remove(); resolve(true); }
          else {
            const msg = await res.json().catch(() => ({}));
            err.textContent = res.status === 429 ? (msg.detail || 'Too many attempts.') : (_t('require_root_wrong') || 'Wrong password');
            okBtn.disabled = res.status === 429;
            if (res.status !== 429) { okBtn.textContent = _t('confirm') || 'Confirm'; pw.value = ''; pw.focus(); }
          }
        };
        okBtn.onclick = confirm;
        pw.addEventListener('keydown', e => { if (e.key === 'Enter') confirm(); });
      });
    },
    confirmPassword(title, message) {
      const _t = k => window._i18n?.[k] || window.mvmOS?.t?.(k) || k;
      return new Promise(resolve => {
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center;';
        ov.innerHTML = `<div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius,6px);padding:24px;max-width:380px;width:90%;box-shadow:var(--shadow)"><div style="font-size:1.05rem;font-weight:700;margin-bottom:8px">🔐 ${title}</div><div style="font-size:.85rem;color:var(--text-dim);margin-bottom:12px">${message}</div><input type="password" id="_cp-pw" autocomplete="current-password" placeholder="${_t('require_root_ph')}" style="width:100%;box-sizing:border-box;padding:7px 10px;border:1px solid var(--border);border-radius:4px;background:var(--surface2);color:var(--text);font-size:.85rem"><div id="_cp-err" style="font-size:.78rem;color:color-mix(in srgb,#f38ba8 35%,var(--text,#c9d1d9));min-height:16px;margin:6px 0 12px"></div><div style="display:flex;gap:8px;justify-content:flex-end"><button id="_cp-cancel" class="s-btn s-btn-sm">${_t('cancel')}</button><button id="_cp-ok" class="s-btn s-btn-sm s-btn-primary">${_t('confirm')}</button></div></div>`;
        document.body.appendChild(ov);
        const input = ov.querySelector('#_cp-pw'), error = ov.querySelector('#_cp-err'), button = ov.querySelector('#_cp-ok');
        input.focus();
        ov.querySelector('#_cp-cancel').onclick = () => { ov.remove(); resolve(null); };
        const submit = async () => {
          if (!input.value) { error.textContent = _t('require_root_required'); return; }
          button.disabled = true;
          const res = await fetch('/api/auth/verify', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:input.value})});
          if (res.ok) { const password = input.value; ov.remove(); resolve(password); return; }
          error.textContent = _t('require_root_wrong'); button.disabled = false; input.value = ''; input.focus();
        };
        button.onclick = submit;
        input.addEventListener('keydown', event => { if (event.key === 'Enter') submit(); });
      });
    },
    confirm(message, opts) {
      opts = opts || {};
      const _t = k => window._i18n?.[k] || window.mvmOS?.t?.(k) || k;
      return new Promise(resolve => {
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center';
        ov.innerHTML = `<div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius,6px);padding:24px;max-width:380px;width:90%;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:14px">
          <div style="font-size:.92rem;line-height:1.5">${message}</div>
          <div style="display:flex;gap:8px;justify-content:flex-end">
            <button id="_mc-cancel" class="s-btn s-btn-sm">${opts.cancel || _t('cancel') || 'Cancel'}</button>
            <button id="_mc-ok" class="s-btn s-btn-sm" style="${opts.danger !== false ? 'background:#f38ba8;color:#1e1e2e;border-color:#f38ba8' : 'background:var(--accent);color:var(--on-accent,#fff);border-color:var(--accent)'}">${opts.ok || _t('confirm') || 'Confirm'}</button>
          </div></div>`;
        document.body.appendChild(ov);
        ov.querySelector('#_mc-cancel').onclick = () => { ov.remove(); resolve(false); };
        ov.querySelector('#_mc-ok').onclick = () => { ov.remove(); resolve(true); };
      });
    },
    prompt(message, placeholder, defaultValue) {
      const _t = k => window._i18n?.[k] || window.mvmOS?.t?.(k) || k;
      return new Promise(resolve => {
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center';
        ov.innerHTML = `<div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius,6px);padding:24px;max-width:380px;width:90%;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:12px">
          <div style="font-size:.92rem">${message}</div>
          <input id="_mp-input" class="s-input" placeholder="${placeholder || ''}" value="${defaultValue || ''}" style="width:100%;box-sizing:border-box">
          <div style="display:flex;gap:8px;justify-content:flex-end">
            <button id="_mp-cancel" class="s-btn s-btn-sm">${_t('cancel') || 'Cancel'}</button>
            <button id="_mp-ok" class="s-btn s-btn-sm s-btn-primary">${_t('ok') || 'OK'}</button>
          </div></div>`;
        document.body.appendChild(ov);
        const input = ov.querySelector('#_mp-input');
        input.focus(); input.select();
        const ok = () => { const v = input.value; ov.remove(); resolve(v || null); };
        ov.querySelector('#_mp-cancel').onclick = () => { ov.remove(); resolve(null); };
        ov.querySelector('#_mp-ok').onclick = ok;
        input.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') { ov.remove(); resolve(null); } });
      });
    },
    // Cosmetic gate for a premium-only control (checkbox/button/select). Not
    // an access boundary — that lives server-side in mvmos.org, this just
    // keeps the control visibly locked and explains why when clicked.
    premiumStatus: 'free',
    premiumGate(el, text) {
      if (!el) return;
      const lockId = '_pg-lock-' + Math.random().toString(36).slice(2);
      const apply = () => {
        const locked = window.mvmOS.premiumStatus !== 'premium';
        el.classList.toggle('premium-locked', locked);
        el.style.opacity = locked ? '.5' : '';
        // A locked premium block is deliberately still clickable: it opens
        // the subscription dialog, so advertise that action rather than a
        // forbidden cursor.
        el.style.cursor = locked ? 'pointer' : '';
        el.dataset.premiumLockId = locked ? lockId : '';
      };
      apply();
      window.addEventListener('premium-changed', apply);
      const stop = e => {
        if (window.mvmOS.premiumStatus === 'premium') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const _t = k => window._i18n?.[k] || window.mvmOS?.t?.(k) || k;
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center';
        ov.innerHTML = `<div style="background:var(--surface);border:1px solid var(--border);border-radius:var(--radius,6px);padding:24px;max-width:380px;width:90%;box-shadow:var(--shadow);display:flex;flex-direction:column;gap:14px">
          <div style="font-size:.92rem;line-height:1.5">🔒 ${text || ''}</div>
          <div style="font-size:.82rem;line-height:1.5;color:var(--text-dim)">${_t('premium_locked_generic')}</div>
          <div style="display:flex;gap:8px;justify-content:flex-end">
            <button id="_pg-close" class="s-btn s-btn-sm">${_t('cancel') || 'Close'}</button>
            <button id="_pg-open" class="s-btn s-btn-sm s-btn-primary">${_t('premium_locked_open')}</button>
          </div></div>`;
        document.body.appendChild(ov);
        ov.querySelector('#_pg-close').onclick = () => ov.remove();
        ov.querySelector('#_pg-open').onclick = () => {
          ov.remove();
          window.dispatchEvent(new CustomEvent('open-subscription-settings'));
        };
      };
      el.addEventListener('click', stop, true);
      el.addEventListener('mousedown', stop, true);
    },
    _loadPlugin,
    _loadWidget,
    _removeFromStartMenu,
    _removeWidget,
    _loadAllPlugins,
    _refreshPlugins,
    _setEditMode,
    _applyTheme,
    _runNotifAction,
    _hasNotifAction,
    // The Notifications window renders the same rows as the bell and needs
    // the same treatment of them: the translated form, escaping, and the
    // lazy pull of a sending app's own string table.
    _notifText,
    _ensureNotifI18n,
    _escHtml,
    iconHTML: _iconHTML,
    markNotifsRead,
    // Notifications app mutates notifications directly via fetch; call this
    // afterwards so the bell badge/panel reflect the change immediately.
    _refreshNotifs: _loadNotifs,
    // Store and Update Manager call this after a successful install so the
    // persistent update notice reflects the remaining updates immediately.
    refreshAppUpdateNotification: _checkUpdates,
    // Notifications app's own fetch calls need the same X-Pub-Token header
    // as the bell (see _identities() in backend/notifications.py).
    _pubHeaders,
    get _apps() { return _apps; },
    searchApps: _searchApps,
    get _widgets() { return _widgets; },
    get _editMode() { return _editMode; },
  };

  // i18n.js runs before this file and attaches onLangChange/i18nReady/lang/t
  // to window.mvmOS = {}. Copy them over so they survive the reassignment.
  if (window.mvmOS) {
    if (window.mvmOS.onLangChange) _api.onLangChange = window.mvmOS.onLangChange;
    if (window.mvmOS.i18nReady)    _api.i18nReady    = window.mvmOS.i18nReady;
    if (window.mvmOS.lang)         _api.lang         = window.mvmOS.lang;
    if (window.mvmOS.appName)      _api.appName      = window.mvmOS.appName;
    if (window.mvmOS.categoryName) _api.categoryName = window.mvmOS.categoryName;
  }

  return _api;
})();
