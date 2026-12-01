-- Krono · reanudar cierra el tiempo muerto
-- El reloj del equipo es una cuenta para reanudar, no un dato histórico: al reanudar se limpia, si no
-- el reloj sigue informando un `timeout_ends_at` vencido.

create or replace function public.start_match(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_result public.matches;
begin
  v_match := app.require_scoreable(p_match_id);

  if v_match.clock_state = 'finished' then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  if exists (
    select 1 from public.matches m
    where m.tournament_id = v_match.tournament_id
      and m.id <> p_match_id
      and m.clock_state = 'running'
  ) then
    raise exception 'match_already_running' using errcode = 'KR071';
  end if;

  update public.matches m
     set clock_state = 'running',
         period = greatest(m.period, 1),
         running_since = clock_timestamp(),
         started_at = coalesce(m.started_at, now()),
         -- Reanudar cierra el tiempo muerto: la cuenta que mostraba la mesa ya no corre.
         timeout_ends_at = null,
         timeout_team_id = null
   where m.id = p_match_id
  returning * into v_result;

  return v_result;
end;
$$;
