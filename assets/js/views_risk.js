// NEXUS ENGINE v5.0 — Vistas de riesgo, correlaciones, scorecard y scorecard de cartera
import { TICKERS, ACCOUNT, PENDING, PALA, GTA, RULES } from './data.js';
import { fmtEur, fmtPct, fmtNum, round } from './analytics.js';
import * as R from './risk.js';
import { esc } from './views.js';

const $ = (id) => document.getElementById(id);
const cls = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const badge = (src) => {
  const s = String(src || '');
  const k = s.startsWith('CALCULADO') ? 'ok' : s.startsWith('ESTIMADO') || s.startsWith('ESTIMADA') ? 'warn' : 'ref';
  return `<span class="badge b-${k}">${esc(s)}</span>`;
};

function alignCloses(a, b) {
  if (!a?.dates || !b?.dates) return null;
  const mb = new Map(b.dates.map((d, i) => [d, b.closes[i]]));
  const ca = []; const cb = [];
  a.dates.forEach((d, i) => { if (mb.has(d)) { ca.push(a.closes[i]); cb.push(mb.get(d)); } });
  return ca.length >= 30 ? { a: ca, b: cb } : null;
}

export function renderRisk(model) {
  const { portfolio, risk, varParam, varHist, mc, history, state } = model;
  const note = $('historyNote');
  if (note) {
    const loaded = Object.keys(history.stocks || {}).length;
    if (loaded) {
      note.innerHTML = `Histórico de acciones cargado: <strong>${loaded}/8</strong>${history.spy ? ' + SPY' : ' (sin SPY)'} · fuente: ${esc(history.source || '—')} · ${history.loadedAt ? new Date(history.loadedAt).toLocaleString('es-ES') : ''}${history.errors?.length ? ` · avisos: ${esc(history.errors.slice(0, 2).join(' · '))}` : ''}`;
    } else {
      note.innerHTML = 'Sin histórico diario de acciones cargado. Volatilidad de cartera: <strong>ESTIMADA</strong> (supuestos cualitativos de data.js). RSI, beta, drawdown por activo y correlaciones reales: <strong>NO CALCULABLES</strong> hasta cargar series (botón "Cargar histórico"). El histórico de EUR/USD y BTC sí se carga automáticamente.';
    }
  }
  const summary = $('riskSummary');
  if (summary) {
    const hs = history.stocks || {};
    const cards = [];
    cards.push(`<article class="mini-card"><div class="mini-label">Volatilidad anual cartera (acciones)</div><div class="mini-value">${fmtNum(risk.annualVolPct)} %</div><div class="small">${badge(risk.volSource)}</div><div class="small muted">σ cartera con matriz ${esc(risk.corrSource)}</div></article>`);
    cards.push(`<article class="mini-card"><div class="mini-label">Volatilidad corretaje (incluye efectivo)</div><div class="mini-value">${fmtNum(risk.corretajeVolPct)} %</div><div class="small muted">Acciones = ${fmtNum(risk.accionesShare * 100)} % del corretaje · efectivo sin volatilidad</div></article>`);
    if (varParam) cards.push(`<article class="mini-card"><div class="mini-label">VaR 95 % 1 día (paramétrico)</div><div class="mini-value neg">${fmtEur(varParam.varEur)}</div><div class="small muted">${fmtPct(-varParam.varPct)} del corretaje · ${badge('MÉTODO PARAMÉTRICO · ' + (risk.source === 'CALCULADO' ? 'CALCULADO' : 'ESTIMADO'))}</div></article>`);
    cards.push(`<article class="mini-card"><div class="mini-label">VaR 95 % 1 día (histórico)</div><div class="mini-value ${varHist ? 'neg' : ''}">${varHist ? fmtEur((varHist.varPct / 100) * portfolio.corretajeEur) : 'NO CALCULABLE'}</div><div class="small muted">${varHist ? `${fmtPct(-varHist.varPct)} · ${varHist.n} retornos diarios alineados` : 'Faltan series diarias alineadas de las 8 acciones'}</div></article>`);
    const dd = model.ddMilestones;
    cards.push(`<article class="mini-card"><div class="mini-label">Drawdown cartera (hitos corretaje)</div><div class="mini-value">${fmtPct(dd.currentDDPct)}</div><div class="small muted">Máx. histórico ${fmtPct(dd.maxDDPct)} (${fmtEur(dd.peakValue)} → ${fmtEur(dd.troughValue)}) · pico ${fmtEur(dd.allTimePeak)}</div></article>`);
    if (mc?.ok) {
      cards.push(`<article class="mini-card"><div class="mini-label">Monte Carlo 1 año · P5 / P50 / P95</div><div class="mini-value">${fmtEur(mc.p5)} / ${fmtEur(mc.p50)} / ${fmtEur(mc.p95)}</div><div class="small muted">${fmtNum(mc.paths, 0)} caminos · σ ${fmtNum(mc.annualVolPct)} % (${risk.source === 'CALCULADO' ? 'calculada' : 'estimada'}) · drift 0 · Prob. pérdida ${fmtNum(mc.probLossPct)} %${mc.probTargetPct !== null ? ` · Prob. break-even ${fmtNum(mc.probTargetPct)} %` : ''}</div></article>`);
    }
    summary.innerHTML = cards.join('');
  }
  const body = $('riskTableBody');
  if (body) {
    const hs = history.stocks || {};
    const spy = history.spy;
    body.innerHTML = TICKERS.map((t) => {
      const s = hs[t];
      const r = risk.perAsset.find((x) => x.ticker === t);
      const closes = s?.closes;
      const rsi = closes ? R.rsi14(closes) : null;
      let beta = null;
      if (spy && s) {
        const al = alignCloses(s, spy);
        if (al) beta = R.betaFromCloses(al.a, al.b);
      }
      const dd = closes ? R.maxDrawdown(closes) : null;
      return `<tr>
        <td><strong>${t}</strong>${s ? ` <span class="small muted">${s.dates?.length || closes.length} sesiones</span>` : ''}</td>
        <td class="num">${fmtNum(r.volPct)} %<div class="small">${badge(r.source)}</div></td>
        <td class="num">${rsi !== null ? fmtNum(rsi) + (rsi >= 70 ? ' <span class="badge b-crit">SOBRECOMPRA</span>' : rsi <= 30 ? ' <span class="badge b-ok">SOBREVENTA</span>' : '') : '<span class="badge b-ref">DATO NO DISPONIBLE</span>'}</td>
        <td class="num">${beta !== null ? fmtNum(beta, 2) : '<span class="badge b-ref">NO CALCULABLE</span>'}</td>
        <td class="num">${dd ? `${fmtPct(dd.currentDDPct)} / ${fmtPct(dd.maxDDPct)}` : '<span class="badge b-ref">DATO NO DISPONIBLE</span>'}</td>
        <td class="small muted">${s ? esc(s.source || 'serie diaria') : 'Sin serie: volatilidad ESTIMADA'}</td>
      </tr>`;
    }).join('') + `<tr class="row-btc">
      <td><strong>BTC</strong><div class="small muted">cripto</div></td>
      <td class="num">${fmtNum(risk.btcVolPct)} %<div class="small">${badge(risk.btcVolSource)}</div></td>
      <td class="num">${history.btcCloses?.length ? fmtNum(R.rsi14(history.btcCloses)) : '<span class="badge b-ref">DATO NO DISPONIBLE</span>'}</td>
      <td class="num"><span class="badge b-ref">NO CALCULABLE</span></td>
      <td class="num">${history.btcCloses?.length ? `${fmtPct(R.maxDrawdown(history.btcCloses).currentDDPct)} / ${fmtPct(R.maxDrawdown(history.btcCloses).maxDDPct)}` : '<span class="badge b-ref">DATO NO DISPONIBLE</span>'}</td>
      <td class="small muted">${history.btcCloses?.length ? 'serie CoinGecko (30 días)' : 'Sin serie'}</td>
    </tr>`;
  }
  const corr = $('corrTable');
  if (corr) {
    const m = risk.corrMatrix;
    const head = `<tr><th scope="col">Activo</th>${TICKERS.map((t) => `<th scope="col">${t}</th>`).join('')}</tr>`;
    const rows = TICKERS.map((ti, i) => `<tr><th scope="row">${ti}</th>${TICKERS.map((tj, j) => {
      const v = m[i][j];
      const alpha = Math.min(0.85, 0.12 + Math.abs(v) * 0.65);
      const bg = v >= 0 ? `rgba(34,211,238,${alpha})` : `rgba(248,113,113,${alpha})`;
      const color = Math.abs(v) > 0.55 ? '#04121f' : 'inherit';
      return `<td class="num corr-cell" style="background:${bg};color:${color}">${fmtNum(v, 2)}</td>`;
    }).join('')}</tr>`).join('');
    corr.innerHTML = `<thead>${head}</thead><tbody>${rows}</tbody>`;
  }
  const corrNote = $('corrNote');
  if (corrNote) {
    corrNote.innerHTML = `Matriz 8×8 (acciones) · fuente: ${badge(risk.corrSource)}. ${risk.corrSource === 'CALCULADO' ? 'Calculada con retornos diarios alineados de las series cargadas.' : 'Sin series diarias: matriz cualitativa ESTIMADA (no es una correlación medida).'}`;
  }
  const mcNote = $('mcNote');
  if (mcNote) {
    mcNote.textContent = mc?.ok
      ? `Monte Carlo: ${fmtNum(mc.paths, 0)} caminos × ${mc.steps} pasos (1 año), movimiento browniano geométrico con drift 0 y σ anual ${fmtNum(mc.annualVolPct)} % (${risk.source === 'CALCULADO' ? 'calculada con series' : 'ESTIMADA'}), semilla ${mc.seed}. Cartera simulada: corretaje (acciones + efectivo). Valor inicial ${fmtEur(mc.startValue)}. P5 ${fmtEur(mc.p5)} · P50 ${fmtEur(mc.p50)} · P95 ${fmtEur(mc.p95)} · Prob. pérdida ${fmtNum(mc.probLossPct)} % · Prob. alcanzar break-even (${fmtEur(mc.targetValue)}) ${fmtNum(mc.probTargetPct)} %. Tiempo de cálculo: ${fmtNum(mc.elapsedMs, 1)} ms.`
      : `NO CALCULABLE: ${mc?.error || 'sin volatilidad válida'}`;
  }
}

