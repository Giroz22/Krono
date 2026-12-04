-- Krono · estado del torneo y visibilidad: cada eje con su propia puerta
--
-- Por qué existe esta migración: `20261202390000_status_public_rpc.sql` separó las RPC, pero
-- quedaron tres restos del modelo viejo. `publish_tournament` y `withdraw_tournament` movían estado
-- y visibilidad juntos; `unpublish_tournament` (panel de plataforma) también; y la interfaz ofrecía
-- los cinco estados sin ninguna regla de ciclo de vida. El resultado era un estado que se podía
-- saltar de borrador a finalizado y una visibilidad que decía "Público" en un borrador que nadie
-- veía.
--
-- Normativo:
--   * docs/SCOPE-V1.md §1 — estados, publicación y visibilidad decidida por el organizador.
--   * docs/SCOPE-V1.md §9 — el administrador de plataforma despublica sin borrar.
--   * docs/ARCHITECTURE.md § Autorización — RLS es el único límite; la pregunta va en funciones de
--     `app` y se repite en la política.
--
-- Decisiones:
--   * **Estado = ciclo de vida**, con transiciones explícitas:
--
--       draft       → published, cancelled
--       published   → draft (sólo sin partidos jugados), in_progress, cancelled
--       in_progress → finished, cancelled
--       finished    → in_progress  (reabrir para corregir)
--       cancelled   → draft        (reactivar)
--
--     Repetir el estado actual es un no-op. Cualquier otro paso es `KR016`.
--   * **Visibilidad = quién lo ve**, independiente del estado. `is_public` es la preferencia del
--     organizador y se vuelve efectiva cuando el torneo deja de ser borrador: un borrador todavía
--     no se anunció. En la pantalla eso se dice como *"Será público/privado"*.
--   * **Privado no es invisible para quien participa.** Un torneo privado lo ven el organizador, el
--     staff y las personas invitadas que ya aceptaron (jugadoras o delegadas). El plantel y los
--     equipos se abren con ese mismo predicado: quien fue invitado ve la competencia entera, no
--     sólo su fila. Una invitación pendiente se ve en la bandeja (`my_player_invites`), no en el
--     torneo: la visibilidad empieza cuando la persona acepta.
--   * **Publicar no es un botón aparte**: publicar es `draft → published`; retirar es
--     `published → draft`, y sólo antes de que arranque el primer partido (un torneo con resultados
--     no vuelve a esconderse).
--   * **Operar alinea el estado**: el primer `start_match` de un torneo publicado lo pasa a
--     `in_progress`. El final sigue siendo del organizador: puede quedar un partido por jugar.
--   * **`unpublish_tournament` deja de tocar la visibilidad.** Basta con pasar a borrador para
--     sacarlo de la vista pública; la preferencia `is_public` queda intacta para cuando se
--     republique, y la acción sigue auditada.
--   * **`published_at` es la primera publicación**: se sella una vez y no se borra. Volver a
--     borrador no reescribe la historia.
--
-- Códigos de error (016–017, libres en la familia KR0xx):
--   KR016  invalid_status_transition — el paso no existe en el ciclo de vida
--   KR017  tournament_has_started    — retirar a borrador un torneo con partidos jugados

-- ---------------------------------------------------------------------------
-- 1. El ciclo de vida: una sola tabla de transiciones
-- ---------------------------------------------------------------------------

