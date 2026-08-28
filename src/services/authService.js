const bcrypt = require('bcrypt');
const User = require('../models/User');
const TokenAccion = require('../models/TokenAccion');
const { hashearRefreshToken, compararRefreshToken } = require('../utils/refreshHash');
const { enviarCorreo, plantillaCodigo } = require('../config/mailer');
const {
  generarAccessToken,
  generarRefreshToken,
  verificarToken,
} = require('../config/jwt');
const { ErrorAPI } = require('../utils/ErrorAPI');
const logger = require('../utils/logger');

// Servicio de autenticación: concentra toda la lógica de sesiones.
// Los controladores solo llaman estas funciones y traducen el resultado a HTTP.

// Valida credenciales y devuelve el usuario junto con los dos tokens JWT.
// Lanza ErrorAPI 401 si las credenciales son inválidas o la cuenta está inactiva.
const login = async (email, password) => {
  logger.proceso(`Intento de login para: ${email}`);

  const usuario = await User.buscarPorEmail(email);
  if (!usuario) {
    logger.error(`Usuario no encontrado: ${email}`);
    throw new ErrorAPI('Credenciales inválidas', 401);
  }

  const passwordValida = await usuario.compararPassword(password);
  if (!passwordValida) {
    logger.error(`Contraseña incorrecta para: ${email}`);
    throw new ErrorAPI('Credenciales inválidas', 401);
  }

  if (!usuario.activo) {
    logger.error(`Usuario inactivo: ${email}`);
    throw new ErrorAPI('Cuenta desactivada', 401);
  }

  return await generarSesion(usuario);
};

// Genera un nuevo par de tokens y guarda el refresh token hasheado en la DB.
// El hash HMAC-SHA256 (el token es un JWT aleatorio de alta entropía) impide
// que un robo de la base de datos exponga las sesiones utilizables, sin el
// costo de cómputo de bcrypt en cada login y renovación.
const generarSesion = async (usuario) => {
  const accessToken = generarAccessToken(usuario);
  const refreshToken = generarRefreshToken(usuario);

  await usuario.guardarRefreshToken(hashearRefreshToken(refreshToken));

  return { usuario, accessToken, refreshToken };
};

// ============================================================
// ROTACIÓN DE SESIONES
// ============================================================

// Mapa en memoria de renovaciones en curso por usuario. Garantiza UNA sola
// rotación de refresh token por usuario aunque lleguen renovaciones en
// paralelo (pestañas múltiples, peticiones simultáneas). La primera rota;
// las demás esperan el resultado y reutilizan los tokens nuevos. Esto evita
// que una rotación invalide el token que otra petición está usando, lo que
// rompía las sesiones cuando el usuario volvía a la pestaña tras un rato.
const renovacionesEnCurso = new Map();

// Renova la sesión a partir de un refresh token válido (rotación de tokens).
// Lanza ErrorAPI 401 si el token es inválido, expiró o no coincide con el guardado.
const renovarSesion = async (refreshToken) => {
  if (!refreshToken) {
    logger.error('Refresh token no proporcionado');
    throw new ErrorAPI('Refresh token no proporcionado', 401);
  }

  const payload = verificarToken(refreshToken, process.env.JWT_REFRESH_SECRET);
  if (!payload) {
    logger.error('Refresh token inválido o expirado');
    throw new ErrorAPI('Refresh token inválido o expirado', 401);
  }

  const idUsuario = String(payload.id);

  // Si ya hay una renovación en curso para este usuario, esperarla y
  // reutilizar su resultado (mismo par de tokens para todos los que esperan).
  const enCurso = renovacionesEnCurso.get(idUsuario);
  if (enCurso) {
    return enCurso;
  }

  const promesa = (async () => {
    const usuario = await User.findById(payload.id);
    if (!usuario || !usuario.refreshToken || !usuario.activo) {
      logger.error('Usuario no encontrado, inactivo o sin refresh token');
      throw new ErrorAPI('Sesión inválida', 401);
    }

    const refreshTokenValido = compararRefreshToken(refreshToken, usuario.refreshToken);
    if (!refreshTokenValido) {
      logger.error('Refresh token no coincide con el guardado');
      throw new ErrorAPI('Sesión inválida', 401);
    }

    logger.exito(`Token renovado: ${usuario.email}`);
    return generarSesion(usuario);
  })();

  renovacionesEnCurso.set(idUsuario, promesa);
  try {
    return await promesa;
  } finally {
    renovacionesEnCurso.delete(idUsuario);
  }
};

// Cierra la sesión eliminando el refresh token guardado en la DB
const cerrarSesion = async (usuario) => {
  if (usuario) {
    await usuario.limpiarRefreshToken();
    logger.exito(`Logout: ${usuario.email}`);
  }
};

// ============================================================
// CAMBIO DE CREDENCIALES CON VERIFICACIÓN POR CORREO
// Flujo: solicitar → se envía código de 6 dígitos → confirmar.
// ============================================================

