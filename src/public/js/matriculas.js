// Matrículas JavaScript
let matriculaEditandoId = null;
let paginaActualMat = 1;
let limiteMat = 20;

document.addEventListener('DOMContentLoaded', function() {
  if (!document.getElementById('tablaMatriculas')) return;
  cargarMatriculas();
  cargarSelects();

  const form = document.getElementById('formNuevaMatricula');
  if (form) {
    form.addEventListener('submit', crearMatricula);
  }

  // Filtros
  const filtroEstado = document.getElementById('filtroEstado');
  const filtroCurso = document.getElementById('filtroCurso');
  const filtroCedula = document.getElementById('filtroCedula');
  if (filtroEstado) filtroEstado.addEventListener('change', () => { paginaActualMat = 1; cargarMatriculas(); });
  if (filtroCurso) filtroCurso.addEventListener('change', () => { paginaActualMat = 1; cargarMatriculas(); });
  if (filtroCedula) filtroCedula.addEventListener('input', () => { paginaActualMat = 1; cargarMatriculas(); });

  // El botón de nueva matrícula queda solo para admin
  if (window.esEmpleado) {
    const btnNueva = document.querySelector('[onclick="abrirNuevaMatricula()"]');
    if (btnNueva) btnNueva.style.display = 'none';
  }
});

// Abre el modal de nueva matrícula limpio (solo admin)
function abrirNuevaMatricula() {
  const modal = document.getElementById('modalNuevaMatricula');
  const form = document.getElementById('formNuevaMatricula');
  if (form) form.reset();
  new bootstrap.Modal(modal).show();
}

// Limpia los filtros y recarga
function limpiarFiltros() {
  document.getElementById('filtroEstado').value = '';
  document.getElementById('filtroCurso').value = '';
  document.getElementById('filtroCedula').value = '';
  paginaActualMat = 1;
  cargarMatriculas();
}

// Cambia de página de la tabla de matrículas
function cambiarPaginaMatriculas(pagina) {
  paginaActualMat = pagina;
  cargarMatriculas();
}

