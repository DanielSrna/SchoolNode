// Flujo público: registro de estudiantes sin sesión (sitio web de la escuela).
//   - listado público de cursos activos
//   - auto-registro de estudiante + matrícula con reglas de negocio
//   - creación de sesión de pago del saldo (simulación)
//   - confirmación del pago simulado
//   - protección con validaciones y sin necesidad de autenticación

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const mongoose = require('mongoose');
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
let Matricula;
let Aula;

const api = (ruta, { method = 'GET', body } = {}) =>
  fetch(`${baseURL}${ruta}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

// Crea un aula fresca con cupo: el endpoint público elige la menos poblada,
// así cada prueba registra en su propio aula sin interferir con las demás.
const crearAulaFresca = () =>
  Aula.crearNueva({ numero: `PUB-${Math.floor(Math.random() * 1e6)}`, capacidad: 10 });

const registroValido = (cedula, extra = {}) =>
  api('/api/publico/registro', {
    method: 'POST',
    body: {
      nombre: 'Estudiante',
      apellido: 'Público',
      cedula,
      email: `${cedula}@test.com`,
      cursoId: String(datos.curso._id),
      ...extra,
    },
  });

before(async () => {
  await conectarTestDB('schoolnode_test_publico');
  await limpiarDB();

  const app = require('../src/app');
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseURL = `http://127.0.0.1:${server.address().port}`;

  Matricula = require('../src/models/Matricula');
  Aula = require('../src/models/Aula');
  datos = await crearDatosBase();
});

after(async () => {
  server.close();
  await limpiarDB();
  await desconectarDB();
});

test('Público: la página de registro se sirve sin sesión (200)', async () => {
  const res = await fetch(`${baseURL}/registro`);
  assert.strictEqual(res.status, 200);
  const html = await res.text();
  assert.match(html, /Registro de Estudiante/);
});

test('Público: lista los cursos activos sin sesión', async () => {
  const res = await api('/api/publico/cursos');
  assert.strictEqual(res.status, 200);
  const cursos = await res.json();
  assert.ok(Array.isArray(cursos));
  assert.ok(cursos.some((c) => c.nombre === 'Curso Prueba'));
});

test('Público: auto-registro crea estudiante y matrícula con saldo', async () => {
  await crearAulaFresca();
  const res = await registroValido('777000111');
  assert.strictEqual(res.status, 201);
  const resultado = await res.json();
  assert.strictEqual(resultado.mensaje, 'Registro exitoso');
  assert.strictEqual(resultado.saldo, 300000); // precio del curso del dataset
  assert.strictEqual(resultado.estudiante.cedula, '777000111');
  assert.ok(resultado.matriculaId);
  assert.ok(resultado.aula.numero);

  // La matrícula existe con estado activa
  const matricula = await Matricula.findById(resultado.matriculaId);
  assert.ok(matricula);
  assert.strictEqual(matricula.estado, 'activa');
  assert.strictEqual(matricula.saldoPendiente, 300000);
});

test('Público: cédula duplicada se rechaza con 400', async () => {
  await crearAulaFresca();
  const res = await registroValido('999888777'); // cédula del estudiante del dataset base
  assert.strictEqual(res.status, 400);
  assert.strictEqual((await res.json()).error, 'Cédula ya registrada');
});

test('Público: curso inexistente o con cédula inválida responde 400', async () => {
  const idInexistente = new mongoose.Types.ObjectId();
  const resCurso = await api('/api/publico/registro', {
    method: 'POST',
    body: {
      nombre: 'X',
      apellido: 'Y',
      cedula: '777000222',
      cursoId: String(idInexistente),
    },
  });
  assert.strictEqual(resCurso.status, 400);

  const resCedula = await api('/api/publico/registro', {
    method: 'POST',
    body: {
      nombre: 'X',
      apellido: 'Y',
      cedula: 'ABC',
      cursoId: String(datos.curso._id),
    },
  });
  assert.strictEqual(resCedula.status, 400);
});

test('Público: crear pago del saldo responde modo simulación', async () => {
  await crearAulaFresca();
  const resReg = await registroValido('777000444');
  const registro = await resReg.json();

  const res = await api('/api/publico/pagar', {
    method: 'POST',
    body: { matriculaId: registro.matriculaId },
  });
  assert.strictEqual(res.status, 200);
  const sesion = await res.json();
  assert.strictEqual(sesion.modo, 'simulacion');
  assert.ok(sesion.sessionId.startsWith('sim_'));
});

test('Público: confirmar simulación acredita el saldo completo', async () => {
  await crearAulaFresca();
  const resReg = await registroValido('777000555');
  const registro = await resReg.json();

  const res = await api('/api/publico/confirmar-simulacion', {
    method: 'POST',
    body: { matriculaId: registro.matriculaId },
  });
  assert.strictEqual(res.status, 200);
  const { matricula } = await res.json();
  assert.strictEqual(matricula.saldoPendiente, 0);
  assert.strictEqual(matricula.totalPagado, 300000);
  assert.strictEqual(matricula.estado, 'activa');
});

test('Público: pagar una matrícula inexistente responde 404', async () => {
  const idInexistente = new mongoose.Types.ObjectId();
  const res = await api('/api/publico/pagar', {
    method: 'POST',
    body: { matriculaId: String(idInexistente) },
  });
  assert.strictEqual(res.status, 404);
});

test('Público: la página de éxito de pago se sirve sin sesión (200)', async () => {
  const res = await fetch(`${baseURL}/registro/exito`);
  assert.strictEqual(res.status, 200);
  const html = await res.text();
  assert.match(html, /Pago exitoso/);
});

test('Público: sin cupos en las aulas se rechaza con 400', async () => {
  // Llenar TODAS las aulas activas (capacidad = población actual);
  // las vacías se desactivan para que no ofrezcan cupo.
  const aulas = await Aula.find({ activo: true });
  assert.ok(aulas.length > 0, 'Debe existir al menos un aula');
  for (const aula of aulas) {
    const poblacion = await aula.obtenerPoblacionActual();
    if (poblacion === 0) {
      await aula.desactivar();
    } else {
      aula.capacidad = poblacion;
      await aula.save();
    }
  }

  const res = await registroValido('777000333');
  assert.strictEqual(res.status, 400);
  assert.match((await res.json()).error, /cupos disponibles/);
});
