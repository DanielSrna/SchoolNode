// pruebas.js - Menú maestro de desarrollo (solo DEMO_MODE)
(function () {
  'use strict';

  const panel = () => document.getElementById('panelPruebas');
  const btnAbrir = () => document.getElementById('btnAbrirPanelPruebas');

  // ---------- Consola ----------
  function logConsola(tipo, texto) {
    const consola = document.getElementById('demoConsola');
    if (!consola) return;
    const ahora = new Date().toLocaleTimeString('es-CO', { hour12: false });
    const div = document.createElement('div');
    div.className = `consola-linea consola-${tipo}`;
    div.innerHTML = `<span class="consola-hora">${ahora}</span> <span class="consola-texto">${texto}</span>`;
    consola.appendChild(div);
    consola.scrollTop = consola.scrollHeight;
  }

  window.limpiarConsola = function () {
    const consola = document.getElementById('demoConsola');
    if (!consola) return;
    consola.innerHTML = '';
    logConsola('info', 'Consola limpiada. Selecciona una acción.');
  };

  window.copiarConsola = async function () {
    const consola = document.getElementById('demoConsola');
    if (!consola) return;
    const texto = Array.from(consola.querySelectorAll('.consola-linea'))
      .map((l) => l.textContent.trim())
      .join('\n');
    try {
      await navigator.clipboard.writeText(texto);
      logConsola('ok', 'Consola copiada al portapapeles.');
    } catch (e) {
      logConsola('error', 'No se pudo copiar: ' + e.message);
    }
  };

  function abrirCerrar(abrir) {
    if (panel()) panel().classList.toggle('mostrar', abrir);
    if (btnAbrir()) btnAbrir().style.display = abrir ? 'none' : 'flex';
  }

  document.addEventListener('DOMContentLoaded', function () {
    const abrir = document.getElementById('btnAbrirPanelPruebas');
    const cerrar = document.getElementById('btnCerrarPanelPruebas');
    if (abrir) abrir.addEventListener('click', () => { abrirCerrar(true); cargarMatriculasDemo(); });
    if (cerrar) cerrar.addEventListener('click', () => abrirCerrar(false));
    if (document.getElementById('demoMatriculaSelect')) {
      cargarMatriculasDemo();
      logConsola('info', 'Menú listo para probar. Selecciona una acción.');
    }
  });

  // Carga las matrículas en el selector de prueba (estudiante, curso y estado)
  let matriculasDemoCache = [];
  let seleccionDemoAnterior = '';

  async function cargarMatriculasDemo() {
    const select = document.getElementById('demoMatriculaSelect');
    if (!select) return;
    seleccionDemoAnterior = select.value || '';
    try {
      const res = await fetch('/api/matriculas?limit=100');
      const data = await res.json();
      const matriculas = data.matriculas || [];
      matriculasDemoCache = matriculas.map((m) => ({
        id: m._id,
        texto: `${m.estudiante ? `${m.estudiante.nombre} ${m.estudiante.apellido}` : 'Estudiante eliminado'} — ${m.curso ? m.curso.nombre : 'Curso eliminado'} [${m.estado}]`,
        estado: m.estado,
      }));
      pintarSelectMatriculas((document.getElementById('demoMatriculaBuscar') || {}).value || '');
    } catch (e) {
      select.innerHTML = '<option value="">Error cargando matrículas</option>';
    }
  }

  // El placeholder (value "") evita que las acciones se disparen sobre la
  // primera matrícula sin que el usuario elija una explícitamente.
  function pintarSelectMatriculas(filtro) {
    const select = document.getElementById('demoMatriculaSelect');
    if (!select) return;
    const termino = (filtro || '').toLowerCase();
    const visibles = matriculasDemoCache.filter(
      (m) => !termino || m.texto.toLowerCase().includes(termino)
    );
    select.innerHTML = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = visibles.length ? 'Selecciona una matrícula...' : 'Sin resultados';
    select.appendChild(placeholder);
    visibles.forEach((m) => {
      const option = document.createElement('option');
      option.value = m.id;
      option.textContent = m.texto;
      select.appendChild(option);
    });
    // Restaurar la selección previa si sigue existiendo
    if (seleccionDemoAnterior) {
      const existe = visibles.some((m) => m.id === seleccionDemoAnterior);
      if (existe) select.value = seleccionDemoAnterior;
    }
  }

  // Buscador del selector de matrículas
  document.addEventListener('DOMContentLoaded', function () {
    const buscar = document.getElementById('demoMatriculaBuscar');
    if (buscar) {
      buscar.addEventListener('input', () => pintarSelectMatriculas(buscar.value));
    }
  });

  const matriculaSeleccionada = () => {
    const select = document.getElementById('demoMatriculaSelect');
    return select ? select.value : '';
  };

  async function pedir(url, opciones = {}) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...opciones,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const mensaje =
        (data && data.error) ||
        (data && data.errores && data.errores.map((e) => e.msg || e).join('; ')) ||
        `HTTP ${res.status}`;
      throw new Error(mensaje);
    }
    return data;
  }

  // ---------- A. CORREOS ----------
  window.pruebaVerCodigo = async function () {
    logConsola('info', 'Consultando el último código generado...');
    try {
      const res = await fetch('/api/pruebas/ultimo-codigo');
      const data = await res.json();
      if (!data.codigo) {
        logConsola('error', 'Aún no hay códigos. Envía un correo tipo "Código" o dispara un cambio de credenciales.');
        return;
      }
      logConsola('ok', `Último código: ${data.codigo} (para ${data.para})`);
      logConsola('okinfo', `Generado: ${new Date(data.fecha).toLocaleString('es-CO')}`);
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  window.pruebaVerCorreos = async function () {
    logConsola('info', 'Consultando historial de correos...');
    try {
      const res = await fetch('/api/pruebas/correos');
      const correos = await res.json();
      if (!correos.length) {
        logConsola('error', 'No hay correos registrados en esta sesión demo.');
        return;
      }
      logConsola('ok', `${correos.length} correos registrados en total.`);
      correos.slice(0, 8).forEach((c) => {
        const detalle = c.codigo ? ` | CÓDIGO: ${c.codigo}` : '';
        logConsola(
          'okinfo',
          `${c.para} → ${c.asunto}${detalle} (${new Date(c.createdAt).toLocaleTimeString('es-CO', { hour12: false })})`
        );
      });
      if (correos.length > 8) logConsola('info', `... y ${correos.length - 8} más.`);
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  window.pruebaEnviarCorreo = async function (tipo) {
    const para = document.getElementById('demoCorreoDestino').value.trim();
    if (!para) {
      logConsola('error', 'Escribe un destinatario primero (puede ser cualquier correo).');
      return;
    }
    const tipos = { codigo: 'Código', recordatorio: 'Recordatorio', 'confirmacion-pago': 'Confirmación de pago', credenciales: 'Credenciales' };
    logConsola('info', `Enviando correo de tipo "${tipos[tipo] || tipo}" a ${para}...`);
    try {
      const data = await pedir('/api/pruebas/enviar-correo', {
        body: JSON.stringify({ para, tipo }),
      });
      logConsola('ok', `Correo enviado a ${data.para}`);
      logConsola('okinfo', `Asunto: ${data.asunto}`);
      logConsola('info', 'Revisa la bandeja o el historial del panel.');
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  // ---------- B. PAGOS / STRIPE ----------
  const leerMontoPago = () => document.getElementById('demoMontoPago').value;

  window.pruebaWebhook = async function () {
    const matriculaId = matriculaSeleccionada();
    const monto = leerMontoPago();
    if (!matriculaId || !monto) {
      logConsola('error', 'Selecciona una matrícula y escribe el monto.');
      return;
    }
    logConsola('info', `Disparando webhook checkout.session.completed (matrícula ${matriculaId}, $${parseFloat(monto).toLocaleString('es-CO')})...`);
    try {
      const data = await pedir('/api/pruebas/webhook-stripe', {
        body: JSON.stringify({ matriculaId, monto: parseFloat(monto) }),
      });
      logConsola('ok', `Webhook procesado ✓ — pagos registrados: ${data.pagosRegistrados}`);
      logConsola('okinfo', `Total pagado: $${data.totalPagado.toLocaleString('es-CO')}`);
      logConsola('info', data.nota);
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  window.pruebaSimularPago = async function () {
    const matriculaId = matriculaSeleccionada();
    const monto = leerMontoPago();
    if (!matriculaId || !monto) {
      logConsola('error', 'Selecciona una matrícula y escribe el monto.');
      return;
    }
    logConsola('info', `Simulando pago de $${parseFloat(monto).toLocaleString('es-CO')} en matrícula ${matriculaId}...`);
    try {
      const data = await pedir('/api/pruebas/simular-pago', {
        body: JSON.stringify({ matriculaId, monto: parseFloat(monto) }),
      });
      logConsola('ok', `Pago simulado ✓ — total pagado: $${data.totalPagado.toLocaleString('es-CO')}`);
      logConsola('okinfo', `Saldo pendiente: $${data.saldoPendiente.toLocaleString('es-CO')}`);
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  // ---------- C. TIEMPO / MOROSIDAD ----------
  window.pruebaForzarVencimiento = async function () {
    const matriculaId = matriculaSeleccionada();
    if (!matriculaId) {
      logConsola('error', 'Selecciona una matrícula para forzar su vencimiento.');
      return;
    }
    logConsola('info', `Forzando vencimiento de matrícula ${matriculaId} al pasado...`);
    try {
      const data = await pedir('/api/pruebas/forzar-vencimiento', {
        body: JSON.stringify({ matriculaId }),
      });
      logConsola('ok', `Vencimiento forzado ✓ — nueva fecha: ${new Date(data.fechaVencimiento).toLocaleDateString('es-CO')}`);
      logConsola('okinfo', `Estado resultante: ${data.estado.toUpperCase()} | Saldo: $${data.saldoPendiente.toLocaleString('es-CO')}`);
      logConsola(data.estado === 'activa' ? 'error' : 'info', data.nota);
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  // Resumen de la base de datos (conteos en vivo)
  window.pruebaResumenDatos = async function () {
    logConsola('info', '════ RESUMEN DE LA BASE ════');
    logConsola('info', 'Consultando conteos de estudiantes, cursos, aulas, matrículas e ingresos...');
    try {
      const data = await pedir('/api/pruebas/resumen', { method: 'GET' });
      const totalMatriculas =
        data.matriculasActivas +
        data.matriculasVencidas +
        data.matriculasMorosas +
        data.matriculasCanceladas;
      logConsola('ok', `Estudiantes: ${data.totalEstudiantes} | Cursos: ${data.totalCursos} | Aulas: ${data.totalAulas}`);
      logConsola('okinfo', `Matrículas — 🟢 activas: ${data.matriculasActivas} | 🟡 vencidas: ${data.matriculasVencidas} | 🔴 morosas: ${data.matriculasMorosas} | canceladas: ${data.matriculasCanceladas}`);
      logConsola('okinfo', `Total matrículas: ${totalMatriculas} | Ingresos registrados: $${(data.ingresosTotales || 0).toLocaleString('es-CO')}`);
      logConsola('okinfo', `Usuarios: ${data.totalUsuarios} | Notificaciones: ${data.totalNotificaciones}`);
      logConsola('info', 'Este es el mismo dato que muestra el dashboard, pero con todos los estados.');
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  window.pruebaCrearMatricula = async function (estado) {
    logConsola('info', `Creando matrícula de prueba en estado "${estado}"...`);
    try {
      const data = await pedir('/api/pruebas/crear-matricula-demo', {
        body: JSON.stringify({ estado }),
      });
      logConsola('ok', `Matrícula ${estado} creada ✓`);
      logConsola('okinfo', `Estudiante: ${data.estudiante} | Curso: ${data.curso}`);
      logConsola('okinfo', `Saldo: $${data.saldo.toLocaleString('es-CO')} | ID: ${data.matriculaId}`);
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  // ---------- D. SEGURIDAD ----------
  window.pruebaRotacion = async function () {
    logConsola('info', 'Ejecutando demostración de rotación de tokens (usuario temporal)...');
    try {
      const data = await pedir('/api/pruebas/rotacion-demo');
      logConsola('ok', data.rotacion);
      logConsola('ok', data.reusoTokenViejo);
      logConsola('info', 'El usuario temporal fue eliminado; tu sesión no fue afectada.');
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  // ---------- E. DATOS ----------
  window.pruebaDatosDemo = async function () {
    logConsola('info', 'Cargando datos de demostración (sin borrar nada)...');
    try {
      const data = await pedir('/api/pruebas/datos-demo');
      logConsola('ok', `Datos demo cargados ✓ — estudiantes: ${data.estudiantes} | cursos: ${data.cursos} | aulas: ${data.aulas} | matrículas: ${data.matriculas}`);
      logConsola('info', data.mensaje);
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };

  window.pruebaEjecutarSeed = async function () {
    if (!(await confirmarApp(
      '⚠️ El seed BORRA TODOS los datos actuales y los reemplaza por los de demostración.\n¿Continuar?',
      { titulo: 'Ejecutar seed', textoAceptar: 'Sí, borrar y reemplazar', peligroso: true }
    ))) return;

    logConsola('info', 'Ejecutando seed completo (esto puede tardar unos segundos)...');
    try {
      const data = await pedir('/api/pruebas/seed');
      logConsola('ok', data.mensaje);
      logConsola('info', 'Recarga la página para ver los datos nuevos.');
    } catch (e) {
      logConsola('error', 'Error: ' + e.message);
    }
  };
})();
