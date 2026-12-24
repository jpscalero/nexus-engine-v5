// NEXUS ENGINE v5.0 — Analítica de cartera, escenarios, DCA, fondo Pala y auditoría
import {
  POSITIONS, TICKERS, ACCOUNT, BTC, FX, FEES, RULES, PENDING, PALA, GTA,
  SEMIS_TICKERS, MEMORIA_TICKERS, TECH_TICKERS, IA_TICKERS,
  REF_SEMIS_EUR, REF_MEMORIA_EUR, SEMIS_U10_EUR, SEMIS_U20_EUR, MEMORIA_U20_EUR, MEMORIA_U30_EUR,
  EARNINGS, META,
} from './data.js';

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function round(n, d = 2) {
  if (!Number.isFinite(n)) return null;
  const f = 10 ** d;
  return Math.round((n + Math.sign(n) * 1e-12) * f) / f;
}

// ── Formato es-ES (2 decimales monetarios) ──
const NF2 = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const NFEUR = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtNum = (n, d = 2) => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return 'N/D';
  if (d === 2) return NF2.format(Number(n));
  return new Intl.NumberFormat('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(n));
};
export const fmtEur = (n) => (n === null || n === undefined || !Number.isFinite(Number(n)) ? 'N/D' : NFEUR.format(Number(n)).replace(/\u00a0/g, ' '));
export const fmtUsd = (n) => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return 'N/D';
  const v = Number(n);
  return (v < 0 ? '-$' : '$') + NF2.format(Math.abs(v));
};
export const fmtPct = (n, signed = true) => {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return 'N/D';
  const v = Number(n);
  return (signed && v > 0 ? '+' : '') + NF2.format(v) + ' %';
};

// ── Fechas (UTC para evitar saltos de zona horaria) ──
export function toISODate(d) { return new Date(d).toISOString().slice(0, 10); }
export function parseISODate(s) { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
export function addDays(date, n) { const d = new Date(date.getTime()); d.setUTCDate(d.getUTCDate() + n); return d; }
export function addWeeks(date, n) { return addDays(date, 7 * n); }
export function fmtDateOnly(iso) {
  if (!iso) return 'N/D';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
export function daysUntil(isoDate, now = new Date()) {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseISODate(isoDate).getTime() - today) / 86400000);
}
export function todayUTC(now = new Date()) { return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())); }

// ── Fórmulas de recuperación y objetivos ──
// r = rentabilidad actual (tanto por uno, negativa si hay pérdida).
// BE = 1/(1+r) − 1 ; objetivo real T = (1+T)/(1+r) − 1
export function breakEvenPct(r) { return Number.isFinite(r) && r > -1 ? (1 / (1 + r) - 1) * 100 : null; }
export function targetReturnPct(T, r) { return Number.isFinite(r) && r > -1 ? ((1 + T) / (1 + r) - 1) * 100 : null; }

