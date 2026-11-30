-- Krono · equipos de un torneo
-- Alcance: la tabla `public.teams`, su RLS y las RPC de alta y baja. El plantel (jugadores,
-- gorros, roles) llega en una migración posterior; esta fija quién crea equipos y con qué datos
-- mínimos.
--
-- Normativo:
--   * docs/SCOPE-V1.md §2 (Equipos y planteles) — equipo con nombre y club. La inscripción tiene
--     dos vías: autoservicio del delegado o carga del organizador; esta migración deja las dos
--     puertas en el modelo (`team_mode`) y abre solo la del organizador, porque el link de
--     inscripción todavía no existe.
--   * docs/SCOPE-V1.md § Preguntas abiertas (3) — la visibilidad la decide el organizador; un
--     torneo en borrador no se ve públicamente aunque tenga equipos.
--   * docs/ARCHITECTURE.md § Autorización — quien administra el torneo escribe equipos; el resto
--     solo los ve si el torneo es público y está publicado.
--
-- Decisiones de esta migración:
--   * **`team_mode` decide quién crea equipos**: `organizer` (solo quien administra el torneo) o
--     `delegate` (además, quien llegue por el link de inscripción). Nace en `organizer`: abrir la
--     puerta es una acción explícita del organizador, no un default silencioso.
--   * **El organizador nunca pierde el control**: aun en `delegate`, quien administra el torneo
--     puede crear, editar y borrar equipos.
--   * El nombre del equipo es único **dentro del torneo**, sin distinguir mayúsculas: dos
--     "Tiburones" en la misma tabla confunden la carga de resultados.
--   * El delegado es opcional en el modelo: el organizador puede cargar un equipo sin cuenta
--     asignada todavía.
--   * Baja de equipo: hoy se borra directo; cuando exista el fixture, la baja se bloqueará si el
--     equipo ya tiene partidos.
--
-- Códigos de error (familia KR0xx):
--   KR007  tournament_not_found      — el torneo no existe
--   KR012  not_authenticated         — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable   — hay sesión, pero no administra este torneo
--   KR020  team_name_invalid         — el nombre recortado no mide entre 2 y 60
--   KR021  team_club_invalid         — el club recortado supera los 60 caracteres
--   KR022  team_name_taken           — ya hay un equipo con ese nombre en el torneo
--   KR023  team_not_found            — el equipo no existe en ese torneo
--   KR025  profile_not_found         — el delegado indicado no tiene perfil

-- ---------------------------------------------------------------------------
-- Quién crea los equipos
-- ---------------------------------------------------------------------------

create type public.team_mode as enum ('organizer', 'delegate');

alter table public.tournaments
  add column team_mode public.team_mode not null default 'organizer';

comment on column public.tournaments.team_mode is
  'Quién puede crear equipos: organizer (solo quien administra) o delegate (además, la persona que llega por el link de inscripción). Nace en organizer. docs/SCOPE-V1.md §2.';

-- ---------------------------------------------------------------------------
-- teams
-- ---------------------------------------------------------------------------

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 60),
  club text check (char_length(trim(club)) between 2 and 60),
  -- Persona de contacto del equipo (delegado). Opcional: el organizador puede cargarlo después.
  delegate_id uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.teams is
  'Equipo inscripto en un torneo. Nombre único dentro del torneo; club y delegado opcionales. docs/SCOPE-V1.md §2.';

create unique index teams_name_unique_per_tournament
  on public.teams (tournament_id, lower(name));

create index teams_tournament_idx on public.teams (tournament_id);

create trigger teams_set_updated_at
  before update on public.teams
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.teams enable row level security;

-- Lo ve quien administra el torneo, el delegado del equipo y, si el torneo es público y está
-- publicado, cualquiera: los equipos son parte de la información pública del torneo.
create policy teams_select on public.teams
  for select to anon, authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or delegate_id = auth.uid()
    or exists (
      select 1
      from public.tournaments t
      where t.id = teams.tournament_id
        and t.is_public
        and t.status <> 'draft'
    )
  );

-- Escritura directa solo para quien administra el torneo. La puerta del delegado pasa por la RPC
-- (que valida ventana y `team_mode`), nunca por un insert suelto del cliente.
create policy teams_insert_manager on public.teams
  for insert to authenticated
  with check (app.can_manage_tournament(tournament_id));

create policy teams_update_manager on public.teams
  for update to authenticated
  using (app.can_manage_tournament(tournament_id))
  with check (app.can_manage_tournament(tournament_id));

create policy teams_delete_manager on public.teams
  for delete to authenticated
  using (app.can_manage_tournament(tournament_id));

-- ---------------------------------------------------------------------------
-- public.create_team: alta con validaciones del servidor
-- ---------------------------------------------------------------------------

create or replace function public.create_team(
  p_tournament_id uuid,
  p_name text,
  p_club text default null,
  p_delegate_id uuid default null
)
returns public.teams
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_club text := nullif(btrim(coalesce(p_club, '')), '');
  v_team public.teams;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_tournament_id) then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  -- Hoy la única puerta abierta es la del organizador. Cuando exista el link de inscripción, esta
  -- comprobación suma la rama `team_mode = 'delegate'` con su ventana de fechas.
  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'team_name_invalid' using errcode = 'KR020';
  end if;

  if char_length(v_club) > 60 then
    raise exception 'team_club_invalid' using errcode = 'KR021';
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

  insert into public.teams (tournament_id, name, club, delegate_id, created_by)
  values (p_tournament_id, v_name, v_club, p_delegate_id, v_actor)
  returning * into v_team;

  return v_team;
end;
$$;

comment on function public.create_team(uuid, text, text, uuid) is
  'Alta de un equipo en un torneo. Hoy solo quien administra el torneo (dueño o staff admin); el link de inscripción del delegado llega después. Nombre único dentro del torneo. Errores: KR007 torneo inexistente, KR012 sin sesión, KR013 sin permiso, KR020 nombre fuera de 2–60, KR021 club de más de 60, KR022 nombre repetido, KR025 delegado inexistente. docs/SCOPE-V1.md §2.';

revoke all on function public.create_team(uuid, text, text, uuid) from public, anon;
grant execute on function public.create_team(uuid, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- public.delete_team: baja mientras el torneo no tenga partidos
-- ---------------------------------------------------------------------------

create or replace function public.delete_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament uuid;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select t.tournament_id into v_tournament
  from public.teams t
  where t.id = p_team_id;

  if v_tournament is null then
    raise exception 'team_not_found: %', p_team_id using errcode = 'KR023';
  end if;

  if not app.can_manage_tournament(v_tournament) then
    raise exception 'tournament_not_editable: %', v_tournament using errcode = 'KR013';
  end if;

  delete from public.teams t where t.id = p_team_id;
end;
$$;

comment on function public.delete_team(uuid) is
  'Baja de un equipo por quien administra el torneo. Los partidos generados bloquearán la baja cuando exista el fixture. Errores: KR012 sin sesión, KR013 sin permiso, KR023 equipo inexistente. docs/SCOPE-V1.md §2.';

revoke all on function public.delete_team(uuid) from public, anon;
grant execute on function public.delete_team(uuid) to authenticated;
