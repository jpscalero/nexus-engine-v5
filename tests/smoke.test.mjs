#!/usr/bin/env node
// NEXUS ENGINE v5.0 — Smoke tests (Node >= 18, sin dependencias): node tests/smoke.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from '../assets/js/data.js';
import * as A from '../assets/js/analytics.js';
import * as R from '../assets/js/risk.js';
import * as AL from '../assets/js/alerts.js';
import { createStore, buildCsv, sanitizeSettings, DEFAULT_SETTINGS } from '../assets/js/storage.js';
import { createApi } from '../assets/js/api.js';
import { createCharts } from '../assets/js/charts.js';
import * as V from '../assets/js/views.js';
import * as VA from '../assets/js/views_analysis.js';
import * as VR from '../assets/js/views_risk.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let passed = 0;
let failed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failed++;
    failures.push({ name, err });
    console.log(`  FAIL ${name}\n       ${err.message}`);
  }
}
function section(title) { console.log(`\n== ${title} ==`); }
const near = (actual, expected, tol, label = '') => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tol, `${label} esperado ${expected} ±${tol}, obtenido ${actual}`);
const eq = (actual, expected, label = '') => assert.ok(actual === expected, `${label} esperado ${JSON.stringify(expected)}, obtenido ${JSON.stringify(actual)}`);
const ok = (cond, msg = 'condición falsa') => assert.ok(cond, msg);
const inc = (hay, needle, label = '') => assert.ok(String(hay).includes(needle), `${label} no contiene ${JSON.stringify(needle)}`);
const ninc = (hay, needle, label = '') => assert.ok(!String(hay).includes(needle), `${label} NO debe contener ${JSON.stringify(needle)}`);

const REF_NOW = new Date(2026, 11, 24, 12, 0, 0);
const refPrices = Object.fromEntries(D.POSITIONS.map((p) => [p.ticker, p.refUsd]));
const refPf = A.computePortfolio({ prices: refPrices, fx: D.FX.ref, btcEur: D.BTC.refLiveEur });
const mkPf = (patch = {}, opts = {}) => A.computePortfolio({ prices: { ...refPrices, ...patch }, fx: opts.fx ?? D.FX.ref, btcEur: opts.btcEur ?? D.BTC.refLiveEur });
const scaled = (factor, tickers) => Object.fromEntries(tickers.map((t) => [t, refPrices[t] * factor]));
const major = (a) => (a && AL.RANK[a.nivel] ? a : null);
const findAlert = (alerts, ticker, nivel = null) => alerts.find((a) => a.ticker === ticker && (nivel === null || a.nivel === nivel));

// ═══════════════════════ 1. DATOS MAESTROS Y AUDITORÍA ═══════════════════════
section('1. Datos maestros y auditoría');

await test('suma de 8 posiciones de referencia + efectivo = corretaje (254,36 ± 0,01)', () => {
  near(refPf.accionesRefEur, 250.43, 1e-9, 'acciones ref');
  near(refPf.accionesRefEur + D.ACCOUNT.efectivo, 254.36, 0.01, 'suma ref + efectivo');
  eq(D.POSITIONS.length, 8);
  eq(D.ACCOUNT.efectivo, 3.94);
});

await test('cartera de referencia: KPIs base auditados', () => {
  near(refPf.accionesEur, 250.43, 0.01, 'acciones €');
  near(refPf.corretajeEur, 254.37, 0.011, 'corretaje €');
  near(refPf.pnlAccionesPct, -21.87, 0.02, 'PnL acciones %');
  near(refPf.pnlCorretajePct, -21.60, 0.02, 'PnL corretaje %');
  near(refPf.pnlTotalEur, -70.10, 0.02, 'PnL €');
  near(refPf.pnlAccionesEur, -70.10, 0.02, 'PnL acciones €');
  near(refPf.breakEvenPct, 27.55, 0.02, 'break-even %');
  near(refPf.objetivo20RealPct, 53.06, 0.02, 'objetivo +20 % real');
  near(refPf.breakEvenEur, 324.47, 1e-9, 'valor break-even');
});

await test('HHI, N efectivo, pesos y concentración', () => {
  near(refPf.hhiAcciones, 1855.1, 0.25, 'HHI acciones');
  near(refPf.nEfectivoAcciones, 5.39, 0.01, 'N efectivo acciones');
  near(refPf.hhiSector, 3149.4, 0.25, 'HHI sectorial');
  near(refPf.nEfectivoSector, 3.18, 0.01, 'N efectivo sectorial');
  near(refPf.positions.reduce((s, p) => s + p.pesoAccionesPct, 0), 100, 0.001, 'pesos acciones');
  near(refPf.positions.reduce((s, p) => s + p.pesoCorretajePct, 0) + (refPf.efectivo / refPf.corretajeEur) * 100, 100, 0.001, 'pesos corretaje');
  ok(refPf.top1Pct < refPf.top3Pct && refPf.top3Pct < refPf.top5Pct && refPf.top5Pct < 100);
  near(refPf.top1Pct, 25.6, 0.05, 'Top1');
});

await test('semiconductores, memoria y umbrales agregados', () => {
  near(refPf.semisEur, 222.64, 0.01, 'semis');
  near(refPf.memoriaEur, 117.27, 0.01, 'memoria');
  near(refPf.semisRef, 222.64, 1e-9);
  near(refPf.memoriaRef, 117.27, 1e-9);
  near(D.SEMIS_U10_EUR, 222.64 * 0.9, 0.005, 'semis −10 %');
  near(D.SEMIS_U20_EUR, 222.64 * 0.8, 0.005, 'semis −20 %');
  near(D.MEMORIA_U20_EUR, 117.27 * 0.8, 0.005, 'memoria −20 %');
  near(D.MEMORIA_U30_EUR, 117.27 * 0.7, 0.005, 'memoria −30 %');
  near(D.FX.alert5, 1.0678 * 1.05, 0.0001, 'FX +5 %');
  near(D.FX.alert10, 1.0678 * 1.10, 0.0001, 'FX +10 %');
});

await test('Fondo Pala Pádel y GTA VI fuera de las sumas; pendientes aparte', () => {
  near(refPf.inversionTotalEur, refPf.corretajeEur + refPf.btc.valueEur + D.PENDING.total, 1e-9);
  near(refPf.patrimonioConPalaEur, refPf.inversionTotalEur + 12.44, 1e-9);
  near(D.PENDING.total, 67.47 + 0.77 + 0.20 + 0.0072, 1e-9);
  ok(D.PALA.intocable === true && D.PALA.reservado === 12.44);
  ok(D.GTA.importe === 44.46 && /excluido/i.test(D.GTA.estado));
  ok(refPf.efectivo < D.PALA.reservado, 'el efectivo no incluye el Fondo Pala');
});

await test('BTC: valor App ≠ beneficio neto real (break-even 18,49 €)', () => {
  const b = refPf.btc;
  near(b.valueEur, 17.51, 1e-9, 'valor App');
  near(b.netSaleEur, 16.02, 1e-9, 'neto venta');
  near(b.desembolsoEur, 17.00, 1e-9, 'desembolso');
  near(b.pnlNetEur, -0.98, 1e-9, 'PnL neto real €');
  near(b.pnlNetPct, -5.76, 0.01, 'PnL neto real %');
  eq(b.breakEvenNetEur, 18.49);
  near(b.breakEvenNetPct, 5.60, 0.01, 'BE neto %');
  near((18.49 / 17.51 - 1) * 100, 5.60, 0.01, 'BE neto recalculado');
  ok(Math.abs(b.pnlNetEur - (b.valueEur - b.desembolsoEur)) > 1.4, 'debe restar la comisión de venta de 1,49 €');
  near(b.varAnchorPct, (44385 / 44064 - 1) * 100, 1e-9, 'var vs ancla');
});

await test('auditoría interna: todas las comprobaciones OK', () => {
  const checks = A.auditChecks(refPf, refPf);
  ok(checks.length >= 18, `solo ${checks.length} comprobaciones`);
  const bad = checks.filter((c) => !c.ok);
  eq(bad.map((c) => c.nombre).join(' | '), '', 'comprobaciones fallidas');
  ok(checks.some((c) => c.nombre.includes('HHI acciones')));
  ok(checks.some((c) => c.nombre.includes('anclados a referencia')));
});

await test('fórmulas BE = 1/(1+r) − 1 y objetivo T = (1+T)/(1+r) − 1', () => {
  near(A.breakEvenPct(-0.5), 100, 1e-9, 'BE con r = −50 %');
  near(A.targetReturnPct(0.2, -0.5), 140, 1e-9, 'objetivo +20 % con r = −50 %');
  near(A.targetReturnPct(0.5, -0.5), 200, 1e-9, 'objetivo +50 % con r = −50 %');
  near(A.breakEvenPct(0), 0, 1e-12);
  near(A.targetReturnPct(0.2, 0), 20, 1e-9);
  eq(A.breakEvenPct(-1), null);
  eq(A.targetReturnPct(0.2, -1.2), null);
});

