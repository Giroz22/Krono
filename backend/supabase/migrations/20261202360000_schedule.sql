-- Krono · programación automática de partidos
-- Reabierto por el usuario: el fixture no se programa partido por partido. El torneo declara sus
-- **días de juego** —cada uno con su hora de inicio y de fin— y el sistema reparte los cruces
-- pendientes en ese calendario.
--
-- Decisiones:
--   * Un partido **ya jugado o empezado no se mueve**: su `scheduled_at` queda como está. Solo se
--     reprograman los que siguen en `idle` (nadie empezó a operarlos).
--   * El hueco de cada partido sale de las reglas del torneo: dos períodos más el entretiempo. No es
--     un número aparte que se pueda desincronizar de la duración real del partido.
--   * Los días se guardan en tabla propia (`tournament_days`) porque cada fecha puede tener su
--     horario. Cambiar los días o los tiempos vuelve a programar lo pendiente.

create table public.tournament_days (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  day date not null,
  starts_at time not null,
  ends_at time not null,
  created_at timestamptz not null default now(),
  unique (tournament_id, day),
  constraint tournament_days_window check (ends_at > starts_at)
);

comment on table public.tournament_days is
  'Días de juego del torneo, cada uno con su ventana horaria. La programación automática reparte los cruces acá.';

alter table public.tournament_days enable row level security;

create policy tournament_days_select on public.tournament_days
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.tournaments t
      where t.id = tournament_days.tournament_id
        and (t.is_public or app.can_manage_tournament(t.id))
    )
  );

create policy tournament_days_write on public.tournament_days
  for all to authenticated
  using (app.can_manage_tournament(tournament_id))
  with check (app.can_manage_tournament(tournament_id));

grant select on public.tournament_days to anon, authenticated;

/**
 * Reparte los partidos **pendientes** del torneo en sus días de juego.
 *
 * Los cruces se ordenan como el fixture (fase, ronda, casilla) y se acomodan en los huecos de cada
 * día, del primero al último. El que no entra en ninguna ventana queda sin programar: es una señal
 * de que faltan días o minutos, no un error silencioso.
 */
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

  select (2 * coalesce(t.period_minutes, 15) + coalesce(t.intermission_minutes, 3))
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

  -- Los pendientes que no entraron en ninguna ventana quedan explícitamente sin horario.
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

comment on function public.schedule_matches(uuid) is
  'Programa los partidos pendientes (clock_state idle) en los días del torneo. Los jugados no se mueven. Errores: KR012, KR013.';

/**
 * Guarda los días de juego y vuelve a programar.
 *
 * `p_days` es un arreglo JSON `[{"day":"2027-03-14","starts_at":"09:00","ends_at":"18:00"}]`. Lo que
 * no viene se borra: la lista que manda el cliente es la verdad.
 */
create or replace function public.set_tournament_days(p_tournament_id uuid, p_days jsonb)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row jsonb;
begin
  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  delete from public.tournament_days d
   where d.tournament_id = p_tournament_id
     and d.day not in (
       select (item ->> 'day')::date from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) as item
     );

  for v_row in select * from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) loop
    insert into public.tournament_days (tournament_id, day, starts_at, ends_at)
    values (
      p_tournament_id,
      (v_row ->> 'day')::date,
      (v_row ->> 'starts_at')::time,
      (v_row ->> 'ends_at')::time
    )
    on conflict (tournament_id, day) do update
      set starts_at = excluded.starts_at,
          ends_at = excluded.ends_at;
  end loop;

  return public.schedule_matches(p_tournament_id);
end;
$$;

comment on function public.set_tournament_days(uuid, jsonb) is
  'Reemplaza los días de juego del torneo y reprograma los partidos pendientes. Errores: KR012, KR013.';

revoke all on function public.schedule_matches(uuid) from public, anon;
revoke all on function public.set_tournament_days(uuid, jsonb) from public, anon;
grant execute on function public.schedule_matches(uuid) to authenticated;
grant execute on function public.set_tournament_days(uuid, jsonb) to authenticated;
