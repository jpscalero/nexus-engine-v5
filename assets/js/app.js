// NEXUS ENGINE v5.0 — Orquestador principal
import {
  POSITIONS, TICKERS, ACCOUNT, BTC, FX, FEES, RULES, PALA, GTA, PENDING, META,
  THESIS_TRIGGERS, EARNINGS, EVENTS, DEMO_TARGETS, HIST_MILESTONES,
} from './data.js';
import { createStore, sanitizeSettings } from './storage.js';
import { createApi } from './api.js';
import { createCharts } from './charts.js';
import * as A from './analytics.js';
import * as R from './risk.js';
import * as AL from './alerts.js';
import * as V from './views.js';
import * as VA from './views_analysis.js';
import * as VR from './views_risk.js';
import { initPwa } from './pwa.js';

const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const refPrices = () => Object.fromEntries(POSITIONS.map((p) => [p.ticker, p.refUsd]));
const allKeys = ['FX', 'BTC', ...TICKERS];

const state = {
  store: null, api: null, charts: null,
  settings: null, thesis: {},
  prices: refPrices(), fx: FX.ref, btcEur: BTC.refLiveEur, btcUsd: null,
  sources: Object.fromEntries(allKeys.map((k) => [k, 'REF'])),
  status: 'REF', liveCount: 0, totalSources: allKeys.length, errors: [], fetchedAt: META.baseTimestamp, fromCache: false,
  portfolio: null, alerts: [], alertLog: [], tickerStates: {}, global: null, earnings: [],
  snapshots: [], basis: 'current',
  history: { fxPoints: [], btcPoints: [], stocks: {}, spy: null, source: null, errors: [], loadedAt: null, btcCloses: [] },
  historyVersion: 0, historyLoading: false,
  loading: false, nextRefreshAt: 0, countdownTimer: null,
  model: null, _riskCache: null,
};

let toastTimer = null;
function showToast(msg, type = 'info', ms = 4500) {
  const el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, ms);
}

function normalizeThesis(stored) {
  const out = {};
  for (const [ticker, triggers] of Object.entries(THESIS_TRIGGERS)) {
    const arr = Array.isArray(stored?.[ticker]) ? stored[ticker] : [];
    out[ticker] = triggers.map((_, i) => Boolean(arr[i]));
  }
  return out;
}

// ── Snapshots ──
function snapshotFrom(portfolio, now, source = state.status) {
  return {
    timestamp: now.toISOString(), source,
    corretaje: A.round(portfolio.corretajeEur), acciones: A.round(portfolio.accionesEur), efectivo: A.round(portfolio.efectivo),
    cripto: A.round(portfolio.btc.valueEur), btcEur: A.round(state.btcEur), fx: A.round(state.fx, 4),
    semis: A.round(portfolio.semisEur), memoria: A.round(portfolio.memoriaEur),
    values: Object.fromEntries(portfolio.positions.map((p) => [p.ticker, A.round(p.currentEur)])),
    prices: Object.fromEntries(portfolio.positions.map((p) => [p.ticker, A.round(p.priceUsd)])),
  };
}

function addSnapshot(portfolio, now) {
  const added = state.store.addSnapshot(snapshotFrom(portfolio, now));
  if (added) state.snapshots = state.store.getSnapshots();
}

