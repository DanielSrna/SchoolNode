const express = require('express');
const authMiddleware = require('../middleware/authMiddleware');
const { obtenerEstadisticas } = require('../controllers/dashboardController');

const router = express.Router();

router.use(authMiddleware);

// GET /api/dashboard/estadisticas
router.get('/estadisticas', obtenerEstadisticas);

module.exports = router;
