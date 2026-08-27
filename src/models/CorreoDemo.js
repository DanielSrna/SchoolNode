const mongoose = require('mongoose');

// Registro de correos generados en modo demo (DEMO_MODE=true).
// Permite que el "Menú maestro de desarrollo" muestre el último código
// de verificación y el historial de correos sin acceder al buzón real.
const correoDemoSchema = new mongoose.Schema(
  {
    para: {
      type: String,
      required: true,
    },
    asunto: {
      type: String,
      required: true,
    },
    tipo: {
      type: String,
      default: '',
    },
    // Código de verificación si el correo lo incluye (solo en demo)
    codigo: {
      type: String,
      default: null,
    },
    html: {
      type: String,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

// Máximo de registros conservados (los más recientes)
correoDemoSchema.statics.guardar = async function (datos) {
  await this.create(datos);
  // Mantener solo los últimos 50
  const exceso = await this.countDocuments({});
  if (exceso > 50) {
    const sobrantes = await this.find({}).sort({ createdAt: -1 }).skip(50).select('_id');
    await this.deleteMany({ _id: { $in: sobrantes.map((s) => s._id) } });
  }
};

module.exports = mongoose.model('CorreoDemo', correoDemoSchema);
