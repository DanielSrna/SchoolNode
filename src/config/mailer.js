const nodemailer = require('nodemailer');
const logger = require('../utils/logger');

// Configuración del envío de correos.
// Las credenciales llegan por variables de entorno (NUNCA en el código):
//   SMTP_HOST / SMTP_PORT → servidor SMTP propio (p. ej. Mailpit en Docker)
//   SMTP_USER / SMTP_PASS → autenticación SMTP opcional
//   EMAIL_USER            → cuenta de Gmail que envía los correos (si no hay SMTP_HOST)
//   EMAIL_APP_PASSWORD    → "contraseña de aplicación" de Google (no la normal)
//
// En modo test (NODE_ENV=test) no se envía nada real: el correo queda
// guardado en memoria para que las pruebas puedan leerlo.

// Indica si hay credenciales de correo configuradas
const correoConfigurado = () =>
  Boolean(process.env.SMTP_HOST || (process.env.EMAIL_USER && process.env.EMAIL_APP_PASSWORD));

// Crea el transporte según el entorno
const crearTransporte = () => {
  if (process.env.NODE_ENV === 'test') {
    // Transporte falso: "envía" el correo a un buffer en memoria
    return nodemailer.createTransport({ jsonTransport: true });
  }
  if (process.env.SMTP_HOST) {
    // Servidor SMTP genérico (Mailpit local o cualquier proveedor)
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT, 10) || 1025,
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' }
        : undefined,
    });
  }
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      // Google muestra la contraseña con espacios; se quitan por seguridad
      pass: (process.env.EMAIL_APP_PASSWORD || '').replace(/\s/g, ''),
    },
  });
};

const transporte = crearTransporte();

// Último correo "enviado" en modo test (para aserciones de las pruebas)
let ultimoCorreoTest = null;

// Envía un correo. Devuelve true si se envió, false si no hay configuración.
const enviarCorreo = async ({ para, asunto, html }) => {
  if (process.env.NODE_ENV !== 'test' && !correoConfigurado()) {
    logger.error('Correo no configurado: faltan SMTP_HOST o EMAIL_USER / EMAIL_APP_PASSWORD');
    return false;
  }

  const info = await transporte.sendMail({
    from: `"SchoolNode" <${process.env.EMAIL_USER || process.env.SMTP_USER || 'no-reply@schoolnode.local'}>`,
    to: para,
    subject: asunto,
    html,
  });

  // En modo demo (DEMO_MODE=true) se registra el correo para que el
  // "Menú maestro de desarrollo" pueda mostrarlo sin acceder al buzón.
  if (process.env.DEMO_MODE === 'true') {
    try {
      const CorreoDemo = require('../models/CorreoDemo');
      const matchCodigo = html.match(/\b(\d{6})\b/);
      await CorreoDemo.guardar({
        para,
        asunto,
        tipo: asunto,
        codigo: matchCodigo ? matchCodigo[1] : null,
        html,
      });
    } catch (error) {
      logger.error(`Error registrando correo demo: ${error.message}`);
    }
  }

  if (process.env.NODE_ENV === 'test') {
    // jsonTransport devuelve el mensaje serializado en info.message
    ultimoCorreoTest = JSON.parse(info.message);
    logger.proceso(`[TEST] Correo simulado para ${para}: ${asunto}`);
    return true;
  }

  logger.exito(`Correo enviado a ${para}: ${asunto}`);
  return true;
};

// Plantilla HTML del correo con el código de verificación
const plantillaCodigo = (nombre, codigo, accion) => `
  <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
    <div style="background: #0d6efd; color: #fff; padding: 16px; text-align: center; border-radius: 8px 8px 0 0;">
      <h2 style="margin: 0;">SchoolNode</h2>
    </div>
    <div style="border: 1px solid #ddd; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
      <p>Hola <strong>${nombre}</strong>,</p>
      <p>Recibimos una solicitud para <strong>${accion}</strong> en tu cuenta.
         Usa este código de verificación:</p>
      <p style="text-align: center; font-size: 32px; letter-spacing: 8px; font-weight: bold; color: #0d6efd; margin: 24px 0;">
        ${codigo}
      </p>
      <p>El código vence en <strong>10 minutos</strong>. Si no solicitaste este cambio,
         ignora este correo y tu cuenta seguirá igual.</p>
      <p style="color: #888; font-size: 12px; margin-top: 24px;">
        Este es un correo automático, por favor no respondas.
      </p>
    </div>
  </div>
`;

// Plantilla HTML del correo de recordatorio de pago (cercanía de vencimiento)
const plantillaRecordatorioPago = ({ nombre, curso, saldo, fechaVencimiento, appUrl }) => {
  const saldoTexto = `$${Number(saldo || 0).toLocaleString('es-CO')}`;
  const fechaTexto = new Date(fechaVencimiento).toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  return `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
      <div style="background: #dc3545; color: #fff; padding: 16px; text-align: center; border-radius: 8px 8px 0 0;">
        <h2 style="margin: 0;">SchoolNode</h2>
        <p style="margin: 4px 0 0; font-size: 13px;">Recordatorio de pago</p>
      </div>
      <div style="border: 1px solid #ddd; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
        <p>Hola <strong>${nombre}</strong>,</p>
        <p>Te recordamos que tu matrícula del curso <strong>${curso}</strong>
           tiene un saldo pendiente de:</p>
        <p style="text-align: center; font-size: 28px; font-weight: bold; color: #dc3545; margin: 20px 0;">
          ${saldoTexto}
        </p>
        <p>La fecha de vencimiento de tu matrícula es el <strong>${fechaTexto}</strong>.
           Realiza tu pago a tiempo para mantener tu cupo y evitar el estado de morosidad.</p>
        <p style="text-align: center; margin: 24px 0;">
          <a href="${appUrl || '#'}/pagos"
             style="background: #198754; color: #fff; text-decoration: none; padding: 12px 28px; border-radius: 6px; display: inline-block;">
            Ir a pagar
          </a>
        </p>
        <p style="color: #888; font-size: 12px; margin-top: 24px;">
          Este es un correo automático, por favor no respondas.
        </p>
      </div>
    </div>
  `;
};

