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

# Los fixtures se generan por RPC (como lo haría el organizador), no se siembran a mano: si se
# insertaran filas directo, el demo podría mostrar un cuadro que la RPC no habría aceptado.
read -r API ANON <<< "$(cd "$ROOT/backend" && npx supabase status --output json \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['API_URL'], d['ANON_KEY'])")"

TOKEN="$(curl -s -X POST "$API/auth/v1/token?grant_type=password" \
  -H "apikey: $ANON" -H "Content-Type: application/json" \
  -d '{"email":"ana@krono.test","password":"krono-demo-2027"}' \
  | python3 -c "import json,sys; print(json.load(sys.stdin).get('access_token',''))")"

for slug in copa-primavera-2027 master-del-rio-2027 copa-de-otono-2027; do
  ID="$(curl -s "$API/rest/v1/tournaments?slug=eq.$slug&select=id" \
    -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" \
    | python3 -c "import json,sys; rows=json.load(sys.stdin); print(rows[0]['id'] if rows else '')")"
  if [[ -n "$ID" ]]; then
    curl -s -o /dev/null -X POST "$API/rest/v1/rpc/generate_fixture" \
      -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
      -d "{\"p_tournament_id\":\"$ID\",\"p_replace\":true}"
    # Los cruces se programan con la misma RPC que usa la mesa: canchas y días ya están sembrados.
    curl -s -o /dev/null -X POST "$API/rest/v1/rpc/schedule_matches" \
      -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
      -d "{\"p_tournament_id\":\"$ID\"}"
  fi
done

# Los hechos de partido van después del fixture: necesitan los cruces que acaba de generar la RPC.
EVENTS="$ROOT/backend/supabase/demo-events.sql"
docker exec -i "$CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f - < "$EVENTS"

echo "Datos de demostración cargados ($CONTAINER), con fixture generado."
echo "Cuentas (contraseña krono-demo-2027): nora|ana|emilio|bruno|rita|carla|nadia|lucia|diego @krono.test"