await test('umbrales −10/−15/−20 anclados a la referencia (no al coste); BTC y FX', () => {
  for (const p of D.POSITIONS) {
    near(p.u10Usd, p.refUsd * 0.90, 0.005, `${p.ticker} u10`);
    near(p.u15Usd, p.refUsd * 0.85, 0.005, `${p.ticker} u15`);
    near(p.u20Usd, p.refUsd * 0.80, 0.005, `${p.ticker} u20`);
    ok(p.u20Usd > p.costeEur * D.FX.ref * 0.8, `${p.ticker}: u20 no puede anclarse al coste`);
  }
  near(D.BTC.u20, 44064 * 0.8, 1e-9);
  eq(D.BTC.u20, 35251.2);
  eq(D.BTC.u10, 39657.6);
  eq(D.BTC.u15, 37454.4);
});

// ═══════════════════════ 2. MOTOR DE ALERTAS ═══════════════════════
section('2. Motor de alertas');

await test('sin alertas en la referencia, aunque 6 activos estén por debajo de −20 % vs coste', () => {
  const alerts = AL.evaluateAlerts({ portfolio: refPf, now: REF_NOW });
  eq(alerts.length, 0, 'alertas en referencia');
  const belowCost = refPf.positions.filter((p) => p.pnlPct <= -20).length;
  ok(belowCost >= 5, `solo ${belowCost} posiciones bajo −20 % vs coste`);
  eq(AL.globalStatus(alerts).level, 'VERDE');
  eq(AL.globalStatus(alerts).color, '#34d399');
});

await test('MU −20 % vs ref: crítica, efectivo 3,94 € → MANTENER / NO COMPRAR POR LIQUIDEZ', () => {
  const p = mkPf({ MU: 613.78 });
  const alerts = AL.evaluateAlerts({ portfolio: p, now: REF_NOW });
  const a = major(findAlert(alerts, 'MU'));
  ok(a, 'debe existir alerta de precio para MU');
  eq(a.nivel, '-20');
  eq(a.severidad, 3);
  eq(a.rank, 'crit');
  eq(a.estado, 'CRÍTICA -20 %');
  eq(a.recomendacion, 'NO_COMPRAR_POR_LIQUIDEZ');
  inc(a.accion, 'MANTENER / NO COMPRAR POR LIQUIDEZ');
  inc(a.accion, 'LIQUIDEZ INSUFICIENTE');
  eq(a.efectivo_disponible_eur, 3.94);
  eq(a.comision_ida_vuelta_eur, 2.2);
  inc(a.motivo, '12,44', 'debe recordar que el Fondo Pala es intocable');
  eq(a.efecto_divisa, false);
  eq(AL.globalStatus(alerts).level, 'ROJA');
  // Fronteras exactas (redondeo a céntimos): 0,8 × ref y umbral mostrado
  for (const p2 of [mkPf({ MU: 613.784 }), mkPf({ MU: 613.78, GOOGL: 232.472 })]) {
    const al = AL.evaluateAlerts({ portfolio: p2, now: REF_NOW });
    eq(major(findAlert(al, 'MU')).nivel, '-20', 'MU en 0,8 × ref');
  }
  eq(major(findAlert(AL.evaluateAlerts({ portfolio: mkPf({ GOOGL: 232.472 }), now: REF_NOW }), 'GOOGL')).nivel, '-20', 'GOOGL en 0,8 × ref');
});

await test('niveles −10 % (aviso) y −15 % (preventiva): MANTENER, nunca comprar con 3,94 €', () => {
  const a10 = AL.evaluateAlerts({ portfolio: mkPf({ MU: 690.51 }), now: REF_NOW }).find((x) => x.ticker === 'MU' && AL.RANK[x.nivel]);
  eq(a10.nivel, '-10');
  eq(a10.severidad, 1);
  eq(a10.rank, 'warn');
  eq(a10.recomendacion, 'MANTENER');
  inc(a10.accion, 'NO COMPRAR POR LIQUIDEZ');
  const a15 = AL.evaluateAlerts({ portfolio: mkPf({ MU: 652.15 }), now: REF_NOW }).find((x) => x.ticker === 'MU' && AL.RANK[x.nivel]);
  eq(a15.nivel, '-15');
  eq(a15.severidad, 2);
  eq(a15.rank, 'prev');
  eq(a15.recomendacion, 'MANTENER');
  inc(a15.accion, 'MANTENER');
  eq(AL.evaluateAlerts({ portfolio: mkPf({ MU: 700 }), now: REF_NOW }).filter((x) => x.ticker === 'MU').length, 0, 'MU −8,8 % no debe alertar');
});

await test('efectivo 60 €: COMPRAR justificado (DCA, comisión 2,20 €, tesis intacta); con 49,99 € no', () => {
  const p = mkPf({ MU: 613.78 });
  const alerts = AL.evaluateAlerts({ portfolio: p, now: REF_NOW, effectiveCash: 60 });
  const a = major(findAlert(alerts, 'MU'));
  eq(a.recomendacion, 'COMPRAR');
  eq(a.efectivo_disponible_eur, 60);
  inc(a.accion, 'DCA');
  inc(a.accion, '2,20');
  inc(a.accion, '50 €');
  inc(a.motivo, 'Tesis intacta');
  inc(a.motivo, '60,00 €');
  ok(a.comision_ida_vuelta_eur === 2.2 && a.motivo.length > 40, 'justificación completa');
  const low = major(findAlert(AL.evaluateAlerts({ portfolio: p, now: REF_NOW, effectiveCash: 49.99 }), 'MU'));
  eq(low.recomendacion, 'NO_COMPRAR_POR_LIQUIDEZ');
  const states = AL.buildTickerStates(p, alerts, { cash: 60, earnTickers: new Set(), thesisFlags: {} });
  inc(states.MU.accion, 'DCA');
});

await test('tesis marcada: REEVALUAR TESIS (severidad máxima) y sin COMPRAR aunque haya liquidez', () => {
  const flags = { MU: [true, false, false] };
  const p = mkPf({ MU: 613.78 });
  const alerts = AL.evaluateAlerts({ portfolio: p, now: REF_NOW, thesisFlags: flags, effectiveCash: 60 });
  const t = findAlert(alerts, 'MU', 'TESIS');
  ok(t, 'debe existir alerta TESIS');
  eq(t.recomendacion, 'REEVALUAR_TESIS');
  eq(t.estado, 'REEVALUAR TESIS');
  eq(t.severidad, 4);
  eq(alerts[0].nivel, 'TESIS', 'prioridad máxima');
  inc(t.motivo, 'Margen bruto < 50 %');
  inc(t.accion, 'REEVALUAR TESIS');
  const states = AL.buildTickerStates(p, alerts, { cash: 60, earnTickers: new Set(), thesisFlags: flags });
  eq(states.MU.recomendacion, 'REEVALUAR_TESIS');
  eq(states.MU.label, 'REEVALUAR TESIS');
});

await test('ventana T-2 de resultados: MU −20 % → VIGILAR_PRE_RESULTADOS y sin compra', () => {
  const now = new Date(2027, 2, 16, 10, 0, 0); // 16/03/2027, víspera de MU (17/03/2027)
  const p = mkPf({ MU: 613.78 });
  const alerts = AL.evaluateAlerts({ portfolio: p, now, effectiveCash: 60 });
  const a = major(findAlert(alerts, 'MU'));
  eq(a.recomendacion, 'VIGILAR_PRE_RESULTADOS');
  inc(a.accion, 'POSPONER');
  eq(a.ventana_resultados, true);
  ok(findAlert(alerts, 'MU', 'T-2 RESULTADOS'), 'alerta de calendario T-2');
  const earn = A.earningsStatus(D.EARNINGS, now);
  eq(earn.find((e) => e.ticker === 'MU').ventana, 'T-2 ACTIVO');
  ok(!A.inEarningsWindow('MU', new Date(2027, 2, 14, 10, 0, 0)), 'a 3 días aún no');
});

await test('BTC −20 %: no vender antes de 18,49 € y regla de liquidez 100 €', () => {
  const p = mkPf({}, { btcEur: 35000 });
  const alerts = AL.evaluateAlerts({ portfolio: p, now: REF_NOW });
  const a = findAlert(alerts, 'BTC', '-20');
  ok(a, 'alerta BTC −20');
  eq(a.severidad, 3);
  eq(a.recomendacion, 'NO_COMPRAR_POR_LIQUIDEZ');
  inc(a.accion, 'NO VENDER');
  inc(a.accion, 'NO COMPRAR POR LIQUIDEZ');
  inc(a.motivo, '18,49');
  inc(a.motivo, '100,00');
  eq(a.comision_ida_vuelta_eur, 2.98);
  eq(findAlert(AL.evaluateAlerts({ portfolio: p, now: REF_NOW, effectiveCash: 60 }), 'BTC', '-20').recomendacion, 'NO_COMPRAR_POR_LIQUIDEZ', '60 € no basta para cripto');
  const rich = findAlert(AL.evaluateAlerts({ portfolio: p, now: REF_NOW, effectiveCash: 100 }), 'BTC', '-20');
  eq(rich.recomendacion, 'COMPRAR');
  inc(rich.accion, 'DCA');
  inc(rich.accion, '2,98');
  inc(rich.motivo, '18,49');
  eq(major(findAlert(AL.evaluateAlerts({ portfolio: mkPf({}, { btcEur: 35251.2 }), now: REF_NOW }), 'BTC')).nivel, '-20', 'frontera 35.251,2 €');
  eq(major(findAlert(AL.evaluateAlerts({ portfolio: mkPf({}, { btcEur: 34500 }), now: REF_NOW }), 'BTC')).nivel, '-20', 'por debajo del umbral no baja de nivel');
  const states = AL.buildTickerStates(p, alerts, { cash: 3.94, earnTickers: new Set(), thesisFlags: {} });
  inc(states.BTC.accion, '18,49');
});

