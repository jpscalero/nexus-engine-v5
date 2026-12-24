#!/usr/bin/env node
// NEXUS ENGINE v5.0 — Backend opcional (Node >= 18, sin dependencias):
//   · Sirve la app estática en http://127.0.0.1:8787
//   · Proxy CORS con caché: /api/health, /api/quotes, /api/history (Stooq CSV), /api/notify (Telegram)
//   · Cron opcional de alertas (ALERT_INTERVAL_MIN > 0) con dedupe 4 h y aviso Telegram opcional
// Variables de entorno: PORT (8787), HOST (127.0.0.1), FINNHUB_API_KEY, TELEGRAM_BOT_TOKEN,
//   TELEGRAM_CHAT_ID, ALERT_INTERVAL_MIN (0 = cron desactivado).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { POSITIONS, TICKERS, FX, BTC } from '../assets/js/data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const FINNHUB_KEY = (process.env.FINNHUB_API_KEY || '').trim();
const TELEGRAM_TOKEN = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const TELEGRAM_CHAT_ID = (process.env.TELEGRAM_CHAT_ID || '').trim();
const ALERT_INTERVAL_MIN = Number(process.env.ALERT_INTERVAL_MIN || 0);
const TWELVE_KEY = (process.env.TWELVE_DATA_API_KEY || '').trim();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};

const cache = new Map();
function cacheGet(key) {
  const e = cache.get(key);
  if (!e) return null;
  if (Date.now() > e.exp) { cache.delete(key); return null; }
  return e.value;
}
function cacheSet(key, value, ttlMs) { cache.set(key, { exp: Date.now() + ttlMs, value }); return value; }

