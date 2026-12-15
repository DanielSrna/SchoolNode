// Monitor de salud del entorno Docker de SchoolNode.
// Imprime un tutorial al arrancar y luego comprueba cada 10 segundos
// la aplicación, MongoDB y Mailpit con un indicador verde intermitente.

const net = require('net');

const APP_CHECK_URL = process.env.APP_CHECK_URL || 'http://app:3000/login';
const MAILPIT_CHECK_URL = process.env.MAILPIT_CHECK_URL || 'http://mailpit:8025/livez';
const PUBLIC_APP_URL = process.env.PUBLIC_APP_URL || 'http://localhost:3000';
const PUBLIC_MAILPIT_URL = process.env.PUBLIC_MAILPIT_URL || 'http://localhost:8025';
const MONGO_HOST = process.env.MONGO_HOST || 'mongo';
const MONGO_PORT = parseInt(process.env.MONGO_PORT || '27017', 10);
const INTERVAL_MS = parseInt(process.env.HEALTH_INTERVAL_MS || '10000', 10);

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const CYAN = '\x1b[96m';
const GREEN = '\x1b[92m';
const RED = '\x1b[91m';
const YELLOW = '\x1b[93m';
const BLINK_GREEN = '\x1b[5;92m';

// Indicador: verde intermitente cuando está OK, rojo fijo cuando falla.
const indicador = (ok) =>
  ok ? `${BLINK_GREEN}●${RESET}` : `${RED}●${RESET}`;

const estado = (ok, texto) =>
  ok ? `${GREEN}${texto}${RESET}` : `${RED}${texto}${RESET}`;

const ahora = () => new Date().toTimeString().slice(0, 8);

const checkHttp = async (url) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return { ok: res.ok, detalle: `HTTP ${res.status}` };
  } catch (error) {
    const detalle = error.name === 'TimeoutError' ? 'timeout' : 'sin respuesta';
    return { ok: false, detalle };
  }
};

const checkTcp = (host, port) =>
  new Promise((resolve) => {
    const socket = net.connect({ host, port });
    let terminado = false;

    const finalizar = (ok) => {
      if (terminado) return;
      terminado = true;
      socket.destroy();
      resolve({ ok, detalle: ok ? `TCP ${port}` : 'sin respuesta' });
    };

    socket.setTimeout(3000);
    socket.once('connect', () => finalizar(true));
    socket.once('timeout', () => finalizar(false));
    socket.once('error', () => finalizar(false));
  });

const mostrarTutorial = () => {
  const linea = '═'.repeat(64);
  console.log(`\n${CYAN}╔${linea}╗${RESET}`);
  console.log(`${CYAN}║${RESET} ${BOLD}${GREEN}SchoolNode está listo en Docker${RESET}`);
  console.log(`${CYAN}╚${linea}╝${RESET}`);
  console.log(`${BOLD}1. Abre la aplicación:${RESET}  ${CYAN}${PUBLIC_APP_URL}${RESET}`);
  console.log(`   ${YELLOW}Admin:${RESET}     admin@schoolnode.com / Admin123!`);
  console.log(`   ${YELLOW}Empleado:${RESET}  empleado1@schoolnode.com / Empleado123!`);
  console.log(`${BOLD}2. Abre Mailpit:${RESET}       ${CYAN}${PUBLIC_MAILPIT_URL}${RESET}`);
  console.log('   Ahí se capturan todos los correos locales (códigos, recordatorios, pagos).');
  console.log(`${BOLD}3. Prueba rápida de correo:${RESET}`);
  console.log('   - Inicia sesión como admin y abre el Menú maestro de desarrollo.');
  console.log('   - Envía un correo de prueba o solicita recuperar contraseña.');
  console.log(`   - El correo aparecerá en Mailpit (${PUBLIC_MAILPIT_URL}).`);
  console.log(`${BOLD}4. Datos de demostración:${RESET}`);
  console.log('   Si la base está vacía ejecuta: docker compose exec app npm run seed');
  console.log(`${BOLD}5. Logs de la aplicación:${RESET} docker compose logs -f app`);
  console.log(`${BOLD}6. Para apagar:${RESET} docker compose down (conserva los datos de MongoDB)`);
  console.log(`\n${GREEN}Monitor de salud activo: comprobando cada ${INTERVAL_MS / 1000} segundos...${RESET}\n`);
};

const comprobar = async () => {
  const [app, mongo, mailpit] = await Promise.all([
    checkHttp(APP_CHECK_URL),
    checkTcp(MONGO_HOST, MONGO_PORT),
    checkHttp(MAILPIT_CHECK_URL),
  ]);

  const linea = [
    `${CYAN}[${ahora()}]${RESET}`,
    `${indicador(app.ok)} Aplicación: ${estado(app.ok, app.ok ? 'FUNCIONANDO' : 'CAÍDA')} (${app.detalle})`,
    `${indicador(mongo.ok)} MongoDB: ${estado(mongo.ok, mongo.ok ? 'FUNCIONANDO' : 'CAÍDO')} (${mongo.detalle})`,
    `${indicador(mailpit.ok)} Mailpit: ${estado(mailpit.ok, mailpit.ok ? 'FUNCIONANDO' : 'CAÍDO')} (${mailpit.detalle})`,
  ].join('  |  ');

  console.log(linea);
};

mostrarTutorial();
comprobar();
const timer = setInterval(comprobar, INTERVAL_MS);

const cerrar = () => {
  clearInterval(timer);
  process.exit(0);
};
process.on('SIGTERM', cerrar);
process.on('SIGINT', cerrar);