// ── Modelo derivado ──
function buildModel() {
  const now = new Date();
  const portfolio = state.portfolio || A.computePortfolio({ prices: state.prices, fx: state.fx, btcEur: state.btcEur });
  const refPortfolio = A.computePortfolio({ prices: refPrices(), fx: FX.ref, btcEur: BTC.refLiveEur });
  const pala = A.palaPlan();
  const earnings = A.earningsStatus(EARNINGS, now);
  const nextEvent = EVENTS.map((ev) => ({ ...ev, dias: A.daysUntil(ev.fecha, now) })).filter((e) => e.dias >= 0).sort((a, b) => a.dias - b.dias)[0] || null;

  const cacheKey = [portfolio.corretajeEur.toFixed(2), portfolio.accionesEur.toFixed(2), state.historyVersion].join('|');
  if (!state._riskCache || state._riskCache.key !== cacheKey) {
    const histForRisk = { stocks: state.history.stocks, btcCloses: state.history.btcCloses };
    const risk = R.portfolioRisk(portfolio, histForRisk);
    const wmap = Object.fromEntries(portfolio.positions.map((p) => [p.ticker, p.pesoAccionesPct]));
    const rets = R.portfolioReturnsFromSeries(state.history.stocks, wmap, TICKERS);
    const varHist = R.historicalVaR95(rets);
    const varParam = R.parametricVaR95(portfolio.corretajeEur, risk.corretajeVolPct, 1.645);
    const mc = R.monteCarlo({
      startValue: portfolio.corretajeEur, annualVolPct: risk.corretajeVolPct, years: 1,
      paths: 10000, steps: 252, seed: 42, targetValue: portfolio.costeTotal,
    });
    const scores = R.scorecard(portfolio, histForRisk);
    const ddMilestones = R.maxDrawdown(HIST_MILESTONES.map((h) => h.value));
    state._riskCache = { key: cacheKey, risk, varHist, varParam, mc, scores, ddMilestones };
  }
  const rc = state._riskCache;
  const model = {
    now, state, portfolio, refPortfolio,
    alerts: state.alerts, alertLog: state.alertLog, tickerStates: state.tickerStates, global: state.global,
    earnings, nextEvent, thesis: state.thesis,
    recovery: A.recoveryPlan(portfolio),
    scenarios: A.scenarioMatrix(portfolio, state.basis),
    stress: A.stressTests(portfolio),
    fees: A.feeTable(),
    pala, dca: A.dcaPlan(portfolio, now),
    fxDec: A.fxDecomposition(portfolio),
    audit: A.auditChecks(refPortfolio, refPortfolio),
    history: state.history, snapshots: state.snapshots,
    risk: rc.risk, varHist: rc.varHist, varParam: rc.varParam, mc: rc.mc, scores: rc.scores, ddMilestones: rc.ddMilestones,
  };
  state.model = model;
  return model;
}

// ── Exportación JSON de auditoría (sin secretos) ──
function buildStateExport(model = state.model) {
  const m = model || buildModel();
  const p = m.portfolio;
  const nowIso = new Date().toISOString();
  return {
    app: 'NEXUS ENGINE v5.0', exportedAt: nowIso,
    estado: state.status, sesion: state.settings.demoMode ? 'DEMO' : state.status,
    eur_usd: { ref: FX.ref, actual: A.round(p.fx, 4), variacion_pct: A.round((p.fx / FX.ref - 1) * 100) },
    btc: {
      ref_ancla_eur: BTC.refAnchorEur, actual_eur: A.round(p.btc.priceEur), valor_app_eur: A.round(p.btc.valueEur),
      neto_venta_eur: A.round(p.btc.netSaleEur), break_even_neto_eur: BTC.breakEvenNetEur,
      pnl_neto_real_eur: A.round(p.btc.pnlNetEur), pnl_neto_real_pct: A.round(p.btc.pnlNetPct),
    },
    cartera: {
      corretaje_eur: A.round(p.corretajeEur), acciones_eur: A.round(p.accionesEur), efectivo_eur: A.round(p.efectivo),
      cripto_eur: A.round(p.btc.valueEur), coste_est_acciones_eur: ACCOUNT.costeAcciones,
      pnl_total_eur: A.round(p.pnlTotalEur), pnl_pct: A.round(p.pnlCorretajePct),
      break_even_pct: A.round(p.breakEvenPct), objetivo_20_real_pct: A.round(p.objetivo20RealPct),
      semis_eur: A.round(p.semisEur), memoria_eur: A.round(p.memoriaEur),
      hhi_acciones: A.round(p.hhiAcciones, 1), hhi_sectorial: A.round(p.hhiSector, 1),
      fondo_pala_eur: PALA.reservado, fondo_pala_intocable: true, gta_vi_excluido: true,
      pendientes_eur: PENDING.total, inversion_total_sin_pala_eur: A.round(p.inversionTotalEur),
    },
    posiciones: p.positions.map((x) => ({
      ticker: x.ticker, precio_usd: A.round(x.priceUsd), ref_usd: x.refUsd, valor_eur: A.round(x.currentEur), ref_eur: x.refEur,
      variacion_usd_pct: A.round(x.varUsdPct), variacion_eur_pct: A.round(x.varEurPct), pnl_pct: A.round(x.pnlPct), pnl_eur: A.round(x.pnlEur),
      umbral_10_usd: x.u10Usd, umbral_15_usd: x.u15Usd, umbral_20_usd: x.u20Usd,
      fuente: state.sources[x.ticker], estado: m.tickerStates[x.ticker]?.label, accion: m.tickerStates[x.ticker]?.accion,
    })),
    alertas: m.alerts.filter((a) => a.severidad >= 1).map((a) => ({
      timestamp: a.timestamp, ticker: a.ticker, nivel: a.nivel,
      precio_actual_eur: a.precio_actual_eur, precio_actual_usd: a.precio_actual_usd,
      referencia_eur: a.referencia_eur, caida_vs_ref_pct: a.caida_vs_ref_pct, caida_vs_coste_pct: a.caida_vs_coste_pct,
      efectivo_disponible_eur: a.efectivo_disponible_eur, comision_ida_vuelta_eur: a.comision_ida_vuelta_eur,
      recomendacion: a.recomendacion, motivo: a.motivo, accion: a.accion,
      condicion_ruptura_tesis_activa: a.condicion_ruptura_tesis_activa, efecto_divisa: a.efecto_divisa,
    })),
    tesis: state.thesis,
    auditoria: { checks_ok: m.audit.filter((c) => c.ok).length, checks_total: m.audit.length },
    settings: sanitizeSettings(state.settings),
    snapshots_count: state.snapshots.length, alert_log_count: state.alertLog.length,
  };
}

