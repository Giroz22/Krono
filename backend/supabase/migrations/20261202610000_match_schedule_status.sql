-- Krono · el estado del partido es una función del reloj, no un botón
-- El pedido del usuario: el cronograma de los partidos tiene que hablar en tiempo real. Un partido
-- programado para las 19:00 está **programado** hasta que se acerca la hora, pasa a **próximo a
-- iniciar** cuando falta poco, y si nadie lo arranca **cinco minutos** después de la hora pasa a
-- **retrasado** sin que el dueño toque nada. Nadie cambia el estado a mano.
--
-- Normativo:
--   * `docs/SCOPE-V1.md` §4.0 — el reloj y la programación son parte del mismo vivo; el estado del
--     partido lo dice el servidor, no la pantalla de la mesa.
--   * `docs/rules-cmas.md` §14 — la duración reglamentaria sigue siendo la de los períodos; esto no
--     toca el reloj de juego, solo cuándo se espera que empiece.
--
-- Decisiones:
--   * **El estado no se guarda.** Se deduce del reloj, igual que `app.match_effective` deduce el
--     reloj de juego (migración `20261202440000`): guardarlo exigiría un proceso que lo despierte y
--     volvería a hacer depender el estado de que alguien esté mirando. Un partido no puede quedar
--     «programado» para siempre porque nadie corrió un job.
--   * **La hora de la sede necesita un huso para volverse instante.** `matches.scheduled_at` es hora
--     de pared (migración `20261202420000`) y no se convierte al huso de quien mira. Para compararla
--     con el reloj hace falta el huso de la sede: se guarda en `tournaments.time_zone`, en formato
--     IANA. Sin él, un 19:00 de Buenos Aires sería un 19:00 UTC y el partido nacería tres horas
--     retrasado.
--   * **La regla vive en la base y el cliente solo compara instantes.** `match_overview` expone
--     `scheduled_at_utc` y los dos umbrales ya calculados (`starts_soon_at`, `late_at`). El frontend
--     no reimplementa husos ni umbrales: con el reloj de su equipo decide en cuál de los tres tramos
--     cae el partido, y por eso el cambio se ve al segundo, sin esperar a que la base avise.
--   * **Umbrales fijos por ahora.** «Próximo a iniciar» empieza 15 minutos antes de la hora y
--     «retrasado» empieza 5 minutos después (el número que pidió el usuario). Son dos funciones
--     (`app.match_starts_soon_lead`, `app.match_late_grace`): si algún día se configuran por torneo,
--     se cambian acá y nada más.
--   * **Arrancar no se bloquea.** La mesa puede iniciar antes de la hora —un partido se adelanta
--     cuando las dos canchas están libres— y el estado lo dice: no se inventa una traba que el
--     reglamento no pide. Lo que cambia es que ahora el sistema **avisa** en qué tramo está.
--
-- Estados que ve el usuario (los deduce el cliente, en este orden):
--   finalizado · en juego · pausa · sin programar · programado · próximo a iniciar · retrasado
--
-- Códigos de error:
--   KR087  time_zone_invalid — el huso pedido no existe en la base de husos de Postgres

-- ---------------------------------------------------------------------------
-- 1. El huso de la sede
-- ---------------------------------------------------------------------------

alter table public.tournaments
  add column time_zone text not null default 'America/Bogota';

comment on column public.tournaments.time_zone is
  'Huso IANA de la sede. Por ahora el producto usa `America/Bogota` (decisión del usuario, 4/12) y el organizador lo corrige en los datos del torneo. `matches.scheduled_at` es hora de pared: con este huso se convierte en instante para saber si el partido está por empezar o retrasado.';

/**
 * ¿El texto es un huso que Postgres conoce?
 *
 * Se marca `immutable` porque lo exige un `check`: el catálogo de husos no cambia mientras corre la
 * base, y validar acá es lo único que impide guardar un huso inventado que después rompería la vista
 * de los partidos con «time zone not recognized».
 */
