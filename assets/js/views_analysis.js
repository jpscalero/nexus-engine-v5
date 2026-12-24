// NEXUS ENGINE v5.0 — Vistas de análisis: recuperación, auditoría, escenarios, estrés, FX, DCA, comisiones, Pala
import { FX, FEES, RULES, PALA } from './data.js';
import { fmtEur, fmtUsd, fmtPct, fmtNum, breakEvenPct, fmtDateOnly } from './analytics.js';
import { esc } from './views.js';

const $ = (id) => document.getElementById(id);
const cls = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');

export function renderRecovery(model) {
  const body = $('recoveryBody');
  if (body) {
    body.innerHTML = model.recovery.rows.map((row) => `<tr>
      <td><strong>${esc(row.ticker)}</strong><div class="small muted">${esc(row.nombre)}</div></td>
      <td class="num ${cls(row.pnlPct)}">${fmtPct(row.pnlPct)}</td>
      <td class="num"><strong>${fmtPct(row.bePct, false)}</strong></td>
      <td class="num">${fmtUsd(row.beUsd)}</td>
      ${row.targets.map((t) => `<td class="num">${fmtPct(t.reqPct, false)}<div class="small muted">${fmtUsd(t.priceUsd)} · ${fmtEur(t.valueEur)}</div></td>`).join('')}
    </tr>`).join('');
  }
  const pf = $('recoveryPortfolio');
  if (pf) {
    const p = model.recovery.portfolio;
    pf.innerHTML = `
      <article class="mini-card"><div class="mini-label">PnL cuenta corretaje</div><div class="mini-value neg">${fmtPct(p.pnlPct)}</div><div class="small muted">Corretaje ${fmtEur(p.currentEur)} vs coste ${fmtEur(p.beEur)}</div></article>
      <article class="mini-card"><div class="mini-label">Break-even cartera</div><div class="mini-value">${fmtPct(p.bePct, false)}</div><div class="small muted">1/(1+r) − 1 → valor necesario ${fmtEur(p.beEur)}</div></article>
      ${p.targets.map((t) => `<article class="mini-card"><div class="mini-label">Objetivo +${t.T * 100} % real</div><div class="mini-value">${fmtPct(t.reqPct, false)}</div><div class="small muted">Valor objetivo ${fmtEur(t.valueEur)} (coste × ${1 + t.T})</div></article>`).join('')}
    `;
  }
}

export function renderAudit(model) {
  const body = $('auditBody');
  if (body) {
    body.innerHTML = model.audit.map((c) => `<tr>
      <td>${esc(c.nombre)}</td>
      <td class="num small">${esc(c.esperado)}</td>
      <td class="num small">${esc(c.obtenido)}</td>
      <td>${c.ok ? '<span class="badge b-ok">OK</span>' : '<span class="badge b-crit">REVISAR</span>'}</td>
      <td class="small muted">${esc(c.nota)}</td>
    </tr>`).join('');
  }
  const sum = $('auditSummary');
  if (sum) {
    const ok = model.audit.filter((c) => c.ok).length;
    sum.textContent = `${ok} / ${model.audit.length} comprobaciones OK sobre el estado de referencia auditado (24/12/2026 12:33 CET).`;
  }
}

export function renderScenarios(model) {
  const sc = model.scenarios;
  const head = $('scenariosHead');
  const body = $('scenariosBody');
  if (!head || !body) return;
  const isCost = sc.basis === 'cost';
  head.innerHTML = `<tr>
    <th>Activo</th><th>${isCost ? 'Coste est.' : 'Valor actual'}</th>
    ${sc.rows[0].scenarios.map((s) => `<th>${s.shock} % ${isCost ? 'desde coste' : 'desde actual'}</th>`).join('')}
  </tr>`;
  body.innerHTML = sc.rows.map((row) => `<tr>
    <td><strong>${esc(row.ticker)}</strong></td>
    <td class="num">${fmtEur(isCost ? row.baseEur : row.currentEur)}</td>
    ${row.scenarios.map((s) => `<td class="num">
      <div><strong>${fmtEur(s.newEur)}</strong></div>
      <div class="small ${cls(s.deltaEur)}">${fmtEur(s.deltaEur)} · ${fmtPct(s.deltaPortPct)} cartera</div>
      <div class="small muted">${row.ticker === 'BTC' ? fmtEur(s.newPrice) : fmtUsd(s.newPrice)}${isCost ? ` · vs actual ${fmtPct((s.newEur / row.currentEur - 1) * 100)}` : ''}</div>
    </td>`).join('')}
  </tr>`).join('') + `<tr class="total-row">
    <td><strong>Total 8 acciones + BTC</strong></td>
    <td class="num">${fmtEur(sc.rows.reduce((a, r) => a + (isCost ? r.baseEur : r.currentEur), 0))}</td>
    ${sc.totals.map((t) => `<td class="num"><div><strong>${fmtEur(t.newEur)}</strong></div><div class="small ${cls(t.deltaEur)}">${fmtEur(t.deltaEur)} · ${fmtPct(t.deltaPortPct)} cartera</div></td>`).join('')}
  </tr>`;
  const note = $('scenariosNote');
  if (note) note.textContent = isCost
    ? `Desde coste: nuevo valor = coste estimado × (1 − caída). El delta se compara con el valor actual. % cartera sobre cartera invertible (corretaje + cripto = ${fmtEur(sc.denominatorEur)}).`
    : `Desde actual: caída directa sobre el valor actual (precio actual × (1 − caída)). % cartera sobre cartera invertible (corretaje + cripto = ${fmtEur(sc.denominatorEur)}).`;
}

