// NEXUS ENGINE v5.0 — Registro de Service Worker e instalación PWA
export function initPwa() {
  const btn = document.getElementById('btnInstall');
  const swStatus = document.getElementById('swStatus');
  const standalone = Boolean(
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
    || window.navigator.standalone === true,
  );
  let deferredPrompt = null;

  const register = () => {
    if (!('serviceWorker' in navigator)) {
      if (swStatus) swStatus.textContent = 'Service Worker no soportado por este navegador.';
      return;
    }
    navigator.serviceWorker.register('./service-worker.js')
      .then(() => { if (swStatus) swStatus.textContent = 'PWA activa · Service Worker registrado.'; })
      .catch((err) => {
        if (swStatus) swStatus.textContent = `Service Worker no registrado (${err?.message || 'requiere HTTPS o localhost'}).`;
      });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (btn && !standalone) btn.hidden = false;
  });

  if (btn) {
    btn.addEventListener('click', async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        try { await deferredPrompt.userChoice; } catch (_) { /* ignorar */ }
        deferredPrompt = null;
        btn.hidden = true;
      } else {
        window.alert('Para instalar la app: abre el menú del navegador y elige "Instalar aplicación" (Chrome/Edge) o "Añadir a pantalla de inicio" (Safari en iOS). Debe servirse por HTTPS o localhost.');
      }
    });
  }

  window.addEventListener('appinstalled', () => { if (btn) btn.hidden = true; });
  if (standalone && btn) btn.hidden = true;

  return { register };
}