await test('FX: EUR/USD ≥ +5 % activa alerta y etiqueta EFECTO DIVISA en caídas en EUR', () => {
  ok(!AL.evaluateAlerts({ portfolio: refPf, now: REF_NOW }).some((a) => a.ticker === 'FX'));
  const fxA = findAlert(AL.evaluateAlerts({ portfolio: mkPf({}, { fx: 1.1212 }), now: REF_NOW }), 'FX', 'FX +5 %');
  ok(fxA, 'alerta FX +5 %');
  eq(fxA.severidad, 1);
  eq(fxA.activo_tipo, 'fx');
  inc(fxA.motivo, 'EFECTO DIVISA');
  inc(fxA.motivo, '1,1212');
  eq(findAlert(AL.evaluateAlerts({ portfolio: mkPf({}, { fx: 1.1746 }), now: REF_NOW }), 'FX').nivel, 'FX +10 %');
  eq(findAlert(AL.evaluateAlerts({ portfolio: mkPf({}, { fx: 1.1746 }), now: REF_NOW }), 'FX').severidad, 2);
  // MU cae 6 % en USD pero ~10,5 % en EUR por apreciación del euro: disparo EUR + etiqueta FX
  const p = mkPf({ MU: refPrices.MU * 0.94 }, { fx: 1.1212 });
  const alerts = AL.evaluateAlerts({ portfolio: p, now: REF_NOW });
  const mu = major(findAlert(alerts, 'MU'));
  ok(mu, 'alerta MU por caída en EUR');
  eq(mu.nivel, '-10');
  eq(mu.efecto_divisa, true);
  near(mu.variacion_usd_vs_ref_pct, -6, 0.01, 'caída USD');
  ok(mu.variacion_eur_vs_ref_pct <= -10, `caída EUR ${mu.variacion_eur_vs_ref_pct}`);
  inc(mu.motivo, 'EFECTO DIVISA');
  eq(mu.recomendacion, 'MANTENER');
  const states = AL.buildTickerStates(p, alerts, { cash: 3.94, earnTickers: new Set(), thesisFlags: {} });
  eq(states.MU.efectoDivisa, true);
  inc(states.MU.label, 'FX');
});

await test('agregados: Semis −10 % / −20 %, Memoria −20 % / −30 % (fronteras exactas)', () => {
  const semis10 = mkPf(scaled(0.9, D.SEMIS_TICKERS));
  const s10 = findAlert(AL.evaluateAlerts({ portfolio: semis10, now: REF_NOW }), 'SEMIS', '-10 AGREGADO');
  ok(s10, 'SEMIS −10 %');
  eq(s10.severidad, 1);
  eq(s10.activo_tipo, 'agregado');
  inc(s10.motivo, '200,38');
  inc(s10.accion, 'NO COMPRAR POR LIQUIDEZ INSUFICIENTE');
  const semis20 = mkPf(scaled(0.8, D.SEMIS_TICKERS));
  const s20 = findAlert(AL.evaluateAlerts({ portfolio: semis20, now: REF_NOW }), 'SEMIS', '-20 AGREGADO');
  ok(s20, 'SEMIS −20 %');
  eq(s20.severidad, 3);
  inc(s20.motivo, '178,11');
  ok(!AL.evaluateAlerts({ portfolio: mkPf(scaled(0.95, D.SEMIS_TICKERS)), now: REF_NOW }).some((a) => a.ticker === 'SEMIS'), 'Semis −5 % no alerta agregado');
  const mem20 = mkPf(scaled(0.8, D.MEMORIA_TICKERS));
  const m20 = findAlert(AL.evaluateAlerts({ portfolio: mem20, now: REF_NOW }), 'MEMORIA', '-20 AGREGADO');
  ok(m20, 'MEMORIA −20 %');
  eq(m20.severidad, 2);
  inc(m20.motivo, '93,82');
  const mem30 = mkPf(scaled(0.7, D.MEMORIA_TICKERS));
  const m30 = findAlert(AL.evaluateAlerts({ portfolio: mem30, now: REF_NOW }), 'MEMORIA', '-30 AGREGADO');
  ok(m30, 'MEMORIA −30 %');
  eq(m30.severidad, 3);
  inc(m30.motivo, '82,09');
  ok(!AL.evaluateAlerts({ portfolio: mkPf(scaled(0.88, D.MEMORIA_TICKERS)), now: REF_NOW }).some((a) => a.ticker === 'MEMORIA'), 'Memoria −12 % no alerta agregado');
});

await test('dedupe: 4 h por activo y nivel, salvo caída extra > 5 %', () => {
  const t0 = REF_NOW;
  const a1 = AL.evaluateAlerts({ portfolio: mkPf({ MU: refPrices.MU * 0.895 }), now: t0 });
  const mu1 = major(findAlert(a1, 'MU'));
  ok(mu1, 'MU −10 %');
  const log = [{ ...mu1, timestamp: t0.toISOString(), caida_vs_ref_pct: 10.0 }];
  const base = { ticker: 'MU', nivel: '-10', activo_tipo: 'accion' };
  const t1 = new Date(t0.getTime() + 60 * 60 * 1000);
  eq(AL.applyDedupe([{ ...base, caida_vs_ref_pct: 10.5 }], log, t1).length, 0, 'misma alerta en 1 h');
  eq(AL.applyDedupe([{ ...base, caida_vs_ref_pct: 14.9 }], log, t1).length, 0, 'caída extra 4,9 pp');
  const extra = AL.applyDedupe([{ ...base, caida_vs_ref_pct: 15.1 }], log, t1);
  eq(extra.length, 1, 'caída extra 5,1 pp');
  eq(extra[0].reemision_por_caida_extra, true);
  const t4 = new Date(t0.getTime() + 4 * 60 * 60 * 1000 + 1000);
  eq(AL.applyDedupe([{ ...base, caida_vs_ref_pct: 10.5 }], log, t4).length, 1, 'pasadas 4 h se reemite');
  const logFx = [{ ticker: 'FX', nivel: 'FX +5 %', activo_tipo: 'fx', timestamp: t0.toISOString(), caida_vs_ref_pct: 0 }];
  eq(AL.applyDedupe([{ ticker: 'FX', nivel: 'FX +5 %', activo_tipo: 'fx', caida_vs_ref_pct: 0 }], logFx, t1).length, 0, 'FX no usa regla de caída extra');
  // Evaluación real repetida: el segundo refresco idéntico no reemite
  const p = mkPf({ MU: 613.78 });
  const rep1 = AL.applyDedupe(AL.evaluateAlerts({ portfolio: p, now: t0 }), [], t0);
  ok(rep1.length > 0);
  const realLog = rep1.map((a) => ({ ...a, timestamp: t0.toISOString() }));
  eq(AL.applyDedupe(AL.evaluateAlerts({ portfolio: p, now: t1 }), realLog, t1).length, 0, 'segundo refresco idéntico');
  // Y con liquidez: nunca "COMPRAR" si el efectivo real es 3,94 €
  for (const a of rep1) ok(!AL.RANK[a.nivel] || a.recomendacion !== 'COMPRAR', `${a.ticker} no puede recomendar COMPRAR sin liquidez`);
});

// ═══════════════════════ 3. ANALÍTICA AVANZADA ═══════════════════════
section('3. Analítica avanzada');

await test('escenarios: desde actual y desde coste', () => {
  const denom = refPf.corretajeEur + refPf.btc.valueEur;
  const sc = A.scenarioMatrix(refPf, 'current');
  eq(sc.rows.length, 9);
  eq(sc.totals.map((t) => t.shock).join(','), '-10,-20,-30,-50');
  near(sc.denominatorEur, denom, 1e-9);
  near(sc.totals[1].deltaEur, -0.2 * (refPf.accionesEur + refPf.btc.valueEur), 0.01, 'caída −20 % actual');
  near(sc.totals[3].newEur, 0.5 * (refPf.accionesEur + refPf.btc.valueEur), 0.01, 'valor tras −50 %');
  eq(sc.rows[8].ticker, 'BTC');
  const scCost = A.scenarioMatrix(refPf, 'cost');
  near(scCost.rows[0].baseEur, 79.10, 1e-9, 'MU coste');
  near(scCost.rows[8].baseEur, 17.00, 1e-9, 'BTC desembolso');
  near(scCost.rows.reduce((a, r) => a + r.baseEur, 0), 320.53 + 17.00, 1e-9, 'coste total');
  near(scCost.totals[2].newEur, (320.53 + 17.00) * 0.7, 1e-9, '−30 % desde coste');
  near(scCost.totals[2].deltaEur, (320.53 + 17.00) * 0.7 - (refPf.accionesEur + refPf.btc.valueEur), 0.01);
});

