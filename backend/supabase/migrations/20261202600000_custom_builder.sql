-- Krono · armador de fixture personalizado: lados sin definir, orígenes y agrupadores
-- Alcance: el canva personalizado deja de exigir dos equipos por cruce. Un lado puede quedar en
-- «Por definir», puede declarar de dónde sale (el ganador de otro cruce o la posición de un
-- agrupador) y el cruce puede pertenecer a un agrupador con nombre. Cada cruce gana un número
-- estable por torneo para nombrarlo en la mesa y en el mapa (`#47`).
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — «cada lado elige un equipo o un origen —Ganador de un partido o
--     1º/2º/… de un grupo— y puede quedar en «Por definir». El origen se conserva cuando después se
--     resuelve el equipo, así la línea del cuadro no desaparece. Crear una semifinal con los dos
--     lados vacíos es válido».
--   * docs/SCOPE-V1.md §11 — «Agrupadores: el organizador crea grupos con nombre (Grupo A, Copa de
--     plata…) y les asigna partidos. El agrupador es un nodo del canva que muestra sus partidos y
--     del que salen las líneas hacia los cruces que consumen una posición».
--   * docs/SCOPE-V1.md §11 — «Invariantes en la base: cuando hay equipo, pertenece al torneo; un
--     equipo no se enfrenta a sí mismo ni juega dos partidos a la misma hora; una cancha no se pisa;
--     un equipo y una cancha de origen pertenecen al torneo; un cruce no puede salir de sí mismo ni
--     de un ciclo de ganadores; un partido jugado o con el reloj andando no se edita ni se borra».
--   * docs/SCOPE-V1.md §11 — quién arma: dueño, staff `admin` y administración de plataforma, o sea
--     `app.can_manage_tournament` (docs/ARCHITECTURE.md § Autorización). No se reimplementa.
--   * docs/SCOPE-V1.md §11 — «Resolución manual, sin motor»: esta entrega **no** propaga ganadores
--     ni calcula la tabla de cada agrupador. La base guarda la procedencia y la dibuja; resolver el
--     lado es trabajo del organizador.
--
-- Decisiones:
--   * **El cruce puede nacer vacío.** Se retira `matches_sides_present`: exigía equipo, siembra o
--     partido de origen en el lado local y no conoce «Por definir». No se reemplaza por otro
--     constraint que vuelva a pedir lados: la semifinal con dos lados vacíos es un caso válido, no
--     un dato incompleto.
--   * **Origen y equipo conviven.** El equipo es la resolución del lado; el origen es la
--     procedencia. Guardar solo el equipo borraría la línea del cuadro en cuanto se resuelve, y
--     guardar solo el origen dejaría al equipo sin decir. La base acepta los dos y no deriva uno del
--     otro.
--   * **Una regla, un lugar.** Las reglas por lado viven en `app.check_custom_side` (equipo del
--     torneo, origen por partido, origen por grupo y posición), el origen por partido y su ciclo en
--     `app.check_custom_source`, lo que cruza los dos lados (mismo equipo, cancha, choques de
--     horario) en `app.check_custom_match`, y la pertenencia al agrupador en
--     `app.check_custom_group`. Alta y edición llaman a los mismos cuatro helpers.
--   * **El ciclo se corta con `union`, no con `union all`.** El cierre transitivo sigue
--     `home_source_match_id` / `away_source_match_id`; con `union all`, un ciclo preexistente haría
--     que la consulta no termine nunca. `union` deduplica y termina aunque el grafo ya tenga un
--     ciclo (que esta misma migración no puede descartar de los datos viejos).
--   * **El número es del torneo, no de la fase.** `custom_number` se asigna al crear, bajo el mismo
--     lock del torneo con el que se elige la casilla, y no se toca al editar: es la forma de nombrar
--     un cruce de forma estable (`#47`) sin depender del orden del canva.
--   * **La posición inicial corre si hay agrupadores.** Un agrupador ocupa la primera columna del
--     canva; si el torneo ya tiene uno, los cruces nacen una columna a la derecha (`360` en vez de
--     `40`). Se decide al crear y no se revisa al editar: mover el nodo es arrastrarlo.
--   * **El título del agrupador es único por torneo.** Dos «Grupo A» en el mismo mapa no se pueden
--     distinguir ni en el canva ni en el origen de un cruce (`1º Grupo A`).
--   * **El índice por `tournament_id` es explícito.** El único `(tournament_id, title)` ya sirve de
--     prefijo, pero la lectura del mapa pide los agrupadores de un torneo por separado y se deja
--     nombrada, igual que el resto de las tablas del torneo.
--   * **`delete_custom_group` limpia antes de borrar.** La FK `on delete set null` anularía los
--     ids, no las posiciones: quedaría un `home_source_group_position` huérfano apuntando a la nada.
--     Se limpian ids y posiciones en los cruces que lo usan como origen y la pertenencia en sus
--     partidos, y recién entonces se borra la fila. Los cruces **no** se borran.
--   * **Borrar un agrupador no exige el formato personalizado.** Crear y editar sí (son datos del
--     canva personalizado), pero un agrupador que quedó huérfano porque el torneo salió del formato
--     tiene que poder limpiarse: bloquearlo dejaría basura que ninguna pantalla muestra.
--
-- Códigos de error:
--   KR007  tournament_not_found          — el torneo no existe
--   KR012  not_authenticated             — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable       — hay sesión, pero no administra este torneo
--   KR024  custom_group_position_invalid — el origen por grupo pide posición obligatoria de 1 a 8
--   KR026  custom_group_title_taken      — ya hay un agrupador con ese nombre en el torneo
--   KR044  fixture_not_custom            — el torneo no es personalizado: no admite cruces a mano
--   KR045  match_not_custom              — el cruce no es de fase personalizada
--   KR046  round_invalid                 — la fecha (ronda) pedida no está entre 1 y 99
--   KR047  match_title_invalid           — el nombre del nodo o del agrupador no mide 1..60
--   KR050  match_not_found               — el cruce no existe, o el partido de origen no es del torneo
--   KR051  match_locked                  — el cruce tiene resultado o el reloj no está en `idle`
--   KR052  team_schedule_conflict        — un equipo ya juega a esa misma hora
--   KR053  same_team                     — un equipo no se enfrenta a sí mismo
--   KR057  team_not_in_tournament        — el equipo no es del torneo
--   KR058  court_not_in_tournament       — la cancha no es del torneo o está inactiva
--   KR059  court_schedule_conflict       — la cancha ya está ocupada a esa misma hora
--   KR069  custom_group_not_found        — el agrupador no existe o no es del torneo
--   KR099  custom_cycle                  — un cruce saldría de sí mismo o cerraría un ciclo
--
-- Las firmas de `create_custom_match` y `update_custom_match` crecen: `create or replace` no agrega
-- parámetros, así que las viejas se borran y se vuelven a crear con sus privilegios. Los primeros
-- parámetros conservan el orden anterior para que una llamada posicional vieja siga funcionando.

