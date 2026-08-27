// Main JavaScript file

// Muestra una fila de "sin registros" cuando una tabla queda vacía
function mostrarVacio(tbody, colspan, mensaje = 'No hay registros') {
  tbody.innerHTML = `
    <tr>
      <td colspan="${colspan}" class="text-center text-muted py-4">
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" class="mb-1 opacity-50" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1a2.5 2.5 0 0 1 2.5 2.5V4h-5v-.5A2.5 2.5 0 0 1 8 1zm3.5 3v-.5a3.5 3.5 0 1 0-7 0V4H1v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V4h-3.5zM2 5h12v9a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5z"/></svg>
        <div>${mensaje}</div>
      </td>
    </tr>
  `;
}

// ============================================================
// Modales propios de la aplicación (reemplazan alert/confirm/prompt)
// ============================================================

let _modalAppResolve = null;
let _modalAppAbierto = false;

// Construye (una sola vez) el modal y el overlay oscuro
function _crearModalApp() {
  if (document.getElementById('modalApp')) return;

  const overlay = document.createElement('div');
  overlay.className = 'modal-app-overlay';
  overlay.id = 'modalAppOverlay';
  overlay.setAttribute('tabindex', '-1');
  overlay.innerHTML = `
    <div class="modal-app" role="dialog" aria-modal="true">
      <div class="modal-app-mensaje" id="modalAppMensaje"></div>
      <div class="modal-app-entrada d-none" id="modalAppEntrada">
        <input type="text" class="form-control" id="modalAppInput">
      </div>
      <div class="modal-app-botones">
        <button type="button" class="btn btn-secondary" id="modalAppCancelar">Cancelar</button>
        <button type="button" class="btn btn-primary" id="modalAppAceptar">Aceptar</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  // Cerrar con la tecla Esc (equivale a cancelar)
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') _cerrarModalApp(null);
  });
}

function _cerrarModalApp(valor) {
  const overlay = document.getElementById('modalAppOverlay');
  if (overlay) overlay.classList.remove('show');
  _modalAppAbierto = false;
  if (_modalAppResolve) {
    _modalAppResolve(valor);
    _modalAppResolve = null;
  }
}

// Alerta informativa con botón "Aceptar"
function alertaApp(mensaje, opciones = {}) {
  _crearModalApp();
  const overlay = document.getElementById('modalAppOverlay');
  const mensajeEl = document.getElementById('modalAppMensaje');
  const entrada = document.getElementById('modalAppEntrada');
  const btnAceptar = document.getElementById('modalAppAceptar');
  const btnCancelar = document.getElementById('modalAppCancelar');

  mensajeEl.textContent = mensaje;
  mensajeEl.classList.remove('d-none');
  entrada.classList.add('d-none');
  btnCancelar.classList.add('d-none');
  btnAceptar.textContent = 'Aceptar';
  btnAceptar.className = 'btn btn-primary';

  btnAceptar.onclick = () => _cerrarModalApp(true);

  overlay.classList.add('show');
  overlay.focus();
  _modalAppAbierto = true;
  return new Promise((resolve) => {
    _modalAppResolve = resolve;
  });
}

// Confirmación con botones "Aceptar" / "Cancelar" → Promise<boolean>
function confirmarApp(mensaje, { textoAceptar = 'Aceptar', textoCancelar = 'Cancelar', peligroso = false } = {}) {
  _crearModalApp();
  const overlay = document.getElementById('modalAppOverlay');
  const mensajeEl = document.getElementById('modalAppMensaje');
  const entrada = document.getElementById('modalAppEntrada');
  const btnAceptar = document.getElementById('modalAppAceptar');
  const btnCancelar = document.getElementById('modalAppCancelar');

  mensajeEl.textContent = mensaje;
  mensajeEl.classList.remove('d-none');
  entrada.classList.add('d-none');
  btnCancelar.classList.remove('d-none');
  btnCancelar.textContent = textoCancelar;
  btnAceptar.textContent = textoAceptar;
  btnAceptar.className = peligroso ? 'btn btn-danger' : 'btn btn-primary';

  btnAceptar.onclick = () => _cerrarModalApp(true);
  btnCancelar.onclick = () => _cerrarModalApp(false);

  overlay.classList.add('show');
  overlay.focus();
  _modalAppAbierto = true;
  return new Promise((resolve) => {
    _modalAppResolve = resolve;
  });
}

// Solicitud de texto con campo de entrada → Promise<string|null>
function solicitarApp(mensaje, valorInicial = '', { placeholder = '', soloNumeros = false } = {}) {
  _crearModalApp();
  const overlay = document.getElementById('modalAppOverlay');
  const mensajeEl = document.getElementById('modalAppMensaje');
  const entrada = document.getElementById('modalAppEntrada');
  const input = document.getElementById('modalAppInput');
  const btnAceptar = document.getElementById('modalAppAceptar');
  const btnCancelar = document.getElementById('modalAppCancelar');

  mensajeEl.textContent = mensaje;
  mensajeEl.classList.remove('d-none');
  entrada.classList.remove('d-none');
  input.value = valorInicial ?? '';
  input.placeholder = placeholder || '';
  input.type = soloNumeros ? 'number' : 'text';
  btnCancelar.classList.remove('d-none');
  btnCancelar.textContent = 'Cancelar';
  btnAceptar.textContent = 'Aceptar';
  btnAceptar.className = 'btn btn-primary';

  btnAceptar.onclick = () => _cerrarModalApp(input.value);
  btnCancelar.onclick = () => _cerrarModalApp(null);

  overlay.classList.add('show');
  overlay.focus();
  _modalAppAbierto = true;
  setTimeout(() => input.focus(), 50);

  return new Promise((resolve) => {
    _modalAppResolve = resolve;
  });
}

// ============================================================
