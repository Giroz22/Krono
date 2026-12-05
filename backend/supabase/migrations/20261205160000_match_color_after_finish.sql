-- Krono · el color del gorro también se corrige después del cierre
-- Alcance: una sola función, `public.set_match_white_side`. Nada de esquema nuevo.
--
-- Normativo:
--   * docs/SCOPE-V1.md §3 — el color del gorro es del partido y el organizador lo corrige; un
--     partido en juego o terminado conserva el color con el que se jugó.
--   * docs/SCOPE-V1.md §4.0 — la mesa completa un partido terminado con las jugadas que faltaron;
--     el color es parte de esa misma corrección posterior, no una decisión que se toma con la
--     pelota en el agua.
--
-- Decisión (pedido del usuario, 5/12): «permitir modificar el color con el que juegan los equipos
-- en los partidos así hayan terminado». El cierre ya no es un candado para corregir el gorro, pero
-- el partido **en juego** sí: mientras corre el reloj o está pausado, el color es el que se está
-- usando en la cancha y cambiarlo no es una corrección, es otra cosa. La regla queda alineada con
-- los eventos: después del cierre se corrige; durante el juego, no.
--
-- Lo que no cambia: el permiso (`app.can_manage_tournament`), el tipo del lado, el código de error
-- del partido en juego (`KR051`) y que la función no mueve cancha, horario ni equipos.

create or replace function public.set_match_white_side(
  p_match_id uuid,
  p_white_side public.match_side
)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  -- El tipo valida el valor; un nulo no es un lado y se rechaza con el código que ya existe.
  if p_white_side is null then
    raise exception 'slot_invalid' using errcode = 'KR055';
  end if;

  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if not app.can_manage_tournament(v_match.tournament_id) then
    raise exception 'tournament_not_editable: %', v_match.tournament_id using errcode = 'KR013';
  end if;

  -- Un partido terminado se corrige como los eventos que faltaron; uno en juego conserva el color
  -- que está usando en la cancha. `idle` sigue abierto: es el momento de armarlo.
  if v_match.clock_state in ('running', 'paused') then
    raise exception 'match_locked' using errcode = 'KR051';
  end if;

  update public.matches m
     set white_side = p_white_side
   where m.id = p_match_id
  returning * into v_match;

  return v_match;
end;
$$;

comment on function public.set_match_white_side(uuid, public.match_side) is
  'Cambia el lado con gorros blancos de un partido (el otro viste negro) sin tocar cancha, horario ni equipos. Solo quien administra el torneo; se corrige antes de arrancar y después de terminado, no mientras el reloj corre o está pausado (KR051). Errores: KR012 sin sesión, KR055 lado nulo, KR050 el partido no existe, KR013 no administra, KR051 el partido está en juego. docs/SCOPE-V1.md §3 y §4.0.';

revoke all on function public.set_match_white_side(uuid, public.match_side) from public, anon;
grant execute on function public.set_match_white_side(uuid, public.match_side) to authenticated;