export function renderStress(model) {
  const body = $('stressBody');
  if (!body) return;
  body.innerHTML = model.stress.map((r) => `<tr>
    <td>${esc(r.grupo)}</td>
    <td>${esc(r.etiqueta)}</td>
    <td class="num">${fmtEur(r.baseEur)}</td>
    <td class="num ${cls(r.deltaEur)}"><strong>${fmtEur(r.deltaEur)}</strong></td>
    <td class="num ${cls(r.deltaPctCorretaje)}">${fmtPct(r.deltaPctCorretaje)}</td>
    <td class="num ${cls(r.deltaPctInvertible)}">${fmtPct(r.deltaPctInvertible)}</td>
  </tr>`).join('');
  const note = $('stressNote');
  if (note) note.textContent = 'Impacto calculado con los valores actuales de la cartera. Referencia auditada FX: +5 % (1,1212) → −11,93 € y +10 % (1,1746) → −22,77 € sobre 250,43 € de acciones. La columna "% cartera invertible" usa corretaje + cripto.';
}

export function renderFx(model) {
  const body = $('fxBody');
  const note = $('fxNote');
  if (body) {
    const d = model.fxDec;
    body.innerHTML = d.rows.map((r) => `<tr>
      <td><strong>${esc(r.ticker)}</strong></td>
      <td class="num ${cls(r.totalEur)}">${fmtEur(r.totalEur)}</td>
      <td class="num ${cls(r.precioEur)}">${fmtEur(r.precioEur)}</td>
      <td class="num ${cls(r.fxEur)}">${fmtEur(r.fxEur)}</td>
      <td class="num">${fmtPct(r.pesoFxPct)}</td>
    </tr>`).join('') + `<tr class="total-row">
      <td><strong>Total acciones vs referencia</strong></td>
      <td class="num ${cls(d.total)}"><strong>${fmtEur(d.total)}</strong></td>
      <td class="num ${cls(d.totalPrice)}"><strong>${fmtEur(d.totalPrice)}</strong></td>
      <td class="num ${cls(d.totalFx)}"><strong>${fmtEur(d.totalFx)}</strong></td>
      <td class="num">${d.total !== 0 ? fmtPct((d.totalFx / d.total) * 100) : '—'}</td>
    </tr>`;
  }
  if (note) {
    const varPct = model.fxDec.fxVarPct;
    const etiqueta = varPct >= RULES.fxEffectThresholdPct ? 'EFECTO DIVISA ACTIVO (EUR/USD ≥ +5 %)' : 'Sin etiqueta FX (EUR/USD < +5 %)';
    note.textContent = `Descomposición vs referencia auditada: Δ total EUR = Δ precio convertido a FX de referencia + efecto divisa. EUR/USD actual ${fmtNum(model.fxDec.fx, 4)} vs 1,0678 (${fmtPct(varPct)}). ${etiqueta}. Una caída en EUR causada por euro más fuerte no es deterioro en USD.`;
  }
}

