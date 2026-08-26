const stripe = require('../config/stripe');
const Matricula = require('../models/Matricula');
const { enviarCorreo, plantillaRecordatorioPago, plantillaConfirmacionPago } = require('../config/mailer');
const { ErrorAPI } = require('../utils/ErrorAPI');
const logger = require('../utils/logger');

// Servicio de pagos: concentra la lógica de Stripe, pagos simulados
// y pagos físicos. Los controladores solo orquestan estas funciones.

// Indica si hay claves reales de Stripe configuradas.
// Si el .env tiene placeholders, el sistema trabaja en modo simulación.
const stripeConfigurado = () => {
  return (
    process.env.STRIPE_SECRET_KEY &&
    !process.env.STRIPE_SECRET_KEY.includes('replace') &&
    !process.env.STRIPE_SECRET_KEY.includes('change')
  );
};

// Crea una sesión de pago para una matrícula.
// Con Stripe real devuelve la URL de checkout; sin claves, devuelve
// una URL de simulación para probar el flujo completo sin dinero real.
// successUrl/cancelUrl opcionales (el flujo público usa páginas propias).
const crearSesionPago = async (matriculaId, monto, { successUrl, cancelUrl } = {}) => {
  const matricula = await Matricula.findById(matriculaId)
    .populate('estudiante', 'nombre email cedula apellido')
    .populate('curso', 'nombre');

  if (!matricula) {
    logger.error(`Matrícula no encontrada: ${matriculaId}`);
    throw new ErrorAPI('Matrícula no encontrada', 404);
  }

  const urlExito = successUrl || `${process.env.APP_URL}/pagos/exito?session_id={CHECKOUT_SESSION_ID}&matricula=${matriculaId}`;
  const urlCancelar = cancelUrl || `${process.env.APP_URL}/pagos?cancelado=1`;

  if (stripeConfigurado()) {
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: 'cop',
            product_data: {
              name: `Pago matrícula - ${matricula.curso.nombre}`,
              description: `Estudiante: ${matricula.estudiante.nombre} ${matricula.estudiante.apellido}`,
            },
            unit_amount: monto * 100,
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: urlExito,
      cancel_url: urlCancelar,
      metadata: { matriculaId, monto: String(monto) },
    });

    logger.exito(`Sesión de Stripe creada: ${session.id}`);
    return { sessionId: session.id, url: session.url, modo: 'stripe' };
  }

  // Modo simulación (sin claves reales de Stripe)
  const sessionId = `sim_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  logger.proceso(
    `Sesión simulada creada: ${sessionId} para matrícula ${matriculaId}, monto $${monto}`
  );

  return {
    sessionId,
    url: `/pagos/simular-pago?session_id=${sessionId}&matricula=${matriculaId}&monto=${monto}`,
    modo: 'simulacion',
  };
};

// Confirma un pago hecho con la simulación y lo registra en la matrícula
const confirmarPagoSimulado = async (matriculaId, monto) => {
  const matricula = await Matricula.findById(matriculaId);
  if (!matricula) {
    logger.error(`Matrícula no encontrada: ${matriculaId}`);
    throw new ErrorAPI('Matrícula no encontrada', 404);
  }

  await matricula.agregarPago(parseFloat(monto), 'stripe', `sim_${Date.now()}`);
  logger.exito(`Pago simulado confirmado: matrícula ${matriculaId}, monto $${monto}`);

  await notificarPagoConfirmado(matriculaId, parseFloat(monto));

  return matricula;
};

// Envía al estudiante el correo de confirmación con los próximos pasos.
// No falla si el estudiante no tiene correo registrado (se omite).
const notificarPagoConfirmado = async (matriculaId, monto) => {
  try {
    const matricula = await Matricula.findById(matriculaId)
      .populate('estudiante')
      .populate('curso');
    const estudiante = matricula && matricula.estudiante;
    if (!estudiante || !estudiante.email) return;

    const Configuracion = require('../models/Configuracion');
    const config = await Configuracion.obtenerGeneral().catch(() => null);

    await enviarCorreo({
      para: estudiante.email,
      asunto: 'SchoolNode - Confirmación de pago de tu matrícula',
      html: plantillaConfirmacionPago({
        nombre: estudiante.nombre,
        curso: matricula.curso ? matricula.curso.nombre : 'tu curso',
        montoPagado: monto,
        saldo: matricula.saldoPendiente || 0,
        fechaVencimiento: matricula.fechaVencimiento,
        institucion: config ? config.nombreInstitucion : null,
        appUrl: process.env.APP_URL,
      }),
    });
    logger.exito(`Confirmación de pago enviada a ${estudiante.email} (matrícula ${matriculaId})`);
  } catch (error) {
    logger.error(`Error enviando confirmación de pago: ${error.message}`);
  }
};

// Registra un pago en efectivo/transferencia hecho presencialmente
const registrarPagoFisico = async (matriculaId, monto) => {
  const matricula = await Matricula.findById(matriculaId);
  if (!matricula) {
    logger.error(`Matrícula no encontrada: ${matriculaId}`);
    throw new ErrorAPI('Matrícula no encontrada', 404);
  }

  await matricula.agregarPago(monto, 'fisico');
  logger.exito(`Pago físico registrado: $${monto} para matrícula ${matriculaId}`);

  return matricula;
};

// Procesa el webhook de Stripe: verifica la firma y registra el pago.
// Necesita el body CRUDO (raw) para poder verificar la firma.
const procesarWebhookStripe = async (rawBody, firma) => {
  const event = stripe.webhooks.constructEvent(
    rawBody,
    firma,
    process.env.STRIPE_WEBHOOK_SECRET
  );

  logger.proceso(`Webhook recibido: ${event.type}`);

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const { matriculaId, monto } = session.metadata;

    const matricula = await Matricula.findById(matriculaId);
    if (matricula) {
      // Idempotencia: si Stripe reintenta el mismo evento (mismo payment_intent),
      // NO volver a acreditar el pago.
      const yaRegistrado = matricula.pagos.some(
        (pago) => pago.stripePaymentId && pago.stripePaymentId === session.payment_intent
      );
      if (!yaRegistrado) {
        await matricula.agregarPago(parseFloat(monto), 'stripe', session.payment_intent);
        logger.exito(`Pago registrado vía Stripe: ${session.id}`);
        const { registrarAuditoria } = require('../utils/auditoria');
        await registrarAuditoria(null, 'pago', 'pago', matricula._id, {
          monto: parseFloat(monto),
          metodo: 'stripe',
          paymentIntent: session.payment_intent,
        });
        await notificarPagoConfirmado(matriculaId, parseFloat(monto));
      } else {
        logger.proceso(`Webhook duplicado ignorado: ${session.id}`);
      }
    }
  }

  return { received: true };
};

// Envía un recordatorio de pago al correo del estudiante de una matrícula.
// Requiere que la matrícula exista y que el estudiante tenga correo registrado.
const enviarRecordatorioPago = async (matriculaId) => {
  const matricula = await Matricula.findById(matriculaId).populate('estudiante').populate('curso');
  if (!matricula) {
    logger.error(`Matrícula no encontrada: ${matriculaId}`);
    throw new ErrorAPI('Matrícula no encontrada', 404);
  }

  const estudiante = matricula.estudiante;
  if (!estudiante || !estudiante.email) {
    logger.error(`Estudiante sin correo registrado: ${matriculaId}`);
    throw new ErrorAPI('El estudiante no tiene un correo registrado', 400);
  }

  const saldo = matricula.saldoPendiente || 0;
  if (saldo <= 0) {
    logger.error(`Matrícula sin saldo pendiente: ${matriculaId}`);
    throw new ErrorAPI('La matrícula no tiene saldo pendiente', 400);
  }

  await enviarCorreoRecordatorio(matricula);

  logger.exito(`Recordatorio de pago enviado a ${estudiante.email} (matrícula ${matriculaId})`);
  return { enviado: true, para: estudiante.email, saldo, fechaVencimiento: matricula.fechaVencimiento };
};

// Construye y envía el correo de recordatorio para una matrícula cargada
// (con estudiante y curso populados).
const enviarCorreoRecordatorio = async (matricula) => {
  await enviarCorreo({
    para: matricula.estudiante.email,
    asunto: `SchoolNode - Recordatorio de pago: ${matricula.curso ? matricula.curso.nombre : 'matrícula'}`,
    html: plantillaRecordatorioPago({
      nombre: matricula.estudiante.nombre,
      curso: matricula.curso ? matricula.curso.nombre : 'matrícula',
      saldo: matricula.saldoPendiente || 0,
      fechaVencimiento: matricula.fechaVencimiento,
      appUrl: process.env.APP_URL,
    }),
  });
};

// Envía recordatorios masivos a todas las matrículas en los estados indicados
// con saldo pendiente. Devuelve el resumen (enviadas / sin correo / total).
const enviarRecordatoriosMasivos = async ({ estados = ['moroso'] } = {}) => {
  const validos = ['activa', 'vencida', 'moroso', 'cancelada'];
  const filtroEstados = (Array.isArray(estados) ? estados : [estados]).filter((e) =>
    validos.includes(e)
  );
  if (filtroEstados.length === 0) {
    throw new ErrorAPI('Estados no válidos', 400);
  }

  const matriculas = await Matricula.find({
    estado: { $in: filtroEstados },
    saldoPendiente: { $gt: 0 },
  })
    .populate('estudiante')
    .populate('curso')
    .limit(100);

  let enviadas = 0;
  let sinCorreo = 0;
  for (const matricula of matriculas) {
    if (!matricula.estudiante || !matricula.estudiante.email) {
      sinCorreo++;
      continue;
    }
    await enviarCorreoRecordatorio(matricula);
    enviadas++;
  }

  logger.exito(`Recordatorios masivos: ${enviadas} enviados, ${sinCorreo} sin correo, de ${matriculas.length}`);
  return { enviadas, sinCorreo, total: matriculas.length };
};

module.exports = {
  stripeConfigurado,
  crearSesionPago,
  confirmarPagoSimulado,
  registrarPagoFisico,
  procesarWebhookStripe,
  enviarRecordatorioPago,
  enviarRecordatoriosMasivos,
};