await test('estrés agregado: FX ±5/±10, Semis, Memoria, Tech y BTC', () => {
  const rows = A.stressTests(refPf);
  eq(rows.length, 15);
  const fxRow = (s) => rows.find((r) => r.grupo === 'Divisa' && r.etiqueta.startsWith(`EUR/USD ${s > 0 ? '+' : ''}${s} %`));
  near(fxRow(5).deltaEur, -11.93, 0.03, 'FX +5 %');
  near(fxRow(10).deltaEur, -22.77, 0.03, 'FX +10 %');
  near(fxRow(-5).deltaEur, 13.18, 0.04, 'FX −5 %');
  ok(fxRow(-10).deltaEur > fxRow(-5).deltaEur);
  const row = (et) => rows.find((r) => r.etiqueta.startsWith(et));
  near(row('Semis -10 %').deltaEur, -0.1 * refPf.semisEur, 1e-9);
  near(row('Memoria -40 %').deltaEur, -0.4 * refPf.memoriaEur, 1e-9);
  near(row('BTC -50 %').deltaEur, -0.5 * refPf.btc.valueEur, 1e-9);
  near(row('Tech -20 %').deltaEur, -0.2 * refPf.techEur, 1e-9);
  ok(rows.every((r) => Number.isFinite(r.deltaPctCorretaje) && Number.isFinite(r.deltaPctInvertible)));
});

await test('efecto FX descompuesto', () => {
  const d0 = A.fxDecomposition(refPf);
  near(d0.total, 0, 0.005);
  near(d0.fxVarPct, 0, 1e-12);
  const d1 = A.fxDecomposition(mkPf({}, { fx: 1.1212 }));
  near(d1.totalPrice, 0, 0.05, 'sin variación de precio');
  ok(d1.totalFx < -11.5, `efecto divisa negativo, obtenido ${d1.totalFx}`);
  near(d1.total, d1.totalPrice + d1.totalFx, 1e-9);
  ok(Math.abs(d1.rows.find((r) => r.ticker === 'MU').precioEur) < 0.05);
});

await test('Fondo Pala Pádel: 12,44 € → 98 € a 9 €/semana, ETA 04/03/2027', () => {
  const p = A.palaPlan('2026-12-24');
  near(p.restante, 85.56, 1e-9);
  near(p.completadoPct, 12.69, 0.01);
  near(p.semanasExactas, 85.56 / 9, 1e-9);
  eq(p.aportaciones, 10);
  eq(p.eta, '2027-03-04');
  eq(p.schedule.length, 11);
  eq(p.schedule[0].saldo, 12.44);
  eq(p.schedule[1].fecha, '2026-12-31');
  eq(p.schedule[10].fecha, '2027-03-04');
  eq(p.schedule[10].tipo, 'objetivo');
  ok(p.schedule[10].saldo >= 98 && p.schedule[9].saldo < 98);
  eq(p.intocable, true);
  eq(A.palaPlan().eta, '2027-03-04', 'fecha base por defecto de la auditoría');
});

await test('plan DCA: 6 semanas para 50 €, 11 para 100 €, prioridad por convicción y peso', () => {
  const d = A.dcaPlan(refPf, REF_NOW);
  eq(d.acciones.deficit, 46.06);
  eq(d.acciones.semanas, 6);
  eq(d.acciones.fecha, '2027-02-04');
  near(d.acciones.saldoEstimado, 57.94, 1e-9);
  eq(d.acciones.alcanzado, false);
  eq(d.cripto.deficit, 96.06);
  eq(d.cripto.semanas, 11);
  eq(d.cripto.fecha, '2027-03-11');
  near(d.cripto.saldoEstimado, 102.94, 1e-9);
  eq(d.priority.length, 8);
  for (let i = 1; i < d.priority.length; i++) ok(d.priority[i - 1].prioridad >= d.priority[i].prioridad, 'orden de prioridad');
  eq(d.priority[0].ticker, 'TSM');
  inc(d.aviso, 'INTOCABLE');
  inc(d.aviso, 'nunca usar el Fondo Pala');
  const rich = A.dcaPlan({ ...refPf, efectivo: 60, corretajeEur: refPf.accionesEur + 60 }, REF_NOW);
  eq(rich.acciones.alcanzado, true);
  eq(rich.acciones.semanas, 0);
  eq(rich.cripto.semanas, 5);
});

await test('calculadora de comisiones por ticket', () => {
  const rows = A.feeTable();
  eq(rows.map((r) => r.ticket).join(','), '5,17,50,100,250,1000');
  const r = (t) => rows.find((x) => x.ticket === t);
  near(r(50).stockPct, 4.40, 1e-9);
  near(r(50).cryptoPct, 5.96, 1e-9);
  near(r(5).stockPct, 44, 1e-9);
  near(r(5).cryptoPct, 59.6, 1e-9);
  near(r(17).stockPct, 12.9412, 0.0001);
  near(r(1000).stockPct, 0.22, 1e-9);
  near(r(1000).cryptoPct, 0.298, 1e-9);
  ok(rows.every((x) => x.stockEur === 2.2 && x.cryptoEur === 2.98));
});

await test('calendario de resultados y ventanas T-2 / T+1', () => {
  const e = A.earningsStatus(D.EARNINGS, REF_NOW);
  eq(e[0].ticker, 'TSM'); eq(e[0].dias, 28); eq(e[0].ventana, 'PROGRAMADO');
  eq(e[e.length - 1].ticker, 'SPCX'); eq(e[e.length - 1].ventana, 'SIN FECHA'); eq(e[e.length - 1].dias, null);
  eq(e.find((x) => x.ticker === 'MU').dias, 83);
  eq(A.earningsStatus(D.EARNINGS, new Date(2027, 0, 20, 12, 0, 0)).find((x) => x.ticker === 'TSM').ventana, 'T-2 ACTIVO');
  ok(A.inEarningsWindow('TSM', new Date(2027, 0, 20, 12, 0, 0)));
  ok(!A.inEarningsWindow('TSM', new Date(2027, 0, 18, 12, 0, 0)), 'a 3 días aún no');
  ok(A.inEarningsWindow('TSM', new Date(2027, 0, 22, 12, 0, 0)), 'T+1');
  ok(A.inEarningsWindow('MU', new Date(2027, 2, 16, 12, 0, 0)));
  ok(!A.inEarningsWindow('MU', new Date(2027, 2, 14, 12, 0, 0)));
});

await test('DEMO: caída anclada a referencia, paseo ±1,5 % y crash > 20 % dispara alertas', () => {
  const base = { prices: { ...refPrices }, fx: D.FX.ref, btcEur: D.BTC.refLiveEur };
  const s1 = A.applyDemoShock(base, 'MU', -25);
  near(s1.prices.MU, 767.23 * 0.75, 1e-9);
  near(s1.prices.NVDA, refPrices.NVDA, 1e-12);
  eq(s1.fx, D.FX.ref);
  const s2 = A.applyDemoShock(base, 'GRP_SEMIS', -11);
  for (const t of D.SEMIS_TICKERS) near(s2.prices[t], refPrices[t] * 0.89, 1e-9, t);
  near(s2.prices.STX, refPrices.STX, 1e-12);
  near(A.applyDemoShock(base, 'BTC', -21).btcEur, 44064 * 0.79, 1e-9);
  near(A.applyDemoShock(base, 'FX', 6).fx, 1.0678 * 1.06, 1e-9);
  const walk = A.demoRandomWalk(base, R.mulberry32(11));
  for (const t of D.TICKERS) ok(Math.abs(walk.prices[t] / refPrices[t] - 1) <= 0.015 + 1e-12, `${t} fuera de ±1,5 %`);
  ok(Math.abs(walk.fx / D.FX.ref - 1) <= 0.005 + 1e-12, 'FX fuera de ±0,5 %');
  const flat = A.demoRandomWalk(base, () => 0.5);
  ok(D.TICKERS.every((t) => Math.abs(flat.prices[t] - refPrices[t]) < 1e-9), 'rng 0,5 no altera precios');
  const crash = A.applyDemoShock(base, 'MU', -22);
  const pf = A.computePortfolio({ prices: crash.prices, fx: crash.fx, btcEur: crash.btcEur });
  const a = major(findAlert(AL.evaluateAlerts({ portfolio: pf, now: new Date() }), 'MU'));
  ok(a && a.nivel === '-20' && a.severidad === 3, 'el crash DEMO debe disparar alerta crítica');
  eq(a.recomendacion, 'NO_COMPRAR_POR_LIQUIDEZ');
  eq(AL.globalStatus(AL.evaluateAlerts({ portfolio: pf, now: new Date() })).level, 'ROJA');
});

// ═══════════════════════ 4. RIESGO DE MERCADO ═══════════════════════
section('4. Riesgo de mercado');

await test('drawdown de hitos: máx. −8,42 % y actual −7,51 %', () => {
  const dd = R.maxDrawdown(D.HIST_MILESTONES.map((h) => h.value));
  near(dd.maxDDPct, -8.42, 0.01, 'máx. drawdown');
  near(dd.currentDDPct, -7.51, 0.01, 'drawdown actual');
  eq(dd.peakValue, 275.01);
  eq(dd.troughValue, 251.86);
  eq(dd.allTimePeak, 275.01);
  const s = R.maxDrawdown([100, 120, 90, 110]);
  near(s.maxDDPct, -25, 1e-9);
  near(s.currentDDPct, -8.3333333, 0.0001);
  eq(R.maxDrawdown([100]), null);
});

