-- Krono · el club del equipo sale del alcance
--
-- Decisión del usuario (3/12): para lo que Krono necesita, el club no aporta y suma un campo que
-- hay que llenar, mostrar y corregir en cuatro pantallas. `docs/SCOPE-V1.md` §2 ya no lo pide.
--
-- Lo que cambia:
--   * `teams.club` desaparece, y con él `KR021` (`team_club_invalid`).
--   * Las RPC pierden el parámetro: `create_team`, `update_team`, `register_team_with_token` y el
--     helper `app.insert_team`. Cambiar la firma **no** es un `create or replace`: eso dejaría la
--     versión vieja como sobrecarga viva, así que las funciones se dropean antes de recrearlas. El
--     orden importa: los cuerpos viejos mencionan la columna.
--   * `update_team` pasa a usar `app.can_manage_team`: con el autoservicio del equipo, renombrar
--     ya no es sólo de quien administra el torneo — el delegado, el capitán y el vice también,
--     porque el nombre del equipo es de la gente que lo juega.
--
-- Códigos de error: se retira KR021. El resto no cambia.

-- ---------------------------------------------------------------------------
-- 1. Fuera las funciones que mencionan la columna
-- ---------------------------------------------------------------------------

drop function if exists public.create_team(uuid, text, text, uuid);
drop function if exists public.update_team(uuid, text, text);
drop function if exists public.register_team_with_token(text, text, text);
drop function if exists app.insert_team(uuid, text, text, uuid, uuid);

alter table public.teams drop column if exists club;

comment on table public.teams is
  'Equipo inscripto en un torneo. Nombre único dentro del torneo y delegado opcional. docs/SCOPE-V1.md §2.';

-- ---------------------------------------------------------------------------
-- 2. El alta compartida, sin club
-- ---------------------------------------------------------------------------

create or replace function app.insert_team(
  p_tournament_id uuid,
  p_name text,
  p_delegate_id uuid,
  p_created_by uuid
)
returns public.teams
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_team public.teams;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'team_name_invalid' using errcode = 'KR020';
  end if;

  if p_delegate_id is not null
     and not exists (select 1 from public.profiles p where p.id = p_delegate_id) then
    raise exception 'profile_not_found: %', p_delegate_id using errcode = 'KR025';
  end if;

  if exists (
    select 1 from public.teams t
    where t.tournament_id = p_tournament_id and lower(t.name) = lower(v_name)
  ) then
    raise exception 'team_name_taken: %', v_name using errcode = 'KR022';
  end if;

  insert into public.teams (tournament_id, name, delegate_id, created_by)
  values (p_tournament_id, v_name, p_delegate_id, p_created_by)
  returning * into v_team;

  return v_team;
end;
$$;

comment on function app.insert_team(uuid, text, uuid, uuid) is
  'Alta de equipo compartida: valida nombre, delegado y unicidad, e inserta. El permiso lo decide quien llama.';

revoke all on function app.insert_team(uuid, text, uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Las puertas: organizador, link de inscripción y corrección
-- ---------------------------------------------------------------------------

create or replace function public.create_team(
  p_tournament_id uuid,
  p_name text,
  p_delegate_id uuid default null
)
returns public.teams
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_tournament_id) then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  -- Esta es la puerta del organizador: no mira la ventana de inscripción, porque la fecha límite
  -- frena al inscripto externo, no a quien administra el torneo.
  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  return app.insert_team(p_tournament_id, p_name, p_delegate_id, v_actor);
end;
$$;

comment on function public.create_team(uuid, text, uuid) is
  'Alta de un equipo en un torneo por quien lo administra. Nombre único dentro del torneo. Errores: KR007 torneo inexistente, KR012 sin sesión, KR013 sin permiso, KR020 nombre fuera de 2–60, KR022 nombre repetido, KR025 delegado inexistente. docs/SCOPE-V1.md §2.';

create or replace function public.register_team_with_token(
  p_token text,
  p_name text
)
returns public.teams
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_invite public.tournament_invites;
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  v_invite := app.invite_by_token(p_token);

  if v_invite.kind <> 'registration' then
    raise exception 'invitation_wrong_kind' using errcode = 'KR033';
  end if;

  select * into v_tournament from public.tournaments t where t.id = v_invite.tournament_id;

  if v_tournament.team_mode <> 'delegate' then
    raise exception 'self_registration_off: %', v_tournament.id using errcode = 'KR035';
  end if;

  if not app.registration_is_open(v_tournament.id) then
    raise exception 'registration_closed: %', v_tournament.id using errcode = 'KR034';
  end if;

  -- El delegado es quien llega por el link: el equipo pasa a ser suyo.
  return app.insert_team(v_tournament.id, p_name, v_actor, v_actor);
end;
$$;

comment on function public.register_team_with_token(text, text) is
  'Inscribe un equipo desde el link público. Exige link de inscripción, team_mode delegate y ventana abierta; el delegado es quien llega. Errores: KR012, KR030–KR034, KR035 si el torneo no admite autoservicio, más los de create_team (KR020, KR022). docs/SCOPE-V1.md §2.';

create or replace function public.update_team(
  p_team_id uuid,
  p_name text
)
returns public.teams
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_team public.teams;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_team from public.teams t where t.id = p_team_id;
  if not found then
    raise exception 'team_not_found: %', p_team_id using errcode = 'KR023';
  end if;

  -- El nombre del equipo lo corrige quien lo administra: el torneo o el propio equipo.
  if not app.can_manage_team(p_team_id) then
    raise exception 'tournament_not_editable: %', v_team.tournament_id using errcode = 'KR013';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'team_name_invalid' using errcode = 'KR020';
  end if;

  if exists (
    select 1 from public.teams t
    where t.tournament_id = v_team.tournament_id
      and lower(t.name) = lower(v_name)
      and t.id <> p_team_id
  ) then
    raise exception 'team_name_taken: %', v_name using errcode = 'KR068';
  end if;

  update public.teams t
     set name = v_name
   where t.id = p_team_id
  returning * into v_team;

  return v_team;
end;
$$;

comment on function public.update_team(uuid, text) is
  'Corrige el nombre del equipo. Lo puede hacer quien administra el equipo (organizador, delegado, capitán o vice). Nombre único dentro del torneo. Errores: KR012, KR013, KR020, KR023, KR068. docs/SCOPE-V1.md §2 y §10.';

revoke all on function public.create_team(uuid, text, uuid) from public, anon;
revoke all on function public.register_team_with_token(text, text) from public, anon;
revoke all on function public.update_team(uuid, text) from public, anon;
grant execute on function public.create_team(uuid, text, uuid) to authenticated;
grant execute on function public.register_team_with_token(text, text) to authenticated;
grant execute on function public.update_team(uuid, text) to authenticated;