// ── Notificaciones / Telegram ──
function dispatchNotifications(fresh) {
  const maxToasts = Math.min(fresh.length, 3);
  for (let i = 0; i < maxToasts; i++) {
    const a = fresh[i];
    const tipo = a.severidad >= 3 ? 'err' : a.severidad === 2 ? 'warn' : 'info';
    showToast(AL.formatAlertLine(a), tipo, 6500);
  }
  for (const a of fresh) {
    if (state.settings.notifications && typeof Notification !== 'undefined' && Notification.permission === 'granted' && a.severidad >= 1) {
      try {
        new Notification(`${a.ticker} · ${a.nivel}`, { body: AL.formatAlertFull(a).slice(0, 260), tag: `${a.ticker}-${a.nivel}`, icon: 'icons/icon-192.png' });
      } catch (_) { /* ignorar */ }
    }
    if (state.settings.telegramEnabled && state.settings.telegramToken && state.settings.telegramChatId && !state.settings.demoMode && a.severidad >= 1) {
      AL.sendTelegram(AL.formatAlertFull(a), state.settings).catch(() => {});
    }
  }
}

// ── Recalcular todo (sin pedir red) ──
function recompute({ now = new Date(), saveSnapshot = false } = {}) {
  const portfolio = A.computePortfolio({ prices: state.prices, fx: state.fx, btcEur: state.btcEur });
  state.portfolio = portfolio;
  state.earnings = A.earningsStatus(EARNINGS, now);
  const earnTickers = new Set(state.earnings.filter((e) => e.ventana === 'T-2 ACTIVO' || e.ventana === 'T+1 ACTIVO').map((e) => e.ticker));
  const alerts = AL.evaluateAlerts({ portfolio, now, thesisFlags: state.thesis, earnings: EARNINGS, events: EVENTS });
  const fresh = AL.applyDedupe(alerts, state.alertLog, now);
  state.alerts = alerts;
  state.global = AL.globalStatus(alerts);
  state.tickerStates = AL.buildTickerStates(portfolio, alerts, { cash: portfolio.efectivo, earnTickers, thesisFlags: state.thesis });
  if (fresh.length) {
    state.alertLog = state.store.appendAlerts(fresh);
    dispatchNotifications(fresh);
  } else {
    state.alertLog = state.store.getAlertLog();
  }
  if (saveSnapshot) addSnapshot(portfolio, now);
  renderAll();
}