create or replace function app.time_zone_valid(p_time_zone text)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select exists (select 1 from pg_timezone_names z where z.name = p_time_zone);
$$;

comment on function app.time_zone_valid(text) is
  'Verdadero si el huso existe en pg_timezone_names. Usado por el check de tournaments.time_zone.';

alter table public.tournaments
  add constraint tournaments_time_zone_valid check (app.time_zone_valid(time_zone));

/** Normaliza y valida el huso que llega por RPC. Vacío no es un huso. */
create or replace function app.check_time_zone(p_time_zone text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_time_zone text := nullif(btrim(coalesce(p_time_zone, '')), '');
begin
  if v_time_zone is null or not app.time_zone_valid(v_time_zone) then
    raise exception 'time_zone_invalid: %', coalesce(p_time_zone, 'null') using errcode = 'KR087';
  end if;

  return v_time_zone;
end;
$$;

comment on function app.check_time_zone(text) is
  'Huso IANA recortado y validado. Errores: KR087.';

-- ---------------------------------------------------------------------------
-- 2. El alta y la edición guardan el huso
-- ---------------------------------------------------------------------------

-- `create or replace` no agrega parámetros: las dos RPC crecen y se recrean. Los llamadores
-- existentes siguen funcionando porque el parámetro nuevo va al final y tiene default.

drop function if exists public.create_tournament(
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
);

create function public.create_tournament(
  p_name text,
  p_category public.tournament_category,
  p_format public.tournament_format,
  p_starts_on date default null,
  p_ends_on date default null,
  p_venue text default null,
  p_time_zone text default null
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  -- Sin huso explícito se usa el del producto (`America/Bogota`, decisión del usuario 4/12). La
  -- aplicación no deduce la zona del equipo: manda la del producto y se corrige en los datos del
  -- torneo cuando la sede está en otra.
  v_time_zone text := case
    when nullif(btrim(coalesce(p_time_zone, '')), '') is null
      then 'America/Bogota'
    else app.check_time_zone(p_time_zone)
  end;
  v_base_slug text;
  v_slug text;
  v_suffix integer := 1;
  v_tournament public.tournaments;
begin
  -- Sin sesión no hay dueño posible. Se comprueba el perfil además del claim porque un JWT de una
  -- cuenta ya borrada seguiría trayendo un `sub`: sin esta guarda el alta terminaría en un 23503
  -- de la foreign key hacia `profiles`.
  if v_owner is null or not exists (select 1 from public.profiles p where p.id = v_owner) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  -- Mismos límites que el check de `tournaments.name`, sobre el nombre ya recortado.
  if char_length(v_name) < 3 or char_length(v_name) > 120 then
    raise exception 'tournament_name_invalid' using errcode = 'KR009';
  end if;

  -- Un borrador puede nacer sin fechas, con una sola o con las dos; la única regla es el orden.
  if p_starts_on is not null and p_ends_on is not null and p_ends_on < p_starts_on then
    raise exception 'tournament_dates_invalid' using errcode = 'KR010';
  end if;

  if char_length(v_venue) > 120 then
    raise exception 'tournament_venue_too_long' using errcode = 'KR011';
  end if;

  v_base_slug := app.slugify(v_name);

  -- Serializa la asignación del sufijo entre altas con el mismo slug base. El lock es transaccional:
  -- se libera solo al terminar la RPC.
  perform pg_advisory_xact_lock(hashtext('public.create_tournament'), hashtext(v_base_slug));

  v_slug := v_base_slug;
  -- Los slugs de rutas fijas del panel no se pueden ocupar: `/panel/torneos/nuevo` es el alta, y un
  -- torneo llamado «Nuevo» con slug `nuevo` dejaría su detalle inalcanzable. Se reserva y el alta
  -- sigue con `nuevo-2`, igual que con un slug ya usado.
  while v_slug = any (array['nuevo'])
     or exists (select 1 from public.tournaments t where t.slug = v_slug) loop
    v_suffix := v_suffix + 1;
    v_slug := v_base_slug || '-' || v_suffix;
  end loop;

  -- Se omite a propósito todo lo que no es dato de entrada: `status` (default 'draft'), `is_public`,
  -- `squad_max`, `lineup_max`, `self_registration` y los timestamps quedan en los defaults del
  -- esquema. Ver el encabezado de la migración.
  insert into public.tournaments (
    slug, name, category, format, owner_id, venue, starts_on, ends_on, time_zone
  )
  values (
    v_slug, v_name, p_category, p_format, v_owner, v_venue, p_starts_on, p_ends_on, v_time_zone
  )
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.create_tournament(
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text,
  text
) is
  'Alta de un torneo en borrador. El dueño es el actor, el estado inicial es draft y el huso de la sede entra por parámetro (por defecto `America/Bogota`). Errores: KR009 nombre fuera de 3–120, KR010 ends_on < starts_on, KR011 sede de más de 120, KR012 sin sesión, KR087 huso inexistente. docs/SCOPE-V1.md §1.';

revoke all on function public.create_tournament(
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text,
  text
) from public, anon;

grant execute on function public.create_tournament(
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text,
  text
) to authenticated;

drop function if exists public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
);

create function public.update_tournament(
  p_id uuid,
  p_name text,
  p_category public.tournament_category,
  p_format public.tournament_format,
  p_starts_on date default null,
  p_ends_on date default null,
  p_venue text default null,
  p_time_zone text default null
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  -- `null` no borra el huso: un torneo siempre sabe en qué huso se juega. Si no viene, se conserva.
  v_time_zone text := nullif(btrim(coalesce(p_time_zone, '')), '');
  v_current public.tournament_format;
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select t.format into v_current from public.tournaments t where t.id = p_id;
  if not found then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  if char_length(v_name) < 3 or char_length(v_name) > 120 then
    raise exception 'tournament_name_invalid' using errcode = 'KR009';
  end if;

  if p_starts_on is not null and p_ends_on is not null and p_ends_on < p_starts_on then
    raise exception 'tournament_dates_invalid' using errcode = 'KR010';
  end if;

  if char_length(v_venue) > 120 then
    raise exception 'tournament_venue_too_long' using errcode = 'KR011';
  end if;

  if v_time_zone is not null then
    v_time_zone := app.check_time_zone(v_time_zone);
  end if;

  -- Salir del personalizado con cruces cargados: no hay generador que los reemplace.
  if p_format is distinct from v_current
     and v_current = 'custom'
     and exists (select 1 from public.matches m where m.tournament_id = p_id) then
    raise exception 'format_needs_empty_fixture: %', p_id using errcode = 'KR048';
  end if;

  -- Entrar al personalizado: el cuadro existente se vuelve editable.
  if p_format = 'custom' and v_current <> 'custom' then
    -- Un cruce sin los dos equipos no se puede editar a mano. Si tiene historia, no se descarta.
    if exists (
      select 1
      from public.matches m
      where m.tournament_id = p_id
        and (m.home_team_id is null or m.away_team_id is null)
        and (
          m.home_score is not null
          or m.away_score is not null
          or m.clock_state <> 'idle'
          or exists (select 1 from public.match_events e where e.match_id = m.id)
        )
    ) then
      raise exception 'custom_conversion_blocked: %', p_id using errcode = 'KR049';
    end if;

    -- Las siembras y los derivados sin equipos desaparecen; ya no hay cuadro que los resuelva.
    delete from public.matches m
     where m.tournament_id = p_id
       and (m.home_team_id is null or m.away_team_id is null);

    -- Fecha = cada ronda del formato original; casilla = orden dentro de esa fecha. La grilla del
    -- canva se rearma para que los nodos no nazcan superpuestos.
    with convertible as (
      select
        m.id,
        dense_rank() over (
          order by
            case m.phase
              when 'group' then 0
              when 'round_robin' then 1
              when 'playoff' then 2
              else 3
            end,
            m.round
        ) as new_round
      from public.matches m
      where m.tournament_id = p_id
    ),
    numbered as (
      select
        c.id,
        c.new_round,
        row_number() over (
          partition by c.new_round
          order by m.group_name nulls last, m.round, m.slot, m.id
        ) as new_slot
      from convertible c
      join public.matches m on m.id = c.id
    )
    update public.matches m
       set phase = 'custom',
           round = n.new_round::smallint,
           slot = n.new_slot::smallint,
           group_name = null,
           home_label = null,
           away_label = null,
           home_source_match_id = null,
           away_source_match_id = null,
           position_x = 40 + (n.new_round::int - 1) * 280,
           position_y = 40 + (n.new_slot::int - 1) * 124
      from numbered n
     where m.id = n.id;
  end if;

  update public.tournaments t
     set name = v_name,
         category = p_category,
         format = p_format,
         venue = v_venue,
         starts_on = p_starts_on,
         ends_on = p_ends_on,
         time_zone = coalesce(v_time_zone, t.time_zone)
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text,
  text
) is
  'Edición de los datos de un torneo por quien lo administra (dueño o staff admin). Corrige nombre, categoría, formato, fechas, sede y huso de la sede; convierte el cuadro al entrar al formato personalizado y no toca slug, estado, dueño ni parámetros de plantel. Errores: KR007 torneo inexistente, KR009 nombre fuera de 3–120, KR010 ends_on < starts_on, KR011 sede de más de 120, KR012 sin sesión, KR013 sin permiso sobre el torneo, KR048 salir del personalizado con cruces, KR049 conversión bloqueada por historia, KR087 huso inexistente. docs/SCOPE-V1.md §1 y §11.';

revoke all on function public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text,
  text
) from public, anon;

