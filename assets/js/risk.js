// NEXUS ENGINE v5.0 — Riesgo de mercado: volatilidad, drawdown, RSI, beta, correlaciones, VaR, Monte Carlo, scorecard
import {
  TICKERS, POSITIONS, BTC, EST_VOL, EST_CORR, EST_CORR_TICKERS, LIQUIDITY_SCORE, EARNINGS,
} from './data.js';
import { round, clamp } from './analytics.js';

export const RISK_METHODS = Object.freeze({
  para: 'VaR paramétrico 95 % (1 día) = valor × 1,645 × σ diaria',
  hist: 'VaR histórico 95 % (1 día) = percentil 5 de retornos diarios de la cartera',
});

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

function stdev(a) {
  if (a.length < 2) return null;
  const m = mean(a);
  const v = a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1);
  return Math.sqrt(v);
}

export function simpleReturns(closes) {
  const out = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0 && closes[i] > 0) out.push(closes[i] / closes[i - 1] - 1);
  }
  return out;
}

export function logReturns(closes) {
  const out = [];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i - 1] > 0 && closes[i] > 0) out.push(Math.log(closes[i] / closes[i - 1]));
  }
  return out;
}

// ── f) Máximo drawdown y drawdown actual ──
export function maxDrawdown(values) {
  if (!Array.isArray(values) || values.length < 2) return null;
  let peak = values[0];
  let peakIdx = 0;
  let maxDD = 0;
  let maxPeakIdx = 0;
  let maxTroughIdx = 0;
  for (let i = 1; i < values.length; i++) {
    if (values[i] > peak) { peak = values[i]; peakIdx = i; }
    const dd = values[i] / peak - 1;
    if (dd < maxDD) { maxDD = dd; maxPeakIdx = peakIdx; maxTroughIdx = i; }
  }
  const allTimePeak = Math.max(...values);
  return {
    maxDDPct: maxDD * 100,
    peakIndex: maxPeakIdx,
    troughIndex: maxTroughIdx,
    peakValue: values[maxPeakIdx],
    troughValue: values[maxTroughIdx],
    currentDDPct: (values[values.length - 1] / allTimePeak - 1) * 100,
    allTimePeak,
  };
}

// ── e) Volatilidad anualizada ──
export function annualizedVolPct(closes) {
  if (!Array.isArray(closes) || closes.length < 15) return null;
  const lr = logReturns(closes);
  const sd = stdev(lr);
  return sd === null ? null : sd * Math.sqrt(252) * 100;
}

// ── g) RSI(14) de Wilder ──
export function rsi14(closes, period = 14) {
  if (!Array.isArray(closes) || closes.length < period + 1) return null;
  const changes = [];
  for (let i = 1; i < closes.length; i++) changes.push(closes[i] - closes[i - 1]);
  let gain = 0;
  let loss = 0;
  for (let i = 0; i < period; i++) {
    if (changes[i] > 0) gain += changes[i]; else loss -= changes[i];
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  for (let i = period; i < changes.length; i++) {
    const g = changes[i] > 0 ? changes[i] : 0;
    const l = changes[i] < 0 ? -changes[i] : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
  }
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

// ── h) Beta y correlaciones ──
export function betaFromCloses(assetCloses, benchCloses) {
  if (!Array.isArray(assetCloses) || !Array.isArray(benchCloses)) return null;
  const n = Math.min(assetCloses.length, benchCloses.length);
  if (n < 30) return null;
  const a = assetCloses.slice(-n);
  const b = benchCloses.slice(-n);
  const ra = simpleReturns(a);
  const rb = simpleReturns(b);
  const ma = mean(ra);
  const mb = mean(rb);
  let cov = 0;
  let varB = 0;
  for (let i = 0; i < ra.length; i++) {
    cov += (ra[i] - ma) * (rb[i] - mb);
    varB += (rb[i] - mb) ** 2;
  }
  if (varB === 0) return null;
  return cov / varB;
}

export function correlationFromReturns(ra, rb) {
  const n = Math.min(ra.length, rb.length);
  if (n < 20) return null;
  const a = ra.slice(-n);
  const b = rb.slice(-n);
  const ma = mean(a);
  const mb = mean(b);
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (a[i] - ma) * (b[i] - mb);
    va += (a[i] - ma) ** 2;
    vb += (b[i] - mb) ** 2;
  }
  if (va === 0 || vb === 0) return null;
  return cov / Math.sqrt(va * vb);
}

export function correlationFromCloses(a, b) {
  return correlationFromReturns(simpleReturns(a), simpleReturns(b));
}

export function correlationMatrixFromSeries(seriesMap, tickers = TICKERS) {
  const usable = tickers.every((t) => Array.isArray(seriesMap?.[t]?.closes) && seriesMap[t].closes.length >= 30);
  if (!usable) return null;
  const n = tickers.length;
  const matrix = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    matrix[i][i] = 1;
    for (let j = i + 1; j < n; j++) {
      const c = correlationFromCloses(seriesMap[tickers[i]].closes, seriesMap[tickers[j]].closes);
      matrix[i][j] = c ?? 0;
      matrix[j][i] = matrix[i][j];
    }
  }
  return matrix;
}

