#!/usr/bin/env bash
# Abre una terminal dentro del contenedor de la aplicación.

source "$(dirname "$0")/docker-common.sh"

exec "${DOCKER[@]}" compose exec app sh
