#!/usr/bin/env bash
# Ejecuta el seed de datos de demostración dentro del contenedor de la app.

source "$(dirname "$0")/docker-common.sh"

echo -e "${YELLOW}Atención: el seed borra y recrea las colecciones de datos.${RESET}"
exec "${DOCKER[@]}" compose exec app npm run seed