-- ---------------------------------------------------------------------------
-- 1. Agrupadores del canva
-- ---------------------------------------------------------------------------

create table public.custom_groups (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  title text not null,
  position_x integer not null default 40,
  position_y integer not null default 40,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_id, title),
  constraint custom_groups_title check (char_length(btrim(title)) between 1 and 60),
  constraint custom_groups_position check (position_x >= 0 and position_y >= 0)
);

comment on table public.custom_groups is
  'Agrupador de partidos del armador personalizado: un nodo del canva con nombre («Grupo A», «Copa de plata») del que salen las líneas hacia los cruces que consumen una posición. Solo se escribe por RPC. docs/SCOPE-V1.md §11.';

comment on column public.custom_groups.title is
  'Nombre del agrupador, recortado y único por torneo, de 1 a 60 caracteres. docs/SCOPE-V1.md §11.';

comment on column public.custom_groups.position_x is
  'Columna del nodo en el canva en píxeles. Se mueve arrastrando, no editando la fila. docs/SCOPE-V1.md §11.';

comment on column public.custom_groups.position_y is
  'Fila del nodo en el canva en píxeles. Se mueve arrastrando, no editando la fila. docs/SCOPE-V1.md §11.';

create index custom_groups_tournament_idx on public.custom_groups (tournament_id);

create trigger custom_groups_set_updated_at
  before update on public.custom_groups
  for each row execute function app.set_updated_at();

alter table public.custom_groups enable row level security;

-- Se lee como el fixture: quien administra el torneo o cualquiera si el torneo es público y ya no
-- está en borrador. Sin políticas de escritura: los agrupadores se crean y se mueven por RPC.
create policy custom_groups_select on public.custom_groups
  for select to anon, authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or exists (
      select 1
      from public.tournaments t
      where t.id = custom_groups.tournament_id
        and t.is_public
        and t.status <> 'draft'
    )
  );

grant select on public.custom_groups to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Lados con procedencia y número estable en el cruce
-- ---------------------------------------------------------------------------

alter table public.matches
  add column custom_number integer
    constraint matches_custom_number_positive check (custom_number is null or custom_number >= 1),
  add column custom_group_id uuid references public.custom_groups (id) on delete set null,
  add column home_source_group_id uuid references public.custom_groups (id) on delete set null,
  add column home_source_group_position smallint
    constraint matches_home_source_group_position
    check (home_source_group_position is null or home_source_group_position between 1 and 8),
  add column away_source_group_id uuid references public.custom_groups (id) on delete set null,
  add column away_source_group_position smallint
    constraint matches_away_source_group_position
    check (away_source_group_position is null or away_source_group_position between 1 and 8);

