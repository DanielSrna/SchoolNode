const Configuracion = require('../models/Configuracion');
const User = require('../models/User');
const { responderError, ErrorAPI } = require('../utils/ErrorAPI');
const logger = require('../utils/logger');
const { registrarAuditoria } = require('../utils/auditoria');


// Controlador de configuración: SOLO orquesta.
// Los datos viven en los modelos Configuracion y User.

// GET /api/configuracion
const obtenerConfiguracion = async (req, res) => {
  try {
    const config = await Configuracion.obtenerGeneral();
    res.json(config);
  } catch (error) {
    logger.error(`Error obteniendo configuración: ${error.message}`);
    responderError(res, error);
  }
};

// PUT /api/configuracion
const actualizarConfiguracion = async (req, res) => {
  try {
    // Validar el logo si viene: debe ser un data URI de imagen base64
    if (req.body.logoImagen !== undefined && req.body.logoImagen !== '') {
      const esImagen = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(
        req.body.logoImagen
      );
      if (!esImagen) {
        throw new ErrorAPI('El logo debe ser una imagen válida (PNG, JPG, WEBP o GIF)', 400);
      }
    }

    const config = await Configuracion.actualizarGeneral(req.body);
    logger.exito(`Configuración actualizada por: ${req.usuario.email}`);
    await registrarAuditoria(req.usuario, 'actualizar', 'configuracion', config._id, { campos: Object.keys(req.body) });
    res.json(config);
  } catch (error) {
    logger.error(`Error actualizando configuración: ${error.message}`);
    responderError(res, error);
  }
};

// POST /api/configuracion/cambiar-credenciales
const cambiarCredencialesAdmin = async (req, res) => {
  try {
    if (req.usuario.rol !== 'admin') {
      throw new ErrorAPI('Solo administradores pueden cambiar credenciales aquí', 403);
    }

    const admin = await User.findById(req.usuario._id);
    const nuevoEmail = req.body.nuevoEmail;
    const nuevaPassword = req.body.nuevaPassword;

    if (!nuevoEmail && !nuevaPassword) {
      throw new ErrorAPI('Ingresa al menos un cambio (email o contraseña)', 400);
    }

    await admin.cambiarCredenciales({ nuevoEmail, nuevaPassword });

    // Notificar por correo el cambio (al correo vigente del admin)
    const { enviarCorreo, plantillaCambioCredenciales } = require('../config/mailer');
    await enviarCorreo({
      para: admin.email,
      asunto: 'SchoolNode - Credenciales de acceso actualizadas',
      html: plantillaCambioCredenciales(admin.nombre, { nuevoEmail, nuevaPassword }),
    });

    logger.exito(`Credenciales de admin actualizadas: ${admin.email}`);
    await registrarAuditoria(req.usuario, 'actualizar', 'credenciales', admin._id, { nuevoEmail: nuevoEmail || null });
    res.json({ mensaje: 'Credenciales actualizadas exitosamente' });
  } catch (error) {
    logger.error(`Error cambiando credenciales: ${error.message}`);
    responderError(res, error);
  }
};

module.exports = {
  obtenerConfiguracion,
  actualizarConfiguracion,
  cambiarCredencialesAdmin,
};
