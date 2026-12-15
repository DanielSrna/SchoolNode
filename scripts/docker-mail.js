#!/usr/bin/env node
// Lista los últimos correos capturados por Mailpit desde la terminal.

const baseUrl =
  process.env.MAILPIT_URL || `http://localhost:${process.env.MAILPIT_UI_PORT || 8025}`;

const cyan = (texto) => `\x1b[96m${texto}\x1b[0m`;
const bold = (texto) => `\x1b[1m${texto}\x1b[0m`;
const yellow = (texto) => `\x1b[93m${texto}\x1b[0m`;
const red = (texto) => `\x1b[91m${texto}\x1b[0m`;

const main = async () => {
  let data;
  try {
    const res = await fetch(`${baseUrl}/api/v1/messages`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (error) {
    console.error(red(`No se pudo consultar Mailpit en ${baseUrl}: ${error.message}`));
    console.error('¿Están levantados los contenedores? Ejecuta: npm run docker:up');
    process.exit(1);
  }

  const mensajes = data.messages || [];
  console.log(`\n${bold('Correos en Mailpit')} ${cyan(`(${data.total || 0} en total)`)} - ${cyan(baseUrl)}\n`);

  if (mensajes.length === 0) {
    console.log(yellow('No hay correos todavía. Prueba desde la app: recuperar contraseña o enviar correo de prueba.'));
  } else {
    mensajes.slice(0, 10).forEach((m, i) => {
      const para = (m.To || []).map((t) => t.Address).join(', ');
      const fecha = new Date(m.Created).toLocaleString('es-CO');
      console.log(`${bold(String(i + 1).padStart(2, ' '))}. ${cyan(m.Subject || '(sin asunto)')}`);
      console.log(`    Para: ${para}  |  Fecha: ${fecha}`);
    });
  }
  console.log(`\nBandeja web completa: ${cyan(baseUrl)}\n`);
};

main();