comment on column public.matches.custom_number is
  'Número estable del cruce dentro del torneo (`#47`), asignado al crear en el canva personalizado. No cambia al editar. docs/SCOPE-V1.md §11.';

comment on column public.matches.custom_group_id is
  'Agrupador del canva al que pertenece el cruce. Nulo si el cruce está suelto. docs/SCOPE-V1.md §11.';

comment on column public.matches.home_source_group_id is
  'Agrupador de origen del lado local: el cruce lo consume por posición («1º Grupo A»). Convive con el equipo ya resuelto. docs/SCOPE-V1.md §11.';

comment on column public.matches.home_source_group_position is
  'Posición (1 a 8) del agrupador de origen que consume el lado local. Obligatoria cuando hay agrupador de origen. docs/SCOPE-V1.md §11.';

comment on column public.matches.away_source_group_id is
  'Agrupador de origen del lado visitante: el cruce lo consume por posición («2º Grupo A»). Convive con el equipo ya resuelto. docs/SCOPE-V1.md §11.';

comment on column public.matches.away_source_group_position is
  'Posición (1 a 8) del agrupador de origen que consume el lado visitante. Obligatoria cuando hay agrupador de origen. docs/SCOPE-V1.md §11.';

-- Los cruces que ya existen se numeran en el orden en que se dibujaron: el número no adivina el
-- orden del canva de hoy, conserva el de creación para que nada cambie de nombre al migrar.
with numbered as (
  select
    m.id,
    row_number() over (partition by m.tournament_id order by m.created_at, m.id) as custom_number
  from public.matches m
  where m.phase = 'custom'
)
update public.matches m
   set custom_number = n.custom_number
  from numbered n
 where m.id = n.id;

create unique index matches_custom_number_unique
  on public.matches (tournament_id, custom_number)
  where custom_number is not null;

-- Un cruce personalizado puede nacer con los dos lados en «Por definir»: el constraint viejo pedía
-- un lado local concreto y no conoce el estado vacío.
alter table public.matches drop constraint matches_sides_present;

-- ---------------------------------------------------------------------------
-- 3. La vista del mapa expone la procedencia y los agrupadores
-- ---------------------------------------------------------------------------

-- `create or replace view` solo permite agregar columnas al final: las que ya existían quedan en su
-- orden y las nuevas se suman detrás de `court_name`.
create or replace view public.match_overview
with (security_invoker = true) as
select
  m.id,
  m.tournament_id,
  m.phase,
  m.round,
  m.slot,
  m.group_name,
  m.home_team_id,
  m.away_team_id,
  m.home_label,
  m.away_label,
  m.home_source_match_id,
  m.away_source_match_id,
  m.scheduled_at,
  e.clock_state,
  e.period,
  m.started_at,
  e.finished_at,
  e.elapsed_ms,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.home_team_id) as home_score,
  (select count(*)::int from public.match_events ev
    where ev.match_id = m.id and ev.kind = 'goal'
      and ev.annulled_at is null and ev.team_id = m.away_team_id) as away_score,
  m.court_id,
  c.name as court_name,
  m.title,
  m.custom_number,
  m.custom_group_id,
  m.home_source_group_id,
  m.home_source_group_position,
  m.away_source_group_id,
  m.away_source_group_position,
  hg.title as home_source_group_title,
  ag.title as away_source_group_title,
  cg.title as custom_group_title
from public.matches m
cross join lateral app.match_effective(m) e
left join public.tournament_courts c on c.id = m.court_id
left join public.custom_groups hg on hg.id = m.home_source_group_id
left join public.custom_groups ag on ag.id = m.away_source_group_id
left join public.custom_groups cg on cg.id = m.custom_group_id;

comment on view public.match_overview is
  'Partido con reloj deducido del tiempo, marcador de goles no anulados, cancha, horario de sede, nombre y número del nodo, y los agrupadores del armador personalizado con su título resuelto. security_invoker: la RLS de matches y la de custom_groups deciden qué se ve. docs/SCOPE-V1.md §4.0 y §11.';

grant select on public.match_overview to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reglas del armador, compartidas por alta y edición
-- ---------------------------------------------------------------------------

