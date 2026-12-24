// NEXUS ENGINE v5.0 — Motor de alertas (ancladas a referencia, liquidez, dedupe 4 h, FX, tesis, agregados)
import {
  BTC, FX, FEES, RULES, META, PALA, THESIS_TRIGGERS, EARNINGS, EVENTS,
  REF_SEMIS_EUR, SEMIS_U10_EUR, SEMIS_U20_EUR, REF_MEMORIA_EUR, MEMORIA_U20_EUR, MEMORIA_U30_EUR,
} from './data.js';
import { round, fmtEur, fmtUsd, fmtPct, fmtNum, earningsStatus, daysUntil, fmtDateOnly } from './analytics.js';

export const RANK = Object.freeze({ '-10': 1, '-15': 2, '-20': 3 });
export const SEVERITY = Object.freeze({ info: 0, warn: 1, prev: 2, crit: 3, thesis: 4 });

// Umbrales anclados a referencia: u10 = ref × 0,90; u15 = ref × 0,85; u20 = ref × 0,80.
// Se compara la caída porcentual con una tolerancia de 0,01 pp para que los umbrales
// redondeados a céntimos que se muestran en la tabla coincidan con el disparo.
const THRESH_PP = 0.01;
const PRICE_LEVELS = [['-20', 20], ['-15', 15], ['-10', 10]];
function levelByDrop(dropPct, levels) {
  for (const [lvl, need] of levels) if (dropPct >= need - THRESH_PP) return lvl;
  return null;
}

const shortLine = (a) => {
  if (a.activo_tipo === 'fx') {
    return `[FREEBUFF][${a.nivel}][FX] EUR/USD ${fmtNum(a.fx_actual, 4)} (${fmtPct(a.fx_var_pct)} vs 1,0678). Liquidez: ${fmtEur(a.efectivo_disponible_eur)}. Acción: ${a.accion}. Motivo: ${a.motivo}`;
  }
  const precioTxt = a.activo_tipo === 'cripto' || a.activo_tipo === 'agregado'
    ? fmtEur(a.precio_actual_eur)
    : `${fmtEur(a.precio_actual_eur)} / ${fmtUsd(a.precio_actual_usd)}`;
  return `[FREEBUFF][${a.nivel}][${a.ticker}] Precio actual ${precioTxt} (${fmtPct(-a.caida_vs_ref_pct)} vs ref). Liquidez: ${fmtEur(a.efectivo_disponible_eur)}. Acción: ${a.accion}. Motivo: ${a.motivo}`;
};

export function formatAlertLine(alert) {
  const m = shortLine(alert);
  return m.replace(/\. Motivo: .*$/, ''); // línea corta para notificación
}

export function formatAlertFull(alert) {
  return shortLine(alert);
}

