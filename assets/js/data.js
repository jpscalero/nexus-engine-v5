// NEXUS ENGINE v5.0 — Datos maestros auditados (CONFIRMADO 24/12/2026 12:33 CET)
// No se inventan cotizaciones: los precios de referencia son los auditados.
// Las estimaciones (volatilidad, correlaciones, liquidez) van marcadas como ESTIMADO.

export const META = Object.freeze({
  appName: 'NEXUS ENGINE v5.0',
  subtitle: 'Portfolio Intelligence Dashboard',
  baseTimestamp: '2026-12-24T12:33:00+01:00',
  baseDate: '2026-12-24',
  btcTimestamp: '2026-12-24T23:41:00+01:00',
  currency: 'EUR',
  version: '5.0.0',
});

export const FX = Object.freeze({
  ref: 1.0678,
  source: 'BCE 24/12/2026 12:33 CET',
  alert5: 1.1212,
  alert10: 1.1746,
});

export const ACCOUNT = Object.freeze({
  corretajeTotal: 254.36,
  acciones: 250.43,
  efectivo: 3.94,
  costeAcciones: 320.53,
  pnlAcciones: -70.10,
  pnlAccionesPct: -21.87,
  pnlCuentaPct: -21.60,
  breakEvenCuentaPct: 27.55,
  objetivo20RealPct: 53.06,
  costeTotal: 324.47, // coste acciones (320.53) + efectivo (3.94)
  hhiAcciones: 1855.1,
  nEfectivoAcciones: 5.39,
  hhiSectorial: 3149.4,
  nEfectivoSectorial: 3.18,
});

export const FEES = Object.freeze({
  stockSide: 1.10,
  stockRT: 2.20,
  cryptoSide: 1.49,
  cryptoRT: 2.98,
});

export const RULES = Object.freeze({
  minCashStock: 50,
  minCashCrypto: 100,
  maxAlertsPerAssetMs: 4 * 60 * 60 * 1000,
  extraDropPct: 5,
  fxEffectThresholdPct: 5,
  earningsWindowDays: 2,
  eventNoticeDays: 7,
  cacheTtlMs: 60000,
});

export const BTC = Object.freeze({
  refAnchorEur: 44064,
  refLiveEur: 44385,
  appRefEur: 17.51,
  appPrincipalEur: 17.34,
  dustEur: 0.17,
  btcQty: 0.00039352,
  desembolsoEur: 17.00,
  sellFeeEur: 1.49,
  netTodayEur: 16.02,
  breakEvenNetEur: 18.49,
  breakEvenNetPct: 5.60,
  u10: 39657.6,
  u15: 37454.4,
  u20: 35251.2,
  supportEur: 38191,
  supportUsd: 40780,
  conviccion: 70,
  nombre: 'Bitcoin',
});

export const PENDING = Object.freeze({
  roboR5: 67.47,
  oro: 0.77,
  atom: 0.20,
  mon: 0.0072,
  total: 68.4472,
  estado: 'PENDIENTE DE ACTUALIZACIÓN — no operar con ellos; no suman en KPIs de corretaje',
});

export const PALA = Object.freeze({
  nombre: 'Fondo Pala Pádel',
  reservado: 12.44,
  objetivo: 98.00,
  semanal: 9.00,
  eta: '2027-03-04',
  intocable: true,
  nota: 'INTOCABLE. No cuenta como liquidez de inversión.',
});

export const GTA = Object.freeze({
  nombre: 'Fondo GTA VI',
  importe: 44.46,
  estado: 'DESACTUALIZADO — excluido de todas las sumas',
});

export const SECTOR_COLORS = Object.freeze({
  'Memoria': '#22d3ee',
  'Litografía+Foundry': '#818cf8',
  'GPU/IA': '#34d399',
  'Almacenamiento': '#f59e0b',
  'Aeroespacial+IA': '#f472b6',
  'Tech Defensiva': '#60a5fa',
  'Efectivo': '#94a3b8',
  'Cripto (BTC)': '#fbbf24',
});

