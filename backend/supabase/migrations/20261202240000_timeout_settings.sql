-- Krono · tiempos del torneo configurables (período, tiempo muerto y entretiempo)
-- Normativo: docs/rules-cmas.md 14.2 (períodos de 15, entretiempo de 3) y 14.2.6 (tiempo muerto
-- de 60 s). Los valores del reglamento son el default; el organizador los ajusta por torneo.

drop function if exists public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint);

create or replace function public.update_tournament_settings(
  p_id uuid,
  p_team_mode public.team_mode,
  p_registration_open boolean,
  p_registration_closes_on date default null,
  p_period_minutes smallint default null,
  p_timeout_seconds smallint default null,
  p_intermission_minutes smallint default null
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

  update public.tournaments t
     set team_mode = p_team_mode,
         registration_open = p_registration_open,
         registration_closes_on = p_registration_closes_on,
         period_minutes = coalesce(p_period_minutes, t.period_minutes),
         timeout_seconds = coalesce(p_timeout_seconds, t.timeout_seconds),
         intermission_minutes = coalesce(p_intermission_minutes, t.intermission_minutes)
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint, smallint, smallint) is
  'Ajustes del torneo: equipos, inscripción y los tiempos de juego (período 1–30 min, tiempo muerto 10–300 s, entretiempo 1–15 min). Errores: KR007, KR012, KR013, KR079, KR081, KR082.';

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
  t.period_minutes, t.timeout_seconds, t.intermission_minutes
from public.tournaments t
where t.owner_id = auth.uid()
   or exists (
     select 1 from public.tournament_staff s
     where s.tournament_id = t.id and s.profile_id = auth.uid()
   );

revoke all on function public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint, smallint, smallint) from public, anon;
grant execute on function public.update_tournament_settings(uuid, public.team_mode, boolean, date, smallint, smallint, smallint) to authenticated;
