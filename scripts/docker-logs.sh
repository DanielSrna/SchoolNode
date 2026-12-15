#!/usr/bin/env bash
# Muestra los logs de un servicio de Docker: app (por defecto), mongo, mailpit o all.

source "$(dirname "$0")/docker-common.sh"

servicio="${1:-app}"

case "$servicio" in
  app)
    exec "${DOCKER[@]}" compose logs -f --tail=100 app
    ;;
  mailpit)
    exec "${DOCKER[@]}" compose logs -f --tail=100 mailpit
    ;;
  mongo)
    "${DOCKER[@]}" compose exec -T mongo sh -c 'touch /tmp/mongodb.log; tail -n 100 -f /tmp/mongodb.log'
    ;;
  all)
    exec "${DOCKER[@]}" compose logs -f --tail=100
    ;;
  *)
    echo "Uso: $0 [app|mongo|mailpit|all]" >&2
    exit 1
    ;;
esac
