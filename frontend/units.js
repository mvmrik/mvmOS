// Shared units for measured values. An app keeps its numbers in one base unit
// (temperature °C, speed m/s, pressure hPa) and shows them through this helper,
// so the system setting, or the signed-in Apps Hub profile's own choice, applies.
// Canonical values and displayed text stay separate: this only ever formats.
(function () {
  'use strict';
  window.mvmOS = window.mvmOS || {};
  if (window.mvmOS.units) return;
  const KINDS = {
    temperature: {key: 'temperature_unit', fallback: 'c', units: {
      c: {symbol: '°C', intl: 'celsius', digits: 0, from: v => v, delta: v => v},
      f: {symbol: '°F', intl: 'fahrenheit', digits: 0, from: v => v * 9 / 5 + 32, delta: v => v * 9 / 5}
    }},
    speed: {key: 'speed_unit', fallback: 'kmh', units: {
      kmh: {symbol: 'km/h', intl: 'kilometer-per-hour', digits: 0, from: v => v * 3.6},
      ms: {symbol: 'm/s', intl: 'meter-per-second', digits: 1, from: v => v},
      mph: {symbol: 'mph', intl: 'mile-per-hour', digits: 0, from: v => v * 2.2369363},
      kn: {symbol: 'kn', digits: 0, from: v => v * 1.9438445}
    }},
    pressure: {key: 'pressure_unit', fallback: 'hpa', units: {
      hpa: {symbol: 'hPa', digits: 0, from: v => v},
      mmhg: {symbol: 'mmHg', digits: 0, from: v => v * 0.75006157},
      inhg: {symbol: 'inHg', digits: 2, from: v => v * 0.02952998}
    }}
  };
  let display = {}, profile = {}, live = null, pending;
  const formats = new Map();

  function source() { return live || window._vosSettings || {}; }
  // The same order as the shared date and time control: the system's own settings
  // when there is a desktop session, otherwise the signed-in profile over the system default.
  function choice(kind) {
    const {key, fallback, units} = KINDS[kind];
    for (const from of [source(), profile, display]) {
      if (from && units[from[key]]) return from[key];
    }
    return fallback;
  }
  function ready() {
    if (!pending) pending = Promise.all([
      fetch('/api/settings/display').then(r => { if (!r.ok) throw Error(); return r.json(); }).then(s => { display = s; }).catch(() => {}),
      !window._vosSettings && localStorage.getItem('apphub_token')
        ? fetch('/api/pub/apphub/me', {headers: {'X-Pub-Token': localStorage.getItem('apphub_token')}})
            .then(r => { if (!r.ok) throw Error(); return r.json(); })
            .then(s => { for (const {key} of Object.values(KINDS)) if (s[key]) profile[key] = s[key]; })
            .catch(() => {})
        : Promise.resolve()
    ]);
    return pending;
  }
  function unit(kind, id) {
    if (!KINDS[kind]) throw new Error('Unknown kind: ' + kind);
    return KINDS[kind].units[id || choice(kind)];
  }
  // value is in the base unit; {delta: true} converts a difference, which has no offset.
  function convert(kind, value, o = {}) {
    const u = unit(kind, o.unit);
    return o.delta && u.delta ? u.delta(value) : u.from(value);
  }
  function numberFormat(lang, digits) {
    const key = lang + '|' + digits;
    if (!formats.has(key)) formats.set(key, new Intl.NumberFormat(lang, {maximumFractionDigits: digits}));
    return formats.get(key);
  }
  // short: just the number and a degree sign for a temperature, e.g. "8°".
  function format(kind, value, o = {}) {
    if (typeof value !== 'number' || !isFinite(value)) return '—';
    const u = unit(kind, o.unit), lang = o.lang || window.mvmOS.lang || window.mvmOS.pubLang || 'en';
    const digits = o.digits ?? u.digits, factor = Math.pow(10, digits);
    let v = Math.round(convert(kind, value, o) * factor) / factor;
    if (Object.is(v, -0) || v === 0) v = 0;
    if (kind === 'temperature' && o.short) return numberFormat(lang, digits).format(v) + '°';
    if (u.intl) {
      const key = `${lang}|${u.intl}|${digits}`;
      try {
        if (!formats.has(key)) formats.set(key, new Intl.NumberFormat(lang, {style: 'unit', unit: u.intl, maximumFractionDigits: digits}));
        return formats.get(key).format(v);
      } catch (_) {}
    }
    return numberFormat(lang, digits).format(v) + '\u00a0' + u.symbol;
  }
  const choices = kind => Object.entries(KINDS[kind].units).map(([value, u]) => ({value, label: u.symbol}));
  window.addEventListener('settings-changed', e => { live = e.detail; });
  window.mvmOS.units = {
    ready, convert, format, choices,
    // A page that edits the signed-in profile hands the new choices over, so nothing shown afterwards is stale.
    adopt: me => { for (const {key} of Object.values(KINDS)) profile[key] = (me && me[key]) || ''; },
    preferences: () => ({temperature: choice('temperature'), speed: choice('speed'), pressure: choice('pressure')}),
    symbol: (kind, id) => unit(kind, id).symbol,
    keys: Object.fromEntries(Object.entries(KINDS).map(([kind, {key}]) => [kind, key]))
  };
})();