// ── Evaluación completa: devuelve todas las alertas vigentes (sin dedupe) ──
export function evaluateAlerts({
  portfolio, now = new Date(), thesisFlags = {}, earnings = EARNINGS, events = EVENTS, effectiveCash = null,
} = {}) {
  const ts = now.toISOString();
  const cash = (effectiveCash === null || effectiveCash === undefined) ? portfolio.efectivo : effectiveCash;
  const fx = portfolio.fx;
  const fxVarPct = (fx / FX.ref - 1) * 100;
  const out = [];
  const earn = earningsStatus(earnings, now);
  const winSet = new Set(earn.filter((e) => e.ventana === 'T-2 ACTIVO' || e.ventana === 'T+1 ACTIVO').map((e) => e.ticker));
  const base = { timestamp: ts, efectivo_disponible_eur: round(cash, 2), fuente_anclaje: META.baseTimestamp };
  const activeTriggers = (ticker) => (THESIS_TRIGGERS[ticker] || []).filter((_, i) => Boolean(thesisFlags?.[ticker]?.[i]));
  const thesisActive = (ticker) => activeTriggers(ticker).length > 0;

  // ── Acciones ──
  for (const p of portfolio.positions) {
    const inWin = winSet.has(p.ticker);
    const usdDrop = (1 - p.priceUsd / p.refUsd) * 100;
    const eurDrop = (1 - p.currentEur / p.refEur) * 100;
    const drop = Math.max(usdDrop, eurDrop);
    const caidaPct = Math.max(0, drop);
    const nivelUsd = levelByDrop(usdDrop, PRICE_LEVELS);
    const nivelEur = levelByDrop(eurDrop, PRICE_LEVELS);
    const nivel = [nivelUsd, nivelEur].filter(Boolean).sort((a, b) => RANK[b] - RANK[a])[0] || null;
    const efectoDivisa = fxVarPct >= RULES.fxEffectThresholdPct && drop > 0 && usdDrop < eurDrop - 0.005;

    if (thesisActive(p.ticker)) {
      const trg = activeTriggers(p.ticker);
      out.push({
        ...base, id: `${p.ticker}|TESIS`, ticker: p.ticker, nivel: 'TESIS', activo_tipo: 'accion',
        severidad: SEVERITY.thesis, rank: 'crit', estado: 'REEVALUAR TESIS',
        precio_actual_eur: round(p.currentEur), precio_actual_usd: round(p.priceUsd),
        referencia_eur: p.refEur, referencia_usd: p.refUsd,
        caida_vs_ref_pct: round(caidaPct), variacion_usd_vs_ref_pct: round(p.varUsdPct), variacion_eur_vs_ref_pct: round(p.varEurPct),
        caida_vs_coste_pct: round(p.pnlPct), comision_ida_vuelta_eur: FEES.stockRT,
        recomendacion: 'REEVALUAR_TESIS', accion: 'REEVALUAR TESIS — no promediar hasta revisión',
        motivo: `Disparador de tesis marcado: ${trg.join('; ')}. Revisar la tesis antes de cualquier compra.`,
        condicion_ruptura_tesis_activa: true, efecto_divisa: false, fx_var_pct: round(fxVarPct),
      });
    }

    if (!nivel) continue;
    const sev = RANK[nivel];
    let recomendacion;
    let accion;
    let motivo;
    let estado;
    if (nivel === '-20') {
      estado = 'CRÍTICA -20 %';
      if (inWin) {
        recomendacion = 'VIGILAR_PRE_RESULTADOS';
        accion = 'POSPONER COMPRA HASTA DESPUÉS DE RESULTADOS';
        motivo = `Caída ≥ 20 % vs referencia (${fmtPct(-caidaPct)}). Earnings en ≤ 3 días: posponer la decisión de compra.`;
      } else if (cash >= RULES.minCashStock) {
        recomendacion = 'COMPRAR';
        accion = `EVALUAR COMPRA ESCALONADA / DCA · comisión ${fmtEur(FEES.stockRT)} RT (${fmtPct((FEES.stockRT / 50) * 100, false)} sobre tramo de 50 €)`;
        motivo = `Tesis intacta (sin disparadores activos). Liquidez ${fmtEur(cash)} ≥ 50,00 €. Caída ≥ 20 % vs referencia: entrar por tramos, no de una vez.`;
      } else {
        recomendacion = 'NO_COMPRAR_POR_LIQUIDEZ';
        accion = 'MANTENER / NO COMPRAR POR LIQUIDEZ INSUFICIENTE';
        motivo = `Caída ≥ 20 % vs referencia (${fmtPct(-caidaPct)}). Tesis sin ruptura, pero efectivo ${fmtEur(cash)} < 50,00 € (faltan ${fmtEur(RULES.minCashStock - cash)}). Fondo Pala Pádel (12,44 €) intocable. No vender por pánico.`;
      }
    } else if (nivel === '-15') {
      estado = 'PREVENTIVA -15 %';
      recomendacion = 'MANTENER';
      accion = `AVISO PREVENTIVO — MANTENER${cash < RULES.minCashStock ? ' / NO COMPRAR POR LIQUIDEZ' : ' (no comprar aún)'}`;
      motivo = inWin
        ? `Alerta preventiva −15 % vs referencia en ventana de resultados (T-2/T+1): posponer decisión y priorizar el resumen post-earnings.`
        : `Alerta preventiva −15 % vs referencia (${fmtPct(-caidaPct)}). Revisar liquidez, noticias relevantes y earnings próximos; no se recomienda compra todavía.`;
    } else {
      estado = 'AVISO -10 %';
      recomendacion = 'MANTENER';
      accion = `AVISO PREVENTIVO — MANTENER${cash < RULES.minCashStock ? ' / NO COMPRAR POR LIQUIDEZ' : ' (no comprar aún)'}`;
      motivo = `Caída ≥ 10 % vs referencia (${fmtPct(-caidaPct)}). Aviso preventivo: comprobar liquidez${cash < RULES.minCashStock ? ' (insuficiente)' : ''}, noticias relevantes y earnings próximos.`;
    }
    if (efectoDivisa) {
      motivo += ` EFECTO DIVISA: EUR/USD ${fmtNum(fx, 4)} (${fmtPct(fxVarPct)} vs 1,0678); caída en USD ${fmtPct(-usdDrop)} menor que en EUR ${fmtPct(-eurDrop)}.`;
    }
    if (inWin && nivel !== '-20') motivo += ' Ventana de resultados activa: suprimir ruido intradía < 5 %.';
    out.push({
      ...base, id: `${p.ticker}|${nivel}`, ticker: p.ticker, nivel, activo_tipo: 'accion',
      severidad: sev, rank: nivel === '-20' ? 'crit' : nivel === '-15' ? 'prev' : 'warn', estado,
      precio_actual_eur: round(p.currentEur), precio_actual_usd: round(p.priceUsd),
      referencia_eur: p.refEur, referencia_usd: p.refUsd,
      caida_vs_ref_pct: round(caidaPct), variacion_usd_vs_ref_pct: round(p.varUsdPct), variacion_eur_vs_ref_pct: round(p.varEurPct),
      caida_vs_coste_pct: round(p.pnlPct), comision_ida_vuelta_eur: FEES.stockRT,
      recomendacion, accion, motivo,
      condicion_ruptura_tesis_activa: false, efecto_divisa: efectoDivisa, fx_var_pct: round(fxVarPct),
      ventana_resultados: inWin,
    });
  }

  // ── BTC (ancla 44.064 €; valor App distinto del neto real) ──
  {
    const btc = portfolio.btc;
    const drop = (1 - btc.priceEur / BTC.refAnchorEur) * 100;
    const caidaPct = Math.max(0, drop);
    const inWin = winSet.has('BTC');
    const nivel = levelByDrop(drop, PRICE_LEVELS);
    if (thesisActive('BTC')) {
      out.push({
        ...base, id: 'BTC|TESIS', ticker: 'BTC', nivel: 'TESIS', activo_tipo: 'cripto',
        severidad: SEVERITY.thesis, rank: 'crit', estado: 'REEVALUAR TESIS',
        precio_actual_eur: round(btc.priceEur), precio_actual_usd: 0, referencia_eur: BTC.refAnchorEur, referencia_usd: 0,
        caida_vs_ref_pct: round(caidaPct), caida_vs_coste_pct: round(btc.pnlNetPct),
        comision_ida_vuelta_eur: FEES.cryptoRT, recomendacion: 'REEVALUAR_TESIS',
        accion: 'REEVALUAR TESIS — no promediar; recordar break-even neto 18,49 €',
        motivo: `Disparador de tesis BTC marcado: ${activeTriggers('BTC').join('; ')}.`,
        condicion_ruptura_tesis_activa: true, efecto_divisa: false, fx_var_pct: round(fxVarPct),
      });
    }
    if (nivel) {
      const sev = RANK[nivel];
      let recomendacion;
      let accion;
      let motivo;
      let estado;
      const beTxt = 'No vender antes de 18,49 € (break-even neto real; el valor App no es beneficio neto).';
      if (nivel === '-20') {
        estado = 'CRÍTICA -20 %';
        if (cash >= RULES.minCashCrypto && !inWin) {
          recomendacion = 'COMPRAR';
          accion = `EVALUAR COMPRA ESCALONADA / DCA · comisión ${fmtEur(FEES.cryptoRT)} RT (${fmtPct((FEES.cryptoRT / 100) * 100, false)} sobre tramo de 100 €)`;
          motivo = `Tesis intacta; liquidez ${fmtEur(cash)} ≥ 100,00 €; BTC ≤ 35.251 € (−20 % vs ancla 44.064 €). ${beTxt} Comprar por tramos.`;
        } else if (inWin) {
          recomendacion = 'VIGILAR_PRE_RESULTADOS';
          accion = 'POSPONER COMPRA HASTA DESPUÉS DE RESULTADOS';
          motivo = `Caída ≥ 20 % vs ancla 44.064 €. Ventana de resultados activa. ${beTxt}`;
        } else {
          recomendacion = 'NO_COMPRAR_POR_LIQUIDEZ';
          accion = 'MANTENER / NO COMPRAR POR LIQUIDEZ INSUFICIENTE · NO VENDER';
          motivo = `Caída ≥ 20 % vs ancla 44.064 € (${fmtPct(-caidaPct)}). Efectivo ${fmtEur(cash)} < 100,00 € (faltan ${fmtEur(RULES.minCashCrypto - cash)}). ${beTxt} Fondo Pala Pádel intocable.`;
        }
      } else {
        estado = nivel === '-15' ? 'PREVENTIVA -15 %' : 'AVISO -10 %';
        recomendacion = 'MANTENER';
        accion = `MANTENER / NO VENDER · NO COMPRAR POR LIQUIDEZ${cash >= RULES.minCashCrypto ? ' (no comprar aún)' : ''}`;
        motivo = `Caída ${fmtPct(-caidaPct)} vs ancla 44.064 €. ${beTxt}${inWin ? ' Ventana de resultados activa.' : ''}`;
      }
      if (btc.priceEur < BTC.supportEur) motivo += ' Soporte de ciclo 38.191 € ($40.780) roto: confirmar salidas ETF > 1.000 M$/semana antes de evaluar tesis.';
      out.push({
        ...base, id: `BTC|${nivel}`, ticker: 'BTC', nivel, activo_tipo: 'cripto',
        severidad: sev, rank: nivel === '-20' ? 'crit' : nivel === '-15' ? 'prev' : 'warn', estado,
        precio_actual_eur: round(btc.priceEur), precio_actual_usd: 0,
        referencia_eur: BTC.refAnchorEur, referencia_usd: 0, precio_ref_app_eur: BTC.appRefEur,
        valor_app_eur: round(btc.valueEur), break_even_neto_eur: BTC.breakEvenNetEur,
        caida_vs_ref_pct: round(caidaPct), caida_vs_coste_pct: round(btc.pnlNetPct),
        comision_ida_vuelta_eur: FEES.cryptoRT, recomendacion, accion, motivo,
        condicion_ruptura_tesis_activa: false, efecto_divisa: false, fx_var_pct: round(fxVarPct),
      });
    }
  }

  // ── Agregados: Semiconductores y Memoria ──
  {
    const semis = portfolio.semisEur;
    const drop = (1 - semis / REF_SEMIS_EUR) * 100;
    const nivel = levelByDrop(drop, [['-20', 20], ['-10', 10]]);
    if (nivel) {
      out.push({
        ...base, id: `SEMIS|${nivel}`, ticker: 'SEMIS', nivel: `${nivel} AGREGADO`, activo_tipo: 'agregado',
        severidad: nivel === '-20' ? 3 : 1, rank: nivel === '-20' ? 'crit' : 'warn',
        estado: `SEMIS ${nivel} %`,
        precio_actual_eur: round(semis), precio_actual_usd: 0, referencia_eur: REF_SEMIS_EUR, referencia_usd: 0,
        caida_vs_ref_pct: round(drop), caida_vs_coste_pct: round(portfolio.semisPnlPct),
        comision_ida_vuelta_eur: FEES.stockRT, recomendacion: 'MANTENER',
        accion: cash < RULES.minCashStock ? 'MANTENER / NO COMPRAR POR LIQUIDEZ INSUFICIENTE' : 'MANTENER — revisar tesis y noticias antes de comprar',
        motivo: `Cartera semiconductores ${fmtEur(semis)} vs base ${fmtEur(REF_SEMIS_EUR)} (${fmtPct(-drop)}). Umbral ${nivel === '-20' ? '−20 % (178,11 €)' : '−10 % (200,38 €)'}. Impacto ${fmtEur(semis - REF_SEMIS_EUR)}. Vigilar MATCH Act, DRAM/HBM y earnings.`,
        condicion_ruptura_tesis_activa: false, efecto_divisa: false, fx_var_pct: round(fxVarPct),
      });
    }
  }
  {
    const mem = portfolio.memoriaEur;
    const drop = (1 - mem / REF_MEMORIA_EUR) * 100;
    const nivel = levelByDrop(drop, [['-30', 30], ['-20', 20]]);
    if (nivel) {
      out.push({
        ...base, id: `MEMORIA|${nivel}`, ticker: 'MEMORIA', nivel: `${nivel} AGREGADO`, activo_tipo: 'agregado',
        severidad: nivel === '-30' ? 3 : 2, rank: nivel === '-30' ? 'crit' : 'prev',
        estado: `MEMORIA ${nivel} %`,
        precio_actual_eur: round(mem), precio_actual_usd: 0, referencia_eur: REF_MEMORIA_EUR, referencia_usd: 0,
        caida_vs_ref_pct: round(drop), caida_vs_coste_pct: round(portfolio.memoriaPnlPct),
        comision_ida_vuelta_eur: FEES.stockRT, recomendacion: 'MANTENER',
        accion: cash < RULES.minCashStock ? 'MANTENER / NO COMPRAR POR LIQUIDEZ INSUFICIENTE' : 'MANTENER — revisar tesis y noticias antes de comprar',
        motivo: `Cartera memoria ${fmtEur(mem)} vs base ${fmtEur(REF_MEMORIA_EUR)} (${fmtPct(-drop)}). Umbral ${nivel === '-30' ? '−30 % (82,09 €)' : '−20 % (93,82 €)'}. Verificar precios spot DRAM/HBM4 y cuota Samsung vs SK Hynix.`,
        condicion_ruptura_tesis_activa: false, efecto_divisa: false, fx_var_pct: round(fxVarPct),
      });
    }
  }

  // ── FX EUR/USD ──
  {
    const nivel = fx >= FX.alert10 ? 'FX +10 %' : fx >= FX.alert5 ? 'FX +5 %' : null;
    if (nivel) {
      const impactoRef = portfolio.accionesEur * (FX.ref / fx - 1);
      const severidad = fx >= FX.alert10 ? 2 : 1;
      out.push({
        ...base, id: `FX|${nivel}`, ticker: 'FX', nivel, activo_tipo: 'fx',
        severidad, rank: severidad === 2 ? 'prev' : 'warn', estado: nivel,
        precio_actual_eur: 0, precio_actual_usd: 0, referencia_eur: 0, referencia_usd: 0,
        fx_actual: round(fx, 4), fx_ref: FX.ref, fx_var_pct: round(fxVarPct),
        caida_vs_ref_pct: 0, caida_vs_coste_pct: 0, comision_ida_vuelta_eur: 0,
        recomendacion: 'MANTENER', accion: 'MANTENER — no vender por efecto divisa',
        motivo: `EUR/USD ${fmtNum(fx, 4)} ≥ ${nivel === 'FX +10 %' ? '1,1746' : '1,1212'} (${fmtPct(fxVarPct)} vs 1,0678). Impacto estimado en cartera: ${fmtEur(impactoRef)}. Caídas en EUR por apreciación del euro se etiquetan EFECTO DIVISA.`,
        condicion_ruptura_tesis_activa: false, efecto_divisa: true, fx_var_pct: round(fxVarPct),
      });
    }
  }

  // ── Calendario: earnings T-2/T+1 ──
  for (const e of earn) {
    if (e.ventana !== 'T-2 ACTIVO' && e.ventana !== 'T+1 ACTIVO') continue;
    const pos = portfolio.byTicker[e.ticker];
    out.push({
      ...base, id: `${e.ticker}|${e.ventana === 'T-2 ACTIVO' ? 'T-2' : 'T+1'}`, ticker: e.ticker,
      nivel: e.ventana === 'T-2 ACTIVO' ? 'T-2 RESULTADOS' : 'T+1 RESULTADOS', activo_tipo: 'calendario',
      severidad: 0, rank: 'info', estado: 'VIGILAR PRE-RESULTADOS',
      precio_actual_eur: pos ? round(pos.currentEur) : 0, precio_actual_usd: pos ? round(pos.priceUsd) : 0,
      referencia_eur: pos ? pos.refEur : 0, referencia_usd: pos ? pos.refUsd : 0,
      caida_vs_ref_pct: 0, caida_vs_coste_pct: pos ? round(pos.pnlPct) : 0, comision_ida_vuelta_eur: FEES.stockRT,
      recomendacion: 'MANTENER', accion: 'VIGILAR PRE-RESULTADOS — suprimir ruido intradía < 5 %',
      motivo: `Resultados de ${e.ticker} el ${fmtDateOnly(e.fecha)} (${e.ventana}). Suprimir alertas de ruido < 5 % y priorizar el resumen post-earnings.`,
      condicion_ruptura_tesis_activa: false, efecto_divisa: false, fx_var_pct: round(fxVarPct),
    });
  }

  // ── Eventos críticos (aviso 7 días antes) ──
  for (const ev of events) {
    const dias = daysUntil(ev.fecha, now);
    if (dias < 0 || dias > RULES.eventNoticeDays) continue;
    out.push({
      ...base, id: `EVENTO|${ev.id}`, ticker: 'EVENTO', ticker_afectado: ev.tickerAfectado,
      nivel: 'EVENTO CRÍTICO', activo_tipo: 'evento', severidad: 0, rank: 'info', estado: 'VIGILANCIA DE EVENTO',
      precio_actual_eur: 0, precio_actual_usd: 0, referencia_eur: 0, referencia_usd: 0,
      caida_vs_ref_pct: 0, caida_vs_coste_pct: 0, comision_ida_vuelta_eur: 0,
      recomendacion: 'MANTENER', accion: 'VIGILAR — no comprar sin revisar impacto',
      motivo: `${ev.nombre}: ${ev.descripcion} Fecha límite ${fmtDateOnly(ev.fecha)} (${dias} días). Afecta a: ${ev.tickerAfectado}.`,
      condicion_ruptura_tesis_activa: false, efecto_divisa: false, fx_var_pct: round(fxVarPct),
    });
  }

  return out.sort((a, b) => (b.severidad - a.severidad) || a.ticker.localeCompare(b.ticker));
}