export function estimatedCorrelationMatrix(tickers = TICKERS) {
  const n = tickers.length;
  const matrix = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const a = EST_CORR_TICKERS.indexOf(tickers[i]);
      const b = EST_CORR_TICKERS.indexOf(tickers[j]);
      matrix[i][j] = a >= 0 && b >= 0 ? EST_CORR[a][b] : (i === j ? 1 : 0);
    }
  }
  return matrix;
}

// σp anualizada (%) = sqrt(ΣΣ wi wj σi σj ρij). Pesos en fracción; se normalizan.
export function portfolioVolFromMatrix(weights, vols, corrMatrix) {
  const total = weights.reduce((s, w) => s + w, 0);
  if (!(total > 0)) return null;
  const w = weights.map((x) => x / total);
  let variance = 0;
  for (let i = 0; i < w.length; i++) {
    for (let j = 0; j < w.length; j++) {
      variance += w[i] * w[j] * vols[i] * vols[j] * corrMatrix[i][j];
    }
  }
  return Math.sqrt(Math.max(0, variance)) * 100;
}

// Riesgo de cartera: usa series reales si existen para las 8 acciones; si no, ESTIMADO.
export function portfolioRisk(portfolio, history = null) {
  const stocksHist = history?.stocks || {};
  const realAll = TICKERS.every((t) => Array.isArray(stocksHist[t]?.closes) && stocksHist[t].closes.length >= 30);
  const corr = realAll ? correlationMatrixFromSeries(stocksHist, TICKERS) : estimatedCorrelationMatrix(TICKERS);
  const perAsset = TICKERS.map((t) => {
    const realVol = !realAll ? null : annualizedVolPct(stocksHist[t].closes);
    const volPct = realVol !== null && realVol !== undefined ? realVol : EST_VOL[t] * 100;
    return {
      ticker: t,
      volPct,
      source: realVol !== null && realVol !== undefined ? 'CALCULADO' : 'ESTIMADO',
      closes: stocksHist[t]?.closes?.length || 0,
    };
  });
  const vols = TICKERS.map((t) => perAsset.find((x) => x.ticker === t).volPct / 100);
  const weights = TICKERS.map((t) => (portfolio.byTicker[t]?.pesoAccionesPct || 0) / 100);
  const stocksVolPct = portfolioVolFromMatrix(weights, vols, corr || estimatedCorrelationMatrix(TICKERS));
  const accionesShare = portfolio.corretajeEur > 0 ? portfolio.accionesEur / portfolio.corretajeEur : 1;
  const btcRealVol = Array.isArray(history?.btcCloses) && history.btcCloses.length >= 30 ? annualizedVolPct(history.btcCloses) : null;
  return {
    source: realAll ? 'CALCULADO' : 'ESTIMADO',
    annualVolPct: stocksVolPct,
    corretajeVolPct: stocksVolPct !== null ? stocksVolPct * accionesShare : null,
    accionesShare,
    perAsset,
    btcVolPct: btcRealVol !== null ? btcRealVol : EST_VOL.BTC * 100,
    btcVolSource: btcRealVol !== null ? 'CALCULADO' : 'ESTIMADO',
    corrMatrix: corr || estimatedCorrelationMatrix(TICKERS),
    corrSource: realAll ? 'CALCULADO' : 'ESTIMADA (cualitativa)',
    volSource: realAll ? 'CALCULADO (series diarias)' : 'ESTIMADO (supuestos cualitativos de data.js)',
  };
}

