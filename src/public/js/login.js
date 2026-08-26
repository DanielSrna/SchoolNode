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