// ── Dedupe: máx. 1 alerta por activo y nivel cada 4 h, salvo caída extra > 5 % ──
export function applyDedupe(alerts, log = [], now = new Date()) {
  const newOnes = [];
  for (const a of alerts) {
    const same = [...log].reverse().find((x) => x.ticker === a.ticker && x.nivel === a.nivel);
    if (!same) { newOnes.push(a); continue; }
    const dt = now.getTime() - new Date(same.timestamp).getTime();
    if (!(dt >= 0) || dt >= RULES.maxAlertsPerAssetMs) { newOnes.push(a); continue; }
    if (a.activo_tipo === 'accion' || a.activo_tipo === 'cripto') {
      const lastTicker = [...log].reverse().find((x) => x.ticker === a.ticker);
      const prevCaida = Math.max(same.caida_vs_ref_pct || 0, lastTicker?.caida_vs_ref_pct || 0);
      if ((a.caida_vs_ref_pct || 0) >= prevCaida + RULES.extraDropPct) {
        newOnes.push({ ...a, reemision_por_caida_extra: true });
      }
    }
  }
  return newOnes;
}

export function globalStatus(alerts = []) {
  const max = alerts.reduce((m, a) => Math.max(m, a.severidad || 0), 0);
  if (max >= 3) return { level: 'ROJA', label: 'ALERTA CRÍTICA', color: '#f87171', sev: max };
  if (max === 2) return { level: 'NARANJA', label: 'ALERTA PREVENTIVA', color: '#fb923c', sev: max };
  if (max === 1) return { level: 'AMARILLA', label: 'AVISO', color: '#fbbf24', sev: max };
  return { level: 'VERDE', label: 'SIN ALERTAS', color: '#34d399', sev: 0 };
}