// ── j) VaR ──
export function parametricVaR95(valueEur, annualVolPct, z = 1.645) {
  if (!Number.isFinite(valueEur) || !Number.isFinite(annualVolPct) || annualVolPct < 0) return null;
  const dailyVolPct = annualVolPct / Math.sqrt(252);
  return { varPct: z * dailyVolPct, varEur: valueEur * z * dailyVolPct / 100, z, dailyVolPct };
}

export function historicalVaR95(returns) {
  if (!Array.isArray(returns) || returns.length < 30) return null;
  const sorted = [...returns].sort((a, b) => a - b);
  const idx = Math.floor(0.05 * (sorted.length - 1));
  const q = sorted[idx];
  return { varPct: Math.max(0, -q) * 100, quantile: q, n: returns.length };
}

export function portfolioReturnsFromSeries(seriesMap, weightMap, tickers = TICKERS) {
  if (!seriesMap) return null;
  const maps = [];
  for (const t of tickers) {
    const s = seriesMap[t];
    if (!s || !Array.isArray(s.dates) || !Array.isArray(s.closes) || s.dates.length !== s.closes.length || s.dates.length < 30) return null;
    const m = new Map();
    s.dates.forEach((d, i) => m.set(d, s.closes[i]));
    maps.push({ ticker: t, m });
  }
  const common = [...maps[0].m.keys()].filter((d) => maps.every((x) => x.m.has(d))).sort();
  if (common.length < 30) return null;
  const totalW = tickers.reduce((s, t) => s + (weightMap[t] || 0), 0);
  if (!(totalW > 0)) return null;
  const rets = [];
  for (let i = 1; i < common.length; i++) {
    let r = 0;
    for (const { ticker, m } of maps) {
      const prev = m.get(common[i - 1]);
      const cur = m.get(common[i]);
      if (prev > 0 && cur > 0) r += ((weightMap[ticker] || 0) / totalW) * (cur / prev - 1);
    }
    rets.push(r);
  }
  return rets;
}

// ── k) Monte Carlo (10.000 caminos, 1 año, drift 0) ──
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const k = (p / 100) * (sorted.length - 1);
  const f = Math.floor(k);
  const c = Math.ceil(k);
  if (f === c) return sorted[f];
  return sorted[f] + (sorted[c] - sorted[f]) * (k - f);
}

export function monteCarlo({ startValue, annualVolPct, years = 1, paths = 10000, steps = 252, seed = 42, targetValue = null, bins = 24 }) {
  if (!(Number.isFinite(startValue) && startValue > 0) || !(Number.isFinite(annualVolPct) && annualVolPct > 0)) {
    return { ok: false, error: 'NO CALCULABLE: falta valor inicial o volatilidad válida.' };
  }
  const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const rng = mulberry32(seed);
  const sigma = annualVolPct / 100;
  const dt = years / steps;
  const drift = -0.5 * sigma * sigma * dt;
  const diff = sigma * Math.sqrt(dt);
  const terminals = new Float64Array(paths);
  for (let p = 0; p < paths; p++) {
    let logS = 0;
    for (let s = 0; s < steps; s++) {
      const u1 = Math.max(rng(), 1e-12);
      const u2 = rng();
      const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      logS += drift + diff * z;
    }
    terminals[p] = startValue * Math.exp(logS);
  }
  const sorted = Array.from(terminals).sort((a, b) => a - b);
  const p5 = percentile(sorted, 5);
  const p50 = percentile(sorted, 50);
  const p95 = percentile(sorted, 95);
  const min = sorted[0];
  const max = sorted[paths - 1];
  const width = max > min ? (max - min) / bins : 1;
  const counts = Array(bins).fill(0);
  for (let i = 0; i < paths; i++) {
    const idx = Math.min(bins - 1, Math.floor((sorted[i] - min) / width));
    counts[idx] += 1;
  }
  const labels = counts.map((_, i) => Math.round(min + (i + 0.5) * width));
  const probLoss = (sorted.filter((v) => v < startValue).length / paths) * 100;
  const probTarget = targetValue ? (sorted.filter((v) => v >= targetValue).length / paths) * 100 : null;
  const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  return {
    ok: true, paths, steps, years, seed, startValue, targetValue,
    annualVolPct, p5, p50, p95, mean: mean(sorted), min, max,
    probLossPct: probLoss, probTargetPct: probTarget,
    hist: { labels, counts, min, max, width },
    elapsedMs,
  };
}

