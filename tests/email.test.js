// Pruebas del flujo de cambio de credenciales con verificación por correo.
// En NODE_ENV=test el mailer NO envía correos reales: quedan en memoria
// y las pruebas extraen el código de 6 dígitos del HTML generado.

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
let cookieEmpleado;
let mailer;
let TokenAccion;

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

// Saca el código de 6 dígitos del último correo "enviado" en modo test
const obtenerCodigoDelCorreo = () => {
  const correo = mailer._obtenerUltimoCorreoTest();
  assert.ok(correo, 'Debe haberse generado un correo');
  const match = correo.html.match(/\b(\d{6})\b/);
  assert.ok(match, 'El correo debe contener un código de 6 dígitos');
  // jsonTransport entrega "to" como array de objetos { address, name }
  const para = Array.isArray(correo.to) ? correo.to[0].address : correo.to;
  return { codigo: match[1], para };
};

before(async () => {
  await conectarTestDB('schoolnode_test_email');
  await limpiarDB();

  const app = require('../src/app');
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseURL = `http://127.0.0.1:${server.address().port}`;

  mailer = require('../src/config/mailer');
  TokenAccion = require('../src/models/TokenAccion');

  await crearDatosBase();

  const res = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado@test.com', password: 'Empleado123!' },
  });
  cookieEmpleado = extraerCookies(res);
});

after(async () => {
  server.close();
  await limpiarDB();
  await desconectarDB();
});

test('Cambio contraseña: rechaza contraseña actual incorrecta (400)', async () => {
  const res = await api('/api/auth/cambiar-password', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { passwordActual: 'NoEsEsta123', nuevaPassword: 'NuevaClave123!' },
  });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /contraseña actual es incorrecta/);
});

test('Cambio contraseña: valida campos con express-validator (400)', async () => {
  const res = await api('/api/auth/cambiar-password', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { passwordActual: '', nuevaPassword: 'corta' },
  });
  assert.strictEqual(res.status, 400);
  const json = await res.json();
  assert.ok(json.errores.length >= 2);
});

test('Cambio contraseña: flujo completo con código por correo', async () => {
  // 1. Solicitar el cambio
  const resSol = await api('/api/auth/cambiar-password', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { passwordActual: 'Empleado123!', nuevaPassword: 'NuevaClave123!' },
  });
  assert.strictEqual(resSol.status, 200);

  // El correo va dirigido al correo ACTUAL del usuario
  const { codigo, para } = obtenerCodigoDelCorreo();
  assert.strictEqual(para, 'empleado@test.com');

  // 2. Código incorrecto → 400
  const resMal = await api('/api/auth/confirmar-cambio', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { codigo: codigo === '000000' ? '000001' : '000000' },
  });
  assert.strictEqual(resMal.status, 400);
  assert.match((await resMal.json()).error, /Código incorrecto/);

  // 3. Código correcto → 200 y avisa que debe iniciar sesión de nuevo
  const resOk = await api('/api/auth/confirmar-cambio', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { codigo },
  });
  assert.strictEqual(resOk.status, 200);
  assert.strictEqual((await resOk.json()).cerrarSesion, true);

  // 4. El token se consumió: reusarlo falla
  const resReuso = await api('/api/auth/confirmar-cambio', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { codigo },
  });
  assert.strictEqual(resReuso.status, 400);

  // 5. La contraseña vieja ya no sirve, la nueva sí
  const resVieja = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado@test.com', password: 'Empleado123!' },
  });
  assert.strictEqual(resVieja.status, 401);

  const resNueva = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado@test.com', password: 'NuevaClave123!' },
  });
  assert.strictEqual(resNueva.status, 200);
  cookieEmpleado = extraerCookies(resNueva); // actualizar cookie para las demás pruebas
});

test('Cambio email: rechaza un correo ya en uso (400)', async () => {
  const res = await api('/api/auth/cambiar-email', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { nuevoEmail: 'admin@test.com' },
  });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /ya está en uso/);
});

