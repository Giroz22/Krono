-- Krono · canchas y programación en paralelo
-- Reabierto por el usuario: un torneo puede tener varias canchas y los cruces se reparten entre
-- todas. Hasta acá la programación asumía una sola: los partidos se encadenaban en el día aunque
-- hubiera dos piletas libres a la misma hora.
--
-- Decisiones:
--   * La cancha tiene **nombre** (`Piscina 1`, `Cancha A`), no un número: es lo que la mesa lee en
--     voz alta y lo que va en el cronograma. Se editan en la programación, junto a los días.
--   * Quitar una cancha **no borra su historia**: queda inactiva y los partidos ya jugados conservan
--     el nombre. Volver a agregarla la reactiva (mismo nombre, misma fila).
--   * La programación reparte los cruces pendientes en el hueco más temprano libre y **nunca pone a
--     un equipo en dos canchas a la misma hora**. Sin canchas declaradas sigue funcionando como
--     antes: una sola, sin nombre.
--   * Lo ya jugado o empezado no se mueve, igual que antes: solo se reprograman los `idle`.

create table public.tournament_courts (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  name text not null,
  position smallint not null default 1 check (position >= 1),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (tournament_id, name),
  constraint tournament_courts_name_length check (char_length(btrim(name)) between 1 and 60)
);

comment on table public.tournament_courts is
  'Canchas del torneo, con nombre. La programación automática reparte los cruces entre las activas y no pone a un equipo en dos a la vez.';

alter table public.tournament_courts enable row level security;

create policy tournament_courts_select on public.tournament_courts
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.tournaments t
      where t.id = tournament_courts.tournament_id
        and (t.is_public or app.can_manage_tournament(t.id))
    )
  );

create policy tournament_courts_write on public.tournament_courts
  for all to authenticated
  using (app.can_manage_tournament(tournament_id))
  with check (app.can_manage_tournament(tournament_id));

grant select on public.tournament_courts to anon, authenticated;

alter table public.matches
  add column court_id uuid references public.tournament_courts (id) on delete set null;

comment on column public.matches.court_id is
  'Cancha del partido. La pone la programación automática; un partido puede quedar sin cancha si no entra en ninguna ventana.';

create index matches_court_idx on public.matches (tournament_id, scheduled_at, court_id);

/**
 * Reparte los partidos **pendientes** entre canchas y días.
 *
 * El hueco de cada partido sigue saliendo de las reglas del torneo (dos períodos + entretiempo +
 * margen administrativo). La diferencia es la grilla: cada cancha tiene su propia fila de huecos y
 * el reparto es cronológico, así que dos cruces pueden ir a la misma hora en canchas distintas. Un
 * equipo no se programa dos veces al mismo tiempo: la siembra de playoffs todavía sin definir no
 * reserva nada, porque no hay equipo que reservar.
 */
create or replace function public.schedule_matches(p_tournament_id uuid)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_slot int;
  v_match record;
  v_pick record;
  v_scheduled int;
begin
  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  select (2 * coalesce(t.period_minutes, 15)
          + coalesce(t.intermission_minutes, 3)
          + coalesce(t.slot_buffer_minutes, 5))
    into v_slot
  from public.tournaments t where t.id = p_tournament_id;

  -- Grilla de huecos: una fila por cancha y por hueco de cada día. Las temporales se rehacen en
  -- cada llamada y mueren con la transacción.
  if to_regclass('pg_temp.schedule_slots') is null then
    create temp table schedule_slots (
      at timestamptz not null,
      court_id uuid,
      court_position smallint not null,
      used boolean not null default false
    ) on commit drop;
  end if;
  truncate schedule_slots;

  insert into schedule_slots (at, court_id, court_position)
  select
    (d.day + d.starts_at) + (g * make_interval(mins => v_slot)) as at,
    c.court_id,
    c.court_position
  from public.tournament_days d
  cross join (
    select c.id as court_id, c.position as court_position
    from public.tournament_courts c
    where c.tournament_id = p_tournament_id and c.is_active
    union all
    select null::uuid, 1::smallint
    where not exists (
      select 1
      from public.tournament_courts c
      where c.tournament_id = p_tournament_id and c.is_active
    )
  ) c
  cross join generate_series(0, 200) as g
  where d.tournament_id = p_tournament_id
    and (d.day + d.starts_at) + ((g + 1) * make_interval(mins => v_slot)) <= (d.day + d.ends_at);

  if to_regclass('pg_temp.schedule_booked') is null then
    create temp table schedule_booked (at timestamptz not null, team_id uuid not null) on commit drop;
  end if;
  truncate schedule_booked;

  for v_match in
    select m.id, m.home_team_id, m.away_team_id
    from public.matches m
    where m.tournament_id = p_tournament_id
      and m.clock_state = 'idle'
    order by m.phase, m.round, m.slot
  loop
    select s.at, s.court_id
      into v_pick
    from schedule_slots s
    where not s.used
      and not exists (
        select 1
        from schedule_booked b
        where b.at = s.at
          and b.team_id in (v_match.home_team_id, v_match.away_team_id)
      )
    order by s.at, s.court_position
    limit 1;

    if not found then
      -- No entra en ninguna ventana: queda sin horario, explícito y visible.
      update public.matches m
         set scheduled_at = null, court_id = null
       where m.id = v_match.id;
    else
      update schedule_slots s
         set used = true
       where s.at = v_pick.at and s.court_id is not distinct from v_pick.court_id;

      insert into schedule_booked (at, team_id)
      select v_pick.at, candidate.team_id
      from unnest(array[v_match.home_team_id, v_match.away_team_id]) as candidate(team_id)
      where candidate.team_id is not null;

      update public.matches m
         set scheduled_at = v_pick.at, court_id = v_pick.court_id
       where m.id = v_match.id;
    end if;
  end loop;

  select count(*)::int into v_scheduled
  from public.matches m
  where m.tournament_id = p_tournament_id
    and m.clock_state = 'idle'
    and m.scheduled_at is not null;

  return v_scheduled;
