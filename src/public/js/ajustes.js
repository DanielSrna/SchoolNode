// Ajustes JavaScript
document.addEventListener('DOMContentLoaded', function() {
  if (!document.getElementById('formConfigGeneral')) return;
  cargarConfiguracion();
  cargarEstadisticas();
  cargarInfoAdmin();

  // Subida del logo: al seleccionar el archivo se guarda de inmediato
  const archivoLogo = document.getElementById('cfgLogoArchivo');
  const btnQuitar = document.getElementById('btnQuitarLogo');

  if (archivoLogo) {
    archivoLogo.addEventListener('change', function() {
      const archivo = archivoLogo.files[0];
      if (!archivo) return;
      if (archivo.size > 3 * 1024 * 1024) {
        alertaApp('La imagen es muy grande. Máximo 3 MB.');
        archivoLogo.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = function(e) {
        guardarLogo(e.target.result);
      };
      reader.readAsDataURL(archivo);
    });
  }

  if (btnQuitar) {
    btnQuitar.addEventListener('click', function() {
      guardarLogo('');
    });
  }

  document.getElementById('formConfigGeneral').addEventListener('submit', guardarConfigGeneral);
  document.getElementById('formConfigFacturacion').addEventListener('submit', guardarConfigFacturacion);
  document.getElementById('formCredenciales').addEventListener('submit', cambiarCredenciales);
});

// Guarda el logo (o lo quita con '') y actualiza la vista previa
async function guardarLogo(dataUri) {
  try {
    const response = await fetch('/api/configuracion', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ logoImagen: dataUri }),
    });

    if (response.ok) {
      const config = await response.json();
      document.getElementById('cfgLogoImagen').value = config.logoImagen || '';
      const inputArchivo = document.getElementById('cfgLogoArchivo');
      if (inputArchivo) inputArchivo.value = '';
      mostrarPreviewLogo(config.logoImagen || '');
      actualizarLogoSidebar(config.logoImagen, config.logoEmoji);
      // Invalidar la caché de configuración para que todas las páginas vean el cambio
      try {
        sessionStorage.removeItem('schoolnode-config');
      } catch (error) { /* sin almacenamiento */ }
      alertaApp(
        config.logoImagen
          ? 'Logo actualizado correctamente'
          : 'Logo eliminado. Se usará el emoji por defecto.'
      );
    } else {
      const err = await response.json();
      alertaApp(err.error || 'Error al guardar el logo');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  }
}

// Muestra la imagen en el cuadro de vista previa (o el emoji si no hay imagen)
function mostrarPreviewLogo(dataUri) {
  const span = document.getElementById('logoPreview');
  const img = document.getElementById('logoPreviewImg');
  if (dataUri) {
    span.style.display = 'none';
    img.src = dataUri;
    img.style.display = 'block';
  } else {
    img.style.display = 'none';
    img.src = '';
    span.style.display = 'inline';
  }
}

// Actualiza el logo del sidebar al instante (sin recargar la página)
function actualizarLogoSidebar(dataUri, emoji) {
  const logo = document.getElementById('sidebarLogo');
  if (!logo) return;
  if (dataUri) {
    logo.innerHTML = '';
    logo.style.backgroundColor = 'transparent';
    logo.style.padding = '0';
    logo.style.width = 'auto';
    logo.style.height = 'auto';
    const img = document.createElement('img');
    img.src = dataUri;
    img.alt = 'Logo de la institución';
    img.style.cssText =
      'max-width:90px;max-height:90px;object-fit:contain;border-radius:0.5rem;border:1px solid rgba(0,0,0,0.1);display:block;';
    logo.appendChild(img);
  } else {
    logo.innerHTML = '<span id="sidebarLogoIcon" style="font-size: 1.6rem; line-height: 1;">' + (emoji || '🏫') + '</span>';
    logo.style.backgroundColor = 'var(--color-primario, #0d6efd)';
    logo.style.padding = '';
    logo.style.width = '48px';
    logo.style.height = '48px';
  }
}