export function renderDca(model) {
  const el = $('dcaBody');
  if (!el) return;
  const d = model.dca;
  const goalCard = (g, titulo) => `<article class="mini-card">
    <div class="mini-label">${titulo}</div>
    <div class="mini-value">${g.alcanzado ? 'Alcanzado' : `${fmtEur(g.deficit)} faltan`}</div>
    <div class="small">Mínimo ${fmtEur(g.minimo)} · efectivo actual ${fmtEur(d.efectivo)}</div>
    <div class="small muted">${g.alcanzado ? 'Liquidez suficiente para evaluar compras (con tesis intacta).' : `A 9 €/semana (hipotético): ${g.semanas} semanas → ${fmtDateOnly(g.fecha)} (saldo ${fmtEur(g.saldoEstimado)}).`}</div>
  </article>`;
  const rows = d.priority.map((p, i) => `<tr>
    <td class="num">${i + 1}</td>
    <td><strong>${esc(p.ticker)}</strong> <span class="small muted">${esc(p.nombre)}</span></td>
    <td class="num">${p.conviccion}</td>
    <td class="num">${fmtNum(p.pesoAccionesPct)} %</td>
    <td class="num">${fmtNum(p.prioridad, 1)}</td>
    <td class="num">${fmtPct(p.pnlPct)}</td>
    <td class="num">${fmtEur(FEES.stockRT)}<div class="small muted">${fmtPct((FEES.stockRT / 50) * 100, false)} s/ 50 €</div></td>
  </tr>`).join('');
  el.innerHTML = `
    <div class="mini-grid">
      ${goalCard(d.acciones, 'Compra acciones (mín. 50 €)')}
      ${goalCard(d.cripto, 'Compra cripto (mín. 100 €)')}
      <article class="mini-card warn-card"><div class="mini-label">Regla de liquidez</div><div class="mini-value">${d.efectivo < RULES.minCashStock ? 'NO COMPRAR' : 'EVALUAR'}</div><div class="small muted">${esc(d.aviso)}</div></article>
    </div>
    <h3>Prioridad DCA por convicción y peso</h3>
    <p class="small muted">Prioridad = convicción × (1 − peso en acciones). Favorece alta convicción con menor peso (más diversificación). Solo aplica si el efectivo alcanza el mínimo, la tesis está intacta y no hay earnings en T-2. La comisión de ${fmtEur(FEES.stockRT)} ida/vuelta pesa ${fmtPct((FEES.stockRT / 50) * 100, false)} en un tramo de 50 €: usar tramos amplios.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>#</th><th>Activo</th><th>Convicción</th><th>Peso acciones</th><th>Prioridad</th><th>PnL vs coste</th><th>Comisión RT</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
}

export function renderFees(model) {
  const body = $('feeTableBody');
  if (!body) return;
  body.innerHTML = model.fees.map((f) => `<tr>
    <td class="num"><strong>${fmtEur(f.ticket)}</strong></td>
    <td class="num">${fmtEur(f.stockEur)}</td>
    <td class="num ${f.stockPct > 5 ? 'neg' : ''}">${fmtPct(f.stockPct, false)}</td>
    <td class="num">${fmtEur(f.cryptoEur)}</td>
    <td class="num ${f.cryptoPct > 5 ? 'neg' : ''}">${fmtPct(f.cryptoPct, false)}</td>
  </tr>`).join('');
}

export function renderCustomFee() {
  const amountEl = $('feeAmount');
  const typeEl = $('feeType');
  const out = $('feeCustomResult');
  if (!amountEl || !typeEl || !out) return;
  const amount = Number(amountEl.value);
  const type = typeEl.value;
  if (!(amount > 0)) { out.textContent = 'Introduce un importe mayor que 0.'; return; }
  const fee = type === 'stock' ? FEES.stockRT : FEES.cryptoRT;
  const pct = (fee / amount) * 100;
  out.innerHTML = `Comisión ida/vuelta: <strong>${fmtEur(fee)}</strong> · <strong>${fmtPct(pct, false)}</strong> del ticket de ${fmtEur(amount)} (${type === 'stock' ? 'acciones' : 'cripto'}). Compras mínimas: ${fmtEur(type === 'stock' ? RULES.minCashStock : RULES.minCashCrypto)} de efectivo disponible.`;
}

export function renderPala(model) {
  const el = $('palaBody');
  const tbody = $('palaScheduleBody');
  if (el) {
    const p = model.pala;
    el.innerHTML = `
      <div class="mini-grid">
        <article class="mini-card"><div class="mini-label">Reservado</div><div class="mini-value">${fmtEur(p.reservado)}</div><div class="small muted">Intocable: no es liquidez de inversión</div></article>
        <article class="mini-card"><div class="mini-label">Progreso</div><div class="mini-value">${fmtNum(p.completadoPct)} %</div><div class="small muted">${fmtEur(p.reservado)} de ${fmtEur(p.objetivo)}</div><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.completadoPct)}" aria-label="Progreso Fondo Pala Pádel"><span style="width:${Math.min(100, p.completadoPct)}%"></span></div></article>
        <article class="mini-card"><div class="mini-label">Faltan</div><div class="mini-value">${fmtEur(p.restante)}</div><div class="small muted">Aporte ${fmtEur(p.semanal)}/semana</div></article>
        <article class="mini-card"><div class="mini-label">Semanas restantes</div><div class="mini-value">${fmtNum(p.semanasExactas)}</div><div class="small muted">${p.aportaciones} aportaciones · ETA ${fmtDateOnly(p.eta)}</div></article>
      </div>`;
  }
  if (tbody) {
    tbody.innerHTML = model.pala.schedule.map((s) => `<tr>
      <td class="num">${s.semana}</td>
      <td>${fmtDateOnly(s.fecha)}</td>
      <td class="num">${s.semana === 0 ? '—' : fmtEur(PALA.semanal)}</td>
      <td class="num">${fmtEur(s.saldo)}</td>
      <td>${s.tipo === 'inicio' ? '<span class="badge b-ref">Inicio</span>' : s.tipo === 'objetivo' ? '<span class="badge b-ok">Objetivo alcanzado</span>' : '<span class="badge b-info">Aporte</span>'}</td>
    </tr>`).join('');
  }
}