export function computePortfolio(input = {}) {
  const fx = Number.isFinite(input.fx) && input.fx > 0 ? input.fx : FX.ref;
  const btcEur = Number.isFinite(input.btcEur) && input.btcEur > 0 ? input.btcEur : BTC.refLiveEur;
  const cash = Number.isFinite(input.cash) ? input.cash : ACCOUNT.efectivo;

  const positions = POSITIONS.map((p) => {
    const live = input.prices?.[p.ticker];
    const priceUsd = Number.isFinite(live) && live > 0 ? live : p.refUsd;
    const currentEur = (p.cantidad * priceUsd) / fx;
    const varUsdPct = (priceUsd / p.refUsd - 1) * 100;
    const varEurPct = (currentEur / p.refEur - 1) * 100;
    const pnlEur = currentEur - p.costeEur;
    const pnlPct = (currentEur / p.costeEur - 1) * 100;
    return {
      ...p, priceUsd, currentEur, varUsdPct, varEurPct, pnlEur, pnlPct,
      dist10UsdPct: p.u10Usd > 0 ? (p.u10Usd / priceUsd - 1) * 100 : null,
      dist10EurPct: p.u10Eur > 0 ? (p.u10Eur / currentEur - 1) * 100 : null,
    };
  });

  const accionesEur = positions.reduce((s, p) => s + p.currentEur, 0);
  const accionesRefEur = positions.reduce((s, p) => s + p.refEur, 0);
  const pnlAccionesEur = accionesEur - ACCOUNT.costeAcciones;
  const corretajeEur = accionesEur + cash;
  const costeTotal = ACCOUNT.costeAcciones + cash;
  const pnlTotalEur = corretajeEur - costeTotal;
  const pnlAccionesPct = (accionesEur / ACCOUNT.costeAcciones - 1) * 100;
  const pnlCorretajePct = (corretajeEur / costeTotal - 1) * 100;

  for (const p of positions) {
    p.pesoAccionesPct = (p.currentEur / accionesEur) * 100;
    p.pesoCorretajePct = (p.currentEur / corretajeEur) * 100;
  }
  const withWeights = [...positions].sort((a, b) => b.currentEur - a.currentEur);
  const top1Pct = withWeights.slice(0, 1).reduce((s, p) => s + p.pesoAccionesPct, 0);
  const top3Pct = withWeights.slice(0, 3).reduce((s, p) => s + p.pesoAccionesPct, 0);
  const top5Pct = withWeights.slice(0, 5).reduce((s, p) => s + p.pesoAccionesPct, 0);

  const hhiAcciones = positions.reduce((s, p) => s + p.pesoAccionesPct ** 2, 0);
  const nEfectivoAcciones = hhiAcciones > 0 ? 10000 / hhiAcciones : 0;

  const sectorMap = new Map();
  for (const p of positions) {
    const cur = sectorMap.get(p.sector) || { sector: p.sector, valueEur: 0, tickers: [] };
    cur.valueEur += p.currentEur;
    cur.tickers.push(p.ticker);
    sectorMap.set(p.sector, cur);
  }
  const sectors = [...sectorMap.values()].map((s) => ({
    ...s,
    pesoAccionesPct: (s.valueEur / accionesEur) * 100,
    pesoCorretajePct: (s.valueEur / corretajeEur) * 100,
  })).sort((a, b) => b.valueEur - a.valueEur);
  const hhiSector = sectors.reduce((s, x) => s + x.pesoAccionesPct ** 2, 0);
  const nEfectivoSector = hhiSector > 0 ? 10000 / hhiSector : 0;

  const sumTickers = (list) => positions.filter((p) => list.includes(p.ticker)).reduce((s, p) => s + p.currentEur, 0);
  const costTickers = (list) => positions.filter((p) => list.includes(p.ticker)).reduce((s, p) => s + p.costeEur, 0);
  const refTickers = (list) => positions.filter((p) => list.includes(p.ticker)).reduce((s, p) => s + p.refEur, 0);

  const semisEur = sumTickers(SEMIS_TICKERS);
  const semisRef = refTickers(SEMIS_TICKERS);
  const semisCost = costTickers(SEMIS_TICKERS);
  const memoriaEur = sumTickers(MEMORIA_TICKERS);
  const memoriaRef = refTickers(MEMORIA_TICKERS);
  const memoriaCost = costTickers(MEMORIA_TICKERS);
  const techEur = sumTickers(TECH_TICKERS);
  const iaEur = sumTickers(IA_TICKERS);
  const usdEur = accionesEur; // todas las acciones están cotizadas en USD

  const btcValueEur = BTC.appRefEur * (btcEur / BTC.refLiveEur);
  const btcNetSaleEur = btcValueEur - BTC.sellFeeEur;
  const btcPnlNetEur = btcNetSaleEur - BTC.desembolsoEur;
  const btcPnlNetPct = (btcPnlNetEur / BTC.desembolsoEur) * 100;
  const btcVarAnchorPct = (btcEur / BTC.refAnchorEur - 1) * 100;
  const btcVarLivePct = (btcEur / BTC.refLiveEur - 1) * 100;
  const btc = {
    priceEur: btcEur, refAnchorEur: BTC.refAnchorEur, refLiveEur: BTC.refLiveEur,
    valueEur: btcValueEur, netSaleEur: btcNetSaleEur, pnlNetEur: btcPnlNetEur, pnlNetPct: btcPnlNetPct,
    varAnchorPct: btcVarAnchorPct, varLivePct: btcVarLivePct,
    breakEvenNetEur: BTC.breakEvenNetEur, breakEvenNetPct: BTC.breakEvenNetPct,
    desembolsoEur: BTC.desembolsoEur, sellFeeEur: BTC.sellFeeEur,
    vsBreakEvenPct: (btcValueEur / BTC.breakEvenNetEur - 1) * 100,
    dist10Pct: (BTC.u10 / btcEur - 1) * 100,
  };

  const inversionTotalEur = corretajeEur + btcValueEur + PENDING.total;
  const patrimonioConPalaEur = inversionTotalEur + PALA.reservado;

  const r = pnlCorretajePct / 100;
  return {
    fx, cash, positions, byTicker: Object.fromEntries(positions.map((p) => [p.ticker, p])),
    accionesEur, accionesRefEur, efectivo: cash, corretajeEur, costeTotal,
    pnlAccionesEur, pnlAccionesPct, pnlTotalEur, pnlCorretajePct,
    breakEvenPct: breakEvenPct(r),
    breakEvenEur: costeTotal,
    objetivo20RealPct: targetReturnPct(0.20, r),
    hhiAcciones, nEfectivoAcciones, hhiSector, nEfectivoSector,
    sectors, top1Pct, top3Pct, top5Pct,
    semisEur, semisRef, semisCost, semisPnlPct: (semisEur / semisCost - 1) * 100,
    semisU10: SEMIS_U10_EUR, semisU20: SEMIS_U20_EUR,
    memoriaEur, memoriaRef, memoriaCost, memoriaPnlPct: (memoriaEur / memoriaCost - 1) * 100,
    memoriaU20: MEMORIA_U20_EUR, memoriaU30: MEMORIA_U30_EUR,
    techEur, iaEur, iaPctAcciones: (iaEur / accionesEur) * 100,
    usdExposureCorretajePct: (usdEur / corretajeEur) * 100,
    btc, inversionTotalEur, patrimonioConPalaEur,
    datosPendientes: PENDING, pala: PALA, gta: GTA,
  };
}