// Paso 1 del cambio de correo: envía el código al NUEVO correo.
const solicitarCambioEmail = async (usuario, nuevoEmail) => {
  const enUso = await User.existeEmail(nuevoEmail, usuario._id);
  if (enUso) throw new ErrorAPI('Ese correo ya está en uso', 400);

  const { codigo } = await TokenAccion.generar(usuario._id, 'email', nuevoEmail);

  await enviarCorreo({
    para: nuevoEmail,
    asunto: 'SchoolNode - Código para cambiar tu correo',
    html: plantillaCodigo(usuario.nombre, codigo, 'cambiar tu correo de acceso'),
  });

  logger.exito(`Código de cambio de correo enviado a ${nuevoEmail} (usuario ${usuario.email})`);
};

// Paso 1 del cambio de contraseña: verifica la actual y envía el código
// al correo actual del usuario.
const solicitarCambioPassword = async (usuario, passwordActual, nuevaPassword) => {
  // Se necesita el documento completo (req.usuario no trae el password)
  const documento = await User.findById(usuario._id);

  const actualValida = await documento.compararPassword(passwordActual);
  if (!actualValida) throw new ErrorAPI('La contraseña actual es incorrecta', 400);

  // Se guarda el HASH bcrypt de la nueva contraseña, nunca el texto plano
  const hashNueva = await bcrypt.hash(nuevaPassword, 10);
  const { codigo } = await TokenAccion.generar(usuario._id, 'password', hashNueva);

  await enviarCorreo({
    para: documento.email,
    asunto: 'SchoolNode - Código para cambiar tu contraseña',
    html: plantillaCodigo(documento.nombre, codigo, 'cambiar tu contraseña'),
  });

  logger.exito(`Código de cambio de contraseña enviado a ${documento.email}`);
};

// Paso 2 (común): verifica el código y aplica el cambio pendiente.
// Devuelve el tipo de cambio aplicado.
const confirmarCambio = async (usuario, codigo) => {
  // Buscar cualquier solicitud activa del usuario
  const tokenEmail = await TokenAccion.findOne({ usuario: usuario._id, tipo: 'email' });
  const tokenPassword = await TokenAccion.findOne({ usuario: usuario._id, tipo: 'password' });
  const token = tokenEmail || tokenPassword;

  if (!token) {
    throw new ErrorAPI('No hay ninguna solicitud pendiente. Solicita un nuevo código', 400);
  }

  await token.verificarCodigo(codigo);

  if (token.tipo === 'email') {
    const enUso = await User.existeEmail(token.valor, usuario._id);
    if (enUso) {
      await token.deleteOne();
      throw new ErrorAPI('Ese correo ya está en uso', 400);
    }
    await User.updateOne({ _id: usuario._id }, { email: token.valor });
    logger.exito(`Correo de acceso actualizado: ${usuario.email} → ${token.valor}`);
  } else {
    // El valor ya es el hash bcrypt: se escribe directo con updateOne
    // para que el pre-save del modelo no lo vuelva a hashear.
    await User.updateOne({ _id: usuario._id }, { password: token.valor });
    // Por seguridad, cerrar las sesiones activas: debe iniciar sesión de nuevo
    await User.updateOne({ _id: usuario._id }, { refreshToken: null });
    logger.exito(`Contraseña actualizada para: ${usuario.email}`);
  }

  const tipo = token.tipo;
  await token.deleteOne();
  return tipo;
};

// ============================================================
// RECUPERACIÓN DE CONTRASEÑA (sin sesión)
// Flujo: solicitar código por correo → confirmar con nueva contraseña.
// ============================================================

// Paso 1: envía un código de recuperación al correo del usuario.
// Responde igual aunque el correo no exista (evita enumeración de cuentas).
const solicitarRecuperacion = async (email) => {
  const usuario = await User.buscarPorEmail(email);
  if (!usuario || !usuario.activo) {
    logger.proceso(`Solicitud de recuperación para correo inexistente: ${email}`);
    return;
  }

  const { codigo } = await TokenAccion.generar(usuario._id, 'recuperacion', 'recuperacion');

  await enviarCorreo({
    para: usuario.email,
    asunto: 'SchoolNode - Código para recuperar tu contraseña',
    html: plantillaCodigo(usuario.nombre, codigo, 'recuperar tu contraseña'),
  });

  logger.exito(`Código de recuperación enviado a ${usuario.email}`);
};

// Paso 2: verifica el código y aplica la nueva contraseña, cerrando todas
// las sesiones activas del usuario.
const confirmarRecuperacion = async (email, codigo, nuevaPassword) => {
  const usuario = await User.buscarPorEmail(email);
  if (!usuario) {
    throw new ErrorAPI('Código inválido o expirado', 400);
  }

  const token = await TokenAccion.buscarActivo(usuario._id, 'recuperacion');
  await token.verificarCodigo(codigo);

  // Guardar la contraseña HASHEADA (updateOne no dispara el pre-save del modelo)
  // y cerrar todas las sesiones activas.
  const hashNueva = await bcrypt.hash(nuevaPassword, 10);
  await User.updateOne({ _id: usuario._id }, { password: hashNueva, refreshToken: null });
  await token.deleteOne();

  logger.exito(`Contraseña recuperada para: ${usuario.email}`);
  return { ok: true };
};

module.exports = {
  login,
  renovarSesion,
  cerrarSesion,
  solicitarCambioEmail,
  solicitarCambioPassword,
  confirmarCambio,
  solicitarRecuperacion,
  confirmarRecuperacion,
};
