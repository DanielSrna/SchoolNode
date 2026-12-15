#!/usr/bin/env bash
# Muestra la guía rápida de SchoolNode en Docker y todos los comandos útiles.

source "$(dirname "$0")/docker-common.sh"

linea=$(printf '═%.0s' {1..68})

echo
echo -e "${CYAN}╔${linea}╗${RESET}"
echo -e "${CYAN}║${RESET} ${BOLD}${GREEN}SchoolNode en Docker - Guía rápida${RESET}"
echo -e "${CYAN}╚${linea}╝${RESET}"
echo
echo -e "${BOLD}1. Abre la aplicación:${RESET}  ${CYAN}${APP_URL}${RESET}"
echo -e "   ${YELLOW}Admin:${RESET}     admin@schoolnode.com / Admin123!"
echo -e "   ${YELLOW}Empleado:${RESET}  empleado1@schoolnode.com / Empleado123!"
echo -e "${BOLD}2. Abre Mailpit:${RESET}       ${CYAN}${MAILPIT_URL}${RESET}"
echo    "   Ahí se capturan todos los correos locales (códigos, recordatorios, pagos)."
echo
echo -e "${BOLD}3. Comandos útiles (desde la carpeta del proyecto):${RESET}"
echo
echo -e "   ${GREEN}npm run docker:up${RESET}"
echo    "       Levanta todo (app, MongoDB y Mailpit) y muestra esta guía."
echo -e "   ${GREEN}npm run docker:tutorial${RESET}"
echo    "       Vuelve a mostrar esta guía."
echo -e "   ${GREEN}npm run docker:status${RESET}"
echo    "       Muestra una vez el estado de la app, MongoDB y Mailpit."
echo -e "   ${GREEN}npm run docker:seed${RESET}"
echo    "       Carga/restaura los datos de demostración (borra y recrea colecciones)."
echo -e "   ${GREEN}npm run docker:logs${RESET}"
echo    "       Ver en vivo los logs de la aplicación (Winston)."
echo -e "   ${GREEN}npm run docker:logs:mongo${RESET}"
echo    "       Ver en vivo los logs de MongoDB."
echo -e "   ${GREEN}npm run docker:logs:mailpit${RESET}"
echo    "       Ver en vivo los logs de Mailpit."
echo -e "   ${GREEN}npm run docker:logs:all${RESET}"
echo    "       Ver en vivo todos los logs juntos."
echo -e "   ${GREEN}npm run docker:mail${RESET}"
echo    "       Lista los últimos correos capturados en Mailpit desde la terminal."
echo -e "   ${GREEN}npm run docker:watch${RESET}"
echo    "       Tablero en vivo (cada 10 s): estado, salud, CPU/RAM, uptime, latencia y correos."
echo -e "   ${GREEN}npm run docker:open${RESET}"
echo    "       Abre la app y Mailpit en el navegador (o: npm run docker:open -- app)."
echo -e "   ${GREEN}npm run docker:shell${RESET}"
echo    "       Entra a una terminal dentro del contenedor de la aplicación."
echo -e "   ${GREEN}npm run docker:down${RESET}"
echo    "       Apaga los contenedores (conserva los datos de MongoDB)."
echo
echo -e "${BOLD}   Equivalentes con Docker directamente:${RESET}"
echo    "       docker compose up -d --build"
echo    "       docker compose ps"
echo    "       docker compose exec app npm run seed"
echo    "       docker compose logs -f app"
echo    "       docker compose exec mongo tail -f /tmp/mongodb.log"
echo    "       docker compose down        # borrar datos: docker compose down -v"
echo
echo -e "${BOLD}4. Prueba rápida de correo y flujos:${RESET}"
echo    "   - Inicia sesión como admin y abre el Menú maestro de desarrollo."
echo    "   - Envía un correo de prueba o solicita recuperar contraseña."
echo    "   - Mira el correo en Mailpit (${MAILPIT_URL}) o con: npm run docker:mail"
echo    "   - Prueba registrar un estudiante en ${APP_URL}/registro y pagar en simulación."
echo
echo -e "${YELLOW}Nota:${RESET} si la base está vacía, ejecuta primero: ${BOLD}npm run docker:seed${RESET}"
echo
