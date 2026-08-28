const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const User = require('../models/User');
const Curso = require('../models/Curso');
const Aula = require('../models/Aula');
const Estudiante = require('../models/Estudiante');
const Matricula = require('../models/Matricula');
const CorreoDemo = require('../models/CorreoDemo');
const TokenAccion = require('../models/TokenAccion');
const authService = require('../services/authService');
const pagoService = require('../services/pagoService');
const {
  enviarCorreo,
  plantillaCodigo,
  plantillaRecordatorioPago,
  plantillaConfirmacionPago,
  plantillaCambioCredenciales,
} = require('../config/mailer');
const authMiddleware = require('../middleware/authMiddleware');
const roleMiddleware = require('../middleware/roleMiddleware');
const validarCampos = require('../middleware/validarCampos');
const { responderError, ErrorAPI } = require('../utils/ErrorAPI');
const logger = require('../utils/logger');

// ============================================================
// MENÚ MAESTRO DE DESARROLLO (solo con DEMO_MODE=true, solo admin)
// Herramientas para probar los aspectos difíciles de demostrar:
// correos, webhooks, morosidad, seguridad y datos de prueba.
// ============================================================

const limitePruebas = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas peticiones de prueba. Intenta de nuevo más tarde' },
});

router.use(authMiddleware);
router.use(roleMiddleware(['admin']));
router.use(limitePruebas);

// ---------- A. CORREOS ----------

// GET /api/pruebas/ultimo-codigo - Último código de verificación generado
router.get('/ultimo-codigo', async (req, res) => {
  try {
    const ultimo = await CorreoDemo.findOne({ codigo: { $ne: null } }).sort({ createdAt: -1 });
    res.json(ultimo ? { codigo: ultimo.codigo, para: ultimo.para, fecha: ultimo.createdAt } : { codigo: null });
  } catch (error) {
    logger.error(`Error obteniendo último código: ${error.message}`);
    responderError(res, error);
  }
});

// GET /api/pruebas/correos - Historial reciente de correos
router.get('/correos', async (req, res) => {
  try {
    const correos = await CorreoDemo.find({}).sort({ createdAt: -1 }).limit(20);
    res.json(correos);
  } catch (error) {
    logger.error(`Error listando correos demo: ${error.message}`);
    responderError(res, error);
  }
});

// GET /api/pruebas/resumen - Instantánea de la base para la presentación
router.get('/resumen', async (req, res) => {
  try {
    const [estadisticas, cursos, aulas, usuarios, notificaciones] = await Promise.all([
      Matricula.estadisticasDashboard(),
      Curso.countDocuments(),
      Aula.countDocuments(),
      User.countDocuments(),
      mongoose.model('Notificacion').countDocuments(),
    ]);
    logger.exito(
      `Resumen enviado: ${estadisticas.totalEstudiantes} estudiantes, ${cursos} cursos, ${aulas} aulas, ${estadisticas.matriculasActivas + estadisticas.matriculasVencidas + estadisticas.matriculasMorosas + estadisticas.matriculasCanceladas} matrículas`
    );
    res.json({
      ...estadisticas,
      totalCursos: cursos,
      totalAulas: aulas,
      totalUsuarios: usuarios,
      totalNotificaciones: notificaciones,
    });
  } catch (error) {
    logger.error(`Error obteniendo resumen: ${error.message}`);
    responderError(res, error);
  }
});

