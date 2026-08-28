const mongoose = require('mongoose');
const { ErrorAPI } = require('../utils/ErrorAPI');
const { escaparRegex } = require('../utils/texto');

const matriculaSchema = new mongoose.Schema(
  {
    estudiante: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Estudiante',
      required: [true, 'El estudiante es obligatorio'],
    },
    curso: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Curso',
      required: [true, 'El curso es obligatorio'],
    },
    aula: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Aula',
      required: [true, 'El aula es obligatoria'],
    },
    fechaInicio: {
      type: Date,
      default: Date.now,
    },
    fechaVencimiento: {
      type: Date,
      default: function () {
        const fecha = new Date();
        fecha.setDate(fecha.getDate() + 7);
        return fecha;
      },
    },
    estado: {
      type: String,
      enum: {
        values: ['activa', 'vencida', 'moroso', 'cancelada'],
        message: 'Estado no válido: {VALUE}',
      },
      default: 'activa',
    },
    pagos: [
      {
        monto: {
          type: Number,
          required: [true, 'El monto del pago es obligatorio'],
          min: [0, 'El monto no puede ser negativo'],
        },
        fecha: {
          type: Date,
          default: Date.now,
        },
        metodo: {
          type: String,
          enum: {
            values: ['fisico', 'stripe'],
            message: 'Método de pago no válido: {VALUE}',
          },
          required: [true, 'El método de pago es obligatorio'],
        },
        stripePaymentId: {
          type: String,
          default: null,
        },
      },
    ],
    totalPagado: {
      type: Number,
      default: 0,
    },
    saldoPendiente: {
      type: Number,
      default: 0,
    },
    // Precio del curso DENORMALIZADO al crear la matrícula.
    // Evita consultar el Curso en cada save (el hook pre-save ya no consulta
    // la base en cada guardado) y mantiene el saldo coherente aunque el
    // precio del curso cambie después de matricular.
    precioCurso: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Índice único PARCIAL: evita más de una matrícula ACTIVA por estudiante+curso,
// pero permite re-matricularse después de cancelar (la regla del modelo solo
// bloquea las matrículas en estado 'activa').
matriculaSchema.index(
  { estudiante: 1, curso: 1 },
  { unique: true, partialFilterExpression: { estado: 'activa' } }
);

// Índices para los listados y conteos más frecuentes
// (listados con filtro por estado/curso, conteos por aula y orden por fecha).
matriculaSchema.index({ estudiante: 1, estado: 1 });
matriculaSchema.index({ aula: 1, estado: 1 });
matriculaSchema.index({ estado: 1 });
matriculaSchema.index({ curso: 1, estado: 1 });
matriculaSchema.index({ createdAt: -1 });

// ============================================================
// HOOKS
// ============================================================

// Pre-save: calcular saldo pendiente a partir del precio del curso.
// El precio se denormaliza en precioCurso, así que solo se consulta la base
// cuando la matrícula es nueva, cambia de curso o aún no tiene el precio
// (documentos creados antes de la denormalización). Un save de rutina
// (pago, estado, etc.) ya no dispara consultas extra.
matriculaSchema.pre('save', async function (next) {
  const consultarCurso =
    this.isNew || this.isModified('curso') || !this.precioCurso;

  if (consultarCurso) {
    const curso = await mongoose.model('Curso').findById(this.curso);
    if (curso) {
      this.precioCurso = curso.precio;
    }
  }

  if (this.precioCurso > 0) {
    this.saldoPendiente = Math.max(0, this.precioCurso - (this.totalPagado || 0));
  }
  next();
});

// ============================================================
// MÉTODOS DE INSTANCIA (acciones sobre una matrícula concreta)
// ============================================================

// Agrega un pago y recalcula totalPagado, saldoPendiente y estado
matriculaSchema.methods.agregarPago = async function (monto, metodo, stripePaymentId = null) {
  this.pagos.push({
    monto,
    metodo,
    stripePaymentId,
  });

  // Sumar al total pagado
  this.totalPagado = (this.totalPagado || 0) + monto;

  // Recalcular saldo desde el precio del curso (NO resta sucesiva).
  // El precio denormalizado evita consultar el Curso; si el documento es
  // anterior a la denormalización, se hace la consulta una sola vez.
  if (!this.precioCurso) {
    const curso = await mongoose.model('Curso').findById(this.curso);
    if (curso) {
      this.precioCurso = curso.precio;
    }
  }

  if (this.precioCurso > 0) {
    this.saldoPendiente = Math.max(0, this.precioCurso - this.totalPagado);
  } else {
    this.saldoPendiente = 0;
  }

  // Si ya no debe nada, queda activa
  if (this.saldoPendiente === 0) {
    this.estado = 'activa';
  }

  await this.save();
  return this;
};