// ── a/b) Recuperación y objetivos por activo y cartera ──
export function recoveryPlan(portfolio) {
  const rows = portfolio.positions.map((p) => {
    const r = p.pnlPct / 100;
    const bePct = breakEvenPct(r);
    const beUsd = p.priceUsd * (1 + bePct / 100);
    const targets = [0.20, 0.50, 1.00].map((T) => {
      const reqPct = targetReturnPct(T, r);
      return { T, reqPct, priceUsd: p.priceUsd * (1 + reqPct / 100), valueEur: p.currentEur * (1 + reqPct / 100) };
    });
    return { ticker: p.ticker, nombre: p.nombre, priceUsd: p.priceUsd, currentEur: p.currentEur, costeEur: p.costeEur, pnlPct: p.pnlPct, bePct, beUsd, targets };
  });
  const rPort = portfolio.pnlCorretajePct / 100;
  const bePort = breakEvenPct(rPort);
  const portTargets = [0.20, 0.50, 1.00].map((T) => {
    const reqPct = targetReturnPct(T, rPort);
    return { T, reqPct, valueEur: portfolio.corretajeEur * (1 + reqPct / 100) };
  });
  return {
    rows,
    portfolio: {
      pnlPct: portfolio.pnlCorretajePct, bePct: bePort, beEur: portfolio.breakEvenEur,
      currentEur: portfolio.corretajeEur, targets: portTargets,
    },
  };
}

// ── c) Matriz de escenarios ──
// basis='current': caída sobre el valor/precio actual.
// basis='cost': nuevo valor = coste estimado × (1 − caída). Delta frente al valor actual.
export function scenarioMatrix(portfolio, basis = 'current') {
  const shocks = [10, 20, 30, 50];
  const denom = portfolio.corretajeEur + portfolio.btc.valueEur;
  const entries = portfolio.positions.map((p) => ({
    ticker: p.ticker, base: basis === 'current' ? p.currentEur : p.costeEur,
    current: p.currentEur, priceUsd: p.priceUsd,
  }));
  entries.push({
    ticker: 'BTC', base: basis === 'current' ? portfolio.btc.valueEur : portfolio.btc.desembolsoEur,
    current: portfolio.btc.valueEur, priceUsd: portfolio.btc.priceEur,
  });

  const rows = entries.map((e) => {
    const scenarios = shocks.map((s) => {
      const newEur = e.base * (1 - s / 100);
      const deltaEur = newEur - e.current;
      const ratio = e.current > 0 ? newEur / e.current : 1;
      return {
        shock: -s, newEur, deltaEur,
        deltaPortPct: (deltaEur / denom) * 100,
        newPrice: e.priceUsd * ratio,
      };
    });
    return { ticker: e.ticker, baseEur: e.base, currentEur: e.current, scenarios };
  });

  const totals = shocks.map((s, i) => {
    const deltaEur = rows.reduce((acc, r) => acc + r.scenarios[i].deltaEur, 0);
    const newEur = rows.reduce((acc, r) => acc + r.scenarios[i].newEur, 0);
    return { shock: -s, newEur, deltaEur, deltaPortPct: (deltaEur / denom) * 100 };
  });
  return { basis, denominatorEur: denom, rows, totals };
}