// POST /api/pruebas/enviar-correo - Envía un correo de prueba a cualquier destino
router.post(
  '/enviar-correo',
  [
    body('para').isEmail().withMessage('Destinatario inválido'),
    body('tipo').isIn(['codigo', 'recordatorio', 'confirmacion-pago', 'credenciales'])
      .withMessage('Tipo de correo no válido'),
  ],
  validarCampos,
  async (req, res) => {
    try {
      const { para, tipo } = req.body;
      let asunto = '';
      let html = '';

      if (tipo === 'codigo') {
        const codigo = String(Math.floor(100000 + Math.random() * 900000));
        asunto = 'SchoolNode - Código de verificación (prueba)';
        html = plantillaCodigo('Estudiante de prueba', codigo, 'verificar tu cuenta');
      } else if (tipo === 'recordatorio') {
        const matricula = await Matricula.findOne({ saldoPendiente: { $gt: 0 } })
          .populate('estudiante').populate('curso');
        if (!matricula) throw new ErrorAPI('No hay matrículas con saldo pendiente para el ejemplo', 400);
        asunto = `SchoolNode - Recordatorio de pago: ${matricula.curso ? matricula.curso.nombre : 'matrícula'}`;
        html = plantillaRecordatorioPago({
          nombre: 'Estudiante de prueba',
          curso: matricula.curso ? matricula.curso.nombre : 'matrícula',
          saldo: matricula.saldoPendiente,
          fechaVencimiento: matricula.fechaVencimiento,
          appUrl: process.env.APP_URL,
        });
      } else if (tipo === 'confirmacion-pago') {
        const matricula = await Matricula.findOne({})
          .populate('estudiante').populate('curso');
        if (!matricula) throw new ErrorAPI('No hay matrículas para el ejemplo', 400);
        asunto = 'SchoolNode - Confirmación de pago de tu matrícula';
        html = plantillaConfirmacionPago({
          nombre: 'Estudiante de prueba',
          curso: matricula.curso ? matricula.curso.nombre : 'tu curso',
          montoPagado: matricula.totalPagado || 0,
          saldo: matricula.saldoPendiente || 0,
          fechaVencimiento: matricula.fechaVencimiento,
          institucion: 'Institución de prueba',
          appUrl: process.env.APP_URL,
        });
      } else {
        asunto = 'SchoolNode - Credenciales de acceso actualizadas';
        html = plantillaCambioCredenciales('Administrador', { nuevoEmail: para });
      }

      await enviarCorreo({ para, asunto, html });
      res.json({ enviado: true, para, asunto });
    } catch (error) {
      logger.error(`Error enviando correo de prueba: ${error.message}`);
      responderError(res, error);
    }
  }
);

// ---------- B. PAGOS / STRIPE ----------

// POST /api/pruebas/webhook-stripe - Simula el webhook con firma real
router.post(
  '/webhook-stripe',
  [
    body('matriculaId').isMongoId().withMessage('Matrícula no válida'),
    body('monto').isFloat({ min: 1 }).withMessage('Monto inválido'),
  ],
  validarCampos,
  async (req, res) => {
    try {
      const { matriculaId, monto } = req.body;
      const matricula = await Matricula.findById(matriculaId);
      if (!matricula) throw new ErrorAPI('Matrícula no encontrada', 404);

      // Evento DETERMINISTA: mismo matrícula+monto → mismo payment_intent.
      // Así presionar el botón 2 veces simula el retry de Stripe del MISMO
      // evento y se demuestra la idempotencia (no duplica el pago).
      const eventoId = `demo_${matriculaId}_${monto}`;
      const evento = {
        id: `evt_${eventoId}`,
        type: 'checkout.session.completed',
        data: {
          object: {
            id: `cs_${eventoId}`,
            payment_intent: `pi_${eventoId}`,
            metadata: { matriculaId: String(matriculaId), monto: String(monto) },
          },
        },
      };

      const crypto = require('crypto');
      const payload = JSON.stringify(evento);
      const timestamp = Math.floor(Date.now() / 1000);
      const firma = crypto
        .createHmac('sha256', process.env.STRIPE_WEBHOOK_SECRET)
        .update(`${timestamp}.${payload}`)
        .digest('hex');

      await pagoService.procesarWebhookStripe(payload, `t=${timestamp},v1=${firma}`);

      const actualizada = await Matricula.findById(matriculaId);
      res.json({
        recibido: true,
        pagosRegistrados: actualizada.pagos.length,
        totalPagado: actualizada.totalPagado,
        nota: 'Presiona 2 veces para verificar la idempotencia (no duplica el pago)',
      });
    } catch (error) {
      logger.error(`Error simulando webhook: ${error.message}`);
      responderError(res, error);
    }
  }
);