// ── l) Scorecard por activo (0-100) ──
const SCORE_WEIGHTS = { conviccion: 0.40, riesgo: 0.20, momentum: 0.10, valoracion: 0.10, concentracion: 0.10, liquidez: 0.10 };

export function momentumScore(closes) {
  if (!Array.isArray(closes) || closes.length < 61) return null;
  const ret60 = closes[closes.length - 1] / closes[closes.length - 61] - 1;
  return clamp(50 + ret60 * 100, 0, 100);
}

export function scorecard(portfolio, history = null) {
  const stocksHist = history?.stocks || {};
  const rows = POSITIONS.map((base) => {
    const p = portfolio.byTicker[base.ticker];
    const closes = stocksHist[base.ticker]?.closes;
    const hasSeries = Array.isArray(closes) && closes.length >= 30;
    const realVol = hasSeries ? annualizedVolPct(closes) : null;
    const volPct = realVol !== null ? realVol : EST_VOL[base.ticker] * 100;
    const riesgo = clamp(100 - volPct, 0, 100);
    const mom = hasSeries ? momentumScore(closes) : null;
    const conviccion = base.conviccion;
    const valoracion = null; // sin datos fundamentales de valoración en las fuentes configuradas
    const concentracion = clamp(100 * (1 - p.pesoAccionesPct / 100), 0, 100);
    const liquidez = LIQUIDITY_SCORE[base.ticker];
    const parts = { conviccion, riesgo, momentum: mom, valoracion, concentracion, liquidez };
    let acc = 0;
    let wsum = 0;
    for (const [k, w] of Object.entries(SCORE_WEIGHTS)) {
      if (parts[k] !== null && parts[k] !== undefined) { acc += w * parts[k]; wsum += w; }
    }
    return {
      ticker: base.ticker, nombre: base.nombre, ...parts,
      sources: {
        conviccion: 'CONFIRMADO (auditoría)',
        riesgo: realVol !== null ? 'CALCULADO (vol serie)' : 'ESTIMADO (vol cualitativa)',
        momentum: mom !== null ? 'CALCULADO (retorno 60 sesiones)' : 'NO DISPONIBLE',
        valoracion: 'NO DISPONIBLE',
        concentracion: 'CALCULADO (1 − peso)',
        liquidez: 'ESTIMADO (cualitativo)',
      },
      composite: wsum > 0 ? acc / wsum : null,
      partial: mom === null || valoracion === null,
      weightCoverage: wsum,
    };
  });
  return {
    rows: rows.sort((a, b) => b.composite - a.composite),
    weights: SCORE_WEIGHTS,
    note: 'Componentes: convicción 40 % (CONFIRMADO), riesgo 20 % (inverso a volatilidad), momentum 10 % (solo con serie real), valoración 10 % (NO DISPONIBLE sin datos fundamentales), concentración 10 % (1 − peso), liquidez 10 % (ESTIMADO). Si falta un componente, el score se recalcula sobre los disponibles (parcial).',
  };
}

// Utilidad para el panel de riesgo: resumen de una serie
export function seriesSummary(closes) {
  if (!Array.isArray(closes) || closes.length < 2) return null;
  return { volPct: annualizedVolPct(closes), rsi: rsi14(closes), dd: maxDrawdown(closes), last: closes[closes.length - 1] };
}

export { EARNINGS, BTC };