// Posiciones auditadas. Umbrales de alerta ANCLADOS A REFERENCIA (tabla auditada).
const RAW_POSITIONS = [
  {
    ticker: 'MU', nombre: 'Micron Technology', cantidad: 0.089212,
    refEur: 64.10, refUsd: 767.23, costeEur: 79.10, pnlPctRef: -18.96,
    sector: 'Memoria', conviccion: 78, grupo: 'Semis',
    u10Usd: 690.51, u15Usd: 652.15, u20Usd: 613.78,
    u10Eur: 57.69, u15Eur: 54.48, u20Eur: 51.28,
  },
  {
    ticker: 'SKHY', nombre: 'SK Hynix', cantidad: 0.451024,
    refEur: 53.17, refUsd: 125.88, costeEur: 67.78, pnlPctRef: -21.56,
    sector: 'Memoria', conviccion: 82, grupo: 'Semis',
    u10Usd: 113.29, u15Usd: 107.00, u20Usd: 100.70,
    u10Eur: 47.85, u15Eur: 45.19, u20Eur: 42.54,
  },
  {
    ticker: 'ASML', nombre: 'ASML Holding', cantidad: 0.037129,
    refEur: 47.43, refUsd: 1364.05, costeEur: 59.78, pnlPctRef: -20.66,
    sector: 'Litografía+Foundry', conviccion: 88, grupo: 'Semis',
    u10Usd: 1227.64, u15Usd: 1159.44, u20Usd: 1091.24,
    u10Eur: 42.69, u15Eur: 40.32, u20Eur: 37.94,
  },
  {
    ticker: 'NVDA', nombre: 'NVIDIA', cantidad: 0.336028,
    refEur: 44.23, refUsd: 140.55, costeEur: 58.81, pnlPctRef: -24.79,
    sector: 'GPU/IA', conviccion: 86, grupo: 'Semis',
    u10Usd: 126.50, u15Usd: 119.47, u20Usd: 112.44,
    u10Eur: 39.81, u15Eur: 37.60, u20Eur: 35.38,
  },
  {
    ticker: 'STX', nombre: 'Seagate', cantidad: 0.025998,
    refEur: 14.80, refUsd: 607.88, costeEur: 24.25, pnlPctRef: -38.97,
    sector: 'Almacenamiento', conviccion: 72, grupo: 'Otros',
    u10Usd: 547.09, u15Usd: 516.70, u20Usd: 486.30,
    u10Eur: 13.32, u15Eur: 12.58, u20Eur: 11.84,
  },
  {
    ticker: 'TSM', nombre: 'TSMC', cantidad: 0.041696,
    refEur: 13.71, refUsd: 351.10, costeEur: 17.52, pnlPctRef: -21.75,
    sector: 'Litografía+Foundry', conviccion: 90, grupo: 'Semis',
    u10Usd: 315.99, u15Usd: 298.44, u20Usd: 280.88,
    u10Eur: 12.34, u15Eur: 11.65, u20Eur: 10.97,
  },
  {
    ticker: 'SPCX', nombre: 'SpaceX', cantidad: 0.049690,
    refEur: 7.30, refUsd: 156.88, costeEur: 7.75, pnlPctRef: -5.82,
    sector: 'Aeroespacial+IA', conviccion: 65, grupo: 'Otros',
    u10Usd: 141.19, u15Usd: 133.35, u20Usd: 125.50,
    u10Eur: 6.57, u15Eur: 6.21, u20Eur: 5.84,
  },
  {
    ticker: 'GOOGL', nombre: 'Alphabet A', cantidad: 0.020910,
    refEur: 5.69, refUsd: 290.59, costeEur: 5.54, pnlPctRef: 2.76,
    sector: 'Tech Defensiva', conviccion: 87, grupo: 'Otros',
    u10Usd: 261.53, u15Usd: 247.00, u20Usd: 232.47,
    u10Eur: 5.12, u15Eur: 4.84, u20Eur: 4.55,
  },
];

export const POSITIONS = Object.freeze(
  RAW_POSITIONS.map((p) => Object.freeze({ ...p, moneda: 'USD', tipo: 'accion' })),
);

