// registro.js - Registro público de estudiantes (sin sesión)
let matriculaRegistrada = null;

document.addEventListener('DOMContentLoaded', function () {
  cargarCursos();

  const form = document.getElementById('formRegistro');
  if (form) {
    form.addEventListener('submit', registrarEstudiante);
  }

  // Si la página se abrió con ?cancelado=1 (Stripe), mostrar un aviso
  if (new URLSearchParams(window.location.search).get('cancelado') === '1') {
    alertaApp('El pago fue cancelado. Puedes intentarlo de nuevo en cualquier momento.');
  }
});

async function cargarCursos() {
  try {
    const response = await fetch('/api/publico/cursos');
    const cursos = await response.json();
    const select = document.getElementById('regCurso');
    select.innerHTML = '<option value="">Selecciona un curso...</option>';
    cursos.forEach((curso) => {
      const option = document.createElement('option');
      option.value = curso._id;
      option.textContent = `${curso.nombre} - $${curso.precio.toLocaleString('es-CO')} (${curso.duracion})`;
      select.appendChild(option);
    });
  } catch (error) {
    console.error('Error cargando cursos:', error);
    document.getElementById('regCurso').innerHTML =
      '<option value="">No se pudieron cargar los cursos</option>';
  }
}

async function registrarEstudiante(e) {
  e.preventDefault();

  const data = {
    nombre: document.getElementById('regNombre').value.trim(),
    apellido: document.getElementById('regApellido').value.trim(),
    cedula: document.getElementById('regCedula').value.trim(),
    email: document.getElementById('regEmail').value.trim(),
    telefono: document.getElementById('regTelefono').value.trim(),
    fechaNacimiento: document.getElementById('regFechaNacimiento').value || undefined,
    cursoId: document.getElementById('regCurso').value,
  };

  if (!data.nombre || !data.apellido || !data.cedula || !data.cursoId) {
    alertaApp('Completa los campos obligatorios (nombre, apellido, cédula y curso)');
    return;
  }

  const btn = document.getElementById('btnRegistrar');
  btn.disabled = true;
  btn.textContent = 'Registrando...';

  try {
    const response = await fetch('/api/publico/registro', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    const result = await response.json().catch(() => null);

    if (response.ok) {
      matriculaRegistrada = result;

      // Llenar el panel de éxito
      document.getElementById('exitoEstudiante').textContent =
        `${result.estudiante.nombre} ${result.estudiante.apellido}`;
      document.getElementById('exitoCurso').textContent =
        `${result.curso.nombre} (${result.curso.duracion})`;
      document.getElementById('exitoAula').textContent = result.aula.numero;
      document.getElementById('exitoSaldo').textContent =
        `$${result.saldo.toLocaleString('es-CO')}`;

      // Ocultar el formulario y mostrar el éxito
      document.getElementById('tarjetaFormulario').classList.add('d-none');
      document.getElementById('tarjetaExito').classList.remove('d-none');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      alertaApp(result && result.error ? result.error : 'Error al registrarte');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión. Intenta de nuevo.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Registrarme';
  }
}

// Inicia el pago en línea del saldo de la matrícula
async function pagarEnLinea() {
  if (!matriculaRegistrada) return;

  const btn = document.getElementById('btnPagarLinea');
  btn.disabled = true;
  btn.innerHTML = 'Abriendo pago...';

  try {
    const response = await fetch('/api/publico/pagar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matriculaId: matriculaRegistrada.matriculaId }),
    });
    const data = await response.json().catch(() => null);

    if (response.ok) {
      if (data.modo === 'stripe' && data.url) {
        // Pasarela real: redirigir a Stripe
        window.location.href = data.url;
      } else if (data.modo === 'simulacion') {
        // Modo de prueba: confirmar directamente la simulación
        if (!(await confirmarApp(
          'Estás en modo de prueba (sin dinero real).\n¿Confirmar el pago simulado de la matrícula?'
        ))) {
          btn.disabled = false;
          btn.innerHTML = 'Pagar en línea';
          return;
        }
        const resConf = await fetch('/api/publico/confirmar-simulacion', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ matriculaId: matriculaRegistrada.matriculaId }),
        });
        if (resConf.ok) {
          window.location.href = '/registro/exito';
        } else {
          const err = await resConf.json();
          alertaApp(err.error || 'Error al confirmar el pago');
        }
      }
    } else {
      alertaApp(data && data.error ? data.error : 'Error al iniciar el pago');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Pagar en línea';
  }
}
