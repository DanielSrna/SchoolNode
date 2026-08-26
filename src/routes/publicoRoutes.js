const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');
const Curso = require('../models/Curso');
const Aula = require('../models/Aula');
const Estudiante = require('../models/Estudiante');
const Matricula = require('../models/Matricula');
const pagoService = require('../services/pagoService');
const { responderError, ErrorAPI } = require('../utils/ErrorAPI');
const validarCampos = require('../middleware/validarCampos');
const logger = require('../utils/logger');

// ============================================================
// Rutas PÚBLICAS: registro de estudiantes y pago en línea.
// Están pensadas para integrarse en el sitio web de la escuela
// (sin sesión). Todas con rate limiting por IP.
// ============================================================

const limiteRegistro = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos de registro. Intenta de nuevo más tarde' },
});

// GET /api/publico/cursos - Cursos activos (para el formulario público)
router.get('/cursos', async (req, res) => {
  try {
    const cursos = await Curso.listarActivos();
    res.json(cursos);
  } catch (error) {
    logger.error(`Error listando cursos públicos: ${error.message}`);
    responderError(res, error);
  }
});

// POST /api/publico/registro - Auto-registro de estudiante + matrícula
router.post(
  '/registro',
  limiteRegistro,
  [
    body('nombre').notEmpty().withMessage('Nombre requerido').trim(),
    body('apellido').notEmpty().withMessage('Apellido requerido').trim(),
    body('cedula')
      .notEmpty().withMessage('Cédula requerida')
      .matches(/^\d+$/).withMessage('La cédula solo debe contener números')
      .trim(),
    body('email').optional({ values: 'falsy' }).isEmail().withMessage('Email no válido'),
    body('telefono').optional({ values: 'falsy' }).trim(),
    body('fechaNacimiento').optional({ values: 'falsy' }).isISO8601().withMessage('Fecha de nacimiento no válida'),
    body('cursoId').isMongoId().withMessage('Curso no válido'),
  ],
  validarCampos,
  async (req, res) => {
    try {
      const { nombre, apellido, cedula, email, telefono, fechaNacimiento, cursoId } = req.body;

      // 1. El curso debe existir y estar activo
      const curso = await Curso.findById(cursoId);
      if (!curso || !curso.activo) {
        throw new ErrorAPI('El curso seleccionado no está disponible', 400);
      }

      // 2. Buscar un aula activa con cupo (la menos poblada)
      const aulas = await Aula.listarActivasConPoblacion();
      const aulasConCupo = aulas
        .filter((a) => a.poblacionActual < a.capacidad)
        .sort((a, b) => a.poblacionActual - b.poblacionActual);
      if (aulasConCupo.length === 0) {
        throw new ErrorAPI('No hay cupos disponibles en este momento', 400);
      }
      const aula = aulasConCupo[0];

      // 3. Crear el estudiante (rechaza cédula duplicada)
      const estudiante = await Estudiante.crearNuevo({
        nombre,
        apellido,
        cedula,
        email,
        telefono,
        fechaNacimiento,
      });

      // 4. Crear la matrícula (aplica las reglas de negocio)
      const matricula = await Matricula.crearNueva({
        estudianteId: estudiante._id,
        cursoId: curso._id,
        aulaId: aula._id,
      });

      logger.exito(`Registro público: estudiante ${cedula} matriculado en ${curso.nombre}`);
      res.status(201).json({
        mensaje: 'Registro exitoso',
        matriculaId: matricula._id,
        saldo: matricula.saldoPendiente,
        fechaVencimiento: matricula.fechaVencimiento,
        estudiante: {
          nombre: estudiante.nombre,
          apellido: estudiante.apellido,
          cedula: estudiante.cedula,
          email: estudiante.email,
        },
        curso: { nombre: curso.nombre, precio: curso.precio, duracion: curso.duracion },
        aula: { numero: aula.numero },
      });
    } catch (error) {
      logger.error(`Error en registro público: ${error.message}`);
      responderError(res, error);
    }
  }
);

// POST /api/publico/pagar - Crea la sesión de pago del saldo de una matrícula
router.post(
  '/pagar',
  limiteRegistro,
  [body('matriculaId').isMongoId().withMessage('Matrícula no válida')],
  validarCampos,
  async (req, res) => {
    try {
      const matricula = await Matricula.findById(req.body.matriculaId);
      if (!matricula) throw new ErrorAPI('Matrícula no encontrada', 404);
      if ((matricula.saldoPendiente || 0) <= 0) {
        throw new ErrorAPI('La matrícula no tiene saldo pendiente', 400);
      }

      const sesion = await pagoService.crearSesionPago(req.body.matriculaId, matricula.saldoPendiente, {
        successUrl: `${process.env.APP_URL}/registro/exito?matricula=${req.body.matriculaId}`,
        cancelUrl: `${process.env.APP_URL}/registro?cancelado=1`,
      });

      res.json(sesion);
    } catch (error) {
      logger.error(`Error creando pago público: ${error.message}`);
      responderError(res, error);
    }
  }
);

// POST /api/publico/confirmar-simulacion - Confirma el pago en modo simulación.
// SOLO disponible con claves de prueba (nunca con Stripe real).
router.post(
  '/confirmar-simulacion',
  limiteRegistro,
  [body('matriculaId').isMongoId().withMessage('Matrícula no válida')],
  validarCampos,
  async (req, res) => {
    try {
      if (pagoService.stripeConfigurado()) {
        throw new ErrorAPI('La simulación no está disponible', 404);
      }
      const matricula = await Matricula.findById(req.body.matriculaId);
      if (!matricula) throw new ErrorAPI('Matrícula no encontrada', 404);
      if ((matricula.saldoPendiente || 0) <= 0) {
        throw new ErrorAPI('La matrícula no tiene saldo pendiente', 400);
      }
      const confirmada = await pagoService.confirmarPagoSimulado(
        req.body.matriculaId,
        matricula.saldoPendiente
      );
      res.json({ success: true, matricula: confirmada });
    } catch (error) {
      logger.error(`Error confirmando pago simulado público: ${error.message}`);
      responderError(res, error);
    }
  }
);

module.exports = router;
