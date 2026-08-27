// Usuario JavaScript - Cambio de correo y contraseña con verificación por email
// Flujo: 1) se solicita el cambio → llega un código de 6 dígitos al correo
//        2) el usuario ingresa el código → el cambio se aplica
document.addEventListener('DOMContentLoaded', async function () {
  if (!document.getElementById('usuarioNombre')) return;
  await cargarInfoUsuario();
});

async function cargarInfoUsuario() {
  try {
    const response = await fetch('/api/auth/me');
    if (response.ok) {
      const data = await response.json();
      document.getElementById('usuarioNombre').textContent = data.nombre;
      document.getElementById('usuarioEmail').textContent = data.email;
      document.getElementById('usuarioRol').textContent = data.rol.toUpperCase();
    }
  } catch (error) {
    console.error('Error cargando info de usuario:', error);
  }
}

// Pide el código recibido por correo y lo envía al servidor para confirmar
async function confirmarConCodigo() {
  const codigo = await solicitarApp(
    'Ingresa el código de 6 dígitos que llegó a tu correo:',
    '',
    { placeholder: '000000', soloNumeros: true }
  );
  if (!codigo) return false;

  const response = await fetch('/api/auth/confirmar-cambio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ codigo: codigo.trim() }),
  });

  const data = await response.json();
  if (response.ok) {
    alertaApp(data.mensaje);
    if (data.cerrarSesion) {
      window.location.href = '/login';
      return true;
    }
    await cargarInfoUsuario();
    return true;
  }

  alertaApp(data.error || (data.errores && data.errores[0].msg) || 'Código inválido');
  return false;
}

async function cambiarEmail() {
  const nuevoEmail = document.getElementById('nuevoEmail').value.trim();

  if (!nuevoEmail || !nuevoEmail.includes('@')) {
    alertaApp('Por favor ingresa un correo válido');
    return;
  }

  if (!(await confirmarApp(`¿Enviar código de verificación a "${nuevoEmail}"?`))) {
    return;
  }

  try {
    const response = await fetch('/api/auth/cambiar-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nuevoEmail }),
    });

    const data = await response.json();
    if (response.ok) {
      alertaApp(data.mensaje);
      if (await confirmarConCodigo()) {
        document.getElementById('nuevoEmail').value = '';
      }
    } else {
      alertaApp(data.error || (data.errores && data.errores[0].msg) || 'Error al solicitar el cambio');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  }
}

async function cambiarPassword() {
  const passwordActual = document.getElementById('passwordActual').value;
  const nuevaPassword = document.getElementById('nuevaPassword').value;

  if (!passwordActual) {
    alertaApp('Ingresa tu contraseña actual');
    return;
  }
  if (!nuevaPassword || nuevaPassword.length < 8) {
    alertaApp('La nueva contraseña debe tener al menos 8 caracteres');
    return;
  }

  if (!(await confirmarApp('¿Enviar código de verificación a tu correo actual?'))) {
    return;
  }

  try {
    const response = await fetch('/api/auth/cambiar-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passwordActual, nuevaPassword }),
    });

    const data = await response.json();
    if (response.ok) {
      alertaApp(data.mensaje);
      if (await confirmarConCodigo()) {
        document.getElementById('passwordActual').value = '';
        document.getElementById('nuevaPassword').value = '';
      }
    } else {
      alertaApp(data.error || (data.errores && data.errores[0].msg) || 'Error al solicitar el cambio');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  }
}
