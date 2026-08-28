// Utilidades de texto compartidas.

// Escapa los caracteres especiales de regex para poder usar la entrada del
// usuario como literal dentro de una expresión regular (búsquedas por cédula).
const escaparRegex = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = { escaparRegex };
