const Matricula = require('../models/Matricula');
const { responderError } = require('../utils/ErrorAPI');
const logger = require('../utils/logger');

// Estadísticas agregadas del dashboard. Antes el frontend descargaba
// listados completos de estudiantes y matrículas (hasta 100 con saves por
// fila) para calcular los contadores; ahora todo sale de dos consultas.
const obtenerEstadisticas = async (req, res) => {
  try {
    logger.proceso('Cargando estadísticas del dashboard');
    const estadisticas = await Matricula.estadisticasDashboard();
    res.json(estadisticas);
  } catch (error) {
    logger.error(`Error cargando estadísticas del dashboard: ${error.message}`);
    responderError(res, error);
  }
};

module.exports = {
  obtenerEstadisticas,
};
