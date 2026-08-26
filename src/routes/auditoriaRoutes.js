const express = require('express');
const router = express.Router();
const Auditoria = require('../models/Auditoria');
const authMiddleware = require('../middleware/authMiddleware');
const roleMiddleware = require('../middleware/roleMiddleware');
const { responderError } = require('../utils/ErrorAPI');
const logger = require('../utils/logger');

router.use(authMiddleware);
router.use(roleMiddleware(['admin']));

// GET /api/auditoria - Historial con filtros y paginación (solo admin)
router.get('/', async (req, res) => {
  try {
    const resultado = await Auditoria.listar(req.query);
    res.json(resultado);
  } catch (error) {
    logger.error(`Error listando auditoría: ${error.message}`);
    responderError(res, error);
  }
});

module.exports = router;