await test('volatilidad anualizada y RSI(14)', () => {
  near(R.annualizedVolPct(new Array(40).fill(100)), 0, 1e-9, 'serie plana');
  eq(R.annualizedVolPct([1, 2, 3]), null, 'serie demasiado corta');
  const alt = Array.from({ length: 40 }, (_, i) => (i % 2 ? 101 : 100));
  const v = R.annualizedVolPct(alt);
  ok(v > 5 && v < 100, `vol sintética ${v}`);
  near(R.rsi14(Array.from({ length: 40 }, (_, i) => 100 + i)), 100, 1e-9, 'serie creciente');
  near(R.rsi14(Array.from({ length: 40 }, (_, i) => 200 - i)), 0, 1e-9, 'serie decreciente');
  const r = R.rsi14(alt);
  ok(r > 0 && r < 100, `RSI mixto ${r}`);
  eq(R.rsi14([1, 2, 3]), null, 'RSI sin 15 cierres');
});

await test('beta vs SPY y correlaciones', () => {
  const c1 = Array.from({ length: 45 }, (_, i) => 100 + i * 0.7 + ((i * 7) % 5) + (i % 3));
  near(R.betaFromCloses(c1, [...c1]), 1, 1e-9, 'beta idéntico al índice');
  near(R.correlationFromCloses(c1, [...c1]), 1, 1e-9, 'correlación perfecta');
  eq(R.betaFromCloses([1, 2, 3], [1, 2, 3]), null, 'beta con < 30 puntos');
  const m = R.estimatedCorrelationMatrix(D.TICKERS);
  eq(m.length, 8);
  ok(m.every((row, i) => row.length === 8 && row[i] === 1));
  ok(m.every((row, i) => row.every((val, j) => val === m[j][i] && val >= -1 && val <= 1)));
  eq(R.correlationMatrixFromSeries({}, D.TICKERS), null, 'sin series no hay matriz real');
});

function synth(n = 90) {
  const dates = []; const start = Date.UTC(2026, 0, 1);
  for (let i = 0; i < n; i++) dates.push(new Date(start + i * 86400000).toISOString().slice(0, 10));
  const rng = R.mulberry32(7);
  const common = Array.from({ length: n }, () => (rng() - 0.5) * 0.02);
  const stocks = {};
  D.TICKERS.forEach((t, k) => {
    const r2 = R.mulberry32(100 + k); let p = 100 + k * 10; const closes = [p];
    for (let i = 1; i < n; i++) { p *= 1 + 0.8 * common[i] + 0.25 * (r2() - 0.5) * 0.02 + 0.0002; closes.push(Number(p.toFixed(4))); }
    stocks[t] = { dates, closes, source: 'sintético' };
  });
  const btcCloses = []; let b = 40000; const rb = R.mulberry32(55);
  for (let i = 0; i < n; i++) { b *= 1 + (rb() - 0.5) * 0.04; btcCloses.push(b); }
  return { stocks, btcCloses };
}
const SYNTH = synth();

await test('riesgo sin series = ESTIMADO; con series reales = CALCULADO + VaR histórico', () => {
  const r0 = R.portfolioRisk(refPf, null);
  eq(r0.source, 'ESTIMADO');
  inc(r0.volSource, 'ESTIMADO');
  inc(r0.corrSource, 'ESTIMADA');
  ok(r0.annualVolPct > 10 && r0.annualVolPct < 80, `vol cartera ${r0.annualVolPct}`);
  near(r0.corretajeVolPct, r0.annualVolPct * (refPf.accionesEur / refPf.corretajeEur), 1e-9);
  eq(r0.perAsset.length, 8);
  ok(r0.perAsset.every((x) => x.source === 'ESTIMADO'));
  near(r0.perAsset.find((x) => x.ticker === 'MU').volPct, 55, 1e-9);
  eq(r0.btcVolSource, 'ESTIMADO');
  const r1 = R.portfolioRisk(refPf, SYNTH);
  eq(r1.source, 'CALCULADO');
  eq(r1.corrSource, 'CALCULADO');
  eq(r1.btcVolSource, 'CALCULADO');
  ok(r1.perAsset.every((x) => x.source === 'CALCULADO'));
  const wmap = Object.fromEntries(refPf.positions.map((p) => [p.ticker, p.pesoAccionesPct]));
  const rets = R.portfolioReturnsFromSeries(SYNTH.stocks, wmap, D.TICKERS);
  ok(Array.isArray(rets) && rets.length >= 80, 'retornos de cartera');
  const vh = R.historicalVaR95(rets);
  ok(vh && vh.varPct >= 0 && vh.n === rets.length, 'VaR histórico');
  eq(R.historicalVaR95(rets.slice(0, 10)), null, 'VaR histórico con < 30 retornos');
  eq(R.portfolioReturnsFromSeries({}, wmap, D.TICKERS), null);
});

await test('VaR paramétrico 95 % (1 día)', () => {
  const v = R.parametricVaR95(254.37, 30);
  near(v.varEur, 254.37 * 1.645 * (30 / Math.sqrt(252)) / 100, 1e-9);
  near(v.varPct, 1.645 * 30 / Math.sqrt(252), 1e-9);
  ok(R.parametricVaR95(100, 0).varEur === 0);
  eq(R.parametricVaR95(NaN, 30), null);
  const rp = R.portfolioRisk(refPf, null);
  const vp = R.parametricVaR95(refPf.corretajeEur, rp.corretajeVolPct);
  ok(vp.varEur > 3 && vp.varEur < 25, `VaR paramétrico ${vp.varEur}`);
});

await test('Monte Carlo: 10.000 caminos, 1 año, determinista, P5 < P50 < P95', () => {
  const opts = { startValue: 254.37, annualVolPct: 41.49, years: 1, paths: 10000, steps: 252, seed: 42, targetValue: 324.47 };
  const mc = R.monteCarlo(opts);
  eq(mc.ok, true);
  eq(mc.paths, 10000); eq(mc.steps, 252); eq(mc.years, 1); eq(mc.seed, 42);
  ok(mc.p5 > 0 && mc.p5 < mc.p50 && mc.p50 < mc.p95, 'percentiles ordenados');
  near(mc.p50, 254.37 * Math.exp(-0.5 * 0.4149 ** 2), 8, 'mediana GBM drift 0');
  ok(mc.probLossPct > 40 && mc.probLossPct < 95, `prob. pérdida ${mc.probLossPct}`);
  ok(mc.probTargetPct >= 0 && mc.probTargetPct <= mc.probLossPct, 'prob. objetivo coherente');
  eq(mc.hist.counts.length, 24);
  eq(mc.hist.labels.length, 24);
  eq(mc.hist.counts.reduce((a, b) => a + b, 0), 10000);
  const mc2 = R.monteCarlo(opts);
  eq(mc2.p5, mc.p5); eq(mc2.p50, mc.p50); eq(mc2.p95, mc.p95);
  ok(R.monteCarlo({ ...opts, seed: 7 }).p50 !== mc.p50, 'otra semilla cambia el resultado');
  eq(R.monteCarlo({ startValue: 0, annualVolPct: 30 }).ok, false);
  eq(R.monteCarlo({ startValue: 100, annualVolPct: 0 }).ok, false);
});

await test('scorecard por activo (0-100) y cobertura de pesos', () => {
  const sc = R.scorecard(refPf, null);
  eq(sc.rows.length, 8);
  for (const r of sc.rows) {
    ok(r.composite >= 0 && r.composite <= 100, `score ${r.ticker} fuera de rango`);
    eq(r.valoracion, null); eq(r.momentum, null); eq(r.partial, true);
    near(r.weightCoverage, 0.8, 1e-9);
    near(r.conviccion, D.POSITIONS.find((p) => p.ticker === r.ticker).conviccion, 1e-9);
    near(r.riesgo, 100 - D.EST_VOL[r.ticker] * 100, 1e-9);
    eq(r.sources.valoracion, 'NO DISPONIBLE');
  }
  const sc2 = R.scorecard(refPf, SYNTH);
  ok(sc2.rows.every((r) => r.momentum !== null && r.valoracion === null), 'momentum con serie');
  near(sc2.rows[0].weightCoverage, 0.9, 1e-9);
  inc(sc2.rows[0].sources.momentum, 'CALCULADO');
  eq(R.momentumScore([1, 2, 3]), null, 'momentum sin 61 cierres');
});

// ═══════════════════════ 5. PERSISTENCIA, API Y EXPORTACIÓN ═══════════════════════
section('5. Persistencia, API y exportación');

await test('store: ajustes, snapshots con intervalo y límite máximo', () => {
  const st = createStore();
  st.saveSettings({ finnhubKey: 'SECRET_FH', autoRefresh: false });
  eq(st.getSettings().finnhubKey, 'SECRET_FH');
  eq(st.getSettings().autoRefresh, false);
  eq(st.getSettings().refreshSeconds, 60);
  ok(st.addSnapshot({ timestamp: '2026-12-24T12:00:00.000Z', corretaje: 254.36 }, { minIntervalMs: 60000 }));
  eq(st.addSnapshot({ timestamp: '2026-12-24T12:00:30.000Z', corretaje: 254.5 }, { minIntervalMs: 60000 }), null, 'dentro del intervalo');
  ok(st.addSnapshot({ timestamp: '2026-12-24T12:01:31.000Z', corretaje: 255 }, { minIntervalMs: 60000 }), 'pasado el intervalo');
  eq(st.getSnapshots().length, 2);
  ok(st.addSnapshot({ timestamp: '2026-12-24T12:03:00.000Z', corretaje: 256 }, { max: 2 }));
  eq(st.getSnapshots().length, 2, 'límite máximo');
  eq(st.getSnapshots()[1].corretaje, 256);
});

