// NEXUS ENGINE v5.0 — Persistencia (localStorage con fallback en memoria para pruebas/Node)
import { TICKERS } from './data.js';

const PREFIX = 'nexus_v5_';
const SECRET_KEYS = ['finnhubKey', 'twelveDataKey', 'telegramToken', 'telegramChatId'];

export const DEFAULT_SETTINGS = Object.freeze({
  finnhubKey: '',
  twelveDataKey: '',
  proxyUrl: '',
  telegramToken: '',
  telegramChatId: '',
  telegramEnabled: false,
  autoRefresh: true,
  refreshSeconds: 60,
  notifications: false,
  demoMode: false,
});

function memoryBackend() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function detectBackend(explicit) {
  if (explicit) return explicit;
  try {
    if (typeof localStorage !== 'undefined') {
      const probe = PREFIX + '__probe__';
      localStorage.setItem(probe, '1');
      localStorage.removeItem(probe);
      return localStorage;
    }
  } catch (_) { /* almacenamiento no disponible */ }
  return memoryBackend();
}

export function sanitizeSettings(settings = {}) {
  const safe = { ...settings };
  for (const k of SECRET_KEYS) {
    const had = Boolean(safe[k]);
    safe[k] = '';
    safe[`has_${k}`] = had;
  }
  return safe;
}

function csvCell(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(snapshots = []) {
  const header = [
    'timestamp', 'fuente', 'corretaje_eur', 'acciones_eur', 'efectivo_eur', 'cripto_eur',
    'btc_precio_eur', 'eur_usd', 'semis_eur', 'memoria_eur',
    ...TICKERS.map((t) => `valor_${t}_eur`),
    ...TICKERS.map((t) => `precio_${t}_usd`),
  ];
  const lines = [header.join(',')];
  for (const s of snapshots) {
    const row = [
      s.timestamp, s.source || '', s.corretaje, s.acciones, s.efectivo, s.cripto,
      s.btcEur, s.fx, s.semis, s.memoria,
      ...TICKERS.map((t) => s.values?.[t]),
      ...TICKERS.map((t) => s.prices?.[t]),
    ];
    lines.push(row.map(csvCell).join(','));
  }
  return lines.join('\n');
}

export function createStore(backend, nowFn = () => new Date()) {
  const be = detectBackend(backend);

  function get(key, fallback) {
    try {
      const raw = be.getItem(PREFIX + key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function set(key, value) {
    try {
      be.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function remove(key) {
    try { be.removeItem(PREFIX + key); } catch (_) { /* noop */ }
  }

  return {
    get, set, remove,

    getSettings() {
      return { ...DEFAULT_SETTINGS, ...(get('settings', {}) || {}) };
    },
    saveSettings(patch) {
      const next = { ...this.getSettings(), ...patch };
      set('settings', next);
      return next;
    },

    getSnapshots() {
      const list = get('snapshots', []);
      return Array.isArray(list) ? list : [];
    },
    addSnapshot(snapshot, { minIntervalMs = 0, max = 500 } = {}) {
      if (!snapshot || !snapshot.timestamp) return null;
      const list = this.getSnapshots();
      const last = list[list.length - 1];
      const t = new Date(snapshot.timestamp).getTime();
      if (last && minIntervalMs > 0) {
        const lt = new Date(last.timestamp).getTime();
        if (Number.isFinite(t) && Number.isFinite(lt) && t - lt < minIntervalMs) return null;
      }
      list.push(snapshot);
      while (list.length > max) list.shift();
      set('snapshots', list);
      return snapshot;
    },
    clearSnapshots() { set('snapshots', []); },

    getAlertLog() {
      const list = get('alertLog', []);
      return Array.isArray(list) ? list : [];
    },
    appendAlerts(alerts = [], { max = 300 } = {}) {
      if (!alerts.length) return this.getAlertLog();
      const log = this.getAlertLog();
      for (const a of alerts) log.push({ ...a, log_id: `${a.timestamp}|${a.ticker}|${a.nivel}` });
      while (log.length > max) log.shift();
      set('alertLog', log);
      return log;
    },
    clearAlertLog() { set('alertLog', []); },

    getThesis() {
      const t = get('thesis', {});
      return t && typeof t === 'object' ? t : {};
    },
    saveThesis(thesis) { set('thesis', thesis || {}); return thesis; },

    cacheGet(key, ttlMs) {
      const entry = get('cache:' + key, null);
      if (!entry || !entry.t) return null;
      if (nowFn().getTime() - entry.t > ttlMs) return null;
      return entry.v;
    },
    cacheSet(key, value) {
      set('cache:' + key, { t: nowFn().getTime(), v: value });
      return value;
    },
    cacheClear() {
      for (const key of ['fx', 'btc', 'hist:fx', 'hist:btc']) remove('cache:' + key);
      // Las claves dinámicas de cotizaciones e histórico se guardan con prefijo cache:quotes/hist
      const idx = get('cacheIndex', []);
      for (const k of idx) remove('cache:' + k);
      remove('cacheIndex');
    },

    exportAll(extra = {}) {
      const settings = sanitizeSettings(this.getSettings());
      return {
        exportedAt: nowFn().toISOString(),
        app: 'NEXUS ENGINE v5.0',
        settings,
        snapshots: this.getSnapshots(),
        alertLog: this.getAlertLog(),
        thesis: this.getThesis(),
        ...extra,
      };
    },

    buildCsv,
  };
}