// ── Refresco (LIVE / REF / DEMO) ──
function setLoading(flag) {
  state.loading = flag;
  const btn = $('btnRefresh');
  if (btn) { btn.disabled = flag; btn.textContent = flag ? 'Actualizando…' : '↻ Refrescar'; }
}

async function refresh({ manual = false } = {}) {
  if (state.loading) return;
  setLoading(true);
  try {
    const now = new Date();
    if (state.settings.demoMode) {
      const next = A.demoRandomWalk({ prices: state.prices, fx: state.fx, btcEur: state.btcEur });
      state.prices = { ...next.prices }; state.fx = next.fx; state.btcEur = next.btcEur;
      state.sources = Object.fromEntries(allKeys.map((k) => [k, 'DEMO']));
      state.status = 'DEMO'; state.errors = []; state.fetchedAt = now.toISOString(); state.fromCache = false;
      recompute({ now, saveSnapshot: true });
      if (manual) showToast('Modo DEMO: simulación ±1,5 % actualizada.', 'info');
    } else {
      try {
        const res = await state.api.fetchQuotes(state.settings);
        state.prices = { ...res.prices }; state.fx = res.fx; state.btcEur = res.btcEur; state.btcUsd = res.btcUsd ?? null;
        state.sources = { FX: res.fxSource, BTC: res.btcSource, ...res.sources };
        state.status = res.status; state.liveCount = res.liveCount; state.totalSources = res.totalSources;
        state.errors = res.errors || []; state.fetchedAt = res.fetchedAt || now.toISOString(); state.fromCache = Boolean(res.fromCache);
      } catch (err) {
        state.prices = refPrices(); state.fx = FX.ref; state.btcEur = BTC.refLiveEur; state.btcUsd = null;
        state.sources = Object.fromEntries(allKeys.map((k) => [k, 'REF']));
        state.status = 'REF'; state.liveCount = 0; state.fetchedAt = now.toISOString();
        state.errors = [`Fallo general de actualización: ${err?.message || 'error'}. Se usan precios de referencia auditados.`];
      }
      recompute({ now, saveSnapshot: true });
      if (manual) {
        const tipo = state.status === 'LIVE' ? 'ok' : 'warn';
        showToast(state.status === 'LIVE' ? 'Datos en vivo actualizados.' : (state.liveCount > 0 ? `Actualizado parcialmente (${state.liveCount}/${state.totalSources} fuentes en vivo).` : 'Actualizado en modo REF: revisa los avisos de datos.'), tipo);
      }
    }
  } catch (err) {
    state.errors = [`Error inesperado: ${err?.message || 'desconocido'}`];
    showToast('Error inesperado al actualizar. La app sigue operativa con los últimos datos.', 'err');
    try { renderAll(); } catch (_) { /* noop */ }
  } finally {
    setLoading(false);
    state.nextRefreshAt = Date.now() + (state.settings.refreshSeconds || 60) * 1000;
  }
}

// ── Histórico de mercado (FX y BTC, CORS-friendly) ──
async function loadMarketHistory() {
  const [fxRes, btcRes] = await Promise.allSettled([state.api.fetchFxHistory(30, state.settings), state.api.fetchBtcHistory(30, state.settings)]);
  if (fxRes.status === 'fulfilled') { state.history.fxPoints = fxRes.value.points || []; state.history.fxError = null; }
  else { state.history.fxError = fxRes.reason?.message || 'error'; }
  if (btcRes.status === 'fulfilled') {
    state.history.btcPoints = btcRes.value.points || [];
    state.history.btcCloses = state.history.btcPoints.map((p) => p.value).filter((v) => v > 0);
    state.history.btcError = null;
  } else { state.history.btcError = btcRes.reason?.message || 'error'; }
  state.historyVersion += 1;
  if (state.model) renderAll();
}