await test('store: caché con TTL 60 s y borrado', () => {
  let t = 1000000;
  const st = createStore(null, () => new Date(t));
  st.cacheSet('fx', { rates: { USD: 1.07 } });
  ok(st.cacheGet('fx', 60000));
  t += 60000;
  ok(st.cacheGet('fx', 60000), 'justo en 60 s aún válido');
  t += 1;
  eq(st.cacheGet('fx', 60000), null, 'caducada a los 60 s + 1 ms');
  st.cacheSet('fx', { rates: { USD: 1.08 } });
  st.cacheClear();
  eq(st.cacheGet('fx', 60000), null);
  eq(st.cacheGet('inexistente', 60000), null);
});

await test('exportAll y sanitizeSettings no filtran secretos', () => {
  const st = createStore();
  st.saveSettings({ finnhubKey: 'SECRET_FH', twelveDataKey: 'SECRET_TW', telegramToken: 'TOKEN_TG', telegramChatId: 'CHAT_TG', telegramEnabled: true, autoRefresh: true });
  st.saveThesis({ MU: [true, false, false] });
  st.appendAlerts([{ timestamp: 't0', ticker: 'MU', nivel: '-10' }]);
  st.addSnapshot({ timestamp: '2026-12-24T12:00:00.000Z', corretaje: 254.36 });
  const exp = st.exportAll({ estado_actual: { corretaje_eur: 254.37 } });
  const json = JSON.stringify(exp);
  for (const secret of ['SECRET_FH', 'SECRET_TW', 'TOKEN_TG', 'CHAT_TG']) ninc(json, secret, 'secreto en exportación');
  eq(exp.settings.finnhubKey, '');
  eq(exp.settings.telegramToken, '');
  eq(exp.settings.has_finnhubKey, true);
  eq(exp.settings.has_telegramToken, true);
  eq(exp.alertLog.length, 1);
  eq(exp.thesis.MU[0], true);
  eq(exp.snapshots.length, 1);
  eq(exp.estado_actual.corretaje_eur, 254.37);
  eq(exp.app, 'NEXUS ENGINE v5.0');
  ok(!Number.isNaN(Date.parse(exp.exportedAt)));
  const s = sanitizeSettings({ finnhubKey: 'x', twelveDataKey: 'y', telegramToken: 'z', telegramChatId: 'w' });
  eq([s.finnhubKey, s.twelveDataKey, s.telegramToken, s.telegramChatId].join(''), '');
  eq([s.has_finnhubKey, s.has_twelveDataKey, s.has_telegramToken, s.has_telegramChatId].join(','), 'true,true,true,true');
});

await test('CSV de snapshots: cabecera, filas y escape', () => {
  const snap = {
    timestamp: '2026-12-24T12:33:00+01:00', source: 'REF, "auditado"', corretaje: 254.36, acciones: 250.43, efectivo: 3.94,
    cripto: 17.51, btcEur: 44385, fx: 1.0678, semis: 222.64, memoria: 117.27, values: { MU: 64.1 }, prices: { MU: 767.23 },
  };
  const csv = buildCsv([snap]);
  const lines = csv.split('\n');
  eq(lines.length, 2);
  inc(lines[0], 'timestamp,fuente,corretaje_eur,acciones_eur,efectivo_eur,cripto_eur,btc_precio_eur,eur_usd,semis_eur,memoria_eur');
  inc(lines[0], 'valor_MU_eur');
  inc(lines[0], 'precio_GOOGL_usd');
  inc(lines[1], '"REF, ""auditado"""');
  eq(lines[1].split(',')[0], '2026-12-24T12:33:00+01:00');
  eq(buildCsv([]).split('\n').length, 1);
});

await test('registro de alertas persistente y tesis', () => {
  const st = createStore();
  eq(st.getAlertLog().length, 0);
  st.appendAlerts([{ timestamp: 't0', ticker: 'MU', nivel: '-10' }, { timestamp: 't0', ticker: 'BTC', nivel: '-20' }]);
  const log = st.getAlertLog();
  eq(log.length, 2);
  ok(log[0].log_id.includes('MU'));
  st.clearAlertLog();
  eq(st.getAlertLog().length, 0);
  eq(createStore().getSettings().autoRefresh, DEFAULT_SETTINGS.autoRefresh);
});

await test('api.fetchQuotes sin red: fallback REF visible y sin excepciones', async () => {
  const orig = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('sin red (test)'); };
  try {
    const api = createApi(createStore());
    const res = await api.fetchQuotes({}, { force: true });
    eq(res.status, 'REF');
    eq(res.liveCount, 0);
    eq(res.fx, 1.0678);
    eq(res.btcEur, 44385);
    for (const t of D.TICKERS) eq(res.prices[t], refPrices[t], t);
    ok(res.sources.MU === 'REF' && res.fxSource === 'REF' && res.btcSource === 'REF');
    ok(res.errors.length >= 3, 'errores visibles');
    ok(res.errors.some((e) => e.includes('EUR/USD')) && res.errors.some((e) => e.includes('BTC')));
    const hist = await createApi(createStore()).loadStockHistory({}, () => {});
    eq(hist.ok, false);
    ok(hist.errors[0].includes('proxy') || hist.errors[0].includes('Twelve'), hist.errors[0]);
    eq(Object.keys(hist.stocks).length, 0);
  } finally { globalThis.fetch = orig; }
});

await test('charts: createCharts no rompe sin Chart.js (entorno Node)', () => {
  const c = createCharts();
  eq(c.hasChart(), false);
  c.render({}, { theme: 'print' });
  c.setTheme('dark');
  eq(typeof c.instances, 'object');
});

// ═══════════════════════ 6. VISTAS CON DOM SIMULADO ═══════════════════════
section('6. Vistas (DOM simulado) y archivos PWA');

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
const idSet = new Set(ids);
const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
const makeEl = (id) => ({ id, innerHTML: '', textContent: '', value: '', hidden: false, checked: false, disabled: false, type: '', title: '', className: '', style: { setProperty() {} }, dataset: {}, classList: { toggle() {} }, options: [], addEventListener() {} });
const els = new Map(ids.map((id) => [id, makeEl(id)]));
globalThis.document = { getElementById: (id) => els.get(id) || null };

const now = REF_NOW;
const thesis = {};
const baseAlerts = AL.evaluateAlerts({ portfolio: refPf, now });
const baseTickerStates = AL.buildTickerStates(refPf, baseAlerts, { cash: refPf.efectivo, earnTickers: new Set(), thesisFlags: thesis });
const history = { fxPoints: [], btcPoints: [], stocks: {}, spy: null, errors: [], btcCloses: [] };
const risk = R.portfolioRisk(refPf, history);
const varParam = R.parametricVaR95(refPf.corretajeEur, risk.corretajeVolPct);
const mc = R.monteCarlo({ startValue: refPf.corretajeEur, annualVolPct: risk.corretajeVolPct, years: 1, paths: 10000, steps: 252, seed: 42, targetValue: refPf.costeTotal });
const state = {
  status: 'REF', liveCount: 0, totalSources: 10, fetchedAt: D.META.baseTimestamp, btcUsd: null,
  sources: Object.fromEntries(['FX', 'BTC', ...D.TICKERS].map((k) => [k, 'REF'])),
  errors: ['Sin clave Finnhub ni proxy: las 8 acciones usan precios de referencia auditados (REF).'],
  settings: { ...DEFAULT_SETTINGS },
};
const model = {
  now, state, portfolio: refPf, refPortfolio: refPf, alerts: baseAlerts, alertLog: [], tickerStates: baseTickerStates,
  global: AL.globalStatus(baseAlerts), earnings: A.earningsStatus(D.EARNINGS, now),
  nextEvent: { ...D.EVENTS[0], dias: 8 }, thesis,
  recovery: A.recoveryPlan(refPf), scenarios: A.scenarioMatrix(refPf, 'current'), stress: A.stressTests(refPf),
  fees: A.feeTable(), pala: A.palaPlan(), dca: A.dcaPlan(refPf, now), fxDec: A.fxDecomposition(refPf),
  audit: A.auditChecks(refPf, refPf), history, snapshots: [{ timestamp: D.META.baseTimestamp, source: 'REF', corretaje: 254.36 }],
  risk, varHist: null, varParam, mc, scores: R.scorecard(refPf, history), ddMilestones: R.maxDrawdown(D.HIST_MILESTONES.map((h) => h.value)),
};

