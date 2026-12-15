#!/usr/bin/env node
// Tablero en vivo del entorno Docker de SchoolNode.
// Uso: npm run docker:watch  (o node scripts/docker-watch.js --once)

const { execFileSync } = require('child_process');
const net = require('net');

const ONCE = process.argv.includes('--once');
const INTERVAL = Math.max(
  1,
  parseInt(process.env.WATCH_INTERVAL_SECONDS || '10', 10)
);

const APP_URL = process.env.APP_URL || `http://localhost:${process.env.APP_PORT || 3000}`;
const MAILPIT_URL = process.env.MAILPIT_URL || `http://localhost:${process.env.MAILPIT_UI_PORT || 8025}`;
const MONGO_PORT = parseInt(process.env.MONGO_PORT || '27017', 10);
const MONGO_HOST = process.env.MONGO_HOST || '127.0.0.1';

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const CYAN = '\x1b[96m';
const GREEN = '\x1b[92m';
const YELLOW = '\x1b[93m';
const RED = '\x1b[91m';
const BLINK_GREEN = '\x1b[5;92m';

// Detecta si hace falta sudo para usar Docker.
let DOCKER = ['docker'];
try {
  execFileSync('docker', ['info'], { stdio: 'ignore', timeout: 5000 });
} catch {
  try {
    execFileSync('sudo', ['-n', 'docker', 'info'], { stdio: 'ignore', timeout: 5000 });
    DOCKER = ['sudo', 'docker'];
  } catch {
    try {
      execFileSync('sudo', ['-v'], { stdio: 'inherit' });
      DOCKER = ['sudo', 'docker'];
    } catch {
      DOCKER = ['docker'];
    }
  }
}

const docker = (args, options = {}) => {
  const [cmd, ...prefix] = DOCKER;
  return execFileSync(cmd, [...prefix, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 6000,
    ...options,
  });
};

const pad = (texto, ancho) => String(texto).padEnd(ancho);

const icono = (estado) => {
  if (estado === 'FUNCIONANDO') return `${BLINK_GREEN}●${RESET}`;
  if (estado === 'INICIANDO') return `${YELLOW}●${RESET}`;
  return `${RED}●${RESET}`;
};

const etiqueta = (estado) => {
  if (estado === 'FUNCIONANDO') return `${GREEN}${pad(estado, 11)}${RESET}`;
  if (estado === 'INICIANDO') return `${YELLOW}${pad(estado, 11)}${RESET}`;
  return `${RED}${pad(estado, 11)}${RESET}`;
};

const formatoUptime = (fecha) => {
  if (!fecha) return '-';
  let segundos = Math.max(0, Math.floor((Date.now() - new Date(fecha).getTime()) / 1000));
  const dias = Math.floor(segundos / 86400);
  segundos -= dias * 86400;
  const horas = Math.floor(segundos / 3600);
  segundos -= horas * 3600;
  const minutos = Math.floor(segundos / 60);
  segundos -= minutos * 60;
  if (dias > 0) return `${dias}d ${horas}h ${minutos}m`;
  if (horas > 0) return `${horas}h ${minutos}m ${segundos}s`;
  if (minutos > 0) return `${minutos}m ${segundos}s`;
  return `${segundos}s`;
};

const inspeccionar = (nombre) => {
  try {
    const data = JSON.parse(docker(['inspect', nombre]))[0];
    const state = data.State || {};
    const health = state.Health ? state.Health.Status : null;

    let estado = 'DETENIDO';
    if (state.Status === 'running') {
      if (health === 'starting') estado = 'INICIANDO';
      else if (health === 'unhealthy') estado = 'CAÍDO';
      else estado = 'FUNCIONANDO';
    } else if (state.Status === 'exited' || state.Status === 'dead') {
      estado = 'CAÍDO';
    } else if (state.Status) {
      estado = 'INICIANDO';
    }

    return {
      encontrado: true,
      estado,
      stateStatus: state.Status || '-',
      health: health || 'none',
      startedAt: state.StartedAt || null,
      restarts: data.RestartCount ?? 0,
      image: data.Config?.Image || '-',
    };
  } catch {
    return {
      encontrado: false,
      estado: 'DETENIDO',
      stateStatus: 'no existe',
      health: 'none',
      startedAt: null,
      restarts: 0,
      image: '-',
    };
  }
};