export function renderScorecard(model) {
  const body = $('scorecardBody');
  const note = $('scorecardNote');
  if (body) {
    body.innerHTML = model.scores.rows.map((r) => {
      const cell = (v, key) => (v === null || v === undefined ? `<td class="num"><span class="badge b-ref" title="${esc(r.sources[key])}">N/D</span></td>` : `<td class="num" title="${esc(r.sources[key])}">${fmtNum(v, 1)}</td>`);
      return `<tr>
        <td><strong>${esc(r.ticker)}</strong><div class="small muted">${esc(r.nombre)}</div></td>
        ${cell(r.conviccion, 'conviccion')}
        <td class="num" title="${esc(r.sources.riesgo)}">${fmtNum(r.riesgo, 1)}<div class="small muted">${fmtNum(100 - r.riesgo, 0)} % vol</div></td>
        ${cell(r.momentum, 'momentum')}
        ${cell(r.valoracion, 'valoracion')}
        ${cell(r.concentracion, 'concentracion')}
        ${cell(r.liquidez, 'liquidez')}
        <td class="num"><strong>${fmtNum(r.composite, 1)}</strong>${r.partial ? ' <span class="badge b-warn">PARCIAL</span>' : ' <span class="badge b-ok">COMPLETO</span>'}<div class="small muted">cobertura ${Math.round(r.weightCoverage * 100)} %</div></td>
      </tr>`;
    }).join('');
  }
  if (note) note.textContent = model.scores.note;
}

