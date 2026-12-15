#!/usr/bin/env bash
# Muestra una vez el estado de los contenedores de SchoolNode.

source "$(dirname "$0")/docker-common.sh"

app=$(container_status schoolnode-app)
mongo=$(container_status schoolnode-mongo)
mailpit=$(container_status schoolnode-mailpit)

echo
echo -e "${BOLD}Estado de SchoolNode${RESET} ${CYAN}[$(date +%H:%M:%S)]${RESET}"
echo
echo -e "  $(status_icon "$app") Aplicación  $(status_label "$app")   ${CYAN}${APP_URL}${RESET}"
echo -e "  $(status_icon "$mongo") MongoDB     $(status_label "$mongo")   ${CYAN}mongodb://127.0.0.1:${MONGO_PORT}${RESET}"
echo -e "  $(status_icon "$mailpit") Mailpit     $(status_label "$mailpit")   ${CYAN}${MAILPIT_URL}${RESET}"
echo
echo -e "${YELLOW}Más información:${RESET} npm run docker:logs | npm run docker:logs:mongo | npm run docker:mail"
echo

if [ "$app" = "FUNCIONANDO" ] && [ "$mongo" = "FUNCIONANDO" ] && [ "$mailpit" = "FUNCIONANDO" ]; then
  exit 0
fi
exit 1