const obtenerStats = (nombres) => {
  const resultado = {};
  if (nombres.length === 0) return resultado;
  try {
    const salida = docker([
      'stats',
      '--no-stream',
      '--no-trunc',
      '--format',
      '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}|{{.PIDs}}',
      ...nombres,
    ]);
    salida
      .trim()
      .split('\n')
      .filter(Boolean)
      .forEach((linea) => {
        const [nombre, cpu, mem, memPerc, pids] = linea.split('|');
        resultado[nombre] = { cpu, mem, memPerc, pids };
      });
  } catch {
    // Si stats falla, el tablero sigue mostrando el resto de información.
  }
  return resultado;
};

const checkHttp = async (url) => {
  const inicio = performance.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    return {
      ok: res.ok,
      detalle: `HTTP ${res.status}`,
      ms: Math.round(performance.now() - inicio),
    };
  } catch (error) {
    return {
      ok: false,
      detalle: error.name === 'TimeoutError' ? 'timeout' : 'sin respuesta',
      ms: null,
    };
  }
};

const checkTcp = (host, port) =>
  new Promise((resolve) => {
    const inicio = performance.now();
    const socket = net.connect({ host, port });
    let terminado = false;
    const finalizar = (ok) => {
      if (terminado) return;
      terminado = true;
      socket.destroy();
      resolve({ ok, ms: ok ? Math.round(performance.now() - inicio) : null });
    };
    socket.setTimeout(3000);
    socket.once('connect', () => finalizar(true));
    socket.once('timeout', () => finalizar(false));
    socket.once('error', () => finalizar(false));
  });

const obtenerMailpit = async () => {
  try {
    const [resInfo, resMensajes] = await Promise.all([
      fetch(`${MAILPIT_URL}/api/v1/info`, { signal: AbortSignal.timeout(3000) }),
      fetch(`${MAILPIT_URL}/api/v1/messages`, { signal: AbortSignal.timeout(3000) }),
    ]);
    if (!resInfo.ok || !resMensajes.ok) return null;
    const info = await resInfo.json();
    const data = await resMensajes.json();
    return {
      total: data.total ?? info.Messages ?? 0,
      noLeidos: info.Unread ?? 0,
      mensajes: (data.messages || []).slice(0, 4),
    };
  } catch {
    return null;
  }
};

const lineaServicio = (nombre, inspect, stats, extra) => {
  const icon = icono(inspect.estado);
  const estado = etiqueta(inspect.estado);
  const uptime = inspect.stateStatus === 'running' ? formatoUptime(inspect.startedAt) : '-';
  const recursos = stats
    ? `CPU ${stats.cpu} · RAM ${stats.mem} (${stats.memPerc}) · PID ${stats.pids}`
    : 'sin métricas';

  return [
    `  ${icon} ${BOLD}${pad(nombre, 11)}${RESET}`,
    estado,
    `${DIM}${pad(inspect.stateStatus + '/' + inspect.health, 18)}${RESET}`,
    `${DIM}uptime ${pad(uptime, 10)}${RESET}`,
    `${CYAN}${pad(recursos, 38)}${RESET}`,
    extra || '',
  ].join(' ');
};