export function renderPortfolioScore(model) {
  const el = $('portfolioScore');
  if (!el) return;
  const p = model.portfolio;
  const sectorRows = p.sectors.map((s) => `<tr><td>${esc(s.sector)}</td><td class="small muted">${esc(s.tickers.join(', '))}</td><td class="num">${fmtEur(s.valueEur)}</td><td class="num">${fmtNum(s.pesoAccionesPct)} %</td><td class="num">${fmtNum(s.pesoCorretajePct)} %</td></tr>`).join('')
    + `<tr><td>Efectivo</td><td class="small muted">—</td><td class="num">${fmtEur(p.efectivo)}</td><td class="num">—</td><td class="num">${fmtNum((p.efectivo / p.corretajeEur) * 100)} %</td></tr>`;
  const auditOk = (calc, audit, tol) => (Math.abs(calc - audit) <= tol ? '<span class="badge b-ok">OK</span>' : '<span class="badge b-warn">REVISAR</span>');
  el.innerHTML = `
    <div class="mini-grid">
      <article class="mini-card"><div class="mini-label">HHI acciones</div><div class="mini-value">${fmtNum(p.hhiAcciones, 1)}</div><div class="small muted">Auditado ${fmtNum(ACCOUNT.hhiAcciones, 1)} ${auditOk(p.hhiAcciones, ACCOUNT.hhiAcciones, 0.25)} · N efectivo ${fmtNum(p.nEfectivoAcciones)}</div></article>
      <article class="mini-card"><div class="mini-label">HHI sectorial</div><div class="mini-value">${fmtNum(p.hhiSector, 1)}</div><div class="small muted">Auditado ${fmtNum(ACCOUNT.hhiSectorial, 1)} ${auditOk(p.hhiSector, ACCOUNT.hhiSectorial, 0.25)} · N efectivo ${fmtNum(p.nEfectivoSector)}</div></article>
      <article class="mini-card"><div class="mini-label">Concentración Top 1 / 3 / 5</div><div class="mini-value">${fmtNum(p.top1Pct)} / ${fmtNum(p.top3Pct)} / ${fmtNum(p.top5Pct)} %</div><div class="small muted">Peso sobre acciones (8 posiciones)</div></article>
      <article class="mini-card"><div class="mini-label">Exposición IA</div><div class="mini-value">${fmtNum(p.iaPctAcciones)} %</div><div class="small muted">MU+SKHY+ASML+NVDA+TSM+SPCX = ${fmtEur(p.iaEur)} (acciones)</div></article>
      <article class="mini-card"><div class="mini-label">Exposición USD</div><div class="mini-value">${fmtNum(p.usdExposureCorretajePct)} %</div><div class="small muted">Acciones cotizadas en USD = ${fmtEur(p.accionesEur)} de ${fmtEur(p.corretajeEur)} de corretaje (100 % de las acciones)</div></article>
      <article class="mini-card"><div class="mini-label">Diversificación</div><div class="mini-value">${p.hhiAcciones > 2500 ? 'ALTA CONCENTRACIÓN' : 'MODERADA'}</div><div class="small muted">Memoria ${fmtNum((p.memoriaEur / p.accionesEur) * 100)} % de acciones · Semis ${fmtNum((p.semisEur / p.accionesEur) * 100)} %</div></article>
    </div>
    <h3>Exposición sectorial (acciones + efectivo)</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>Sector</th><th>Activos</th><th>Valor €</th><th>% acciones</th><th>% corretaje</th></tr></thead>
      <tbody>${sectorRows}</tbody>
    </table></div>
    <p class="small muted">Pendientes de actualización (no operar con ellos, fuera de KPIs): Robo Advisor R5 ${fmtEur(PENDING.roboR5)} · Oro ${fmtEur(PENDING.oro)} · ATOM ${fmtEur(PENDING.atom)} · MON ${fmtEur(PENDING.mon)}. Fondo Pala Pádel ${fmtEur(PALA.reservado)} (intocable, fuera de sumas). Fondo GTA VI ${fmtEur(GTA.importe)} excluido.</p>`;
}