async function loadStockHistory() {
  if (state.historyLoading) return;
  state.historyLoading = true;
  const btn = $('btnLoadHistory');
  if (btn) { btn.disabled = true; btn.textContent = 'Cargando histórico…'; }
  const note = $('historyNote');
  try {
    const res = await state.api.loadStockHistory(state.settings, (p) => {
      const n = $('historyNote');
      if (n) n.textContent = `Cargando histórico: ${p.symbol} ${p.ok ? `✓ ${p.points} sesiones (${p.source})` : `✗ ${p.error}`}`;
    });
    if (res.ok) {
      state.history.stocks = { ...state.history.stocks, ...res.stocks };
      if (res.spy) state.history.spy = res.spy;
      state.history.source = Object.values(res.stocks)[0]?.source || res.spy?.source || 'histórico';
      state.history.loadedAt = new Date().toISOString();
    }
    state.history.errors = res.errors || [];
    state.historyVersion += 1;
    state._riskCache = null;
    showToast(res.ok ? `Histórico cargado: ${Object.keys(res.stocks).length}/8 acciones${res.spy ? ' + SPY' : ''}.` : (res.errors[0] || 'No se pudo cargar el histórico.'), res.ok ? 'ok' : 'warn', 6000);
  } catch (err) {
    state.history.errors = [err?.message || 'error'];
    showToast(`Error al cargar histórico: ${err?.message || 'error'}`, 'err');
  } finally {
    state.historyLoading = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Cargar histórico'; }
    renderAll();
  }
}

// ── Modo DEMO ──
function setDemoMode(on) {
  state.settings = state.store.saveSettings({ demoMode: Boolean(on) });
  if (state.settings.demoMode) {
    state.sources = Object.fromEntries(allKeys.map((k) => [k, 'DEMO']));
    state.status = 'DEMO'; state.errors = []; state.fetchedAt = new Date().toISOString(); state.liveCount = 0; state.fromCache = false;
    recompute({ now: new Date(), saveSnapshot: true });
    state.nextRefreshAt = Date.now() + (state.settings.refreshSeconds || 60) * 1000;
    showToast('Modo DEMO activado: simulación ±1,5 %. Usa "Simular caída" para probar las alertas.', 'info', 6000);
  } else {
    showToast('Modo DEMO desactivado: volviendo a datos reales / referencia.', 'info');
    refresh({ manual: false });
  }
}

function applyDemoCrash() {
  const target = $('demoAsset')?.value || 'MU';
  const dropRaw = Number($('demoDrop')?.value);
  const dropPct = Number.isFinite(dropRaw) ? dropRaw : -25;
  if (!state.settings.demoMode) {
    state.settings = state.store.saveSettings({ demoMode: true });
  }
  const next = A.applyDemoShock({ prices: state.prices, fx: state.fx, btcEur: state.btcEur }, target, dropPct);
  state.prices = next.prices; state.fx = next.fx; state.btcEur = next.btcEur;
  state.sources = Object.fromEntries(allKeys.map((k) => [k, 'DEMO']));
  state.status = 'DEMO'; state.errors = []; state.fetchedAt = new Date().toISOString(); state.liveCount = 0; state.fromCache = false;
  recompute({ now: new Date(), saveSnapshot: true });
  state.nextRefreshAt = Date.now() + (state.settings.refreshSeconds || 60) * 1000;
  showToast(`DEMO: caída de ${A.fmtPct(dropPct)} aplicada a ${target} desde la referencia auditada.`, 'warn', 6000);
}

function resetDemo() {
  state.prices = refPrices(); state.fx = FX.ref; state.btcEur = BTC.refLiveEur; state.btcUsd = null;
  state.sources = Object.fromEntries(allKeys.map((k) => [k, state.settings.demoMode ? 'DEMO' : 'REF']));
  state.status = state.settings.demoMode ? 'DEMO' : 'REF';
  state.errors = []; state.fetchedAt = new Date().toISOString(); state.liveCount = 0; state.fromCache = false;
  recompute({ now: new Date(), saveSnapshot: true });
  state.nextRefreshAt = Date.now() + (state.settings.refreshSeconds || 60) * 1000;
  showToast('Restablecido a los precios de referencia auditados.', 'info');
}