end;
$$;

comment on function public.schedule_matches(uuid) is
  'Programa los cruces pendientes (clock_state idle) entre las canchas activas y los días del torneo, sin repetir equipo en la misma hora. Los jugados no se mueven. Errores: KR012, KR013.';

/**
 * Guarda las canchas y vuelve a programar.
 *
 * `p_courts` es un arreglo de nombres `["Piscina 1", "Piscina 2"]`. Lo que no viene queda inactivo
 * —no se borra—, así los partidos ya jugados conservan su cancha. El orden del arreglo es el orden
 * de la grilla.
 */
create or replace function public.set_tournament_courts(p_tournament_id uuid, p_courts jsonb)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_position smallint := 0;
begin
  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  for v_name in
    select btrim(value)
    from jsonb_array_elements_text(coalesce(p_courts, '[]'::jsonb)) as value
  loop
    if v_name = '' then
      continue;
    end if;
    if char_length(v_name) > 60 then
      raise exception 'court_name_invalid' using errcode = 'KR085';
    end if;
  end loop;

  update public.tournament_courts c
     set is_active = false
   where c.tournament_id = p_tournament_id;

  for v_name in
    select btrim(value)
    from jsonb_array_elements_text(coalesce(p_courts, '[]'::jsonb)) as value
    where btrim(value) <> ''
  loop
    v_position := v_position + 1;
    insert into public.tournament_courts (tournament_id, name, position, is_active)
    values (p_tournament_id, v_name, v_position, true)
    on conflict (tournament_id, name) do update
      set position = excluded.position,
          is_active = true;
  end loop;

  return public.schedule_matches(p_tournament_id);
end;
$$;

comment on function public.set_tournament_courts(uuid, jsonb) is
  'Reemplaza las canchas activas del torneo y reprograma los partidos pendientes. Las que se quitan quedan inactivas para no perder el nombre de lo jugado. Errores: KR012, KR013, KR085.';

revoke all on function public.schedule_matches(uuid) from public, anon;
revoke all on function public.set_tournament_courts(uuid, jsonb) from public, anon;
grant execute on function public.schedule_matches(uuid) to authenticated;
grant execute on function public.set_tournament_courts(uuid, jsonb) to authenticated;

-- La vista suma la cancha y se abre al público: la consulta del vivo la necesita sin sesión.
drop view if exists public.match_overview;

create view public.match_overview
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
  m.clock_state,
  m.period,
  m.started_at,
  m.finished_at,
  app.match_clock_ms(m) as elapsed_ms,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id = m.home_team_id) as home_score,
  (select count(*)::int from public.match_events e
    where e.match_id = m.id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id = m.away_team_id) as away_score,
  m.court_id,
  c.name as court_name
from public.matches m
left join public.tournament_courts c on c.id = m.court_id;

comment on view public.match_overview is
  'Partido con reloj calculado, marcador de goles no anulados y cancha. security_invoker: la RLS de matches y de teams decide qué se ve. docs/SCOPE-V1.md §4.0.';

grant select on public.match_overview to authenticated;
grant select on public.match_overview to anon;
