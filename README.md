# NEXUS ENGINE v5.0 — Portfolio Intelligence Dashboard

App web estática (JavaScript ES modules + Chart.js local + PWA) para monitorizar la cartera auditada del **24/12/2026 12:33 CET** en euros, con motor de alertas anclado a referencia, análisis de riesgo, escenarios, DCA, Fondo Pala Pádel y backend proxy opcional en Node (sin dependencias).

> Herramienta de análisis personal. No es asesoramiento financiero. No se inventan precios, betas, correlaciones, volatilidades ni noticias: lo que no se puede calcular se marca `ESTIMADO`, `NO CALCULABLE` o `DATO NO DISPONIBLE`.

## 1. Abrir en local

La app usa módulos ES y `fetch`, así que necesita servirse por HTTP. El doble clic en `index.html` (`file://`) no basta: los módulos ES y el service worker requieren `http://localhost`, `http://127.0.0.1` o `https://`. Opciones:

```bash
# Opción A — backend incluido (sirve la app + proxy/CORS + /api/quotes)
npm start                      # http://127.0.0.1:8787  (equivale a: node backend/server.js)

# Opción B — servidor estático cualquiera, sin backend
python -m http.server 8080     # http://127.0.0.1:8080
npx serve .
```

Sin backend, la app funciona igualmente: EUR/USD (Frankfurter) y BTC (CoinGecko) tienen CORS y se cargan directamente; las acciones usan la referencia auditada (estado `REF`) salvo que introduzcas tu clave gratuita de Finnhub en **Ajustes**.

Requisitos: Node >= 18 (probado con Node 26) o Python 3. No hay que instalar dependencias (`node_modules` no es necesario).

## 2. Configurar claves (opcional)

Todo se guarda solo en tu navegador (`localStorage`) y **nunca** se incluye en el JSON de auditoría ni en las exportaciones.

| Ajuste | Dónde se obtiene | Para qué sirve |
|---|---|---|
| Finnhub API key | https://finnhub.io/register (plan gratuito) | Cotizaciones de acciones `/quote`. Sin clave → acciones en `REF`. |
| Twelve Data API key | https://twelvedata.com/pricing (plan gratuito) | Histórico diario de acciones sin backend (límite gratuito: 8 créditos/min; la app espera 0,4 s entre peticiones). |
| URL del proxy | tu backend desplegado, p. ej. `http://127.0.0.1:8787` | `/api/quotes` (Finnhub en servidor) y `/api/history` (Stooq CSV) con caché 60 s. |
| Telegram bot token + chat id | @BotFather + @userinfobot | Alertas opcionales por Telegram (severidad ≥ 1, fuera de DEMO; botón «Probar Telegram»). |

Con proxy configurado, la clave de Finnhub puede vivir solo en el servidor (`FINNHUB_API_KEY`). Si una API falla, se usa el precio de referencia auditado, se marca `REF` y el aviso aparece en el banner superior.

## 3. Desplegar gratis

- **Netlify Drop**: entra en https://app.netlify.com/drop y arrastra la carpeta del proyecto (o solo `index.html`, `assets/`, `icons/`, `manifest.webmanifest`, `service-worker.js`). Listo, HTTPS incluido.
- **Vercel**: `npx vercel` en la carpeta del proyecto (framework: Other; output: `.`); o `npx vercel --prod`. También puedes importar el repositorio desde el panel.
- **GitHub Pages**: sube el repo y en *Settings → Pages* elige la rama y carpeta raíz. La app es 100 % estática y usa rutas relativas, así que funciona en `https://usuario.github.io/repo/`.
- El backend (`backend/server.js`) es opcional: puede desplegarse aparte en Render/Railway/Fly.io (`npm start`, variables de entorno) y pegar su URL en **Ajustes → URL del backend proxy**.

## 4. Activar la PWA en el móvil

1. Publica la app por **HTTPS** (Netlify/Vercel/GitHub Pages) o abre `http://localhost`/`http://127.0.0.1` en escritorio. El service worker no se registra en `http://` con IP no local.
2. Android/Chrome/Edge: aparece el botón **«Instalar app»** (evento `beforeinstallprompt`) o menú → *Instalar aplicación / Añadir a pantalla de inicio*.
3. iOS/Safari: *Compartir → Añadir a pantalla de inicio*.
4. El service worker (`service-worker.js`) cachea el app shell (HTML, CSS, JS, Chart.js, iconos, manifest) y deja las APIs externas siempre en red. En el pie se muestra `PWA activa · Service Worker registrado.`

## 5. Backend proxy opcional

