const Auditoria = require('../models/Auditoria');
const logger = require('./logger');

// Registra una acción en la auditoría del sistema (no bloquea el flujo).
//  - usuario: documento de usuario (o null para acciones del sistema)
//  - accion: 'crear' | 'actualizar' | 'eliminar' | 'cancelar' | 'pago' | ...
//  - entidad: 'estudiante' | 'curso' | 'aula' | 'matricula' | 'pago' | ...
//  - entidadId: id del documento afectado
//  - detalles: objeto con información adicional (montos, estados, etc.)
const registrarAuditoria = async (usuario, accion, entidad, entidadId = null, detalles = {}) => {
  try {
    await Auditoria.create({
      usuario: usuario ? usuario._id : null,
      email: usuario ? usuario.email : 'sistema',
      accion,
      entidad,
      entidadId,
      detalles,
    });
  } catch (error) {
    logger.error(`Error registrando auditoría: ${error.message}`);
  }
};

module.exports = { registrarAuditoria };
