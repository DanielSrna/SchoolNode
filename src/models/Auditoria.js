const mongoose = require('mongoose');

// Registro de auditoría: traza quién realizó cada acción sensible
// (crear/editar/eliminar/cancelar/pagar) sobre las entidades del sistema.
const auditoriaSchema = new mongoose.Schema(
  {
    usuario: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null, // null = acción del sistema (ej. webhook)
    },
    email: {
      type: String,
      default: 'sistema',
      index: true,
    },
    accion: {
      type: String,
      required: true, // ej: 'crear', 'actualizar', 'eliminar', 'cancelar', 'pago'
      index: true,
    },
    entidad: {
      type: String,
      required: true, // ej: 'estudiante', 'curso', 'aula', 'matricula', 'pago', 'empleado', 'configuracion'
      index: true,
    },
    entidadId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    detalles: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  }
);

// Índice para listados recientes por usuario
auditoriaSchema.index({ createdAt: -1 });

// Lista con filtros y paginación
auditoriaSchema.statics.listar = async function ({
  entidad,
  accion,
  email,
  page = 1,
  limit = 30,
} = {}) {
  const filtro = {};
  if (entidad) filtro.entidad = entidad;
  if (accion) filtro.accion = accion;
  if (email) filtro.email = { $regex: email, $options: 'i' };

  const pagina = parseInt(page) || 1;
  const porPagina = Math.min(parseInt(limit) || 30, 100);

  const [registros, total] = await Promise.all([
    this.find(filtro)
      .populate('usuario', 'nombre email rol')
      .sort({ createdAt: -1 })
      .skip((pagina - 1) * porPagina)
      .limit(porPagina),
    this.countDocuments(filtro),
  ]);

  return {
    registros,
    total,
    pages: Math.ceil(total / porPagina),
    currentPage: pagina,
  };
};

module.exports = mongoose.model('Auditoria', auditoriaSchema);