grant execute on function public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text,
  text
) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Los umbrales del cronograma
-- ---------------------------------------------------------------------------

/** Cuánto antes de la hora el partido pasa a «próximo a iniciar». */
create or replace function app.match_starts_soon_lead()
returns interval
language sql
immutable
as $$ select interval '15 minutes' $$;

comment on function app.match_starts_soon_lead() is
  'Antelación con la que un partido pasa a «próximo a iniciar».';

/** Cuánto después de la hora, sin arrancar, el partido pasa a «retrasado». */
create or replace function app.match_late_grace()
returns interval
language sql
immutable
as $$ select interval '5 minutes' $$;

comment on function app.match_late_grace() is
  'Gracia después de la hora programada antes de dar el partido por retrasado.';

-- ---------------------------------------------------------------------------
-- 4. La vista de partidos expone el cronograma ya resuelto
-- ---------------------------------------------------------------------------

-- Se agregan cuatro columnas al final (el replace solo permite eso): el instante en UTC de la hora
-- de pared, los dos umbrales y el huso de la sede. Todo lo demás queda igual.
create or replace view public.match_overview
with (security_invoker = true) as
select
  m.id,
  m.tournament_id,
  m.phase,
  m.round,
  m.slot,
  m.group_name,
  m.home_team_id,
  m.away_team_id,
  m.home_label,
  m.away_label,
  m.home_source_match_id,
  m.away_source_match_id,
  m.scheduled_at,
  e.clock_state,
  e.period,
  m.started_at,
  e.finished_at,
  e.elapsed_ms,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.home_team_id) as home_score,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.away_team_id) as away_score,
  m.court_id,
  c.name as court_name,
  m.title,
  m.custom_number,
  m.custom_group_id,
  m.home_source_group_id,
  m.home_source_group_position,
  m.away_source_group_id,
  m.away_source_group_position,
  hg.title as home_source_group_title,
  ag.title as away_source_group_title,
  cg.title as custom_group_title,
  (m.scheduled_at at time zone t.time_zone) as scheduled_at_utc,
  (m.scheduled_at at time zone t.time_zone) - app.match_starts_soon_lead() as starts_soon_at,
  (m.scheduled_at at time zone t.time_zone) + app.match_late_grace() as late_at,
  t.time_zone as tournament_time_zone