export const TICKERS = Object.freeze(POSITIONS.map((p) => p.ticker));
export const SEMIS_TICKERS = Object.freeze(['MU', 'SKHY', 'ASML', 'TSM', 'NVDA']);
export const MEMORIA_TICKERS = Object.freeze(['MU', 'SKHY']);
export const TECH_TICKERS = Object.freeze(['NVDA', 'ASML', 'TSM', 'GOOGL']);
export const IA_TICKERS = Object.freeze(['MU', 'SKHY', 'ASML', 'NVDA', 'TSM', 'SPCX']);

export const REF_SEMIS_EUR = 222.64;
export const REF_MEMORIA_EUR = 117.27;
export const SEMIS_U10_EUR = 200.38;
export const SEMIS_U20_EUR = 178.11;
export const MEMORIA_U20_EUR = 93.82;
export const MEMORIA_U30_EUR = 82.09;

export const HIST_MILESTONES = Object.freeze([
  { label: 'Hito 1', value: 210.10, nota: 'Mínimo histórico de la serie' },
  { label: 'Hito 2', value: 228.65 },
  { label: 'Hito 3', value: 241.67 },
  { label: 'Hito 4', value: 247.40 },
  { label: 'Hito 5', value: 237.08 },
  { label: 'Hito 6', value: 263.94 },
  { label: 'Hito 7', value: 256.33 },
  { label: 'Hito 8', value: 275.01, nota: 'Máximo histórico de la serie' },
  { label: 'Hito 9', value: 251.86 },
  { label: 'Hito 10', value: 256.38 },
  { label: 'Actual', value: 254.36, nota: 'Base auditada 24/12/2026 12:33 CET' },
]);

export const EARNINGS = Object.freeze([
  { ticker: 'TSM', fecha: '2027-01-21', estado: 'CONFIRMADO' },
  { ticker: 'STX', fecha: '2027-01-26', estado: 'ESTIMADO' },
  { ticker: 'ASML', fecha: '2027-01-27', estado: 'CONFIRMADO' },
  { ticker: 'SKHY', fecha: '2027-01-28', estado: 'POR CONFIRMAR' },
  { ticker: 'GOOGL', fecha: '2027-02-03', estado: 'ESTIMADO' },
  { ticker: 'NVDA', fecha: '2027-02-24', estado: 'POR CONFIRMAR' },
  { ticker: 'MU', fecha: '2027-03-17', fechaFin: '2027-03-24', estado: 'POR CONFIRMAR', nota: 'Ventana 17–24/03/2027' },
  { ticker: 'SPCX', fecha: null, ventana: 'feb–mar 2027', estado: 'SIN CONFIRMAR' },
]);

export const EVENTS = Object.freeze([
  {
    id: 'MATCH_ACT',
    nombre: 'MATCH Act — decisión/veto de Trump',
    fecha: '2027-01-01',
    tickerAfectado: 'ASML / semis',
    descripcion: 'Riesgo de prohibición de servicio DUV en China (> −15 % ingresos) o cancelaciones High-NA para ASML. No confirmado como ruptura de tesis.',
    severidad: 'ALTA',
  },
]);

export const THESIS_TRIGGERS = Object.freeze({
  MU: ['Margen bruto < 50 %', 'Cancelación de SCAs 2027', 'ASPs DRAM −25 % YoY'],
  SKHY: ['Cuota HBM < 35 % durante 2 trimestres', 'Fallos de yield en HBM4', 'Margen operativo < 45 %'],
  ASML: ['Prohibición servicio DUV China con impacto > −15 % ingresos', 'Cancelaciones de High-NA'],
  NVDA: ['Margen bruto < 65 %', 'Retraso de Vera Rubin', 'Cuota IA < 70 %'],
  STX: ['Fallo de Mozaic 4+/HAMR', 'Margen bruto < 35 %', 'Brecha SSD QLC < 2x'],
  TSM: ['Conflicto en Taiwán', 'Pérdida de yields en N2', 'Margen bruto < 53 %'],
  SPCX: ['Parón de Starship', 'ARPU Starlink < $55', 'Quema de caja > $40B/año sin tracción IA'],
  GOOGL: ['Ruptura DOJ en apelación', 'Cuota Search −10 pp', 'Cloud < 25 %'],
  BTC: ['Rotura sostenida < 38.191 € ($40.780) + salidas ETF > $1B/semana', 'Fallo regulatorio grave'],
});

