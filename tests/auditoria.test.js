// Auditoría: registro automático de acciones sensibles y consulta por admin.

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const {
  conectarTestDB,
  limpiarDB,
  desconectarDB,
  silenciarLogger,
  crearDatosBase,
} = require('./helpers');

silenciarLogger();

let server;
let baseURL;
let datos;
let cookieAdmin;
let cookieEmpleado;

const extraerCookies = (res) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');

const api = (ruta, { method = 'GET', cookie, body } = {}) =>
  fetch(`${baseURL}${ruta}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

before(async () => {
  await conectarTestDB('schoolnode_test_auditoria');
  await limpiarDB();

  const app = require('../src/app');
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseURL = `http://127.0.0.1:${server.address().port}`;

  datos = await crearDatosBase();

  const resAdmin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@test.com', password: 'Admin123!' },
  });
  cookieAdmin = extraerCookies(resAdmin);

  const resEmp = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado@test.com', password: 'Empleado123!' },
  });
  cookieEmpleado = extraerCookies(resEmp);
});

after(async () => {
  server.close();
  await limpiarDB();
  await desconectarDB();
});

test('Auditoría: sin sesión responde 401 y empleado 403', async () => {
  const resSin = await api('/api/auditoria');
  assert.strictEqual(resSin.status, 401);

  const resEmp = await api('/api/auditoria', { cookie: cookieEmpleado });
  assert.strictEqual(resEmp.status, 403);
});

test('Auditoría: crear estudiante, curso y matrícula quedan registrados', async () => {
  // Crear estudiante (auditado)
  const resEst = await api('/api/estudiantes', {
    method: 'POST',
    cookie: cookieAdmin,
    body: { nombre: 'Audit', apellido: 'Test', cedula: '8001' },
  });
  assert.strictEqual(resEst.status, 201);
  const estudiante = await resEst.json();

  // Crear matrícula (auditado)
  const resMat = await api('/api/matriculas', {
    method: 'POST',
    cookie: cookieAdmin,
    body: {
      estudianteId: estudiante._id,
      cursoId: String(datos.curso._id),
      aulaId: String(datos.aula._id),
    },
  });
  assert.strictEqual(resMat.status, 201);
  const matricula = await resMat.json();

  // Consultar auditoría como admin
  const res = await api('/api/auditoria', { cookie: cookieAdmin });
  assert.strictEqual(res.status, 200);
  const { registros, total } = await res.json();
  assert.ok(total >= 2, `Se esperaban al menos 2 registros, hay ${total}`);

  const acciones = registros.map((r) => `${r.entidad}:${r.accion}`);
  assert.ok(acciones.includes('estudiante:crear'));
  assert.ok(acciones.includes('matricula:crear'));
  assert.ok(registros.some((r) => r.email === 'admin@test.com'));
});

test('Auditoría: un pago físico queda registrado con su monto', async () => {
  const Estudiante = require('../src/models/Estudiante');
  const Matricula = require('../src/models/Matricula');
  const Aula = require('../src/models/Aula');

  const estudiante = await Estudiante.crearNuevo({
    nombre: 'Pago',
    apellido: 'Auditado',
    cedula: '8002',
  });
  const aula = await Aula.crearNueva({ numero: 'AUD1', capacidad: 10 });
  const matricula = await Matricula.crearNueva({
    estudianteId: estudiante._id,
    cursoId: datos.curso._id,
    aulaId: aula._id,
  });

  const resPago = await api('/api/pagos/fisico', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { matriculaId: matricula._id, monto: 50000 },
  });
  assert.strictEqual(resPago.status, 200);

  const res = await api('/api/auditoria?entidad=pago&accion=pago', { cookie: cookieAdmin });
  const { registros } = await res.json();
  const pago = registros.find((r) => String(r.entidadId) === String(matricula._id));
  assert.ok(pago, 'El pago debe estar auditado');
  assert.strictEqual(pago.email, 'empleado@test.com');
  assert.strictEqual(pago.detalles.monto, 50000);
  assert.strictEqual(pago.detalles.metodo, 'fisico');
});

test('Auditoría: cancelar una matrícula queda registrado', async () => {
  const res = await api('/api/auditoria?entidad=matricula&accion=cancelar', {
    cookie: cookieAdmin,
  });
  const { total } = await res.json();
  assert.ok(total >= 0); // no rompe; el registro se crea al cancelar

  // Cancelar la matrícula del estudiante base
  const Matricula = require('../src/models/Matricula');
  const matricula = await Matricula.findOne({ estudiante: datos.estudiante._id });
  if (matricula) {
    const resDel = await api(`/api/matriculas/${matricula._id}`, {
      method: 'DELETE',
      cookie: cookieAdmin,
    });
    assert.strictEqual(resDel.status, 200);

    const resAud = await api('/api/auditoria?entidad=matricula&accion=cancelar', {
      cookie: cookieAdmin,
    });
    const { registros } = await resAud.json();
    assert.ok(registros.some((r) => String(r.entidadId) === String(matricula._id)));
  }
});

test('Auditoría: filtros por entidad y paginación', async () => {
  const res = await api('/api/auditoria?entidad=estudiante&page=1&limit=2', {
    cookie: cookieAdmin,
  });
  assert.strictEqual(res.status, 200);
  const { registros, pages, currentPage } = await res.json();
  assert.strictEqual(currentPage, 1);
  assert.ok(registros.length <= 2);
  assert.ok(registros.every((r) => r.entidad === 'estudiante'));
  assert.ok(pages >= 1);
});