await test('index.html: IDs únicos y todos los que usa el JS existen', () => {
  eq(dupIds.join(', '), '', 'IDs duplicados en index.html');
  const critical = ['statusBadge', 'lastUpdate', 'refreshCountdown', 'btnRefresh', 'btnInstall', 'btnPrint', 'btnExportCsv', 'btnExportJson', 'toast', 'errorBanner', 'globalBar', 'globalBarTitle', 'globalBarDetail', 'kpiGrid', 'positionsBody', 'positionsMeta', 'alertsLive', 'alertLogBody', 'alertCount', 'notifyState', 'telegramState', 'btnNotify', 'btnTestNotify', 'btnTestTelegram', 'btnClearLog', 'chartValues', 'chartPnl', 'chartSectors', 'chartMilestones', 'chartSnapshots', 'chartFx', 'chartBtc', 'chartRecovery', 'chartRadar', 'chartPala', 'chartMonteCarlo', 'snapNote', 'fxChartNote', 'btcNote', 'radarNote', 'palaNote', 'recoveryBody', 'recoveryPortfolio', 'auditBody', 'auditSummary', 'btnBasisCurrent', 'btnBasisCost', 'scenariosHead', 'scenariosBody', 'scenariosNote', 'stressBody', 'stressNote', 'historyNote', 'btnLoadHistory', 'riskSummary', 'riskTableBody', 'corrTable', 'corrNote', 'mcNote', 'scorecardBody', 'scorecardNote', 'portfolioScore', 'dcaBody', 'feeTableBody', 'feeAmount', 'feeType', 'feeCustomResult', 'palaBody', 'palaScheduleBody', 'calendarBody', 'eventsBody', 'thesisBody', 'thesisNote', 'btnResetThesis', 'fxBody', 'fxNote', 'settingsForm', 'setFinnhub', 'setTwelve', 'setProxy', 'setTelegramToken', 'setTelegramChatId', 'setTelegramEnabled', 'setAutoRefresh', 'settingsSaved', 'btnClearCache', 'demoMode', 'demoAsset', 'demoDrop', 'btnDemoCrash', 'btnDemoReset', 'stateJson', 'btnCopyJson', 'sourcesBody', 'swStatus'];
  eq(critical.filter((id) => !idSet.has(id)).join(', '), '', 'IDs críticos ausentes');
  const referenced = new Set();
  const jsDir = path.join(ROOT, 'assets/js');
  for (const f of fs.readdirSync(jsDir).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(jsDir, f), 'utf8');
    for (const m of src.matchAll(/\$\('([A-Za-z0-9_]+)'\)|getElementById\('([A-Za-z0-9_]+)'\)/g)) referenced.add(m[1] || m[2]);
  }
  eq([...referenced].filter((id) => !idSet.has(id)).join(', '), '', 'IDs usados por JS ausentes en index.html');
  ok(referenced.size >= 60, `solo ${referenced.size} IDs referenciados`);
  inc(html, '<html lang="es">');
  inc(html, 'name="viewport"');
  ninc(html, 'cdn.jsdelivr', 'sin CDN de Chart.js');
  ok(html.indexOf('assets/vendor/chart.umd.min.js') < html.indexOf('assets/js/app.js'), 'Chart.js debe cargarse antes de app.js');
  inc(html, 'type="module"');
});

await test('cabecera, barra global, KPIs, posiciones y errores', () => {
  V.renderHeader(state);
  eq(els.get('statusBadge').textContent, 'REF');
  inc(els.get('statusBadge').className, 'status-ref');
  inc(els.get('lastUpdate').textContent, 'Última actualización');
  V.renderGlobalBar(model);
  eq(els.get('globalBarTitle').textContent, 'SIN ALERTAS · VERDE');
  eq(els.get('globalBar').dataset.level, 'VERDE');
  inc(els.get('globalBarDetail').textContent, 'Efectivo 3,94 €');
  V.renderKpis(model);
  const k = els.get('kpiGrid').innerHTML;
  for (const label of ['Corretaje', 'Acciones', 'Efectivo', 'Cripto (App est.)', 'Semiconductores', 'Memoria', 'EUR/USD', 'BTC (€)', 'PnL € / %', 'Break-even %', 'Fondo Pala Pádel']) inc(k, label, 'KPI');
  for (const val of ['254,37 €', '250,43 €', '3,94 €', '17,51 €', '222,64 €', '117,27 €', '1,0678', '44.385,00 €', '-70,10 €', '27,56 %', '53,07 %', '12,69 %', 'INTOCABLE']) inc(k, val, 'KPI valor');
  V.renderPositions(model);
  const t = els.get('positionsBody').innerHTML;
  for (const tk of D.TICKERS) inc(t, `>${tk} <span`, 'fila');
  for (const s of ['$767,23', '$613,78', '$690,51', '$652,15', 'MANTENER / NO COMPRAR POR LIQUIDEZ', '18,49 €', 'Total acciones + efectivo (corretaje)', 'sin Fondo Pala (12,44 €) ni GTA VI (44,46 €)', '44.064 €']) inc(t, s, 'posiciones');
  inc(els.get('positionsMeta').textContent, '1,0678');
  eq((t.match(/<tr[\s>]/g) || []).length, 10, '8 acciones + BTC + total');
  V.renderErrorBanner(state);
  eq(els.get('errorBanner').hidden, false);
  inc(els.get('errorBanner').innerHTML, 'Avisos de datos');
});

await test('panel de alertas: sin alertas y caso MU −20 % con registro', () => {
  V.renderAlertsPanel(model);
  inc(els.get('alertsLive').innerHTML, 'Sin alertas vigentes');
  inc(els.get('alertCount').textContent, '0 vigentes');
  inc(els.get('alertLogBody').innerHTML, 'Sin alertas registradas');
  const p2 = mkPf({ MU: 613.78 });
  const alerts2 = AL.evaluateAlerts({ portfolio: p2, now });
  const m2 = { ...model, portfolio: p2, alerts: alerts2, alertLog: alerts2, global: AL.globalStatus(alerts2), tickerStates: AL.buildTickerStates(p2, alerts2, { cash: p2.efectivo, earnTickers: new Set(), thesisFlags: {} }) };
  V.renderAlertsPanel(m2);
  const live = els.get('alertsLive').innerHTML;
  inc(live, 'CRÍTICA -20 %');
  inc(live, 'NO COMPRAR POR LIQUIDEZ INSUFICIENTE');
  inc(live, '12,44');
  inc(els.get('alertLogBody').innerHTML, 'MU');
  inc(els.get('alertLogBody').innerHTML, 'NO_COMPRAR_POR_LIQUIDEZ');
  V.renderAlertsPanel(model);
  V.renderNotifyState(state.settings);
  inc(els.get('notifyState').textContent, 'Notification API');
  V.renderSources();
  inc(els.get('sourcesBody').innerHTML, 'CoinGecko');
  inc(els.get('sourcesBody').innerHTML, 'Stooq');
  V.renderSettingsForm(state);
  eq(els.get('setProxy').value, '');
});

await test('calendario, eventos y registro de tesis', () => {
  V.renderCalendar(model);
  const cal = els.get('calendarBody').innerHTML;
  for (const s of ['TSM', '21/01/2027', 'CONFIRMADO', 'Vigilancia T-2 días antes.', 'feb–mar 2027', 'SIN CONFIRMAR', 'SKHY', 'POR CONFIRMAR', '83 días']) inc(cal, s, 'calendario');
  inc(els.get('eventsBody').innerHTML, 'MATCH Act');
  inc(els.get('eventsBody').innerHTML, 'faltan 8 días');
  V.renderThesis(model);
  const th = els.get('thesisBody').innerHTML;
  inc(th, 'Margen bruto &lt; 50 %');
  inc(th, 'Rotura sostenida &lt; 38.191 €');
  inc(th, 'SIN RUPTURA MARCADA');
  inc(els.get('thesisNote').textContent, 'REEVALUAR TESIS');
  eq((th.match(/<fieldset/g) || []).length, 9, '8 acciones + BTC');
  V.renderThesis({ ...model, thesis: { MU: [true, false, false] } });
  inc(els.get('thesisBody').innerHTML, 'thesis-active');
  inc(els.get('thesisBody').innerHTML, 'REEVALUAR TESIS');
  V.renderThesis(model);
});

await test('recuperación y auditoría', () => {
  VA.renderRecovery(model);
  const rb = els.get('recoveryBody').innerHTML;
  for (const s of ['MU', '-38,97 %', '23,40 %', 'ASML', 'SPCX', '$']) inc(rb, s, 'recuperación');
  const rp = els.get('recoveryPortfolio').innerHTML;
  for (const s of ['Break-even cartera', '27,56 %', '53,07 %', '324,47 €', 'Objetivo +20 % real']) inc(rp, s, 'recuperación cartera');
  VA.renderAudit(model);
  const ab = els.get('auditBody').innerHTML;
  ninc(ab, 'REVISAR', 'auditoría');
  eq((ab.match(/badge b-ok/g) || []).length, model.audit.length, 'todas OK');
  ok(model.audit.length >= 18, `solo ${model.audit.length} comprobaciones`);
  eq(els.get('auditSummary').textContent, `${model.audit.length} / ${model.audit.length} comprobaciones OK sobre el estado de referencia auditado (24/12/2026 12:33 CET).`);
});

