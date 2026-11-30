#!/usr/bin/env bash
# Carga los datos de demostración en el Supabase local.
#
# `supabase db query` envía todo como un único statement preparado, así que no sirve para un archivo
# con varias sentencias. Acá se usa el psql que ya vive dentro del contenedor de la base.
#
# Uso:
#   pnpm db:demo        # después de un `pnpm db:reset`
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SQL="$ROOT/backend/supabase/demo.sql"

if [[ ! -f "$SQL" ]]; then
  echo "No encontré $SQL" >&2
  exit 1
fi

CONTAINER="$(docker ps --filter 'name=supabase_db_' --format '{{.Names}}' | head -n 1)"
if [[ -z "$CONTAINER" ]]; then
  echo "El Supabase local no está corriendo. Levantalo con 'pnpm db:start'." >&2
  exit 1
fi

docker exec -i "$CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f - < "$SQL"
echo "Datos de demostración cargados ($CONTAINER)."
echo "Cuentas: ana|bruno|carla|diego @krono.test — contraseña krono-demo-2027"