from public.matches m
cross join lateral app.match_effective(m) e
join public.tournaments t on t.id = m.tournament_id
left join public.tournament_courts c on c.id = m.court_id
left join public.custom_groups hg on hg.id = m.home_source_group_id
left join public.custom_groups ag on ag.id = m.away_source_group_id
left join public.custom_groups cg on cg.id = m.custom_group_id;

comment on view public.match_overview is
  'Partido con reloj deducido del tiempo, marcador de goles no anulados, cancha, horario de sede convertido a instante con el huso del torneo (`scheduled_at_utc`, `starts_soon_at`, `late_at`) y los agrupadores del armador personalizado con su título resuelto. security_invoker: la RLS de matches, tournaments y custom_groups deciden qué se ve. docs/SCOPE-V1.md §4.0 y §11.';

grant select on public.match_overview to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. El panel necesita el huso: `my_tournaments` lo expone
-- ---------------------------------------------------------------------------

-- El huso de la sede se edita en la ventana del torneo, y esa ventana lee `my_tournaments`. La
-- columna se suma al final; nada más de la vista cambia.

create or replace view public.my_tournaments
with (security_invoker = true) as
select
  t.id,
  t.slug,
  t.name,
  t.category,
  t.format,
  t.status,
  t.is_public,
  t.owner_id,
  t.venue,
  t.starts_on,
  t.ends_on,
  t.squad_max,
  t.lineup_max,
  t.self_registration,
  t.created_at,
  t.updated_at,
  case
    when t.owner_id = auth.uid() then 'owner'
    -- Antes que staff y participación: si puede administrar el torneo, el rol que se muestra es el
    -- que explica por qué puede. Dueño se conserva porque también administra y es su torneo.
    when app.is_platform_admin() then 'platform_admin'
    when exists (
      select 1
      from public.tournament_staff s
      where s.tournament_id = t.id
        and s.profile_id = auth.uid()
    ) then (
      select s.role::text
      from public.tournament_staff s
      where s.tournament_id = t.id
        and s.profile_id = auth.uid()
      limit 1
    )
    when app.delegates_in_tournament(t.id) then 'delegate'
    when exists (
      select 1 from public.players p
      where p.tournament_id = t.id and p.user_id = auth.uid() and p.is_captain
    ) then 'captain'
    when exists (
      select 1 from public.players p
      where p.tournament_id = t.id and p.user_id = auth.uid() and p.is_vice_captain
    ) then 'vice_captain'
    when app.plays_in_tournament(t.id) then 'player'
    else 'player'
  end as my_role,
  t.published_at,
  t.registration_open,
  t.registration_closes_on,
  t.team_mode,
  t.period_minutes,
  t.timeout_seconds,
  t.intermission_minutes,
  t.timeouts_per_period,
  t.slot_buffer_minutes,
  t.points_win,
  t.points_draw,
  t.points_loss,
  t.standings_order,
  t.banner_path,
  t.time_zone
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1
     from public.tournament_staff s
     where s.tournament_id = t.id
       and s.profile_id = auth.uid()
   )
   or app.competes_in_tournament(t.id)
   or app.is_platform_admin();

comment on view public.my_tournaments is
  'Torneos donde la persona organiza, trabaja como staff, participa o —si es administradora de plataforma— todos, con su rol. El rol de plataforma gana sobre staff y participación. docs/SCOPE-V1.md §9 y §10.';

revoke all on public.my_tournaments from anon;
grant select on public.my_tournaments to authenticated;
