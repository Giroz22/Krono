-- Krono · los torneos donde la persona participa también son *sus* torneos
--
-- Por qué existe esta migración: `my_teams` ya mostraba los equipos de un delegado, un capitán o
-- una jugadora, pero `my_tournaments` sólo listaba dueños y staff. El resultado era incoherente: la
-- persona veía un equipo y el torneo de ese equipo no existía en su panel. El panel es **una sola
-- lista** de torneos: los que organiza, los que opera y **aquellos en los que compite**.
--
-- Normativo:
--   * docs/SCOPE-V1.md §10 — autoservicio del equipo y del deportista; participar es formar parte.
--   * docs/ARCHITECTURE.md § Autorización — RLS es el único límite: la pregunta va en funciones de
--     `app` y se repite en la política, nunca en el cliente.
--
-- Decisiones:
--   * **Participar es jugar o delegar**: `app.delegates_in_tournament` + `app.competes_in_tournament`
--     (la unión con `app.plays_in_tournament`). Un capitán o un vice son jugadores con marca, así que
--     caen en el mismo predicado.
--   * **`my_role` dice el rol real**: dueño, rol de staff, delegado, capitán, vicecapitán o jugador.
--     La columna es `text`, no el enum del staff: la lista ahora mezcla dos vocabularios y el cliente
--     traduce cada uno con su propia tabla de palabras.
--   * **El torneo no se abre a medias**: si la lista muestra un torneo donde alguien compite, el
--     detalle tiene que poder mostrar su fixture. Se alinean `matches`, `match_events`,
--     `tournament_days` y `tournament_courts` con el mismo predicado (las vistas `standings`,
--     `match_overview` y `player_match_history` son `security_invoker` y heredan el permiso).
--   * Nada de esto abre escritura: siguen siendo RPC de la mesa y del organizador.

-- ---------------------------------------------------------------------------
-- 1. Las preguntas nuevas
-- ---------------------------------------------------------------------------

/** ¿Esta cuenta es la delegada de algún equipo del torneo? */
create or replace function app.delegates_in_tournament(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.teams t
    where t.tournament_id = p_tournament and t.delegate_id = auth.uid()
  );
$$;

comment on function app.delegates_in_tournament(uuid) is
  '¿La cuenta es delegada de un equipo del torneo? Participation, no administración. docs/SCOPE-V1.md §10.';

/** ¿Esta cuenta participa del torneo, como jugadora o como delegada? */
create or replace function app.competes_in_tournament(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.plays_in_tournament(p_tournament) or app.delegates_in_tournament(p_tournament);
$$;

comment on function app.competes_in_tournament(uuid) is
  '¿La cuenta participa del torneo (juega o delega)? Es el predicado de la lista del panel y de la lectura del fixture.';

revoke all on function app.delegates_in_tournament(uuid) from public;
revoke all on function app.competes_in_tournament(uuid) from public;
grant execute on function app.delegates_in_tournament(uuid) to anon, authenticated;
grant execute on function app.competes_in_tournament(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. El torneo se ve si se participa
-- ---------------------------------------------------------------------------

drop policy if exists tournaments_select_visible on public.tournaments;
create policy tournaments_select_visible on public.tournaments
  for select to anon, authenticated
  using (
    (is_public and status <> 'draft')
    or owner_id = auth.uid()
    or app.has_tournament_role(id, array['admin', 'scorer', 'registrar']::public.staff_role[])
    or app.competes_in_tournament(id)
  );

-- El fixture del torneo donde se juega: mismo predicado que el torneo. Las vistas de posiciones,
-- estadísticas e historial son `security_invoker` sobre `matches`/`match_events`, así que heredan.
drop policy if exists matches_select on public.matches;
create policy matches_select on public.matches
  for select to anon, authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or app.competes_in_tournament(tournament_id)
    or exists (
      select 1
      from public.tournaments t
      where t.id = matches.tournament_id
        and t.is_public
        and t.status <> 'draft'
    )
  );

drop policy if exists match_events_select on public.match_events;
create policy match_events_select on public.match_events
  for select to anon, authenticated
  using (
    app.can_score_tournament(tournament_id)
    or app.competes_in_tournament(tournament_id)
    or exists (
      select 1 from public.tournaments t
      where t.id = match_events.tournament_id and t.is_public and t.status <> 'draft'
    )
  );

drop policy if exists tournament_days_select on public.tournament_days;
create policy tournament_days_select on public.tournament_days
  for select to anon, authenticated
  using (
    app.competes_in_tournament(tournament_id)
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_days.tournament_id
        and (t.is_public or app.can_manage_tournament(t.id))
    )
  );

drop policy if exists tournament_courts_select on public.tournament_courts;
create policy tournament_courts_select on public.tournament_courts
  for select to anon, authenticated
  using (
    app.competes_in_tournament(tournament_id)
    or exists (
      select 1 from public.tournaments t
      where t.id = tournament_courts.tournament_id
        and (t.is_public or app.can_manage_tournament(t.id))
    )
  );

-- ---------------------------------------------------------------------------
-- 3. La lista del panel: organización, staff y participación
-- ---------------------------------------------------------------------------
-- Mismas columnas y en el mismo orden que la definición vigente (`create or replace` sólo agrega
-- columnas al final); lo que cambia es el `where` y el `case` del rol.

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
  t.banner_path
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1
     from public.tournament_staff s
     where s.tournament_id = t.id
       and s.profile_id = auth.uid()
   )
   or app.competes_in_tournament(t.id);

comment on view public.my_tournaments is
  'Torneos donde la persona organiza, trabaja como staff o participa (delegada, capitana, vice o jugadora), con su rol. Alimenta la lista de Torneos del panel. docs/SCOPE-V1.md §10.';

revoke all on public.my_tournaments from anon;
grant select on public.my_tournaments to authenticated;
