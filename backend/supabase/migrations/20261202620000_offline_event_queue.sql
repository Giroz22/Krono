-- Krono · jugadas registradas sin conexión: el reenvío no duplica y respeta la hora del partido
-- En la pileta el wifi se cae. La mesa sigue operando —goles, faltas, penales, expulsiones— y lo que
-- se registra en ese rato no se puede perder. El navegador guarda la jugada en una cola local y la
-- manda cuando vuelve la conexión (ver `frontend/src/features/tournaments/offlineQueue.ts`).
--
-- Reenviar exige dos cosas del servidor:
--   1. **Idempotencia.** El navegador genera el `id` del evento y lo reusa en cada reintento. Si la
--      respuesta se perdió pero la fila entró, el reenvío devuelve la que ya está en vez de duplicar
--      el gol. Sin esto, un corte a mitad de camino inventa goles.
--   2. **La hora de la jugada, no la del reenvío.** `clock_ms` lo calcula el servidor con el reloj
--      del partido, que sigue corriendo mientras la mesa está incomunicada: un gol al 07:30 que se
--      sincroniza cuatro minutos después quedaría sellado al 11:30. La cola manda el reloj que la
--      mesa vio, y el servidor lo acepta **acotado** al tiempo del partido: nunca negativo ni por
--      encima de los dos períodos reglamentarios (14.2).
--
-- Decisiones:
--   * **El reloj del cliente solo se acepta por acá.** `p_clock_ms` nulo significa «estampá ahora»,
--     que es lo que hace la mesa en línea. La mesa es dueña del registro de su partido (puede anular
--     eventos después del final), así que una jugada con hora propia puede entrar aunque el reloj ya
--     haya cerrado el partido: el corte puede pasar justo en el último minuto y el partido se cierra
--     solo. Sin hora propia, `finished` sigue rechazando (KR074) como siempre.
--   * **El período también es el de la jugada.** Se acota a [1, período actual]: una falta del primer
--     período sincronizada durante el segundo queda en el primero.
--   * **El reloj no se encola.** Iniciar, pausar, tiempos muertos y tiempo de jueces mueven el reloj
--     autoritativo: reenviarlos minutos después no reconstruye lo que pasó (el tiempo siguió
--     corriendo) y podría resucitar un partido terminado. Esos controles piden conexión; la interfaz
--     lo dice y los deshabilita.
--
-- Códigos de error: los mismos de `record_match_event` (KR012, KR050, KR070, KR073, KR074, KR076).

drop function if exists public.record_match_event(
  uuid,
  public.match_event_kind,
  uuid,
  uuid,
  smallint,
  text,
  boolean,
  text,
  boolean,
  smallint
);

create function public.record_match_event(
  p_match_id uuid,
  p_kind public.match_event_kind,
  p_team_id uuid,
  p_player_id uuid default null,
  p_duration_minutes smallint default null,
  p_note text default null,
  p_is_penalty boolean default false,
  p_offense_code text default null,
  p_is_expulsion boolean default false,
  p_expulsion_minutes smallint default null,
  p_event_id uuid default null,
  p_clock_ms bigint default null,
  p_period smallint default null
)
returns public.match_events
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
  v_event public.match_events;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_clock bigint;
  v_period smallint;
  v_capacity bigint;
begin
  v_match := app.require_scoreable(p_match_id);

  -- Reenvío de la cola: el mismo id no se registra dos veces. Se devuelve la fila que ya está, tal
  -- como está (aunque después la hayan anulado): el navegador solo necesita saber que entró.
  if p_event_id is not null then
    select * into v_event from public.match_events e where e.id = p_event_id;
    if found then
      if v_event.match_id <> p_match_id then
        raise exception 'event_invalid' using errcode = 'KR076';
      end if;
      return v_event;
    end if;
  end if;

  if v_match.clock_state = 'idle' then
    raise exception 'match_not_started' using errcode = 'KR073';
  end if;

  -- Un partido terminado no admite jugadas nuevas, salvo las que vienen de la cola con su hora: esas
  -- pasaron mientras se jugaba y el reloj del servidor ya cerró el partido sin enterarse.
  if v_match.clock_state = 'finished' and p_clock_ms is null then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  if p_team_id is null or not exists (
    select 1 from public.teams t
    where t.id = p_team_id and t.tournament_id = v_match.tournament_id
  ) then
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  if p_player_id is not null and not exists (
    select 1 from public.players p where p.id = p_player_id and p.team_id = p_team_id
  ) then
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  if p_duration_minutes is not null and p_duration_minutes not in (1, 2, 5) then
    -- 17.3: el penal de tiempo es de 1, 2 o 5 minutos.
    raise exception 'event_invalid' using errcode = 'KR076';
  end if;

  -- La falta se identifica por la infracción del catálogo (17.7.1) o por la descripción de la mesa.
  if p_kind = 'foul' then
    if p_offense_code is not null and not exists (
      select 1 from public.offenses o where o.code = p_offense_code
    ) then
      raise exception 'event_invalid' using errcode = 'KR076';
    end if;
    if p_offense_code is null and v_note is null then
      raise exception 'event_invalid' using errcode = 'KR076';
    end if;
  end if;

  -- La hora de la jugada: la de la mesa cuando viene de la cola, la del servidor cuando no. En los
  -- dos casos queda dentro del tiempo reglamentario y no puede adelantarse al reloj del partido.
  v_capacity := app.match_capacity_ms(v_match.tournament_id);
  v_clock := least(greatest(coalesce(p_clock_ms, app.match_clock_ms(v_match)), 0), v_capacity);
  v_period := least(greatest(coalesce(p_period, v_match.period, 1), 1), greatest(v_match.period, 1));

  insert into public.match_events (
    id, match_id, tournament_id, kind, team_id, player_id, period, clock_ms,
    duration_minutes, note, created_by, is_penalty, offense_code, is_expulsion, expulsion_minutes
  ) values (
    coalesce(p_event_id, gen_random_uuid()), p_match_id, v_match.tournament_id, p_kind,
    p_team_id, p_player_id, v_period, v_clock,
    p_duration_minutes, v_note, v_actor,
    case when p_kind = 'foul' then coalesce(p_is_penalty, false) else false end,
    case when p_kind = 'foul' then p_offense_code else null end,
    case when p_kind = 'foul' then coalesce(p_is_expulsion, false) else false end,
    case when p_kind = 'foul' then p_expulsion_minutes else null end
  )
  returning * into v_event;

  return v_event;
end;
$$;

comment on function public.record_match_event(
  uuid,
  public.match_event_kind,
  uuid,
  uuid,
  smallint,
  text,
  boolean,
  text,
  boolean,
  smallint,
  uuid,
  bigint,
  smallint
) is
  'Registra un evento. En la falta: infracción del catálogo 17.7.1 **o** descripción propia, jugador, y la decisión del árbitro (penal y/o expulsión). Con `p_event_id` el reenvío es idempotente y `p_clock_ms`/`p_period` sellan la jugada con la hora que vio la mesa (cola sin conexión), acotada al tiempo del partido. Errores: KR012, KR050, KR070, KR073, KR074, KR076.';

revoke all on function public.record_match_event(
  uuid,
  public.match_event_kind,
  uuid,
  uuid,
  smallint,
  text,
  boolean,
  text,
  boolean,
  smallint,
  uuid,
  bigint,
  smallint
) from public, anon;

grant execute on function public.record_match_event(
  uuid,
  public.match_event_kind,
  uuid,
  uuid,
  smallint,
  text,
  boolean,
  text,
  boolean,
  smallint,
  uuid,
  bigint,
  smallint
) to authenticated;
