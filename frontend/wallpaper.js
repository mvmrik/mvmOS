const Wallpaper = (() => {
  let _timer = null;
  const _IMG_EXT = new Set(['jpg','jpeg','png','gif','webp','bmp','svg']);

  function _el() { return document.getElementById('desktop-wallpaper'); }

  // A live wallpaper is drawn by an installed app (mvmOS.registerSurface). It sits in its own
  // layer under the icons and windows and never takes the mouse.
  let _live = null, _liveSeq = 0;

  function _stopLive() {
    _liveSeq++;
    const live = _live;
    _live = null;
    if (!live) return;
    document.removeEventListener('visibilitychange', live.onVisibility);
    try { live.handle?.destroy?.(); } catch (_) {}
    live.layer.remove();
  }

  async function _applyApp(el, cfg) {
    const appId = cfg.wp_app || '';
    const surface = window.mvmOS?.surfaces?.()[appId]?.wallpaper;
    // The app may register a moment later; apply() runs again when it does.
    if (!surface) { _applyLogo(el); return; }
    el.style.backgroundImage = 'none';
    el.style.opacity = '1';
    const layer = document.createElement('div');
    layer.className = 'wallpaper-live';
    layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
    el.appendChild(layer);
    const seq = ++_liveSeq;
    const live = { layer, handle: null, onVisibility: null };
    live.onVisibility = () => {
      if (document.hidden) live.handle?.pause?.(); else live.handle?.resume?.();
    };
    _live = live;
    document.addEventListener('visibilitychange', live.onVisibility);
    try {
      const handle = await surface.mount(layer, {
        mode: 'wallpaper',
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
      if (seq !== _liveSeq) handle?.destroy?.(); else live.handle = handle;
    } catch (e) {
      console.error('mvmOS: live wallpaper', appId, e);
      if (seq === _liveSeq) { _stopLive(); _applyLogo(el); }
    }
  }

  function _applyLogo(el) {
    el.style.backgroundImage = "url('/logo.png')";
    el.style.backgroundSize = '180px auto';
    el.style.backgroundPosition = 'center';
    el.style.backgroundRepeat = 'no-repeat';
    el.style.opacity = '1';
  }

  async function _applyFolder(el, cfg) {
    let home = '/root', isRoot = true;
    try {
      const d = await (await fetch('/api/auth/whoami')).json();
      const u = d.effective_user;
      home = u === 'root' ? '/root' : `/home/${u}`;
      isRoot = u === 'root';
    } catch {}

    const folder = cfg.wp_folder || '';
    const dir = folder ? `${home}/${folder}` : home;

    let photos = [];
    try {
      const d = await (await fetch(`/api/files?path=${encodeURIComponent(dir)}${isRoot ? '&as_root=true' : ''}`)).json();
      photos = (d.entries || [])
        .filter(e => !(e.is_dir || e.type === 'dir') && _IMG_EXT.has(e.name.split('.').pop().toLowerCase()))
        .map(e => `/api/files/raw?path=${encodeURIComponent(dir + '/' + e.name)}`);
    } catch {}

    if (!photos.length) { _applyLogo(el); return; }

    for (let i = photos.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [photos[i], photos[j]] = [photos[j], photos[i]];
    }

    let idx = 0;
    function _show() {
      el.style.opacity = '0';
      setTimeout(() => {
        el.style.backgroundImage = `url('${photos[idx]}')`;
        el.style.backgroundSize = 'cover';
        el.style.backgroundPosition = 'center';
        el.style.backgroundRepeat = 'no-repeat';
        el.style.opacity = '1';
        idx = (idx + 1) % photos.length;
      }, 600);
    }
    _show();
    const mins = parseInt(cfg.wp_period || '10');
    _timer = setInterval(_show, mins * 60 * 1000);
  }

  async function apply() {
    clearInterval(_timer);
    _timer = null;
    _stopLive();
    const el = _el();
    if (!el) return;

    let cfg = {};
    try { cfg = await (await fetch('/api/settings')).json(); } catch {}

    const type = cfg.wp_type || 'logo';

    if (type === 'logo') {
      _applyLogo(el);
    } else if (type === 'static') {
      const path = cfg.wp_static_path || '';
      if (path) {
        el.style.backgroundImage = `url('/api/files/raw?path=${encodeURIComponent(path)}')`;
        el.style.backgroundSize = 'cover';
        el.style.backgroundPosition = 'center';
        el.style.backgroundRepeat = 'no-repeat';
        el.style.opacity = '1';
      } else {
        _applyLogo(el);
      }
    } else if (type === 'folder') {
      await _applyFolder(el, cfg);
    } else if (type === 'app') {
      await _applyApp(el, cfg);
    }
  }

  window.addEventListener('wallpaper-changed', apply);
  // The chosen app can register after the first apply (or leave when it is uninstalled).
  window.addEventListener('surfaces-changed', async () => {
    let cfg = {};
    try { cfg = await (await fetch('/api/settings')).json(); } catch { return; }
    const wanted = cfg.wp_type === 'app' && window.mvmOS?.surfaces?.()[cfg.wp_app]?.wallpaper;
    if (wanted && !_live) apply();
    else if (!wanted && _live) apply();
  });

  return { apply };
})();
