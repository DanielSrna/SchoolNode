#!/usr/bin/env bash
# Abre la aplicación y/o Mailpit en el navegador.
# Uso: npm run docker:open            (abre ambos)
#      npm run docker:open -- app     (solo la app)
#      npm run docker:open -- mailpit (solo Mailpit)

source "$(dirname "$0")/docker-common.sh"

destino="${1:-both}"

abrir_url() {
  local url="$1"

  if [ "${DOCKER_NO_BROWSER:-}" = "1" ]; then
    echo -e "${CYAN}${url}${RESET}"
    return
  fi

  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$url" >/dev/null 2>&1 &
  elif command -v wslview >/dev/null 2>&1; then
    wslview "$url" >/dev/null 2>&1 &
  elif command -v open >/dev/null 2>&1; then
    open "$url" >/dev/null 2>&1 &
  elif command -v cmd.exe >/dev/null 2>&1; then
    cmd.exe /c start "" "$url" >/dev/null 2>&1 &
  else
    echo -e "${YELLOW}No se encontró navegador para abrir automáticamente. Abre manualmente:${RESET} ${CYAN}${url}${RESET}"
    return
  fi

  echo -e "${GREEN}Abriendo:${RESET} ${CYAN}${url}${RESET}"
}

case "$destino" in
  app)
    abrir_url "$APP_URL"
    ;;
  mailpit|mail)
    abrir_url "$MAILPIT_URL"
    ;;
  both|todo|all)
    echo -e "${BOLD}Abriendo SchoolNode en el navegador...${RESET}"
    abrir_url "$APP_URL"
    abrir_url "$MAILPIT_URL"
    ;;
  *)
    echo "Uso: $0 [app|mailpit|both]" >&2
    exit 1
    ;;
esac