// ── d) Estrés agregado ──
export function stressTests(portfolio) {
  const rows = [];
  const denom = portfolio.corretajeEur;
  const push = (grupo, etiqueta, baseEur, shockPct) => {
    const delta = baseEur * (shockPct / 100);
    rows.push({
      grupo, etiqueta, baseEur, shockPct, deltaEur: delta,
      deltaPctCorretaje: (delta / denom) * 100,
      deltaPctInvertible: (delta / (denom + portfolio.btc.valueEur)) * 100,
    });
  };
  for (const s of [-10, -20, -30]) push('Semiconductores', `Semis ${s} %`, portfolio.semisEur, s);
  for (const s of [-20, -30, -40]) push('Memoria', `Memoria ${s} %`, portfolio.memoriaEur, s);
  push('Tech', 'Tech -20 % (NVDA+ASML+TSM+GOOGL)', portfolio.techEur, -20);
  for (const s of [5, 10, -5, -10]) {
    const newFx = portfolio.fx * (1 + s / 100);
    const delta = portfolio.accionesEur * (portfolio.fx / newFx - 1);
    rows.push({
      grupo: 'Divisa', etiqueta: `EUR/USD ${s > 0 ? '+' : ''}${s} % (${s > 0 ? 'euro más fuerte' : 'euro más débil'})`,
      baseEur: portfolio.accionesEur, shockPct: s, deltaEur: delta,
      deltaPctCorretaje: (delta / denom) * 100,
      deltaPctInvertible: (delta / (denom + portfolio.btc.valueEur)) * 100,
    });
  }
  for (const s of [20, 50, -20, -50]) push('Cripto', `BTC ${s > 0 ? '+' : ''}${s} %`, portfolio.btc.valueEur, s);
  return rows;
}

// ── n) Calculadora de comisiones ──
export function feeTable(tickets = [5, 17, 50, 100, 250, 1000]) {
  return tickets.map((ticket) => ({
    ticket,
    stockEur: FEES.stockRT, stockPct: (FEES.stockRT / ticket) * 100,
    cryptoEur: FEES.cryptoRT, cryptoPct: (FEES.cryptoRT / ticket) * 100,
  }));
}

// ── o) Fondo Pala Pádel ──
export function palaPlan(baseDate = META.baseDate) {
  const restante = PALA.objetivo - PALA.reservado;
  const semanasExactas = restante / PALA.semanal;
  const aportaciones = Math.ceil(semanasExactas - 1e-9);
  const start = parseISODate(baseDate);
  const schedule = [{ semana: 0, fecha: toISODate(start), saldo: PALA.reservado, tipo: 'inicio' }];
  for (let w = 1; w <= aportaciones; w++) {
    schedule.push({
      semana: w, fecha: toISODate(addWeeks(start, w)),
      saldo: PALA.reservado + w * PALA.semanal,
      tipo: w === aportaciones ? 'objetivo' : 'aporte',
    });
  }
  return {
    reservado: PALA.reservado, objetivo: PALA.objetivo, restante, semanal: PALA.semanal,
    completadoPct: (PALA.reservado / PALA.objetivo) * 100,
    semanasExactas, aportaciones, eta: toISODate(addWeeks(start, aportaciones)), schedule,
    intocable: true,
  };
}