// ── Ajustes ──
function saveSettingsFromForm(ev) {
  if (ev) ev.preventDefault();
  const val = (id) => ($(id)?.value || '').trim();
  const patch = {
    finnhubKey: val('setFinnhub'), twelveDataKey: val('setTwelve'), proxyUrl: val('setProxy'),
    telegramToken: val('setTelegramToken'), telegramChatId: val('setTelegramChatId'),
    telegramEnabled: Boolean($('setTelegramEnabled')?.checked), autoRefresh: Boolean($('setAutoRefresh')?.checked),
  };
  state.settings = state.store.saveSettings(patch);
  state._riskCache = null;
  const saved = $('settingsSaved');
  if (saved) saved.textContent = `Ajustes guardados en localStorage (${new Date().toLocaleTimeString('es-ES')}). Las claves no se muestran en exportaciones ni en el JSON de auditoría.`;
  showToast('Ajustes guardados. Actualizando datos…', 'ok');
  if (state.settings.demoMode) { recompute({ now: new Date(), saveSnapshot: false }); } else { refresh({ manual: false }); }
}

// ── Notificaciones / Telegram ──
async function requestNotifications() {
  if (typeof Notification === 'undefined') { showToast('Este navegador no soporta notificaciones.', 'warn'); return; }
  try {
    const perm = await Notification.requestPermission();
    state.settings = state.store.saveSettings({ notifications: perm === 'granted' });
    V.renderNotifyState(state.settings);
    showToast(perm === 'granted' ? 'Notificaciones del navegador activadas.' : 'Permiso de notificaciones no concedido.', perm === 'granted' ? 'ok' : 'warn');
  } catch (err) {
    showToast(`No se pudo pedir permiso: ${err?.message || 'error'}`, 'err');
  }
}

function testNotification() {
  if (typeof Notification === 'undefined') { showToast('Notification API no soportada.', 'warn'); return; }
  if (Notification.permission !== 'granted') { showToast('Primero pulsa "Activar notificaciones".', 'warn'); return; }
  try {
    new Notification('NEXUS ENGINE v5.0 · Prueba', { body: 'Notificación de prueba: el motor de alertas puede avisarte.', icon: 'icons/icon-192.png', tag: 'nexus-test' });
    showToast('Notificación de prueba enviada.', 'ok');
  } catch (err) { showToast(`No se pudo mostrar: ${err?.message || 'error'}`, 'err'); }
}

async function testTelegram() {
  const res = await AL.sendTelegram('NEXUS ENGINE v5.0 — mensaje de prueba. Motor de alertas conectado.', state.settings);
  showToast(res.ok ? 'Mensaje de prueba enviado a Telegram.' : `Telegram: ${res.error}`, res.ok ? 'ok' : 'warn');
}

