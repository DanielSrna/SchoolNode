#!/usr/bin/env bash
# Utilidades compartidas por los scripts de Docker de SchoolNode.

cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1

# Usa sudo automáticamente si el usuario actual no tiene permiso sobre Docker.
if docker info >/dev/null 2>&1; then
  DOCKER=(docker)
else
  DOCKER=(sudo docker)
fi

export APP_PORT="${APP_PORT:-3000}"
export MAILPIT_UI_PORT="${MAILPIT_UI_PORT:-8025}"
export MONGO_PORT="${MONGO_PORT:-27017}"
export APP_URL="http://localhost:${APP_PORT}"
export MAILPIT_URL="http://localhost:${MAILPIT_UI_PORT}"

RESET=$'\033[0m'
BOLD=$'\033[1m'
CYAN=$'\033[96m'
GREEN=$'\033[92m'
YELLOW=$'\033[93m'
RED=$'\033[91m'
BLINK_GREEN=$'\033[5;92m'

# Estado de salud de un contenedor: FUNCIONANDO, INICIANDO, CAÍDO o DETENIDO.
container_status() {
  local container="$1"
  local state health

  state=$("${DOCKER[@]}" inspect --format '{{.State.Status}}' "$container" 2>/dev/null) || {
    echo "DETENIDO"
    return
  }

  if [ "$state" != "running" ]; then
    echo "CAÍDO"
    return
  fi

  health=$("${DOCKER[@]}" inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container" 2>/dev/null)
  case "$health" in
    healthy) echo "FUNCIONANDO" ;;
    starting) echo "INICIANDO" ;;
    unhealthy) echo "CAÍDO" ;;
    *) echo "FUNCIONANDO" ;;
  esac
}

status_icon() {
  case "$1" in
    FUNCIONANDO) printf '%s' "${BLINK_GREEN}●${RESET}" ;;
    INICIANDO)   printf '%s' "${YELLOW}●${RESET}" ;;
    *)           printf '%s' "${RED}●${RESET}" ;;
  esac
}

status_label() {
  case "$1" in
    FUNCIONANDO) printf '%s' "${GREEN}FUNCIONANDO${RESET}" ;;
    INICIANDO)   printf '%s' "${YELLOW}INICIANDO${RESET}" ;;
    *)           printf '%s' "${RED}$1${RESET}" ;;
  esac
}
