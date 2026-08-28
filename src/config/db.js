const mongoose = require('mongoose');
const logger = require('../utils/logger');

const conectarDB = async () => {
  try {
    const opciones = {
      // Pool de conexiones: 50 por defecto (configurable con MONGO_POOL_SIZE).
      // Con menos conexiones, las peticiones que hacen varias consultas
      // secuenciales se encolan detrás del pool y multiplican su latencia.
      maxPoolSize: parseInt(process.env.MONGO_POOL_SIZE) || 50,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    };

    const conn = await mongoose.connect(process.env.MONGODB_URI, opciones);
    logger.exito(`MongoDB conectado: ${conn.connection.host}`);
  } catch (error) {
    logger.error(`Error conectando a MongoDB: ${error.message}`);
    // En producción, no salir del proceso, permitir reintentos
    if (process.env.NODE_ENV === 'production') {
      logger.error('Reintentando conexión en 5 segundos...');
      setTimeout(conectarDB, 5000);
    } else {
      process.exit(1);
    }
  }
};

module.exports = conectarDB;