async function fetchJson(url, { timeout = 8000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json', 'User-Agent': 'NexusEngine/5.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url, { timeout = 12000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'text/csv,text/plain', 'User-Agent': 'NexusEngine/5.0' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function getFx() {
  const cached = cacheGet('fx');
  if (cached) return cached;
  try {
    const d = await fetchJson('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD');
    if (d?.rates?.USD > 0) return cacheSet('fx', { eurUsd: d.rates.USD, date: d.date, source: 'frankfurter' }, 60000);
  } catch (_) { /* fallback */ }
  return { eurUsd: FX.ref, date: 'referencia', source: 'REF' };
}

async function getBtc() {
  const cached = cacheGet('btc');
  if (cached) return cached;
  try {
    const d = await fetchJson('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=eur,usd');
    if (d?.bitcoin?.eur > 0) return cacheSet('btc', { eur: d.bitcoin.eur, usd: d.bitcoin.usd, source: 'coingecko' }, 60000);
  } catch (_) { /* fallback */ }
  return { eur: BTC.refLiveEur, usd: Math.round(BTC.refLiveEur * FX.ref), source: 'REF' };
}

async function getStockQuote(sym) {
  const p = POSITIONS.find((x) => x.ticker === sym);
  const ck = `q:${sym}`;
  const cached = cacheGet(ck);
  if (cached) return cached;
  if (FINNHUB_KEY) {
    try {
      const d = await fetchJson(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(sym)}&token=${encodeURIComponent(FINNHUB_KEY)}`);
      if (d && d.c > 0) return cacheSet(ck, { price: d.c, prevClose: d.pc ?? null, source: 'finnhub' }, 60000);
      return { price: p.refUsd, source: 'REF', error: 'sin precio en Finnhub' };
    } catch (err) {
      return { price: p.refUsd, source: 'REF', error: err.message };
    }
  }
  return { price: p.refUsd, source: 'REF' };
}

async function sendTelegram(text) {
  if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) throw new Error('Telegram no configurado (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID)');
  const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text, disable_web_page_preview: true }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.description || `HTTP ${res.status}`);
  return { ok: true };
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit = 16384) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > limit) { reject(new Error('Cuerpo demasiado grande')); req.destroy(); }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function handleQuotes(url, res) {
  const raw = url.searchParams.get('symbols') || TICKERS.join(',');
  const wanted = raw.split(',').map((s) => s.trim().toUpperCase()).filter((s) => TICKERS.includes(s));
  const [fx, btc] = await Promise.all([getFx(), getBtc()]);
  const quotes = {};
  const errors = [];
  await Promise.all(wanted.map(async (sym) => {
    const q = await getStockQuote(sym);
    quotes[sym] = { price: q.price, source: q.source === 'REF' ? 'REF' : 'LIVE', prevClose: q.prevClose ?? null };
    if (q.error) errors.push(`${sym}: ${q.error}`);
  }));
  if (fx.source === 'REF') errors.push('EUR/USD: usando referencia (Frankfurter no disponible)');
  if (btc.source === 'REF') errors.push('BTC: usando referencia (CoinGecko no disponible)');
  if (!FINNHUB_KEY) errors.push('FINNHUB_API_KEY no configurada en el backend: acciones en REF');
  sendJson(res, 200, {
    timestamp: new Date().toISOString(),
    fx: { eurUsd: fx.eurUsd, date: fx.date, source: fx.source === 'REF' ? 'REF' : 'LIVE' },
    btc: { eur: btc.eur, usd: btc.usd, source: btc.source === 'REF' ? 'REF' : 'LIVE' },
    quotes, errors,
  });
}

async function handleHistory(url, res) {
  const allowed = [...TICKERS, 'SPY'];
  const sym = (url.searchParams.get('symbol') || '').toUpperCase();
  if (!allowed.includes(sym)) {
    sendJson(res, 400, { error: `Símbolo no permitido. Usa: ${allowed.join(', ')}` });
    return;
  }
  const ck = `hist:${sym}`;
  const cached = cacheGet(ck);
  if (cached) { sendJson(res, 200, cached); return; }
  const errors = [];
  try {
    const stooq = `${sym.toLowerCase()}.us`;
    const csv = await fetchText(`https://stooq.com/q/d/l/?s=${stooq}&i=d`);
    if (/<html/i.test(csv.slice(0, 200))) throw new Error('Stooq bloqueó la petición (verificación anti-bot)');
    const lines = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter(Boolean);
    const dates = []; const closes = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',');
      if (cols.length < 5) continue;
      const d = cols[0];
      const close = Number(cols[4]);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d) && close > 0) { dates.push(d); closes.push(close); }
    }
    if (closes.length < 10) throw new Error('Stooq devolvió una serie vacía o demasiado corta');
    const n = 200;
    const result = { symbol: sym, dates: dates.slice(-n), closes: closes.slice(-n), source: 'Stooq' };
    cacheSet(ck, result, 3600000);
    sendJson(res, 200, result);
    return;
  } catch (err) {
    errors.push(`Stooq: ${err.message}`);
  }
  if (TWELVE_KEY) {
    try {
      const d = await fetchJson(`https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=1day&outputsize=180&apikey=${encodeURIComponent(TWELVE_KEY)}`, { timeout: 12000 });
      if (d?.status === 'error' || !Array.isArray(d?.values)) throw new Error(d?.message || 'respuesta sin valores');
      const values = [...d.values].reverse();
      const dates = values.map((v) => String(v.datetime).slice(0, 10));
      const closes = values.map((v) => Number(v.close));
      if (closes.length < 10 || closes.some((c) => !(c > 0))) throw new Error('serie inválida o demasiado corta');
      const result = { symbol: sym, dates, closes, source: 'Twelve Data' };
      cacheSet(ck, result, 3600000);
      sendJson(res, 200, result);
      return;
    } catch (err) {
      errors.push(`Twelve Data: ${err.message}`);
    }
  }
  sendJson(res, 502, { error: `Histórico ${sym}: ${errors.join(' · ')}` });
}

