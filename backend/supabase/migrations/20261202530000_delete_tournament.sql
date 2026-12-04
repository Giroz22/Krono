-- Krono · el administrador de plataforma elimina un torneo, con auditoría
--
-- Por qué existe esta migración: la RLS ya dejaba borrar (`tournaments_delete_owner` incluye
-- `app.is_platform_admin()` desde `20261202510000_platform_admin_owns_all.sql`), así que un
-- `delete` por PostgREST funcionaba —pero **sin dejar rastro**. El panel de plataforma promete lo
-- contrario: «cada acción queda registrada en la auditoría». La vía de la acción pasa a ser una
-- RPC `security definer` que exige el rol y escribe su fila antes de que la del torneo desaparezca.
--
-- Normativo:
--   * docs/SCOPE-V1.md §9 — capacidades del administrador de plataforma: «eliminar un torneo, con
--     confirmación y auditoría», y las acciones del panel quedan en `admin_audit_log`.
--   * docs/ARCHITECTURE.md § Autorización — RLS es el único límite; la regla vive en
--     `app.is_platform_admin()` y las escrituras sensibles van por RPC `security definer`.
--
-- Decisiones:
--   * **El borrado es del panel de plataforma.** Ni el dueño ni el staff ganan una puerta nueva:
--     su RLS de `delete` sigue existiendo porque ya estaba, pero la auditoría que el panel promete
--     es la de esta RPC. La regla no se inventa para el organizador.
--   * **La cascada no se escribe a mano.** Todas las tablas hijas cuelgan del torneo con
--     `on delete cascade` (equipos, plantel, partidos y eventos, días, canchas, staff e
--     invitaciones); repetir el borrado en la función sólo agregaría un lugar más donde
--     desincronizarse.
--   * **Instantánea antes de borrar.** La fila de auditoría tiene que seguir siendo legible cuando
--     el torneo ya no exista: `detail` guarda `name`, `slug`, `status`, `is_public`, `owner_id` y
--     los conteos de equipos, partidos y jugadores que se llevó la cascada. `target_id` no lleva FK
--     a propósito (misma razón que en `delete_platform_account`).
--   * **Lo que queda fuera de la base no se toca acá.** El banner del torneo vive en Storage
--     (`tournament-banners`) y no cae con la fila: se reporta como pendiente, no se borra desde SQL.
--
-- Códigos de error (los mismos de la familia del panel):
--   KR001  platform_admin_required — quien llama no es administrador de plataforma
--   KR007  tournament_not_found    — el torneo objetivo no existe

-- ---------------------------------------------------------------------------
-- 1. La auditoría reconoce la acción nueva
-- ---------------------------------------------------------------------------
-- Se repite la lista completa: el `check` es una sola condición y reemplazarla sin las cuatro
-- acciones anteriores apagaría la auditoría del resto del panel.

alter table public.admin_audit_log drop constraint admin_audit_log_action_check;
alter table public.admin_audit_log add constraint admin_audit_log_action_check
  check (action in (
    'grant_platform_admin',
    'revoke_platform_admin',
    'unpublish_tournament',
    'delete_platform_account',
    'delete_tournament'
  ));

-- ---------------------------------------------------------------------------
-- 2. Eliminar un torneo
-- ---------------------------------------------------------------------------

create or replace function public.delete_tournament(target_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_name text;
  v_slug text;
  v_status public.tournament_status;
  v_is_public boolean;
  v_owner_id uuid;
  v_teams integer;
  v_matches integer;
  v_players integer;
begin
  if not app.is_platform_admin() then
    raise exception 'platform_admin_required' using errcode = 'KR001';
  end if;

  -- `for update`: el conteo y el borrado tienen que ver la misma foto del torneo.
  select t.name, t.slug, t.status, t.is_public, t.owner_id
    into v_name, v_slug, v_status, v_is_public, v_owner_id
  from public.tournaments t
  where t.id = target_tournament_id
  for update;

  if not found then
    raise exception 'tournament_not_found: %', target_tournament_id using errcode = 'KR007';
  end if;

  select count(*)::int into v_teams
  from public.teams te where te.tournament_id = target_tournament_id;

  select count(*)::int into v_matches
  from public.matches m where m.tournament_id = target_tournament_id;

  select count(*)::int into v_players
  from public.players p where p.tournament_id = target_tournament_id;

  -- Equipos, plantel, partidos, eventos, días, canchas, staff e invitaciones caen por cascada.
  delete from public.tournaments where id = target_tournament_id;

  -- La fila de auditoría sobrevive al torneo: `target_id` no tiene FK a propósito y `detail`
  -- guarda la instantánea tomada antes del borrado, ya que la fila del torneo no está para leerse.
  insert into public.admin_audit_log (actor_id, action, target_kind, target_id, detail)
  values (
    v_actor,
    'delete_tournament',
    'tournament',
    target_tournament_id,
    jsonb_build_object(
      'name', v_name,
      'slug', v_slug,
      'status', v_status,
      'is_public', v_is_public,
      'owner_id', v_owner_id,
      'teams', v_teams,
      'matches', v_matches,
      'players', v_players
    )
  );
end;
$$;

comment on function public.delete_tournament(uuid) is
  'Administrador de plataforma: elimina el torneo y todo lo que cuelga de él (equipos, plantel, fixture, días, canchas, eventos, staff e invitaciones caen por cascada) y audita la instantánea del torneo borrado en admin_audit_log. El banner en Storage no cae con la fila. Errores: KR001, KR007. docs/SCOPE-V1.md §9.';

-- El cliente puede invocarla, `anon` no: sin sesión no hay actor que auditar.
revoke all on function public.delete_tournament(uuid) from public, anon;
grant execute on function public.delete_tournament(uuid) to authenticated;