create or replace function public.set_tournament_status(
  p_id uuid,
  p_status public.tournament_status
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
  v_from public.tournament_status;
  v_allowed boolean;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_tournament from public.tournaments t where t.id = p_id for update;

  if not found then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  v_from := v_tournament.status;

  -- Repetir el estado no es un error ni un paso: es la pantalla confirmando lo que ya es.
  if v_from = p_status then
    return v_tournament;
  end if;

  v_allowed := case v_from
    when 'draft' then p_status in ('published', 'cancelled')
    when 'published' then p_status in ('draft', 'in_progress', 'cancelled')
    when 'in_progress' then p_status in ('finished', 'cancelled')
    when 'finished' then p_status = 'in_progress'
    when 'cancelled' then p_status = 'draft'
  end;

  if not coalesce(v_allowed, false) then
    raise exception 'invalid_status_transition: % -> %', v_from, p_status using errcode = 'KR016';
  end if;

  -- Retirar un torneo que ya se jugó lo escondería con resultados adentro. El borrador se reserva
  -- para lo que todavía no empezó.
  if v_from = 'published' and p_status = 'draft'
     and exists (
       select 1 from public.matches m
       where m.tournament_id = p_id and m.started_at is not null
     ) then
    raise exception 'tournament_has_started: %', p_id using errcode = 'KR017';
  end if;

  update public.tournaments t
     set status = p_status,
         published_at = case
           when p_status = 'published' then coalesce(t.published_at, now())
           else t.published_at
         end
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.set_tournament_status(uuid, public.tournament_status) is
  'Ciclo de vida del torneo con transiciones explícitas: draft→published|cancelled; published→draft (sin partidos jugados)|in_progress|cancelled; in_progress→finished|cancelled; finished→in_progress; cancelled→draft. Repetir el estado es no-op. Errores: KR007, KR012, KR013, KR016, KR017. docs/SCOPE-V1.md §1.';

-- ---------------------------------------------------------------------------
-- 2. Las puertas viejas, que movían los dos ejes a la vez
-- ---------------------------------------------------------------------------
-- Publicar es una transición de estado y la visibilidad tiene su propio interruptor. Estas dos
-- funciones ya no tenían llamadas en la interfaz y sólo conservaban el acoplamiento.

drop function if exists public.publish_tournament(uuid);
drop function if exists public.withdraw_tournament(uuid);

-- ---------------------------------------------------------------------------
-- 3. El administrador de plataforma despublica sin tocar la visibilidad
-- ---------------------------------------------------------------------------
-- Pasar a borrador ya lo saca de la vista pública. Forzar `is_public = false` además borraría una
-- decisión del organizador que no le corresponde a la moderación.

create or replace function public.unpublish_tournament(target_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_previous_status public.tournament_status;
  v_previous_public boolean;
begin
  if not app.is_platform_admin() then
    raise exception 'platform_admin_required' using errcode = 'KR001';
  end if;

  select t.status, t.is_public
    into v_previous_status, v_previous_public
  from public.tournaments t
  where t.id = target_tournament_id
  for update;

  if not found then
    raise exception 'tournament_not_found: %', target_tournament_id using errcode = 'KR007';
  end if;

  -- Despublicar, no borrar (docs/SCOPE-V1.md §9). La visibilidad queda como estaba: el borrador
  -- ya no se ve, y al republicar el organizador recupera su elección.
  update public.tournaments
  set status = 'draft'
  where id = target_tournament_id;

  insert into public.admin_audit_log (actor_id, action, target_kind, target_id, detail)
  values (
    v_actor,
    'unpublish_tournament',
    'tournament',
    target_tournament_id,
    jsonb_build_object(
      'previous_status', v_previous_status,
      'previous_is_public', v_previous_public
    )
  );
end;
$$;

comment on function public.unpublish_tournament(uuid) is
  'Administrador de plataforma: pasa el torneo a draft sin borrarlo y sin tocar su visibilidad. Audita el estado previo. Errores: KR001, KR007. docs/SCOPE-V1.md §9.';

-- ---------------------------------------------------------------------------
-- 4. El techo: un torneo terminado o cancelado no se edita
-- ---------------------------------------------------------------------------

create or replace function app.tournament_open(p_tournament uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.tournaments t
    where t.id = p_tournament
      and t.status not in ('finished', 'cancelled')
  );
$$;

comment on function app.tournament_open(uuid) is
  '¿El torneo sigue editable? `finished` y `cancelled` lo cierran. Se evalúa en cada escritura del autoservicio. docs/SCOPE-V1.md §10.';

-- ---------------------------------------------------------------------------
-- 5. Operar alinea el estado: el primer partido pone el torneo en curso
-- ---------------------------------------------------------------------------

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

  -- El torneo se opera de a un partido: antes de reclamar el reloj, se cierran los que el tiempo ya
  -- terminó. Si no, un partido viejo bloquea el que la mesa quiere arrancar.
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

  -- El estado sigue a la realidad: si el torneo ya se anunció, el primer partido lo pone en curso.
  update public.tournaments t
     set status = 'in_progress'
   where t.id = v_match.tournament_id
     and t.status = 'published';

  return v_result;
end;
$$;

comment on function public.start_match(uuid) is
  'Arranca el reloj de un partido (o lo reanuda). Liquida los relojes vencidos del torneo, exige un solo partido corriendo y pasa a `in_progress` el torneo que estaba publicado. Errores: KR012, KR050, KR070, KR071, KR074. docs/SCOPE-V1.md §1 y §4.0.';

-- ---------------------------------------------------------------------------
-- 6. Privado no es invisible para las personas invitadas
-- ---------------------------------------------------------------------------
-- El torneo privado ya se abría para quien participa (owner, staff, jugadora o delegada). El
-- plantel y los equipos, en cambio, sólo se abrían para la propia fila. Quien fue invitado al
-- torneo ve la competencia entera: mismo predicado, repetido en cada política.

drop policy if exists players_select on public.players;
create policy players_select on public.players
  for select to anon, authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or app.competes_in_tournament(tournament_id)
    or exists (
      select 1 from public.teams t
      where t.id = players.team_id and t.delegate_id = auth.uid()
    )
    or user_id = auth.uid()
    or exists (
      select 1
      from public.tournaments t
      where t.id = players.tournament_id
        and t.is_public
        and t.status <> 'draft'
    )
  );

drop policy if exists teams_select on public.teams;
create policy teams_select on public.teams
  for select to anon, authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or app.competes_in_tournament(tournament_id)
    or delegate_id = auth.uid()
    or app.is_team_player(id)
    or exists (
      select 1
      from public.tournaments t
      where t.id = teams.tournament_id
        and t.is_public
        and t.status <> 'draft'
    )
  );