test('Cambio email: flujo completo con código al NUEVO correo', async () => {
  const resSol = await api('/api/auth/cambiar-email', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { nuevoEmail: 'empleado.nuevo@test.com' },
  });
  assert.strictEqual(resSol.status, 200);

  // El código se envía al NUEVO correo (para verificar que le pertenece)
  const { codigo, para } = obtenerCodigoDelCorreo();
  assert.strictEqual(para, 'empleado.nuevo@test.com');

  const resOk = await api('/api/auth/confirmar-cambio', {
    method: 'POST',
    cookie: cookieEmpleado,
    body: { codigo },
  });
  assert.strictEqual(resOk.status, 200);

  // Login con el correo nuevo funciona, con el viejo no
  const resViejo = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado@test.com', password: 'NuevaClave123!' },
  });
  assert.strictEqual(resViejo.status, 401);

  const resNuevo = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'NuevaClave123!' },
  });
  assert.strictEqual(resNuevo.status, 200);
});

test('Token: código expirado se rechaza (400)', async () => {
  // Login de nuevo (el correo cambió en la prueba anterior)
  const resLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'NuevaClave123!' },
  });
  const cookie = extraerCookies(resLogin);

  await api('/api/auth/cambiar-password', {
    method: 'POST',
    cookie,
    body: { passwordActual: 'NuevaClave123!', nuevaPassword: 'OtraClave123!' },
  });
  const { codigo } = obtenerCodigoDelCorreo();

  // Forzar expiración directamente en la DB
  await TokenAccion.updateMany({}, { expira: new Date(Date.now() - 1000) });

  const res = await api('/api/auth/confirmar-cambio', {
    method: 'POST',
    cookie,
    body: { codigo },
  });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /expiró/);
});

// ============================================================
// RECORDATORIO DE PAGO (cercanía de vencimiento)
// ============================================================

test('Recordatorio: envía correo al email del estudiante con saldo y vencimiento', async () => {
  const Estudiante = require('../src/models/Estudiante');
  const Matricula = require('../src/models/Matricula');

  const estudiante = await Estudiante.crearNuevo({
    nombre: 'Estudiante',
    apellido: 'Recordatorio',
    cedula: '888000111',
    email: 'estudiante.recordatorio@test.com',
  });
  const curso = await require('../src/models/Curso').crearNuevo({
    nombre: 'Curso Recordatorio',
    precio: 250000,
    duracion: '2 semanas',
  });
  const aula = await require('../src/models/Aula').crearNueva({
    numero: 'REC1',
    capacidad: 10,
  });
  const matricula = await Matricula.crearNueva({
    estudianteId: estudiante._id,
    cursoId: curso._id,
    aulaId: aula._id,
  });

  const resLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'NuevaClave123!' },
  });
  const cookie = extraerCookies(resLogin);

  const res = await api(`/api/matriculas/${matricula._id}/notificar`, {
    method: 'POST',
    cookie,
  });
  assert.strictEqual(res.status, 200);
  const resultado = await res.json();
  assert.strictEqual(resultado.enviado, true);
  assert.strictEqual(resultado.para, 'estudiante.recordatorio@test.com');

  // El correo capturado en modo test tiene los datos del recordatorio
  const correo = mailer._obtenerUltimoCorreoTest();
  assert.ok(correo, 'Debe haberse generado el correo');
  const para = Array.isArray(correo.to) ? correo.to[0].address : correo.to;
  assert.strictEqual(para, 'estudiante.recordatorio@test.com');
  assert.match(correo.subject, /Recordatorio de pago/);
  assert.match(correo.html, /250\.000/);
  assert.match(correo.html, /Curso Recordatorio/);
});

test('Recordatorio: sin sesión responde 401', async () => {
  const idFalso = '000000000000000000000000';
  const res = await api(`/api/matriculas/${idFalso}/notificar`, { method: 'POST' });
  assert.strictEqual(res.status, 401);
});

