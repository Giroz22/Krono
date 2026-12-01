-- Krono · el partido en vivo por Realtime
-- Hasta acá el reloj se le pedía al servidor **una vez por segundo**. Con la mesa y varios
-- teléfonos mirando el mismo partido, eso son muchas consultas para un dato que el cliente puede
-- seguir solo: lo único que cambia fuera del reloj son los eventos y el estado.
--
-- Decisión: la base publica en Realtime las dos tablas que se mueven durante el partido y el
-- cliente **interpola** el reloj con la última muestra del servidor. El servidor deja de recibir
-- una consulta por segundo y sigue siendo el único que manda: el reloj se ancla en su
-- `elapsed_ms`/`total_ms` y se vuelve a pedir cuando llega un cambio o cuando vence el latido.
--
-- Qué se publica y por qué:
--   * `matches`: estado del reloj, período, arranque, pausas, entretiempo, tiempo muerto.
--   * `match_events`: goles, faltas, expulsiones y anulaciones — el marcador y las cuentas.
--
-- La RLS sigue mandando: Realtime entrega solo las filas que el rol puede leer, igual que en una
-- consulta normal. Publicar una tabla no la abre.

do $$
declare
  v_table text;
begin
  if not exists (select 1 from pg_publication p where p.pubname = 'supabase_realtime') then
    return;
  end if;

  foreach v_table in array array['matches', 'match_events'] loop
    if not exists (
      select 1
      from pg_publication_tables pt
      where pt.pubname = 'supabase_realtime'
        and pt.schemaname = 'public'
        and pt.tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;