async function cargarConfiguracion() {
  try {
    const response = await fetch('/api/configuracion', { credentials: 'same-origin' });
    const config = await response.json();

    document.getElementById('cfgNombre').value = config.nombreInstitucion || '';
    document.getElementById('cfgUbicacion').value = config.ubicacion || '';
    document.getElementById('cfgNit').value = config.nit || '';
    document.getElementById('cfgTelefono').value = config.telefono || '';
    document.getElementById('cfgEmail').value = config.email || '';
    document.getElementById('cfgColor').value = config.colorPrimario || '#0d6efd';

    // Logo: imagen subida o emoji por defecto
    if (config.logoImagen) {
      document.getElementById('cfgLogoImagen').value = config.logoImagen;
      mostrarPreviewLogo(config.logoImagen);
    } else {
      document.getElementById('logoPreview').textContent = config.logoEmoji || '🏫';
    }

    if (config.facturacion) {
      document.getElementById('cfgPrefijo').value = config.facturacion.prefijoFactura || 'FAC';
      document.getElementById('cfgRegimen').value = config.facturacion.regimen || 'Simplificado';
      document.getElementById('cfgResolucion').value = config.facturacion.resolucionDIAN || '';
      document.getElementById('cfgPieFactura').value = config.facturacion.pieFactura || '';
    }
  } catch (error) {
    console.error('Error cargando configuración:', error);
  }
}

async function cargarEstadisticas() {
  try {
    const [est, cursos, aulas, matriculas] = await Promise.all([
      fetch('/api/estudiantes', { credentials: 'same-origin' }).then(r => r.json()),
      fetch('/api/cursos', { credentials: 'same-origin' }).then(r => r.json()),
      fetch('/api/aulas', { credentials: 'same-origin' }).then(r => r.json()),
      fetch('/api/matriculas', { credentials: 'same-origin' }).then(r => r.json()),
    ]);

    document.getElementById('statEstudiantes').textContent = est.total || 0;
    document.getElementById('statCursos').textContent = cursos.length;
    document.getElementById('statAulas').textContent = aulas.length;
    document.getElementById('statMatriculas').textContent = matriculas.length;
    document.getElementById('ultimaActualizacion').textContent = new Date().toLocaleDateString('es-CO');
  } catch (error) {
    console.error('Error cargando estadísticas:', error);
  }
}

async function cargarInfoAdmin() {
  try {
    const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
    const data = await response.json();
    document.getElementById('adminEmailActual').value = data.email;
  } catch (error) {
    console.error('Error:', error);
  }
}

async function guardarConfigGeneral(e) {
  e.preventDefault();
  const data = {
    nombreInstitucion: document.getElementById('cfgNombre').value,
    ubicacion: document.getElementById('cfgUbicacion').value,
    nit: document.getElementById('cfgNit').value,
    telefono: document.getElementById('cfgTelefono').value,
    email: document.getElementById('cfgEmail').value,
    colorPrimario: document.getElementById('cfgColor').value,
    logoImagen: document.getElementById('cfgLogoImagen').value,
  };

  try {
    const response = await fetch('/api/configuracion', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    if (response.ok) {
      // Invalidar la caché de configuración antes de recargar
      try {
        sessionStorage.removeItem('schoolnode-config');
      } catch (error) { /* sin almacenamiento */ }
      alertaApp('Configuración guardada exitosamente. Recargando...');
      // Recargar la página para que se apliquen los cambios en el header
      setTimeout(() => location.reload(), 800);
    } else {
      const err = await response.json();
      alertaApp(err.error || 'Error al guardar');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  }
}

async function guardarConfigFacturacion(e) {
  e.preventDefault();
  const data = {
    facturacion: {
      prefijoFactura: document.getElementById('cfgPrefijo').value,
      regimen: document.getElementById('cfgRegimen').value,
      resolucionDIAN: document.getElementById('cfgResolucion').value,
      pieFactura: document.getElementById('cfgPieFactura').value,
    },
  };

  try {
    const response = await fetch('/api/configuracion', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    if (response.ok) {
      alertaApp('Configuración de facturación guardada');
    } else {
      const err = await response.json();
      alertaApp(err.error || 'Error al guardar');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  }
}

async function cambiarCredenciales(e) {
  e.preventDefault();
  const nuevoEmail = document.getElementById('adminNuevoEmail').value;
  const nuevaPassword = document.getElementById('adminNuevaPassword').value;

  if (!nuevoEmail && !nuevaPassword) {
    alertaApp('Ingresa al menos un cambio (email o contraseña)');
    return;
  }

  if (!(await confirmarApp('¿Confirmar cambio de credenciales?'))) return;

  try {
    const response = await fetch('/api/configuracion/cambiar-credenciales', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nuevoEmail, nuevaPassword }),
    });

    if (response.ok) {
      alertaApp('Credenciales actualizadas. Vuelve a iniciar sesión.');
      setTimeout(() => {
        window.location.href = '/api/auth/logout';
      }, 1500);
    } else {
      const err = await response.json();
      alertaApp(err.error || 'Error al cambiar credenciales');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  }
}