test('Recordatorio: matrícula inexistente responde 404', async () => {
  const idInexistente = new (require('mongoose').Types.ObjectId)();
  const resLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'NuevaClave123!' },
  });
  const cookie = extraerCookies(resLogin);

  const res = await api(`/api/matriculas/${idInexistente}/notificar`, {
    method: 'POST',
    cookie,
  });
  assert.strictEqual(res.status, 404);
});

test('Recordatorio: estudiante sin correo responde 400', async () => {
  const Estudiante = require('../src/models/Estudiante');
  const Matricula = require('../src/models/Matricula');

  const estudiante = await Estudiante.crearNuevo({
    nombre: 'Sin',
    apellido: 'Correo',
    cedula: '888000222',
  });
  const curso = await require('../src/models/Curso').crearNuevo({
    nombre: 'Curso Sin Correo',
    precio: 100000,
    duracion: '1 semana',
  });
  const aula = await require('../src/models/Aula').crearNueva({
    numero: 'REC2',
    capacidad: 10,
  });
  const matricula = await Matricula.crearNueva({
    estudianteId: estudiante._id,
    cursoId: curso._id,
    aulaId: aula._id,
  });

  const resLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'NuevaClave123!' },
  });
  const cookie = extraerCookies(resLogin);

  const res = await api(`/api/matriculas/${matricula._id}/notificar`, {
    method: 'POST',
    cookie,
  });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /no tiene un correo/);
});

test('Recordatorio: matrícula sin saldo pendiente responde 400', async () => {
  const Estudiante = require('../src/models/Estudiante');
  const Matricula = require('../src/models/Matricula');

  const estudiante = await Estudiante.crearNuevo({
    nombre: 'Pago',
    apellido: 'Total',
    cedula: '888000333',
    email: 'pagado@test.com',
  });
  const curso = await require('../src/models/Curso').crearNuevo({
    nombre: 'Curso Pagado',
    precio: 100000,
    duracion: '1 semana',
  });
  const aula = await require('../src/models/Aula').crearNueva({
    numero: 'REC3',
    capacidad: 10,
  });
  const matricula = await Matricula.crearNueva({
    estudianteId: estudiante._id,
    cursoId: curso._id,
    aulaId: aula._id,
  });
  await matricula.agregarPago(100000, 'fisico');

  const resLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'NuevaClave123!' },
  });
  const cookie = extraerCookies(resLogin);

  const res = await api(`/api/matriculas/${matricula._id}/notificar`, {
    method: 'POST',
    cookie,
  });
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /no tiene saldo pendiente/);
});

// ============================================================
// RECUPERACIÓN DE CONTRASEÑA (sin sesión)
// ============================================================

test('Recuperación: solicitar código responde 200 y envía correo', async () => {
  const res = await api('/api/auth/solicitar-recuperacion', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com' },
  });
  assert.strictEqual(res.status, 200);
  assert.match((await res.json()).mensaje, /Si el correo está registrado/);

  const correo = mailer._obtenerUltimoCorreoTest();
  assert.ok(correo, 'Debe generarse el correo de recuperación');
  const para = Array.isArray(correo.to) ? correo.to[0].address : correo.to;
  assert.strictEqual(para, 'empleado.nuevo@test.com');
  assert.match(correo.subject, /recuperar tu contraseña/);
});

test('Recuperación: correo inexistente también responde 200 (sin enumeración)', async () => {
  const res = await api('/api/auth/solicitar-recuperacion', {
    method: 'POST',
    body: { email: 'noexiste@test.com' },
  });
  assert.strictEqual(res.status, 200);
  assert.match((await res.json()).mensaje, /Si el correo está registrado/);
});

test('Recuperación: flujo completo cambia la contraseña y cierra sesiones', async () => {
  const { codigo } = obtenerCodigoDelCorreo();

  // Código incorrecto → 400
  const resMal = await api('/api/auth/confirmar-recuperacion', {
    method: 'POST',
    body: {
      email: 'empleado.nuevo@test.com',
      codigo: codigo === '000000' ? '000001' : '000000',
      nuevaPassword: 'Recuperada123!',
    },
  });
  assert.strictEqual(resMal.status, 400);

  // Código correcto → 200
  const resOk = await api('/api/auth/confirmar-recuperacion', {
    method: 'POST',
    body: {
      email: 'empleado.nuevo@test.com',
      codigo,
      nuevaPassword: 'Recuperada123!',
    },
  });
  assert.strictEqual(resOk.status, 200);
  assert.match((await resOk.json()).mensaje, /Contraseña actualizada/);

  // La contraseña vieja ya no sirve y la nueva sí
  const resVieja = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'NuevaClave123!' },
  });
  assert.strictEqual(resVieja.status, 401);

  const resNueva = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'Recuperada123!' },
  });
  assert.strictEqual(resNueva.status, 200);
});