// POST /api/pruebas/simular-pago - Acredita un monto a una matrícula
router.post(
  '/simular-pago',
  [
    body('matriculaId').isMongoId().withMessage('Matrícula no válida'),
    body('monto').isFloat({ min: 1 }).withMessage('Monto inválido'),
  ],
  validarCampos,
  async (req, res) => {
    try {
      const { matriculaId, monto } = req.body;
      const matricula = pagoService.stripeConfigurado()
        ? await pagoService.registrarPagoFisico(matriculaId, monto)
        : await pagoService.confirmarPagoSimulado(matriculaId, monto);
      res.json({ saldoPendiente: matricula.saldoPendiente, totalPagado: matricula.totalPagado });
    } catch (error) {
      logger.error(`Error simulando pago: ${error.message}`);
      responderError(res, error);
    }
  }
);

// ---------- C. TIEMPO / MOROSIDAD ----------

// POST /api/pruebas/forzar-vencimiento - Pone la fecha en el pasado
router.post(
  '/forzar-vencimiento',
  [body('matriculaId').isMongoId().withMessage('Matrícula no válida')],
  validarCampos,
  async (req, res) => {
    try {
      const matricula = await Matricula.findById(req.body.matriculaId);
      if (!matricula) throw new ErrorAPI('Matrícula no encontrada', 404);

      // 8 días de atraso: supera el período de gracia y muestra el semáforo
      // ROJO (moroso). Las matrículas con saldo 0 no cambian por diseño.
      matricula.fechaVencimiento = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      await matricula.save();

      const cambia = matricula.verificarVencimiento();
      await matricula.save();

      res.json({
        fechaVencimiento: matricula.fechaVencimiento,
        estado: matricula.estado,
        saldoPendiente: matricula.saldoPendiente,
        nota: cambia
          ? 'Matrícula marcada como VENCIDA/MOROSA por fecha vencida con saldo pendiente. Recarga Matrículas para ver el semáforo.'
          : 'La matrícula está pagada en su totalidad (saldo $0): una fecha vencida no la convierte en morosa. Crea una matrícula demo "vencida" o "morosa" para ver el semáforo.',
      });
    } catch (error) {
      logger.error(`Error forzando vencimiento: ${error.message}`);
      responderError(res, error);
    }
  }
);

// POST /api/pruebas/crear-matricula-demo - Crea estudiante + matrícula de prueba
router.post(
  '/crear-matricula-demo',
  [body('estado').isIn(['activa', 'vencida', 'moroso']).withMessage('Estado no válido')],
  validarCampos,
  async (req, res) => {
    try {
      const { estado } = req.body;
      const curso = await Curso.findOne({ activo: true });
      if (!curso) throw new ErrorAPI('No hay cursos activos', 400);
      const aula = await Aula.findOne({ activo: true });
      if (!aula) throw new ErrorAPI('No hay aulas activas', 400);

      const sufijo = Date.now().toString().slice(-6);
      const estudiante = await Estudiante.crearNuevo({
        nombre: 'Demo',
        apellido: estado,
        cedula: `9${sufijo}`,
        email: `demo.${sufijo}@test.local`,
      });

      const matricula = await Matricula.crearNueva({
        estudianteId: estudiante._id,
        cursoId: curso._id,
        aulaId: aula._id,
      });

      if (estado === 'activa') {
        await matricula.agregarPago(curso.precio, 'fisico');
      } else {
        matricula.fechaVencimiento = new Date(
          Date.now() - (estado === 'moroso' ? 8 : 1) * 24 * 60 * 60 * 1000
        );
        await matricula.save();
        matricula.verificarVencimiento();
        await matricula.save();
      }

      res.status(201).json({
        matriculaId: matricula._id,
        estudiante: estudiante.cedula,
        curso: curso.nombre,
        saldo: matricula.saldoPendiente,
        estado: matricula.estado,
      });
    } catch (error) {
      logger.error(`Error creando matrícula demo: ${error.message}`);
      responderError(res, error);
    }
  }
);

// ---------- D. SEGURIDAD ----------