// ── Estado por ticker para la tabla de posiciones ──
export function buildTickerStates(portfolio, alerts, { cash = portfolio.efectivo, earnTickers = new Set(), thesisFlags = {} } = {}) {
  const map = {};
  for (const p of portfolio.positions) {
    const list = alerts.filter((a) => a.ticker === p.ticker && (a.activo_tipo === 'accion'));
    const thesis = list.find((a) => a.nivel === 'TESIS') || (Array.isArray(thesisFlags?.[p.ticker]) && thesisFlags[p.ticker].some(Boolean));
    const price = list.filter((a) => RANK[a.nivel]).sort((a, b) => RANK[b.nivel] - RANK[a.nivel])[0];
    if (thesis) {
      map[p.ticker] = {
        label: 'REEVALUAR TESIS', rank: 'crit', recomendacion: 'REEVALUAR_TESIS',
        accion: 'REEVALUAR TESIS — no promediar hasta revisión', efectoDivisa: false, nivel: 'TESIS',
      };
    } else if (price) {
      map[p.ticker] = {
        label: `${price.estado}${price.efecto_divisa ? ' · FX' : ''}${price.ventana_resultados ? ' · T-2' : ''}`,
        rank: price.rank, recomendacion: price.recomendacion, accion: price.accion,
        efectoDivisa: price.efecto_divisa, nivel: price.nivel,
      };
    } else {
      let accion = cash < RULES.minCashStock ? 'MANTENER / NO COMPRAR POR LIQUIDEZ' : 'MANTENER (Buy & Hold)';
      if (earnTickers.has(p.ticker)) accion = 'VIGILAR PRE-RESULTADOS (sin compras)';
      map[p.ticker] = { label: earnTickers.has(p.ticker) ? 'T-2 RESULTADOS' : 'SIN ALERTA', rank: 'none', recomendacion: 'MANTENER', accion, efectoDivisa: false, nivel: null };
    }
  }
  {
    const list = alerts.filter((a) => a.ticker === 'BTC');
    const thesis = list.some((a) => a.nivel === 'TESIS');
    const price = list.filter((a) => RANK[a.nivel]).sort((a, b) => RANK[b.nivel] - RANK[a.nivel])[0];
    if (thesis) {
      map.BTC = { label: 'REEVALUAR TESIS', rank: 'crit', recomendacion: 'REEVALUAR_TESIS', accion: 'REEVALUAR TESIS — no promediar', efectoDivisa: false, nivel: 'TESIS' };
    } else if (price) {
      map.BTC = {
        label: price.estado, rank: price.rank, recomendacion: price.recomendacion,
        accion: price.accion + (price.nivel === '-20' ? ' · Break-even neto 18,49 €' : ' · No vender antes de 18,49 €'),
        efectoDivisa: false, nivel: price.nivel,
      };
    } else {
      map.BTC = {
        label: 'SIN ALERTA', rank: 'none', recomendacion: 'MANTENER',
        accion: `MANTENER / NO VENDER (break-even neto 18,49 €)${cash < RULES.minCashCrypto ? ' / NO COMPRAR POR LIQUIDEZ' : ''}`,
        efectoDivisa: false, nivel: null,
      };
    }
  }
  return map;
}

// ── Telegram (opcional) ──
export async function sendTelegram(text, settings, fetchImpl) {
  const f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
  if (!f) return { ok: false, error: 'fetch no disponible' };
  const token = settings?.telegramToken;
  const chatId = settings?.telegramChatId;
  if (!token || !chatId) return { ok: false, error: 'Telegram no configurado' };
  try {
    const res = await f(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: Boolean(res.ok && data.ok), error: res.ok ? null : (data.description || `HTTP ${res.status}`) };
  } catch (err) {
    return { ok: false, error: err?.message || 'Error de red' };
  }
}

export { EARNINGS, PALA };