// ── Exportaciones ──
function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function exportCsv() {
  const csv = state.store.buildCsv(state.snapshots);
  download(`nexus_snapshots_${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
  showToast(`CSV exportado (${state.snapshots.length} snapshots).`, 'ok');
}

function exportJson() {
  const data = state.store.exportAll({ estado_actual: buildStateExport(), alertas_vigentes: state.alerts });
  download(`nexus_engine_v5_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json');
  showToast('JSON exportado (sin claves secretas).', 'ok');
}

async function copyJson() {
  const ta = $('stateJson');
  if (!ta) return;
  try {
    await navigator.clipboard.writeText(ta.value);
    showToast('JSON de auditoría copiado al portapapeles.', 'ok');
  } catch (_) {
    ta.select();
    showToast('Selecciona y copia el texto manualmente (Ctrl+C).', 'info');
  }
}

function printReport() {
  if (state.charts) state.charts.setTheme('print');
  window.print();
}

// ── Render ──
function updateChartNotes(model) {
  const h = state.history;
  const snapNote = $('snapNote');
  if (snapNote) snapNote.textContent = `${state.snapshots.length} snapshots en localStorage (máx. 500). Cada refresco guarda uno. El primero es la base auditada (REF).`;
  const fxChartNote = $('fxChartNote');
  if (fxChartNote) fxChartNote.textContent = h.fxPoints?.length
    ? `Histórico de ${h.fxPoints.length} días · Frankfurter (BCE). Línea discontinua = referencia 1,0678.`
    : 'DATO NO DISPONIBLE: no se pudo cargar el histórico de EUR/USD; se muestra el valor actual frente a la referencia 1,0678.';
  const btcNote = $('btcNote');
  if (btcNote) btcNote.textContent = h.btcPoints?.length
    ? `Histórico de ${h.btcPoints.length} días en EUR · CoinGecko. Línea discontinua = ancla de alerta 44.064 €.`
    : 'DATO NO DISPONIBLE: no se pudo cargar el histórico de BTC; se muestra el precio actual frente al ancla 44.064 €.';
  const radarNote = $('radarNote');
  if (radarNote) radarNote.textContent = `Riesgo = volatilidad anual (%) usada como proxy 0-100 (${model.risk.volSource}). Convicción fundamental: auditoría (CONFIRMADO).`;
  const palaNote = $('palaNote');
  if (palaNote) palaNote.textContent = `Proyección: ${A.fmtEur(PALA.reservado)} + ${A.fmtEur(PALA.semanal)}/semana hasta 98 € (ETA ${A.fmtDateOnly(model.pala.eta)}). Fondo INTOCABLE: no cuenta como liquidez de inversión.`;
}

function renderAll() {
  const model = buildModel();
  V.renderHeader(state);
  V.renderErrorBanner(state);
  V.renderGlobalBar(model);
  V.renderKpis(model);
  V.renderPositions(model);
  V.renderAlertsPanel(model);
  V.renderNotifyState(state.settings);
  V.renderCalendar(model);
  V.renderThesis(model);
  VA.renderRecovery(model);
  VA.renderAudit(model);
  VA.renderScenarios(model);
  VA.renderStress(model);
  VA.renderFx(model);
  VA.renderDca(model);
  VA.renderFees(model);
  VA.renderCustomFee();
  VA.renderPala(model);
  VR.renderRisk(model);
  VR.renderScorecard(model);
  VR.renderPortfolioScore(model);
  updateChartNotes(model);
  const demoChk = $('demoMode');
  if (demoChk) demoChk.checked = Boolean(state.settings.demoMode);
  const bCur = $('btnBasisCurrent'); const bCost = $('btnBasisCost');
  if (bCur) bCur.classList.toggle('active', state.basis === 'current');
  if (bCost) bCost.classList.toggle('active', state.basis === 'cost');
  const ta = $('stateJson');
  if (ta) ta.value = JSON.stringify(buildStateExport(model), null, 2);
  if (state.charts) state.charts.render(model);
}

// ── Eventos ──
function wireEvents() {
  $('btnRefresh')?.addEventListener('click', () => refresh({ manual: true }));
  $('btnPrint')?.addEventListener('click', printReport);
  $('btnExportCsv')?.addEventListener('click', exportCsv);
  $('btnExportJson')?.addEventListener('click', exportJson);
  $('btnCopyJson')?.addEventListener('click', copyJson);
  $('demoMode')?.addEventListener('change', (e) => setDemoMode(e.target.checked));
  $('btnDemoCrash')?.addEventListener('click', applyDemoCrash);
  $('btnDemoReset')?.addEventListener('click', resetDemo);
  $('settingsForm')?.addEventListener('submit', saveSettingsFromForm);
  $('btnClearCache')?.addEventListener('click', () => {
    state.store.cacheClear();
    state._riskCache = null;
    showToast('Caché local borrada. Se volverán a pedir datos.', 'info');
    if (state.settings.demoMode) recompute({ now: new Date(), saveSnapshot: false }); else refresh({ manual: true });
  });
  $('btnBasisCurrent')?.addEventListener('click', () => { state.basis = 'current'; renderAll(); });
  $('btnBasisCost')?.addEventListener('click', () => { state.basis = 'cost'; renderAll(); });
  $('btnNotify')?.addEventListener('click', requestNotifications);
  $('btnTestNotify')?.addEventListener('click', testNotification);
  $('btnTestTelegram')?.addEventListener('click', testTelegram);
  $('btnClearLog')?.addEventListener('click', () => {
    state.store.clearAlertLog(); state.alertLog = [];
    renderAll();
    showToast('Registro de alertas vaciado (el dedupe de 4 h se reinicia).', 'info');
  });
  $('btnLoadHistory')?.addEventListener('click', loadStockHistory);
  $('btnResetThesis')?.addEventListener('click', () => {
    state.thesis = normalizeThesis({});
    state.store.saveThesis(state.thesis);
    recompute({ now: new Date(), saveSnapshot: false });
    showToast('Disparadores de tesis desmarcados.', 'info');
  });
  $('thesisBody')?.addEventListener('change', (e) => {
    const cb = e.target.closest('input[data-thesis]');
    if (!cb) return;
    const ticker = cb.dataset.thesis;
    const idx = Number(cb.dataset.idx);
    if (!Array.isArray(state.thesis[ticker])) state.thesis[ticker] = (THESIS_TRIGGERS[ticker] || []).map(() => false);
    state.thesis[ticker][idx] = cb.checked;
    state.store.saveThesis(state.thesis);
    recompute({ now: new Date(), saveSnapshot: false });
    if (cb.checked) showToast(`Disparador de tesis marcado en ${ticker}: estado REEVALUAR TESIS.`, 'err', 5500);
  });
  $('feeAmount')?.addEventListener('input', VA.renderCustomFee);
  $('feeType')?.addEventListener('change', VA.renderCustomFee);
  window.addEventListener('beforeprint', () => { if (state.charts) state.charts.setTheme('print'); });
  window.addEventListener('afterprint', () => { if (state.charts) state.charts.setTheme('dark'); });
  window.addEventListener('online', () => showToast('Conexión restaurada.', 'ok'));
  window.addEventListener('offline', () => showToast('Sin conexión: se usan los últimos datos disponibles o la referencia auditada.', 'warn', 6000));
}

function startCountdown() {
  if (state.countdownTimer) clearInterval(state.countdownTimer);
  state.countdownTimer = setInterval(() => {
    const el = $('refreshCountdown');
    if (!state.settings.autoRefresh) { if (el) el.textContent = 'Auto-refresh desactivado'; return; }
    if (state.loading) { if (el) el.textContent = 'Actualizando…'; return; }
    const secs = Math.max(0, Math.ceil((state.nextRefreshAt - Date.now()) / 1000));
    if (el) el.textContent = `Auto-refresh en ${secs} s`;
    if (Date.now() >= state.nextRefreshAt && !state.loading) refresh({ manual: false });
  }, 1000);
}

// ── Arranque ──
async function init() {
  state.store = createStore();
  state.api = createApi(state.store);
  state.charts = createCharts();
  state.settings = state.store.getSettings();
  state.thesis = normalizeThesis(state.store.getThesis());
  state.alertLog = state.store.getAlertLog();
  state.snapshots = state.store.getSnapshots();

  // Semilla: snapshot de la base auditada (REF) si no hay ninguno
  if (!state.snapshots.length) {
    const refPf = A.computePortfolio({ prices: refPrices(), fx: FX.ref, btcEur: BTC.refLiveEur });
    const seed = snapshotFrom(refPf, new Date(META.baseTimestamp), 'REF');
    state.store.addSnapshot(seed, { minIntervalMs: 0 });
    state.snapshots = state.store.getSnapshots();
  }

  const sel = $('demoAsset');
  if (sel) sel.innerHTML = DEMO_TARGETS.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
  V.renderSettingsForm(state);
  V.renderSources();
  wireEvents();

  // Primera evaluación con el estado de referencia auditado
  state.portfolio = A.computePortfolio({ prices: refPrices(), fx: FX.ref, btcEur: BTC.refLiveEur });
  recompute({ now: new Date(), saveSnapshot: false });
  initPwa();

  loadMarketHistory();
  await refresh({ manual: false });
  state.nextRefreshAt = Date.now() + (state.settings.refreshSeconds || 60) * 1000;
  startCountdown();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
}

// Handle de depuración / pruebas manuales
if (typeof window !== 'undefined') {
  window.NEXUS_APP = {
    state, refresh, recompute, setDemoMode, applyDemoCrash, resetDemo, buildModel, buildStateExport,
    exportJson, exportCsv, loadStockHistory, loadMarketHistory, showToast,
  };
}