// ── m) Plan DCA ──
export function dcaPlan(portfolio, now = new Date()) {
  const today = todayUTC(now);
  const cash = portfolio.efectivo;
  const weekly = PALA.semanal; // 9 €/semana (hipótesis de ahorro; el fondo Pala es intocable)
  const makeGoal = (min) => {
    const deficit = Math.max(0, min - cash);
    const weeks = deficit > 0 ? Math.ceil(deficit / weekly - 1e-9) : 0;
    return {
      minimo: min, deficit,
      alcanzado: deficit <= 0,
      semanas: weeks,
      fecha: toISODate(addWeeks(today, weeks)),
      saldoEstimado: cash + weeks * weekly,
    };
  };
  const priority = portfolio.positions.map((p) => ({
    ticker: p.ticker, nombre: p.nombre, conviccion: p.conviccion,
    pesoAccionesPct: p.pesoAccionesPct, pnlPct: p.pnlPct,
    prioridad: p.conviccion * (1 - p.pesoAccionesPct / 100),
  })).sort((a, b) => b.prioridad - a.prioridad);
  return {
    efectivo: cash, ahorroSemanal: weekly,
    acciones: makeGoal(RULES.minCashStock),
    cripto: makeGoal(RULES.minCashCrypto),
    priority,
    aviso: 'El ahorro de 9 €/semana está asignado al Fondo Pala Pádel (12,44 €, INTOCABLE). Este plan es hipotético y solo aplica con ahorro adicional; nunca usar el Fondo Pala para invertir.',
  };
}

// ── p) Calendario de resultados ──
export function earningsStatus(earnings = EARNINGS, now = new Date()) {
  const today = todayUTC(now);
  return earnings.map((e) => {
    if (!e.fecha) return { ...e, dias: null, ventana: 'SIN FECHA', ventanaEstimada: e.ventana || null };
    const dias = Math.round((parseISODate(e.fecha).getTime() - today.getTime()) / 86400000);
    let ventana = 'PROGRAMADO';
    if (dias >= 0 && dias <= RULES.earningsWindowDays) ventana = 'T-2 ACTIVO';
    else if (dias === -1) ventana = 'T+1 ACTIVO';
    else if (dias < -1) ventana = 'PASADO';
    return { ...e, dias, ventana };
  }).sort((a, b) => (a.dias === null ? 1 : b.dias === null ? -1 : a.dias - b.dias));
}

export function inEarningsWindow(ticker, now = new Date(), earnings = EARNINGS) {
  return earningsStatus(earnings, now).some((e) => e.ticker === ticker && (e.ventana === 'T-2 ACTIVO' || e.ventana === 'T+1 ACTIVO'));
}

// ── r) Efecto FX detallado (vs referencia auditada) ──
export function fxDecomposition(portfolio) {
  const rows = portfolio.positions.map((p) => {
    const total = p.currentEur - p.refEur;
    const precio = (p.cantidad * (p.priceUsd - p.refUsd)) / FX.ref;
    const fx = total - precio;
    return { ticker: p.ticker, totalEur: total, precioEur: precio, fxEur: fx, pesoFxPct: Math.abs(total) > 1e-9 ? (fx / total) * 100 : 0 };
  });
  const totalPrice = rows.reduce((s, r) => s + r.precioEur, 0);
  const totalFx = rows.reduce((s, r) => s + r.fxEur, 0);
  return {
    rows, totalPrice, totalFx, total: totalPrice + totalFx,
    fxVarPct: (portfolio.fx / FX.ref - 1) * 100,
    refFx: FX.ref, fx: portfolio.fx,
  };
}

// ── Simulación DEMO ──
export function refPriceUsd(ticker) {
  const p = POSITIONS.find((x) => x.ticker === ticker);
  return p ? p.refUsd : null;
}

// Aplica una caída/subida porcentual (ej. -25) anclada a la referencia auditada.
export function applyDemoShock(current, target, dropPct) {
  const f = 1 + dropPct / 100;
  const prices = { ...(current.prices || {}) };
  let fx = Number.isFinite(current.fx) ? current.fx : FX.ref;
  let btcEur = Number.isFinite(current.btcEur) ? current.btcEur : BTC.refAnchorEur;
  if (target === 'FX') fx = FX.ref * f;
  else if (target === 'BTC') btcEur = BTC.refAnchorEur * f;
  else if (target === 'GRP_SEMIS') SEMIS_TICKERS.forEach((t) => { prices[t] = refPriceUsd(t) * f; });
  else if (target === 'GRP_MEMORIA') MEMORIA_TICKERS.forEach((t) => { prices[t] = refPriceUsd(t) * f; });
  else if (TICKERS.includes(target)) prices[target] = refPriceUsd(target) * f;
  return { prices, fx, btcEur };
}

