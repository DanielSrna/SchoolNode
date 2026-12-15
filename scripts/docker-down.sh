#!/usr/bin/env bash
# Apaga los contenedores de SchoolNode conservando los datos de MongoDB.

source "$(dirname "$0")/docker-common.sh"

exec "${DOCKER[@]}" compose down
