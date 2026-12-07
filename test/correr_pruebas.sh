#!/usr/bin/env bash
# Pruebas SQL contra un PostgreSQL local (15 o superior, con btree_gist).
#   1. crea una base limpia turnos_test y carga test/supabase_shim.sql
#   2. aplica sql/*.sql en orden, salvo 004 (Storage) y 009 (pg_cron),
#      y 012 (push), que se prueban directamente en Supabase
#   3. corre test/pruebas.sql y la prueba de concurrencia
# Uso: bash test/correr_pruebas.sh   (con PGHOST/PGPORT/PGUSER si hace falta)
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${DB:-turnos_test}
P="psql -v ON_ERROR_STOP=1 -q"
export PGOPTIONS="-c search_path=public,extensions"

$P -d postgres -c "drop database if exists $DB" -c "create database $DB"
$P -d "$DB" -f test/supabase_shim.sql
for f in sql/*.sql; do
  case "$f" in sql/004_*|sql/027_*|sql/009_*|sql/012_*|sql/demo_*) continue ;; esac
  $P -d "$DB" -f "$f"
done
$P -d "$DB" -f test/pruebas.sql

echo '--- Concurrencia: 30 reservas simultáneas con el mismo profesional y horario'
pgbench -n -c 30 -j 30 -t 1 -f test/concurrencia.pgbench "$DB" >/tmp/pgbench.log 2>&1 || true
N=$(psql -tA -d "$DB" -c "select count(*) from agenda where kind = 'appointment' and lower(period) = t_at('10:00', 9) and professional_id = '00000000-0000-0000-0000-0000000000f1'")
if [ "$N" = "1" ]; then echo "OK  exactamente 1 de 30 reservas simultáneas quedó registrada"; else echo "FALLO: quedaron $N"; cat /tmp/pgbench.log; exit 1; fi