const render = async () => {
  const appInspect = inspeccionar('schoolnode-app');
  const mongoInspect = inspeccionar('schoolnode-mongo');
  const mailpitInspect = inspeccionar('schoolnode-mailpit');

  const correosEnMarcha = [
    ['schoolnode-app', appInspect],
    ['schoolnode-mongo', mongoInspect],
    ['schoolnode-mailpit', mailpitInspect],
  ]
    .filter(([, i]) => i.stateStatus === 'running')
    .map(([nombre]) => nombre);

  const stats = obtenerStats(correosEnMarcha);

  const [appHttp, mongoTcp, mailpitData] = await Promise.all([
    checkHttp(`${APP_URL}/login`),
    checkTcp(MONGO_HOST, MONGO_PORT),
    obtenerMailpit(),
  ]);

  const appExtra = appHttp.ok
    ? `${GREEN}${appHttp.detalle} · ${appHttp.ms} ms${RESET}`
    : `${RED}${appHttp.detalle}${RESET}`;

  const mongoExtra = mongoTcp.ok
    ? `${GREEN}TCP ${MONGO_PORT} · ${mongoTcp.ms} ms${RESET}`
    : `${RED}TCP ${MONGO_PORT} · sin respuesta${RESET}`;

  const mailpitExtra = mailpitData
    ? `${GREEN}${mailpitData.total} correo(s) · ${mailpitData.noLeidos} sin leer${RESET}`
    : `${RED}API no responde${RESET}`;

  if (process.stdout.isTTY && !ONCE) process.stdout.write('\x1b[2J\x1b[H');

  const linea = '─'.repeat(150);
  const hora = new Date().toTimeString().slice(0, 8);

  console.log(`\n${CYAN}╔${'═'.repeat(82)}╗${RESET}`);
  console.log(
    `${CYAN}║${RESET} ${BOLD}SCHOOLNODE · DOCKER WATCH${RESET}    ${CYAN}${hora}${RESET}  ${DIM}· actualiza cada ${INTERVAL}s · Ctrl+C para salir${RESET}`
  );
  console.log(`${CYAN}╚${'═'.repeat(82)}╝${RESET}`);

  console.log(`\n${BOLD}SERVICIOS${RESET}`);
  console.log(`${linea}`);
  console.log(lineaServicio('Aplicación', appInspect, stats['schoolnode-app'], appExtra));
  console.log(lineaServicio('MongoDB', mongoInspect, stats['schoolnode-mongo'], mongoExtra));
  console.log(lineaServicio('Mailpit', mailpitInspect, stats['schoolnode-mailpit'], mailpitExtra));
  console.log(`${linea}`);

  console.log(`\n${BOLD}ACCESOS${RESET}`);
  console.log(`  ${BOLD}App:${RESET}       ${CYAN}${APP_URL}${RESET}`);
  console.log(`  ${BOLD}Mailpit:${RESET}   ${CYAN}${MAILPIT_URL}${RESET}`);
  console.log(`  ${BOLD}MongoDB:${RESET}   ${CYAN}mongodb://127.0.0.1:${MONGO_PORT}${RESET}`);
  console.log(`  ${BOLD}Admin:${RESET}     admin@schoolnode.com / Admin123!`);
  console.log(`  ${BOLD}Empleado:${RESET}  empleado1@schoolnode.com / Empleado123!`);

  console.log(`\n${BOLD}CORREOS EN MAILPIT${RESET}`);
  if (!mailpitData) {
    console.log(`  ${RED}No se pudo consultar Mailpit${RESET}`);
  } else if (mailpitData.mensajes.length === 0) {
    console.log(`  ${YELLOW}No hay correos capturados todavía.${RESET}`);
  } else {
    mailpitData.mensajes.forEach((m, i) => {
      const para = (m.To || []).map((t) => t.Address).join(', ');
      const fecha = new Date(m.Created).toLocaleTimeString('es-CO', { hour12: false });
      console.log(
        `  ${CYAN}${pad(String(i + 1) + '.', 3)}${RESET}${pad(m.Subject || '(sin asunto)', 50)} ${DIM}${para} · ${fecha}${RESET}`
      );
    });
    if (mailpitData.total > mailpitData.mensajes.length) {
      console.log(`  ${DIM}... y ${mailpitData.total - mailpitData.mensajes.length} correo(s) más en ${MAILPIT_URL}${RESET}`);
    }
  }

  console.log(`\n${BOLD}ATAJOS${RESET}`);
  console.log(`  ${GREEN}npm run docker:logs${RESET}         logs de la app (Winston)`);
  console.log(`  ${GREEN}npm run docker:logs:mongo${RESET}   logs de MongoDB`);
  console.log(`  ${GREEN}npm run docker:mail${RESET}         últimos correos en Mailpit`);
  console.log(`  ${GREEN}npm run docker:status${RESET}       estado en una sola consulta`);
  console.log(`  ${GREEN}npm run docker:open${RESET}         abrir app y Mailpit en el navegador`);

  if (mailpitData === null && !appHttp.ok) {
    console.log(`\n${YELLOW}Si los contenedores están apagados: npm run docker:up${RESET}`);
  }
  console.log();
};

const main = async () => {
  if (ONCE) {
    await render();
    const app = inspeccionar('schoolnode-app').estado;
    const mongo = inspeccionar('schoolnode-mongo').estado;
    const mailpit = inspeccionar('schoolnode-mailpit').estado;
    process.exit(app === 'FUNCIONANDO' && mongo === 'FUNCIONANDO' && mailpit === 'FUNCIONANDO' ? 0 : 1);
  }

  let ocupado = false;
  const actualizar = async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      await render();
    } finally {
      ocupado = false;
    }
  };

  await actualizar();
  const timer = setInterval(actualizar, INTERVAL * 1000);

  const salir = () => {
    clearInterval(timer);
    console.log('\nMonitor cerrado. Los contenedores siguen corriendo.');
    process.exit(0);
  };
  process.on('SIGINT', salir);
  process.on('SIGTERM', salir);
};

main().catch((error) => {
  console.error(`Error en docker-watch: ${error.message}`);
  process.exit(1);
});