// ── Supuestos ESTIMADOS (solo se usan si no hay serie histórica real cargada) ──
// Volatilidad anualizada estimada (tanto por uno) — ESTIMADO cualitativo, editable en data.js.
export const EST_VOL = Object.freeze({
  MU: 0.55, SKHY: 0.55, ASML: 0.38, NVDA: 0.50, STX: 0.55,
  TSM: 0.35, SPCX: 0.50, GOOGL: 0.30, BTC: 0.55,
});

// Matriz de correlación cualitativa ESTIMADA (orden: EST_CORR_TICKERS).
export const EST_CORR_TICKERS = Object.freeze(['MU', 'SKHY', 'ASML', 'NVDA', 'STX', 'TSM', 'SPCX', 'GOOGL', 'BTC']);
export const EST_CORR = Object.freeze([
  [1.00, 0.85, 0.65, 0.70, 0.60, 0.70, 0.40, 0.45, 0.30],
  [0.85, 1.00, 0.65, 0.70, 0.60, 0.70, 0.40, 0.45, 0.30],
  [0.65, 0.65, 1.00, 0.70, 0.50, 0.80, 0.40, 0.50, 0.30],
  [0.70, 0.70, 0.70, 1.00, 0.55, 0.75, 0.50, 0.55, 0.35],
  [0.60, 0.60, 0.50, 0.55, 1.00, 0.55, 0.35, 0.40, 0.25],
  [0.70, 0.70, 0.80, 0.75, 0.55, 1.00, 0.45, 0.50, 0.30],
  [0.40, 0.40, 0.40, 0.50, 0.35, 0.45, 1.00, 0.45, 0.30],
  [0.45, 0.45, 0.50, 0.55, 0.40, 0.50, 0.45, 1.00, 0.40],
  [0.30, 0.30, 0.30, 0.35, 0.25, 0.30, 0.30, 0.40, 1.00],
]);

// Liquidez cualitativa estimada (0-100) para el scorecard — ESTIMADO.
export const LIQUIDITY_SCORE = Object.freeze({
  MU: 90, SKHY: 85, ASML: 95, NVDA: 100, STX: 85, TSM: 95, SPCX: 80, GOOGL: 100,
});

export const DEMO_TARGETS = Object.freeze([
  { id: 'MU', label: 'MU — Micron' },
  { id: 'SKHY', label: 'SKHY — SK Hynix' },
  { id: 'ASML', label: 'ASML — ASML Holding' },
  { id: 'NVDA', label: 'NVDA — NVIDIA' },
  { id: 'STX', label: 'STX — Seagate' },
  { id: 'TSM', label: 'TSM — TSMC' },
  { id: 'SPCX', label: 'SPCX — SpaceX' },
  { id: 'GOOGL', label: 'GOOGL — Alphabet' },
  { id: 'BTC', label: 'BTC — Bitcoin (ancla 44.064 €)' },
  { id: 'FX', label: 'FX — EUR/USD (ancla 1,0678)' },
  { id: 'GRP_SEMIS', label: 'Grupo — Semiconductores (5)' },
  { id: 'GRP_MEMORIA', label: 'Grupo — Memoria (MU+SKHY)' },
]);

export const DATA_SOURCES = Object.freeze([
  { nombre: 'BTC spot', fuente: 'CoinGecko API (EUR/USD) y market_chart para histórico', tipo: 'LIVE', cors: 'Sí' },
  { nombre: 'EUR/USD', fuente: 'Frankfurter API (BCE) latest y serie histórica', tipo: 'LIVE', cors: 'Sí' },
  { nombre: 'Cotizaciones de acciones', fuente: 'Finnhub /quote con API key gratuita del usuario (localStorage)', tipo: 'LIVE', cors: 'Sí' },
  { nombre: 'Histórico diario acciones', fuente: 'Backend proxy /api/history (Stooq CSV) o Twelve Data free con key', tipo: 'LIVE', cors: 'Proxy / Twelve Data' },
  { nombre: 'Precios de referencia auditados', fuente: 'Auditoría 24/12/2026 12:33 CET (fallback si falla una API)', tipo: 'REF', cors: 'Local' },
]);
