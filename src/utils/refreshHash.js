// Hasheo de refresh tokens con HMAC-SHA256 en lugar de bcrypt.
// El refresh token es un JWT aleatorio (jti = randomUUID) de alta entropía,
// por lo que no necesita el costoso key-derivation de bcrypt: HMAC-SHA256
// basta para impedir que un robo de la base exponga sesiones utilizables,
// y es ~100 veces más rápido (crítico: cada login/renovación hacía 2 bcrypt).
const crypto = require('crypto');

const hashearRefreshToken = (token) => {
  return crypto
    .createHmac('sha256', process.env.JWT_REFRESH_SECRET)
    .update(token)
    .digest('hex');
};

// Comparación en tiempo constante para evitar ataques de temporización.
const compararRefreshToken = (token, hash) => {
  const hashCalculado = hashearRefreshToken(token);
  const a = Buffer.from(hashCalculado);
  const b = Buffer.from(hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

module.exports = { hashearRefreshToken, compararRefreshToken };