```bash
# Sólo servidor + proxy (sin clave Finnhub: acciones en REF; EUR/USD y BTC en vivo)
npm start

# Con Finnhub en servidor, Telegram y cron de alertas cada 15 min (dedupe 4 h en memoria)
FINNHUB_API_KEY=tu_clave TELEGRAM_BOT_TOKEN=123:ABC TELEGRAM_CHAT_ID=123456789 ALERT_INTERVAL_MIN=15 PORT=8787 npm start
```

| Variable | Por defecto | Uso |
|---|---|---|
| `PORT` / `HOST` | `8787` / `127.0.0.1` | Dirección de escucha. |
| `FINNHUB_API_KEY` | — | Cotizaciones en `/api/quotes` y en el cron. |
| `TWELVE_DATA_API_KEY` | — | Respaldo de `/api/history` si Stooq bloquea la petición (verificación anti-bot). |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | — | Envío de alertas (también `POST /api/notify { "text": "..." }`). |
| `ALERT_INTERVAL_MIN` | `0` (off) | Cron de alertas (precio −10/−15/−20 % vs ref, BTC, FX +5 %). |

Endpoints: `GET /api/health` · `GET /api/quotes?symbols=MU,NVDA` · `GET /api/history?symbol=MU` (Stooq CSV con respaldo Twelve Data, también `SPY`, caché 1 h) · `GET /api/fx-history?days=30` · `GET /api/btc-history?days=30` · `POST /api/notify`. CORS abierto (`*`) con caché en memoria de 60 s. En Windows puede usarse `set FINNHUB_API_KEY=... && npm start` en cmd, o `$env:FINNHUB_API_KEY="..."; npm start` en PowerShell.

## 6. Pruebas

```bash
npm test          # node tests/smoke.test.mjs
npm run check     # node --check backend/server.js + service-worker.js + smoke tests
```

`tests/smoke.test.mjs` usa `node:assert` y un DOM simulado: datos maestros y auditoría, fórmulas BE/objetivos, motor de alertas (niveles, liquidez, tesis, earnings T-2, FX, agregados, dedupe 4 h, DEMO), escenarios, estrés, Pala, DCA, comisiones, riesgo (vol, RSI, beta, correlaciones, VaR, Monte Carlo, scorecard), persistencia/exportación sin secretos, render de todas las vistas y verificación de manifest, iconos PNG, service worker, backend e IDs del HTML.

## 7. Estructura

```
index.html                     Página única (secciones, canvas Chart.js, panel de ajustes)
assets/css/styles.css          Tema oscuro #070b16, responsive, accesible, CSS de impresión
assets/js/data.js              Datos maestros auditados + supuestos ESTIMADO
assets/js/analytics.js         Cartera, BE/objetivos, escenarios, estrés, comisiones, Pala, DCA, FX, auditoría, DEMO
assets/js/risk.js              Volatilidad, drawdown, RSI(14), beta, correlaciones 8×8, VaR, Monte Carlo, scorecard
assets/js/alerts.js            Motor de alertas + dedupe + estado global + Telegram
assets/js/api.js               CoinGecko, Frankfurter, Finnhub, proxy/Twelve Data, caché TTL 60 s
assets/js/storage.js           localStorage (snapshots, alert log, tesis, ajustes, caché), CSV/JSON, sanitizado
assets/js/charts.js            11 gráficos reales Chart.js (tema oscuro / impresión)
assets/js/views.js             Cabecera, KPIs, posiciones, alertas, calendario, tesis, fuentes
assets/js/views_analysis.js    Recuperación, auditoría, escenarios, estrés, FX, DCA, comisiones, Pala
assets/js/views_risk.js        Riesgo, correlaciones, scorecards
assets/js/app.js               Orquestador (estado, refresco 60 s, snapshot por refresco, eventos, exportación)
assets/js/pwa.js               Registro del service worker y botón de instalación
assets/vendor/chart.umd.min.js Chart.js 4.4.7 (local, sin CDN)
manifest.webmanifest · service-worker.js · icons/ (192, 512, 512 maskable)
backend/server.js              Servidor estático + proxy CORS + caché + /api/quotes + cron opcional
tools/make_icons.py            Generador reproducible de los iconos PNG
tests/smoke.test.mjs           Pruebas automáticas
```

## 8. Reglas y criterios que aplica la app

