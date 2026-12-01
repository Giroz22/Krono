-- Krono · tiempo administrativo entre partidos
-- Pedido del usuario: entre cruce y cruce la mesa necesita un rato para ordenarse —revisar el
-- cronograma, las faltas, validar equipos—. Es un margen del calendario, no del partido.
--
-- Decisión: `slot_buffer_minutes` (5 por defecto) se suma al hueco de cada partido en la
-- programación automática: hueco = 2 × período + entretiempo + administrativo. Se edita junto con
-- los otros tiempos, en Datos.

alter table public.tournaments
  add column slot_buffer_minutes smallint not null default 5
    check (slot_buffer_minutes between 0 and 30);

comment on column public.tournaments.slot_buffer_minutes is
  'Minutos entre partido y partido para que la mesa se ordene. Se suma al hueco de la programación automática.';

drop function if exists public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint, smallint, smallint, smallint);

create or replace function public.update_tournament_settings(
  p_id uuid,
  p_team_mode public.team_mode,
  p_registration_open boolean,
  p_registration_closes_on date default null,
  p_period_minutes smallint default null,
  p_timeout_seconds smallint default null,
  p_intermission_minutes smallint default null,
  p_timeouts_per_period smallint default null,
  p_slot_buffer_minutes smallint default null
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_id) then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  if p_period_minutes is not null and (p_period_minutes < 1 or p_period_minutes > 30) then
    raise exception 'period_invalid' using errcode = 'KR079';
  end if;

  if p_timeout_seconds is not null and (p_timeout_seconds < 10 or p_timeout_seconds > 300) then
    raise exception 'timeout_invalid' using errcode = 'KR081';
  end if;

  if p_intermission_minutes is not null
     and (p_intermission_minutes < 1 or p_intermission_minutes > 15) then
    raise exception 'intermission_invalid' using errcode = 'KR082';
  end if;

  if p_timeouts_per_period is not null
     and (p_timeouts_per_period < 1 or p_timeouts_per_period > 5) then
    raise exception 'timeout_invalid' using errcode = 'KR081';
  end if;

  if p_slot_buffer_minutes is not null
     and (p_slot_buffer_minutes < 0 or p_slot_buffer_minutes > 30) then
    raise exception 'slot_buffer_invalid' using errcode = 'KR084';
  end if;

  update public.tournaments t
     set team_mode = p_team_mode,
         registration_open = p_registration_open,
         registration_closes_on = p_registration_closes_on,
         period_minutes = coalesce(p_period_minutes, t.period_minutes),
         timeout_seconds = coalesce(p_timeout_seconds, t.timeout_seconds),
         intermission_minutes = coalesce(p_intermission_minutes, t.intermission_minutes),
         timeouts_per_period = coalesce(p_timeouts_per_period, t.timeouts_per_period),
         slot_buffer_minutes = coalesce(p_slot_buffer_minutes, t.slot_buffer_minutes)
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint, smallint, smallint, smallint, smallint) is
  'Ajustes de inscripción y tiempos del torneo, incluido el margen administrativo entre partidos. Errores: KR007, KR012, KR013, KR079, KR081, KR082, KR084.';

-- La programación suma el margen al hueco de cada partido.
create or replace function public.schedule_matches(p_tournament_id uuid)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_slot int;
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

  with days as (
    select d.day, d.starts_at, d.ends_at, v_slot as slot
    from public.tournament_days d
    where d.tournament_id = p_tournament_id
  ),
  slots as (
    select
      (d.day + d.starts_at) + (g * make_interval(mins => d.slot)) as at,
      row_number() over (order by d.day, g) as rn
    from days d,
         generate_series(0, 200) as g
    where (d.day + d.starts_at) + ((g + 1) * make_interval(mins => d.slot)) <= (d.day + d.ends_at)
  ),
  pending as (
    select m.id, row_number() over (order by m.phase, m.round, m.slot) as rn
    from public.matches m
    where m.tournament_id = p_tournament_id
      and m.clock_state = 'idle'
  )
  update public.matches m
     set scheduled_at = s.at
    from pending p
    join slots s on s.rn = p.rn
   where m.id = p.id;

  select count(*)::int into v_scheduled
  from public.matches m
  where m.tournament_id = p_tournament_id and m.clock_state = 'idle' and m.scheduled_at is not null;

  update public.matches m
     set scheduled_at = null
   where m.tournament_id = p_tournament_id
     and m.clock_state = 'idle'
     and m.scheduled_at > (
       select coalesce(max(d.day + d.ends_at), 'infinity'::timestamp)
       from public.tournament_days d where d.tournament_id = p_tournament_id
     );

  return v_scheduled;
end;
$$;

drop view if exists public.my_tournaments;

create or replace view public.my_tournaments
with (security_invoker = true) as
select
  t.id, t.slug, t.name, t.category, t.format, t.status, t.is_public, t.owner_id, t.venue,
  t.starts_on, t.ends_on, t.squad_max, t.lineup_max, t.self_registration,
  t.created_at, t.updated_at,
  case
    when t.owner_id = auth.uid() then 'owner'
    else (
      select s.role::text from public.tournament_staff s
      where s.tournament_id = t.id and s.profile_id = auth.uid()
    )
  end as my_role,
  t.published_at, t.registration_open, t.registration_closes_on, t.team_mode,
  t.period_minutes, t.timeout_seconds, t.intermission_minutes, t.timeouts_per_period,
  t.slot_buffer_minutes
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1 from public.tournament_staff s
     where s.tournament_id = t.id and s.profile_id = auth.uid()
   );

revoke all on function public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint, smallint, smallint, smallint, smallint) from public, anon;
grant execute on function public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint, smallint, smallint, smallint, smallint) to authenticated;
grant select on public.my_tournaments to authenticated;