async function handleFxHistory(url, res) {
  const days = Math.min(365, Math.max(7, Number(url.searchParams.get('days') || 30) || 30));
  const ck = `fxh:${days}`;
  const cached = cacheGet(ck);
  if (cached) { sendJson(res, 200, cached); return; }
  try {
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400000);
    const iso = (d) => d.toISOString().slice(0, 10);
    const data = await fetchJson(`https://api.frankfurter.dev/v1/${iso(start)}..${iso(end)}?base=EUR&symbols=USD`);
    const rates = data?.rates || {};
    const points = Object.keys(rates).sort().map((d) => ({ date: d, value: rates[d]?.USD })).filter((p) => p.value > 0);
    if (!points.length) throw new Error('serie vacía');
    const result = { points, source: 'Frankfurter (BCE)' };
    cacheSet(ck, result, 30 * 60 * 1000);
    sendJson(res, 200, result);
  } catch (err) {
    sendJson(res, 502, { error: `Histórico FX: ${err.message}` });
  }
}

async function handleBtcHistory(url, res) {
  const days = Math.min(365, Math.max(7, Number(url.searchParams.get('days') || 30) || 30));
  const ck = `btch:${days}`;
  const cached = cacheGet(ck);
  if (cached) { sendJson(res, 200, cached); return; }
  try {
    const data = await fetchJson(`https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=eur&days=${days}&interval=daily`, { timeout: 12000 });
    const raw = Array.isArray(data?.prices) ? data.prices : [];
    const byDate = new Map();
    for (const [ts, val] of raw) {
      if (Number.isFinite(ts) && val > 0) byDate.set(new Date(ts).toISOString().slice(0, 10), val);
    }
    const points = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value }));
    if (!points.length) throw new Error('CoinGecko devolvió una serie vacía');
    const result = { points, source: 'CoinGecko' };
    cacheSet(ck, result, 30 * 60 * 1000);
    sendJson(res, 200, result);
  } catch (err) {
    sendJson(res, 502, { error: `Histórico BTC: ${err.message}` });
  }
}

async function handleNotify(req, res) {
  try {
    const raw = await readBody(req);
    const { text } = JSON.parse(raw || '{}');
    if (!text || typeof text !== 'string') { sendJson(res, 400, { ok: false, error: 'Falta el campo text' }); return; }
    await sendTelegram(text.slice(0, 3900));
    sendJson(res, 200, { ok: true });
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err.message });
  }
}

const ALLOWED_STATIC = (rel) => rel === '/index.html' || rel === '/manifest.webmanifest' || rel === '/service-worker.js'
  || rel.startsWith('/assets/') || rel.startsWith('/icons/');

function serveStatic(pathname, res) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (_) { res.writeHead(400); res.end('Bad request'); return; }
  if (rel === '/') rel = '/index.html';
  if (!ALLOWED_STATIC(rel)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('No encontrado'); return; }
  const filePath = path.normalize(path.join(ROOT, rel));
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end('Prohibido'); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('No encontrado'); return; }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' || ext === '.webmanifest' ? 'no-cache' : 'public, max-age=86400',
      'Service-Worker-Allowed': '/',
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }
    if (url.pathname === '/api/health') {
      sendJson(res, 200, { ok: true, service: 'nexus-engine-v5', hasFinnhub: Boolean(FINNHUB_KEY), hasTwelveData: Boolean(TWELVE_KEY), hasTelegram: Boolean(TELEGRAM_TOKEN && TELEGRAM_CHAT_ID), cronIntervalMin: ALERT_INTERVAL_MIN, cacheKeys: cache.size, timestamp: new Date().toISOString() });
      return;
    }
    if (url.pathname === '/api/quotes' && req.method === 'GET') { await handleQuotes(url, res); return; }
    if (url.pathname === '/api/history' && req.method === 'GET') { await handleHistory(url, res); return; }
    if (url.pathname === '/api/fx-history' && req.method === 'GET') { await handleFxHistory(url, res); return; }
    if (url.pathname === '/api/btc-history' && req.method === 'GET') { await handleBtcHistory(url, res); return; }
    if (url.pathname === '/api/notify' && req.method === 'POST') { await handleNotify(req, res); return; }
    if (url.pathname.startsWith('/api/')) { sendJson(res, 404, { error: 'Ruta API no encontrada' }); return; }
    if (req.method === 'GET' || req.method === 'HEAD') { serveStatic(url.pathname, res); return; }
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Método no permitido');
  } catch (err) {
    sendJson(res, 500, { error: err?.message || 'Error interno' });
  }
});