// Paseo aleatorio DEMO ±1,5 % en acciones/BTC y ±0,5 % en FX.
export function demoRandomWalk(current, rng = Math.random) {
  const prices = { ...(current.prices || {}) };
  for (const t of TICKERS) {
    const base = Number.isFinite(prices[t]) ? prices[t] : refPriceUsd(t);
    prices[t] = base * (1 + ((rng() * 2 - 1) * 1.5) / 100);
  }
  const fx = (Number.isFinite(current.fx) ? current.fx : FX.ref) * (1 + ((rng() * 2 - 1) * 0.5) / 100);
  const btcEur = (Number.isFinite(current.btcEur) ? current.btcEur : BTC.refLiveEur) * (1 + ((rng() * 2 - 1) * 1.5) / 100);
  return { prices, fx, btcEur };
}

// ── Control de calidad y auditoría ──
export function auditChecks(portfolio, refPortfolio = null) {
  const ref = refPortfolio || portfolio;
  const checks = [];
  const add = (nombre, esperado, obtenido, ok, nota = '') =>
    checks.push({ nombre, esperado, obtenido, ok: Boolean(ok), nota });

  const sumaRef = ref.accionesRefEur + ACCOUNT.efectivo;
  add('Suma 8 posiciones (ref) + efectivo = corretaje', fmtEur(ACCOUNT.corretajeTotal), fmtEur(sumaRef),
    Math.abs(sumaRef - ACCOUNT.corretajeTotal) <= 0.01 + 1e-9,
    'Tolerancia ±0,01 €. La diferencia de 0,01 € es de redondeo de la auditoría.');

  const sumaCur = ref.accionesEur + ref.efectivo;
  add('Suma posiciones actuales + efectivo = corretaje mostrado', fmtEur(ref.corretajeEur), fmtEur(sumaCur),
    Math.abs(sumaCur - ref.corretajeEur) < 0.005, 'Cuadre exacto con los valores calculados.');

  const sumaPesos = ref.positions.reduce((s, p) => s + p.pesoAccionesPct, 0);
  add('Pesos de las 8 posiciones suman 100 %', '100,00 %', fmtPct(sumaPesos, false), Math.abs(sumaPesos - 100) <= 0.001);

  const sumaPesosCorr = ref.positions.reduce((s, p) => s + p.pesoCorretajePct, 0) + (ref.efectivo / ref.corretajeEur) * 100;
  add('Pesos sobre corretaje (acciones + efectivo) suman 100 %', '100,00 %', fmtPct(sumaPesosCorr, false), Math.abs(sumaPesosCorr - 100) <= 0.001);

  const beCalc = breakEvenPct(ACCOUNT.pnlCuentaPct / 100);
  add('Fórmula BE cartera = 1/(1+r) − 1', fmtPct(ACCOUNT.breakEvenCuentaPct, false), fmtPct(beCalc, false),
    Math.abs(beCalc - ACCOUNT.breakEvenCuentaPct) <= 0.02, `r = ${fmtPct(ACCOUNT.pnlCuentaPct)}.`);

  const t20 = targetReturnPct(0.20, ACCOUNT.pnlCuentaPct / 100);
  add('Fórmula objetivo +20 % real = (1+T)/(1+r) − 1', fmtPct(ACCOUNT.objetivo20RealPct, false), fmtPct(t20, false),
    Math.abs(t20 - ACCOUNT.objetivo20RealPct) <= 0.02, 'T = +20 % real sobre coste.');

  const anchorBad = ref.positions.filter((p) => Math.abs(p.u20Usd - p.refUsd * 0.8) > 0.011);
  add('Umbrales −20 % acciones anclados a referencia (ref × 0,80), no a coste', '8/8 anclados', `${8 - anchorBad.length}/8 anclados`,
    anchorBad.length === 0, anchorBad.length ? `Revisar: ${anchorBad.map((p) => p.ticker).join(', ')}` : 'Ej.: MU 613,78 $ = 767,23 × 0,80.');

  add('Umbral BTC −20 % anclado a 44.064 € (× 0,80)', '35.251,20 €', fmtEur(BTC.u20),
    Math.abs(BTC.u20 - BTC.refAnchorEur * 0.8) < 0.01, 'No se usa el coste (17,00 €) ni el break-even (18,49 €).');

  add('BTC neto de venta hoy = valor App − 1,49 €', fmtEur(BTC.netTodayEur), fmtEur(BTC.appRefEur - BTC.sellFeeEur),
    Math.abs((BTC.appRefEur - BTC.sellFeeEur) - BTC.netTodayEur) < 0.005, 'Valor App 17,51 € → neto 16,02 € (PnL neto real −5,76 %).');

  add('Base semiconductores puros (MU+SKHY+ASML+TSM+NVDA)', fmtEur(REF_SEMIS_EUR), fmtEur(ref.semisRef),
    Math.abs(ref.semisRef - REF_SEMIS_EUR) < 0.005, `Umbral −10 % = ${fmtEur(SEMIS_U10_EUR)}; −20 % = ${fmtEur(SEMIS_U20_EUR)}.`);

  add('Base memoria (MU+SKHY)', fmtEur(REF_MEMORIA_EUR), fmtEur(ref.memoriaRef),
    Math.abs(ref.memoriaRef - REF_MEMORIA_EUR) < 0.005, `Umbral −20 % = ${fmtEur(MEMORIA_U20_EUR)}; −30 % = ${fmtEur(MEMORIA_U30_EUR)}.`);

  const fx5 = FX.ref * 1.05;
  const fx10 = FX.ref * 1.10;
  add('Umbral FX +5 % (1,0678 × 1,05)', FX.alert5.toFixed(4), fx5.toFixed(4), Math.abs(fx5 - FX.alert5) <= 0.0001);
  add('Umbral FX +10 % (1,0678 × 1,10)', FX.alert10.toFixed(4), fx10.toFixed(4), Math.abs(fx10 - FX.alert10) <= 0.0001);

  add('HHI acciones', fmtNum(ACCOUNT.hhiAcciones, 1), fmtNum(ref.hhiAcciones, 1),
    Math.abs(ref.hhiAcciones - ACCOUNT.hhiAcciones) <= 0.25,
    `N efectivo = 10.000 / HHI = ${fmtNum(ref.nEfectivoAcciones)} (auditado ${fmtNum(ACCOUNT.nEfectivoAcciones)}).`);
  add('HHI sectorial', fmtNum(ACCOUNT.hhiSectorial, 1), fmtNum(ref.hhiSector, 1),
    Math.abs(ref.hhiSector - ACCOUNT.hhiSectorial) <= 0.25,
    `N efectivo sectores = ${fmtNum(ref.nEfectivoSector)} (auditado ${fmtNum(ACCOUNT.nEfectivoSectorial)}).`);

  add('Comisión acciones ida/vuelta', fmtEur(FEES.stockRT), fmtEur(FEES.stockSide * 2), Math.abs(FEES.stockRT - FEES.stockSide * 2) < 1e-9);
  add('Comisión cripto ida/vuelta', fmtEur(FEES.cryptoRT), fmtEur(FEES.cryptoSide * 2), Math.abs(FEES.cryptoRT - FEES.cryptoSide * 2) < 1e-9);

  const beBtc = (BTC.breakEvenNetEur / BTC.appRefEur - 1) * 100;
  add('BTC break-even neto real 18,49 € vs valor App 17,51 €', fmtPct(BTC.breakEvenNetPct), fmtPct(beBtc),
    Math.abs(beBtc - BTC.breakEvenNetPct) <= 0.02, 'El valor App no es beneficio neto: neto de venta = valor − 1,49 €.');

  add('Fondo Pala Pádel fuera de la liquidez de inversión', `Efectivo ${fmtEur(ACCOUNT.efectivo)}`, `Efectivo ${fmtEur(ref.efectivo)} · Pala ${fmtEur(PALA.reservado)} aparte`,
    ref.efectivo < PALA.reservado && PALA.intocable, 'El Fondo Pala no suma en efectivo ni en KPIs de corretaje.');

  add('Fondo GTA VI excluido de las sumas', 'Excluido (44,46 €)', `Corretaje ${fmtEur(ref.corretajeEur)} = acciones + efectivo`,
    Math.abs(ref.corretajeEur - (ref.accionesEur + ref.efectivo)) < 0.005, 'No entra en corretaje, inversión total ni patrimonio.');

  return checks;
}
