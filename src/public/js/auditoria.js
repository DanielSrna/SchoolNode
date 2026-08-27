// Auditoría JavaScript
let paginaActualAud = 1;
let limiteAud = 30;

document.addEventListener('DOMContentLoaded', function () {
  if (!document.getElementById('tablaAuditoria')) return;
  cargarAuditoria();

  const filtroEntidad = document.getElementById('filtroEntidad');
  const filtroAccion = document.getElementById('filtroAccion');
  const filtroEmail = document.getElementById('filtroEmail');
  if (filtroEntidad) filtroEntidad.addEventListener('change', () => { paginaActualAud = 1; cargarAuditoria(); });
  if (filtroAccion) filtroAccion.addEventListener('change', () => { paginaActualAud = 1; cargarAuditoria(); });
  if (filtroEmail) filtroEmail.addEventListener('input', () => { paginaActualAud = 1; cargarAuditoria(); });
});

function cambiarPaginaAuditoria(pagina) {
  paginaActualAud = pagina;
  cargarAuditoria();
}

function limpiarFiltrosAuditoria() {
  document.getElementById('filtroEntidad').value = '';
  document.getElementById('filtroAccion').value = '';
  document.getElementById('filtroEmail').value = '';
  paginaActualAud = 1;
  cargarAuditoria();
}

const TEXTO_ACCION = {
  crear: 'Crear', actualizar: 'Actualizar', eliminar: 'Eliminar',
  cancelar: 'Cancelar', migrar: 'Migrar', pago: 'Pago',
};
const CLASE_ACCION = {
  crear: 'bg-success', actualizar: 'bg-primary', eliminar: 'bg-danger',
  cancelar: 'bg-secondary', migrar: 'bg-info', pago: 'bg-warning text-dark',
};

function formatearDetalles(detalles) {
  if (!detalles || typeof detalles !== 'object') return '-';
  const partes = [];
  if (detalles.monto !== undefined) partes.push(`$${Number(detalles.monto).toLocaleString('es-CO')}`);
  if (detalles.metodo) partes.push(detalles.metodo);
  if (detalles.estado) partes.push(`estado: ${detalles.estado}`);
  if (detalles.cedula) partes.push(`cédula: ${detalles.cedula}`);
  if (detalles.email) partes.push(detalles.email);
  if (detalles.nuevoEmail) partes.push(`nuevo correo: ${detalles.nuevoEmail}`);
  if (detalles.nombre) partes.push(detalles.nombre);
  if (detalles.numero) partes.push(detalles.numero);
  if (detalles.nuevoAulaId) partes.push(`aula: ${detalles.nuevoAulaId.slice(-6)}`);
  return partes.length ? partes.join(' · ') : '-';
}

async function cargarAuditoria() {
  try {
    const entidad = document.getElementById('filtroEntidad').value;
    const accion = document.getElementById('filtroAccion').value;
    const email = document.getElementById('filtroEmail').value.trim();

    const params = new URLSearchParams({ page: paginaActualAud, limit: limiteAud });
    if (entidad) params.set('entidad', entidad);
    if (accion) params.set('accion', accion);
    if (email) params.set('email', email);

    const response = await fetch(`/api/auditoria?${params}`);
    const data = await response.json();

    const tbody = document.getElementById('tablaAuditoria');
    tbody.innerHTML = '';

    data.registros.forEach((reg) => {
      const tr = document.createElement('tr');
      const fecha = new Date(reg.createdAt).toLocaleString('es-CO', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
      });
      const usuario = reg.usuario ? reg.usuario.nombre : reg.email;
      tr.innerHTML = `
        <td class="text-nowrap">${fecha}</td>
        <td>${usuario}</td>
        <td><span class="badge ${CLASE_ACCION[reg.accion] || 'bg-secondary'}">${TEXTO_ACCION[reg.accion] || reg.accion}</span></td>
        <td>${reg.entidad}</td>
        <td class="small text-muted">${formatearDetalles(reg.detalles)}</td>
      `;
      tbody.appendChild(tr);
    });

    if (data.registros.length === 0) {
      mostrarVacio(tbody, 5, 'No hay registros de auditoría');
    }

    const nav = document.getElementById('paginacionAuditoria');
    if (nav) {
      nav.innerHTML = '';
      if (data.pages > 1) {
        const ul = document.createElement('ul');
        ul.className = 'pagination';
        for (let i = 1; i <= data.pages; i++) {
          const li = document.createElement('li');
          li.className = `page-item ${i === paginaActualAud ? 'active' : ''}`;
          li.innerHTML = `<a class="page-link" href="#" onclick="cambiarPaginaAuditoria(${i}); return false;">${i}</a>`;
          ul.appendChild(li);
        }
        nav.appendChild(ul);
      }
    }
  } catch (error) {
    console.error('Error cargando auditoría:', error);
  }
}