// Plantilla HTML de notificación de cambio de credenciales del administrador
const plantillaCambioCredenciales = (nombre, { nuevoEmail, nuevaPassword }) => {
  const lineas = [];
  if (nuevoEmail) lineas.push(`<li>Correo de acceso: <strong>${nuevoEmail}</strong></li>`);
  if (nuevaPassword) lineas.push(`<li>Contraseña: <strong>actualizada</strong></li>`);
  return `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
      <div style="background: #198754; color: #fff; padding: 16px; text-align: center; border-radius: 8px 8px 0 0;">
        <h2 style="margin: 0;">SchoolNode</h2>
        <p style="margin: 4px 0 0; font-size: 13px;">Credenciales actualizadas</p>
      </div>
      <div style="border: 1px solid #ddd; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
        <p>Hola <strong>${nombre}</strong>,</p>
        <p>Tus credenciales de acceso al sistema SchoolNode fueron actualizadas
           desde el módulo de Ajustes. Cambios aplicados:</p>
        <ul style="margin: 16px 0;">${lineas.join('')}</ul>
        <p>Si no realizaste este cambio, contacta al desarrollador del sistema de inmediato.</p>
        <p style="color: #888; font-size: 12px; margin-top: 24px;">
          Este es un correo automático, por favor no respondas.
        </p>
      </div>
    </div>
  `;
};

// Plantilla HTML de confirmación de pago con los próximos pasos
const plantillaConfirmacionPago = ({
  nombre,
  curso,
  montoPagado,
  saldo,
  fechaVencimiento,
  institucion,
  appUrl,
}) => {
  const montoTexto = `$${Number(montoPagado || 0).toLocaleString('es-CO')}`;
  const saldoTexto = `$${Number(saldo || 0).toLocaleString('es-CO')}`;
  const fechaTexto = new Date(fechaVencimiento).toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  return `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto;">
      <div style="background: #198754; color: #fff; padding: 16px; text-align: center; border-radius: 8px 8px 0 0;">
        <h2 style="margin: 0;">SchoolNode</h2>
        <p style="margin: 4px 0 0; font-size: 13px;">Confirmación de pago de matrícula</p>
      </div>
      <div style="border: 1px solid #ddd; border-top: none; padding: 24px; border-radius: 0 0 8px 8px;">
        <p>¡Hola <strong>${nombre}</strong>! Tu pago fue recibido correctamente. 🎉</p>
        <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
          <tr>
            <td style="padding: 6px 0; color: #666;">Curso</td>
            <td style="padding: 6px 0; text-align: right;"><strong>${curso}</strong></td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #666;">Monto pagado</td>
            <td style="padding: 6px 0; text-align: right;"><strong style="color: #198754;">${montoTexto}</strong></td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #666;">Saldo pendiente</td>
            <td style="padding: 6px 0; text-align: right;"><strong>${saldoTexto}</strong></td>
          </tr>
          <tr>
            <td style="padding: 6px 0; color: #666;">Vencimiento de matrícula</td>
            <td style="padding: 6px 0; text-align: right;"><strong>${fechaTexto}</strong></td>
          </tr>
        </table>
        <div style="background: #f8f9fa; border-left: 4px solid #0d6efd; padding: 14px 16px; border-radius: 6px;">
          <p style="margin: 0 0 8px; font-weight: bold; color: #0d6efd;">Próximos pasos:</p>
          <ol style="margin: 0; padding-left: 20px; color: #333; font-size: 13.5px; line-height: 1.8;">
            <li>Acércate a <strong>${institucion || 'la institución'}</strong> presentando tu cédula para recibir información adicional sobre tu curso.</li>
            <li>El personal de la institución te informará sobre horarios, materiales y requisitos de ingreso.</li>
            <li>Conserva este correo como comprobante de tu pago.</li>
            <li>Tu matrícula quedó <strong>activa</strong> y tu cupo está garantizado.</li>
          </ol>
        </div>
        <p style="text-align: center; margin: 20px 0 0;">
          <a href="${appUrl || '#'}/registro" style="background: #0d6efd; color: #fff; text-decoration: none; padding: 10px 24px; border-radius: 6px; display: inline-block; font-size: 13px;">
            Volver al sitio
          </a>
        </p>
        <p style="color: #888; font-size: 12px; margin-top: 24px;">
          Este es un correo automático, por favor no respondas.
        </p>
      </div>
    </div>
  `;
};

module.exports = {
  enviarCorreo,
  plantillaCodigo,
  plantillaRecordatorioPago,
  plantillaCambioCredenciales,
  plantillaConfirmacionPago,
  correoConfigurado,
  // Solo para pruebas
  _obtenerUltimoCorreoTest: () => ultimoCorreoTest,
};