// POST /api/pruebas/rotacion-demo - Demuestra la rotación de tokens en vivo
router.post('/rotacion-demo', async (req, res) => {
  try {
    // Usuario temporal para no tocar la sesión del admin
    const tempEmail = `rotacion.${Date.now()}@test.local`;
    const tempUser = await User.crearEmpleado({
      email: tempEmail,
      password: 'Password123!',
      nombre: 'Rotación Demo',
      rol: 'empleado',
    });

    const sesion1 = await authService.login(tempEmail, 'Password123!');
    const sesion2 = await authService.renovarSesion(sesion1.refreshToken);

    let reusoRechazado = false;
    try {
      await authService.renovarSesion(sesion1.refreshToken);
    } catch (error) {
      reusoRechazado = error.message === 'Sesión inválida';
    }

    const token1Diferente = sesion1.refreshToken !== sesion2.refreshToken;
    await User.deleteOne({ _id: tempUser._id });

    res.json({
      ok: reusoRechazado && token1Diferente,
      rotacion: token1Diferente ? 'OK - se emitió un token nuevo' : 'FALLO',
      reusoTokenViejo: reusoRechazado ? 'OK - rechazado con 401' : 'FALLO',
    });
  } catch (error) {
    logger.error(`Error en demo de rotación: ${error.message}`);
    responderError(res, error);
  }
});

// ---------- E. DATOS ----------

// POST /api/pruebas/datos-demo - Carga datos de demostración sin borrar
router.post('/datos-demo', async (req, res) => {
  try {
    const { seed } = require('../seeds/seed');
    const datos = { estudiantes: 0, cursos: 0, aulas: 0, matriculas: 0 };

    // Cursos si no hay suficientes
    if ((await Curso.countDocuments()) < 2) {
      const curso = await Curso.crearNuevo({
        nombre: 'Curso Demo',
        precio: 300000,
        duracion: '4 semanas',
      });
      datos.cursos += 1;
      datos.cursoDemo = curso._id;
    }

    if ((await Aula.countDocuments()) === 0) {
      await Aula.crearNueva({ numero: 'DEMO1', capacidad: 15 });
      datos.aulas += 1;
    }

    // Estudiantes demo (5, con cédulas fijas para no duplicar)
    const estados = ['activa', 'activa', 'vencida', 'moroso', 'moroso'];
    const cedulas = ['900100', '900101', '900102', '900103', '900104'];
    const curso = await Curso.findOne({ activo: true });

    for (let i = 0; i < cedulas.length; i++) {
      const existe = await Estudiante.findOne({ cedula: cedulas[i] });
      if (existe) continue;

      // Elegir un aula activa con cupo (la menos poblada)
      const aulas = await Aula.listarActivasConPoblacion();
      const aula = aulas
        .filter((a) => a.poblacionActual < a.capacidad)
        .sort((a, b) => a.poblacionActual - b.poblacionActual)[0];

      const estudiante = await Estudiante.crearNuevo({
        nombre: 'Demo',
        apellido: `Estudiante ${i + 1}`,
        cedula: cedulas[i],
        email: `demo.${cedulas[i]}@test.local`,
      });
      datos.estudiantes += 1;

      if (curso && aula) {
        const matricula = await Matricula.crearNueva({
          estudianteId: estudiante._id,
          cursoId: curso._id,
          aulaId: aula._id,
        });
        const estado = estados[i];
        if (estado === 'activa') {
          await matricula.agregarPago(curso.precio, 'fisico');
        } else {
          matricula.fechaVencimiento = new Date(
            Date.now() - (estado === 'moroso' ? 8 : 1) * 24 * 60 * 60 * 1000
          );
          await matricula.save();
          matricula.verificarVencimiento();
          await matricula.save();
        }
        datos.matriculas += 1;
      }
    }

    res.json({ ...datos, mensaje: 'Datos de demostración cargados (no se borró nada)' });
  } catch (error) {
    logger.error(`Error cargando datos demo: ${error.message}`);
    responderError(res, error);
  }
});

// POST /api/pruebas/seed - Ejecuta el seed completo (BORRA TODOS LOS DATOS)
router.post('/seed', async (req, res) => {
  try {
    const { seed } = require('../seeds/seed');
    await seed();
    res.json({ mensaje: 'Seed ejecutado correctamente (todos los datos fueron reemplazados)' });
  } catch (error) {
    logger.error(`Error ejecutando seed desde el panel: ${error.message}`);
    responderError(res, error);
  }
});

module.exports = router;
