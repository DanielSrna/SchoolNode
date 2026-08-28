// auth-manager.js - Manejo automático de tokens JWT
// Este script se encarga de:
// 1. Refrescar el access token automáticamente antes de que expire
// 2. Manejar errores 401 reintentando una vez después de un refresh
// 3. Redirigir al login de inmediato cuando la sesión terminó de verdad
//    (antes las secciones quedaban en blanco sin avisar al usuario)

(function() {
  'use strict';

  const REFRESH_INTERVAL = 13 * 60 * 1000; // Refrescar cada 13 min (antes de los 15 de vida)
  const IDLE_REFRESH = 15 * 60 * 1000; // Si pasan 15 min sin actividad, refrescar igual

  let refreshTimer = null;
  let activityTimer = null;
  let isRefreshing = false;
  let refreshPromise = null;
  let redirigiendo = false;

  // Rutas de autenticación: nunca se reintentan ni redirigen (evita bucles)
  const URLS_AUTH = ['/api/auth/refresh', '/api/auth/login', '/api/auth/logout'];

  function esRutaAutenticacion(url) {
    if (!url) return false;
    const ruta = String(url).split('?')[0].split('#')[0];
    return URLS_AUTH.some((u) => ruta === u || ruta.endsWith(u));
  }

  // Páginas públicas: ahí un 401 (ej. /api/configuracion en el login) es
  // normal y NO debe provocar refresh ni redirección.
  function enPaginaProtegida() {
    return Boolean(document.getElementById('sidebar'));
  }

  // Refresca el access token usando el refresh token (vía cookie).
  // Single-flight: si ya hay un refresh en curso, se reutiliza su resultado.
  async function refreshAccessToken() {
    if (isRefreshing) return refreshPromise;

    isRefreshing = true;
    refreshPromise = (async () => {
      try {
        const response = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
        });
        return response.ok;
      } catch (error) {
        console.error('[Auth] Error al refrescar token:', error);
        return false;
      } finally {
        isRefreshing = false;
      }
    })();

    return refreshPromise;
  }

  // Sesión terminada: limpiar cookies en el servidor y volver al login.
  function redirigirAlLogin() {
    if (redirigiendo) return;
    redirigiendo = true;
    // GET /api/auth/logout limpia las cookies (httpOnly: JS no puede) y
    // redirige a /login. replace evita que el botón "atrás" vuelva a la
    // página muerta.
    window.location.replace('/api/auth/logout');
  }

  // Intercepta fetch para manejar 401 con un reintento tras refresh.
  // Si el refresh falla, la sesión terminó: redirige al login.
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    let response = await originalFetch.apply(this, args);

    const [url] = args;
    if (response.status === 401 && enPaginaProtegida() && !esRutaAutenticacion(url)) {
      const refreshed = await refreshAccessToken();
      if (refreshed) {
        // Reintentar la petición original con el access token nuevo
        response = await originalFetch.apply(this, args);
      } else {
        redirigirAlLogin();
      }
    }

    return response;
  };

  // Refresco preventivo periódico: mantiene la sesión viva mientras la
  // pestaña está abierta, incluso sin interacción.
  function scheduleRefresh() {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(async () => {
      const success = await refreshAccessToken();
      if (success) scheduleRefresh();
    }, REFRESH_INTERVAL);
  }

  // Refresco por inactividad: al volver a la pestaña tras un rato, renueva
  // la sesión (el servidor la acepta hasta 7 días con la rotación interna).
  function resetActivityTimer() {
    if (activityTimer) clearTimeout(activityTimer);
    activityTimer = setTimeout(() => {
      refreshAccessToken().then((success) => {
        if (success) scheduleRefresh();
      });
    }, IDLE_REFRESH);
  }

  function init() {
    if (!enPaginaProtegida()) return;

    // Verificar si hay sesión activa haciendo una petición a /api/auth/me
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((response) => {
        if (response.ok) {
          scheduleRefresh();
        } else if (response.status === 401) {
          // Sin sesión en una página protegida: directo al login
          redirigirAlLogin();
        }
      })
      .catch((err) => {
        console.warn('[Auth] No se pudo verificar la sesión:', err);
      });
  }

  // Escuchar actividad del usuario
  ['mousedown', 'keydown', 'scroll', 'touchstart'].forEach((event) => {
    document.addEventListener(event, resetActivityTimer, { passive: true });
  });

  // Inicializar cuando el DOM esté listo
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