// Recalcula totalPagado y saldoPendiente sumando el array de pagos
matriculaSchema.methods.recalcularTotales = async function () {
  this.totalPagado = this.pagos.reduce((sum, p) => sum + (p.monto || 0), 0);

  if (!this.precioCurso) {
    const curso = await mongoose.model('Curso').findById(this.curso);
    if (curso) {
      this.precioCurso = curso.precio;
    }
  }

  if (this.precioCurso > 0) {
    this.saldoPendiente = Math.max(0, this.precioCurso - this.totalPagado);
  }

  return this;
};

// Días de atraso que separan "vencida" (amarillo) de "moroso" (rojo).
// Mismo criterio que usa el seed (seed.js): hasta 6 días de atraso = vencida,
// más de 6 días = moroso.
const DIAS_GRACIA_MOROSO = 6;

// Días de plazo que recibe una matrícula al ser reactivada. La reactivación
// no solo cambia el estado: da una nueva fecha de vencimiento (hoy + este
// número de días), porque de lo contrario la semaforización automática la
// volvería a marcar como vencida/morosa en el siguiente listado.
const DIAS_REACTIVACION = 10;

// Si pasó la fecha de vencimiento y aún hay saldo, la matrícula pasa a
// "vencida" (amarillo) y, con más de DIAS_GRACIA_MOROSO de atraso, a "moroso"
// (rojo). Las matrículas CANCELADAS nunca se tocan (un borrado lógico es
// definitivo) y las que están pagadas en su totalidad (saldo 0) no cambian.
matriculaSchema.methods.verificarVencimiento = function () {
  if (this.estado === 'cancelada') return false;
  const hoy = new Date();
  if (hoy > this.fechaVencimiento && this.saldoPendiente > 0) {
    const diasAtraso = Math.floor(
      (hoy - this.fechaVencimiento) / (1000 * 60 * 60 * 24)
    );
    this.estado = diasAtraso > DIAS_GRACIA_MOROSO ? 'moroso' : 'vencida';
    return true;
  }
  return false;
};

// Cambia el estado validando que sea uno de los permitidos
matriculaSchema.methods.cambiarEstado = async function (estado) {
  const estadosValidos = ['activa', 'vencida', 'moroso', 'cancelada'];
  if (!estadosValidos.includes(estado)) {
    throw new ErrorAPI(`Estado no válido. Permitidos: ${estadosValidos.join(', ')}`, 400);
  }
  this.estado = estado;
  await this.save();
  return this;
};

// Reactiva la matrícula: la deja en estado activa y le otorga una NUEVA fecha
// de vencimiento (hoy + DIAS_REACTIVACION). Sin extender la fecha, la
// semaforización automática volvería a marcarla como vencida/morosa en el
// siguiente listado (una vencida con saldo no puede quedar "activa").
matriculaSchema.methods.reactivar = async function () {
  this.estado = 'activa';
  const nuevaFecha = new Date();
  nuevaFecha.setDate(nuevaFecha.getDate() + DIAS_REACTIVACION);
  this.fechaVencimiento = nuevaFecha;
  await this.save();
  return this;
};

// Cancela la matrícula (borrado lógico por estado)
matriculaSchema.methods.cancelar = async function () {
  this.estado = 'cancelada';
  await this.save();
  return this;
};

// ============================================================
// MÉTODOS ESTÁTICOS (funciones CRUD de la entidad en la DB)
// ============================================================

// Lista las matrículas con filtros opcionales (estado, curso, cédula del
// estudiante) y paginación, actualizando vencimientos (semaforización).
matriculaSchema.statics.listarConDetalles = async function ({
  estado,
  cursoId,
  cedula,
  page = 1,
  limit = 20,
} = {}) {
  const filtro = {};
  if (estado) filtro.estado = estado;
  if (cursoId) filtro.curso = cursoId;

  // Búsqueda por cédula del estudiante: se resuelven los IDs coincidentes.
  // La expresión se ancla con ^ y se escapa para poder usar el índice de cedula.
  if (cedula) {
    const Estudiante = mongoose.model('Estudiante');
    const estudiantes = await Estudiante.find({
      cedula: { $regex: `^${escaparRegex(cedula)}`, $options: 'i' },
    }).select('_id');
    filtro.estudiante = { $in: estudiantes.map((e) => e._id) };
  }

  const pagina = parseInt(page) || 1;
  const porPagina = Math.min(parseInt(limit) || 20, 100);

  const [matriculas, total] = await Promise.all([
    this.find(filtro)
      .populate('estudiante', 'nombre apellido cedula')
      .populate('curso', 'nombre precio')
      .populate('aula', 'numero capacidad')
      .sort({ createdAt: -1 })
      .skip((pagina - 1) * porPagina)
      .limit(porPagina),
    this.countDocuments(filtro),
  ]);

  // Verificar vencimiento de cada matrícula (semaforización automática).
  // Solo se escriben en la base las matrículas cuyo estado CAMBIÓ, en un
  // solo bulkWrite (antes se guardaba cada fila con un save() por separado,
  // lo que multiplicaba las consultas por el tamaño de la página).
  const cambios = [];
  for (const matricula of matriculas) {
    if (matricula.verificarVencimiento()) {
      cambios.push({
        updateOne: {
          filter: { _id: matricula._id },
          update: { $set: { estado: matricula.estado } },
        },
      });
    }
  }
  if (cambios.length > 0) {
    await this.bulkWrite(cambios);
  }

  return {
    matriculas,
    total,
    pages: Math.ceil(total / porPagina),
    currentPage: pagina,
  };
};

