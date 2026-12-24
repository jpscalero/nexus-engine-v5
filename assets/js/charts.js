// NEXUS ENGINE v5.0 — Gráficos reales con Chart.js (sin ASCII)
import { HIST_MILESTONES, SECTOR_COLORS, FX, BTC } from './data.js';
import { fmtEur, fmtUsd, fmtPct, fmtNum, round } from './analytics.js';

const COLORS = {
  cyan: '#22d3ee', green: '#34d399', red: '#f87171', amber: '#fbbf24',
  indigo: '#818cf8', pink: '#f472b6', blue: '#60a5fa', slate: '#94a3b8',
};

const PALETTES = {
  dark: { text: '#e2e8f0', muted: '#94a3b8', grid: 'rgba(148,163,184,.13)', tooltipBg: '#0b1220', tooltipText: '#e2e8f0' },
  print: { text: '#111827', muted: '#374151', grid: 'rgba(17,24,39,.15)', tooltipBg: '#111827', tooltipText: '#ffffff' },
};

function fmtDayShort(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
  return m ? `${m[3]}/${m[2]}` : String(iso);
}
function fmtTsShort(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function hexToRgba(hex, alpha) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

export function createCharts() {
  const instances = {};
  let lastModel = null;
  let lastExtra = {};
  let theme = 'dark';
  const hasChart = () => typeof window !== 'undefined' && Boolean(window.Chart);

  function initDefaults() {
    if (!hasChart()) return;
    window.Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
    window.Chart.defaults.font.size = 11;
  }

  function applyBase(config, p) {
    const o = config.options || {};
    const plugins = o.plugins || {};
    const legend = plugins.legend || {};
    const tooltip = plugins.tooltip || {};
    const restPlugins = Object.fromEntries(Object.entries(plugins).filter(([k]) => k !== 'legend' && k !== 'tooltip'));
    config.options = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 220 },
      interaction: o.interaction || { mode: 'index', intersect: false },
      ...o,
      plugins: {
        ...restPlugins,
        legend: { ...legend, labels: { color: p.text, boxWidth: 12, font: { size: 11 }, padding: 10, ...(legend.labels || {}) } },
        tooltip: {
          backgroundColor: p.tooltipBg, titleColor: p.tooltipText, bodyColor: p.tooltipText,
          borderColor: 'rgba(148,163,184,.3)', borderWidth: 1, padding: 10, displayColors: true, ...tooltip,
        },
      },
    };
    const scales = o.scales || {};
    config.options.scales = {};
    for (const [k, sc] of Object.entries(scales)) {
      const ticks = sc.ticks || {};
      const grid = sc.grid || {};
      config.options.scales[k] = {
        ...sc,
        ticks: { color: p.muted, font: { size: 10 }, ...ticks },
        grid: { color: grid.display === false ? 'transparent' : p.grid, ...grid },
        ...(sc.pointLabels ? { pointLabels: { color: p.text, font: { size: 11 }, ...sc.pointLabels } } : {}),
      };
    }
    return config;
  }

  function make(id, config, p) {
    const el = typeof document !== 'undefined' ? document.getElementById(id) : null;
    if (!el || !hasChart()) return;
    if (instances[id]) { instances[id].destroy(); delete instances[id]; }
    const finalCfg = applyBase(config, p);
    try {
      instances[id] = new window.Chart(el, finalCfg);
    } catch (err) {
      console.warn(`No se pudo dibujar el gráfico ${id}:`, err);
    }
  }

  function emptyBar(id, p, label = 'Sin datos disponibles') {
    make(id, {
      type: 'bar',
      data: { labels: [], datasets: [] },
      options: { plugins: { legend: { display: false }, tooltip: { enabled: false }, title: { display: true, text: label, color: p.muted, font: { size: 12, weight: 'normal' } } } },
    }, p);
  }

  function render(model, extra = {}) {
    lastModel = model;
    lastExtra = extra;
    theme = extra.theme || theme;
    if (!hasChart()) return;
    const p = PALETTES[theme] || PALETTES.dark;
    const { portfolio, risk, mc, history, snapshots } = model;

    // 1) Barras: valor € por posición
    {
      const pos = portfolio.positions;
      const labels = [...pos.map((x) => x.ticker), 'BTC'];
      const values = [...pos.map((x) => round(x.currentEur)), round(portfolio.btc.valueEur)];
      const colors = [...pos.map(() => hexToRgba(COLORS.cyan, 0.78)), hexToRgba(COLORS.amber, 0.85)];
      make('chartValues', {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Valor actual (€)', data: values, backgroundColor: colors, borderRadius: 6, maxBarThickness: 40 }] },
        options: {
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (c) => `Valor: ${fmtEur(c.parsed.y)}` } },
          },
          scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtNum(v, 0) + ' €' } }, x: { grid: { display: false } } },
        },
      }, p);
    }

    // 2) Barras: PnL % por posición (verde/rojo)
    {
      const pos = portfolio.positions;
      const labels = [...pos.map((x) => x.ticker), 'BTC*'];
      const pct = [...pos.map((x) => round(x.pnlPct)), round(portfolio.btc.pnlNetPct)];
      const eur = [...pos.map((x) => round(x.pnlEur)), round(portfolio.btc.pnlNetEur)];
      const colors = pct.map((v) => (v >= 0 ? hexToRgba(COLORS.green, 0.82) : hexToRgba(COLORS.red, 0.82)));
      make('chartPnl', {
        type: 'bar',
        data: { labels, datasets: [{ label: 'PnL vs coste (%)', data: pct, backgroundColor: colors, borderRadius: 6, maxBarThickness: 40 }] },
        options: {
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (c) => `${fmtPct(c.parsed.y)} · ${fmtEur(eur[c.dataIndex])}` } },
          },
          scales: { y: { ticks: { callback: (v) => fmtNum(v, 0) + ' %' } }, x: { grid: { display: false } } },
        },
      }, p);
    }

    // 3) Doughnut por sector (acciones + efectivo + cripto)
    {
      const labels = [...portfolio.sectors.map((s) => s.sector), 'Efectivo', 'Cripto (BTC)'];
      const data = [...portfolio.sectors.map((s) => round(s.valueEur)), round(portfolio.efectivo), round(portfolio.btc.valueEur)];
      const colors = [...portfolio.sectors.map((s) => SECTOR_COLORS[s.sector] || COLORS.slate), SECTOR_COLORS.Efectivo, SECTOR_COLORS['Cripto (BTC)']];
      make('chartSectors', {
        type: 'doughnut',
        data: { labels, datasets: [{ data, backgroundColor: colors, borderColor: p.tooltipBg, borderWidth: 2, hoverOffset: 6 }] },
        options: {
          cutout: '60%',
          interaction: { mode: 'nearest', intersect: true },
          plugins: {
            legend: { position: 'bottom' },
            tooltip: {
              callbacks: {
                label: (c) => {
                  const total = c.dataset.data.reduce((s, v) => s + v, 0);
                  const pctv = total > 0 ? (c.parsed / total) * 100 : 0;
                  return `${c.label}: ${fmtEur(c.parsed)} (${fmtNum(pctv)} %)`;
                },
              },
            },
          },
        },
      }, p);
    }

    // 4) Línea histórico corretaje (hitos auditados)
    {
      make('chartMilestones', {
        type: 'line',
        data: {
          labels: HIST_MILESTONES.map((h) => h.label),
          datasets: [{
            label: 'Corretaje (€) · hitos auditados',
            data: HIST_MILESTONES.map((h) => h.value),
            borderColor: COLORS.cyan, backgroundColor: hexToRgba(COLORS.cyan, 0.14),
            fill: true, tension: 0.3, pointRadius: 3.5, pointHoverRadius: 6, pointBackgroundColor: COLORS.cyan, borderWidth: 2,
          }],
        },
        options: {
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: (items) => `${HIST_MILESTONES[items[0].dataIndex]?.label} ${HIST_MILESTONES[items[0].dataIndex]?.nota ? '· ' + HIST_MILESTONES[items[0].dataIndex].nota : ''}`,
                label: (c) => `Corretaje: ${fmtEur(c.parsed.y)}`,
              },
            },
          },
          scales: { y: { ticks: { callback: (v) => fmtNum(v, 0) + ' €' } }, x: { grid: { display: false } } },
        },
      }, p);
    }

    // 5) Línea de snapshots (localStorage)
    {
      const snaps = Array.isArray(snapshots) ? snapshots : [];
      if (!snaps.length) {
        emptyBar('chartSnapshots', p, 'Aún no hay snapshots guardados');
      } else {
        make('chartSnapshots', {
          type: 'line',
          data: {
            labels: snaps.map((s) => fmtTsShort(s.timestamp)),
            datasets: [{
              label: 'Corretaje (€) · snapshots',
              data: snaps.map((s) => s.corretaje),
              borderColor: COLORS.green, backgroundColor: hexToRgba(COLORS.green, 0.14),
              fill: true, tension: 0.25, pointRadius: snaps.length > 40 ? 0 : 2.5, borderWidth: 2,
            }],
          },
          options: {
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  title: (items) => {
                    const s = snaps[items[0].dataIndex];
                    return `${fmtTsShort(s.timestamp)} · ${s.source || ''}`;
                  },
                  label: (c) => {
                    const s = snaps[c.dataIndex];
                    return [`Corretaje: ${fmtEur(s.corretaje)}`, `FX: ${fmtNum(s.fx, 4)} · BTC: ${fmtEur(s.btcEur)}`];
                  },
                },
              },
            },
            scales: { y: { ticks: { callback: (v) => fmtNum(v, 0) + ' €' } }, x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } } },
          },
        }, p);
      }
    }

    // 6) Línea EUR/USD (+ referencia 1,0678)
    {
      const pts = history?.fxPoints || [];
      const labels = pts.length ? pts.map((x) => fmtDayShort(x.date)) : ['Actual'];
      const data = pts.length ? pts.map((x) => x.value) : [portfolio.fx];
      const refData = labels.map(() => FX.ref);
      make('chartFx', {
        type: 'line',
        data: {
          labels,
          datasets: [
            { label: 'EUR/USD', data, borderColor: COLORS.cyan, backgroundColor: hexToRgba(COLORS.cyan, 0.12), fill: true, tension: 0.25, pointRadius: pts.length > 30 ? 0 : 2, borderWidth: 2 },
            { label: 'Ref 1,0678', data: refData, borderColor: COLORS.amber, borderDash: [6, 5], pointRadius: 0, borderWidth: 1.5, fill: false },
          ],
        },
        options: {
          interaction: { mode: 'index', intersect: false },
          plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtNum(c.parsed.y, 4)}` } } },
          scales: { y: { ticks: { callback: (v) => fmtNum(v, 3) } }, x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } } },
        },
      }, p);
    }

    // 7) Línea BTC € (+ ancla 44.064 €)
    {
      const pts = history?.btcPoints || [];
      const labels = pts.length ? pts.map((x) => fmtDayShort(x.date)) : ['Actual'];
      const data = pts.length ? pts.map((x) => x.value) : [portfolio.btc.priceEur];
      const refData = labels.map(() => BTC.refAnchorEur);
      make('chartBtc', {
        type: 'line',
        data: {
          labels,
          datasets: [
            { label: 'BTC (€)', data, borderColor: COLORS.amber, backgroundColor: hexToRgba(COLORS.amber, 0.12), fill: true, tension: 0.25, pointRadius: pts.length > 30 ? 0 : 2, borderWidth: 2 },
            { label: 'Ancla 44.064 €', data: refData, borderColor: COLORS.indigo, borderDash: [6, 5], pointRadius: 0, borderWidth: 1.5, fill: false },
          ],
        },
        options: {
          plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtEur(c.parsed.y)}` } } },
          scales: { y: { ticks: { callback: (v) => fmtNum(v, 0) + ' €' } }, x: { grid: { display: false }, ticks: { maxTicksLimit: 8 } } },
        },
      }, p);
    }

    // 8) Barras: recuperación necesaria para break-even (%)
    {
      const labels = portfolio.positions.map((x) => x.ticker);
      const be = portfolio.positions.map((x) => round((1 / (1 + x.pnlPct / 100) - 1) * 100));
      const colors = be.map((v) => hexToRgba(v > 30 ? COLORS.amber : COLORS.cyan, 0.8));
      make('chartRecovery', {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Recuperación para break-even (%)', data: be, backgroundColor: colors, borderRadius: 6, maxBarThickness: 40 }] },
        options: {
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: (c) => `Necesita ${fmtPct(c.parsed.y, false)} para break-even` } },
          },
          scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtNum(v, 0) + ' %' } }, x: { grid: { display: false } } },
        },
      }, p);
    }

    // 9) Radar: convicción fundamental vs riesgo (volatilidad estimada/calculada)
    {
      const labels = portfolio.positions.map((x) => x.ticker);
      const conv = portfolio.positions.map((x) => x.conviccion);
      const riskData = portfolio.positions.map((x) => {
        const r = risk.perAsset.find((y) => y.ticker === x.ticker);
        return Math.min(100, round(r ? r.volPct : 0));
      });
      make('chartRadar', {
        type: 'radar',
        data: {
          labels,
          datasets: [
            { label: 'Convicción (0-100)', data: conv, borderColor: COLORS.green, backgroundColor: hexToRgba(COLORS.green, 0.16), pointBackgroundColor: COLORS.green, borderWidth: 2 },
            { label: 'Riesgo: vol anual % (0-100)', data: riskData, borderColor: COLORS.red, backgroundColor: hexToRgba(COLORS.red, 0.13), pointBackgroundColor: COLORS.red, borderWidth: 2 },
          ],
        },
        options: {
          interaction: { mode: 'nearest', intersect: false },
          plugins: { legend: { position: 'bottom' } },
          scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, backdropColor: 'transparent' }, pointLabels: { font: { size: 10 } } } },
        },
      }, p);
    }

    // 10) Fondo Pala Pádel: proyección semanal hasta objetivo
    {
      const plan = model.pala;
      make('chartPala', {
        type: 'line',
        data: {
          labels: plan.schedule.map((s) => fmtDayShort(s.fecha)),
          datasets: [
            { label: 'Saldo Fondo Pala (€)', data: plan.schedule.map((s) => s.saldo), borderColor: COLORS.amber, backgroundColor: hexToRgba(COLORS.amber, 0.16), fill: true, tension: 0, pointRadius: 2.5, borderWidth: 2 },
            { label: 'Objetivo 98 €', data: plan.schedule.map(() => plan.objetivo), borderColor: COLORS.green, borderDash: [6, 5], pointRadius: 0, borderWidth: 1.5, fill: false },
          ],
        },
        options: {
          plugins: {
            legend: { position: 'bottom' },
            tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${fmtEur(c.parsed.y)}` } },
          },
          scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtNum(v, 0) + ' €' } }, x: { grid: { display: false }, ticks: { maxTicksLimit: 6 } } },
        },
      }, p);
    }

    // 11) Monte Carlo: histograma de valores finales
    {
      if (mc?.ok) {
        const start = mc.startValue;
        const colors = mc.hist.labels.map((v) => (v < start ? hexToRgba(COLORS.red, 0.72) : hexToRgba(COLORS.green, 0.72)));
        make('chartMonteCarlo', {
          type: 'bar',
          data: { labels: mc.hist.labels.map((v) => fmtNum(v, 0)), datasets: [{ label: 'Caminos', data: mc.hist.counts, backgroundColor: colors, borderRadius: 3, barPercentage: 1, categoryPercentage: 1 }] },
          options: {
            plugins: {
              legend: { display: false },
              tooltip: { callbacks: { label: (c) => `${fmtNum(c.parsed.y, 0)} de ${fmtNum(mc.paths, 0)} caminos` } },
            },
            scales: { y: { beginAtZero: true, ticks: { callback: (v) => fmtNum(v, 0) } }, x: { grid: { display: false }, ticks: { maxTicksLimit: 7, callback: (v) => fmtNum(v, 0) + ' €' } } },
          },
        }, p);
      } else {
        emptyBar('chartMonteCarlo', p, 'Monte Carlo no calculable');
      }
    }
  }

  function setTheme(nextTheme) {
    theme = nextTheme;
    if (lastModel) render(lastModel, { ...lastExtra, theme });
  }

  initDefaults();

  return {
    render, setTheme, initDefaults,
    get instances() { return instances; },
    hasChart,
  };
}
