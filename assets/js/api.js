// NEXUS ENGINE v5.0 — Cliente de datos: CoinGecko (BTC), Frankfurter (EUR/USD), Finnhub (acciones), proxy/Twelve Data (histórico)
// Caché en localStorage con TTL 60 s. Si una API falla se usa el precio de referencia auditado y estado REF.
import { POSITIONS, TICKERS, FX, BTC, RULES } from './data.js';

const FINNHUB = 'https://finnhub.io/api/v1';
const FRANKFURTER = 'https://api.frankfurter.dev/v1';
const COINGECKO = 'https://api.coingecko.com/api/v3';
const TWELVE = 'https://api.twelvedata.com';

async function fetchJson(url, { timeout = 9000 } = {}) {
  if (typeof fetch !== 'function') throw new Error('fetch no disponible');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const refUsd = (ticker) => POSITIONS.find((p) => p.ticker === ticker)?.refUsd ?? null;
const isoDate = (d) => d.toISOString().slice(0, 10);
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

export function createApi(store) {
  const ttl = RULES.cacheTtlMs;
  const histTtl = 30 * 60 * 1000;

  function cacheTrack(key) {
    const idx = store.get('cacheIndex', []);
    if (!idx.includes(key)) { idx.push(key); store.set('cacheIndex', idx); }
  }

  async function fetchQuotes(settings, { force = false } = {}) {
    const proxy = (settings.proxyUrl || '').trim().replace(/\/+$/, '');
    const finnhubKey = (settings.finnhubKey || '').trim();
    const cacheKey = `quotes:${proxy ? `proxy:${proxy}` : 'direct'}:${finnhubKey.slice(-6)}`;
    if (!force) {
      const cached = store.cacheGet(cacheKey, ttl);
      if (cached) return { ...cached, fromCache: true };
    }

    const errors = [];
    let fx = FX.ref; let fxSource = 'REF';
    let btcEur = BTC.refLiveEur; let btcUsd = null; let btcSource = 'REF';
    const prices = {}; const sources = {};
    for (const t of TICKERS) { prices[t] = null; sources[t] = 'REF'; }

    if (proxy) {
      try {
        const data = await fetchJson(`${proxy}/api/quotes?symbols=${TICKERS.join(',')}`);
        if (data?.fx && data.fx.eurUsd > 0) { fx = data.fx.eurUsd; fxSource = data.fx.source === 'REF' ? 'REF' : 'LIVE'; }
        if (data?.btc && data.btc.eur > 0) { btcEur = data.btc.eur; btcUsd = data.btc.usd ?? null; btcSource = data.btc.source === 'REF' ? 'REF' : 'LIVE'; }
        if (data?.quotes) {
          for (const t of TICKERS) {
            const q = data.quotes[t];
            if (q && Number.isFinite(q.price) && q.price > 0) { prices[t] = q.price; sources[t] = q.source === 'REF' ? 'REF' : 'LIVE'; }
          }
        }
        if (Array.isArray(data?.errors)) errors.push(...data.errors.map((e) => `Proxy: ${e}`));
      } catch (err) {
        errors.push(`Proxy /api/quotes: ${err.message}`);
      }
    }

    if (fxSource !== 'LIVE') {
      try {
        let data = store.cacheGet('fx', ttl);
        if (!data) {
          try {
            data = await fetchJson(`${FRANKFURTER}/latest?base=EUR&symbols=USD`);
          } catch (errPrimary) {
            const alt = await fetchJson('https://open.er-api.com/v6/latest/EUR'); // respaldo CORS-friendly (solo último dato)
            if (alt?.rates?.USD > 0) data = { rates: { USD: alt.rates.USD }, date: String(alt.time_last_update_utc || '') };
            else throw errPrimary;
          }
          if (data?.rates?.USD > 0) store.cacheSet('fx', data);
        }
        if (data?.rates?.USD > 0) { fx = data.rates.USD; fxSource = 'LIVE'; }
      } catch (err) {
        errors.push(`EUR/USD Frankfurter: ${err.message}`);
      }
    }

    if (btcSource !== 'LIVE') {
      try {
        let data = store.cacheGet('btc', ttl);
        if (!data) { data = await fetchJson(`${COINGECKO}/simple/price?ids=bitcoin&vs_currencies=eur,usd`); store.cacheSet('btc', data); }
        if (data?.bitcoin?.eur > 0) { btcEur = data.bitcoin.eur; btcUsd = data.bitcoin.usd ?? null; btcSource = 'LIVE'; }
      } catch (err) {
        errors.push(`BTC CoinGecko: ${err.message}`);
      }
    }

    const needStocks = TICKERS.filter((t) => sources[t] !== 'LIVE');
    if (needStocks.length && finnhubKey) {
      const results = await Promise.allSettled(needStocks.map((t) =>
        fetchJson(`${FINNHUB}/quote?symbol=${encodeURIComponent(t)}&token=${encodeURIComponent(finnhubKey)}`)));
      results.forEach((r, i) => {
        const t = needStocks[i];
        if (r.status === 'fulfilled' && r.value && Number.isFinite(r.value.c) && r.value.c > 0) {
          prices[t] = r.value.c; sources[t] = 'LIVE';
        } else {
          errors.push(`Finnhub ${t}: ${r.status === 'rejected' ? r.reason?.message || 'error de red' : 'sin precio'}`);
        }
      });
    } else if (needStocks.length && !proxy && !finnhubKey) {
      errors.push('Sin clave Finnhub ni proxy: las 8 acciones usan precios de referencia auditados (REF).');
    }

    for (const t of TICKERS) { if (!(prices[t] > 0)) { prices[t] = refUsd(t); sources[t] = 'REF'; } }

    const liveCount = ['FX', 'BTC', ...TICKERS].filter((k) => (k === 'FX' ? fxSource : k === 'BTC' ? btcSource : sources[k]) === 'LIVE').length;
    const status = liveCount === TICKERS.length + 2 ? 'LIVE' : 'REF';
    const result = {
      status, prices, sources, fx, fxSource, btcEur, btcUsd, btcSource,
      liveCount, totalSources: TICKERS.length + 2, errors,
      partial: liveCount > 0 && status !== 'LIVE',
      fetchedAt: new Date().toISOString(),
    };
    store.cacheSet(cacheKey, result);
    cacheTrack(cacheKey);
    return result;
  }

  async function fetchFxHistory(days = 30, settings = null) {
    const cached = store.cacheGet('hist:fx', histTtl);
    if (cached) return cached;
    const proxy = (settings?.proxyUrl || '').trim().replace(/\/+$/, '');
    if (proxy) {
      try {
        const data = await fetchJson(`${proxy}/api/fx-history?days=${days}`);
        if (Array.isArray(data?.points) && data.points.length) {
          const result = { points: data.points, source: data.source || 'Frankfurter (BCE) vía proxy' };
          store.cacheSet('hist:fx', result);
          return result;
        }
      } catch (_) { /* se intenta la vía directa */ }
    }
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400000);
    const data = await fetchJson(`${FRANKFURTER}/${isoDate(start)}..${isoDate(end)}?base=EUR&symbols=USD`);
    const rates = data?.rates || {};
    const points = Object.keys(rates).sort().map((d) => ({ date: d, value: rates[d]?.USD })).filter((p) => p.value > 0);
    if (!points.length) throw new Error('Frankfurter devolvió una serie vacía');
    const result = { points, source: 'Frankfurter (BCE)' };
    store.cacheSet('hist:fx', result);
    return result;
  }

  async function fetchBtcHistory(days = 30, settings = null) {
    const cached = store.cacheGet('hist:btc', histTtl);
    if (cached) return cached;
    const proxy = (settings?.proxyUrl || '').trim().replace(/\/+$/, '');
    if (proxy) {
      try {
        const data = await fetchJson(`${proxy}/api/btc-history?days=${days}`, { timeout: 15000 });
        if (Array.isArray(data?.points) && data.points.length) {
          const result = { points: data.points, source: data.source || 'CoinGecko vía proxy' };
          store.cacheSet('hist:btc', result);
          return result;
        }
      } catch (_) { /* se intenta la vía directa */ }
    }
    const data = await fetchJson(`${COINGECKO}/coins/bitcoin/market_chart?vs_currency=eur&days=${days}&interval=daily`, { timeout: 12000 });
    const raw = Array.isArray(data?.prices) ? data.prices : [];
    const byDate = new Map();
    for (const [ts, val] of raw) {
      if (Number.isFinite(ts) && val > 0) byDate.set(isoDate(new Date(ts)), val);
    }
    const points = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value }));
    const result = { points, source: 'CoinGecko' };
    store.cacheSet('hist:btc', result);
    return result;
  }

  // Histórico diario de una acción (o SPY): proxy /api/history (Stooq) o Twelve Data free.
  async function fetchStockHistory(symbol, settings) {
    const s = String(symbol).toUpperCase();
    const proxy = (settings.proxyUrl || '').trim().replace(/\/+$/, '');
    const twelveKey = (settings.twelveDataKey || '').trim();
    if (proxy) {
      const data = await fetchJson(`${proxy}/api/history?symbol=${encodeURIComponent(s)}`, { timeout: 15000 });
      if (!Array.isArray(data?.dates) || !Array.isArray(data?.closes) || data.closes.length < 2) throw new Error('respuesta de histórico vacía');
      return { dates: data.dates, closes: data.closes, source: 'Stooq vía proxy' };
    }
    if (twelveKey) {
      const url = `${TWELVE}/time_series?symbol=${encodeURIComponent(s)}&interval=1day&outputsize=180&apikey=${encodeURIComponent(twelveKey)}`;
      const data = await fetchJson(url, { timeout: 15000 });
      if (data?.status === 'error' || !Array.isArray(data?.values)) throw new Error(data?.message || 'Twelve Data sin datos');
      const values = [...data.values].reverse();
      const dates = values.map((v) => v.datetime);
      const closes = values.map((v) => Number(v.close));
      if (closes.some((c) => !(c > 0))) throw new Error('precios inválidos en la serie');
      return { dates, closes, source: 'Twelve Data' };
    }
    throw new Error('Sin fuente de histórico: configura un proxy o una clave de Twelve Data');
  }

  // Carga el histórico de las 8 acciones + SPY (para vol, RSI, beta, correlaciones, VaR histórico).
  async function loadStockHistory(settings, onProgress) {
    const proxy = (settings.proxyUrl || '').trim();
    const twelveKey = (settings.twelveDataKey || '').trim();
    if (!proxy && !twelveKey) {
      return { ok: false, stocks: {}, spy: null, errors: ['Configura el proxy del backend o una clave de Twelve Data para cargar histórico de acciones.'] };
    }
    // Con Twelve Data free (8 créditos/min) se cargan 7 acciones + SPY y SPCX al final.
    const order = ['MU', 'SKHY', 'ASML', 'NVDA', 'STX', 'TSM', 'GOOGL', 'SPY', 'SPCX'];
    const stocks = {}; let spy = null; const errors = [];
    for (const sym of order) {
      try {
        const res = await fetchStockHistory(sym, settings);
        if (sym === 'SPY') spy = res;
        else stocks[sym] = res;
        onProgress?.({ symbol: sym, ok: true, source: res.source, points: res.closes.length });
      } catch (err) {
        errors.push(`${sym}: ${err.message}`);
        onProgress?.({ symbol: sym, ok: false, error: err.message });
        if (sym === 'SPCX') {
          // probable límite de peticiones del plan gratuito o símbolo sin histórico
        }
      }
      if (!proxy && twelveKey) await delay(400);
    }
    return { ok: Object.keys(stocks).length > 0, stocks, spy, errors };
  }

  return { fetchQuotes, fetchFxHistory, fetchBtcHistory, fetchStockHistory, loadStockHistory };
}
