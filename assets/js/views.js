// NEXUS ENGINE v5.0 — Vistas: cabecera, KPIs, posiciones, alertas, calendario, tesis, fuentes
import {
  POSITIONS, TICKERS, ACCOUNT, BTC, FX, FEES, RULES, PALA, GTA, PENDING,
  THESIS_TRIGGERS, EARNINGS, EVENTS, DATA_SOURCES, META,
} from './data.js';
import {
  fmtEur, fmtUsd, fmtPct, fmtNum, round, breakEvenPct, targetReturnPct, fmtDateOnly, palaPlan, daysUntil,
} from './analytics.js';
import { globalStatus, formatAlertFull } from './alerts.js';

const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cls = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const srcBadge = (s) => `<span class="badge b-${String(s || 'REF').toLowerCase()}">${esc(s || 'REF')}</span>`;
const rankBadge = (rank, label) => `<span class="badge b-${rank === 'crit' ? 'crit' : rank === 'prev' ? 'prev' : rank === 'warn' ? 'warn' : rank === 'info' ? 'info' : 'ok'}">${esc(label)}</span>`;

export function fmtTs(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function renderHeader(state) {
  const badge = $('statusBadge');
  if (badge) {
    badge.textContent = state.status;
    badge.className = `badge status-${state.status.toLowerCase()}`;
    badge.title = state.status === 'LIVE' ? 'Todos los datos en vivo' : state.status === 'DEMO' ? 'Simulación DEMO activa' : 'Datos de referencia auditados o parciales';
  }
  const lu = $('lastUpdate');
  if (lu) {
    const when = state.fetchedAt ? fmtTs(state.fetchedAt) : '—';
    const extra = state.status === 'LIVE' ? 'datos en vivo' : state.status === 'DEMO' ? 'simulación ±1,5 %' : `REF · ${state.liveCount ?? 0}/${state.totalSources ?? 10} fuentes en vivo`;
    lu.textContent = `Última actualización: ${when} (${extra})`;
  }
}

export function renderGlobalBar(model) {
  const el = $('globalBar');
  if (!el) return;
  const g = model.global;
  el.style.setProperty('--bar-color', g.color);
  el.dataset.level = g.level;
  const crit = model.alerts.filter((a) => a.severidad >= 3).length;
  const prev = model.alerts.filter((a) => a.severidad === 2).length;
  const warn = model.alerts.filter((a) => a.severidad === 1).length;
  const ev = model.nextEvent;
  const title = $('globalBarTitle');
  const detail = $('globalBarDetail');
  if (title) title.textContent = `${g.label} · ${g.level}`;
  if (detail) {
    const parts = [`${crit} críticas`, `${prev} preventivas`, `${warn} avisos`];
    if (ev) parts.push(`Próximo evento: ${ev.nombre} (${ev.dias} días)`);
    parts.push(`Efectivo ${fmtEur(model.portfolio.efectivo)} · sin compras por liquidez`);
    detail.textContent = parts.join(' · ');
  }
}

export function renderKpis(model) {
  const el = $('kpiGrid');
  if (!el) return;
  const p = model.portfolio;
  const btc = p.btc;
  const pala = model.pala;
  const cards = [
    { label: 'Corretaje', value: fmtEur(p.corretajeEur), sub: `PnL ${fmtPct(p.pnlCorretajePct)} · ${fmtEur(p.pnlTotalEur)}`, tone: p.pnlCorretajePct >= 0 ? 'good' : 'bad', tag: 'CORRETAJE' },
    { label: 'Acciones', value: fmtEur(p.accionesEur), sub: `Coste ${fmtEur(ACCOUNT.costeAcciones)} · PnL ${fmtPct(p.pnlAccionesPct)}`, tone: p.pnlAccionesPct >= 0 ? 'good' : 'bad', tag: '8 posiciones USD' },
    { label: 'Efectivo', value: fmtEur(p.efectivo), sub: `Faltan ${fmtEur(Math.max(0, RULES.minCashStock - p.efectivo))} p/ 50 € · ${fmtEur(Math.max(0, RULES.minCashCrypto - p.efectivo))} p/ 100 €`, tone: p.efectivo >= RULES.minCashStock ? 'good' : 'warn', tag: p.efectivo < RULES.minCashStock ? 'SIN LIQUIDEZ' : 'LIQUIDEZ OK' },
    { label: 'Cripto (App est.)', value: fmtEur(btc.valueEur), sub: `BTC ${fmtEur(btc.priceEur)} · neto venta ${fmtEur(btc.netSaleEur)} · BE neto ${fmtEur(btc.breakEvenNetEur)}`, tone: 'neutral', tag: 'ESTIMADO' },
    { label: 'Semiconductores', value: fmtEur(p.semisEur), sub: `Base 222,64 € · ${fmtPct((p.semisEur / p.semisRef - 1) * 100)} · −10 % = 200,38 €`, tone: p.semisEur >= p.semisU10 ? 'good' : p.semisEur >= p.semisU20 ? 'warn' : 'bad', tag: '5 activos' },
    { label: 'Memoria', value: fmtEur(p.memoriaEur), sub: `Base 117,27 € · ${fmtPct((p.memoriaEur / p.memoriaRef - 1) * 100)} · −20 % = 93,82 €`, tone: p.memoriaEur > p.memoriaU20 ? 'good' : p.memoriaEur > p.memoriaU30 ? 'warn' : 'bad', tag: 'MU + SKHY' },
    { label: 'EUR/USD', value: fmtNum(p.fx, 4), sub: `${fmtPct((p.fx / FX.ref - 1) * 100)} vs 1,0678 · alerta +5 % = 1,1212`, tone: p.fx < FX.alert5 ? 'good' : 'warn', tag: p.fx >= FX.alert5 ? 'EFECTO DIVISA' : 'sin alerta FX' },
    { label: 'BTC (€)', value: fmtEur(btc.priceEur), sub: `Ancla 44.064 € · ${fmtPct(btc.varAnchorPct)} · soporte 38.191 €`, tone: btc.priceEur > BTC.supportEur ? 'good' : 'bad', tag: 'ancla −20 % = 35.251 €' },
    { label: 'PnL € / %', value: `${fmtEur(p.pnlTotalEur)}`, sub: `${fmtPct(p.pnlCorretajePct)} sobre corretaje · acciones ${fmtEur(p.pnlAccionesEur)} (${fmtPct(p.pnlAccionesPct)})`, tone: p.pnlTotalEur >= 0 ? 'good' : 'bad', tag: 'vs coste est. 324,47 €' },
    { label: 'Break-even %', value: fmtPct(p.breakEvenPct, false), sub: `Objetivo +20 % real: ${fmtPct(p.objetivo20RealPct)} · valor BE ${fmtEur(p.costeTotal)}`, tone: 'neutral', tag: 'cuenta corretaje' },
    { label: 'Fondo Pala Pádel', value: `${fmtNum(pala.completadoPct)} %`, sub: `${fmtEur(pala.reservado)} / 98,00 € · +9 €/sem · ETA ${fmtDateOnly(pala.eta)}`, tone: 'neutral', tag: 'INTOCABLE' },
    { label: 'Inversión total', value: fmtEur(p.inversionTotalEur), sub: `Corretaje + cripto + pendientes ${fmtEur(PENDING.total)} (sin Pala ni GTA VI)`, tone: 'neutral', tag: 'sin Pala' },
  ];
  el.innerHTML = cards.map((c) => `
    <article class="kpi tone-${c.tone}">
      <div class="kpi-top"><span class="kpi-label">${esc(c.label)}</span><span class="kpi-tag">${esc(c.tag)}</span></div>
      <div class="kpi-value num">${esc(c.value)}</div>
      <div class="kpi-sub">${esc(c.sub)}</div>
    </article>`).join('');
}

export function renderPositions(model) {
  const tbody = $('positionsBody');
  const meta = $('positionsMeta');
  if (!tbody) return;
  const { portfolio, tickerStates, state } = model;
  const rows = portfolio.positions.map((p) => {
    const ts = tickerStates[p.ticker] || { label: 'SIN ALERTA', rank: 'none', accion: 'MANTENER' };
    const dist = p.dist10UsdPct;
    return `<tr>
      <td><div class="ticker">${esc(p.ticker)} ${srcBadge(state.sources[p.ticker])}</div><div class="small muted">${esc(p.nombre)} · ${esc(p.sector)}</div></td>
      <td class="num">${fmtUsd(p.refUsd)}</td>
      <td class="num"><strong>${fmtUsd(p.priceUsd)}</strong></td>
      <td class="num ${cls(p.varUsdPct)}">${fmtPct(p.varUsdPct)}<div class="small muted">${fmtPct(p.varEurPct)} EUR</div></td>
      <td class="num"><strong>${fmtEur(p.currentEur)}</strong></td>
      <td class="num">${fmtEur(p.refEur)}</td>
      <td class="num ${cls(p.currentEur - p.refEur)}">${fmtEur(p.currentEur - p.refEur)}</td>
      <td class="num ${cls(p.pnlPct)}">${fmtPct(p.pnlPct)}</td>
      <td class="num ${cls(p.pnlEur)}">${fmtEur(p.pnlEur)}</td>
      <td class="num small thresholds">
        <div>−10 %: ${fmtUsd(p.u10Usd)}</div>
        <div>−15 %: ${fmtUsd(p.u15Usd)}</div>
        <div>−20 %: ${fmtUsd(p.u20Usd)}</div>
        <div class="muted">${p.priceUsd <= p.u10Usd ? 'Umbral −10 % superado' : `Falta p/ −10 %: ${fmtPct(dist, false)}`}</div>
      </td>
      <td>${rankBadge(ts.rank, ts.label)}${ts.efectoDivisa ? ' <span class="badge b-fx">FX</span>' : ''}<div class="small muted">peso ${fmtNum(p.pesoAccionesPct)} %</div></td>
      <td class="action-cell">${esc(ts.accion)}</td>
    </tr>`;
  }).join('');

  const btc = portfolio.btc;
  const tsBtc = tickerStates.BTC || { label: 'SIN ALERTA', rank: 'none', accion: 'MANTENER' };
  const btcUsdTxt = state.btcUsd ? fmtUsd(state.btcUsd) : 'N/A';
  const btcRow = `<tr class="row-btc">
    <td><div class="ticker">BTC ${srcBadge(state.sources.BTC)}</div><div class="small muted">Bitcoin · Cripto (valor App estimado)</div></td>
    <td class="num">—</td>
    <td class="num"><strong>${btcUsdTxt}</strong><div class="small muted">${fmtEur(btc.priceEur)} spot</div></td>
    <td class="num ${cls(btc.varAnchorPct)}">${fmtPct(btc.varAnchorPct)}<div class="small muted">vs ancla 44.064 €</div></td>
    <td class="num"><strong>${fmtEur(btc.valueEur)}</strong></td>
    <td class="num">${fmtEur(BTC.appRefEur)}</td>
    <td class="num ${cls(btc.valueEur - BTC.appRefEur)}">${fmtEur(btc.valueEur - BTC.appRefEur)}</td>
    <td class="num ${cls(btc.pnlNetPct)}">${fmtPct(btc.pnlNetPct)}<div class="small muted">neto real</div></td>
    <td class="num ${cls(btc.pnlNetEur)}">${fmtEur(btc.pnlNetEur)}<div class="small muted">neto real</div></td>
    <td class="num small thresholds">
      <div>−10 %: ${fmtEur(BTC.u10)}</div>
      <div>−15 %: ${fmtEur(BTC.u15)}</div>
      <div>−20 %: ${fmtEur(BTC.u20)}</div>
      <div class="muted">${btc.priceEur <= BTC.u10 ? 'Umbral −10 % superado' : `Falta p/ −10 %: ${fmtPct(btc.dist10Pct, false)}`}</div>
    </td>
    <td>${rankBadge(tsBtc.rank, tsBtc.label)}<div class="small muted">BE neto ${fmtEur(BTC.breakEvenNetEur)} (${fmtPct(BTC.breakEvenNetPct, false)})</div></td>
    <td class="action-cell">${esc(tsBtc.accion)}</td>
  </tr>`;

  const tfoot = `<tr class="total-row">
    <td colspan="4"><strong>Total acciones + efectivo (corretaje)</strong> <span class="small muted">· sin Fondo Pala (12,44 €) ni GTA VI (44,46 €)</span></td>
    <td class="num"><strong>${fmtEur(portfolio.accionesEur)}</strong></td>
    <td class="num"><strong>${fmtEur(portfolio.accionesRefEur)}</strong></td>
    <td class="num ${cls(portfolio.accionesEur - portfolio.accionesRefEur)}"><strong>${fmtEur(portfolio.accionesEur - portfolio.accionesRefEur)}</strong></td>
    <td class="num ${cls(portfolio.pnlAccionesPct)}"><strong>${fmtPct(portfolio.pnlAccionesPct)}</strong></td>
    <td class="num ${cls(portfolio.pnlAccionesEur)}"><strong>${fmtEur(portfolio.pnlAccionesEur)}</strong></td>
    <td class="num small">Efectivo ${fmtEur(portfolio.efectivo)}<div class="muted">Corretaje ${fmtEur(portfolio.corretajeEur)}</div></td>
    <td colspan="2" class="small">PnL cuenta ${fmtPct(portfolio.pnlCorretajePct)} · BE ${fmtPct(portfolio.breakEvenPct, false)}</td>
  </tr>`;

  tbody.innerHTML = rows + btcRow + tfoot;
  if (meta) {
    meta.textContent = `Valores € calculados con precio USD actual, cantidad implícita auditada y EUR/USD ${fmtNum(portfolio.fx, 4)}. Los umbrales −10/−15/−20 % están anclados a la referencia auditada (no al coste). ${state.status === 'REF' ? 'Modo REF: se usan precios de referencia cuando no hay dato en vivo.' : state.status === 'DEMO' ? 'Modo DEMO: precios simulados.' : 'Datos en vivo.'}`;
  }
}

export function renderAlertsPanel(model) {
  const live = $('alertsLive');
  const logBody = $('alertLogBody');
  const count = $('alertCount');
  if (live) {
    if (!model.alerts.length) {
      live.innerHTML = '<p class="muted">Sin alertas vigentes. Ningún activo ni agregado está por debajo de sus umbrales (−10 % / −15 % / −20 % vs referencia) y no hay disparadores de tesis marcados.</p>';
    } else {
      live.innerHTML = model.alerts.map((a) => {
        const sev = a.severidad >= 3 ? 'crit' : a.severidad === 2 ? 'prev' : a.severidad === 1 ? 'warn' : 'info';
        return `<article class="alert-item sev-${sev}">
          <div class="alert-head">${rankBadge(a.rank, a.estado || a.nivel)} <strong>${esc(a.ticker)}</strong>${a.efecto_divisa && a.activo_tipo !== 'fx' ? ' <span class="badge b-fx">EFECTO DIVISA</span>' : ''}${a.condicion_ruptura_tesis_activa ? ' <span class="badge b-crit">TESIS</span>' : ''}</div>
          <div class="alert-action"><strong>Acción:</strong> ${esc(a.accion)}</div>
          <div class="small muted">${esc(a.motivo)}</div>
        </article>`;
      }).join('');
    }
  }
  if (count) count.textContent = `${model.alerts.length} vigentes · ${model.alertLog.length} en registro histórico`;

  if (logBody) {
    const log = [...model.alertLog].reverse();
    if (!log.length) {
      logBody.innerHTML = '<tr><td colspan="7" class="muted">Sin alertas registradas. El registro se guarda en localStorage (máx. 300).</td></tr>';
    } else {
      logBody.innerHTML = log.slice(0, 100).map((a) => {
        const sev = a.severidad >= 3 ? 'crit' : a.severidad === 2 ? 'prev' : a.severidad === 1 ? 'warn' : 'info';
        return `<tr>
          <td class="small num">${esc(fmtTs(a.timestamp))}</td>
          <td>${rankBadge(a.rank || 'info', a.nivel)}</td>
          <td><strong>${esc(a.ticker)}</strong></td>
          <td class="num small">${a.caida_vs_ref_pct ? fmtPct(-a.caida_vs_ref_pct) : '—'}</td>
          <td class="small">${esc(a.recomendacion || '—')}</td>
          <td class="small action-cell">${esc(a.accion || '')}</td>
          <td class="small">${a.reemision_por_caida_extra ? '<span class="badge b-warn">REEMISIÓN &gt;5 %</span>' : `<span class="badge b-${sev === 'crit' ? 'crit' : sev === 'prev' ? 'prev' : sev === 'warn' ? 'warn' : 'info'}">${esc(a.activo_tipo || 'alerta')}</span>`}</td>
        </tr>`;
      }).join('');
    }
  }
}

export function renderNotifyState(settings) {
  const el = $('notifyState');
  if (!el) return;
  if (typeof Notification === 'undefined') { el.textContent = 'Notification API no soportada por este navegador.'; return; }
  const perm = Notification.permission;
  el.textContent = perm === 'granted' ? 'Notificaciones del navegador activas.' : perm === 'denied' ? 'Notificaciones bloqueadas por el navegador (cámbialo en ajustes del sitio).' : 'Notificaciones del navegador: pendiente de permiso. Pulsa "Activar notificaciones".';
  const btn = $('btnNotify');
  if (btn) btn.textContent = perm === 'granted' ? 'Notificaciones activas' : 'Activar notificaciones';
  const tg = $('telegramState');
  if (tg) tg.textContent = settings.telegramEnabled && settings.telegramToken && settings.telegramChatId ? 'Telegram activo (solo alertas con severidad ≥ 1, fuera de DEMO).' : 'Telegram desactivado. Configura bot token y chat id en Ajustes.';
}

export function renderCalendar(model) {
  const body = $('calendarBody');
  const evBody = $('eventsBody');
  if (body) {
    body.innerHTML = model.earnings.map((e) => {
      const ventanaBadge = e.ventana === 'T-2 ACTIVO' || e.ventana === 'T+1 ACTIVO'
        ? `<span class="badge b-warn">${esc(e.ventana)}</span>`
        : e.ventana === 'PASADO' ? '<span class="badge b-ok">PASADO</span>' : e.ventana === 'SIN FECHA' ? '<span class="badge b-ref">SIN FECHA</span>' : '<span class="badge b-info">PROGRAMADO</span>';
      return `<tr>
        <td><strong>${esc(e.ticker)}</strong></td>
        <td>${e.fecha ? fmtDateOnly(e.fecha) + (e.fechaFin ? ` – ${fmtDateOnly(e.fechaFin)}` : '') : esc(e.ventanaEstimada || '—')}</td>
        <td><span class="badge b-${e.estado === 'CONFIRMADO' ? 'ok' : e.estado === 'ESTIMADO' ? 'warn' : 'ref'}">${esc(e.estado)}</span></td>
        <td class="num">${e.dias === null ? '—' : `${e.dias} días`}</td>
        <td>${ventanaBadge}</td>
        <td class="small muted">${esc(e.nota || (e.ventana === 'T-2 ACTIVO' || e.ventana === 'T+1 ACTIVO' ? 'Suprimir ruido intradía < 5 % y priorizar resumen post-earnings.' : 'Vigilancia T-2 días antes.'))}</td>
      </tr>`;
    }).join('');
  }
  if (evBody) {
    const now = model.now;
    evBody.innerHTML = EVENTS.map((ev) => {
      const dias = daysUntil(ev.fecha, now);
      return `<article class="event-item">
        <div class="alert-head"><span class="badge b-crit">EVENTO CRÍTICO · ${esc(ev.severidad)}</span> <strong>${esc(ev.nombre)}</strong></div>
        <div class="small">Fecha límite: <strong>${fmtDateOnly(ev.fecha)}</strong> (${dias >= 0 ? `faltan ${dias} días` : `vencido hace ${-dias} días`}) · Afecta a: ${esc(ev.tickerAfectado)}</div>
        <div class="small muted">${esc(ev.descripcion)}</div>
      </article>`;
    }).join('');
  }
}

export function renderThesis(model) {
  const el = $('thesisBody');
  if (!el) return;
  const flags = model.thesis || {};
  const items = [...POSITIONS.map((p) => ({ ticker: p.ticker, nombre: p.nombre })), { ticker: 'BTC', nombre: 'Bitcoin' }];
  el.innerHTML = items.map(({ ticker, nombre }) => {
    const triggers = THESIS_TRIGGERS[ticker] || [];
    const active = Array.isArray(flags[ticker]) && flags[ticker].some(Boolean);
    const boxes = triggers.map((t, i) => `<label class="check-row"><input type="checkbox" data-thesis="${esc(ticker)}" data-idx="${i}" ${flags[ticker]?.[i] ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('');
    return `<fieldset class="thesis-card ${active ? 'thesis-active' : ''}">
      <legend><strong>${esc(ticker)}</strong> <span class="small muted">${esc(nombre)}</span> ${active ? '<span class="badge b-crit">REEVALUAR TESIS</span>' : '<span class="badge b-ok">SIN RUPTURA MARCADA</span>'}</legend>
      ${boxes}
    </fieldset>`;
  }).join('');
  const note = $('thesisNote');
  if (note) note.textContent = 'Marca un disparador solo si tienes evidencia confirmada (resultados, hechos relevantes). Al marcarlo, la app cambia el estado a REEVALUAR TESIS con prioridad alta, bloquea el promedio y nunca recomienda comprar.';
}

export function renderSources() {
  const el = $('sourcesBody');
  if (!el) return;
  el.innerHTML = DATA_SOURCES.map((s) => `<tr>
    <td><strong>${esc(s.nombre)}</strong></td><td>${esc(s.fuente)}</td>
    <td><span class="badge b-${s.tipo === 'LIVE' ? 'live' : 'ref'}">${esc(s.tipo)}</span></td><td>${esc(s.cors)}</td>
  </tr>`).join('');
}

export function renderSettingsForm(state) {
  const s = state.settings;
  const set = (id, v) => { const el = $(id); if (el && el.type !== 'checkbox') el.value = v ?? ''; };
  set('setFinnhub', s.finnhubKey); set('setTwelve', s.twelveDataKey); set('setProxy', s.proxyUrl);
  set('setTelegramToken', s.telegramToken); set('setTelegramChatId', s.telegramChatId);
  const chk = (id, v) => { const el = $(id); if (el) el.checked = Boolean(v); };
  chk('setTelegramEnabled', s.telegramEnabled); chk('setAutoRefresh', s.autoRefresh); chk('demoMode', s.demoMode);
  const sel = $('demoAsset');
  if (sel && !sel.options.length) {
    // las opciones se cargan en app.js desde DEMO_TARGETS
  }
}

export function renderErrorBanner(state) {
  const el = $('errorBanner');
  if (!el) return;
  const msgs = [];
  if (state.errors?.length) msgs.push(...state.errors);
  if (msgs.length) {
    el.hidden = false;
    el.innerHTML = `<strong>Avisos de datos (${msgs.length}):</strong> ` + msgs.slice(0, 4).map(esc).join(' · ') + (msgs.length > 4 ? ` · +${msgs.length - 4} más` : '');
  } else {
    el.hidden = true;
    el.innerHTML = '';
  }
}

export { EARNINGS, PALA, GTA, META };