await test('escenarios (actual/coste), estrés agregado y efecto FX', () => {
  VA.renderScenarios(model);
  inc(els.get('scenariosHead').innerHTML, '-10 % desde actual');
  inc(els.get('scenariosHead').innerHTML, '-50 % desde actual');
  const sb = els.get('scenariosBody').innerHTML;
  inc(sb, 'Total 8 acciones + BTC');
  inc(els.get('scenariosNote').textContent, '271,88 €');
  eq((sb.match(/<tr[\s>]/g) || []).length, 10, '9 filas + total');
  VA.renderScenarios({ ...model, scenarios: A.scenarioMatrix(refPf, 'cost') });
  inc(els.get('scenariosHead').innerHTML, 'desde coste');
  const scb = els.get('scenariosBody').innerHTML;
  for (const s of ['79,10 €', '337,53 €', '17,00 €']) inc(scb, s, 'escenarios desde coste');
  VA.renderScenarios(model);
  VA.renderStress(model);
  const stb = els.get('stressBody').innerHTML;
  for (const s of ['Semis -10 %', 'Divisa', 'BTC -50 %', '-11,93 €', '-22,77 €', 'Memoria -40 %', 'Tech -20 %']) inc(stb, s, 'estrés');
  eq((stb.match(/<tr>/g) || []).length, 15);
  inc(els.get('stressNote').textContent, '11,93');
  VA.renderFx(model);
  inc(els.get('fxBody').innerHTML, 'Total acciones vs referencia');
  inc(els.get('fxNote').textContent, 'Sin etiqueta FX');
  inc(els.get('fxNote').textContent, '1,0678');
  VA.renderFx({ ...model, fxDec: A.fxDecomposition(mkPf({}, { fx: 1.1212 })) });
  inc(els.get('fxNote').textContent, 'EFECTO DIVISA ACTIVO');
  VA.renderFx(model);
});

await test('plan DCA, comisiones, calculadora personalizada y Fondo Pala', () => {
  VA.renderDca(model);
  const dca = els.get('dcaBody').innerHTML;
  for (const s of ['46,06 € faltan', '96,06 € faltan', '6 semanas → 04/02/2027', '11 semanas → 11/03/2027', 'NO COMPRAR', 'INTOCABLE', 'Prioridad DCA', 'TSM', '4,40 %']) inc(dca, s, 'DCA');
  VA.renderFees(model);
  const fb = els.get('feeTableBody').innerHTML;
  for (const s of ['44,00 %', '59,60 %', '4,40 %', '5,96 %', '250,00 €', '1000,00 €']) inc(fb, s, 'comisiones');
  eq((fb.match(/<tr>/g) || []).length, 6);
  VA.renderCustomFee();
  inc(els.get('feeCustomResult').textContent, 'Introduce un importe mayor que 0.');
  els.get('feeAmount').value = '50';
  els.get('feeType').value = 'stock';
  VA.renderCustomFee();
  inc(els.get('feeCustomResult').innerHTML, '2,20 €');
  inc(els.get('feeCustomResult').innerHTML, '4,40 %');
  els.get('feeType').value = 'crypto';
  VA.renderCustomFee();
  inc(els.get('feeCustomResult').innerHTML, '2,98 €');
  inc(els.get('feeCustomResult').innerHTML, '5,96 %');
  VA.renderPala(model);
  const pb = els.get('palaBody').innerHTML;
  for (const s of ['12,44 €', '85,56 €', '98,00 €', '12,69 %', '9,51', '10 aportaciones', '04/03/2027', 'Intocable']) inc(pb, s, 'Pala');
  const psb = els.get('palaScheduleBody').innerHTML;
  eq((psb.match(/<tr>/g) || []).length, 11, 'calendario semanal');
  for (const s of ['Objetivo alcanzado', '102,44 €', '04/03/2027', '31/12/2026']) inc(psb, s, 'calendario Pala');
});

await test('riesgo, correlaciones, Monte Carlo, scorecard y scorecard de cartera', () => {
  VR.renderRisk(model);
  inc(els.get('historyNote').innerHTML, 'Sin histórico diario de acciones cargado');
  const rs = els.get('riskSummary').innerHTML;
  for (const s of ['ESTIMADO', 'VaR 95 % 1 día (paramétrico)', 'NO CALCULABLE', 'Monte Carlo 1 año · P5 / P50 / P95', '10.000 caminos', 'MÉTODO PARAMÉTRICO']) inc(rs, s, 'resumen riesgo');
  const rt = els.get('riskTableBody').innerHTML;
  for (const s of ['DATO NO DISPONIBLE', 'NO CALCULABLE', 'ESTIMADO', 'MU', 'BTC']) inc(rt, s, 'tabla riesgo');
  inc(els.get('corrTable').innerHTML, '0,85');
  inc(els.get('corrTable').innerHTML, '1,00');
  eq((els.get('corrTable').innerHTML.match(/<tr>/g) || []).length, 9, 'cabecera + 8 filas');
  inc(els.get('corrNote').innerHTML, 'ESTIMADA');
  inc(els.get('mcNote').textContent, '10.000 caminos');
  inc(els.get('mcNote').textContent, 'semilla 42');
  inc(els.get('mcNote').textContent, 'P5');
  VR.renderScorecard(model);
  inc(els.get('scorecardBody').innerHTML, 'PARCIAL');
  inc(els.get('scorecardBody').innerHTML, 'N/D');
  inc(els.get('scorecardBody').innerHTML, 'cobertura 80 %');
  inc(els.get('scorecardNote').textContent, 'convicción 40 %');
  VR.renderPortfolioScore(model);
  const ps = els.get('portfolioScore').innerHTML;
  for (const s of ['HHI acciones', '1855,1', 'HHI sectorial', '3149,4', 'OK', 'Exposición USD', '100 % de las acciones', 'Robo Advisor R5 67,47 €', '12,44 €', '44,46 €']) inc(ps, s, 'scorecard cartera');
  const m3 = { ...model, history: { ...history, stocks: SYNTH.stocks, btcCloses: SYNTH.btcCloses, spy: SYNTH.stocks.MU }, risk: R.portfolioRisk(refPf, SYNTH), scores: R.scorecard(refPf, SYNTH) };
  VR.renderRisk(m3);
  inc(els.get('riskSummary').innerHTML, 'CALCULADO');
  ninc(els.get('riskTableBody').innerHTML, 'DATO NO DISPONIBLE', 'con series completas');
  inc(els.get('corrNote').innerHTML, 'CALCULADO');
  VR.renderScorecard(m3);
  inc(els.get('scorecardBody').innerHTML, 'cobertura 90 %');
});

await test('archivos obligatorios, manifest, iconos PNG, service worker y backend', () => {
  const required = ['index.html', 'assets/css/styles.css', 'assets/js/app.js', 'assets/js/data.js', 'assets/js/charts.js', 'assets/js/alerts.js', 'assets/js/analytics.js', 'assets/js/storage.js', 'assets/js/api.js', 'assets/js/pwa.js', 'assets/js/risk.js', 'assets/js/views.js', 'assets/js/views_analysis.js', 'assets/js/views_risk.js', 'assets/vendor/chart.umd.min.js', 'manifest.webmanifest', 'service-worker.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-512-maskable.png', 'backend/server.js', 'package.json', 'README.md', 'tests/smoke.test.mjs'];
  eq(required.filter((f) => !fs.existsSync(path.join(ROOT, f))).join(', '), '', 'archivos ausentes');
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  eq(man.display, 'standalone');
  eq(man.lang, 'es');
  eq(man.theme_color, '#070b16');
  ok(man.icons.some((i) => i.sizes === '192x192' && i.type === 'image/png'), 'icono 192');
  ok(man.icons.some((i) => i.sizes === '512x512' && i.type === 'image/png' && i.purpose === 'any'), 'icono 512');
  ok(man.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'), 'icono maskable');
  for (const ic of man.icons) ok(fs.existsSync(path.join(ROOT, ic.src)), `icono ausente ${ic.src}`);
  const pngInfo = (file) => {
    const b = fs.readFileSync(path.join(ROOT, file));
    eq(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${file} no es PNG`);
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  };
  eq(pngInfo('icons/icon-192.png').w, 192); eq(pngInfo('icons/icon-192.png').h, 192);
  eq(pngInfo('icons/icon-512.png').w, 512); eq(pngInfo('icons/icon-512.png').h, 512);
  eq(pngInfo('icons/icon-512-maskable.png').w, 512); eq(pngInfo('icons/icon-512-maskable.png').h, 512);
  const sw = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
  for (const s of ['caches.open', "addEventListener('fetch'", "addEventListener('install'", "addEventListener('activate'", './index.html', './assets/js/app.js', './assets/js/views_risk.js', './assets/vendor/chart.umd.min.js', './icons/icon-192.png', './icons/icon-512.png']) inc(sw, s, 'service worker');
  const srv = fs.readFileSync(path.join(ROOT, 'backend/server.js'), 'utf8');
  for (const s of ["'/api/quotes'", "'/api/history'", "'/api/notify'", "'/api/health'", 'Access-Control-Allow-Origin', 'stooq.com', 'api.telegram.org', 'FINNHUB_API_KEY', 'ALERT_INTERVAL_MIN']) inc(srv, s, 'backend');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  eq(pkg.type, 'module');
  ok(pkg.scripts.start.includes('backend/server.js') && pkg.scripts.test.includes('tests/smoke.test.mjs'));
  const chart = fs.readFileSync(path.join(ROOT, 'assets/vendor/chart.umd.min.js'), 'utf8');
  ok(chart.length > 100000, 'Chart.js local presente');
  inc(chart, 'Chart');
  ninc(html, '<script src="http', 'index.html sin scripts CDN');
});

console.log(`\n${'='.repeat(58)}`);
console.log(`RESULTADO: ${passed} pruebas OK, ${failed} fallidas, ${passed + failed} en total`);
if (failed) {
  for (const f of failures) console.log(`  - ${f.name}: ${f.err.message}`);
  process.exitCode = 1;
}
