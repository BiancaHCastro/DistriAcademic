#!/usr/bin/env bash
set -euo pipefail

case "${1:-}" in
  dev|homolog) ambiente=$1 ;;
  *) printf 'Uso: bash infra/deploy/deploy-app.sh dev|homolog\n' >&2; exit 2 ;;
esac

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."
compose=(docker compose -f infra/deploy/docker-compose.app.yml --env-file "infra/deploy/.env.$ambiente")
servicos=(api-gateway auth-service aluno-service professor-service turma-service attendance-service nota-service)

aguardar_health() {
  local servico=$1 porta=$2
  if ! timeout 300 bash -o pipefail -c '
    until curl -fs --max-time 8 "http://127.0.0.1:$1/actuator/health" |
      grep -F "\"status\":\"UP\"" >/dev/null; do
      sleep 8
    done
  ' _ "$porta"; then
    printf 'O health de %s na porta %s nao ficou UP.\n' "$servico" "$porta" >&2
    "${compose[@]}" logs --no-color --tail 30 "$servico" >&2 || true
    return 1
  fi
}

"${compose[@]}" config --quiet
"${compose[@]}" pull

# Interrompe a pilha anterior antes de trocar bancos, tokens e consumidores.
"${compose[@]}" stop caddy "${servicos[@]}"

for indice in "${!servicos[@]}"; do
  servico=${servicos[$indice]}
  printf 'Iniciando %s\n' "$servico"
  "${compose[@]}" up -d --no-deps --pull never "$servico"
  aguardar_health "$servico" "$((8080 + indice))"
done

for indice in "${!servicos[@]}"; do
  aguardar_health "${servicos[$indice]}" "$((8080 + indice))"
done

"${compose[@]}" up -d --no-deps --pull never --remove-orphans caddy node-exporter
