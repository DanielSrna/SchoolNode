// config-loader.js - Carga la configuración institucional en toda la app.
// La configuración se cachea en sessionStorage para evitar el "flash" del
// logo por defecto y las descargas repetidas del logo en cada página.

(function () {
  'use strict';

  const CLAVE_CACHE = 'schoolnode-config';

  function aplicarConfig(config) {
    if (!config) return;

    // Header
    const headerNombre = document.getElementById('headerNombreInstitucion');
    if (headerNombre) headerNombre.textContent = config.nombreInstitucion || 'SchoolNode';

    const headerUbicacion = document.getElementById('headerUbicacion');
    if (headerUbicacion) headerUbicacion.textContent = config.ubicacion || '';

    // Logo: imagen subida por la institución (prioridad) o emoji
    const logo = document.getElementById('sidebarLogo');
    const logoIcon = document.getElementById('sidebarLogoIcon');
    if (logo) {
      if (config.logoImagen) {
        // Imagen real: la caja se adapta al tamaño natural de la imagen
        logo.innerHTML = '';
        logo.style.backgroundColor = 'transparent';
        logo.style.padding = '0';
        logo.style.width = 'auto';
        logo.style.height = 'auto';
        const img = document.createElement('img');
        img.src = config.logoImagen;
        img.alt = 'Logo de la institución';
        img.style.maxWidth = '90px';
        img.style.maxHeight = '90px';
        img.style.objectFit = 'contain';
        img.style.borderRadius = '0.5rem';
        img.style.border = '1px solid rgba(0, 0, 0, 0.1)';
        img.style.display = 'block';
        logo.appendChild(img);
      } else if (logoIcon) {
        // Restaurar el emoji en la caja original
        logo.innerHTML =
          '<span id="sidebarLogoIcon" style="font-size: 1.6rem; line-height: 1;">' +
          (config.logoEmoji || '🏫') +
          '</span>';
        logo.style.backgroundColor = '';
        logo.style.padding = '';
        logo.style.width = '48px';
        logo.style.height = '48px';
      }
    }

    // Color primario
    if (config.colorPrimario) {
      document.documentElement.style.setProperty('--color-primario', config.colorPrimario);

      // Actualizar logo del sidebar (solo si no es una imagen: ahí no se pinta fondo)
      const logo = document.getElementById('sidebarLogo');
      if (logo && !logo.querySelector('img')) {
        logo.style.backgroundColor = config.colorPrimario;
      }

      // Actualizar botones primary
      document.querySelectorAll('.btn-primary').forEach((btn) => {
        if (!btn.classList.contains('btn-outline-primary')) {
          btn.style.backgroundColor = config.colorPrimario;
          btn.style.borderColor = config.colorPrimario;
        }
      });
    }

    // Título de la página
    const titulo = document.title.split(' - ')[0];
    const nombreInst = config.nombreInstitucion || 'SchoolNode';
    document.title = `${titulo} - ${nombreInst}`;
  }

  // 1. Aplicar la configuración cacheadas al instante (sin flash)
  try {
    const cache = sessionStorage.getItem(CLAVE_CACHE);
    if (cache) aplicarConfig(JSON.parse(cache));
  } catch (error) {
    /* cache corrupto: se ignora */
  }

  // 2. Refrescar desde el servidor y actualizar la caché
  fetch('/api/configuracion', { credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((config) => {
      if (config) {
        try {
          sessionStorage.setItem(CLAVE_CACHE, JSON.stringify(config));
        } catch (error) {
          /* almacenamiento lleno: se ignora */
        }
        aplicarConfig(config);
      }
    })
    .catch((err) => console.warn('No se pudo cargar configuración:', err));
})();
