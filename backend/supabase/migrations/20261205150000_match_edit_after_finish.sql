-- Krono · corregir un partido ya terminado: la mesa agrega la jugada, no reabre el partido
--
-- Normativo:
--   * docs/SCOPE-V1.md §4.0 — operación en vivo del partido: la base sella el reloj y el marcador al
--     cerrar; los eventos son de **solo agregado** y corregir es anular con motivo, nunca editar en
--     silencio.
--   * docs/rules-cmas.md §1 — el sistema **muestra, no arbitra**: registra lo que la mesa decide, no
--     decide si hubo falta ni corrige por su cuenta.
--   * docs/rules-cmas.md 17.3 — el penal de tiempo es de 1, 2 o 5 minutos (no cambia acá).
--
-- Decisión (pedido del usuario, 5/12): «poder editar el partido aunque haya terminado, para agregar
-- goles, faltas, etc.». La puerta sigue siendo la misma —`public.record_match_event`, 13 argumentos,
-- sin firma nueva— y lo único que se agrega es que la corrección post-partido sea **consistente**:
--
--   1. **El reloj sellado es el techo.** Un partido `finished` ya tiene su tiempo jugado guardado en
--      `matches.elapsed_ms`: ese es el último minuto que existió. Aceptar una jugada al 25:00 en un
--      partido que se cortó a los 10 inventa tiempo que no se jugó. El techo deja de ser la
--      capacidad reglamentaria (`app.match_capacity_ms`) y pasa a ser `elapsed_ms` para los partidos
--      terminados; un partido en curso conserva el techo reglamentario. La jugada que declara más
--      tiempo se recorta al sellado, no se rechaza: la mesa cargó el hecho, el minuto se acota igual
--      que en la cola sin conexión.
--   2. **El marcador sellado se recalcula.** `finish_match` y `annul_match_event` copian los goles no
--      anulados a `matches.home_score` / `away_score`. Un gol de corrección insertado después del
--      cierre tiene que hacer lo mismo o la fila sellada miente aunque las vistas (`standings`,
--      `match_clock`, `match_overview`) deriven de eventos. Se usa la misma subconsulta que el
--      cierre; no hay una segunda definición de «gol que cuenta».
--
-- Lo que **no** cambia: idempotencia por `p_event_id`, validaciones de equipo/jugador/duración/
-- infracción, `is_penalty` / `is_expulsion`, `v_period` acotado al período final, `security definer`,
-- permisos y los códigos de error (KR012, KR050, KR070, KR073, KR074, KR076). Un partido terminado
-- **sin** `p_clock_ms` sigue rechazando con `KR074`: la corrección post-partido siempre declara
-- cuándo pasó, y así no se confunde con la mesa en línea que estampa «ahora».

create or replace function public.record_match_event(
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
  v_ceiling bigint;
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

  -- Un partido terminado solo admite jugadas que declaran su hora: esas pasaron mientras se jugaba
  -- (o son la corrección de la mesa después del cierre). Sin hora, el pedido se confundiría con la
  -- mesa en línea estampando «ahora» en un reloj que ya no corre.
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

  -- El techo del reloj: en un partido terminado el tiempo jugado sellado (`elapsed_ms`) es el último
  -- minuto que existió; en uno en curso, los dos períodos reglamentarios (14.2). La jugada nunca es
  -- negativa ni supera el techo.
  v_capacity := app.match_capacity_ms(v_match.tournament_id);
  v_ceiling := case
    when v_match.clock_state = 'finished' then v_match.elapsed_ms
    else v_capacity
  end;

  -- La hora de la jugada: la de la mesa cuando viene declarada, la del servidor cuando no.
  v_clock := least(greatest(coalesce(p_clock_ms, app.match_clock_ms(v_match)), 0), v_ceiling);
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

  -- Corrección después del cierre: el marcador sellado se vuelve a calcular con los goles no
  -- anulados, igual que en `finish_match` y `annul_match_event`. Sin esto la fila sellada queda
  -- mintiendo aunque la tabla y el cuadro deriven de eventos.
  if v_match.clock_state = 'finished' and p_kind = 'goal' then
    update public.matches m
       set home_score = (
             select count(*)::int from public.match_events e
             where e.match_id = p_match_id and e.kind = 'goal'
               and e.annulled_at is null and e.team_id = m.home_team_id
           ),
           away_score = (
             select count(*)::int from public.match_events e
             where e.match_id = p_match_id and e.kind = 'goal'
               and e.annulled_at is null and e.team_id = m.away_team_id
           )
     where m.id = p_match_id;
  end if;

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
  'Registra un evento. En la falta: infracción del catálogo 17.7.1 **o** descripción propia, jugador, y la decisión del árbitro (penal y/o expulsión). Con `p_event_id` el reenvío es idempotente y `p_clock_ms`/`p_period` sellan la jugada con la hora que vio la mesa (cola sin conexión y corrección post-partido), acotada al tiempo jugado: `elapsed_ms` sellado si el partido terminó, la capacidad reglamentaria si sigue en curso. Un gol agregado después del cierre recalcula el marcador sellado. Errores: KR012, KR050, KR070, KR073, KR074, KR076. docs/SCOPE-V1.md §4.0; rules-cmas 1 y 17.3.';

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