- **Anclaje**: umbrales −10/−15/−20 % = referencia × 0,90/0,85/0,80 (no coste). BTC: ancla 44.064 € → −20 % = 35.251,20 €; soporte 38.191 €. Agregados: Semis −10 % = 200,38 € (−20 % = 178,11 €), Memoria −20 % = 93,82 € (−30 % = 82,09 €), FX +5 % = 1,1212 (+10 % = 1,1746).
- **Liquidez**: con efectivo < 50 € (acciones) o < 100 € (cripto) la acción es siempre `MANTENER / NO COMPRAR POR LIQUIDEZ...`; `COMPRAR` solo aparece con liquidez suficiente, tesis sin disparadores activos, fuera de ventana T-2 y con la comisión y el plan DCA justificados en el texto.
- **Dedupe**: una alerta por activo y nivel cada 4 h; se reemite antes solo si la caída aumenta > 5 pp (acciones/cripto).
- **Efecto divisa**: si EUR/USD ≥ 1,1212 (+5 %), las caídas causadas por el euro se etiquetan `EFECTO DIVISA` y se desglosan en la tabla FX.
- **Tesis**: marcar un disparador cambia el estado a `REEVALUAR TESIS`, prioridad máxima, bloquea el promedio y nunca recomienda comprar.
- **Earnings**: ventana T-2 (≤ 3 días hasta resultados, se pospone la compra y se suprime ruido intradía < 5 %) y T+1 (resumen post-earnings).
- **Fondos**: Fondo Pala Pádel 12,44 € (objetivo 98 €, +9 €/semana, ETA 04/03/2027) es **intocable** y no cuenta como liquidez; Fondo GTA VI (44,46 €) está excluido de todas las sumas; pendientes (Robo Advisor R5, Oro, ATOM, MON; total 68,45 €) no se operan y van fuera de los KPIs de corretaje.
- **BTC**: el valor App (17,51 €) no es el beneficio neto: neto de venta = valor − 1,49 € = 16,02 €; break-even neto real 18,49 € (+5,60 %).
- **Fórmulas**: BE = 1/(1+r) − 1; objetivo real T = (1+T)/(1+r) − 1. Una posición con r = −50 % necesita +100 % para break-even y +140 % para +20 % real.
- **Riesgo**: sin series diarias reales, la volatilidad y la correlación son `ESTIMADO` (supuestos cualitativos de `data.js`) y RSI, beta, drawdown por activo y VaR histórico son `NO CALCULABLE`/`DATO NO DISPONIBLE`. Al cargar histórico (proxy Stooq o Twelve Data), todo pasa a `CALCULADO`.

## 9. Metodología de riesgo

- Volatilidad anualizada = desviación típica de log-retornos diarios × √252.
- RSI(14) de Wilder. Beta = covarianza de retornos simples del activo con SPY / varianza de SPY (requiere ≥ 30 sesiones alineadas).
- VaR paramétrico 95 % (1 día) = valor × 1,645 × σ diaria. VaR histórico 95 % = percentil 5 de retornos diarios de la cartera alineados.
- Monte Carlo: 10.000 caminos, 252 pasos (1 año), movimiento browniano geométrico con drift 0 (sin pronóstico), σ anual de la cartera (corretaje = acciones + efectivo) y `σ diaria × √dt`; semilla fija 42 → resultado reproducible. Percentiles P5/P50/P95. Es una distribución simulada, no una previsión.
- Scorecard por activo (0-100): convicción 40 % (CONFIRMADO), riesgo 20 % (100 − vol %), momentum 10 % (retorno 60 sesiones, solo con serie), valoración 10 % (NO DISPONIBLE sin datos fundamentales; el score se recalcula como PARCIAL), concentración 10 % (1 − peso), liquidez 10 % (ESTIMADO).
- Scorecard de cartera: HHI, N efectivo = 10.000/HHI, Top 1/3/5, exposición sectorial, IA y USD.

## 10. Limitaciones y avisos

- Finnhub gratuito y CoinGecko/Frankfurter tienen límites de tasa; la caché local evita peticiones repetidas en 60 s. El plan gratuito de Twelve Data puede dejar `SPCX` sin serie (no cotiza en todos los proveedores) y la matriz 8×8 real exige las 8 series.
- Stooq puede responder con una verificación anti-bot (HTTP 403 o HTML); en ese caso `/api/history` devuelve un error visible y, si existe `TWELVE_DATA_API_KEY` en el backend, usa Twelve Data como respaldo. Si ninguna fuente responde, se mantienen `ESTIMADO`/`NO CALCULABLE`. El histórico libre de BTC y EUR/USD (CoinGecko y Frankfurter v1, ambos con CORS) se carga directamente desde el navegador, o vía proxy si configuras su URL.
- Los precios de referencia, costes, convicción y tesis son los datos auditados del 24/12/2026; edítalos en `assets/js/data.js` si cambia la auditoría.
- No se usa ningún dato de noticias ni fundamental de valoración: esa columna queda `NO DISPONIBLE` a propósito.
