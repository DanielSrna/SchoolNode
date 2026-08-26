// Login form handler
document.addEventListener('DOMContentLoaded', function() {
  const loginForm = document.getElementById('loginForm');

  if (loginForm) {
    loginForm.addEventListener('submit', async function(e) {
      e.preventDefault();

      const email = document.getElementById('email').value;
      const password = document.getElementById('password').value;

      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });

        const data = await response.json();

        if (response.ok) {
          // Login exitoso - redirigir según el rol del usuario
          const usuario = data.usuario;
          if (usuario.rol === 'admin') {
            window.location.href = '/dashboard';
          } else {
            // Empleado: redirigir a una sección que pueda ver
            window.location.href = '/estudiantes';
          }
        } else {
          alertaApp(data.error || 'Error al iniciar sesión');
        }
      } catch (error) {
        console.error('Error:', error);
        alertaApp('Error de conexión con el servidor');
      }
    });
  }
});

// Ingreso rápido con las credenciales de administrador de demostración:
// llena el formulario y lo envía por el mismo flujo normal del login.
function loginRapido() {
  const email = document.getElementById('email');
  const password = document.getElementById('password');
  const loginForm = document.getElementById('loginForm');

  if (!email || !password || !loginForm) return;

  email.value = 'admin@schoolnode.com';
  password.value = 'Admin123!';

  loginForm.requestSubmit();
}

// ============================================================
// RECUPERACIÓN DE CONTRASEÑA (2 pasos: código → nueva contraseña)
// ============================================================
document.addEventListener('DOMContentLoaded', function () {
  const btnOlvide = document.getElementById('btnOlvidePassword');
  const loginForm = document.getElementById('loginForm');
  const recForm = document.getElementById('recuperacionForm');
  if (!btnOlvide || !recForm || !loginForm) return;

  let correoRecuperacion = '';

  btnOlvide.addEventListener('click', function () {
    loginForm.classList.add('d-none');
    btnOlvide.classList.add('d-none');
    recForm.classList.remove('d-none');
    document.getElementById('pasoRecuperacion1').classList.remove('d-none');
    document.getElementById('pasoRecuperacion2').classList.add('d-none');
  });

  document.getElementById('btnVolverLogin').addEventListener('click', function () {
    recForm.classList.add('d-none');
    loginForm.classList.remove('d-none');
    btnOlvide.classList.remove('d-none');
  });

  // Paso 1: enviar código al correo
  document.getElementById('btnSolicitarCodigo').addEventListener('click', async function () {
    const email = document.getElementById('recEmail').value.trim();
    if (!email) {
      alertaApp('Ingresa tu correo electrónico');
      return;
    }

    const btn = this;
    btn.disabled = true;
    try {
      const response = await fetch('/api/auth/solicitar-recuperacion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await response.json().catch(() => null);
      if (response.ok) {
        correoRecuperacion = email;
        document.getElementById('pasoRecuperacion1').classList.add('d-none');
        document.getElementById('pasoRecuperacion2').classList.remove('d-none');
      } else {
        alertaApp(data && data.error ? data.error : 'Error al enviar el código');
      }
    } catch (error) {
      console.error('Error:', error);
      alertaApp('Error de conexión');
    } finally {
      btn.disabled = false;
    }
  });

  // Paso 2: confirmar código y nueva contraseña
  recForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    const codigo = document.getElementById('recCodigo').value.trim();
    const nuevaPassword = document.getElementById('recPassword').value;

    if (!correoRecuperacion || !codigo || nuevaPassword.length < 8) {
      alertaApp('Completa el código y una contraseña de al menos 8 caracteres');
      return;
    }

    try {
      const response = await fetch('/api/auth/confirmar-recuperacion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: correoRecuperacion, codigo, nuevaPassword }),
      });
      const data = await response.json().catch(() => null);
      if (response.ok) {
        alertaApp('Contraseña restablecida. Ya puedes iniciar sesión con tu nueva contraseña.');
        // Volver al login
        recForm.classList.add('d-none');
        loginForm.classList.remove('d-none');
        btnOlvide.classList.remove('d-none');
        document.getElementById('password').value = nuevaPassword;
      } else {
        alertaApp(data && data.error ? data.error : 'No se pudo restablecer la contraseña');
      }
    } catch (error) {
      console.error('Error:', error);
      alertaApp('Error de conexión');
    }
  });
});
