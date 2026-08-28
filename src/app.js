require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const conectarDB = require('./config/db');
const logger = require('./utils/logger');
const { attachUser } = require('./middleware/authMiddleware');
const authService = require('./services/authService');
const { limpiarCookiesAuth } = require('./utils/cookies');

// Importar rutas
const authRoutes = require('./routes/authRoutes');
const empleadoRoutes = require('./routes/empleadoRoutes');
const cursoRoutes = require('./routes/cursoRoutes');
const aulaRoutes = require('./routes/aulaRoutes');
const estudianteRoutes = require('./routes/estudianteRoutes');
const matriculaRoutes = require('./routes/matriculaRoutes');
const pagoRoutes = require('./routes/pagoRoutes');
const facturaRoutes = require('./routes/facturaRoutes');
const configuracionRoutes = require('./routes/configuracionRoutes');
const notificacionRoutes = require('./routes/notificacionRoutes');
const publicoRoutes = require('./routes/publicoRoutes');
const auditoriaRoutes = require('./routes/auditoriaRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const pruebasRoutes = require('./routes/pruebasRoutes');

const app = express();

// El webhook de Stripe necesita el body CRUDO para verificar la firma,
// por eso se registra ANTES de express.json()
app.use('/api/pagos/webhook/stripe', express.raw({ type: 'application/json' }));

// Middleware
// El límite de 5mb permite subir el logo institucional en base64 (configuración)
// compression se registra ANTES de las rutas para comprimir también los JSON
app.use(compression());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use(cookieParser());

// ============================================================
// RATE LIMITING (protección contra fuerza bruta y abuso)
//   - Login: límite estricto (por IP)
//   - API general: límite amplio (por IP)
// El webhook de Stripe queda EXENTO (Stripe usa sus propios IPs
// y reintentos legítimos).
// Configurable con LOGIN_RATE_LIMIT_MAX / API_RATE_LIMIT_MAX.
// ============================================================
const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: parseInt(process.env.LOGIN_RATE_LIMIT_MAX) || (process.env.NODE_ENV === 'test' ? 100 : 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos de inicio de sesión. Intenta de nuevo en 15 minutos' },
  skip: (req) => process.env.NODE_ENV === 'test' && !process.env.LOGIN_RATE_LIMIT_MAX,
});

const limiteAPI = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: parseInt(process.env.API_RATE_LIMIT_MAX) || (process.env.NODE_ENV === 'test' ? 1000 : 300),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas peticiones. Intenta de nuevo más tarde' },
  skip: (req) =>
    req.path.startsWith('/pagos/webhook') || // Stripe queda exento
    (process.env.NODE_ENV === 'test' && !process.env.API_RATE_LIMIT_MAX),
});

app.use('/api/auth/login', limiteLogin);
app.use('/api', limiteAPI);

// Servir archivos estáticos.
// SIN maxAge: los assets no llevan hash en el nombre, así que un caché largo
// haría que el navegador ejecute versiones viejas de JS/CSS durante 24h
// (causa clásica de "el botón no hace nada"). Con etag + sin maxAge el
// navegador revalida en cada carga y recibe el archivo nuevo al cambiar.
app.use(express.static(path.join(__dirname, 'public')));

// Configurar EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Middleware para adjuntar usuario a res.locals (disponible en todas las vistas)
app.use(attachUser);

// Las credenciales de prueba solo se muestran fuera de producción
app.use((req, res, next) => {
  res.locals.mostrarCredenciales = process.env.NODE_ENV !== 'production';
  next();
});

// Modo demo: habilita el "Menú maestro de desarrollo" y la etiqueta de modo
app.use((req, res, next) => {
  const demo = process.env.DEMO_MODE === 'true';
  res.locals.modoDemo = demo;
  res.locals.modoEtiqueta = demo ? 'Demo' : process.env.NODE_ENV !== 'production' ? 'Desarrollo' : null;
  next();
});

// Rutas API
app.use('/api/auth', authRoutes);
app.use('/api/empleados', empleadoRoutes);
app.use('/api/cursos', cursoRoutes);
app.use('/api/aulas', aulaRoutes);
app.use('/api/estudiantes', estudianteRoutes);
app.use('/api/matriculas', matriculaRoutes);
app.use('/api/pagos', pagoRoutes);
app.use('/api/pagos', facturaRoutes);
app.use('/api/configuracion', configuracionRoutes);
app.use('/api/notificaciones', notificacionRoutes);
app.use('/api/publico', publicoRoutes);
app.use('/api/auditoria', auditoriaRoutes);
app.use('/api/dashboard', dashboardRoutes);
if (process.env.DEMO_MODE === 'true') {
  app.use('/api/pruebas', pruebasRoutes);
}

// Ruta principal - redirigir según estado de autenticación
app.get('/', (req, res) => {
  if (req.usuario) {
    // Usuario autenticado: redirigir a su destino
    if (req.usuario.rol === 'admin') {
      return res.redirect('/dashboard');
    } else {
      // Empleado va a la primera sección que pueda ver
      return res.redirect('/estudiantes');
    }
  }
  // No autenticado: redirigir a login
  res.redirect('/login');
});