async function cargarMatriculas() {
  try {
    const estado = document.getElementById('filtroEstado').value;
    const cursoId = document.getElementById('filtroCurso').value;
    const cedula = document.getElementById('filtroCedula').value.trim();

    const params = new URLSearchParams({ page: paginaActualMat, limit: limiteMat });
    if (estado) params.set('estado', estado);
    if (cursoId) params.set('cursoId', cursoId);
    if (cedula) params.set('cedula', cedula);

    const response = await fetch(`/api/matriculas?${params}`);
    const data = await response.json();
    const matriculas = data.matriculas || [];

    // Tolerar referencias rotas (estudiante/curso eliminados)
    const nombreEstudiante = (m) =>
      m.estudiante ? `${m.estudiante.nombre} ${m.estudiante.apellido}` : 'Estudiante eliminado';
    const cedulaEstudiante = (m) => (m.estudiante ? m.estudiante.cedula : '-');
    const nombreCurso = (m) => (m.curso ? m.curso.nombre : 'Curso eliminado');

    // Estadísticas: se calculan sobre la página actual filtrada
    const totalAlumnos = new Set(matriculas.map(m => (m.estudiante ? m.estudiante._id : 'x'))).size;
    const activas = matriculas.filter(m => m.estado === 'activa').length;
    const vencidas = matriculas.filter(m => m.estado === 'vencida' || m.estado === 'moroso').length;

    document.getElementById('totalAlumnos').textContent = totalAlumnos;
    document.getElementById('matriculasActivas').textContent = activas;
    document.getElementById('matriculasVencidas').textContent = vencidas;

    const tbody = document.getElementById('tablaMatriculas');
    tbody.innerHTML = '';

    matriculas.forEach(mat => {
      const fechaVenc = new Date(mat.fechaVencimiento);
      const hoy = new Date();
      const diasRestantes = Math.ceil((fechaVenc - hoy) / (1000 * 60 * 60 * 24));

      let badgeClass = 'bg-success';
      let fechaClass = '';

      if (mat.estado === 'moroso') {
        badgeClass = 'bg-danger';
        fechaClass = 'text-danger fw-bold';
      } else if (mat.estado === 'vencida') {
        badgeClass = 'bg-warning text-dark';
        fechaClass = 'text-warning fw-bold';
      } else if (diasRestantes <= 3) {
        fechaClass = 'text-warning fw-bold';
      }

      const estadoText = {
        'activa': 'ACTIVO', 'vencida': 'VENCIDO', 'moroso': 'MOROSO', 'cancelada': 'CANCELADO'
      }[mat.estado] || mat.estado.toUpperCase();

      const tr = document.createElement('tr');
      let acciones = `<button class="btn btn-sm btn-info text-white" onclick="verMatricula('${mat._id}')">Ver</button>`;

      if (window.esAdmin) {
        acciones += ` <button class="btn btn-sm btn-warning text-white" onclick="migrarMatricula('${mat._id}')">Migrar</button>`;
        acciones += ` <button class="btn btn-sm btn-success" onclick="reactivarMatricula('${mat._id}')">Reactivar</button>`;
        acciones += ` <button class="btn btn-sm btn-danger" onclick="cancelarMatricula('${mat._id}')">Cancelar</button>`;
        acciones += ` <button class="btn btn-sm btn-secondary" onclick="enviarNotificacion('${mat._id}')">Notificar</button>`;
      }

      tr.innerHTML = `
        <td>${nombreEstudiante(mat)}</td>
        <td>${cedulaEstudiante(mat)}</td>
        <td>${nombreCurso(mat)}</td>
        <td class="${fechaClass}">${fechaVenc.toLocaleDateString('es-CO')}<br><small>${diasRestantes} días</small></td>
        <td><span class="badge ${badgeClass}">${estadoText}</span></td>
        <td>${acciones}</td>
      `;
      tbody.appendChild(tr);
    });

    if (matriculas.length === 0) {
      mostrarVacio(tbody, 6, 'No hay matrículas registradas');
    }

    // Paginación
    const nav = document.getElementById('paginacionMatriculas');
    if (nav) {
      nav.innerHTML = '';
      if (data.pages > 1) {
        const ul = document.createElement('ul');
        ul.className = 'pagination';
        for (let i = 1; i <= data.pages; i++) {
          const li = document.createElement('li');
          li.className = `page-item ${i === paginaActualMat ? 'active' : ''}`;
          li.innerHTML = `<a class="page-link" href="#" onclick="cambiarPaginaMatriculas(${i}); return false;">${i}</a>`;
          ul.appendChild(li);
        }
        nav.appendChild(ul);
      }
    }
  } catch (error) {
    console.error('Error cargando matrículas:', error);
  }
}

async function cargarSelects() {
  try {
    const estResponse = await fetch('/api/estudiantes?limit=100');
    const estData = await estResponse.json();
    const selectEst = document.getElementById('matriculaEstudiante');
    if (selectEst) {
      estData.estudiantes.forEach(est => {
        const option = document.createElement('option');
        option.value = est._id;
        option.textContent = `${est.nombre} ${est.apellido} - ${est.cedula}`;
        selectEst.appendChild(option);
      });
    }

    const cursosResponse = await fetch('/api/cursos');
    const cursos = await cursosResponse.json();
    const selectCurso = document.getElementById('matriculaCurso');
    if (selectCurso) {
      cursos.forEach(curso => {
        const option = document.createElement('option');
        option.value = curso._id;
        option.textContent = `${curso.nombre} - $${curso.precio.toLocaleString()}`;
        selectCurso.appendChild(option);
      });
    }

    // Filtro de curso de la tabla
    const filtroCurso = document.getElementById('filtroCurso');
    if (filtroCurso) {
      cursos.forEach(curso => {
        const option = document.createElement('option');
        option.value = curso._id;
        option.textContent = curso.nombre;
        filtroCurso.appendChild(option);
      });
    }

    const aulasResponse = await fetch('/api/aulas');
    const aulas = await aulasResponse.json();
    const selectAula = document.getElementById('matriculaAula');
    if (selectAula) {
      aulas.forEach(aula => {
        const option = document.createElement('option');
        option.value = aula._id;
        option.textContent = `Aula ${aula.numero} - ${aula.poblacionActual}/${aula.capacidad}`;
        selectAula.appendChild(option);
      });
    }
  } catch (error) {
    console.error('Error cargando selects:', error);
  }
}

