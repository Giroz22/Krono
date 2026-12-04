-- Krono · el administrador de plataforma ve todo y su rol no queda tapado
--
-- Por qué existe esta migración: `20261202510000_platform_admin_owns_all.sql` abrió la escritura
-- (`app.can_manage_tournament` incluye al administrador de plataforma), pero quedaron dos agujeros
-- que se ven en producción:
--
--   1. `tournaments_select_visible` no incluía `app.is_platform_admin()`. La vista
--      `my_tournaments` es `security_invoker`, así que el `where ... or app.is_platform_admin()`
--      no alcanzaba: la RLS de la tabla filtraba antes y el administrador **no veía** los torneos
--      en borrador ajenos si no era dueño, staff o participante.
--   2. En `my_tournaments`, el `case` de `my_role` resolvía primero dueño y staff y recién al final
--      el rol de plataforma. Si el administrador era, por ejemplo, `scorer` del torneo de otra
--      persona (el caso real de producción), la lista lo mostraba como anotador y la pantalla —que
--      decide con `my_role`— le escondía *Ajustar*, aunque la base sí lo dejaba editar.
--
-- Normativo:
--   * docs/SCOPE-V1.md §9 — el administrador de plataforma administra cualquier torneo como su
--     dueño, y sus facultades viven en RLS o RPC `security definer`.
--   * docs/ARCHITECTURE.md § Autorización — la regla vive en `app` y se repite en la política.
--
-- Decisiones:
--   * Ver y poder administrar son la misma cosa para este rol: si `can_manage_tournament` dice que
--     sí, la política de lectura no puede decir que no. Un administrador ve todos los torneos,
--     incluidos borradores y privados.
--   * `my_role` dice la capacidad que manda: dueño se conserva (es suyo), y **plataforma gana sobre
--     staff y participación**. Etiquetarlo como anotador cuando puede hacer todo era una etiqueta
--     que mentía y, además, apagaba los controles.
--   * Nada de esto cambia la escritura: sigue entrando por `can_manage_tournament`, que ya incluía
--     al administrador.

-- ---------------------------------------------------------------------------
-- 1. La lectura acompaña a la escritura
-- ---------------------------------------------------------------------------

drop policy if exists tournaments_select_visible on public.tournaments;
create policy tournaments_select_visible on public.tournaments
  for select to anon, authenticated
  using (
    (is_public and status <> 'draft')
    or owner_id = auth.uid()
    or app.has_tournament_role(id, array['admin', 'scorer', 'registrar']::public.staff_role[])
    or app.competes_in_tournament(id)
    or app.is_platform_admin()
  );

-- ---------------------------------------------------------------------------
-- 2. El rol que manda: plataforma por encima de staff y participación
-- ---------------------------------------------------------------------------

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
  t.banner_path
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
