#!/usr/bin/env bash
set -euo pipefail

: "${POSTGRES_USER:?Informe o usuario academico}"
export AUTH_POSTGRES_USER="${AUTH_POSTGRES_USER:-auth_user}"
: "${AUTH_POSTGRES_PASSWORD:?Informe a senha do banco auth}"

if [[ "$AUTH_POSTGRES_USER" == "$POSTGRES_USER" ]]; then
  echo "AUTH_POSTGRES_USER deve ser diferente de POSTGRES_USER" >&2
  exit 1
fi

psql -X --set=ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<'SQL'
\getenv academic_user POSTGRES_USER
\getenv auth_user AUTH_POSTGRES_USER
\getenv auth_password AUTH_POSTGRES_PASSWORD

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'auth_user', :'auth_password')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'auth_user')
\gexec

SELECT format('CREATE DATABASE %I OWNER %I', wanted.name, wanted.owner)
FROM (VALUES
  ('distrischool_db', :'academic_user'),
  ('distrischool_dev', :'academic_user'),
  ('auth_db', :'auth_user'),
  ('auth_dev', :'auth_user')
) AS wanted(name, owner)
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = wanted.name)
\gexec
SQL