async function crearMatricula(e) {
  e.preventDefault();
  const data = {
    estudianteId: document.getElementById('matriculaEstudiante').value,
    cursoId: document.getElementById('matriculaCurso').value,
    aulaId: document.getElementById('matriculaAula').value,
  };

  try {
    const response = await fetch('/api/matriculas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });

    if (response.ok) {
      alertaApp('Matrícula creada exitosamente');
      location.reload();
    } else {
      const error = await response.json();
      alertaApp(error.error || 'Error al crear matrícula');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  }
}

async function verMatricula(id) {
  const response = await fetch(`/api/matriculas/${id}`);
  const mat = await response.json();
  const estudiante = mat.estudiante
    ? `${mat.estudiante.nombre} ${mat.estudiante.apellido}`
    : 'Estudiante eliminado';
  alertaApp(`Matrícula: ${estudiante}
Curso: ${mat.curso ? mat.curso.nombre : 'Curso eliminado'}
Aula: ${mat.aula ? mat.aula.numero : '-'}
Estado: ${mat.estado}
Total Pagado: $${(mat.totalPagado || 0).toLocaleString()}
Saldo Pendiente: $${(mat.saldoPendiente || 0).toLocaleString()}
Pagos: ${mat.pagos.length}`);
}

async function migrarMatricula(id) {
  try {
    const aulasResponse = await fetch('/api/aulas');
    const aulas = await aulasResponse.json();
    const opciones = aulas.map(a => `${a._id}|Aula ${a.numero} (${a.poblacionActual}/${a.capacidad})`).join('\n');
    const seleccion = await solicitarApp(`Seleccione el ID del aula destino:\n\n${opciones}`);
    if (!seleccion) return;

    const aulaId = seleccion.split('|')[0].trim();
    const response = await fetch('/api/matriculas/migrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matriculaId: id, nuevoAulaId: aulaId }),
    });

    if (response.ok) {
      alertaApp('Estudiante migrado exitosamente');
      cargarMatriculas();
    } else {
      const error = await response.json();
      alertaApp(error.error || 'Error al migrar');
    }
  } catch (error) {
    console.error('Error:', error);
  }
}

async function reactivarMatricula(id) {
  if (!(await confirmarApp(
    '¿Reactivar esta matrícula?\nQuedará ACTIVA con 10 días de plazo para el pago.'
  ))) return;
  try {
    const response = await fetch(`/api/matriculas/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: 'activa' }),
    });
    if (response.ok) {
      alertaApp('Matrícula reactivada');
      cargarMatriculas();
    } else {
      alertaApp('Error al reactivar');
    }
  } catch (error) {
    console.error('Error:', error);
  }
}

async function cancelarMatricula(id) {
  if (!(await confirmarApp('¿Cancelar esta matrícula?'))) return;
  try {
    const response = await fetch(`/api/matriculas/${id}`, { method: 'DELETE' });
    if (response.ok) {
      alertaApp('Matrícula cancelada');
      cargarMatriculas();
    } else {
      alertaApp('Error al cancelar');
    }
  } catch (error) {
    console.error('Error:', error);
  }
}

async function enviarNotificacion(id) {
  if (!(await confirmarApp('¿Enviar recordatorio de pago por correo al estudiante?'))) return;
  try {
    const response = await fetch(`/api/matriculas/${id}/notificar`, { method: 'POST' });
    const data = await response.json().catch(() => null);
    if (response.ok) {
      alertaApp(`Recordatorio enviado a ${data.para}`);
    } else {
      alertaApp(data && data.error ? data.error : 'Error al enviar recordatorio');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  }
}

// Envía recordatorios masivos a todas las matrículas morosas/vencidas
async function notificarMorosos() {
  if (!(await confirmarApp(
    '¿Enviar recordatorio de pago por correo a TODOS los estudiantes con matrícula morosa o vencida?',
    { textoAceptar: 'Enviar a todos', peligroso: false }
  ))) return;

  const btn = document.getElementById('btnNotificarMorosos');
  if (btn) btn.disabled = true;

  try {
    const response = await fetch('/api/matriculas/notificar-masivo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estados: ['moroso', 'vencida'] }),
    });
    const data = await response.json().catch(() => null);

    if (response.ok) {
      alertaApp(
        `Recordatorios enviados: ${data.enviadas}\nSin correo registrado: ${data.sinCorreo}\nTotal procesadas: ${data.total}`
      );
    } else {
      alertaApp(data && data.error ? data.error : 'Error al enviar recordatorios');
    }
  } catch (error) {
    console.error('Error:', error);
    alertaApp('Error de conexión');
  } finally {
    if (btn) btn.disabled = false;
  }
}