-- El nombre del agrupador es obligatorio, se guarda recortado y mide entre 1 y 60 caracteres. Usa el
-- mismo código que el nombre del nodo: para quien arma el cuadro, los dos son «el nombre de una
-- caja del mapa».
create or replace function app.check_custom_group_title(p_title text)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
begin
  if char_length(v_title) < 1 or char_length(v_title) > 60 then
    raise exception 'match_title_invalid' using errcode = 'KR047';
  end if;

  return v_title;
end;
$$;

comment on function app.check_custom_group_title(text) is
  'Recorta el nombre de un agrupador y exige 1..60 caracteres (KR047). docs/SCOPE-V1.md §11.';

revoke all on function app.check_custom_group_title(text) from public, anon, authenticated;

-- La pertenencia a un agrupador también es un dato del torneo: un cruce no se cuelga del grupo de
-- otro campeonato.
create or replace function app.check_custom_group(p_tournament_id uuid, p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_group_id is null then
    return;
  end if;

  if not exists (
    select 1 from public.custom_groups g
    where g.id = p_group_id and g.tournament_id = p_tournament_id
  ) then
    raise exception 'custom_group_not_found: %', p_group_id using errcode = 'KR069';
  end if;
end;
$$;

comment on function app.check_custom_group(uuid, uuid) is
  'Exige que el agrupador exista y sea del torneo (KR069). docs/SCOPE-V1.md §11.';

revoke all on function app.check_custom_group(uuid, uuid) from public, anon, authenticated;

/**
 * Valida el partido de origen de un lado.
 *
 * El origen tiene que ser un cruce del mismo torneo y no puede cerrar un ciclo de ganadores: si el
 * origen alcanza —siguiendo `home_source_match_id` y `away_source_match_id`— al cruce que se está
 * creando o editando, la línea del cuadro se mordería la cola y ningún resultado la resolvería.
 * `p_match_id` nulo es un alta: un cruce nuevo todavía no puede ser ancestro de nadie.
 */
create or replace function app.check_custom_source(
  p_tournament_id uuid,
  p_match_id uuid,
  p_source_match_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_source_match_id is null then
    return;
  end if;

  if not exists (
    select 1 from public.matches m
    where m.id = p_source_match_id and m.tournament_id = p_tournament_id
  ) then
    raise exception 'match_not_found: %', p_source_match_id using errcode = 'KR050';
  end if;

  if p_match_id is not null and exists (
    with recursive ancestors (id) as (
      select p_source_match_id
      union
      select nb.id
      from ancestors a
      join public.matches m on m.id = a.id
      cross join lateral (
        values (m.home_source_match_id), (m.away_source_match_id)
      ) as nb (id)
      where nb.id is not null
    )
    select 1 from ancestors where id = p_match_id
  ) then
    raise exception 'custom_cycle: %', p_match_id using errcode = 'KR099';
  end if;
end;
$$;

comment on function app.check_custom_source(uuid, uuid, uuid) is
  'Valida el cruce de origen de un lado: existe en el torneo (KR050) y no cierra un ciclo de ganadores (KR099). docs/SCOPE-V1.md §11.';

revoke all on function app.check_custom_source(uuid, uuid, uuid) from public, anon, authenticated;

/**
 * Valida un lado del cruce.
 *
 * Un lado puede quedar vacío («Por definir»), llevar solo un equipo, llevar solo un origen, o las
 * dos cosas: el equipo es la resolución y el origen la procedencia, y se conservan juntos para que
 * la línea del cuadro no desaparezca cuando se resuelve. Cuando el origen es un agrupador, la
 * posición es obligatoria y va de 1 a 8: sin posición, «Grupo A» no dice qué lugar consume.
 */
create or replace function app.check_custom_side(
  p_tournament_id uuid,
  p_match_id uuid,
  p_team_id uuid,
  p_source_match_id uuid,
  p_source_group_id uuid,
  p_source_group_position smallint
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_team_id is not null and not exists (
    select 1 from public.teams t
    where t.id = p_team_id and t.tournament_id = p_tournament_id
  ) then
    raise exception 'team_not_in_tournament' using errcode = 'KR057';
  end if;

  perform app.check_custom_source(p_tournament_id, p_match_id, p_source_match_id);

  if p_source_group_id is not null then
    perform app.check_custom_group(p_tournament_id, p_source_group_id);

    if p_source_group_position is null
       or p_source_group_position < 1
       or p_source_group_position > 8 then
      raise exception 'custom_group_position_invalid' using errcode = 'KR024';
    end if;
  elsif p_source_group_position is not null then
    -- Una posición sin agrupador no significa nada: no hay tabla de la que salir primero.
    raise exception 'custom_group_position_invalid' using errcode = 'KR024';
  end if;
end;
$$;

comment on function app.check_custom_side(uuid, uuid, uuid, uuid, uuid, smallint) is
  'Valida un lado del cruce personalizado: equipo del torneo (KR057), origen por partido del torneo sin ciclo (KR050, KR099) y origen por grupo con posición 1..8 (KR069, KR024). docs/SCOPE-V1.md §11.';

revoke all on function app.check_custom_side(uuid, uuid, uuid, uuid, uuid, smallint)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Las firmas viejas se retiran: `create or replace` no agrega parámetros
-- ---------------------------------------------------------------------------

-- Las dos RPCs del cruce cambian de firma: se retiran antes que el helper que reemplazan, para que
-- el esquema quede sin una versión vieja viva mientras se crean las nuevas.
drop function if exists public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp);
drop function if exists public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp);

-- Firma nueva: el cruce ya no exige dos equipos y necesita saber cuál es el nodo que se edita para
-- no compararlo consigo mismo en los choques de horario.
drop function if exists app.check_custom_match(uuid, uuid, uuid, uuid, timestamp, uuid);
/**
 * Invariantes que cruzan los dos lados de un cruce personalizado.
 *
 * Un equipo no se enfrenta a sí mismo, la cancha es del torneo y está activa, y a esa hora ni los
 * equipos presentes ni la cancha están tomados por otro cruce abierto. Un lado vacío no reserva
 * nada: no hay equipo que choque. Lo ya terminado tampoco choca: se jugó.
 */
create function app.check_custom_match(
  p_tournament_id uuid,
  p_match_id uuid,
  p_home uuid,
  p_away uuid,
  p_court uuid,
  p_at timestamp
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_home is not null and p_home = p_away then
    raise exception 'same_team' using errcode = 'KR053';
  end if;

  if p_court is not null and not exists (
    select 1 from public.tournament_courts c
    where c.id = p_court
      and c.tournament_id = p_tournament_id
      and c.is_active
  ) then
    raise exception 'court_not_in_tournament' using errcode = 'KR058';
  end if;

  if p_at is not null then
    -- Un equipo no juega dos partidos a la misma hora. Solo cuenta el equipo que ya está resuelto.
    if exists (
      select 1 from public.matches m
      where m.tournament_id = p_tournament_id
        and m.id is distinct from p_match_id
        and m.scheduled_at = p_at
        and m.clock_state <> 'finished'
        and (
          (p_home is not null and (m.home_team_id = p_home or m.away_team_id = p_home))
          or (p_away is not null and (m.home_team_id = p_away or m.away_team_id = p_away))
        )
    ) then
      raise exception 'team_schedule_conflict' using errcode = 'KR052';
    end if;

    -- Una cancha no se pisa.
    if p_court is not null and exists (
      select 1 from public.matches m
      where m.tournament_id = p_tournament_id
        and m.id is distinct from p_match_id
        and m.scheduled_at = p_at
        and m.court_id = p_court
        and m.clock_state <> 'finished'
    ) then
      raise exception 'court_schedule_conflict' using errcode = 'KR059';
    end if;
  end if;
end;
$$;

comment on function app.check_custom_match(uuid, uuid, uuid, uuid, uuid, timestamp) is
  'Invariantes que cruzan los dos lados de un cruce personalizado: equipos distintos, cancha del torneo activa, sin choque de equipo presente ni de cancha a la misma hora. docs/SCOPE-V1.md §11.';

revoke all on function app.check_custom_match(uuid, uuid, uuid, uuid, uuid, timestamp)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Alta de un cruce personalizado
-- ---------------------------------------------------------------------------
/**
 * Crea un cruce del cuadro personalizado.
 *
 * El cruce puede nacer vacío, con un equipo, con dos, o con el origen de cada lado. El `slot`, el
 * número estable y la posición del nodo los decide la base: la casilla es `max(slot) + 1` dentro de
 * la fecha, el número es `max(custom_number) + 1` del torneo y el nodo nace en la grilla del canva
 * (`40 + (fecha - 1) * 280` —`360` si el torneo ya tiene agrupadores— y `40 + (slot - 1) * 124`).
 */
create function public.create_custom_match(
  p_tournament_id uuid,
  p_round smallint,
  p_home_team_id uuid default null,
  p_away_team_id uuid default null,
  p_title text default null,
  p_court_id uuid default null,
  p_scheduled_at timestamp default null,
  p_custom_group_id uuid default null,
  p_home_source_match_id uuid default null,
  p_away_source_match_id uuid default null,
  p_home_source_group_id uuid default null,
  p_home_source_group_position smallint default null,
  p_away_source_group_id uuid default null,
  p_away_source_group_position smallint default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
  v_title text;
  v_slot smallint;
  v_number integer;
  v_x integer;
  v_y integer;
  v_match_id uuid;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  -- El torneo se bloquea antes de elegir casilla y número: dos altas a la vez no pueden coincidir.
  select * into v_tournament from public.tournaments t where t.id = p_tournament_id for update;
  if not found then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  if v_tournament.format <> 'custom' then
    raise exception 'fixture_not_custom: %', p_tournament_id using errcode = 'KR044';
  end if;

  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  perform app.check_custom_round(p_round);
  v_title := app.normalize_match_title(p_title);
  perform app.check_custom_group(p_tournament_id, p_custom_group_id);
  perform app.check_custom_side(
    p_tournament_id, null,
    p_home_team_id, p_home_source_match_id, p_home_source_group_id, p_home_source_group_position
  );
  perform app.check_custom_side(
    p_tournament_id, null,
    p_away_team_id, p_away_source_match_id, p_away_source_group_id, p_away_source_group_position
  );
  perform app.check_custom_match(
    p_tournament_id, null, p_home_team_id, p_away_team_id, p_court_id, p_scheduled_at
  );

  select (coalesce(max(m.slot), 0) + 1)::smallint into v_slot
  from public.matches m
  where m.tournament_id = p_tournament_id
    and m.phase = 'custom'
    and m.round = p_round;

  select coalesce(max(m.custom_number), 0) + 1 into v_number
  from public.matches m
  where m.tournament_id = p_tournament_id;

  v_x := case
    when exists (select 1 from public.custom_groups g where g.tournament_id = p_tournament_id)
      then 360
    else 40
  end + (p_round - 1) * 280;
  v_y := 40 + (v_slot - 1) * 124;

  insert into public.matches (
    tournament_id, phase, round, slot, custom_number,
    home_team_id, away_team_id, title, court_id, scheduled_at,
    custom_group_id,
    home_source_match_id, away_source_match_id,
    home_source_group_id, home_source_group_position,
    away_source_group_id, away_source_group_position,
    position_x, position_y
  ) values (
    p_tournament_id, 'custom', p_round, v_slot, v_number,
    p_home_team_id, p_away_team_id, v_title, p_court_id, p_scheduled_at,
    p_custom_group_id,
    p_home_source_match_id, p_away_source_match_id,
    p_home_source_group_id, p_home_source_group_position,
    p_away_source_group_id, p_away_source_group_position,
    v_x, v_y
  )
  returning id into v_match_id;

  return v_match_id;
end;
$$;

comment on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint) is
  'Agrega un cruce al cuadro personalizado: los dos lados pueden quedar por definir, llevar equipo, origen por partido o origen por grupo con posición. El slot, el número estable y la posición del nodo los asigna la base. Errores: KR012, KR007, KR044, KR013, KR046, KR047, KR057, KR050, KR069, KR024, KR099, KR053, KR058, KR052, KR059. docs/SCOPE-V1.md §11.';

revoke all on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint)
  from public, anon;
grant execute on function public.create_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Edición de un cruce personalizado
-- ---------------------------------------------------------------------------

/**
 * Edita un cruce personalizado.
 *
 * Se editan los dos lados (equipo y origen de cada uno), la pertenencia al agrupador, la fecha, el
 * nombre, la cancha y el horario. Resolver un lado no borra su origen: se manda el equipo y el
 * origen juntos. Los parámetros nulos vacían el dato: la RPC reemplaza el estado del cruce, no lo
 * parchea. El número y la posición del nodo no se tocan; el orden dentro de la fecha se conserva
 * salvo que la fecha cambie, y en ese caso el cruce pasa al final de la fecha nueva.
 */
create function public.update_custom_match(
  p_match_id uuid,
  p_round smallint,
  p_home_team_id uuid default null,
  p_away_team_id uuid default null,
  p_title text default null,
  p_court_id uuid default null,
  p_scheduled_at timestamp default null,
  p_custom_group_id uuid default null,
  p_home_source_match_id uuid default null,
  p_away_source_match_id uuid default null,
  p_home_source_group_id uuid default null,
  p_home_source_group_position smallint default null,
  p_away_source_group_id uuid default null,
  p_away_source_group_position smallint default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_match public.matches;
  v_title text;
  v_slot smallint;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_match from public.matches m where m.id = p_match_id;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if v_match.phase <> 'custom' then
    raise exception 'match_not_custom: %', p_match_id using errcode = 'KR045';
  end if;

  if not app.can_manage_tournament(v_match.tournament_id) then
    raise exception 'tournament_not_editable: %', v_match.tournament_id using errcode = 'KR013';
  end if;

  -- Mismo orden de bloqueo que el alta (torneo y después partido) para no cruzarse con un alta
  -- simultánea del mismo torneo. La fila releída con lock es la que manda de acá en adelante.
  perform 1 from public.tournaments t where t.id = v_match.tournament_id for update;

  select * into v_match from public.matches m where m.id = p_match_id for update;
  if not found then
    raise exception 'match_not_found: %', p_match_id using errcode = 'KR050';
  end if;

  if v_match.home_score is not null or v_match.away_score is not null
     or v_match.clock_state <> 'idle' then
    raise exception 'match_locked' using errcode = 'KR051';
  end if;

  perform app.check_custom_round(p_round);
  v_title := app.normalize_match_title(p_title);
  perform app.check_custom_group(v_match.tournament_id, p_custom_group_id);
  perform app.check_custom_side(
    v_match.tournament_id, p_match_id,
    p_home_team_id, p_home_source_match_id, p_home_source_group_id, p_home_source_group_position
  );
  perform app.check_custom_side(
    v_match.tournament_id, p_match_id,
    p_away_team_id, p_away_source_match_id, p_away_source_group_id, p_away_source_group_position
  );
  perform app.check_custom_match(
    v_match.tournament_id, p_match_id,
    p_home_team_id, p_away_team_id, p_court_id, p_scheduled_at
  );

  v_slot := v_match.slot;
  if p_round <> v_match.round then
    select (coalesce(max(m.slot), 0) + 1)::smallint into v_slot
    from public.matches m
    where m.tournament_id = v_match.tournament_id
      and m.phase = 'custom'
      and m.round = p_round
      and m.id <> p_match_id;
  end if;

  update public.matches m
     set round = p_round,
         slot = v_slot,
         home_team_id = p_home_team_id,
         away_team_id = p_away_team_id,
         title = v_title,
         court_id = p_court_id,
         scheduled_at = p_scheduled_at,
         custom_group_id = p_custom_group_id,
         home_source_match_id = p_home_source_match_id,
         away_source_match_id = p_away_source_match_id,
         home_source_group_id = p_home_source_group_id,
         home_source_group_position = p_home_source_group_position,
         away_source_group_id = p_away_source_group_id,
         away_source_group_position = p_away_source_group_position
   where m.id = p_match_id;
end;
$$;

comment on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint) is
  'Edita los lados (equipo y origen), el agrupador, la fecha, el nombre, la cancha y el horario de un cruce personalizado. Conserva el número y la posición del nodo; el slot se conserva salvo que cambie la fecha. Errores: KR012, KR050, KR045, KR013, KR051, KR046, KR047, KR057, KR069, KR024, KR099, KR053, KR058, KR052, KR059. docs/SCOPE-V1.md §11.';

revoke all on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint)
  from public, anon;