// Ruta de login
app.get('/login', async (req, res) => {
  if (req.usuario) {
    // Ya está autenticado, redirigir
    if (req.usuario.rol === 'admin') {
      return res.redirect('/dashboard');
    } else {
      return res.redirect('/estudiantes');
    }
  }
  const Configuracion = require('./models/Configuracion');
  let config = null;
  try {
    config = await Configuracion.obtenerGeneral();
  } catch (error) {
    logger.error(`Error cargando configuración para login: ${error.message}`);
  }
  res.render('auth/login', { title: 'Iniciar Sesión', config });
});

// Documentación del sistema (pública: accesible desde el login y la ayuda)
app.get('/documentacion', (req, res) => {
  res.render('documentacion', { title: 'Documentación' });
});

// Registro público de estudiantes (para el sitio web de la escuela)
app.get('/registro', async (req, res) => {
  const Configuracion = require('./models/Configuracion');
  let config = null;
  try {
    config = await Configuracion.obtenerGeneral();
  } catch (error) {
    logger.error(`Error cargando configuración para registro: ${error.message}`);
  }
  res.render('publico/registro', { title: 'Registro de Estudiantes', config });
});

// Confirmación pública del pago (usada como success_url de Stripe)
app.get('/registro/exito', (req, res) => {
  res.render('publico/registro-exito', { title: 'Pago Exitoso' });
});

// Middleware para verificar que el usuario esté autenticado en las vistas protegidas
const requireAuth = (req, res, next) => {
  if (!req.usuario) {
    return res.redirect('/login');
  }
  next();
};

// GET /api/auth/logout - Logout directo que limpia cookies y redirige
app.get('/api/auth/logout', async (req, res) => {
  try {
    await authService.cerrarSesion(req.usuario);
  } catch (error) {
    logger.error(`Error en logout: ${error.message}`);
  }
  limpiarCookiesAuth(res);
  res.redirect('/login');
});

// Middleware para verificar que el usuario sea admin en las vistas protegidas
const requireAdmin = (req, res, next) => {
  if (!req.usuario) {
    return res.redirect('/login');
  }
  if (req.usuario.rol !== 'admin') {
    return res.status(403).render('error', {
      title: 'Acceso Denegado',
      mensaje: 'No tiene permisos para acceder a esta sección.',
    });
  }
  next();
};

// Rutas de vistas
app.get('/dashboard', requireAdmin, (req, res) => {
  res.render('dashboard', { title: 'Dashboard' });
});

app.get('/estudiantes', requireAuth, (req, res) => {
  res.render('estudiantes/lista', { title: 'Estudiantes' });
});

app.get('/cursos', requireAuth, (req, res) => {
  res.render('cursos/lista', { title: 'Cursos' });
});

app.get('/matriculas', requireAuth, (req, res) => {
  res.render('matriculas/lista', { title: 'Matrículas' });
});

app.get('/pagos', requireAuth, (req, res) => {
  res.render('pagos/lista', { title: 'Pagos' });
});

app.get('/pagos/simular-pago', requireAuth, (req, res) => {
  res.render('pagos/simular-pago', { title: 'Procesar Pago' });
});

// Página de retorno de Stripe después de un pago real (success_url)
app.get('/pagos/exito', requireAuth, (req, res) => {
  res.render('pagos/exito', { title: 'Pago Exitoso' });
});

app.get('/empleados', requireAdmin, (req, res) => {
  res.render('empleados/lista', { title: 'Empleados' });
});

app.get('/ajustes', requireAdmin, (req, res) => {
  res.render('ajustes', { title: 'Ajustes' });
});

app.get('/ayuda', requireAuth, (req, res) => {
  res.render('ayuda', { title: 'Ayuda' });
});

app.get('/notificaciones', requireAuth, (req, res) => {
  res.render('notificaciones', { title: 'Notificaciones' });
});

app.get('/auditoria', requireAdmin, (req, res) => {
  res.render('auditoria', { title: 'Auditoría' });
});

// Manejo de errores 404
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// Manejo de errores global
app.use((err, req, res, next) => {
  logger.error(`Error: ${err.message}`);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// Solo conectar a la DB y levantar el servidor cuando se ejecuta directamente
// (node src/app.js). Las pruebas importan la app sin que escuche ni conecte sola.
if (require.main === module) {
  conectarDB();

  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    logger.exito(`Servidor corriendo en puerto ${PORT}`);
    logger.proceso(`Entorno: ${process.env.NODE_ENV || 'development'}`);
    logger.exito('=== CREDENCIALES DE PRUEBA ===');
    logger.exito('Admin: admin@schoolnode.com / Admin123!');
    logger.exito('Empleado: empleado1@schoolnode.com / Empleado123!');
    logger.exito('Empleado: empleado2@schoolnode.com / Empleado123!');
    logger.exito('Empleado: empleado3@schoolnode.com / Empleado123!');
    logger.exito('==============================');
  });
}

module.exports = app;