// ── Cron opcional de alertas (dedupe 4 h en memoria; sin estado persistente) ──
const lastSent = new Map();
function shouldSend(key, now) {
  const last = lastSent.get(key) || 0;
  if (now - last >= 4 * 60 * 60 * 1000) { lastSent.set(key, now); return true; }
  return false;
}
const levelForDrop = (price, ref) => {
  const drop = (1 - price / ref) * 100;
  return drop >= 20 - 0.01 ? '-20 %' : drop >= 15 - 0.01 ? '-15 %' : drop >= 10 - 0.01 ? '-10 %' : null;
};
async function cronCheck() {
  try {
    const fx = await getFx();
    const btc = await getBtc();
    const now = Date.now();
    const alerts = [];
    for (const p of POSITIONS) {
      const q = await getStockQuote(p.ticker);
      const lvl = levelForDrop(q.price, p.refUsd);
      if (lvl && shouldSend(`${p.ticker}|${lvl}`, now)) {
        alerts.push(`[FREEBUFF][${lvl}][${p.ticker}] ${q.price} USD vs ref ${p.refUsd} USD (${q.source}). Efectivo 3,94 € < 50 €: MANTENER / NO COMPRAR POR LIQUIDEZ.`);
      }
    }
    const lvlBtc = levelForDrop(btc.eur, BTC.refAnchorEur);
    if (lvlBtc && shouldSend(`BTC|${lvlBtc}`, now)) {
      alerts.push(`[FREEBUFF][${lvlBtc}][BTC] ${btc.eur} € vs ancla ${BTC.refAnchorEur} €. Efectivo < 100 €: NO COMPRAR POR LIQUIDEZ. No vender antes de 18,49 €.`);
    }
    if (fx.eurUsd >= FX.alert5 && shouldSend('FX|+5', now)) {
      alerts.push(`[FREEBUFF][FX][EUR/USD] ${fx.eurUsd} ≥ 1,1212 (+5 % vs 1,0678). Etiquetar caídas en EUR como EFECTO DIVISA.`);
    }
    for (const text of alerts) {
      console.log(`[cron ${new Date().toISOString()}] ${text}`);
      if (TELEGRAM_TOKEN && TELEGRAM_CHAT_ID) { await sendTelegram(text).catch((e) => console.warn('[cron] Telegram:', e.message)); }
    }
  } catch (err) {
    console.warn('[cron] error:', err.message);
  }
}

server.listen(PORT, HOST, () => {
  console.log(`NEXUS ENGINE v5.0 disponible en http://${HOST}:${PORT}`);
  console.log(`  Proxy: /api/quotes · /api/history?symbol=MU · /api/health · POST /api/notify`);
  console.log(`  Finnhub: ${FINNHUB_KEY ? 'configurado' : 'NO configurado (acciones en REF)'} · Telegram: ${TELEGRAM_TOKEN && TELEGRAM_CHAT_ID ? 'configurado' : 'no configurado'}`);
  if (ALERT_INTERVAL_MIN > 0) {
    console.log(`  Cron de alertas activo cada ${ALERT_INTERVAL_MIN} min (dedupe 4 h en memoria)`);
    setInterval(cronCheck, ALERT_INTERVAL_MIN * 60000);
  }
});

export { server };