grant execute on function public.update_custom_match(uuid, smallint, uuid, uuid, text, uuid, timestamp, uuid, uuid, uuid, uuid, smallint, uuid, smallint)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Agrupadores: alta, edición y borrado
-- ---------------------------------------------------------------------------

/**
 * Crea un agrupador del canva personalizado.
 *
 * El nombre es obligatorio y único por torneo: dos «Grupo A» no se distinguen ni en el mapa ni en el
 * origen de un cruce. La posición se recorta a cero hacia arriba, igual que las posiciones de los
 * nodos: el canva arranca en la esquina y no tiene coordenadas negativas.
 */
create or replace function public.create_custom_group(
  p_tournament_id uuid,
  p_title text,
  p_position_x integer default 40,
  p_position_y integer default 40
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
  v_title text;
  v_group_id uuid;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  -- El torneo se bloquea antes de mirar los nombres: dos altas simultáneas con el mismo título no
  -- pueden pasar las dos por la verificación.
  select * into v_tournament from public.tournaments t where t.id = p_tournament_id for update;
  if not found then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  if v_tournament.format <> 'custom' then
    raise exception 'fixture_not_custom: %', p_tournament_id using errcode = 'KR044';
  end if;

  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  v_title := app.check_custom_group_title(p_title);

  if exists (
    select 1 from public.custom_groups g
    where g.tournament_id = p_tournament_id and g.title = v_title
  ) then
    raise exception 'custom_group_title_taken: %', v_title using errcode = 'KR026';
  end if;

  insert into public.custom_groups (tournament_id, title, position_x, position_y)
  values (
    p_tournament_id,
    v_title,
    greatest(0, coalesce(p_position_x, 40)),
    greatest(0, coalesce(p_position_y, 40))
  )
  returning id into v_group_id;

  return v_group_id;
end;
$$;

comment on function public.create_custom_group(uuid, text, integer, integer) is
  'Crea un agrupador del canva personalizado con nombre único por torneo y posición no negativa. Errores: KR012, KR007, KR044, KR013, KR047 nombre fuera de 1..60, KR026 nombre repetido. docs/SCOPE-V1.md §11.';

revoke all on function public.create_custom_group(uuid, text, integer, integer) from public, anon;
grant execute on function public.create_custom_group(uuid, text, integer, integer) to authenticated;

/**
 * Edita el nombre y la posición de un agrupador. Una posición nula conserva la que tenía: mover el
 * nodo y renombrarlo son dos gestos distintos y el canva manda solo el que cambió.
 */
create or replace function public.update_custom_group(
  p_group_id uuid,
  p_title text,
  p_position_x integer default null,
  p_position_y integer default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_group public.custom_groups;
  v_title text;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_group from public.custom_groups g where g.id = p_group_id;
  if not found then
    raise exception 'custom_group_not_found: %', p_group_id using errcode = 'KR069';
  end if;

  -- Mismo orden de bloqueo que las RPCs del cruce: primero el torneo, después la fila.
  perform 1 from public.tournaments t where t.id = v_group.tournament_id for update;

  select * into v_group from public.custom_groups g where g.id = p_group_id for update;
  if not found then
    raise exception 'custom_group_not_found: %', p_group_id using errcode = 'KR069';
  end if;

  if not exists (
    select 1 from public.tournaments t
    where t.id = v_group.tournament_id and t.format = 'custom'
  ) then
    raise exception 'fixture_not_custom: %', v_group.tournament_id using errcode = 'KR044';
  end if;

  if not app.can_manage_tournament(v_group.tournament_id) then
    raise exception 'tournament_not_editable: %', v_group.tournament_id using errcode = 'KR013';
  end if;

  v_title := app.check_custom_group_title(p_title);

  if exists (
    select 1 from public.custom_groups g
    where g.tournament_id = v_group.tournament_id
      and g.title = v_title
      and g.id <> p_group_id
  ) then
    raise exception 'custom_group_title_taken: %', v_title using errcode = 'KR026';
  end if;

  update public.custom_groups g
     set title = v_title,
         position_x = greatest(0, coalesce(p_position_x, g.position_x)),
         position_y = greatest(0, coalesce(p_position_y, g.position_y))
   where g.id = p_group_id;
end;
$$;

comment on function public.update_custom_group(uuid, text, integer, integer) is
  'Renombra y mueve un agrupador del canva personalizado. Errores: KR012, KR069 no existe, KR044 el torneo no es personalizado, KR013 sin permiso, KR047 nombre fuera de 1..60, KR026 nombre repetido. docs/SCOPE-V1.md §11.';

revoke all on function public.update_custom_group(uuid, text, integer, integer) from public, anon;
grant execute on function public.update_custom_group(uuid, text, integer, integer) to authenticated;

/**
 * Borra un agrupador y deja sus cruces sin él.
 *
 * Primero se limpian las referencias —la pertenencia de sus partidos y el origen de los cruces que
 * lo consumen por posición, incluida la posición, que la FK no toca— y después se borra la fila. Los
 * cruces siguen existiendo: el agrupador era una caja del mapa, no su contenido. No exige el formato
 * personalizado para poder limpiar los agrupadores que quedan cuando el torneo sale del formato.
 */
create or replace function public.delete_custom_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_group public.custom_groups;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_group from public.custom_groups g where g.id = p_group_id;
  if not found then
    raise exception 'custom_group_not_found: %', p_group_id using errcode = 'KR069';
  end if;

  -- Mismo orden de bloqueo que el resto del armador: primero el torneo, después las filas.
  perform 1 from public.tournaments t where t.id = v_group.tournament_id for update;

  select * into v_group from public.custom_groups g where g.id = p_group_id for update;
  if not found then
    raise exception 'custom_group_not_found: %', p_group_id using errcode = 'KR069';
  end if;

  if not app.can_manage_tournament(v_group.tournament_id) then
    raise exception 'tournament_not_editable: %', v_group.tournament_id using errcode = 'KR013';
  end if;

  update public.matches m
     set custom_group_id = null
   where m.custom_group_id = p_group_id;

  update public.matches m
     set home_source_group_id = null,
         home_source_group_position = null
   where m.home_source_group_id = p_group_id;

  update public.matches m
     set away_source_group_id = null,
         away_source_group_position = null
   where m.away_source_group_id = p_group_id;

  delete from public.custom_groups g where g.id = p_group_id;
end;
$$;

comment on function public.delete_custom_group(uuid) is
  'Borra un agrupador del canva personalizado: sus cruces dejan de pertenecerle y los que lo consumían por posición pierden el origen. Los cruces no se borran. Errores: KR012, KR069 no existe, KR013 sin permiso. docs/SCOPE-V1.md §11.';

revoke all on function public.delete_custom_group(uuid) from public, anon;
grant execute on function public.delete_custom_group(uuid) to authenticated;
