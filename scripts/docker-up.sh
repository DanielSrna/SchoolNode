#!/usr/bin/env bash
# Levanta SchoolNode con Docker (en segundo plano) y muestra la guía rápida.

source "$(dirname "$0")/docker-common.sh"

echo -e "${CYAN}Levantando SchoolNode con Docker...${RESET}"
"${DOCKER[@]}" compose up -d --build --remove-orphans --quiet-build --quiet-pull || exit 1

exec "$(dirname "$0")/docker-tutorial.sh"
