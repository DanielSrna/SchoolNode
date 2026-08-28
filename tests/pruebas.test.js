// Menú maestro de desarrollo (DEMO_MODE=true):
//   - correos: último código, historial y envío a cualquier destinatario
//   - pagos: webhook simulado con firma real e idempotencia
//   - tiempo: forzar vencimiento y crear matrículas de prueba
//   - seguridad: rotación de tokens en vivo
//   - datos: carga de datos demo y seed completo

process.env.DEMO_MODE = 'true';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/schoolnode_test_pruebas';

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
let Matricula;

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
  await conectarTestDB('schoolnode_test_pruebas');
  await limpiarDB();

  const app = require('../src/app');
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseURL = `http://127.0.0.1:${server.address().port}`;

  Matricula = require('../src/models/Matricula');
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

test('Pruebas: sin sesión responde 401 y empleado 403', async () => {
  const resSin = await api('/api/pruebas/ultimo-codigo');
  assert.strictEqual(resSin.status, 401);

  const resEmp = await api('/api/pruebas/ultimo-codigo', { cookie: cookieEmpleado });
  assert.strictEqual(resEmp.status, 403);
});

test('Pruebas: enviar correo de prueba registra en el historial', async () => {
  const res = await api('/api/pruebas/enviar-correo', {
    method: 'POST',
    cookie: cookieAdmin,
    body: { para: 'profe@test.com', tipo: 'codigo' },
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.enviado, true);
  assert.strictEqual(data.para, 'profe@test.com');

  // El último código existe y pertenece al correo enviado
  const resCodigo = await api('/api/pruebas/ultimo-codigo', { cookie: cookieAdmin });
  const { codigo, para } = await resCodigo.json();
  assert.ok(/^\d{6}$/.test(codigo), 'El código debe tener 6 dígitos');
  assert.strictEqual(para, 'profe@test.com');

  // El historial lo incluye
  const resCorreos = await api('/api/pruebas/correos', { cookie: cookieAdmin });
  const correos = await resCorreos.json();
  assert.ok(correos.some((c) => c.para === 'profe@test.com'));
});

test('Pruebas: tipos de correo inválidos responden 400', async () => {
  const res = await api('/api/pruebas/enviar-correo', {
    method: 'POST',
    cookie: cookieAdmin,
    body: { para: 'x@test.com', tipo: 'spam' },
  });
  assert.strictEqual(res.status, 400);
});

test('Pruebas: webhook simulado registra el pago y es idempotente', async () => {
  const Estudiante = require('../src/models/Estudiante');
  const Aula = require('../src/models/Aula');
  const estudiante = await Estudiante.crearNuevo({
    nombre: 'Webhook',
    apellido: 'Demo',
    cedula: '910001',
    email: 'webhook.demo@test.com',
  });
  const aula = await Aula.crearNueva({ numero: 'WEB1', capacidad: 10 });
  const matricula = await Matricula.crearNueva({
    estudianteId: estudiante._id,
    cursoId: datos.curso._id,
    aulaId: aula._id,
  });

  const body = { matriculaId: String(matricula._id), monto: 100000 };

  // Primer disparo: registra el pago
  const res1 = await api('/api/pruebas/webhook-stripe', {
    method: 'POST',
    cookie: cookieAdmin,
    body,
  });
  assert.strictEqual(res1.status, 200);
  const r1 = await res1.json();
  assert.strictEqual(r1.pagosRegistrados, 1);

  // Segundo disparo (retry de Stripe): NO duplica
  const res2 = await api('/api/pruebas/webhook-stripe', {
    method: 'POST',
    cookie: cookieAdmin,
    body,
  });
  const r2 = await res2.json();
  assert.strictEqual(r2.pagosRegistrados, 1, 'La idempotencia debe evitar el duplicado');

  const actualizada = await Matricula.findById(matricula._id);
  assert.strictEqual(actualizada.totalPagado, 100000);
});

test('Pruebas: forzar vencimiento pone la matrícula en moroso', async () => {
  const Estudiante = require('../src/models/Estudiante');
  const Aula = require('../src/models/Aula');
  const estudiante = await Estudiante.crearNuevo({
    nombre: 'Vence',
    apellido: 'Demo',
    cedula: '910002',
  });
  const aula = await Aula.crearNueva({ numero: 'VENC1', capacidad: 10 });
  const matricula = await Matricula.crearNueva({
    estudianteId: estudiante._id,
    cursoId: datos.curso._id,
    aulaId: aula._id,
  });

  const res = await api('/api/pruebas/forzar-vencimiento', {
    method: 'POST',
    cookie: cookieAdmin,
    body: { matriculaId: String(matricula._id) },
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.estado, 'moroso');
  assert.ok(new Date(data.fechaVencimiento) < new Date());
});

test('Pruebas: crear matrícula de prueba con estado moroso', async () => {
  const res = await api('/api/pruebas/crear-matricula-demo', {
    method: 'POST',
    cookie: cookieAdmin,
    body: { estado: 'moroso' },
  });
  assert.strictEqual(res.status, 201);
  const data = await res.json();
  assert.strictEqual(data.estado, 'moroso');
  assert.ok(data.matriculaId);
});
test('Pruebas: rotación de tokens se demuestra correctamente', async () => {
  const res = await api('/api/pruebas/rotacion-demo', {
    method: 'POST',
    cookie: cookieAdmin,
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.strictEqual(data.ok, true);
  assert.match(data.rotacion, /OK/);
  assert.match(data.reusoTokenViejo, /OK/);
});

test('Pruebas: cargar datos demo no borra los existentes', async () => {
  const antes = await (await api('/api/estudiantes', { cookie: cookieAdmin })).json();

  const res = await api('/api/pruebas/datos-demo', {
    method: 'POST',
    cookie: cookieAdmin,
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.ok(data.estudiantes >= 0);

  const despues = await (await api('/api/estudiantes', { cookie: cookieAdmin })).json();
  assert.ok(despues.total >= antes.total, 'No debe borrar datos existentes');
});

test('Pruebas: el resumen reporta conteos por estado e ingresos consistentes', async () => {
  const res = await api('/api/pruebas/resumen', {
    cookie: cookieAdmin,
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();

  assert.strictEqual(typeof data.totalEstudiantes, 'number');
  assert.strictEqual(typeof data.matriculasActivas, 'number');
  assert.strictEqual(typeof data.matriculasVencidas, 'number');
  assert.strictEqual(typeof data.matriculasMorosas, 'number');
  assert.strictEqual(typeof data.matriculasCanceladas, 'number');
  assert.strictEqual(typeof data.ingresosTotales, 'number');

  // Los conteos por estado deben sumar el total de matrículas de la base
  const totalPorEstado =
    data.matriculasActivas +
    data.matriculasVencidas +
    data.matriculasMorosas +
    data.matriculasCanceladas;
  assert.strictEqual(totalPorEstado, await Matricula.countDocuments());
});

test('Pruebas: el seed se ejecuta desde el panel (BORRA y recrea)', async () => {
  const res = await api('/api/pruebas/seed', {
    method: 'POST',
    cookie: cookieAdmin,
  });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.match(data.mensaje, /Seed ejecutado/);
});
