// ── Settings window ──────────────────────────────────────────────────────────

const Settings = (() => {

  // All IANA timezones grouped by region
  const TIMEZONES = [
    "UTC",
    "Europe/Sofia", "Europe/London", "Europe/Paris", "Europe/Berlin",
    "Europe/Rome", "Europe/Madrid", "Europe/Amsterdam", "Europe/Brussels",
    "Europe/Vienna", "Europe/Warsaw", "Europe/Prague", "Europe/Budapest",
    "Europe/Bucharest", "Europe/Athens", "Europe/Istanbul", "Europe/Moscow",
    "Europe/Kiev", "Europe/Helsinki", "Europe/Stockholm", "Europe/Oslo",
    "Europe/Copenhagen", "Europe/Zurich", "Europe/Lisbon",
    "America/New_York", "America/Chicago", "America/Denver",
    "America/Los_Angeles", "America/Anchorage", "America/Honolulu",
    "America/Toronto", "America/Vancouver", "America/Sao_Paulo",
    "America/Argentina/Buenos_Aires", "America/Mexico_City", "America/Bogota",
    "America/Lima", "America/Santiago", "America/Caracas",
    "Asia/Dubai", "Asia/Kolkata", "Asia/Dhaka", "Asia/Bangkok",
    "Asia/Singapore", "Asia/Hong_Kong", "Asia/Shanghai", "Asia/Tokyo",
    "Asia/Seoul", "Asia/Karachi", "Asia/Tashkent", "Asia/Almaty",
    "Asia/Yekaterinburg", "Asia/Novosibirsk", "Asia/Vladivostok",
    "Asia/Riyadh", "Asia/Tehran", "Asia/Beirut", "Asia/Jerusalem",
    "Africa/Cairo", "Africa/Johannesburg", "Africa/Lagos", "Africa/Nairobi",
    "Africa/Casablanca", "Africa/Tunis",
    "Australia/Sydney", "Australia/Melbourne", "Australia/Brisbane",
    "Australia/Perth", "Pacific/Auckland", "Pacific/Fiji",
  ];

  const LANGUAGES = [
    { value: "en", label: "English" },
    { value: "bg", label: "Български" },
    { value: "de", label: "Deutsch" },
    { value: "fr", label: "Français" },
    { value: "es", label: "Español" },
    { value: "ru", label: "Русский" },
    { value: "zh-CN", label: "简体中文" },
    { value: "pt-BR", label: "Português (Brasil)" },
    { value: "ja", label: "日本語" },
  ];

  // Fixed list — symbol-only display, never real FX conversion. Kept in
  // sync manually with apps/budget/budget-widget.js's own copy, since
  // public/Telegram app surfaces never load this file.
  const CURRENCIES = [
    { value: "EUR", label: "€ EUR — Euro" },
    { value: "USD", label: "$ USD — US Dollar" },
    { value: "GBP", label: "£ GBP — British Pound" },
    { value: "CHF", label: "CHF — Swiss Franc" },
    { value: "JPY", label: "¥ JPY — Japanese Yen" },
    { value: "CNY", label: "¥ CNY — Chinese Yuan" },
    { value: "TRY", label: "₺ TRY — Turkish Lira" },
    { value: "UAH", label: "₴ UAH — Ukrainian Hryvnia" },
    { value: "PLN", label: "zł PLN — Polish Zloty" },
    { value: "RON", label: "lei RON — Romanian Leu" },
    { value: "CZK", label: "Kč CZK — Czech Koruna" },
    { value: "HUF", label: "Ft HUF — Hungarian Forint" },
    { value: "CAD", label: "$ CAD — Canadian Dollar" },
    { value: "AUD", label: "$ AUD — Australian Dollar" },
    { value: "SEK", label: "kr SEK — Swedish Krona" },
    { value: "NOK", label: "kr NOK — Norwegian Krone" },
    { value: "DKK", label: "kr DKK — Danish Krone" },
    { value: "RUB", label: "₽ RUB — Russian Ruble" },
    { value: "INR", label: "₹ INR — Indian Rupee" },
    { value: "BTC", label: "₿ BTC — Bitcoin" },
  ];

  let currentSettings = {};

  async function loadSettings() {
    try {
      const res = await fetch('/api/settings');
      currentSettings = await res.json();
    } catch (_) {
      currentSettings = {};
    }
    return currentSettings;
  }

  // Display settings are per-device — stored in localStorage only
  const DISPLAY_KEY = 'mvmos_display';

  function loadDisplay() {
    try { return JSON.parse(localStorage.getItem(DISPLAY_KEY)) || {}; } catch (_) { return {}; }
  }

  function saveDisplay(data) {
    const merged = { ...loadDisplay(), ...data };
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(merged));
    applyDisplay(merged);
    window.mvmOSKeyboardPreference?.apply();
    window.dispatchEvent(new CustomEvent('display-changed', { detail: merged }));
  }

  // icon_size: 1-5, default 3
  const ICON_WIDTHS  = ['48px', '62px', '76px', '96px', '120px'];
  const ICON_FONTS   = ['1.3rem', '1.65rem', '2rem', '2.5rem', '3.1rem'];
  const ICON_LABELS  = ['0.62rem', '0.68rem', '0.75rem', '0.85rem', '0.95rem'];
  // text_size: 1-5, default 3
  const TEXT_SCALES  = ['11px', '12.5px', '14px', '15.5px', '17px'];

  function applyDisplay(d) {
    const iIdx = Math.min(Math.max((parseInt(d.icon_size) || 3) - 1, 0), 4);
    const tIdx = Math.min(Math.max((parseInt(d.text_size) || 3) - 1, 0), 4);

    document.documentElement.style.setProperty('--icon-width',      ICON_WIDTHS[iIdx]);
    document.documentElement.style.setProperty('--icon-emoji-size', ICON_FONTS[iIdx]);
    document.documentElement.style.setProperty('--icon-label-size', ICON_LABELS[iIdx]);
    document.documentElement.style.setProperty('--icon-gap',        ['4px','6px','8px','10px','12px'][iIdx]);
    document.documentElement.style.fontSize = TEXT_SCALES[tIdx];
  }

  // Callers pass only the keys they own, so the in-memory copy is merged for the
  // same reason the server merges: replacing it wholesale left every tab that had
  // not been opened yet reading defaults, and the next save then wrote those
  // defaults back over the real values.
  async function saveSettings(data) {
    const merged = { ...currentSettings, ...data };
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: data }),
    });
    currentSettings = merged;
    // notify other modules
    window.dispatchEvent(new CustomEvent('settings-changed', { detail: merged }));
  }

  const FM_PREFS_KEY = 'mvmos_fm_prefs';
  function loadFMPrefs() {
    try { return JSON.parse(localStorage.getItem(FM_PREFS_KEY)) || {}; } catch (_) { return {}; }
  }
  function saveFMPrefs(p) {
    localStorage.setItem(FM_PREFS_KEY, JSON.stringify(p));
    window.dispatchEvent(new CustomEvent('fm-prefs-changed', { detail: p }));
  }

  // The window body renders asynchronously, so a tab requested while it is still
  // loading is remembered here and picked up by render() instead of being lost.
  let _pendingTab = null;

  function openWindow(tab) {
    if (document.querySelector('.window[data-win-id="settings"]')) {
      Desktop.focusWindow('settings');
      if (tab) { _pendingTab = tab; switchTab(tab); }
      return;
    }
    _pendingTab = tab || null;
    Desktop.createWindow({
      id: 'settings',
      title: `⚙️ ${t('app_settings')}`,
      width: 620,
      height: 480,
      onMount(body) {
        Promise.all([loadSettings(), loadPremium(), window.mvmOS?.i18nReady || Promise.resolve()]).then(([s, premium]) => {
          render(body, s, _pendingTab || tab, premium);
          _pendingTab = null;
          Desktop.initMobileSidebar(body);
        });
      },
    });
    Desktop.focusWindow('settings');
  }

  async function loadPremium() {
    try {
      const res = await fetch('/api/premium');
      if (res.ok) return await res.json();
    } catch (_) {}
    return { status: 'free', expires_at: null, license_key_set: false, license_key_hint: '', site: '' };
  }

  function formatDate(iso, format, timezone) {
    if (!iso) return '';
    const normalized = /(?:Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : iso.replace(' ', 'T') + 'Z';
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) return iso;
    const v = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
    if (format === 'MM/DD/YYYY') return `${v.month}/${v.day}/${v.year}`;
    if (format === 'YYYY-MM-DD') return `${v.year}-${v.month}-${v.day}`;
    return `${v.day}/${v.month}/${v.year}`;
  }

  // Settings open on a home view of broad categories; each tab belongs to
  // exactly one of them. New tabs join an existing category rather than
  // growing the list, so the home view stays short.
  const CATEGORIES = [
    { id: 'personalization', icon: '🎨', tabs: ['display', 'wallpaper', 'screensaver', 'startmenu'] },
    { id: 'apps',            icon: '🗂️', tabs: ['filemanager', 'defaultapps'] },
    { id: 'accounts',        icon: '👥', tabs: ['users', 'sshaccess'] },
    { id: 'connections',     icon: '🔌', tabs: ['extapi', 'automations'] },
    { id: 'system',          icon: '⚙️', tabs: ['regional', 'system', 'updates', 'backup'] },
    { id: 'mvmos',           icon: '💎', tabs: ['subscription', 'about'] },
  ];
  const categoryOf = tab => CATEGORIES.find(c => c.tabs.includes(tab)) || CATEGORIES[0];
  // openSettings() also takes a category id and opens its first tab; a tab
  // with the same id ('system') wins.
  const resolveTab = tab => CATEGORIES.some(c => c.tabs.includes(tab))
    ? tab : (CATEGORIES.find(c => c.id === tab)?.tabs[0] || tab);

  // Search reads the labels straight from the panels, so it follows every
  // new setting on its own. Panels drawn only when opened are searchable
  // through these existing labels until they have been drawn once.
  const SEARCH_KEYS = {
    users: ['users_title', 'users_add_title', 'users_username', 'users_password', 'users_groups', 'users_shell'],
    updates: ['um_title', 'um_update_all', 'um_linux_packages'],
    startmenu: ['sm_recent', 'sm_frequent', 'sm_hidden', 'sm_opacity', 'sm_custom', 'sm_add_app', 'sm_autofocus_search', 'sm_show_last'],
    backup: ['backup_title', 'backup_auto_title', 'backup_list_title', 'backup_schedule', 'backup_location', 'backup_keep', 'backup_create'],
    sshaccess: ['ssh_access_keys', 'ssh_access_enable', 'ssh_access_add', 'ssh_access_days'],
    extapi: ['extapi_core_apps', 'extapi_store_apps', 'extapi_my_tokens', 'extapi_token_new'],
    automations: ['auto_settings_title', 'auto_cross_label'],
  };

  function switchTab(tab) {
    const body = document.querySelector('.window[data-win-id="settings"] .window-body');
    body?.querySelector('.settings-root')?._openTab?.(tab);
  }

  function render(body, s, activeTab, premium) {
    const startHome = !activeTab;
    activeTab = resolveTab(activeTab || 'display');
    const d = loadDisplay();
    const fm = loadFMPrefs();
    premium = premium || { status: 'free', expires_at: null, license_key_set: false, license_key_hint: '', site: '' };
    const isPremium = premium.status === 'premium';
    const expiry = formatDate(premium.expires_at, s.date_format, s.timezone);
    const expiresAtDate = premium.expires_at ? new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(premium.expires_at) ? premium.expires_at : premium.expires_at.replace(' ', 'T') + 'Z') : null;
    const daysLeft = (isPremium && expiresAtDate && !Number.isNaN(expiresAtDate.getTime()))
      ? Math.max(0, Math.ceil((expiresAtDate.getTime() - Date.now()) / 86400000)) : null;
    const keyStatusLine = !premium.license_key_set ? '' : isPremium
      ? `<div style="font-size:.8rem;color:var(--accent);margin-top:10px">\u2713 ${t('subscription_active_until', {date: expiry})}${daysLeft != null ? ' \u00b7 ' + t('subscription_days_left', {count: daysLeft}) : ''}${premium.seats ? ' \u00b7 ' + t('subscription_seats_count', {count: premium.seats}) : ''}</div>`
      : `<div style="font-size:.8rem;color:#e05555;margin-top:10px">\u2715 ${
          premium.reason === 'expired' && expiry ? t('subscription_expired_on', {date: expiry}) :
          premium.reason === 'seats_full' ? t('subscription_seats_full') :
          premium.reason === 'unreachable' ? t('subscription_unreachable') :
          premium.reason === 'duplicate' ? t('subscription_duplicate') :
          t('subscription_invalid')
        }</div>`;
    const esc = v => String(v || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const hint = esc(premium.license_key_hint);
    const site = esc(premium.site || 'https://mvmos.org/pricing');
    body.style.overflow = 'hidden';
    body.style.padding = '0';
    body.innerHTML = `
      <div class="settings-root" data-view="${startHome ? 'home' : 'cat'}">
      <div class="settings-top">
        <button class="settings-back" type="button">← ${t('settings_back')}</button>
        <div class="settings-crumb"></div>
        <input type="search" class="settings-search" placeholder="${t('settings_search_ph')}" autocomplete="off">
      </div>
      <div class="settings-home"></div>
      <div class="settings-wrap as-wrap">

        <nav class="settings-tabs settings-nav">
          <div class="settings-tab ${activeTab==='subscription'?'active':''}" data-tab="subscription">${t('settings_subscription')}</div>
          <div class="settings-tab ${activeTab==='display'?'active':''}" data-tab="display">${t('settings_display')}</div>
          <div class="settings-tab ${activeTab==='screensaver'?'active':''}" data-tab="screensaver">${t('settings_screensaver')}</div>
          <div class="settings-tab ${activeTab==='wallpaper'?'active':''}" data-tab="wallpaper">${t('settings_wallpaper')}</div>
          <div class="settings-tab ${activeTab==='regional'?'active':''}" data-tab="regional">${t('settings_regional')}</div>
          <div class="settings-tab ${activeTab==='filemanager'?'active':''}" data-tab="filemanager">${t('settings_filemanager')}</div>
          <div class="settings-tab ${activeTab==='defaultapps'?'active':''}" data-tab="defaultapps">🗂️ ${t('fa_default_apps')}</div>
          <div class="settings-tab ${activeTab==='users'?'active':''}" data-tab="users">${t('settings_users')}</div>
          <div class="settings-tab ${activeTab==='updates'?'active':''}" data-tab="updates">${t('settings_updates')}</div>
          <div class="settings-tab ${activeTab==='startmenu'?'active':''}" data-tab="startmenu">${t('settings_startmenu')}</div>
          <div class="settings-tab ${activeTab==='system'?'active':''}" data-tab="system">${t('settings_system')}<span class="settings-tab-dot" id="s-system-dot" hidden></span></div>
          <div class="settings-tab ${activeTab==='sshaccess'?'active':''}" data-tab="sshaccess">🔐 ${t('settings_ssh_access')}</div>
          <div class="settings-tab ${activeTab==='extapi'?'active':''}" data-tab="extapi">🔌 ${t('extapi_title')}</div>
          <div class="settings-tab ${activeTab==='automations'?'active':''}" data-tab="automations">⚡ ${t('auto_settings_title')}</div>
          <div class="settings-tab ${activeTab==='backup'?'active':''}" data-tab="backup">${t('settings_backup')}</div>
          <div class="settings-tab ${activeTab==='about'?'active':''}" data-tab="about">${t('settings_about')}</div>
        </nav>

        <div class="settings-panels as-main">

          <!-- Subscription panel -->
          <div class="settings-panel ${activeTab==='subscription'?'active':''}" id="sp-subscription">
            <div class="settings-section">
              <div class="settings-section-title">💎 ${t('subscription_title')}</div>
              <div style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:14px 16px">
                <div style="display:flex;align-items:center;gap:8px;font-weight:600">
                  <span style="color:${isPremium ? 'var(--accent)' : 'var(--text-dim)'}">${isPremium ? '\u25c6' : '\u25cb'}</span>
                  <span>${isPremium ? t('subscription_premium') : t('subscription_free')}</span>
                </div>
                <div style="font-size:.82rem;color:var(--text-dim);margin-top:6px;line-height:1.45">
                  ${isPremium ? t('subscription_active_until', {date: expiry}) : t('subscription_free_desc')}
                </div>
              </div>
              ${premium.reason === 'duplicate' ? `<div style="font-size:.82rem;color:color-mix(in srgb,#e0a355 35%,var(--text,#c9d1d9));line-height:1.5;margin-top:12px">${t('subscription_duplicate')}</div>` : ''}
              <div style="font-size:.8rem;color:var(--text-dim);line-height:1.5;margin-top:12px">${t('subscription_keeps_working')}</div>

              <div style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border)">
                <div id="btc-purchase-controls">
                  <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                    <select id="btc-plan" class="s-select">
                      <option value="monthly">${t('btc_pay_plan_monthly')}</option>
                      <option value="yearly">${t('btc_pay_plan_yearly')}</option>
                    </select>
                    <select id="btc-seats" class="s-select">
                      <option value="1" ${premium.seats === 1 ? 'selected' : ''}>${t('btc_pay_seats_1')}</option>
                      <option value="3" ${premium.seats === 3 ? 'selected' : ''}>${t('btc_pay_seats_3')}</option>
                      <option value="5" ${premium.seats === 5 ? 'selected' : ''}>${t('btc_pay_seats_5')}</option>
                    </select>
                  </div>

                  <div id="btc-quote" style="margin-top:12px;background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:12px 14px;font-size:.85rem;line-height:1.6;color:var(--text)"></div>

                  <button class="s-btn s-btn-primary" id="btc-start" disabled style="margin-top:12px">${isPremium ? '₿ ' + t('btc_pay_renew') : '₿ ' + t('btc_pay_buy')}</button>
                </div>

                <div id="btc-invoice" style="display:none;margin-top:14px;background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:14px;text-align:center">
                  <div id="btc-send-label" style="font-size:.82rem;color:var(--text-dim);margin-bottom:10px"></div>
                  <img id="btc-qr" width="200" height="200" style="border-radius:6px;background:#fff" alt="QR">
                  <div style="display:flex;align-items:center;gap:8px;margin-top:12px;text-align:left">
                    <div id="btc-address" style="font-family:var(--mono,monospace);font-size:.85rem;word-break:break-all;flex:1"></div>
                    <button class="s-btn-sm" id="btc-copy">${t('btc_pay_copy')}</button>
                  </div>
                  <div id="btc-status" style="margin-top:10px;font-size:.85rem;font-weight:600;color:var(--text-dim);text-align:left"></div>
                  <div id="btc-received" style="margin-top:4px;font-size:.78rem;color:color-mix(in srgb,#e0a355 35%,var(--text,#c9d1d9));text-align:left"></div>
                  <div id="btc-waiting-elapsed" style="margin-top:4px;font-size:.78rem;color:var(--text-dim);text-align:left"></div>
                  <div id="btc-payment-reference" style="margin-top:7px;font-size:.75rem;color:var(--text-dim);text-align:left;font-family:var(--mono,monospace)"></div>
                  <div id="btc-transaction" style="display:none;margin-top:4px;font-size:.75rem;color:var(--text-dim);text-align:left;font-family:var(--mono,monospace);word-break:break-all"></div>
                  <div style="margin-top:10px;text-align:left;display:flex;gap:8px">
                    <button class="s-btn-sm" id="btc-cancel">${t('btc_pay_cancel')}</button>
                    <button class="s-btn-sm" id="btc-close" style="display:none">${t('btc_pay_close')}</button>
                  </div>
                </div>

                <div style="margin-top:18px">
                  <button class="s-btn-sm" id="btc-history-toggle">${t('btc_pay_history_show')}</button>
                  <div id="btc-history" style="display:none;margin-top:10px"></div>
                </div>
              </div>
            </div>

            <div class="settings-section">
              <div class="settings-section-title">${t('subscription_key_title')}</div>
              ${premium.license_key_set ? `
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                  <div style="flex:1;min-width:140px;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:8px 10px;font-family:var(--mono,monospace);font-size:.85rem">${hint}</div>
                  <button class="s-btn" id="prem-recheck">${t('subscription_recheck')}</button>
                  <button class="s-btn" id="prem-reveal">${t('subscription_reveal')}</button>
                  <button class="s-btn" id="prem-remove">${t('subscription_remove')}</button>
                </div>
                <div id="prem-reveal-box" style="display:none;margin-top:10px">
                  <div style="font-size:.78rem;color:var(--text-dim);margin-bottom:4px">${t('subscription_reveal_desc')}</div>
                  <div style="display:flex;gap:8px;align-items:center">
                    <div id="prem-full-code" style="font-family:var(--mono,monospace);font-size:.9rem;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:8px 10px;flex:1;word-break:break-all"></div>
                    <button class="s-btn-sm" id="prem-reveal-copy">${t('btc_pay_copy')}</button>
                  </div>
                </div>
                ${keyStatusLine}
                ${isPremium ? `
                <div style="margin-top:12px">
                  <button class="s-btn" id="prem-content-btn">${t('subscription_content_title')} <span id="prem-content-count" style="opacity:.8;font-weight:400"></span></button>
                  <div id="prem-content-panel" style="display:none;margin-top:10px"></div>
                </div>
                ` : ''}
              ` : `
                <div style="font-size:.82rem;color:var(--text-dim);line-height:1.45;margin-bottom:12px">${t('subscription_key_desc')}</div>
                <label style="display:flex;flex-direction:column;gap:6px">
                  <span style="font-size:.82rem">${t('subscription_key')}</span>
                  <input class="s-input" id="prem-key" type="text" autocomplete="off" spellcheck="false" placeholder="${t('subscription_key_ph')}">
                </label>
                <div style="margin-top:12px"><button class="s-btn" id="prem-save">${t('subscription_save')}</button></div>
              `}
              <div id="prem-status" style="font-size:.8rem;color:var(--text-dim);margin-top:10px"></div>
            </div>

            ${premium.license_key_set ? `
            <div class="settings-section">
              <div class="settings-section-title">${t('subscription_devices_title')} <span id="prem-devices-count" style="color:var(--text-dim);font-weight:400;text-transform:none;letter-spacing:0"></span></div>
              <div style="font-size:.82rem;color:var(--text-dim);line-height:1.45;margin-bottom:12px">${t('subscription_devices_desc')}</div>
              <div id="prem-devices"><div style="font-size:.82rem;color:var(--text-dim)">${t('subscription_checking')}</div></div>
            </div>
            ` : ''}
          </div>

          <!-- Display panel -->
          <div class="settings-panel ${activeTab==='display'?'active':''}" id="sp-display">
            <div class="settings-section">
              <div class="settings-section-title">${t('display_title')} <span style="font-size:.7rem;color:#666;font-weight:400;text-transform:none;letter-spacing:0">${t('display_per_device')}</span></div>

              <div class="settings-row settings-row-slider">
                <label>${t('display_icon_size')}</label>
                <div class="slider-wrap">
                  <input type="range" id="s-icon-size" min="1" max="5" step="1" value="${parseInt(d.icon_size) || 3}">
                  <div class="slider-labels"><span>${t('display_size_xs')}</span><span>${t('display_size_s')}</span><span>${t('display_size_m')}</span><span>${t('display_size_l')}</span><span>${t('display_size_xl')}</span></div>
                </div>
                <span class="slider-preview-icon" id="prev-icon">🖥️</span>
              </div>

              <div class="settings-row settings-row-slider">
                <label>${t('display_text_size')}</label>
                <div class="slider-wrap">
                  <input type="range" id="s-text-size" min="1" max="5" step="1" value="${parseInt(d.text_size) || 3}">
                  <div class="slider-labels"><span>${t('display_size_xs')}</span><span>${t('display_size_s')}</span><span>${t('display_size_m')}</span><span>${t('display_size_l')}</span><span>${t('display_size_xl')}</span></div>
                </div>
                <span class="slider-preview-text" id="prev-text">Aa</span>
              </div>
            </div>

            <div class="settings-section">
              <div class="settings-section-title">🔄 ${t('display_widget_refresh')}</div>
              <div class="settings-row">
                <label>${t('display_widget_refresh')}</label>
                <div style="display:flex;align-items:center;gap:8px">
                  <input type="number" id="s-widget-refresh" min="1" value="${parseInt(d.widget_refresh) || 3}"
                    style="width:70px;background:var(--surface2);border:1px solid var(--border);border-radius:4px;padding:4px 8px;color:var(--text);font-size:.85rem">
                  <span style="color:var(--text-dim);font-size:.82rem">${t('display_widget_refresh_sec')}</span>
                </div>
              </div>
            </div>

            <div class="settings-section">
              <div class="settings-section-title">🎨 Theme</div>
              <div id="theme-picker-wrap" style="display:flex;flex-wrap:wrap;gap:10px;padding:4px 0">
                <div style="color:var(--text-dim);font-size:.83rem">${t('tstore_loading')}</div>
              </div>
              <div style="margin-top:10px">
                <button class="s-btn-sm" id="s-open-theme-store">${t('tstore_browse')}</button>
              </div>
            </div>

            <div class="settings-section" style="border-top:1px solid var(--border);padding-top:16px">
              <div class="settings-section-title">${t('display_mobile')}</div>
              <div class="settings-row">
                <label>${t('display_single_click')}</label>
                <input type="checkbox" id="s-single-click" ${(d.single_click !== false) ? 'checked' : ''}>
              </div>
              <div class="settings-row">
                <label>${t('display_mobile_fullscreen')}</label>
                <input type="checkbox" id="s-mobile-fullscreen" ${(s.mobile_fullscreen !== false) ? 'checked' : ''}>
              </div>
              <div class="settings-row">
                <label>${t('display_disable_software_keyboard')} <span style="color:var(--text-dim);font-size:.76rem">${t('display_per_device')}</span></label>
                <input type="checkbox" id="s-disable-software-keyboard" ${d.disable_software_keyboard === true ? 'checked' : ''}>
              </div>
            </div>
            <div class="settings-section" style="border-top:1px solid var(--border);padding-top:16px">
              <div class="settings-section-title">${t('display_gestures')}</div>
              ${[
                ['double_tap',         t('gesture_double_tap')],
                ['triple_tap',         t('gesture_triple_tap')],
                ['2finger_tap',        t('gesture_2finger_tap')],
                ['3finger_tap',        t('gesture_3finger_tap')],
                ['2finger_swipe_down', t('gesture_2finger_swipe_down')],
                ['2finger_swipe_up',   t('gesture_2finger_swipe_up')],
              ].map(([key, label]) => `
                <div class="settings-row">
                  <label>${label}</label>
                  <select id="s-gesture-${key}" class="s-select" style="width:160px">
                    <option value="" ${!(s['gesture_'+key]) ? 'selected' : ''}>${t('gesture_action_none')}</option>
                    <option value="close"         ${s['gesture_'+key]==='close'         ? 'selected' : ''}>${t('gesture_action_close')}</option>
                    <option value="minimize"      ${s['gesture_'+key]==='minimize'      ? 'selected' : ''}>${t('gesture_action_minimize')}</option>
                    <option value="switch"        ${s['gesture_'+key]==='switch'        ? 'selected' : ''}>${t('gesture_action_switch')}</option>
                    <option value="start"         ${s['gesture_'+key]==='start'         ? 'selected' : ''}>${t('gesture_action_start')}</option>
                    <option value="sidebar"       ${s['gesture_'+key]==='sidebar'       ? 'selected' : ''}>${t('gesture_action_sidebar')}</option>
                    <option value="notifications" ${s['gesture_'+key]==='notifications' ? 'selected' : ''}>${t('gesture_action_notifications')}</option>
                  </select>
                </div>
              `).join('')}
            </div>

          </div>

          <!-- Regional panel -->
          <div class="settings-panel ${activeTab==='regional'?'active':''}" id="sp-regional">
            <div class="settings-section">
              <div class="settings-section-title">🕐 Date &amp; Time</div>

              <div class="settings-row">
                <label>${t('regional_timezone')}</label>
                <select id="s-timezone">
                  ${TIMEZONES.map(tz =>
                    `<option value="${tz}" ${s.timezone === tz ? 'selected' : ''}>${tz.replace('_', ' ')}</option>`
                  ).join('')}
                </select>
              </div>

              <div class="settings-row">
                <label>${t('regional_time_format')}</label>
                <div class="settings-radio-group">
                  <label class="radio-opt">
                    <input type="radio" name="time_format" value="24" ${s.time_format !== '12' ? 'checked' : ''}>
                    <span>${t('regional_24h')} &nbsp;<span class="preview-time" id="prev-24"></span></span>
                  </label>
                  <label class="radio-opt">
                    <input type="radio" name="time_format" value="12" ${s.time_format === '12' ? 'checked' : ''}>
                    <span>${t('regional_12h')} &nbsp;<span class="preview-time" id="prev-12"></span></span>
                  </label>
                </div>
              </div>

              <div class="settings-row">
                <label>${t('regional_show_date')}</label>
                <input type="checkbox" id="s-show-date" ${s.show_date ? 'checked' : ''} style="accent-color:var(--accent);width:15px;height:15px;cursor:pointer;">
              </div>

              <div class="settings-row">
                <label>${t('regional_date_format')}</label>
                <select id="s-date-format">
                  <option value="DD/MM/YYYY" ${s.date_format === 'DD/MM/YYYY' ? 'selected' : ''}>DD/MM/YYYY</option>
                  <option value="MM/DD/YYYY" ${s.date_format === 'MM/DD/YYYY' ? 'selected' : ''}>MM/DD/YYYY</option>
                  <option value="YYYY-MM-DD" ${s.date_format === 'YYYY-MM-DD' ? 'selected' : ''}>YYYY-MM-DD</option>
                </select>
              </div>
            </div>

            <div class="settings-section">
              <div class="settings-section-title">📅 Calendar</div>

              <div class="settings-row">
                <label>${t('regional_week_starts')}</label>
                <div class="settings-radio-group">
                  <label class="radio-opt">
                    <input type="radio" name="week_starts" value="monday" ${s.week_starts !== 'sunday' ? 'checked' : ''}>
                    <span>${t('regional_monday')}</span>
                  </label>
                  <label class="radio-opt">
                    <input type="radio" name="week_starts" value="sunday" ${s.week_starts === 'sunday' ? 'checked' : ''}>
                    <span>${t('regional_sunday')}</span>
                  </label>
                </div>
              </div>
            </div>

            <div class="settings-section">
              <div class="settings-section-title">${t('regional_units')}</div>
              ${[['temperature', 'regional_temperature_unit'], ['speed', 'regional_speed_unit'], ['pressure', 'regional_pressure_unit']].map(([kind, label]) => `
              <div class="settings-row">
                <label>${t(label)}</label>
                <select id="s-${kind}-unit">
                  ${mvmOS.units.choices(kind).map(c =>
                    `<option value="${c.value}" ${mvmOS.units.preferences()[kind] === c.value ? 'selected' : ''}>${c.label}</option>`
                  ).join('')}
                </select>
              </div>`).join('')}
            </div>

            <div class="settings-section">
              <div class="settings-section-title">${t('regional_title')}</div>

              <div class="settings-row">
                <label>${t('regional_language')}</label>
                <select id="s-language">
                  ${LANGUAGES.map(l =>
                    `<option value="${l.value}" ${s.language === l.value ? 'selected' : ''}>${l.label}</option>`
                  ).join('')}
                </select>
              </div>

              <div class="settings-row">
                <label>${t('regional_currency')}</label>
                <select id="s-currency">
                  ${CURRENCIES.map(c =>
                    `<option value="${c.value}" ${(s.currency || 'EUR') === c.value ? 'selected' : ''}>${c.label}</option>`
                  ).join('')}
                </select>
              </div>
            </div>

          </div>

          <!-- Users panel -->
          <div class="settings-panel ${activeTab==='users'?'active':''}" id="sp-users">
            <div id="users-content"><div class="settings-section-title" style="padding:16px 0 0 2px">${t('loading')}</div></div>
          </div>

          <!-- File Manager panel -->
          <div class="settings-panel ${activeTab==='filemanager'?'active':''}" id="sp-filemanager">
            <div class="settings-section">
              <div class="settings-section-title">${t('fm_title')}</div>

              <div class="settings-row">
                <label>${t('fm_show_hidden')}</label>
                <input type="checkbox" id="s-fm-hidden" ${fm.showHidden ? 'checked' : ''} style="accent-color:var(--accent);width:15px;height:15px;cursor:pointer;">
              </div>
              <div class="settings-row">
                <label>${t('fm_show_permissions')}</label>
                <input type="checkbox" id="s-fm-perms" ${fm.showPerms ? 'checked' : ''} style="accent-color:var(--accent);width:15px;height:15px;cursor:pointer;">
              </div>
              <div class="settings-row">
                <label>${t('fm_show_owner')}</label>
                <input type="checkbox" id="s-fm-owner" ${fm.showOwner ? 'checked' : ''} style="accent-color:var(--accent);width:15px;height:15px;cursor:pointer;">
              </div>
              <div class="settings-row">
                <label>${t('fm_trash_ask')}</label>
                <input type="checkbox" id="s-fm-trash-ask" ${fm.trashAsk !== false ? 'checked' : ''} style="accent-color:var(--accent);width:15px;height:15px;cursor:pointer;">
              </div>
              <div class="settings-row">
                <label>${t('fm_trash_auto_days_label')}</label>
                <select id="s-fm-trash-days" style="background:var(--surface2);border:1px solid var(--border);border-radius:4px;padding:4px 8px;color:var(--text);cursor:pointer;">
                  <option value="0"  ${(fm.trashDays||30)==0  ?'selected':''}>${t('fm_trash_auto_never')}</option>
                  <option value="7"  ${(fm.trashDays||30)==7  ?'selected':''}>${t('fm_trash_auto_7')}</option>
                  <option value="14" ${(fm.trashDays||30)==14 ?'selected':''}>${t('fm_trash_auto_14')}</option>
                  <option value="30" ${(fm.trashDays||30)==30 ?'selected':''}>${t('fm_trash_auto_30')}</option>
                  <option value="60" ${(fm.trashDays||30)==60 ?'selected':''}>${t('fm_trash_auto_60')}</option>
                </select>
              </div>
            </div>

          </div>

          <!-- Default apps panel -->
          <div class="settings-panel ${activeTab==='defaultapps'?'active':''}" id="sp-defaultapps">
            <div class="settings-section">
              <div class="settings-section-title">${t('fa_by_app')}</div>
              <div style="font-size:.82rem;color:var(--text-dim);line-height:1.45;margin-bottom:12px">${t('fa_default_apps_desc')}</div>
              <div id="s-fa-apps"><div style="font-size:.82rem;color:var(--text-dim)">${t('tstore_loading')}</div></div>
            </div>
            <div class="settings-section">
              <div class="settings-section-title">${t('fa_all_types')}</div>
              <input class="s-input" id="s-fa-search" type="text" autocomplete="off" spellcheck="false" placeholder="${t('fa_search_ph')}" style="width:100%;max-width:none;box-sizing:border-box;margin-bottom:10px">
              <div id="s-fa-list"></div>
              <div style="margin-top:12px"><button class="s-btn-sm" id="s-fa-reset" hidden>${t('fa_reset')}</button></div>
            </div>
          </div>

          <!-- Updates panel -->
          <div class="settings-panel ${activeTab==='updates'?'active':''}" id="sp-updates" style="padding:0;overflow:hidden"></div>

          <!-- Start Menu panel -->
          <div class="settings-panel ${activeTab==='startmenu'?'active':''}" id="sp-startmenu"></div>

          <!-- System panel -->
          <div class="settings-panel ${activeTab==='system'?'active':''}" id="sp-system">
            <div class="settings-section">
              <div class="settings-section-title">${t('system_error_reporting')}</div>
              <div class="settings-row">
                <div>
                  <div style="font-weight:500">${t('system_send_error_reports')}</div>
                  <div style="font-size:.8rem;color:var(--text-dim);margin-top:2px">${t('system_error_reports_desc')}</div>
                </div>
                <label class="toggle"><input type="checkbox" id="s-error-reporting"><span class="toggle-slider"></span></label>
              </div>
              <div class="settings-row">
                <div>
                  <div style="font-weight:500">${t('system_analytics')}</div>
                  <div style="font-size:.8rem;color:var(--text-dim);margin-top:2px">${t('system_analytics_desc')}</div>
                </div>
                <label class="toggle"><input type="checkbox" id="s-analytics"><span class="toggle-slider"></span></label>
              </div>
              <div style="font-size:.78rem;color:var(--text-dim);line-height:1.5;margin-top:4px">${t('system_analytics_detail')}</div>
              <div style="font-size:.78rem;color:var(--text);line-height:1.5;margin-top:8px">${t('system_analytics_never')}</div>
              <div style="font-size:.78rem;color:var(--text-dim);line-height:1.5;margin-top:8px">${t('system_analytics_purpose')}</div>
            </div>
            <div class="settings-section">
              <div class="settings-section-title">${t('wiz_settings_title')}</div>
              <div class="settings-row">
                <div>
                  <div style="font-weight:500">${t('wiz_settings_run')}<span class="settings-tab-dot" id="s-wizard-dot" hidden></span></div>
                  <div style="font-size:.8rem;color:var(--text-dim);margin-top:2px" id="s-wizard-desc">${t('wiz_settings_desc')}</div>
                </div>
                <button class="s-btn" id="s-wizard-open">${t('wiz_settings_btn')}</button>
              </div>
            </div>
          </div>

          <!-- Backup panel -->
          <div class="settings-panel ${activeTab==='backup'?'active':''}" id="sp-backup"></div>

          <!-- SSH access panel -->
          <div class="settings-panel ${activeTab==='sshaccess'?'active':''}" id="sp-sshaccess"></div>

          <!-- External APIs panel -->
          <div class="settings-panel ${activeTab==='extapi'?'active':''}" id="sp-extapi"></div>

          <!-- Automations panel -->
          <div class="settings-panel ${activeTab==='automations'?'active':''}" id="sp-automations"></div>

          <!-- Screen Saver panel -->
          <div class="settings-panel ${activeTab==='screensaver'?'active':''}" id="sp-screensaver">
            <div class="settings-section">
              <div class="settings-section-title">${t('ss_title')}</div>
              <div class="settings-row">
                <span>${t('ss_timeout')}</span>
                <select id="ss-timeout">
                  <option value="0">${t('ss_off')}</option>
                  <option value="1">1 ${t('ss_min')}</option>
                  <option value="5">5 ${t('ss_min')}</option>
                  <option value="10">10 ${t('ss_min')}</option>
                  <option value="30">30 ${t('ss_min')}</option>
                </select>
              </div>
              <div class="settings-row">
                <span>${t('ss_require_password')}</span>
                <label class="toggle"><input type="checkbox" id="ss-password"><span class="toggle-slider"></span></label>
              </div>
            </div>
            <div class="settings-section">
              <div class="settings-section-title">${t('ss_type')}</div>
              <div id="ss-accordion" style="display:flex;flex-direction:column;gap:6px"></div>
            </div>
            <div style="margin-top:4px;padding:0 2px">
              <button class="s-btn" id="ss-preview" style="display:inline-flex;align-items:center;gap:8px;padding:8px 18px;font-size:.88rem;font-weight:600;border-radius:var(--radius,8px)"><span aria-hidden="true">▶</span>${t('ss_preview')}</button>
            </div>
          </div>

          <!-- Wallpaper panel -->
          <div class="settings-panel ${activeTab==='wallpaper'?'active':''}" id="sp-wallpaper">
            <div class="settings-section">
              <div class="settings-section-title">${t('wp_title')}</div>
              <div id="wp-accordion" style="display:flex;flex-direction:column;gap:6px"></div>
            </div>
          </div>

          <!-- About panel -->
          <div class="settings-panel ${activeTab==='about'?'active':''}" id="sp-about">
            <div id="about-content" style="padding:8px 0"><div style="color:var(--text-dim);font-size:.85rem">Loading…</div></div>
          </div>

        </div>
      </div>
      </div>
    `;

    updateTimePreviews();
    setInterval(updateTimePreviews, 10000);

    // tab switching
    body.querySelectorAll('.settings-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        body.querySelectorAll('.settings-tab').forEach(t => t.classList.remove('active'));
        body.querySelectorAll('.settings-panel').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        body.querySelector(`#sp-${tab.dataset.tab}`).classList.add('active');
        if (tab.dataset.tab === 'users') renderUsers(body);
        if (tab.dataset.tab === 'updates') renderUpdates(body);
        if (tab.dataset.tab === 'about') renderAbout(body);
        if (tab.dataset.tab === 'display') renderThemePicker(body);
        if (tab.dataset.tab === 'startmenu') renderStartMenu(body);
        if (tab.dataset.tab === 'screensaver') initScreenSaver(body);
        if (tab.dataset.tab === 'wallpaper') initWallpaper(body);
        if (tab.dataset.tab === 'system') renderSystem(body);
        if (tab.dataset.tab === 'backup') renderBackup(body);
        if (tab.dataset.tab === 'sshaccess') renderSshAccess(body);
        if (tab.dataset.tab === 'extapi') renderExtApi(body);
        if (tab.dataset.tab === 'automations') renderAutomations(body);
        if (tab.dataset.tab === 'subscription') {
          renderPremiumDevices();
          if (!premium.pending_invoice) refreshQuote();
        }
      });
    });

    if (activeTab === 'users') renderUsers(body);
    if (activeTab === 'updates') renderUpdates(body);
    if (activeTab === 'about') renderAbout(body);
    if (activeTab === 'display' || !activeTab) renderThemePicker(body);
    if (activeTab === 'startmenu') renderStartMenu(body);
    if (activeTab === 'screensaver') initScreenSaver(body);
    if (activeTab === 'wallpaper') initWallpaper(body);
    if (activeTab === 'system') renderSystem(body);
    if (activeTab === 'backup') renderBackup(body);

    // ── Categories, back and search ─────────────────────────────────────
    const root = body.querySelector('.settings-root');
    const home = root.querySelector('.settings-home');
    const crumb = root.querySelector('.settings-crumb');
    const search = root.querySelector('.settings-search');
    const tabEl = tab => root.querySelector(`.settings-tab[data-tab="${tab}"]`);
    const tabName = tab => tabEl(tab)?.textContent.trim() || tab;
    const catName = c => t(`settings_cat_${c.id}`);
    let lastCat = categoryOf(activeTab);

    const showCategory = cat => {
      lastCat = cat;
      root.dataset.view = 'cat';
      crumb.textContent = `${cat.icon} ${catName(cat)}`;
      root.querySelectorAll('.settings-tab').forEach(el => { el.hidden = !cat.tabs.includes(el.dataset.tab); });
      root.querySelector('.settings-nav').hidden = cat.tabs.length < 2;
    };
    const openTab = tab => {
      tab = resolveTab(tab);
      if (!tabEl(tab)) return;
      search.value = '';
      showCategory(categoryOf(tab));
      if (!tabEl(tab).classList.contains('active')) tabEl(tab).click();
    };
    root._openTab = openTab;

    const drawHome = () => {
      crumb.textContent = '';
      home.innerHTML = `<div class="settings-cats">${CATEGORIES.map(c => {
        const dot = c.tabs.some(tab => tabEl(tab)?.querySelector('.settings-tab-dot:not([hidden])'));
        return `<button class="settings-cat" type="button" data-cat="${c.id}">
          <span class="settings-cat-icon">${c.icon}</span>
          <span class="settings-cat-text">
            <span class="settings-cat-name">${esc(catName(c))}<span class="settings-tab-dot"${dot ? '' : ' hidden'}></span></span>
            <span class="settings-cat-items">${c.tabs.map(tab => esc(tabName(tab).replace(/^\P{L}+/u, ''))).join(' · ')}</span>
          </span>
        </button>`;
      }).join('')}</div>`;
      home.querySelectorAll('.settings-cat').forEach(btn => btn.addEventListener('click', () => {
        const cat = CATEGORIES.find(c => c.id === btn.dataset.cat);
        const current = cat.tabs.find(tab => tabEl(tab).classList.contains('active'));
        openTab(current || cat.tabs[0]);
      }));
    };
    const showHome = () => {
      root.dataset.view = 'home';
      search.value = '';
      drawHome();
    };

    // One entry per distinct label; a label found in the drawn panel keeps
    // its element so the result can scroll to it.
    const searchIndex = () => {
      const out = [];
      CATEGORIES.forEach(cat => cat.tabs.forEach(tab => {
        const seen = new Set();
        const add = (text, el) => {
          text = (text || '').replace(/\s+/g, ' ').trim();
          if (!text || seen.has(text.toLowerCase())) return;
          seen.add(text.toLowerCase());
          out.push({ cat, tab, text, el });
        };
        add(tabName(tab), null);
        const panel = root.querySelector(`#sp-${tab}`);
        panel?.querySelectorAll('.settings-section-title, .settings-row > label:first-child, .settings-row > div:first-child > div:first-child')
          .forEach(el => add(el.firstChild?.nodeType === 3 ? el.firstChild.textContent : el.textContent, el));
        (SEARCH_KEYS[tab] || []).forEach(k => add(t(k), null));
      }));
      return out;
    };
    const drawResults = q => {
      crumb.textContent = '';
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = searchIndex().filter(r => {
        const hay = `${r.text} ${tabName(r.tab)} ${catName(r.cat)}`.toLowerCase();
        return words.every(w => hay.includes(w));
      }).slice(0, 60);
      if (!hits.length) {
        home.innerHTML = `<div class="settings-search-empty">${esc(t('settings_search_none'))}</div>`;
        return;
      }
      home.innerHTML = `<div class="settings-results">${hits.map((r, i) => `
        <button class="settings-result" type="button" data-i="${i}">
          <span class="settings-result-text">${esc(r.text)}</span>
          <span class="settings-result-path">${r.cat.icon} ${esc(catName(r.cat))} › ${esc(tabName(r.tab))}</span>
        </button>`).join('')}</div>`;
      home.querySelectorAll('.settings-result').forEach(btn => btn.addEventListener('click', () => {
        const r = hits[+btn.dataset.i];
        openTab(r.tab);
        // A panel drawn on opening has its labels only after it loads.
        const locate = tries => {
          const panel = root.querySelector(`#sp-${r.tab}`);
          const el = r.el?.isConnected ? r.el : [...(panel?.querySelectorAll('.settings-section-title, label, div') || [])]
            .find(n => n.children.length < 3 && n.textContent.replace(/\s+/g, ' ').trim().startsWith(r.text));
          if (el) {
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
            el.classList.remove('settings-flash');
            void el.offsetWidth;
            el.classList.add('settings-flash');
          } else if (tries > 0) setTimeout(() => locate(tries - 1), 250);
        };
        if (r.text !== tabName(r.tab)) locate(8);
      }));
    };

    search.addEventListener('input', () => {
      const q = search.value.trim();
      if (!q) { showHome(); return; }
      root.dataset.view = 'search';
      drawResults(q);
    });
    search.addEventListener('keydown', e => {
      if (e.key === 'Escape' && search.value) { e.stopPropagation(); showHome(); }
      if (e.key === 'Enter') home.querySelector('.settings-result')?.click();
    });
    root.querySelector('.settings-back').addEventListener('click', showHome);

    if (startHome) showHome();
    else showCategory(lastCat);
    _paintWizardDots(body);

    // ── Subscription ────────────────────────────────────────────────────
    const premStatus = () => body.querySelector('#prem-status');
    const showPremState = state => {
      window.dispatchEvent(new CustomEvent('premium-changed', { detail: state }));
      render(body, s, 'subscription', state);
    };
    const premMsg = (msg, bad) => {
      const el = premStatus();
      if (!el) return;
      el.textContent = msg;
      el.style.color = bad ? '#e05555' : 'var(--text-dim)';
    };
    const premError = validation => {
      if (!validation) return t('subscription_save_failed');
      if (validation.reason === 'unreachable') return t('subscription_unreachable');
      if (validation.reason === 'expired') return t('subscription_expired');
      if (validation.reason === 'seats_full') return t('subscription_seats_full');
      if (validation.reason === 'duplicate') return t('subscription_duplicate');
      return t('subscription_invalid');
    };

    async function renderPremiumDevices() {
      const wrap = body.querySelector('#prem-devices');
      const countEl = body.querySelector('#prem-devices-count');
      if (!wrap) return;
      const res = await fetch('/api/premium/devices').catch(() => null);
      if (!res?.ok) {
        wrap.innerHTML = `<div style="font-size:.82rem;color:var(--text-dim)">${t('subscription_unreachable')}</div>`;
        return;
      }
      const data = await res.json();
      const devices = data.devices || [];
      if (countEl && data.seats) countEl.textContent = `(${devices.length}/${data.seats})`;
      if (!devices.length) {
        wrap.innerHTML = `<div style="font-size:.82rem;color:var(--text-dim)">${t('subscription_devices_none')}</div>`;
        return;
      }
      wrap.innerHTML = devices.map(d => {
        const here = d.device_id === data.this_device;
        const name = d.name || t('subscription_device_unnamed');
        const flagged = d.duplicates > 0;
        return `
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:9px 12px;margin-bottom:8px">
            <div style="flex:1;min-width:150px">
              <div style="font-size:.88rem">${name}${here ? ` <span style="color:var(--accent);font-size:.76rem;white-space:nowrap">${t('subscription_device_this')}</span>` : ''}</div>
              <div style="font-size:.75rem;color:var(--text-dim);margin-top:2px">${t('subscription_device_last_seen', {date: formatDate(d.last_seen, s.date_format, s.timezone)})}</div>
              ${flagged ? `<div style="font-size:.75rem;color:color-mix(in srgb,#e0a355 35%,var(--text,#c9d1d9));margin-top:2px">${t('subscription_device_conflicts', {count: d.duplicates})}</div>` : ''}
            </div>
            ${here ? '' : `<button class="s-btn-sm prem-release" data-device="${d.device_id}">${t('subscription_device_release')}</button>`}
          </div>`;
      }).join('');
      wrap.querySelectorAll('.prem-release').forEach(btn => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          await fetch('/api/premium/devices/release', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({device_id: btn.dataset.device}),
          }).catch(() => null);
          renderPremiumDevices();
        });
      });
    }
    if (activeTab === 'subscription') renderPremiumDevices();

    // Premium content delivery status — separate from the licence badge
    // above, and from #prem-recheck (which only re-validates the licence).
    // The count on the button itself always reflects the server's last
    // recorded outcome per app, so it is accurate without opening the
    // panel; opening it (or pressing its own recheck button) fetches/
    // re-fetches anything missing right now instead of waiting for the
    // next heartbeat.
    async function renderPremiumContent(opts) {
      opts = opts || {};
      const btn = body.querySelector('#prem-content-btn');
      const countEl = body.querySelector('#prem-content-count');
      const panel = body.querySelector('#prem-content-panel');
      if (!btn || !panel) return;
      if (opts.open || opts.recheck) {
        panel.style.display = 'block';
        panel.innerHTML = `<div style="font-size:.82rem;color:var(--text-dim)">${t('subscription_checking')}</div>`;
      }
      const res = opts.recheck
        ? await fetch('/api/premium/content/recheck', {method: 'POST'}).catch(() => null)
        : await fetch('/api/premium/content').catch(() => null);
      const data = res?.ok ? await res.json() : null;
      if (!data) {
        if (opts.open || opts.recheck) panel.innerHTML = `<div style="font-size:.82rem;color:var(--text-dim)">${t('subscription_unreachable')}</div>`;
        return;
      }
      if (countEl) countEl.textContent = `(${data.delivered}/${data.total})`;
      if (!(opts.open || opts.recheck)) return;
      if (!data.apps.length) {
        panel.innerHTML = `<div style="font-size:.82rem;color:var(--text-dim)">${t('subscription_content_none')}</div>`;
        return;
      }
      panel.innerHTML = `
        <div style="font-size:.82rem;color:var(--text-dim);line-height:1.45;margin-bottom:10px">${t('subscription_content_desc')}</div>
        ${data.apps.map(a => `
          <div style="display:flex;align-items:center;gap:10px;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:9px 12px;margin-bottom:8px">
            <span style="color:${a.delivered ? 'var(--accent)' : '#e05555'}">${a.delivered ? '✓' : '✕'}</span>
            <div style="flex:1;min-width:120px">
              <div style="font-size:.88rem">${esc(a.name)}</div>
              <div style="font-size:.75rem;color:var(--text-dim);margin-top:2px">${a.delivered ? t('subscription_content_ok') : t('subscription_content_missing')}${a.checked_at ? ' · ' + t('subscription_content_last_checked', {date: formatDate(a.checked_at, s.date_format, s.timezone)}) : ''}</div>
            </div>
          </div>`).join('')}
        <button class="s-btn-sm" id="prem-content-recheck-btn" style="margin-top:4px">${t('subscription_content_recheck')}</button>
      `;
      panel.querySelector('#prem-content-recheck-btn')?.addEventListener('click', async e => {
        e.target.disabled = true;
        await renderPremiumContent({recheck: true});
      });
    }
    if (activeTab === 'subscription' && isPremium) renderPremiumContent({});
    body.querySelector('#prem-content-btn')?.addEventListener('click', () => {
      const panel = body.querySelector('#prem-content-panel');
      // Opening it always does the real check (asks mvmos.org, re-fetches
      // anything missing) — no separate "now actually check" step to miss.
      if (panel.style.display === 'none') renderPremiumContent({open: true, recheck: true});
      else panel.style.display = 'none';
    });

    body.querySelector('#prem-save')?.addEventListener('click', async e => {
      const input = body.querySelector('#prem-key');
      const key = input.value.trim();
      if (!key) { premMsg(t('subscription_key_required'), true); return; }
      e.target.disabled = true;
      premMsg(t('subscription_checking'));
      const res = await fetch('/api/premium/license', {
        method: 'PUT', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({license_key: key}),
      }).catch(() => null);
      const data = res?.ok ? await res.json() : null;
      if (!data) { premMsg(t('subscription_save_failed'), true); e.target.disabled = false; return; }
      if (data.status === 'premium') {
        showPremState(data);
        premMsg(t('subscription_downloading'));
        // Don't just wait on the background sync task the license save
        // just kicked off — actively (and visibly) fetch/confirm every
        // app's content right now, open to show the result. This is what
        // makes the count trustworthy even if that background task never
        // finishes (a restart, a crash, anything) — the button itself just
        // did the real check.
        await renderPremiumContent({open: true, recheck: true});
        return;
      }
      showPremState(data);
      premMsg(premError(data.validation), true);
    });

    body.querySelector('#prem-recheck')?.addEventListener('click', async e => {
      e.target.disabled = true;
      premMsg(t('subscription_checking'));
      const res = await fetch('/api/premium?refresh=true').catch(() => null);
      const data = res?.ok ? await res.json() : null;
      if (!data) { premMsg(t('subscription_unreachable'), true); e.target.disabled = false; return; }
      showPremState(data);
      if (data.status !== 'premium') premMsg(t('subscription_expired'), true);
    });

    body.querySelector('#prem-remove')?.addEventListener('click', async e => {
      e.target.disabled = true;
      const res = await fetch('/api/premium/license', {method: 'DELETE'}).catch(() => null);
      const data = res?.ok ? await res.json() : null;
      if (!data) { premMsg(t('subscription_remove_failed'), true); e.target.disabled = false; return; }
      showPremState(data);
    });

    // ── Buy / renew with Bitcoin ────────────────────────────────────────

    // Live price/expiry preview — recalculated on every plan/devices change,
    // never mints anything (that only happens on the #btc-start click below).
    // The pay button stays disabled until a quote has loaded successfully,
    // so nobody can pay before seeing what it costs and what it does to
    // their expiry date.
    let _quoteToken = 0;
    async function refreshQuote() {
      const quoteEl = body.querySelector('#btc-quote');
      const startBtn = body.querySelector('#btc-start');
      if (!quoteEl || !startBtn) return;
      const myToken = ++_quoteToken;
      startBtn.disabled = true;
      quoteEl.textContent = t('btc_pay_quote_loading');
      const plan = body.querySelector('#btc-plan').value;
      const seats = parseInt(body.querySelector('#btc-seats')?.value || '1', 10);
      const res = await fetch('/api/premium/btc/quote', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({plan, seats, renew: isPremium}),
      }).catch(() => null);
      if (myToken !== _quoteToken) return; // a newer selection is already loading
      const data = res?.ok ? await res.json() : null;
      if (!data) { quoteEl.textContent = t('btc_pay_unreachable'); return; }
      const priceLine = t('btc_pay_quote_price', {
        usd: data.usd_price.toFixed(2), sats: data.amount_sats.toLocaleString(),
      });
      const detailLines = [];
      if (data.reseat && data.remaining_days_old > 0) {
        detailLines.push(t('btc_pay_quote_reseat', {
          remaining: data.remaining_days_old,
          old_seats: premium.seats || 1,
          converted: data.converted_days_old,
          new_seats: seats,
          delta: (data.delta_days >= 0 ? '+' : '') + data.delta_days,
        }));
      }
      detailLines.push(t('btc_pay_quote_until', {
        date: formatDate(data.new_valid_until, s.date_format, s.timezone),
      }));
      quoteEl.innerHTML = `
        <div style="font-size:1.05rem;font-weight:700">${priceLine}</div>
        ${detailLines.map(l => `<div style="color:var(--text-dim);margin-top:2px">${l}</div>`).join('')}
      `;
      startBtn.disabled = false;
    }
    body.querySelector('#btc-plan')?.addEventListener('change', refreshQuote);
    body.querySelector('#btc-seats')?.addEventListener('change', refreshQuote);
    // Skipped when a payment is already outstanding — the purchase controls
    // this would populate are about to be hidden by showBtcInvoice() below.
    if (activeTab === 'subscription' && !premium.pending_invoice) refreshQuote();

    // Keeps the in-memory history list's status in step with what the poll
    // just learned, so it doesn't sit showing "pending" until the Settings
    // window is closed and reopened (the same class of staleness as the
    // brand-new-invoice case above, just for a status change instead).
    function updateHistoryStatus(invoiceId, status, details) {
      const entry = (premium.invoice_history || []).find(inv => inv.invoice_id === invoiceId);
      if (entry) Object.assign(entry, details || {}, {status});
      renderBtcHistory();
    }

    // Hidden the whole time a payment is outstanding, so plan/devices can't
    // be picked (and paid for a second time) while one is already in
    // flight — the only way back to it is that payment resolving.
    function setPurchaseControlsVisible(visible) {
      const el = body.querySelector('#btc-purchase-controls');
      if (el) el.style.display = visible ? '' : 'none';
    }

    function formatMMSS(ms) {
      const total = Math.max(0, Math.floor(ms / 1000));
      const m = Math.floor(total / 60), s = total % 60;
      return m + ':' + String(s).padStart(2, '0');
    }

    function stopWaitingClock() {
      if (window._btcWaitTimer) { clearInterval(window._btcWaitTimer); window._btcWaitTimer = null; }
    }

    function startWaitingClock(sinceIso) {
      stopWaitingClock();
      const elapsedEl = body.querySelector('#btc-waiting-elapsed');
      if (!elapsedEl) return;
      const since = new Date(sinceIso).getTime();
      const tick = () => { elapsedEl.textContent = t('btc_pay_waiting', {time: formatMMSS(Date.now() - since)}); };
      tick();
      window._btcWaitTimer = setInterval(tick, 1000);
    }

    // `lockControls` distinguishes "this is the one real payment currently
    // outstanding" (fresh from #btc-start, or resumed because it's
    // premium.pending_invoice) from "just peeking at an old row from
    // history" — only the former should hide the purchase controls. Peeking
    // at a stray unpaid invoice from an hour ago shouldn't block starting a
    // new purchase, and its only exit shouldn't be the destructive Cancel
    // button (that's what actually sent a real cancel request to mvmos.org
    // when someone clicked it just meaning "close this").
    // Shows what's actually arrived at the address so far against what's
    // needed, whenever it's short — the only way to tell "you sent less
    // than asked, send the rest to this same address" from "nothing sent
    // yet". Also remembers the figure on the box itself so the cancel
    // button can warn before discarding access to an address that already
    // has real sats sitting on it.
    function updateReceivedLine(box, amountSats, receivedSats) {
      const el = body.querySelector('#btc-received');
      box.dataset.receivedSats = receivedSats || 0;
      if (el) {
        if (receivedSats > 0 && receivedSats < amountSats) {
          el.textContent = t('btc_pay_underpaid', {
            received: receivedSats.toLocaleString(),
            remaining: (amountSats - receivedSats).toLocaleString(),
          });
        } else {
          el.textContent = '';
        }
      }
      // Cancelling is only meaningful before anything has actually moved —
      // once even a partial, unconfirmed amount has landed at the address,
      // "cancel" can't undo that, and disabling it here is what stops it
      // from being mistaken for a safe way to just close the box (see the
      // history-row Close button for that instead).
      const cancelBtn = body.querySelector('#btc-cancel');
      if (cancelBtn) {
        cancelBtn.disabled = receivedSats > 0;
        cancelBtn.title = receivedSats > 0 ? t('btc_pay_cancel_disabled_hint') : '';
      }
    }

    function updateTransactionLine(txid) {
      const el = body.querySelector('#btc-transaction');
      if (!el) return;
      el.textContent = txid ? t('btc_pay_transaction', {txid}) : '';
      el.style.display = txid ? 'block' : 'none';
    }

    function showBtcInvoice(data, initialStatus, opts) {
      const lockControls = !(opts && opts.lockControls === false);
      if (lockControls) setPurchaseControlsVisible(false);
      const box = body.querySelector('#btc-invoice');
      box.style.display = 'block';
      box.dataset.invoiceId = data.invoice_id;
      const closedInvoice = initialStatus === 'cancelled' || initialStatus === 'paid';
      body.querySelector('#btc-cancel').style.display = closedInvoice ? 'none' : '';
      body.querySelector('#btc-close').style.display = closedInvoice || !lockControls ? '' : 'none';
      body.querySelector('#btc-send-label').textContent = closedInvoice
        ? (initialStatus === 'cancelled' ? t('btc_pay_status_cancelled') : t('btc_pay_paid'))
        : t('btc_pay_send', {amount: data.amount_sats});
      body.querySelector('#btc-address').textContent = data.address;
      body.querySelector('#btc-address').dataset.invoiceId = data.invoice_id;
      // A short, non-secret reference lets support find the private invoice
      // without asking the buyer for a wallet's sending address.
      body.querySelector('#btc-payment-reference').textContent = t('btc_pay_reference', {
        reference: data.invoice_id.slice(0, 12),
      });
      const qr = body.querySelector('#btc-qr');
      qr.style.display = closedInvoice ? 'none' : '';
      if (!closedInvoice) {
        const btcAmount = (data.amount_sats / 100000000).toFixed(8);
        const uri = `bitcoin:${data.address}?amount=${btcAmount}`;
        qr.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(uri)}`;
      }
      const statusEl = body.querySelector('#btc-status');
      statusEl.textContent = initialStatus === 'paid' ? t('btc_pay_paid')
        : initialStatus === 'cancelled' ? t('btc_pay_status_cancelled')
        : initialStatus === 'seen' ? t('btc_pay_seen') : t('btc_pay_pending');
      updateReceivedLine(box, data.amount_sats, data.received_sats || 0);
      updateTransactionLine(data.txid);
      if (window._btcPollTimer) clearInterval(window._btcPollTimer);
      stopWaitingClock();
      if (closedInvoice) {
        body.querySelector('#btc-waiting-elapsed').textContent = '';
        return;
      }
      if (data.created_local_at) startWaitingClock(data.created_local_at);

      window._btcPollTimer = setInterval(async () => {
        const r = await fetch('/api/premium/btc/invoice/' + data.invoice_id).catch(() => null);
        const st = r?.ok ? await r.json() : null;
        if (!st) { statusEl.textContent = t('btc_pay_unreachable'); return; }
        if (st.amount_sats) updateReceivedLine(box, st.amount_sats, st.received_sats || 0);
        updateTransactionLine(st.txid);
        if (st.status === 'seen') {
          statusEl.textContent = t('btc_pay_seen');
          updateHistoryStatus(data.invoice_id, 'seen', {received_sats: st.received_sats || 0, txid: st.txid});
        } else if (st.status === 'paid') {
          statusEl.textContent = t('btc_pay_paid');
          clearInterval(window._btcPollTimer);
          stopWaitingClock();
          updateHistoryStatus(data.invoice_id, 'paid', {received_sats: st.received_sats || 0, txid: st.txid});
          if (st.premium) showPremState(st.premium);
        } else if (st.status === 'cancelled') {
          // Cancelled from elsewhere (another tab/session) while this one
          // was still polling — drop the box here too, and let purchasing
          // happen again.
          clearInterval(window._btcPollTimer);
          stopWaitingClock();
          box.style.display = 'none';
          if (lockControls) setPurchaseControlsVisible(true);
          updateHistoryStatus(data.invoice_id, 'cancelled');
        } else {
          statusEl.textContent = t('btc_pay_pending');
        }
      }, 5000);
    }

    body.querySelector('#btc-cancel')?.addEventListener('click', async e => {
      const btn = e.target;
      const invoiceId = body.querySelector('#btc-address')?.dataset.invoiceId;
      if (!invoiceId) return;
      btn.disabled = true;
      const res = await fetch(`/api/premium/btc/invoice/${invoiceId}/cancel`, {method: 'POST'}).catch(() => null);
      if (!res?.ok) { btn.disabled = false; premMsg(t('btc_pay_unreachable'), true); return; }
      if (window._btcPollTimer) clearInterval(window._btcPollTimer);
      stopWaitingClock();
      body.querySelector('#btc-invoice').style.display = 'none';
      setPurchaseControlsVisible(true);
      updateHistoryStatus(invoiceId, 'cancelled');
    });

    // Dismiss a peeked-at (not currently outstanding) invoice without
    // cancelling it — only shown when showBtcInvoice was called with
    // lockControls:false, i.e. from clicking an old row in the history list.
    body.querySelector('#btc-close')?.addEventListener('click', () => {
      if (window._btcPollTimer) clearInterval(window._btcPollTimer);
      stopWaitingClock();
      body.querySelector('#btc-invoice').style.display = 'none';
    });

    body.querySelector('#btc-start')?.addEventListener('click', async e => {
      const btn = e.target;
      btn.disabled = true;
      const plan = body.querySelector('#btc-plan').value;
      const seats = parseInt(body.querySelector('#btc-seats')?.value || '1', 10);
      const res = await fetch('/api/premium/btc/invoice', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({plan, seats, renew: isPremium}),
      }).catch(() => null);
      const data = res?.ok ? await res.json() : null;
      btn.disabled = false;
      if (!data) { premMsg(t('btc_pay_unreachable'), true); return; }
      // The backend already recorded this as pending_invoice and in its own
      // invoice_history the moment it minted the invoice — mirror both here
      // too, so the list (and the isCurrent check a click on this exact row
      // does) reflect it right away instead of only after the Settings
      // window is closed and reopened.
      const historyEntry = {...data, status: 'pending', created_local_at: new Date().toISOString()};
      premium.pending_invoice = historyEntry;
      premium.invoice_history = premium.invoice_history || [];
      premium.invoice_history.unshift(historyEntry);
      showBtcInvoice(historyEntry, 'pending');
      renderBtcHistory();
    });

    // Resume a payment that was already waiting when this panel opened —
    // it lives in premium.pending_invoice on the backend, not just in this
    // tab, so a reload finds it exactly where it was left. This also keeps
    // the purchase controls hidden (via showBtcInvoice) on reopen, so a
    // second purchase can't be started while one is still outstanding.
    if (premium.pending_invoice) {
      showBtcInvoice(premium.pending_invoice, premium.pending_invoice.status);
    }

    function renderBtcHistory() {
      const wrap = body.querySelector('#btc-history');
      if (!wrap) return;
      const list = premium.invoice_history || [];
      if (!list.length) {
        wrap.innerHTML = `<div style="font-size:.82rem;color:var(--text-dim)">${t('btc_pay_history_none')}</div>`;
        return;
      }
      const statusLabel = st => st === 'paid' ? t('btc_pay_status_paid')
        : st === 'seen' ? t('btc_pay_status_seen')
        : st === 'cancelled' ? t('btc_pay_status_cancelled')
        : t('btc_pay_status_pending');
      const statusColor = st => st === 'paid' ? 'var(--accent)'
        : st === 'seen' ? '#e0a355'
        : st === 'cancelled' ? '#e05555'
        : 'var(--text-dim)';
      wrap.innerHTML = list.map((inv, idx) => {
        const when = formatDate(inv.paid_at || inv.created_local_at, s.date_format, s.timezone);
        const planLabel = inv.plan === 'yearly' ? t('btc_pay_plan_yearly') : t('btc_pay_plan_monthly');
        // Pending/seen rows keep the address accessible. A paid row has a
        // password-gated recovery control instead, so an accidentally removed
        // local licence can be restored without exposing it in the history.
        const clickable = inv.status !== 'paid';
        const recovery = inv.status === 'paid'
          ? `<button class="s-btn-sm btc-recover-license" data-idx="${idx}">${t('btc_pay_recover_license')}</button>
             <div class="btc-recovery-result" style="display:none;flex-basis:100%;font-family:var(--mono,monospace);font-size:.78rem;word-break:break-all"></div>`
          : '';
        return `<div class="${clickable ? 'btc-history-row' : ''}" data-idx="${idx}"
            style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:8px 12px;margin-bottom:6px;font-size:.82rem;${clickable ? 'cursor:pointer' : ''}">
          <div style="flex:1">${planLabel} — ${inv.amount_sats} sats${clickable ? ' · ' + t('btc_pay_history_show_address') : ''}</div>
          <div style="color:var(--text-dim)">${when}</div>
          <div style="color:${statusColor(inv.status)};font-weight:600;min-width:60px;text-align:right">${statusLabel(inv.status)}</div>
          ${recovery}
        </div>`;
      }).join('');
      wrap.querySelectorAll('.btc-history-row').forEach(row => {
        row.addEventListener('click', () => {
          const inv = list[parseInt(row.dataset.idx, 10)];
          if (!inv) return;
          // Only the invoice the backend is actually still tracking as
          // outstanding gets to lock the purchase controls — any other
          // pending-looking row here is just a stray nobody ever paid or
          // came back to, and peeking at it shouldn't block starting a
          // fresh purchase.
          const isCurrent = premium.pending_invoice && premium.pending_invoice.invoice_id === inv.invoice_id;
          showBtcInvoice(inv, inv.status, {lockControls: !!isCurrent});
        });
      });
      wrap.querySelectorAll('.btc-recover-license').forEach(btn => {
        btn.addEventListener('click', async e => {
          e.stopPropagation();
          const inv = list[parseInt(btn.dataset.idx, 10)];
          if (!inv) return;
          const password = await mvmOS.confirmPassword(t('btc_pay_recover_license'), t('subscription_reveal_desc'));
          if (!password) return;
          btn.disabled = true;
          btn.textContent = t('btc_pay_recovering_license');
          const res = await fetch('/api/premium/btc/invoice/' + inv.invoice_id + '/license').catch(() => null);
          const data = res?.ok ? await res.json() : null;
          const result = btn.parentElement.querySelector('.btc-recovery-result');
          if (!data?.license_key) {
            btn.disabled = false;
            btn.textContent = t('btc_pay_recover_license');
            result.textContent = t('btc_pay_recovery_failed');
            result.style.display = 'block';
            result.style.color = '#e05555';
            return;
          }
          result.textContent = t('btc_pay_license_recovered', {license: data.license_key});
          result.style.display = 'block';
          result.style.color = 'var(--accent)';
        });
      });
    }
    renderBtcHistory();

    body.querySelector('#btc-history-toggle')?.addEventListener('click', e => {
      const histEl = body.querySelector('#btc-history');
      const show = histEl.style.display === 'none';
      histEl.style.display = show ? 'block' : 'none';
      e.target.textContent = show ? t('btc_pay_history_hide') : t('btc_pay_history_show');
    });

    body.querySelector('#btc-copy')?.addEventListener('click', () => {
      const btn = body.querySelector('#btc-copy');
      navigator.clipboard?.writeText(body.querySelector('#btc-address').textContent);
      const orig = btn.textContent;
      btn.textContent = t('btc_pay_copied');
      setTimeout(() => { btn.textContent = orig; }, 1500);
    });

    // ── Reveal the stored code (for pasting into another installation) ────
    body.querySelector('#prem-reveal')?.addEventListener('click', async () => {
      const password = await mvmOS.confirmPassword(t('subscription_reveal'), t('subscription_reveal_desc'));
      if (!password) return;
      const res = await fetch('/api/premium/license/reveal').catch(() => null);
      const data = res?.ok ? await res.json() : null;
      if (!data) return;
      body.querySelector('#prem-full-code').textContent = data.license_key;
      body.querySelector('#prem-reveal-box').style.display = 'block';
    });

    body.querySelector('#prem-reveal-copy')?.addEventListener('click', () => {
      const btn = body.querySelector('#prem-reveal-copy');
      navigator.clipboard?.writeText(body.querySelector('#prem-full-code').textContent);
      const orig = btn.textContent;
      btn.textContent = t('btc_pay_copied');
      setTimeout(() => { btn.textContent = orig; }, 1500);
    });

    if (activeTab === 'sshaccess') renderSshAccess(body);
    if (activeTab === 'extapi') renderExtApi(body);
    if (activeTab === 'automations') renderAutomations(body);

    // Display — auto-save on slider change
    const iconSlider = body.querySelector('#s-icon-size');
    const textSlider = body.querySelector('#s-text-size');
    const prevIcon   = body.querySelector('#prev-icon');
    const prevText   = body.querySelector('#prev-text');

    const ICON_FONT_PREVIEW = ['1.1rem','1.4rem','1.8rem','2.3rem','2.9rem'];
    const TEXT_PREVIEW      = ['11px','12.5px','14px','15.5px','17px'];

    iconSlider.addEventListener('input', () => {
      const i = parseInt(iconSlider.value) - 1;
      prevIcon.style.fontSize = ICON_FONT_PREVIEW[i];
      saveDisplay({ icon_size: iconSlider.value, text_size: textSlider.value });
    });
    textSlider.addEventListener('input', () => {
      const i = parseInt(textSlider.value) - 1;
      prevText.style.fontSize = TEXT_PREVIEW[i];
      saveDisplay({ icon_size: iconSlider.value, text_size: textSlider.value });
    });

    prevIcon.style.fontSize = ICON_FONT_PREVIEW[parseInt(iconSlider.value) - 1];
    prevText.style.fontSize = TEXT_PREVIEW[parseInt(textSlider.value) - 1];

    const refreshInput = body.querySelector('#s-widget-refresh');
    if (refreshInput) {
      refreshInput.addEventListener('change', () => {
        const val = Math.max(1, parseInt(refreshInput.value) || 3);
        refreshInput.value = val;
        saveSettings({ widget_refresh: val });
      });
    }

    const singleClick = body.querySelector('#s-single-click');
    if (singleClick) {
      singleClick.addEventListener('change', () => {
        saveSettings({ single_click: singleClick.checked });
      });
    }
    const mobileFullscreen = body.querySelector('#s-mobile-fullscreen');
    if (mobileFullscreen) {
      mobileFullscreen.addEventListener('change', () => {
        saveSettings({ mobile_fullscreen: mobileFullscreen.checked });
      });
    }
    const disableSoftwareKeyboard = body.querySelector('#s-disable-software-keyboard');
    if (disableSoftwareKeyboard) {
      disableSoftwareKeyboard.addEventListener('change', () => {
        saveDisplay({ disable_software_keyboard: disableSoftwareKeyboard.checked });
      });
    }
    ['double_tap','triple_tap','2finger_tap','3finger_tap','2finger_swipe_down','2finger_swipe_up'].forEach(key => {
      const sel = body.querySelector(`#s-gesture-${key}`);
      if (sel) sel.addEventListener('change', () => saveSettings({ ['gesture_'+key]: sel.value }));
    });

    // Regional — auto-save on any change (debounced for selects)
    let regionalTimer;
    const saveRegional = () => {
      clearTimeout(regionalTimer);
      regionalTimer = setTimeout(() => {
        saveSettings({
          timezone:    body.querySelector('#s-timezone').value,
          time_format: body.querySelector('input[name="time_format"]:checked').value,
          date_format: body.querySelector('#s-date-format').value,
          show_date:   body.querySelector('#s-show-date').checked,
          week_starts: body.querySelector('input[name="week_starts"]:checked').value,
          language:    body.querySelector('#s-language').value,
          currency:    body.querySelector('#s-currency').value,
          temperature_unit: body.querySelector('#s-temperature-unit').value,
          speed_unit:  body.querySelector('#s-speed-unit').value,
          pressure_unit: body.querySelector('#s-pressure-unit').value,
        });
      }, 400);
    };
    body.querySelector('#s-timezone').addEventListener('change', saveRegional);
    body.querySelector('#s-date-format').addEventListener('change', saveRegional);
    body.querySelectorAll('input[name="time_format"]').forEach(el => el.addEventListener('change', saveRegional));
    body.querySelectorAll('input[name="week_starts"]').forEach(el => el.addEventListener('change', saveRegional));
    body.querySelector('#s-show-date').addEventListener('change', saveRegional);
    body.querySelector('#s-language').addEventListener('change', saveRegional);
    body.querySelector('#s-currency').addEventListener('change', saveRegional);
    ['temperature', 'speed', 'pressure'].forEach(kind => body.querySelector(`#s-${kind}-unit`).addEventListener('change', saveRegional));

    // File Manager — instant
    body.querySelector('#s-fm-hidden').addEventListener('change', e => {
      saveFMPrefs({ ...loadFMPrefs(), showHidden: e.target.checked });
    });
    body.querySelector('#s-fm-perms').addEventListener('change', e => {
      saveFMPrefs({ ...loadFMPrefs(), showPerms: e.target.checked });
    });
    body.querySelector('#s-fm-owner').addEventListener('change', e => {
      saveFMPrefs({ ...loadFMPrefs(), showOwner: e.target.checked });
    });
    body.querySelector('#s-fm-trash-ask').addEventListener('change', e => {
      saveFMPrefs({ ...loadFMPrefs(), trashAsk: e.target.checked });
    });
    body.querySelector('#s-fm-trash-days').addEventListener('change', e => {
      saveFMPrefs({ ...loadFMPrefs(), trashDays: parseInt(e.target.value) });
    });
    renderFileAssoc(body);
  }

  // Default apps: first which app opens what, then the types to change.
  // Without a search, types with the same choices and the same app share one
  // row and a change applies to the row; a search shows each matching type on
  // its own row, and an extension nothing claims yet can be given an app.
  async function renderFileAssoc(body) {
    const apps = body.querySelector('#s-fa-apps');
    const list = body.querySelector('#s-fa-list');
    const search = body.querySelector('#s-fa-search');
    const reset = body.querySelector('#s-fa-reset');
    if (!list || typeof FileAssoc === 'undefined') return;
    const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const table = await FileAssoc.table();

    const byApp = [];
    for (const r of table) {
      const h = r.candidates.find(c => c.id === r.current);
      if (!h) continue;
      let a = byApp.find(x => x.id === h.id);
      if (!a) byApp.push(a = { ...h, types: [] });
      a.types.push(r);
    }
    apps.innerHTML = byApp.map(a => `
      <div style="display:flex;gap:12px;align-items:flex-start;padding:10px 12px;border:1px solid var(--border);border-radius:8px;margin-bottom:8px;background:var(--surface2)">
        <div style="font-size:1.4rem;line-height:1">${esc(a.icon)}</div>
        <div style="flex:1;min-width:0">
          <div style="font-weight:600;font-size:.88rem;margin-bottom:6px">${esc(a.name)}</div>
          <div style="display:flex;flex-wrap:wrap;gap:5px">${a.types.map(r => `
            <button class="s-btn-sm" data-fa-ext="${esc(r.ext)}" title="${esc(r.chosen ? t('fa_your_choice') : '')}"
              style="padding:2px 8px;font-size:.78rem;${r.chosen ? 'border-color:var(--accent);color:var(--accent)' : ''}">.${esc(r.ext)}</button>`).join('')}
          </div>
        </div>
      </div>`).join('');
    apps.querySelectorAll('[data-fa-ext]').forEach(b => b.addEventListener('click', () => {
      search.value = b.dataset.faExt;
      drawList();
      search.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }));

    async function drawList() {
      const q = search.value.trim().toLowerCase().replace(/^\.+/, '');
      let rows;
      if (q) {
        rows = table.filter(r => r.ext.includes(q)).map(r => ({ ...r, exts: [r.ext] }));
        if (/^[a-z0-9][a-z0-9.+_-]{0,15}$/.test(q) && !rows.some(r => r.ext === q))
          rows.unshift({ ...(await FileAssoc.row(q)), exts: [q] });
      } else {
        rows = [];
        for (const r of table) {
          const key = r.current + '|' + r.candidates.map(c => c.id).join(',') + '|' + r.default;
          const row = rows.find(x => x.key === key);
          if (row) row.exts.push(r.ext); else rows.push({ key, exts: [r.ext], ...r });
        }
      }
      list.innerHTML = rows.map((r, i) => `
        <div class="settings-row" style="gap:12px;align-items:flex-start">
          <label style="flex:1;min-width:0;line-height:1.5;word-break:break-word">${r.exts.map(e => '.' + esc(e)).join(' ')}</label>
          <select class="s-select" data-fa-row="${i}" style="width:250px;max-width:55%;flex-shrink:0">
            ${r.current ? '' : `<option value="" selected>${esc(t('fa_none'))}</option>`}
            ${r.candidates.map(c => `<option value="${esc(c.id)}" ${c.id === r.current ? 'selected' : ''}>${esc(c.icon)} ${esc(c.id === r.default ? t('fa_default_suffix', { name: c.name }) : c.name)}</option>`).join('')}
          </select>
        </div>`).join('');
      list.querySelectorAll('select[data-fa-row]').forEach(sel => sel.addEventListener('change', async () => {
        await FileAssoc.setDefault(rows[+sel.dataset.faRow].exts, sel.value);
        renderFileAssoc(body);
      }));
    }
    await drawList();
    search.oninput = drawList;
    reset.hidden = !table.some(r => r.chosen);
    reset.onclick = async () => { await FileAssoc.resetAll(); search.value = ''; renderFileAssoc(body); };
  }

  function _bkSchedLabel(key) {
    const hour12 = (window._vosSettings?.time_format || '24') === '12';
    const time = new Date(2000, 0, 1, 3, 0).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12 });
    return t(key).replace('{time}', time);
  }

  async function renderBackup(body) {
    const panel = body.querySelector('#sp-backup');

    async function loadList() {
      const listEl = panel.querySelector('#bk-list');
      listEl.innerHTML = `<div style="color:var(--text-dim);font-size:.85rem">${t('loading')}</div>`;
      try {
        const res = await fetch('/api/backup/list');
        const backups = await res.json();
        if (!backups.length) {
          listEl.innerHTML = `<div style="color:var(--text-dim);font-size:.85rem">${t('backup_none')}</div>`;
          return;
        }
        listEl.innerHTML = backups.map(b => {
          if (b.unreachable) {
            return `<div style="background:var(--surface2);border-radius:8px;padding:10px 12px;margin-bottom:8px;color:#e05555;font-size:.82rem">${esc(b.location_label)}: ${t('backup_place_unreachable')}</div>`;
          }
          const date = new Date(b.created_at * 1000).toLocaleString();
          const mb = (b.size / 1024 / 1024).toFixed(1);
          return `
            <div style="background:var(--surface2);border-radius:8px;padding:10px 12px;margin-bottom:8px" data-file="${esc(b.filename)}" data-loc="${esc(b.location)}">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <div style="flex:1;min-width:0">
                  <div style="font-family:monospace;font-size:.85rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(b.filename)}</div>
                  <div style="font-size:.75rem;color:var(--text-dim);margin-top:3px">${date} &middot; ${mb} MB &middot; ${b.type === 'shared' ? '🔗' : '🖥️'} ${esc(b.location_label)}</div>
                </div>
                ${b.type === 'server' ? `<div style="display:flex;gap:6px;flex-shrink:0">
                  <a class="s-btn-sm bk-download" href="/api/backup/download/${encodeURIComponent(b.filename)}?loc=${encodeURIComponent(b.location)}" download>${t('backup_download')}</a>
                  <button class="s-btn-sm s-btn-danger bk-del">${t('users_delete')}</button>
                </div>` : ''}
              </div>
            </div>`;
        }).join('');
        listEl.querySelectorAll('.bk-download').forEach(link => {
          link.addEventListener('click', async event => {
            event.preventDefault();
            try {
              // fetch handles the administrator challenge before downloading.
              const res = await fetch(link.href);
              if (!res.ok) return;
              const url = URL.createObjectURL(await res.blob());
              const download = document.createElement('a');
              download.href = url;
              download.download = link.closest('[data-file]').dataset.file + '.zip';
              download.click();
              setTimeout(() => URL.revokeObjectURL(url), 60000);
            } catch (_) {
              mvmOS.toast(t('backup_load_failed'));
            }
          });
        });
        listEl.querySelectorAll('.bk-del').forEach(btn => {
          btn.addEventListener('click', async () => {
            const filename = btn.closest('[data-file]').dataset.file;
            if (!confirm(t('backup_delete_confirm').replace('{f}', filename))) return;
            await fetch(`/api/backup/${encodeURIComponent(filename)}?loc=${encodeURIComponent(btn.closest('[data-file]').dataset.loc)}`, { method: 'DELETE' });
            await loadList();
          });
        });
      } catch (_) {
        listEl.innerHTML = `<div style="color:#e05555;font-size:.85rem">${t('backup_load_failed')}</div>`;
      }
    }

    let places = [];
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    const placeMsg = (text, bad) => {
      const el = panel.querySelector('#bk-place-msg');
      el.style.color = bad ? '#e05555' : '#50fa7b';
      el.textContent = text;
      if (text) setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 4000);
    };
    function renderPlaces() {
      const el = panel.querySelector('#bk-places');
      el.innerHTML = places.map((p, i) => `
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;background:var(--surface2);border-radius:8px;padding:8px 12px;margin-bottom:6px" data-i="${i}">
          <span>${p.type === 'shared' ? '🔗' : '🖥️'}</span>
          <div style="flex:1;min-width:0">
            <div style="font-family:monospace;font-size:.85rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.label)}</div>
            <div style="font-size:.72rem;color:var(--text-dim)">${p.type === 'shared' ? t('backup_place_shared') : t('backup_place_server')}</div>
          </div>
          <button class="s-btn-sm bk-place-change">${t('backup_change_place')}</button>
          <button class="s-btn-sm s-btn-danger bk-place-remove" ${places.length < 2 ? 'disabled' : ''}>${t('backup_remove_place')}</button>
          <div style="flex-basis:100%;display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-top:6px">
            <div>
              <div style="font-size:.72rem;color:var(--text-dim);margin-bottom:3px">${t('backup_schedule')}</div>
              <select class="s-input bk-place-schedule" style="width:auto">
                ${['disabled', 'daily', 'weekly', 'monthly'].map(v => `<option value="${v}" ${p.schedule === v ? 'selected' : ''}>${v === 'disabled' ? t('backup_sched_disabled') : _bkSchedLabel('backup_sched_' + v)}</option>`).join('')}
              </select>
            </div>
            <div>
              <div style="font-size:.72rem;color:var(--text-dim);margin-bottom:3px">${t('backup_keep')}</div>
              <input type="number" class="s-input bk-place-keep" min="1" max="99" value="${p.keep}" style="width:70px">
            </div>
          </div>
        </div>`).join('');
      el.querySelectorAll('.bk-place-schedule, .bk-place-keep').forEach(c => c.addEventListener('change', () => {
        const i = +c.closest('[data-i]').dataset.i, row = c.closest('[data-i]');
        const next = places.slice();
        next[i] = { ...next[i], schedule: row.querySelector('.bk-place-schedule').value,
          keep: Math.max(1, Math.min(99, parseInt(row.querySelector('.bk-place-keep').value) || 5)) };
        savePlaces(next);
      }));
      el.querySelectorAll('.bk-place-change').forEach(b => b.addEventListener('click', () => choosePlace(+b.closest('[data-i]').dataset.i)));
      el.querySelectorAll('.bk-place-remove').forEach(b => b.addEventListener('click', () => {
        const i = +b.closest('[data-i]').dataset.i;
        savePlaces(places.filter((_, k) => k !== i));
      }));
    }
    async function savePlaces(next) {
      try {
        const res = await fetch('/api/backup/locations', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ locations: next.map(p => ({ type: p.type, path: p.path, folder_id: p.folder_id || '', name: p.name || '', schedule: p.schedule || 'disabled', keep: p.keep || 5 })) }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) { placeMsg(d.detail || t('backup_failed'), true); return; }
        places = d;
        renderPlaces();
        placeMsg(t('saved'));
        await loadList();
      } catch (_) {
        placeMsg(t('backup_failed'), true);
      }
    }
    async function choosePlace(index) {
      await mvmOS.filePicker.ready();
      const r = await mvmOS.filePicker.open({
        mode: 'directory',
        sources: ['server', 'shared'],
        server: { roots: ['/'], start: index != null && places[index]?.type === 'server' ? places[index].path : '/var/backups' },
        shared: { ids: null, permission: 'upload' },
      });
      if (!r || !r.folder) return;
      const place = r.source === 'shared'
        ? { type: 'shared', folder_id: r.folder.shared.folderId, path: r.folder.shared.path || '', name: r.folder.shared.folderName }
        : { type: 'server', path: r.folder.path };
      const old = index != null ? places[index] : null;
      place.schedule = old ? old.schedule : 'disabled';
      place.keep = old ? old.keep : 5;
      const next = places.slice();
      if (index == null) next.push(place); else next[index] = place;
      await savePlaces(next);
    }

    if (!panel.dataset.loaded) {
      panel.dataset.loaded = '1';
      panel.innerHTML = `
        <div class="settings-section">
          <div class="settings-section-title">${t('backup_title')}</div>
          <div style="font-size:.82rem;color:var(--text-dim);margin-bottom:8px">${t('backup_location')}</div>
          <div id="bk-places" style="margin-bottom:10px"></div>
          <div style="margin-bottom:14px">
            <button class="s-btn-sm" id="bk-add-place">${t('backup_add_place')}</button>
            <span id="bk-place-msg" style="font-size:.82rem;margin-left:10px"></span>
          </div>
          <div>
            <button class="s-btn" id="bk-create">${t('backup_create')}</button>
            <span id="bk-create-msg" style="font-size:.82rem;margin-left:10px"></span>
          </div>
        </div>
        <div class="settings-section">
          <div class="settings-section-title">${t('backup_list_title')}</div>
          <div style="font-size:.82rem;color:var(--text-dim);margin-bottom:12px;padding:10px 12px;background:var(--surface2);border-radius:8px;line-height:1.6">
            ${t('backup_restore_info')} <code>bash restore.sh</code>
          </div>
          <div id="bk-list"></div>
        </div>`;

      panel.querySelector('#bk-add-place').addEventListener('click', () => choosePlace(null));
      fetch('/api/backup/locations').then(r => r.json()).then(d => { places = d; renderPlaces(); });

      panel.querySelector('#bk-create').addEventListener('click', async () => {
        const btn = panel.querySelector('#bk-create');
        const msg = panel.querySelector('#bk-create-msg');
        btn.disabled = true;
        msg.style.color = 'var(--text-dim)';
        msg.textContent = t('backup_creating');
        try {
          const res = await fetch('/api/backup/create', { method: 'POST' });
          const d = await res.json();
          if (res.ok) {
            const failed = (d.results || []).filter(x => !x.ok);
            msg.style.color = failed.length ? '#e0a030' : '#50fa7b';
            msg.textContent = failed.length
              ? t('backup_created_partial').replace('{n}', failed.length).replace('{places}', failed.map(x => x.label + ': ' + x.error).join('; '))
              : t('backup_created');
            await loadList();
          } else {
            msg.style.color = '#e05555';
            msg.textContent = d.detail || t('backup_failed');
          }
        } catch (_) {
          msg.style.color = '#e05555';
          msg.textContent = t('backup_failed');
        }
        btn.disabled = false;
      });
    }

    await loadList();
  }

  function openTotpSetup(username, secret, otpauthUrl, onSuccess) {
    const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(otpauthUrl)}`;
    const secretFmt = secret.match(/.{1,4}/g).join(' ');
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:9999;display:flex;align-items:center;justify-content:center;';
    overlay.innerHTML = `
      <div style="background:var(--win-bg,#1e1e2e);border:1px solid var(--border,#45475a);border-radius:12px;padding:24px;width:400px;max-width:95vw;max-height:90vh;overflow-y:auto;box-shadow:0 16px 48px rgba(0,0,0,.6)">
        <div style="font-size:1rem;font-weight:700;margin-bottom:16px">${t('users_2fa_setup_title')}</div>

        <div style="font-size:.82rem;color:var(--text-dim);margin-bottom:8px">${t('users_2fa_scan')}</div>
        <div style="text-align:center;margin-bottom:14px">
          <img src="${qrSrc}" width="160" height="160"
               style="border-radius:8px;background:#fff;padding:6px;display:block;margin:0 auto"
               onerror="this.style.display='none'">
        </div>

        <div style="font-size:.82rem;color:var(--text-dim);margin-bottom:4px">${t('users_2fa_secret_label')}</div>
        <div style="display:flex;align-items:stretch;gap:6px;margin-bottom:12px">
          <div style="font-family:monospace;font-size:.95rem;letter-spacing:.08em;background:var(--surface2,#313244);border:1px solid var(--border,#45475a);border-radius:6px;padding:10px 12px;flex:1;user-select:all;word-break:break-all;cursor:text">${secretFmt}</div>
          <button id="totp-copy-secret" class="s-btn-sm" style="flex-shrink:0;white-space:nowrap">${t('settings_copy')}</button>
        </div>

        <div style="background:rgba(255,184,108,.08);border:1px solid rgba(255,184,108,.3);border-radius:6px;padding:10px 12px;font-size:.82rem;margin-bottom:16px;color:color-mix(in srgb,#ffb86c 35%,var(--text,#c9d1d9));line-height:1.5">
          &#9888; ${t('users_2fa_backup_warning')}
        </div>

        <div style="font-size:.82rem;color:var(--text-dim);margin-bottom:6px">${t('users_2fa_verify_label')}</div>
        <input id="totp-setup-code" type="text" inputmode="numeric" maxlength="6" placeholder="000000"
               class="s-input" style="text-align:center;font-size:1.3rem;letter-spacing:.2em;font-family:monospace;margin-bottom:6px">
        <div id="totp-setup-err" style="color:#e05555;font-size:.82rem;min-height:18px;margin-bottom:12px"></div>
        <div style="display:flex;gap:8px">
          <button id="totp-setup-cancel" class="s-btn" style="flex:1;background:var(--surface2,#45475a);color:var(--text)">${t('cancel')}</button>
          <button id="totp-setup-confirm" class="s-btn" style="flex:1">${t('users_2fa_enable_btn')}</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const codeInput = overlay.querySelector('#totp-setup-code');
    const errEl = overlay.querySelector('#totp-setup-err');
    setTimeout(() => codeInput.focus(), 60);

    const copyBtn = overlay.querySelector('#totp-copy-secret');
    copyBtn.addEventListener('click', async () => {
      await navigator.clipboard.writeText(secret).catch(() => {});
      const orig = copyBtn.textContent;
      copyBtn.textContent = '✓ Copied';
      copyBtn.style.color = '#50fa7b';
      setTimeout(() => { copyBtn.textContent = orig; copyBtn.style.color = ''; }, 1800);
    });

    overlay.querySelector('#totp-setup-cancel').onclick = () => overlay.remove();

    const confirmBtn = overlay.querySelector('#totp-setup-confirm');
    confirmBtn.onclick = async () => {
      const code = codeInput.value.trim().replace(/\s/g, '');
      if (code.length !== 6) { errEl.textContent = t('users_2fa_code_required'); return; }
      errEl.textContent = '';
      confirmBtn.disabled = true;
      const res = await fetch(`/api/auth/totp/${username}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret, code }),
      });
      if (res.ok) {
        overlay.remove();
        onSuccess();
      } else {
        const e = await res.json().catch(() => ({}));
        errEl.textContent = e.detail || t('users_2fa_code_invalid');
        confirmBtn.disabled = false;
        codeInput.value = '';
        codeInput.focus();
      }
    };
    codeInput.addEventListener('keydown', e => { if (e.key === 'Enter') confirmBtn.click(); });
  }

  async function renderUsers(body) {
    const container = body.querySelector('#users-content');
    container.innerHTML = `<div style="padding:12px 0;color:var(--text-dim);font-size:.85rem">${t('loading')}</div>`;

    let data;
    try {
      const res = await fetch('/api/users');
      data = await res.json();
    } catch (_) {
      container.innerHTML = `<div style="color:#e05555;padding:12px 0">${t('users_failed')}</div>`;
      return;
    }

    const { users, groups } = data;

    container.innerHTML = `
      <div class="settings-section">
        <div class="settings-section-title">${t('users_title')}</div>
        <div class="users-list" id="users-list"></div>
      </div>
      <div class="settings-section">
        <div class="settings-section-title">${t('users_add_title')}</div>
        <div class="settings-row"><label>${t('users_username')}</label><input class="s-input" id="nu-name" placeholder="${t('users_username_ph')}"></div>
        <div class="settings-row"><label>${t('users_password')}</label><input class="s-input" id="nu-pass" type="password" placeholder="${t('users_password2_ph')}"></div>
        <div class="settings-row"><label>${t('users_shell')}</label>
          <select class="s-input" id="nu-shell">
            <option value="/bin/bash">/bin/bash</option>
            <option value="/bin/sh">/bin/sh</option>
            <option value="/usr/sbin/nologin">nologin</option>
          </select>
        </div>
        <div class="settings-row"><label>${t('users_groups')}</label><input class="s-input" id="nu-groups" placeholder="${t('users_groups_ph')}"></div>
        <div class="settings-row">
          <label></label>
          <button class="s-btn" id="nu-add">${t('users_create')}</button>
          <span id="nu-msg" style="font-size:.8rem;margin-left:8px"></span>
        </div>
      </div>
    `;

    const listEl = container.querySelector('#users-list');
    users.forEach(u => {
      const row = document.createElement('div');
      row.className = 'user-row';
      row.innerHTML = `
        <div class="user-row-main">
          <span class="user-name">${u.username}</span>
          <span class="user-uid">uid:${u.uid}</span>
          <span class="user-shell">${u.shell}</span>
          <button class="s-btn-sm user-edit-btn">${t('users_edit')}</button>
          ${u.username !== 'root' ? `<button class="s-btn-sm s-btn-danger user-del-btn">${t('users_delete')}</button>` : ''}
        </div>
        <div class="user-edit-panel" style="display:none">
          <div class="settings-row" style="margin-top:8px">
            <label>${t('users_groups')}</label>
            <div class="user-groups-wrap">
              ${groups.map(g => `
                <label class="user-group-opt">
                  <input type="checkbox" value="${g}" ${u.groups.includes(g) ? 'checked' : ''}> ${g}
                </label>`).join('')}
            </div>
          </div>
          <div class="settings-row">
            <label>${t('users_shell')}</label>
            <select class="s-input user-shell-sel">
              ${['/bin/bash','/bin/sh','/usr/sbin/nologin'].map(sh =>
                `<option ${u.shell===sh?'selected':''}>${sh}</option>`).join('')}
            </select>
          </div>
          <div class="settings-row">
            <label>${t('users_2fa')}</label>
            <div style="display:flex;align-items:center;gap:10px">
              <label class="toggle"><input type="checkbox" class="user-totp-chk"><span class="toggle-slider"></span></label>
              <span class="user-totp-label" style="font-size:.82rem;color:color-mix(in srgb,#50fa7b 35%,var(--text,#c9d1d9))"></span>
            </div>
          </div>
          <div class="settings-row">
            <label>${t('users_new_password')}</label>
            <input class="s-input user-pass-inp" type="password" placeholder="${t('users_password_ph')}">
          </div>
          <div class="settings-row">
            <label></label>
            <button class="s-btn user-save-btn">${t('users_save')}</button>
            <span class="user-save-msg" style="font-size:.8rem;margin-left:8px"></span>
          </div>
        </div>
      `;

      row.querySelector('.user-edit-btn').addEventListener('click', async () => {
        const panel = row.querySelector('.user-edit-panel');
        const opening = panel.style.display === 'none';
        panel.style.display = opening ? 'block' : 'none';
        if (opening) {
          try {
            const res = await fetch(`/api/auth/totp/${u.username}`);
            const data = await res.json();
            const chk = row.querySelector('.user-totp-chk');
            chk.checked = data.enabled;
            row.querySelector('.user-totp-label').textContent = data.enabled ? t('users_2fa_on') : '';
          } catch (_) {}
        }
      });

      row.querySelector('.user-totp-chk').addEventListener('change', async function() {
        const chk = this;
        const label = row.querySelector('.user-totp-label');
        if (chk.checked) {
          chk.checked = false;
          const res = await fetch(`/api/auth/totp/${u.username}/setup`, { method: 'POST' });
          if (!res.ok) return;
          const setup = await res.json();
          openTotpSetup(u.username, setup.secret, setup.otpauth_url, () => {
            chk.checked = true;
            label.textContent = t('users_2fa_on');
          });
        } else {
          if (!confirm(t('users_2fa_disable_confirm'))) { chk.checked = true; return; }
          await fetch(`/api/auth/totp/${u.username}`, { method: 'DELETE' });
          label.textContent = '';
        }
      });

      if (u.username !== 'root') {
        row.querySelector('.user-del-btn').addEventListener('click', async () => {
          if (!confirm(`Delete user "${u.username}"? This will remove their home directory.`)) return;
          const r = await fetch(`/api/users/${u.username}`, { method: 'DELETE' });
          if (r.ok) renderUsers(body);
          else { const e = await r.json(); alert(e.detail); }
        });
      }

      row.querySelector('.user-save-btn').addEventListener('click', async () => {
        const checkedGroups = [...row.querySelectorAll('.user-groups-wrap input:checked')].map(i => i.value);
        const shell    = row.querySelector('.user-shell-sel').value;
        const password = row.querySelector('.user-pass-inp').value;
        const payload  = { groups: checkedGroups, shell };
        if (password) payload.password = password;

        const r = await fetch(`/api/users/${u.username}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const msg = row.querySelector('.user-save-msg');
        if (r.ok) {
          msg.style.color = '#50fa7b'; msg.textContent = t('users_saved');
          setTimeout(() => renderUsers(body), 800);
        } else {
          const e = await r.json();
          msg.style.color = '#e05555'; msg.textContent = e.detail;
        }
      });

      listEl.appendChild(row);
    });

    // create user
    container.querySelector('#nu-add').addEventListener('click', async () => {
      const username = container.querySelector('#nu-name').value.trim();
      const password = container.querySelector('#nu-pass').value;
      const shell    = container.querySelector('#nu-shell').value;
      const groups   = container.querySelector('#nu-groups').value.split(',').map(g => g.trim()).filter(Boolean);
      const msg      = container.querySelector('#nu-msg');

      if (!username || !password) { msg.style.color='#e05555'; msg.textContent=t('users_req_fields'); return; }

      const r = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, shell, groups }),
      });
      if (r.ok) {
        msg.style.color = '#50fa7b'; msg.textContent = t('users_created');
        container.querySelector('#nu-name').value = '';
        container.querySelector('#nu-pass').value = '';
        container.querySelector('#nu-groups').value = '';
        setTimeout(() => renderUsers(body), 800);
      } else {
        const e = await r.json();
        msg.style.color = '#e05555'; msg.textContent = e.detail;
      }
    });
  }

  function updateTimePreviews() {
    const now = new Date();
    const el24 = document.getElementById('prev-24');
    const el12 = document.getElementById('prev-12');
    if (el24) el24.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    if (el12) el12.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
  }

  function initDisplay() {
    applyDisplay(loadDisplay());
  }

  async function get() {
    if (Object.keys(currentSettings).length === 0) await loadSettings();
    return currentSettings;
  }

  function renderUpdates(body) {
    const panel = body.querySelector('#sp-updates');
    if (!panel || panel._rendered) return;
    panel._rendered = true;
    UpdateManager.render(panel);
  }

  async function renderAbout(body) {
    const wrap = body.querySelector('#about-content');
    if (!wrap) return;
    wrap.innerHTML = `<div style="color:var(--text-dim);font-size:.85rem">${t('loading')}</div>`;

    await (window.mvmOS?.i18nReady || Promise.resolve());
    const res  = await fetch('/api/system/info');
    const info = await res.json();

    wrap.innerHTML = `
      <div class="settings-section">
        <div style="display:flex;align-items:center;gap:14px;margin-bottom:18px">
          <div style="font-size:2.6rem;line-height:1">🖥️</div>
          <div>
            <div style="font-size:1.15rem;font-weight:700;color:var(--text)">mvmOS</div>
            <div style="font-size:.82rem;color:var(--text-dim)">Version ${info.version} &nbsp;·&nbsp; <span style="font-family:monospace">${info.commit}</span> (${info.branch})</div>
          </div>
        </div>

        <div class="about-grid">
          <span class="about-label">${t('about_hostname')}</span><span class="about-val">${info.hostname}</span>
          <span class="about-label">${t('about_kernel')}</span><span class="about-val">${info.kernel}</span>
          <span class="about-label">${t('about_uptime')}</span><span class="about-val">${info.uptime}</span>
          <span class="about-label">${t('about_memory')}</span><span class="about-val">${info.mem_used} / ${info.mem_total}</span>
          <span class="about-label">${t('about_disk')}</span><span class="about-val">${info.disk_used} / ${info.disk_total} (${info.disk_pct})</span>
        </div>
      </div>

      <div class="settings-section" style="margin-top:16px">
        <div class="settings-section-title">${t('about_system_update')}</div>
        <div style="margin-bottom:10px">
          <button class="s-btn" id="about-check-btn">${t('um_check')}</button>
          <span id="about-update-status" style="margin-left:10px;font-size:.82rem;color:var(--text-dim)"></span>
        </div>
        <div id="about-update-output" style="display:none;background:var(--surface2);border:1px solid var(--border);border-radius:4px;padding:10px;font-size:.78rem;font-family:monospace;max-height:180px;overflow-y:auto;white-space:pre-wrap"></div>
        <button class="s-btn" id="about-update-btn" style="display:none;margin-top:8px">${t('about_apply_update')}</button>
        <div id="about-update-manual" style="display:none;margin-top:8px;font-size:.8rem;color:var(--text-dim)">
          ${t('about_ssh_error')}<br>
          <code id="about-update-cmd" style="display:block;margin-top:4px;padding:6px 8px;background:var(--surface);border-radius:4px;color:var(--text);font-size:.78rem;word-break:break-all"></code>
          <button class="s-btn" id="about-update-copy-btn" style="margin-top:6px;font-size:.75rem">${t('about_copy_cmd')}</button>
          <button class="s-btn" id="about-update-terminal-btn" style="margin-top:6px;margin-left:6px;font-size:.75rem">${t('about_open_terminal')}</button>
        </div>
      </div>

      <div class="settings-section" style="margin-top:16px;border-top:1px solid var(--border);padding-top:16px">
        <div class="settings-section-title" style="color:#e05555">${t('uninstall_title')}</div>
        <div style="font-size:.82rem;color:var(--text-dim);margin-bottom:12px">${t('uninstall_desc')}</div>
        <div style="display:flex;flex-direction:column;gap:8px;max-width:340px">
          <button id="uninstall-btn" class="s-btn s-btn-danger">${t('uninstall_btn')}</button>
          <div id="uninstall-status" style="display:none"></div>
        </div>
      </div>
    `;

    const checkBtn  = wrap.querySelector('#about-check-btn');
    const statusEl  = wrap.querySelector('#about-update-status');
    const updateBtn = wrap.querySelector('#about-update-btn');
    const outputEl  = wrap.querySelector('#about-update-output');
    const manualEl  = wrap.querySelector('#about-update-manual');
    const cmdEl     = wrap.querySelector('#about-update-cmd');
    const copyBtn   = wrap.querySelector('#about-update-copy-btn');
    const termBtn   = wrap.querySelector('#about-update-terminal-btn');

    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(cmdEl.textContent).then(() => { copyBtn.textContent = t('about_copied'); setTimeout(() => { copyBtn.textContent = t('about_copy_cmd'); }, 2000); });
    });
    termBtn.addEventListener('click', () => {
      Terminal.openWindow();
      setTimeout(() => document.dispatchEvent(new CustomEvent('terminal-run', { detail: cmdEl.textContent })), 500);
    });

    async function doCheck(silent) {
      checkBtn.disabled = true;
      if (!silent) statusEl.textContent = t('users_checking');
      try {
        const r = await fetch('/api/system/check-update');
        const d = await r.json();
        if (d.error) { statusEl.style.color = '#f38ba8'; statusEl.textContent = d.error; return; }
        if (d.up_to_date) {
          if (!silent) { statusEl.style.color = '#50fa7b'; statusEl.textContent = t('about_up_to_date'); }
          updateBtn.style.display = 'none';
        } else {
          statusEl.style.color = '#f1fa8c';
          statusEl.textContent = t('about_new_version', { local: d.local, remote: d.remote });
          updateBtn.style.display = '';
          if (d.notes) {
            outputEl.style.display = 'block';
            outputEl.style.color = '';
            outputEl.textContent = d.notes;
          }
        }
      } catch (_) {
        if (!silent) { statusEl.style.color = '#f38ba8'; statusEl.textContent = t('about_check_failed'); }
      } finally {
        checkBtn.disabled = false;
      }
    }

    checkBtn.addEventListener('click', () => doCheck(false));
    // auto-check silently when About tab opens
    doCheck(true);

    updateBtn.addEventListener('click', async () => {
      const ok = await mvmOS.requireRoot(t('about_system_update'), t('about_new_version', { local: '', remote: '' }).trim());
      if (!ok) return;
      updateBtn.disabled = true;
      outputEl.style.display = 'block';
      outputEl.textContent = '';
      statusEl.textContent = t('about_updating');

      const res = await fetch('/api/system/update', { method: 'POST' });
      if (!res.ok) {
        // 403 = non-root session; surface it instead of hanging on an empty stream
        statusEl.style.color = '#f38ba8';
        statusEl.textContent = res.status === 403 ? t('about_update_no_perm') : t('about_update_failed');
        updateBtn.disabled = false;
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const text = line.slice(6);
          if (text === '__RESTARTING__') {
            outputEl.textContent += '\n' + t('about_restarting');
            statusEl.style.color = '#50fa7b';
            statusEl.textContent = t('about_update_applied');
            _showRestartingOverlay();
          } else if (text.startsWith('__EXIT_')) {
            statusEl.style.color = '#f38ba8';
            statusEl.textContent = t('about_update_failed');
            updateBtn.disabled = false;
            const repoDir = outputEl.dataset.repoDir || window.location.origin;
            cmdEl.textContent = `curl -fsSL https://github.com/mvmrik/mvmOS/archive/refs/heads/main.tar.gz | sudo tar -xz --strip-components=1 -C $(systemctl show mvmos -p WorkingDirectory --value) --exclude='*/venv' --exclude='*/backend/mvmos.db' && sudo systemctl restart mvmos`;
            manualEl.style.display = 'block';
          } else {
            outputEl.textContent += text + '\n';
            outputEl.scrollTop = outputEl.scrollHeight;
          }
        }
      }
    });

    const uninstallBtn    = wrap.querySelector('#uninstall-btn');
    const uninstallStatus = wrap.querySelector('#uninstall-status');

    const uninstallCmd = 'sudo systemctl disable --now mvmos mvmos-public ; sudo rm -f /etc/systemd/system/mvmos.service /etc/systemd/system/mvmos-public.service ; sudo systemctl daemon-reload ; sudo rm -f /etc/sudoers.d/mvmos ; sudo userdel mvmos ; sudo groupdel mvmos ; sudo rm -rf /opt/mvmos';
    uninstallBtn.addEventListener('click', () => {
      uninstallStatus.style.display = '';
      uninstallStatus.innerHTML = `${t('uninstall_run_cmd')}<br>
        <code style="display:block;margin-top:6px;padding:8px;background:var(--surface);border-radius:4px;font-size:.75rem;word-break:break-all;color:var(--text)">${uninstallCmd}</code>
        <button id="uninstall-copy-btn" class="s-btn" style="margin-top:6px;font-size:.75rem">${t('about_copy_cmd')}</button>`;
      uninstallStatus.querySelector('#uninstall-copy-btn').addEventListener('click', () => {
        navigator.clipboard.writeText(uninstallCmd).then(() => {
          uninstallStatus.querySelector('#uninstall-copy-btn').textContent = t('about_copied');
        });
      });
    });
  }

  function _showRestartingOverlay() {
    // Disable error reporting — fetch errors during restart are expected
    window.dispatchEvent(new CustomEvent('error-reporting-changed', { detail: false }));
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:#fff;font-family:inherit';
    ov.innerHTML = `
      <div style="font-size:2rem">⟳</div>
      <div style="font-size:1.1rem;font-weight:600" id="ov-msg">${t('about_restarting')}</div>
      <div style="font-size:.85rem;color:#aaa" id="ov-sub">...</div>
    `;
    document.body.appendChild(ov);
    const msg = ov.querySelector('#ov-msg');
    const sub = ov.querySelector('#ov-sub');
    let dots = 0;
    const tick = setInterval(() => { dots = (dots + 1) % 4; sub.textContent = '.'.repeat(dots + 1); }, 500);
    setTimeout(() => { clearInterval(tick); location.reload(); }, 10000);
  }

  async function renderThemePicker(body) {
    const wrap = body.querySelector('#theme-picker-wrap');
    if (!wrap) return;
    wrap.innerHTML = `<div style="color:var(--text-dim);font-size:.83rem">${t('loading')}</div>`;

    let themes;
    try {
      const res = await fetch('/api/themes');
      themes = await res.json();
    } catch (_) {
      wrap.innerHTML = `<div style="color:#e05555;font-size:.83rem">${t('tstore_failed')}</div>`;
      return;
    }

    if (!themes.length) {
      wrap.innerHTML = `<div style="color:var(--text-dim);font-size:.83rem">${t('tstore_no_installed_hint')}</div>`;
    } else {
      wrap.innerHTML = themes.map(t => `
        <div class="theme-card ${t.is_active ? 'active' : ''}" data-id="${t.id}" title="${t.description}" style="
          display:flex;flex-direction:column;align-items:center;gap:6px;
          background:var(--surface2);border:2px solid ${t.is_active ? 'var(--accent)' : 'var(--border)'};
          border-radius:8px;padding:12px 10px;width:90px;cursor:pointer;transition:border-color .15s;text-align:center">
          <span style="font-size:1.6rem;line-height:1">${t.icon}</span>
          <span style="font-size:.75rem;color:var(--text);font-weight:600;word-break:break-word">${t.name}</span>
          ${t.is_active ? '<span style="font-size:.67rem;color:var(--accent)">✓ Active</span>' : ''}
        </div>
      `).join('');

      wrap.querySelectorAll('.theme-card').forEach(card => {
        card.addEventListener('click', async () => {
          if (card.classList.contains('active')) return;
          await mvmOS._applyTheme(card.dataset.id);
          renderThemePicker(body);
        });
      });
    }

    const storeBtn = body.querySelector('#s-open-theme-store');
    if (storeBtn) {
      storeBtn.onclick = () => AppStore.openWindow({ section: 'themes' });
    }
  }

  // ── Start Menu settings (stored server-side via /api/settings) ─────────────

  async function loadStartMenuPrefs() {
    if (!Object.keys(currentSettings).length) await loadSettings();
    return currentSettings.start_menu || null;
  }

  async function saveStartMenuPrefs(prefs) {
    currentSettings.start_menu = prefs;
    await saveSettings(currentSettings);
    _applyStartMenuOpacity(prefs.opacity ?? 80);
    window.dispatchEvent(new CustomEvent('startmenu-changed', { detail: prefs }));
  }

  function defaultStartMenuPrefs() {
    return {
      order: ['recent', 'frequent', 'custom'],
      recent: 0,
      frequent: 0,
      custom: [],
      opacity: 80,
    };
  }

  function _applyStartMenuOpacity(opacity) {
    const bar = document.getElementById('taskbar');
    if (!bar) return;
    bar.style.opacity = '';
    const tmp = document.createElement('div');
    tmp.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;background:var(--taskbar)';
    document.body.appendChild(tmp);
    const bg = getComputedStyle(tmp).backgroundColor;
    document.body.removeChild(tmp);
    const m = bg.match(/\d+/g);
    if (m && m.length >= 3) {
      const rgba = `rgba(${m[0]},${m[1]},${m[2]},${Number(opacity)/100})`;
      bar.style.background = rgba;
      const fsBar = document.getElementById('fs-taskbar');
      if (fsBar) fsBar.style.background = rgba;
    }
  }

  async function renderStartMenu(body) {
    const panel = body.querySelector('#sp-startmenu');
    if (!panel) return;
    const prefs = (await loadStartMenuPrefs()) || defaultStartMenuPrefs();
    const autofocusSearch = localStorage.getItem('mvmos_start_menu_autofocus') !== '0';
    const allApps = Object.values(window.mvmOS?._apps || {}).sort((a, b) => a.name.localeCompare(b.name));

    function _saveAndRedraw() { saveStartMenuPrefs(prefs); _draw(); }

    function _blockLabel(id) {
      return id === 'recent' ? t('sm_recent') : id === 'frequent' ? t('sm_frequent') : t('sm_custom');
    }

    function _draw() {
      const opacity = prefs.opacity ?? 80;
      panel.innerHTML = `<div style="padding:4px 0">
        <div style="background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:10px 14px;margin-bottom:10px">
          <div style="font-weight:600;font-size:.84rem;margin-bottom:10px">${t('sm_opacity') || 'Background opacity'}</div>
          <div style="display:flex;align-items:center;gap:10px">
            <input type="range" id="sm-opacity-slider" min="10" max="100" step="5" value="${opacity}" style="flex:1">
            <span id="sm-opacity-val" style="font-size:.82rem;color:var(--text-dim);min-width:36px;text-align:right">${opacity}%</span>
          </div>
        </div>
        <label style="display:flex;align-items:center;justify-content:space-between;gap:14px;background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:10px 14px;margin-bottom:10px;cursor:pointer">
          <span><strong style="display:block;font-size:.84rem">${t('sm_autofocus_search')}</strong><small style="display:block;margin-top:3px;color:var(--text-dim);font-size:.76rem">${t('display_per_device')}</small></span>
          <input id="sm-autofocus-search" type="checkbox" ${autofocusSearch ? 'checked' : ''}>
        </label>
      ` + prefs.order.map((blockId, idx) => {
        const isFirst = idx === 0, isLast = idx === prefs.order.length - 1;
        let inner = '';

        if (blockId === 'recent' || blockId === 'frequent') {
          const val = prefs[blockId];
          const dedup = prefs[blockId + '_dedup'] || false;
          inner = `<div style="display:flex;align-items:center;gap:10px;margin-top:8px">
            <label style="color:var(--text-dim);font-size:.82rem">${t('sm_show_last')}</label>
            <select data-count="${blockId}" style="background:var(--surface);border:1px solid var(--border);border-radius:4px;color:var(--text);padding:4px 8px;font-size:.82rem">
              ${[0,1,2,3,4,5,6,7,8,10].map(n => `<option value="${n}"${val===n?' selected':''}>${n === 0 ? t('sm_hidden') : n}</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:6px">
            <input type="checkbox" id="dedup-${blockId}" data-dedup="${blockId}" ${dedup?'checked':''} style="cursor:pointer">
            <label for="dedup-${blockId}" style="color:var(--text-dim);font-size:.82rem;cursor:pointer">${t('sm_dedup')}</label>
          </div>`;
        } else {
          // custom block
          inner = `<div style="margin-top:8px;display:flex;flex-direction:column;gap:4px">
            ${prefs.custom.map((appId, i) => {
              const app = window.mvmOS?._apps?.[appId];
              if (!app) return '';
              return `<div style="display:flex;align-items:center;gap:8px;background:var(--surface2);border:1px solid var(--border);border-radius:4px;padding:5px 8px">
                <span>${mvmOS.iconHTML(app)}</span>
                <span style="flex:1;font-size:.82rem">${app.name}</span>
                <button data-remove="${appId}" style="background:none;border:none;color:var(--text-dim);cursor:pointer;font-size:.85rem;padding:0 4px">✕</button>
              </div>`;
            }).join('')}
            <select data-add-custom style="margin-top:4px;background:var(--surface);border:1px solid var(--border);border-radius:4px;color:var(--text);padding:4px 8px;font-size:.82rem">
              <option value="">${t('sm_add_app')}</option>
              ${allApps.filter(a => !prefs.custom.includes(a.id)).map(a => `<option value="${a.id}">${a.icon} ${a.name}</option>`).join('')}
            </select>
          </div>`;
        }

        return `<div style="background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:10px 14px;margin-bottom:10px">
          <div style="display:flex;align-items:center;gap:8px">
            <span style="font-weight:600;font-size:.84rem;flex:1">${_blockLabel(blockId)}</span>
            <button data-up="${idx}" ${isFirst?'disabled':''} style="background:none;border:1px solid var(--border);border-radius:4px;color:var(--text-dim);cursor:pointer;padding:2px 7px;font-size:.8rem${isFirst?';opacity:.3':''}">↑</button>
            <button data-down="${idx}" ${isLast?'disabled':''} style="background:none;border:1px solid var(--border);border-radius:4px;color:var(--text-dim);cursor:pointer;padding:2px 7px;font-size:.8rem${isLast?';opacity:.3':''}">↓</button>
          </div>
          ${inner}
        </div>`;
      }).join('') + `</div>`;

      // events
      panel.querySelectorAll('[data-count]').forEach(sel => {
        sel.addEventListener('change', () => {
          prefs[sel.dataset.count] = parseInt(sel.value);
          _saveAndRedraw();
        });
      });
      panel.querySelectorAll('[data-dedup]').forEach(chk => {
        chk.addEventListener('change', () => {
          prefs[chk.dataset.dedup + '_dedup'] = chk.checked;
          _saveAndRedraw();
        });
      });
      panel.querySelectorAll('[data-up]').forEach(btn => {
        btn.addEventListener('click', () => {
          const i = parseInt(btn.dataset.up);
          if (i > 0) { [prefs.order[i-1], prefs.order[i]] = [prefs.order[i], prefs.order[i-1]]; _saveAndRedraw(); }
        });
      });
      panel.querySelectorAll('[data-down]').forEach(btn => {
        btn.addEventListener('click', () => {
          const i = parseInt(btn.dataset.down);
          if (i < prefs.order.length - 1) { [prefs.order[i], prefs.order[i+1]] = [prefs.order[i+1], prefs.order[i]]; _saveAndRedraw(); }
        });
      });
      panel.querySelectorAll('[data-remove]').forEach(btn => {
        btn.addEventListener('click', () => {
          prefs.custom = prefs.custom.filter(id => id !== btn.dataset.remove);
          _saveAndRedraw();
        });
      });
      panel.querySelectorAll('[data-add-custom]').forEach(sel => {
        sel.addEventListener('change', () => {
          if (sel.value) { prefs.custom.push(sel.value); _saveAndRedraw(); }
        });
      });
      const slider = panel.querySelector('#sm-opacity-slider');
      panel.querySelector('#sm-autofocus-search')?.addEventListener('change', event => {
        localStorage.setItem('mvmos_start_menu_autofocus', event.target.checked ? '1' : '0');
      });
      const valEl  = panel.querySelector('#sm-opacity-val');
      if (slider) {
        slider.addEventListener('input', () => {
          valEl.textContent = slider.value + '%';
          _applyStartMenuOpacity(slider.value);
        });
        slider.addEventListener('change', () => {
          prefs.opacity = parseInt(slider.value);
          saveStartMenuPrefs(prefs);
        });
      }
    }

    _draw();
  }

  function initScreenSaver(body) {
    const timeoutSel = body.querySelector('#ss-timeout');
    const passwordChk = body.querySelector('#ss-password');
    const previewBtn = body.querySelector('#ss-preview');
    const accordion = body.querySelector('#ss-accordion');
    if (!timeoutSel) return;

    timeoutSel.value = localStorage.getItem('ss_timeout') ?? '5';
    passwordChk.checked = localStorage.getItem('ss_password') === '1';
    timeoutSel.addEventListener('change', () => {
      localStorage.setItem('ss_timeout', timeoutSel.value);
      ScreenSaver.applyTimeout(parseInt(timeoutSel.value));
    });
    passwordChk.addEventListener('change', () => {
      localStorage.setItem('ss_password', passwordChk.checked ? '1' : '0');
    });
    if (previewBtn) previewBtn.addEventListener('click', () => ScreenSaver.activate());

    // ── Screensaver type accordion ──────────────────────────────────────────
    accordion.innerHTML = '';
    const activeType = localStorage.getItem('ss_type') || 'logo';
    const screensaverApps = _surfaceApps('screensaver');

    const types = [
      { id: 'logo',   label: t('ss_type_logo'),   icon: '🖥' },
      { id: 'photos', label: t('ss_type_photos'),  icon: '🖼' },
      { id: 'widget', label: t('ss_type_widget'),  icon: '🔲' },
      ...(screensaverApps.length || activeType === 'app' ? [{ id: 'app', label: t('ss_type_app'), icon: '🌦' }] : []),
    ];
    const hasBody = id => id === 'photos' || id === 'widget' || id === 'app';

    types.forEach(tp => {
      const isActive = activeType === tp.id;
      const item = document.createElement('div');
      item.style.cssText = 'border:1px solid var(--border);border-radius:var(--radius);overflow:hidden';
      item.innerHTML = `
        <div class="ss-acc-header" style="display:flex;align-items:center;gap:10px;padding:10px 14px;cursor:pointer;background:${isActive ? 'var(--accent-dim, rgba(99,102,241,.12))' : 'var(--surface)'}">
          <span style="font-size:1.1rem">${tp.icon}</span>
          <span style="flex:1;font-size:.9rem;font-weight:500">${tp.label}</span>
          ${isActive ? `<span style="font-size:.75rem;color:var(--accent);font-weight:600">${t('ss_active')}</span>` : `<button class="s-btn s-btn-sm ss-select-btn">${t('ss_select')}</button>`}
        </div>
        <div class="ss-acc-body" style="display:${hasBody(tp.id) && isActive ? 'block' : 'none'};padding:10px 14px;border-top:1px solid var(--border);background:var(--bg)"></div>
      `;

      const header = item.querySelector('.ss-acc-header');
      const bodyEl = item.querySelector('.ss-acc-body');
      const selectBtn = item.querySelector('.ss-select-btn');

      if (tp.id === 'photos') {
        _buildPhotosSettings(bodyEl);
      } else if (tp.id === 'widget') {
        _buildWidgetSettings(bodyEl);
      } else if (tp.id === 'app') {
        _buildScreensaverAppSettings(bodyEl, screensaverApps);
      }

      if (selectBtn) {
        selectBtn.addEventListener('click', e => {
          e.stopPropagation();
          localStorage.setItem('ss_type', tp.id);
          if (tp.id === 'app' && !screensaverApps.some(a => a.id === localStorage.getItem('ss_app'))) {
            localStorage.setItem('ss_app', screensaverApps[0]?.id || '');
          }
          initScreenSaver(body); // re-render
        });
      }

      if (hasBody(tp.id) && isActive) {
        header.addEventListener('click', () => {
          bodyEl.style.display = bodyEl.style.display === 'none' ? 'block' : 'none';
        });
      }

      accordion.appendChild(item);
    });
  }

  function _buildPhotosSettings(container) {
    const folder = localStorage.getItem('ss_photos_folder') || '';
    const period = localStorage.getItem('ss_photos_period') || '5';
    container.innerHTML = `
      <div class="settings-row" style="margin-bottom:8px">
        <span style="font-size:.85rem">${t('ss_photos_folder')}</span>
        <div style="display:flex;gap:6px;flex:1;justify-content:flex-end">
          <input id="ss-photos-folder" type="text" class="s-input" style="width:130px;font-size:.82rem" placeholder="Pictures" value="${folder}" readonly>
          <button class="s-btn s-btn-sm" id="ss-folder-browse">…</button>
        </div>
      </div>
      <div class="settings-row">
        <span style="font-size:.85rem">${t('ss_photos_period')}</span>
        <select id="ss-photos-period" class="s-input" style="width:100px;font-size:.82rem">
          <option value="1">1 ${t('ss_min')}</option>
          <option value="2">2 ${t('ss_min')}</option>
          <option value="5">5 ${t('ss_min')}</option>
          <option value="10">10 ${t('ss_min')}</option>
          <option value="30">30 ${t('ss_min')}</option>
        </select>
      </div>
    `;
    container.querySelector('#ss-photos-period').value = period;

    container.querySelector('#ss-photos-folder').addEventListener('change', e => {
      localStorage.setItem('ss_photos_folder', e.target.value.trim());
    });
    container.querySelector('#ss-folder-browse').addEventListener('click', async () => {
      const input = container.querySelector('#ss-photos-folder');
      const r = await fetch('/api/auth/whoami');
      const me = await r.json();
      const home = me.effective_user === 'root' ? '/root' : `/home/${me.effective_user}`;
      FolderPicker.open({
        root: home,
        asRoot: me.effective_user === 'root',
        onSelect: path => {
          // store relative to home
          const rel = path.startsWith(home + '/') ? path.slice(home.length + 1) : path;
          input.value = rel;
          localStorage.setItem('ss_photos_folder', rel);
        }
      });
    });
    container.querySelector('#ss-photos-period').addEventListener('change', e => {
      localStorage.setItem('ss_photos_period', e.target.value);
    });
  }

  function _buildWidgetSettings(container) {
    const savedId = localStorage.getItem('ss_widget_id') || '';
    const widgets = Object.values(window.mvmOS?._widgets || {});

    if (!widgets.length) {
      container.innerHTML = `<div style="font-size:.85rem;color:var(--text-dim)">${t('ss_widget_none')}</div>`;
      return;
    }

    container.innerHTML = `
      <div class="settings-row">
        <span style="font-size:.85rem">${t('ss_widget_choose')}</span>
        <select id="ss-widget-select" class="s-input" style="width:160px;font-size:.82rem">
          ${widgets.map(w => `<option value="${w.id}" ${w.id === savedId ? 'selected' : ''}>${w.icon || '🔲'} ${w.name || w.id}</option>`).join('')}
        </select>
      </div>
    `;
    if (!savedId && widgets.length) localStorage.setItem('ss_widget_id', widgets[0].id);

    container.querySelector('#ss-widget-select').addEventListener('change', e => {
      localStorage.setItem('ss_widget_id', e.target.value);
    });
  }

  async function _saveWp(partial) {
    if (!Object.keys(currentSettings).length) await loadSettings();
    await saveSettings({ ...currentSettings, ...partial });
  }

  // Apps that offer a surface of the given kind ('wallpaper', 'screensaver') through
  // mvmOS.registerSurface, in the language of the desktop.
  function _surfaceApps(kind) {
    const surfaces = window.mvmOS?.surfaces?.() || {};
    return Object.keys(surfaces).filter(id => surfaces[id][kind]).map(id => {
      const app = window.mvmOS?._apps?.[id];
      return { id, name: app?.name || id, icon: app?.icon || '🖥' };
    });
  }
  function _liveWallpaperApps() { return _surfaceApps('wallpaper'); }

  function _buildScreensaverAppSettings(container, apps) {
    if (!apps.length) {
      container.innerHTML = `<div style="font-size:.85rem;color:var(--text-dim)">${t('ss_app_none')}</div>`;
      return;
    }
    const stored = localStorage.getItem('ss_app');
    const current = apps.some(a => a.id === stored) ? stored : apps[0].id;
    container.innerHTML = `
      <div class="settings-row">
        <span style="font-size:.85rem">${t('ss_app_choose')}</span>
        <select class="s-input ss-app-select" style="width:200px;font-size:.82rem">
          ${apps.map(a => `<option value="${a.id}" ${a.id === current ? 'selected' : ''}>${a.icon} ${a.name}</option>`).join('')}
        </select>
      </div>`;
    container.querySelector('.ss-app-select').addEventListener('change', e => {
      localStorage.setItem('ss_app', e.target.value);
    });
  }

  function _buildWallpaperAppSettings(container, apps) {
    if (!apps.length) {
      container.innerHTML = `<div style="font-size:.85rem;color:var(--text-dim)">${t('wp_app_none')}</div>`;
      return;
    }
    const current = apps.some(a => a.id === currentSettings.wp_app) ? currentSettings.wp_app : apps[0].id;
    container.innerHTML = `
      <div class="settings-row">
        <span style="font-size:.85rem">${t('wp_app_choose')}</span>
        <select class="s-input wp-app-select" style="width:200px;font-size:.82rem">
          ${apps.map(a => `<option value="${a.id}" ${a.id === current ? 'selected' : ''}>${a.icon} ${a.name}</option>`).join('')}
        </select>
      </div>`;
    container.querySelector('.wp-app-select').addEventListener('change', async e => {
      await _saveWp({ wp_app: e.target.value });
      window.dispatchEvent(new Event('wallpaper-changed'));
    });
  }

  async function initWallpaper(body) {
    const accordion = body.querySelector('#wp-accordion');
    if (!accordion) return;
    if (!Object.keys(currentSettings).length) await loadSettings();
    accordion.innerHTML = '';
    const activeType = currentSettings.wp_type || 'logo';
    const liveApps = _liveWallpaperApps();
    const types = [
      { id: 'logo',   label: t('wp_type_logo'),   icon: '🖥' },
      { id: 'static', label: t('wp_type_static'),  icon: '🖼' },
      { id: 'folder', label: t('wp_type_folder'),  icon: '🎞' },
      ...(liveApps.length || activeType === 'app' ? [{ id: 'app', label: t('wp_type_app'), icon: '🌦' }] : []),
    ];
    const hasBody = id => id === 'static' || id === 'folder' || id === 'app';
    types.forEach(tp => {
      const isActive = activeType === tp.id;
      const item = document.createElement('div');
      item.style.cssText = 'border:1px solid var(--border);border-radius:var(--radius);overflow:hidden';
      item.innerHTML = `
        <div class="wp-acc-header" style="display:flex;align-items:center;gap:10px;padding:10px 14px;cursor:pointer;background:${isActive ? 'var(--accent-dim, rgba(99,102,241,.12))' : 'var(--surface)'}">
          <span style="font-size:1.1rem">${tp.icon}</span>
          <span style="flex:1;font-size:.9rem;font-weight:500">${tp.label}</span>
          ${isActive ? `<span style="font-size:.75rem;color:var(--accent);font-weight:600">${t('ss_active')}</span>` : `<button class="s-btn s-btn-sm wp-select-btn">${t('ss_select')}</button>`}
        </div>
        <div class="wp-acc-body" style="display:${hasBody(tp.id) && isActive ? 'block' : 'none'};padding:10px 14px;border-top:1px solid var(--border);background:var(--bg)"></div>
      `;
      const header = item.querySelector('.wp-acc-header');
      const bodyEl = item.querySelector('.wp-acc-body');
      const selectBtn = item.querySelector('.wp-select-btn');
      if (tp.id === 'static') _buildWallpaperStaticSettings(bodyEl);
      else if (tp.id === 'folder') _buildWallpaperFolderSettings(bodyEl);
      else if (tp.id === 'app') _buildWallpaperAppSettings(bodyEl, liveApps);
      if (selectBtn) {
        selectBtn.addEventListener('click', async e => {
          e.stopPropagation();
          await _saveWp(tp.id === 'app'
            ? { wp_type: 'app', wp_app: liveApps.some(a => a.id === currentSettings.wp_app) ? currentSettings.wp_app : liveApps[0]?.id || '' }
            : { wp_type: tp.id });
          window.dispatchEvent(new Event('wallpaper-changed'));
          initWallpaper(body);
        });
      }
      if (hasBody(tp.id) && isActive) {
        header.addEventListener('click', () => {
          bodyEl.style.display = bodyEl.style.display === 'none' ? 'block' : 'none';
        });
      }
      accordion.appendChild(item);
    });
  }

  function _buildWallpaperStaticSettings(container) {
    const path = currentSettings.wp_static_path || '';
    const fname = path ? path.split('/').pop() : '';
    container.innerHTML = `
      <div class="settings-row">
        <span style="font-size:.85rem">${t('wp_static_file')}</span>
        <div style="display:flex;gap:6px;flex:1;justify-content:flex-end">
          <input id="wp-static-path" type="text" class="s-input" style="width:130px;font-size:.82rem" placeholder="image.jpg" value="${fname}" readonly>
          <button class="s-btn s-btn-sm" id="wp-static-browse">…</button>
        </div>
      </div>
    `;
    container.querySelector('#wp-static-browse').addEventListener('click', () => {
      _openImagePicker(async fullPath => {
        container.querySelector('#wp-static-path').value = fullPath.split('/').pop();
        await _saveWp({ wp_static_path: fullPath });
        window.dispatchEvent(new Event('wallpaper-changed'));
      });
    });
  }

  function _buildWallpaperFolderSettings(container) {
    const folder = currentSettings.wp_folder || '';
    const period = currentSettings.wp_period || '10';
    container.innerHTML = `
      <div class="settings-row" style="margin-bottom:8px">
        <span style="font-size:.85rem">${t('ss_photos_folder')}</span>
        <div style="display:flex;gap:6px;flex:1;justify-content:flex-end">
          <input id="wp-folder" type="text" class="s-input" style="width:130px;font-size:.82rem" placeholder="Pictures" value="${folder}" readonly>
          <button class="s-btn s-btn-sm" id="wp-folder-browse">…</button>
        </div>
      </div>
      <div class="settings-row">
        <span style="font-size:.85rem">${t('ss_photos_period')}</span>
        <select id="wp-period" class="s-input" style="width:100px;font-size:.82rem">
          <option value="1">1 ${t('ss_min')}</option>
          <option value="5">5 ${t('ss_min')}</option>
          <option value="10">10 ${t('ss_min')}</option>
          <option value="30">30 ${t('ss_min')}</option>
          <option value="60">60 ${t('ss_min')}</option>
        </select>
      </div>
    `;
    container.querySelector('#wp-period').value = period;
    container.querySelector('#wp-folder-browse').addEventListener('click', async () => {
      const me = await (await fetch('/api/auth/whoami')).json();
      const home = me.effective_user === 'root' ? '/root' : `/home/${me.effective_user}`;
      FolderPicker.open({
        root: home,
        asRoot: me.effective_user === 'root',
        onSelect: async path => {
          const rel = path.startsWith(home + '/') ? path.slice(home.length + 1) : path;
          container.querySelector('#wp-folder').value = rel;
          await _saveWp({ wp_folder: rel });
          window.dispatchEvent(new Event('wallpaper-changed'));
        }
      });
    });
    container.querySelector('#wp-period').addEventListener('change', async e => {
      await _saveWp({ wp_period: e.target.value });
      window.dispatchEvent(new Event('wallpaper-changed'));
    });
  }

  async function _openImagePicker(onSelect) {
    const me = await (await fetch('/api/auth/whoami')).json();
    const home = me.effective_user === 'root' ? '/root' : `/home/${me.effective_user}`;
    const asRoot = me.effective_user === 'root';
    const IMG_EXT = new Set(['jpg','jpeg','png','gif','webp','bmp','svg']);

    document.getElementById('wp-img-picker')?.remove();
    let currentPath = home;

    const ov = document.createElement('div');
    ov.id = 'wp-img-picker';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center';
    const modal = document.createElement('div');
    modal.style.cssText = 'background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);width:min(460px,92vw);max-height:75vh;display:flex;flex-direction:column;box-shadow:var(--shadow)';

    async function _render() {
      let entries = [];
      try {
        const d = await (await fetch(`/api/files?path=${encodeURIComponent(currentPath)}${asRoot ? '&as_root=true' : ''}`)).json();
        entries = (d.entries || []).filter(e => !e.name.startsWith('.'));
      } catch {}
      const folders = entries.filter(e => e.is_dir || e.type === 'dir').sort((a,b) => a.name.localeCompare(b.name));
      const images  = entries.filter(e => !(e.is_dir || e.type === 'dir') && IMG_EXT.has(e.name.split('.').pop().toLowerCase())).sort((a,b) => a.name.localeCompare(b.name));

      const homeParts = home.replace(/\/+$/, '').split('/').filter(Boolean);
      const curParts  = currentPath.replace(/\/+$/, '').split('/').filter(Boolean);
      const crumbs = [{ label: '~', path: home }];
      let acc = home;
      for (let i = homeParts.length; i < curParts.length; i++) {
        acc += '/' + curParts[i];
        crumbs.push({ label: curParts[i], path: acc });
      }

      modal.innerHTML = `
        <div style="padding:14px 16px;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:10px">
          <span style="flex:1;font-weight:600;font-size:.95rem">${t('wp_static_file')}</span>
          <button id="wip-close" style="background:none;border:none;cursor:pointer;font-size:1.1rem;color:var(--text-dim)">✕</button>
        </div>
        <div id="wip-bc" style="padding:8px 16px;display:flex;align-items:center;flex-wrap:wrap;gap:2px;border-bottom:1px solid var(--border);font-size:.82rem"></div>
        <div id="wip-list" style="overflow-y:auto;flex:1;padding:6px 0;min-height:80px"></div>
        <div style="padding:10px 16px;border-top:1px solid var(--border);display:flex;justify-content:flex-end">
          <button class="s-btn" id="wip-cancel">${t('cancel') || 'Cancel'}</button>
        </div>
      `;

      const bc = modal.querySelector('#wip-bc');
      crumbs.forEach((c, i) => {
        const span = document.createElement('span');
        if (i < crumbs.length - 1) {
          span.innerHTML = `<a href="#" style="color:var(--accent);text-decoration:none">${c.label}</a><span style="color:var(--text-dim);margin:0 2px">/</span>`;
          span.querySelector('a').addEventListener('click', e => { e.preventDefault(); currentPath = c.path; _render(); });
        } else {
          span.textContent = c.label;
          span.style.fontWeight = '500';
        }
        bc.appendChild(span);
      });

      const list = modal.querySelector('#wip-list');
      if (!folders.length && !images.length) {
        list.innerHTML = `<div style="padding:20px;text-align:center;color:var(--text-dim);font-size:.85rem">${t('fp_empty') || 'Empty'}</div>`;
      }
      folders.forEach(f => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:7px 16px;cursor:pointer;font-size:.88rem';
        row.innerHTML = `<span>📁</span><span style="flex:1">${f.name}</span>`;
        row.addEventListener('mouseenter', () => row.style.background = 'var(--hover)');
        row.addEventListener('mouseleave', () => row.style.background = '');
        row.addEventListener('click', () => { currentPath = currentPath.replace(/\/+$/, '') + '/' + f.name; _render(); });
        list.appendChild(row);
      });
      images.forEach(img => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:7px 16px;cursor:pointer;font-size:.88rem';
        row.innerHTML = `<span>🖼</span><span style="flex:1">${img.name}</span>`;
        row.addEventListener('mouseenter', () => row.style.background = 'var(--hover)');
        row.addEventListener('mouseleave', () => row.style.background = '');
        row.addEventListener('click', () => {
          ov.remove();
          onSelect(currentPath.replace(/\/+$/, '') + '/' + img.name);
        });
        list.appendChild(row);
      });
      modal.querySelector('#wip-close').addEventListener('click', () => ov.remove());
      modal.querySelector('#wip-cancel').addEventListener('click', () => ov.remove());
    }

    ov.appendChild(modal);
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov);
    _render();
  }

  async function renderSshOutgoing(panel, esc) {
    panel.innerHTML = `<div style="color:var(--text-dim);font-size:.85rem">${t('loading')}</div>`;
    let data;
    try { data = await fetch('/api/ssh-connections').then(r => { if (!r.ok) throw new Error(); return r.json(); }); }
    catch (_) { panel.innerHTML = `<div style="color:#e05555">${t('ssh_access_load_error')}</div>`; return; }
    const hour12 = currentSettings.time_format === '12';
    const formatTime = value => { if (value === '24:00') return hour12 ? '12:00 AM' : value; const [h, m] = value.split(':').map(Number); return hour12 ? `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : value; };
    const timeValues = Array.from({length: 97}, (_, i) => i === 96 ? '24:00' : `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
    const timeOptions = selected => timeValues.map(value => `<option value="${value}" ${value === selected ? 'selected' : ''}>${formatTime(value)}</option>`).join('');
    const dayNames = [t('ssh_access_mon'), t('ssh_access_tue'), t('ssh_access_wed'), t('ssh_access_thu'), t('ssh_access_fri'), t('ssh_access_sat'), t('ssh_access_sun')];
    const password = () => window.mvmOS.confirmPassword(t('ssh_access_title'), t('ssh_access_password_prompt'));
    const request = async (url, options = {}) => {
      const res = await fetch(url, {headers: {'Content-Type': 'application/json'}, ...options});
      if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(typeof err.detail === 'string' ? err.detail : t('ssh_access_action_error')); }
      return res.json();
    };
    const overlay = html => {
      const ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center';
      ov.innerHTML = `<div style="background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:20px;width:440px;max-width:92%;max-height:92vh;overflow:auto">${html}</div>`;
      document.body.appendChild(ov);
      return ov;
    };
    const rows = data.connections.map(c => `
      <div class="settings-row" style="align-items:flex-start;flex-wrap:wrap;gap:8px 12px">
        <div style="flex:1 1 11rem;min-width:0"><div style="font-weight:600">${esc(c.name)} ${!c.enabled ? `<span style="color:var(--text-dim);font-size:.75rem">${t('ssh_out_disabled')}</span>` : c.active_now ? `<span style="color:#55b971;font-size:.75rem">${t('ssh_access_active')}</span>` : `<span style="color:var(--text-dim);font-size:.75rem">${t('ssh_access_inactive')}</span>`}</div>
        <div style="font:0.78rem monospace;color:var(--text-dim);margin-top:3px">${esc(c.username)}@${esc(c.host)}${c.port !== 22 ? ':' + c.port : ''}${c.base_path ? ' · ' + esc(c.base_path) : ''}</div>
        <details class="ssh-out-command" data-id="${esc(c.id)}" style="margin-top:4px">
          <summary dir="ltr" style="display:block;width:fit-content;max-width:100%;font:0.78rem monospace;color:var(--text);text-decoration:underline;overflow-wrap:anywhere;cursor:pointer">${esc(c.terminal_command)}</summary>
          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:5px">
            <button type="button" class="s-btn-sm ssh-out-copy-command">${t('ssh_out_copy')}</button>
            <button type="button" class="s-btn-sm ssh-out-open-terminal">${t('ssh_out_open_terminal')}</button>
          </div>
        </details>
        <div style="font-size:.76rem;color:var(--text-dim);margin-top:4px">${t('ssh_access_schedule')}: ${c.days.map(d => dayNames[d]).join(', ')} · ${formatTime(c.start_time)}–${formatTime(c.end_time)}</div></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;margin-left:auto"><button class="s-btn-sm ssh-out-key" data-id="${c.id}">${t('ssh_out_show_key')}</button><button class="s-btn-sm ssh-out-edit" data-id="${c.id}">${t('ssh_access_settings')}</button><button class="s-btn-sm s-btn-danger ssh-out-delete" data-id="${c.id}">${t('ssh_access_remove')}</button></div>
      </div>`).join('');
    panel.innerHTML = `<div class="settings-section"><div class="settings-section-title">${t('ssh_mode_outgoing')}</div>${!data.available ? `<div style="margin-top:10px;color:#e05555;font-size:.82rem">${t('ssh_out_unavailable')}</div>` : ''}</div>
      <div class="settings-section"><div>${rows || `<div style="color:var(--text-dim);font-size:.83rem">${t('ssh_out_empty')}</div>`}</div>
      ${data.can_admin ? `<button class="s-btn s-btn-primary" id="ssh-out-add" style="margin-top:12px" ${data.available ? '' : 'disabled'}>${t('ssh_out_add')}</button>` : `<div style="margin-top:10px;color:var(--text-dim);font-size:.82rem">${t('ssh_out_admin_required')}</div>`}</div>`;
    const refresh = () => renderSshOutgoing(panel, esc);

    panel.querySelectorAll('.ssh-out-command').forEach(menu => {
      const connection = data.connections.find(c => c.id === menu.dataset.id);
      menu.querySelector('.ssh-out-copy-command').onclick = async () => {
        try {
          if (navigator.clipboard) await navigator.clipboard.writeText(connection.terminal_command);
          else {
            const field = document.createElement('textarea');
            field.value = connection.terminal_command;
            field.style.cssText = 'position:fixed;opacity:0';
            field.readOnly = true;
            menu.appendChild(field);
            try {
              field.select();
              if (!document.execCommand('copy')) throw new Error('copy failed');
            } finally { field.remove(); }
          }
          menu.open = false;
          menu.querySelector('summary').focus();
          mvmOS.toast(t('ssh_out_copied'));
        } catch (_) { mvmOS.toast(t('ssh_out_copy_failed')); }
      };
      menu.querySelector('.ssh-out-open-terminal').onclick = async () => {
        menu.open = false;
        try {
          if (!/^[0-9a-f]{32}$/.test(connection.id)) throw new Error('invalid connection ID');
          await Terminal.run(`mvmssh ${connection.id}`, { newWindow: true });
        } catch (_) { mvmOS.toast(t('tc_run_failed')); }
      };
    });

    function showKey(connection) {
      const ov = overlay(`<div style="font-weight:700;margin-bottom:10px">${t('ssh_out_key_title')}</div><div style="font-size:.8rem;color:var(--text-dim);line-height:1.45;margin-bottom:10px">${t('ssh_out_key_hint')}</div><textarea readonly rows="4" class="s-input" style="width:100%;box-sizing:border-box;font:0.74rem monospace;resize:none">${esc(connection.public_key)}</textarea><div id="sok-result" style="font-size:.8rem;margin-top:10px;min-height:1.2em"></div><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px"><button class="s-btn-sm" id="sok-copy">${t('ssh_out_copy')}</button><button class="s-btn-sm" id="sok-test">${t('ssh_out_test')}</button><button class="s-btn" id="sok-done">${t('ssh_out_done')}</button></div>`);
      const area = ov.querySelector('textarea'); area.addEventListener('focus', () => area.select());
      ov.querySelector('#sok-copy').onclick = async () => {
        try { await navigator.clipboard.writeText(connection.public_key); } catch (_) { area.focus(); area.select(); document.execCommand('copy'); }
        ov.querySelector('#sok-copy').textContent = t('ssh_out_copied');
      };
      ov.querySelector('#sok-test').onclick = async () => {
        const out = ov.querySelector('#sok-result'); out.style.color = 'var(--text-dim)'; out.textContent = t('ssh_out_testing');
        try {
          const r = await request(`/api/ssh-connections/${connection.id}/test`, {method: 'POST'});
          out.style.color = r.ok ? '#55b971' : '#e05555';
          out.textContent = r.ok ? t('ssh_out_test_ok') : (r.error === 'not_allowed' ? t('ssh_out_not_allowed') : t('ssh_out_test_fail', {error: r.error}));
        } catch (e) { out.style.color = '#e05555'; out.textContent = t('ssh_out_test_fail', {error: e.message}); }
      };
      ov.querySelector('#sok-done').onclick = () => ov.remove();
    }

    function edit(connection) {
      const c = connection || {name: '', host: '', port: 22, username: '', base_path: '', enabled: true, days: [0, 1, 2, 3, 4, 5, 6], start_time: '00:00', end_time: '24:00'};
      const field = (id, label, value, extra = '') => `<label style="font-size:.8rem;display:block;margin-bottom:10px">${label}<input id="${id}" name="${id}-${Date.now()}" class="s-input" style="width:100%;margin-top:4px;box-sizing:border-box" value="${esc(value)}" autocomplete="off" data-lpignore="true" data-1p-ignore="true" data-form-type="other" ${extra}></label>`;
      const ov = overlay(`<div style="font-weight:700;margin-bottom:14px">${connection ? t('ssh_access_settings') : t('ssh_out_add')}</div>
        ${field('soc-name', t('ssh_out_name'), c.name, 'maxlength="120"')}
        <div style="display:flex;gap:10px"><div style="flex:1">${field('soc-host', t('ssh_out_host'), c.host, 'placeholder="server.example.com"')}</div><div style="width:90px">${field('soc-port', t('ssh_out_port'), c.port, 'type="number" min="1" max="65535"')}</div></div>
        ${field('soc-user', t('ssh_out_user'), c.username)}
        ${field('soc-path', t('ssh_out_path'), c.base_path, 'placeholder="/home/user/files"')}<div style="font-size:.74rem;color:var(--text-dim);margin:-6px 0 10px">${t('ssh_out_path_hint')}</div>
        <label class="settings-row"><span>${t('ssh_access_enabled_label')}</span><input id="soc-enabled" type="checkbox" ${c.enabled ? 'checked' : ''}></label>
        <div style="font-size:.82rem;margin:12px 0 6px">${t('ssh_access_days')}</div><div style="display:flex;flex-wrap:wrap;gap:8px">${dayNames.map((name, i) => `<label style="font-size:.78rem"><input type="checkbox" class="soc-day" value="${i}" ${c.days.includes(i) ? 'checked' : ''}> ${name}</label>`).join('')}</div>
        <div style="display:flex;gap:12px;margin-top:16px"><label style="flex:1;font-size:.8rem">${t('ssh_access_start')}<select id="soc-start" class="s-input">${timeOptions(c.start_time)}</select></label><label style="flex:1;font-size:.8rem">${t('ssh_access_end')}<select id="soc-end" class="s-input">${timeOptions(c.end_time)}</select></label></div>
        <div id="soc-error" style="color:#e05555;font-size:.8rem;margin-top:10px;min-height:1.2em"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px"><button class="s-btn-sm" id="soc-cancel">${t('cancel')}</button><button class="s-btn" id="soc-save">${connection ? t('save') : t('ssh_out_create')}</button></div>`);
      ov.querySelector('#soc-cancel').onclick = () => ov.remove();
      ov.querySelector('#soc-name').focus();
      ov.querySelector('#soc-save').onclick = async () => {
        const val = id => ov.querySelector('#' + id).value.trim();
        const err = ov.querySelector('#soc-error'); err.textContent = '';
        if (!val('soc-name') || !val('soc-host') || !val('soc-user')) { err.textContent = t('ssh_out_required'); return; }
        // Read every field before asking for the password: a browser may fill its saved user name into the field above the password box.
        const payload = {name: val('soc-name'), host: val('soc-host'), port: Number(val('soc-port')) || 22, username: val('soc-user'), base_path: val('soc-path'),
          enabled: ov.querySelector('#soc-enabled').checked, days: [...ov.querySelectorAll('.soc-day:checked')].map(el => Number(el.value)),
          start_time: ov.querySelector('#soc-start').value, end_time: ov.querySelector('#soc-end').value};
        const pass = await password(); if (pass === null) return;
        payload.password = pass;
        try {
          const saved = await request(connection ? `/api/ssh-connections/${connection.id}` : '/api/ssh-connections', {method: connection ? 'PUT' : 'POST', body: JSON.stringify(payload)});
          ov.remove(); await refresh();
          if (!connection) showKey(saved);
        } catch (e) { err.textContent = e.message; }
      };
    }

    panel.querySelector('#ssh-out-add')?.addEventListener('click', () => edit(null));
    panel.querySelectorAll('.ssh-out-key').forEach(b => b.addEventListener('click', () => showKey(data.connections.find(c => c.id === b.dataset.id))));
    panel.querySelectorAll('.ssh-out-edit').forEach(b => b.addEventListener('click', () => edit(data.connections.find(c => c.id === b.dataset.id))));
    panel.querySelectorAll('.ssh-out-delete').forEach(b => b.addEventListener('click', async () => {
      if (!confirm(t('ssh_out_remove_confirm'))) return;
      const pass = await password(); if (pass === null) return;
      try { await request(`/api/ssh-connections/${b.dataset.id}`, {method: 'DELETE', body: JSON.stringify({password: pass})}); await refresh(); } catch (e) { alert(e.message); }
    }));
  }

  let sshMode = 'in';
  let sshInfoOpen = false;
  async function renderSshAccess(body) {
    const outer = body.querySelector('#sp-sshaccess');
    if (!outer) return;
    const esc = value => String(value).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    outer.innerHTML = `<div style="display:flex;gap:6px;margin-bottom:14px;align-items:center">${[['in','ssh_mode_incoming'],['out','ssh_mode_outgoing']].map(([mode, key]) => `<button class="${sshMode === mode ? 's-btn s-btn-primary' : 's-btn-sm'}" data-ssh-mode="${mode}">${t(key)}</button>`).join('')}<button class="s-btn-sm" id="ssh-info-btn" style="margin-left:auto;border-radius:50%;width:28px;height:28px;padding:0;font-weight:700" title="${esc(t('ssh_help_title'))}" aria-expanded="${sshInfoOpen}">i</button></div><div id="ssh-info" class="settings-section" style="${sshInfoOpen ? '' : 'display:none;'}margin-bottom:14px"><div class="settings-section-title">${t('ssh_help_title')}</div><div style="font-size:.82rem;color:var(--text-dim);line-height:1.5"><p style="margin:0 0 8px">${t('ssh_help_in')}</p><p style="margin:0 0 8px">${t('ssh_help_out')}</p><p style="margin:0">${t('ssh_access_desc')}</p><p style="margin:8px 0 0">${t('ssh_out_desc')}</p></div></div><div class="ssh-view"></div>`;
    outer.querySelector('#ssh-info-btn').addEventListener('click', () => { sshInfoOpen = !sshInfoOpen; const box = outer.querySelector('#ssh-info'); box.style.display = sshInfoOpen ? '' : 'none'; outer.querySelector('#ssh-info-btn').setAttribute('aria-expanded', sshInfoOpen); });
    outer.querySelectorAll('[data-ssh-mode]').forEach(button => button.addEventListener('click', () => { sshMode = button.dataset.sshMode; renderSshAccess(body); }));
    const panel = outer.querySelector('.ssh-view');
    if (sshMode === 'out') return renderSshOutgoing(panel, esc);
    panel.innerHTML = `<div style="color:var(--text-dim);font-size:.85rem">${t('loading')}</div>`;
    let status, keys;
    try {
      status = await fetch('/api/ssh-access/status').then(r => r.json());
      if (!status.requires_root) keys = await fetch('/api/ssh-access/keys').then(r => r.json());
    } catch (_) {
      panel.innerHTML = `<div style="color:#e05555">${t('ssh_access_load_error')}</div>`;
      return;
    }
    if (!status.supported) {
      panel.innerHTML = `<div class="settings-section"><div class="settings-section-title">${t('ssh_access_title')}</div><div style="color:#e05555">${t('ssh_access_unsupported')}</div></div>`;
      return;
    }
    const rows = Array.isArray(keys) ? keys.map(key => `
      <div class="settings-row" style="align-items:flex-start;gap:12px">
        <div style="flex:1;min-width:0"><div style="font-weight:600">${esc(key.label)} ${key.active_now ? `<span style="color:#55b971;font-size:.75rem">${t('ssh_access_active')}</span>` : `<span style="color:var(--text-dim);font-size:.75rem">${t('ssh_access_inactive')}</span>`}</div><div style="font:0.72rem monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-dim);margin-top:3px">${esc(key.public_key)}</div><div style="font-size:.76rem;color:var(--text-dim);margin-top:4px">${t('ssh_access_schedule')}: ${esc(key.start_time)}–${esc(key.end_time)}</div></div>
        <div style="display:flex;gap:6px"><button class="s-btn-sm ssh-settings" data-id="${key.id}">${t('ssh_access_settings')}</button><button class="s-btn-sm s-btn-danger ssh-delete" data-id="${key.id}">${t('ssh_access_remove')}</button></div>
      </div>`).join('') : '';
    panel.innerHTML = `
      <div class="settings-section"><div class="settings-section-title">${t('ssh_access_title')}</div>${status.enabled ? `<div style="margin-top:2px;color:#55b971;font-size:.82rem">${t('ssh_access_enabled')}</div>` : (status.can_admin ? `<button class="settings-btn" id="ssh-enable" style="margin-top:12px">${t('ssh_access_enable')}</button>` : `<div style="margin-top:10px;color:var(--text-dim);font-size:.82rem">${t('ssh_access_root_required')}</div>`)}</div>
      <div class="settings-section" ${status.enabled ? '' : 'style="opacity:.55;pointer-events:none"'}><div class="settings-section-title">${t('ssh_access_keys')}</div><div id="ssh-keys">${rows || `<div style="color:var(--text-dim);font-size:.83rem">${t('ssh_access_empty')}</div>`}</div><button class="s-btn s-btn-primary" id="ssh-add" style="margin-top:12px">${t('ssh_access_add')}</button></div>`;
    const password = () => window.mvmOS.confirmPassword(t('ssh_access_title'), t('ssh_access_password_prompt'));
    const request = async (url, options) => {
      const res = await fetch(url, options);
      if (!res.ok) { const data = await res.json().catch(() => ({})); throw new Error(data.detail || t('ssh_access_action_error')); }
      return res.json();
    };
    panel.querySelector('#ssh-enable')?.addEventListener('click', async () => {
      const pass = await password(); if (pass === null) return;
      try { await request('/api/ssh-access/enable', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pass})}); renderSshAccess(body); } catch (e) { alert(e.message); }
    });
    panel.querySelector('#ssh-add')?.addEventListener('click', () => {
      const ov = document.createElement('div'); ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center';
      ov.innerHTML=`<div style="background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:20px;width:420px;max-width:92%"><div style="font-weight:700;margin-bottom:14px">${t('ssh_access_add')}</div><label style="font-size:.8rem;display:block;margin-bottom:6px">${t('ssh_access_label_prompt')}<input id="sak-label" class="s-input" style="width:100%;margin-top:4px;box-sizing:border-box"></label><label style="font-size:.8rem;display:block">${t('ssh_access_key_prompt')}<textarea id="sak-key" class="s-input" rows="5" style="width:100%;margin-top:4px;box-sizing:border-box;font:0.75rem monospace;resize:vertical"></textarea></label><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:18px"><button id="sak-cancel" class="s-btn-sm">${t('cancel')}</button><button id="sak-save" class="s-btn">${t('save')}</button></div></div>`;
      document.body.appendChild(ov);
      ov.querySelector('#sak-cancel').onclick=()=>ov.remove();
      ov.querySelector('#sak-label').focus();
      ov.querySelector('#sak-save').onclick=async()=>{
        const label=ov.querySelector('#sak-label').value.trim(), public_key=ov.querySelector('#sak-key').value.trim();
        if(!label||!public_key) return;
        const pass=await password(); if(pass===null) return;
        try { await request('/api/ssh-access/keys',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,public_key,password:pass})}); ov.remove(); renderSshAccess(body); } catch(e){ alert(e.message); }
      };
    });
    panel.querySelectorAll('.ssh-settings').forEach(button => button.addEventListener('click', async () => {
      const key = keys.find(item => item.id === Number(button.dataset.id)); if (!key) return;
      const dayNames = [t('ssh_access_mon'),t('ssh_access_tue'),t('ssh_access_wed'),t('ssh_access_thu'),t('ssh_access_fri'),t('ssh_access_sat'),t('ssh_access_sun')];
      const hour12 = currentSettings.time_format === '12';
      const formatTime = value => { if (value === '24:00') return hour12 ? '12:00 AM' : value; const [h,m]=value.split(':').map(Number); return hour12 ? `${((h+11)%12)+1}:${String(m).padStart(2,'0')} ${h<12?'AM':'PM'}` : value; };
      const timeValues = Array.from({length:97}, (_,i) => i === 96 ? '24:00' : `${String(Math.floor(i/4)).padStart(2,'0')}:${String((i%4)*15).padStart(2,'0')}`);
      const timeOptions = selected => timeValues.map(value => `<option value="${value}" ${value===selected?'selected':''}>${formatTime(value)}</option>`).join('');
      const ov = document.createElement('div'); ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center';
      ov.innerHTML=`<div style="background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:20px;width:360px;max-width:92%"><div style="font-weight:700;margin-bottom:14px">${t('ssh_access_settings')}</div><label class="settings-row"><span>${t('ssh_access_enabled_label')}</span><input id="sak-enabled" type="checkbox" ${key.enabled?'checked':''}></label><div style="font-size:.82rem;margin:12px 0 6px">${t('ssh_access_days')}</div><div style="display:flex;flex-wrap:wrap;gap:8px">${dayNames.map((name,i)=>`<label style="font-size:.78rem"><input type="checkbox" class="sak-day" value="${i}" ${key.days.includes(i)?'checked':''}> ${name}</label>`).join('')}</div><div style="display:flex;gap:12px;margin-top:16px"><label style="flex:1;font-size:.8rem">${t('ssh_access_start')}<select id="sak-start" class="s-input">${timeOptions(key.start_time)}</select></label><label style="flex:1;font-size:.8rem">${t('ssh_access_end')}<select id="sak-end" class="s-input">${timeOptions(key.end_time)}</select></label></div><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:18px"><button id="sak-cancel" class="s-btn-sm">${t('cancel')}</button><button id="sak-save" class="s-btn">${t('save')}</button></div></div>`;
      document.body.appendChild(ov); ov.querySelector('#sak-cancel').onclick=()=>ov.remove();
      ov.querySelector('#sak-save').onclick=async()=>{ const pass=await password(); if(pass===null)return; const days=[...ov.querySelectorAll('.sak-day:checked')].map(el=>Number(el.value)); const start_time=ov.querySelector('#sak-start').value, end_time=ov.querySelector('#sak-end').value; try { await request(`/api/ssh-access/keys/${key.id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pass,days,start_time,end_time,enabled:ov.querySelector('#sak-enabled').checked})}); ov.remove(); renderSshAccess(body); } catch(e){alert(e.message);} };
    }));
    panel.querySelectorAll('.ssh-delete').forEach(button => button.addEventListener('click', async () => {
      if (!confirm(t('ssh_access_remove_confirm'))) return;
      const pass = await password(); if (pass === null) return;
      try { await request(`/api/ssh-access/keys/${button.dataset.id}`, {method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pass})}); renderSshAccess(body); } catch (e) { alert(e.message); }
    }));
  }

  // The token list and editor are shared with the Apps Hub public page, which
  // is where public profiles make theirs, so both load the same file.
  function _loadExtApiTokens() {
    if (window.ExtApiTokens) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/pub/apphub/extapi-tokens.js?v=1.9.0.5';
      s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function renderExtApi(body) {
    const panel = body.querySelector('#sp-extapi');
    if (!panel) return;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    panel.innerHTML = `<div style="color:var(--text-dim);font-size:.85rem">${t('loading')}</div>`;
    let state;
    try { state = await fetch('/api/extapi/admin').then(r => { if (!r.ok) throw 0; return r.json(); }); }
    catch (_) { panel.innerHTML = `<div style="color:#e05555">${t('extapi_error_generic')}</div>`; return; }

    const appRow = (kind, a) => {
      const note = kind === 'store' && !a.public
        ? `<div style="font-size:.76rem;color:#e0a040;margin-top:2px">${t('extapi_store_not_public')}</div>` : '';
      return `
        <div class="settings-row" style="gap:12px">
          <div style="flex:1;min-width:0">
            <div style="font-weight:500">${esc(a.icon)} ${esc(mvmOS.appName(a))}</div>
            <div style="font-size:.76rem;color:var(--text-dim);margin-top:2px">${t('extapi_functions_count', { n: a.functions.length })}</div>
            ${note}
          </div>
          <label class="toggle" data-extapi-toggle><input type="checkbox" data-kind="${kind}" data-id="${esc(a.id)}" ${a.enabled ? 'checked' : ''} ${state.owner ? '' : 'disabled'}><span class="toggle-slider"></span></label>
        </div>`;
    };
    const list = (kind, apps) => apps.length ? apps.map(a => appRow(kind, a)).join('')
      : `<div style="font-size:.82rem;color:var(--text-dim)">${t('extapi_no_api_apps')}</div>`;

    panel.innerHTML = `
      <div class="settings-section">
        <div class="settings-section-title">${t('extapi_title')}</div>
        <div style="font-size:.82rem;color:var(--text-dim);line-height:1.5">${t('extapi_desc')}</div>
        ${state.owner ? '' : `<div style="font-size:.82rem;color:#e0a040;margin-top:10px">${t('extapi_error_not_owner')}</div>`}
      </div>
      <div class="settings-section">
        <div class="settings-section-title">${t('extapi_core_apps')}</div>
        <div style="font-size:.8rem;color:var(--text-dim);line-height:1.5;margin-bottom:6px">${t('extapi_core_apps_desc')}</div>
        ${list('core', state.core)}
      </div>
      <div class="settings-section">
        <div class="settings-section-title">${t('extapi_store_apps')}</div>
        <div style="font-size:.8rem;color:var(--text-dim);line-height:1.5;margin-bottom:6px">${t('extapi_store_apps_desc')}</div>
        ${list('store', state.store)}
      </div>
      ${state.owner ? `
      <div class="settings-section" id="extapi-tokens-section">
        <div class="settings-section-title">${t('extapi_my_tokens')}</div>
        <div id="extapi-tokens"></div>
      </div>` : ''}`;

    panel.querySelectorAll('[data-extapi-toggle]').forEach(label => {
      const input = label.querySelector('input');
      if (!state.available) {
        window.mvmOS?.premiumGate(label, t('extapi_premium'));
        return;
      }
      input.addEventListener('change', async () => {
        const res = await fetch(`/api/extapi/admin/${input.dataset.kind}/${encodeURIComponent(input.dataset.id)}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled: input.checked }),
        }).catch(() => null);
        if (!res?.ok) { input.checked = !input.checked; alert(t('extapi_error_generic')); return; }
        tokens?.refresh();
      });
    });

    let tokens = null;
    const box = panel.querySelector('#extapi-tokens');
    if (!box) return;
    if (!state.available) {
      box.innerHTML = `<button class="s-btn s-btn-primary">${t('extapi_token_new')}</button>`;
      window.mvmOS?.premiumGate(box.firstElementChild, t('extapi_premium'));
      return;
    }
    try { await _loadExtApiTokens(); }
    catch (_) { box.innerHTML = `<div style="color:#e05555">${t('extapi_error_generic')}</div>`; return; }
    tokens = ExtApiTokens.mount(box, { base: '/api/extapi', noAppsKey: 'extapi_no_apps_core' });
  }

  // Automations: the owner's switch for rules between apps. The change is
  // announced at once, so an open Automations editor shows or drops the other
  // apps without a reload.
  async function renderAutomations(body) {
    const panel = body.querySelector('#sp-automations');
    if (!panel) return;
    panel.innerHTML = `<div style="color:var(--text-dim);font-size:.85rem">${t('loading')}</div>`;
    let state;
    try { state = await fetch('/api/automations/settings').then(r => { if (!r.ok) throw 0; return r.json(); }); }
    catch (_) { panel.innerHTML = `<div style="color:#e05555">${t('auto_error_generic')}</div>`; return; }
    panel.innerHTML = `
      <div class="settings-section">
        <div class="settings-section-title">${t('auto_settings_title')}</div>
        <div style="font-size:.82rem;color:var(--text-dim);line-height:1.5">${t('auto_settings_desc')}</div>
        ${state.owner ? '' : `<div style="font-size:.82rem;color:#e0a040;margin-top:10px">${t('auto_owner_only')}</div>`}
      </div>
      <div class="settings-section">
        <div class="settings-row" style="gap:12px">
          <div style="flex:1;min-width:0">
            <div style="font-weight:500">${t('auto_cross_label')}</div>
            <div style="font-size:.78rem;color:var(--text-dim);margin-top:2px;line-height:1.5">${t('auto_cross_desc')}</div>
          </div>
          <label class="toggle" id="auto-cross-toggle"><input type="checkbox" ${state.cross ? 'checked' : ''} ${state.owner ? '' : 'disabled'}><span class="toggle-slider"></span></label>
        </div>
      </div>`;
    const label = panel.querySelector('#auto-cross-toggle');
    const input = label.querySelector('input');
    if (!state.available) {
      input.checked = false;
      window.mvmOS?.premiumGate(label, t('auto_premium'));
      if (window.mvmOS?.premiumStatus === 'premium') input.disabled = true;
      return;
    }
    input.addEventListener('change', async () => {
      const res = await fetch('/api/automations/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cross: input.checked }),
      }).catch(() => null);
      if (!res?.ok) { input.checked = !input.checked; alert(t('auto_error_generic')); return; }
      window.dispatchEvent(new CustomEvent('automations-settings-changed', { detail: { cross: input.checked } }));
    });
  }

  function renderSystem(body) {
    const panel = body.querySelector('#sp-system');
    if (!panel) return;
    // The panel is built once and only shown and hidden again, so re-entering
    // the tab must not bind a second copy of every listener onto the same
    // elements — repaint the dots and stop.
    if (panel.dataset.wired === '1') { _paintWizardDots(body); return; }
    panel.dataset.wired = '1';
    const cb = panel.querySelector('#s-error-reporting');
    if (!cb) return;
    cb.checked = currentSettings.error_reporting !== false;
    cb.addEventListener('change', () => {
      saveSettings({ error_reporting: cb.checked });
      window.dispatchEvent(new CustomEvent('error-reporting-changed', { detail: cb.checked }));
    });

    // Anonymous statistics are opt-in: anything other than an explicit true is off.
    const stats = panel.querySelector('#s-analytics');
    if (stats) {
      stats.checked = currentSettings.analytics === true;
      stats.addEventListener('change', () => saveSettings({ analytics: stats.checked }));
    }

    const openWiz = panel.querySelector('#s-wizard-open');
    if (openWiz) {
      openWiz.addEventListener('click', async () => {
        // Re-running it is a fresh pass over every step, so the state goes back
        // to unfinished first and only the wizard itself can clear it again.
        await window.Wizard?.reset();
        window.Wizard?.open();
      });
    }
    _paintWizardDots(body);
    const onWizard = () => {
      // The settings window can be closed while the wizard is still open, so the
      // listener retires itself once its panel is no longer on the page.
      if (!body.isConnected) return window.removeEventListener('wizard-changed', onWizard);
      _paintWizardDots(body);
    };
    window.addEventListener('wizard-changed', onWizard);
  }

  // One blue dot on the System tab and one beside the wizard row, both driven by
  // the same "has the wizard got something unseen" flag the backend reports.
  function _paintWizardDots(body) {
    const pending = !!window.Wizard?.isPending?.();
    const tabDot = body.querySelector('#s-system-dot');
    if (tabDot) tabDot.hidden = !pending;
    const catDot = body.querySelector('.settings-cat[data-cat="system"] .settings-tab-dot');
    if (catDot) catDot.hidden = !pending;
    const rowDot = body.querySelector('#s-wizard-dot');
    if (rowDot) rowDot.hidden = !pending;
    const desc = body.querySelector('#s-wizard-desc');
    if (desc) desc.textContent = pending ? t('wiz_settings_pending') : t('wiz_settings_desc');
  }

  return { openWindow, get, initDisplay, loadFMPrefs, loadStartMenuPrefs, defaultStartMenuPrefs, initScreenSaver, initWallpaper, applyStartMenuOpacity: _applyStartMenuOpacity, LANGUAGES, CURRENCIES, TIMEZONES };
})();
