-- Krono · la mesa lleva un reloj por cancha, no uno por torneo
--
-- Normativo:
--   * docs/SCOPE-V1.md §4.0 — operación en vivo del partido.
--   * docs/SCOPE-V1.md §3 — un torneo tiene varias canchas y la programación ya pone cruces a la
--     misma hora en canchas distintas.
--
-- Decisión (pedido del usuario, 5/12): la restricción es por **cancha**, no por torneo. Con tres
-- piletas la mesa lleva tres partidos a la vez; lo que no puede pasar es que dos partidos corran
-- en la misma cancha. Un partido sin cancha asignada comparte un lugar «sin cancha» con los demás
-- sin cancha: la base no puede afirmar que están en lugares distintos, así que tampoco corren
-- juntos. Un torneo sin canchas declaradas se comporta como antes.
--
-- Se bloquea contra un partido **corriendo**, no contra uno pausado: pausar es una decisión del
-- árbitro (15.3.3) y un partido pausado no ocupa el reloj. Al reanudarlo pasa otra vez por acá y
-- ahí sí se encuentra con el otro. Bloquear contra la pausa rompería `pnpm roles:check`, que
-- arranca y pausa un partido por cuenta para no dejar la mesa tomada.
--
-- El chequeo solo no alcanza: dos clics simultáneos pueden pasar los dos antes de que alguno
-- escriba. La fila del torneo se toma con `for update` antes de mirar, así que los arranques de un
-- mismo torneo se ordenan y el segundo ve al primero ya escrito.
--
-- Códigos: KR071 `match_already_running` — ya hay un partido con el reloj corriendo en esa cancha.

create or replace function public.start_match(p_match_id uuid)
returns public.matches
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches;
  v_result public.matches;
  v_other uuid;
begin
  v_match := app.require_scoreable(p_match_id);

  -- Un arranque a la vez por torneo: la fila del torneo es el candado que hace atómica la
  -- comparación de canchas que viene después.
  perform 1 from public.tournaments t where t.id = v_match.tournament_id for update;

  -- Antes de reclamar el reloj se cierran los partidos que el tiempo ya terminó: si no, un partido
  -- viejo bloquea el que la mesa quiere arrancar.
  for v_other in
    select m.id from public.matches m
    where m.tournament_id = v_match.tournament_id
      and m.id <> p_match_id
      and m.clock_state in ('running', 'paused')
  loop
    perform app.settle_match_clock(v_other);
  end loop;

  v_match := app.require_scoreable(p_match_id);

  if v_match.clock_state = 'finished' then
    raise exception 'match_finished' using errcode = 'KR074';
  end if;

  -- Una cancha, un reloj. Las demás canchas del torneo siguen libres.
  if exists (
    select 1 from public.matches m
    where m.tournament_id = v_match.tournament_id
      and m.id <> p_match_id
      and m.court_id is not distinct from v_match.court_id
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

  -- El estado sigue a la realidad: si el torneo ya se anunció, el primer partido lo pone en curso.
  update public.tournaments t
     set status = 'in_progress'
   where t.id = v_match.tournament_id
     and t.status = 'published';

  return v_result;
end;
$$;

comment on function public.start_match(uuid) is
  'Arranca el reloj de un partido (o lo reanuda). Liquida los relojes vencidos del torneo, exige un solo partido corriendo por cancha y pasa a `in_progress` el torneo que estaba publicado. Errores: KR012, KR050, KR070, KR071, KR074. docs/SCOPE-V1.md §1 y §4.0.';