test('Recuperación: validaciones (email y contraseña corta) → 400', async () => {
  const resEmail = await api('/api/auth/solicitar-recuperacion', {
    method: 'POST',
    body: { email: 'correo-malo' },
  });
  assert.strictEqual(resEmail.status, 400);

  const resPass = await api('/api/auth/confirmar-recuperacion', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', codigo: '123456', nuevaPassword: 'corta' },
  });
  assert.strictEqual(resPass.status, 400);
});

// ============================================================
// NOTIFICACIÓN MASIVA DE RECORDATORIOS
// ============================================================

test('Masivo: envía recordatorios solo a las matrículas morosas/vencidas', async () => {
  const Estudiante = require('../src/models/Estudiante');
  const Curso = require('../src/models/Curso');
  const Aula = require('../src/models/Aula');
  const Matricula = require('../src/models/Matricula');

  const curso = await Curso.crearNuevo({ nombre: 'Curso Masivo', precio: 200000, duracion: '2 semanas' });

  const crear = async (nombre, email) => {
    const est = await Estudiante.crearNuevo({
      nombre,
      apellido: 'Masivo',
      cedula: String(Math.floor(Math.random() * 1e8)),
      email,
    });
    const aula = await Aula.crearNueva({ numero: `MAS-${Math.floor(Math.random() * 1e6)}`, capacidad: 5 });
    return Matricula.crearNueva({ estudianteId: est._id, cursoId: curso._id, aulaId: aula._id });
  };

  // 2 morosas con correo, 1 morosa sin correo, 1 activa
  const m1 = await crear('Moroso Uno', 'moroso1@test.com');
  const m2 = await crear('Moroso Dos', 'moroso2@test.com');
  const m3 = await crear('Moroso Tres', null);
  const m4 = await crear('Activa Uno', 'activa@test.com');

  await m1.cambiarEstado('moroso');
  await m2.cambiarEstado('moroso');
  await m3.cambiarEstado('moroso');

  const resLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'Recuperada123!' },
  });
  const cookie = extraerCookies(resLogin);

  const res = await api('/api/matriculas/notificar-masivo', {
    method: 'POST',
    cookie,
    body: { estados: ['moroso', 'vencida'] },
  });
  assert.strictEqual(res.status, 200);
  const resultado = await res.json();
  assert.strictEqual(resultado.enviadas, 2);
  assert.strictEqual(resultado.sinCorreo, 1);
  assert.strictEqual(resultado.total, 3);
  assert.ok(!resultado.enviadas > 2 || resultado.enviadas === 2);

  // El último correo enviado va a uno de los morosos
  const correo = mailer._obtenerUltimoCorreoTest();
  assert.ok(correo);
  const para = Array.isArray(correo.to) ? correo.to[0].address : correo.to;
  assert.match(para, /moroso[12]@test.com/);
});

test('Masivo: estados no válidos responden 400', async () => {
  const resLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'empleado.nuevo@test.com', password: 'Recuperada123!' },
  });
  const cookie = extraerCookies(resLogin);

  const res = await api('/api/matriculas/notificar-masivo', {
    method: 'POST',
    cookie,
    body: { estados: ['inexistente'] },
  });
  assert.strictEqual(res.status, 400);
});

test('Masivo: sin sesión responde 401', async () => {
  const res = await api('/api/matriculas/notificar-masivo', {
    method: 'POST',
    body: { estados: ['moroso'] },
  });
  assert.strictEqual(res.status, 401);
});