// Obtiene una matrícula con todas sus relaciones completas, o lanza 404
matriculaSchema.statics.obtenerDetallePorId = async function (id) {
  const matricula = await this.findById(id)
    .populate('estudiante')
    .populate('curso')
    .populate('aula');

  if (!matricula) throw new ErrorAPI('Matrícula no encontrada', 404);
  return matricula;
};

// Crea una matrícula aplicando las reglas de negocio:
// 1. El estudiante debe existir.
// 2. El curso debe existir y estar activo.
// 3. El estudiante no debe tener otra matrícula activa.
// 4. El aula debe existir, estar activa y tener cupo disponible.
matriculaSchema.statics.crearNueva = async function ({ estudianteId, cursoId, aulaId }) {
  const Estudiante = mongoose.model('Estudiante');
  const Curso = mongoose.model('Curso');
  const Aula = mongoose.model('Aula');

  const estudiante = await Estudiante.findById(estudianteId);
  if (!estudiante) throw new ErrorAPI('Estudiante no encontrado', 404);

  const curso = await Curso.findById(cursoId);
  if (!curso || !curso.activo) throw new ErrorAPI('Curso no encontrado', 404);

  const matriculaExistente = await this.findOne({
    estudiante: estudianteId,
    estado: { $in: ['activa'] },
  });
  if (matriculaExistente) {
    throw new ErrorAPI('El estudiante ya tiene una matrícula activa', 400);
  }

  const aula = await Aula.findById(aulaId);
  if (!aula || !aula.activo) throw new ErrorAPI('Aula no encontrada', 404);

  const cupoDisponible = await aula.tieneCupoDisponible();
  if (!cupoDisponible) throw new ErrorAPI('El aula está llena', 400);

  const matricula = new this({
    estudiante: estudianteId,
    curso: cursoId,
    aula: aulaId,
  });
  await matricula.save();
  return matricula;
};

// Migra una matrícula a otra aula validando cupo del aula destino
matriculaSchema.statics.migrarAula = async function (matriculaId, nuevoAulaId) {
  const Aula = mongoose.model('Aula');

  const matricula = await this.findById(matriculaId);
  if (!matricula) throw new ErrorAPI('Matrícula no encontrada', 404);

  const nuevoAula = await Aula.findById(nuevoAulaId);
  if (!nuevoAula || !nuevoAula.activo) throw new ErrorAPI('Aula destino no encontrada', 404);

  const cupoDisponible = await nuevoAula.tieneCupoDisponible();
  if (!cupoDisponible) throw new ErrorAPI('El aula destino está llena', 400);

  matricula.aula = nuevoAulaId;
  await matricula.save();
  return matricula;
};

// Estadísticas agregadas para el dashboard: total de estudiantes y, por
// estado de matrícula, cantidad e ingresos. Todo en dos consultas.
matriculaSchema.statics.estadisticasDashboard = async function () {
  const [grupos, totalEstudiantes] = await Promise.all([
    this.aggregate([
      {
        $group: {
          _id: '$estado',
          cantidad: { $sum: 1 },
          pagado: { $sum: '$totalPagado' },
        },
      },
    ]),
    mongoose.model('Estudiante').countDocuments(),
  ]);

  const estadisticas = {
    totalEstudiantes,
    matriculasActivas: 0,
    matriculasVencidas: 0,
    matriculasMorosas: 0,
    matriculasCanceladas: 0,
    ingresosTotales: 0,
  };

  const CLAVES_ESTADO = {
    activa: 'matriculasActivas',
    vencida: 'matriculasVencidas',
    moroso: 'matriculasMorosas',
    cancelada: 'matriculasCanceladas',
  };

  for (const grupo of grupos) {
    const clave = CLAVES_ESTADO[grupo._id];
    if (clave) {
      estadisticas[clave] = grupo.cantidad;
    }
    estadisticas.ingresosTotales += grupo.pagado || 0;
  }

  return estadisticas;
};

module.exports = mongoose.model('Matricula', matriculaSchema);
