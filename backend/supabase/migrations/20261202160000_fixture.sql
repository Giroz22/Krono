-- Krono · fixture: partidos generados a partir de los equipos
-- Alcance: la tabla `public.matches`, su RLS y la RPC que arma el calendario según el formato del
-- torneo. La operación de partido (resultados, canchas y horarios) llega en migraciones posteriores;
-- esta deja los cruces y sus vínculos, que es lo que el canva necesita dibujar.
--
-- Normativo:
--   * docs/SCOPE-V1.md §3 (Fixture) — generación automática según el formato elegido; cruces de
--     playoff derivados de la posición final de grupos.
--   * docs/SCOPE-V1.md §1 — formatos: round robin, eliminación directa, grupos + playoff.
--   * docs/ARCHITECTURE.md § Autorización — lo ve quien administra el torneo y, si el torneo es
--     público y está publicado, cualquiera. La escritura va por RPC: el cliente no inserta partidos.
--
-- Decisiones de esta migración:
--   * **Un partido es un cruce**, todavía sin cancha ni horario: `scheduled_at` y `court_id` llegan
--     con la programación. Lo que sí se guarda desde ya es el vínculo del cuadro
--     (`home_source_match_id` / `away_source_match_id`), para que el canva sepa de dónde sale cada
--     clasificado sin adivinar y sin recalcular la llave.
--   * **El ganador no se inventa**: los partidos de playoff guardan el partido del que sale cada
--     lado. Quién gana lo dirá el resultado, en la migración de resultados.
--   * **Los placeholders son texto, no equipos**: `1º Grupo A` es una etiqueta de siembra que se
--     resuelve cuando hay tabla. Se guarda en `home_label` / `away_label` y no como equipo falso.
--   * **Bye = pase directo**: en eliminación directa, quien no tiene rival no juega un partido
--     vacío; se lo siembra directamente en la ronda siguiente.
--   * **Generar no borra**: si ya hay partidos, la RPC se niega salvo `p_replace = true`, que borra
--     y vuelve a armar. Los resultados (cuando existan) bloquean el reemplazo.
--   * Los equipos se ordenan por nombre para que el mismo conjunto produzca siempre el mismo
--     cuadro: un fixture reproducible se puede comparar y auditar.
--   * Grupos + playoff usa 1, 2 o 4 grupos —de hasta 4 equipos— para que los clasificados sean
--     siempre una potencia de dos y el cuadro no tenga huecos.
--
-- Códigos de error (familia KR0xx, rango 040–049):
--   KR007  tournament_not_found    — el torneo no existe
--   KR012  not_authenticated       — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable — hay sesión, pero no administra este torneo
--   KR040  fixture_needs_teams     — menos de dos equipos
--   KR041  fixture_exists          — ya hay partidos y no se pidió reemplazo
--   KR042  fixture_has_results     — hay resultados cargados: no se reemplaza el fixture

create type public.match_phase as enum ('group', 'playoff', 'round_robin');

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  phase public.match_phase not null,
  -- Ronda y posición dentro de la ronda: el cuadro se dibuja en esta grilla.
  round smallint not null check (round >= 1),
  slot smallint not null check (slot >= 1),
  group_name text,
  home_team_id uuid references public.teams (id) on delete set null,
  away_team_id uuid references public.teams (id) on delete set null,
  -- Etiqueta de siembra para un lado que todavía no se conoce (`1º Grupo A`).
  home_label text,
  away_label text,
  -- De qué partido sale cada lado: así el canva no recalcula la llave.
  home_source_match_id uuid references public.matches (id) on delete set null,
  away_source_match_id uuid references public.matches (id) on delete set null,
  home_score smallint check (home_score >= 0),
  away_score smallint check (away_score >= 0),
  scheduled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint matches_sides_present check (
    home_team_id is not null or home_label is not null or home_source_match_id is not null
  ),
  -- Un solo cruce por casilla, contando el grupo: dos grupos comparten la ronda 1, no la casilla.
  constraint matches_unique_slot unique (tournament_id, phase, round, slot, group_name)
);

-- `group_name` nulo (playoff, round robin) no colisiona consigo mismo: el índice usa cadena vacía.
create unique index matches_unique_playoff_slot
  on public.matches (tournament_id, phase, round, slot)
  where group_name is null;

comment on table public.matches is
  'Cruce de un torneo: fase, ronda y posición, con equipos o siembras y el vínculo del cuadro. Sin cancha ni horario hasta la programación. docs/SCOPE-V1.md §3.';

create index matches_tournament_idx on public.matches (tournament_id, phase, round, slot);

create trigger matches_set_updated_at
  before update on public.matches
  for each row execute function app.set_updated_at();

alter table public.matches enable row level security;

create policy matches_select on public.matches
  for select to anon, authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or exists (
      select 1
      from public.tournaments t
      where t.id = matches.tournament_id
        and t.is_public
        and t.status <> 'draft'
    )
  );

-- Sin políticas de escritura: los partidos se generan y se corrigen por RPC.

-- ---------------------------------------------------------------------------
-- app.round_robin_rounds: todos contra todos, una sola vez
-- ---------------------------------------------------------------------------
-- Método del círculo: un equipo queda fijo y el resto rota. Con cantidad impar se agrega un hueco
-- (`NULL`) que representa la fecha libre, y ese cruce no se guarda.

create or replace function app.round_robin_rounds(p_teams uuid[])
returns table (round_no smallint, slot_no smallint, home uuid, away uuid)
language plpgsql
immutable
as $$
declare
  v_teams uuid[] := p_teams;
  v_count int := coalesce(array_length(p_teams, 1), 0);
  v_half int;
  v_r int;
  v_i int;
  v_home uuid;
  v_away uuid;
  v_swap uuid;
  v_last uuid;
begin
  if v_count < 2 then
    return;
  end if;

  if v_count % 2 = 1 then
    v_teams := v_teams || array[null::uuid];
    v_count := v_count + 1;
  end if;

  v_half := v_count / 2;

  for v_r in 1..(v_count - 1) loop
    for v_i in 1..v_half loop
      v_home := v_teams[v_i];
      v_away := v_teams[v_count - v_i + 1];

      -- Localía alternada por fecha: nadie juega siempre en la misma posición.
      if v_r % 2 = 0 then
        v_swap := v_home;
        v_home := v_away;
        v_away := v_swap;
      end if;

      if v_home is not null and v_away is not null then
        round_no := v_r::smallint;
        slot_no := v_i::smallint;
        home := v_home;
        away := v_away;
        return next;
      end if;
    end loop;

    -- Rotación: el primero queda fijo y el último pasa a segundo.
    v_last := v_teams[v_count];
    for v_i in reverse v_count..3 loop
      v_teams[v_i] := v_teams[v_i - 1];
    end loop;
    v_teams[2] := v_last;
  end loop;
end;
$$;

comment on function app.round_robin_rounds(uuid[]) is
  'Cruces de un round robin con el método del círculo: cada equipo juega una vez contra cada otro y la localía alterna por fecha.';

revoke all on function app.round_robin_rounds(uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.generate_fixture
-- ---------------------------------------------------------------------------

create or replace function public.generate_fixture(
  p_tournament_id uuid,
  p_replace boolean default false
)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_tournament public.tournaments;
  v_teams uuid[];
  v_ordered uuid[];
  v_count int;
  v_created int := 0;
  v_group_count int;
  v_group_index int;
  v_groups text[] := array['A', 'B', 'C', 'D'];
  v_group_teams uuid[];
  v_size int;
  v_rounds int;
  v_seed_order int[] := array[1];
  v_next_seeds int[];
  v_seed int;
  v_r int;
  v_j int;
  v_slot_count int;
  v_match_id uuid;
  v_home uuid;
  v_away uuid;
  v_source_home uuid;
  v_source_away uuid;
  v_prev_ids uuid[];
  v_prev_byes uuid[];
  v_cur_ids uuid[];
  v_cur_byes uuid[];
  v_qualifiers int;
  v_bracket int;
  v_playoff_rounds int;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_tournament from public.tournaments t where t.id = p_tournament_id;
  if not found then
    raise exception 'tournament_not_found: %', p_tournament_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_tournament_id) then
    raise exception 'tournament_not_editable: %', p_tournament_id using errcode = 'KR013';
  end if;

  if exists (select 1 from public.matches m where m.tournament_id = p_tournament_id) then
    if not p_replace then
      raise exception 'fixture_exists: %', p_tournament_id using errcode = 'KR041';
    end if;
    if exists (
      select 1 from public.matches m
      where m.tournament_id = p_tournament_id
        and (m.home_score is not null or m.away_score is not null)
    ) then
      raise exception 'fixture_has_results: %', p_tournament_id using errcode = 'KR042';
    end if;
    delete from public.matches m where m.tournament_id = p_tournament_id;
  end if;

  select array_agg(t.id order by t.name)
    into v_teams
  from public.teams t
  where t.tournament_id = p_tournament_id;
  v_count := coalesce(array_length(v_teams, 1), 0);

  if v_count < 2 then
    raise exception 'fixture_needs_teams: %', p_tournament_id using errcode = 'KR040';
  end if;

  -- --- Round robin -----------------------------------------------------------
  if v_tournament.format = 'round_robin' then
    insert into public.matches (tournament_id, phase, round, slot, home_team_id, away_team_id)
    select p_tournament_id, 'round_robin', r.round_no, r.slot_no, r.home, r.away
    from app.round_robin_rounds(v_teams) r;

    select count(*) into v_created from public.matches where tournament_id = p_tournament_id;
    return v_created;
  end if;

  -- --- Grupos + playoff ------------------------------------------------------
  if v_tournament.format = 'groups_playoff' then
    v_group_count := case
      when v_count <= 4 then 1
      when v_count <= 8 then 2
      else 4
    end;

    -- Reparto por turnos sobre la lista ordenada: A, B, C, D, A, B, …
    for v_group_index in 1..v_group_count loop
      select array_agg(x.id order by x.name) into v_group_teams
      from (
        select t.id, t.name, row_number() over (order by t.name) as position
        from public.teams t
        where t.tournament_id = p_tournament_id
      ) x
      where (x.position - 1) % v_group_count = v_group_index - 1;

      insert into public.matches (tournament_id, phase, round, slot, group_name, home_team_id, away_team_id)
      select p_tournament_id, 'group', r.round_no, r.slot_no, v_groups[v_group_index], r.home, r.away
      from app.round_robin_rounds(v_group_teams) r;
    end loop;

    -- Cuadro de playoff: 1º de un grupo contra 2º del siguiente. Los lados se guardan como
    -- etiquetas de siembra; los equipos se resuelven con la tabla de posiciones.
    v_qualifiers := v_group_count * 2;
    v_bracket := 2;
    v_playoff_rounds := 1;

    loop
      exit when v_bracket >= v_qualifiers;
      v_bracket := v_bracket * 2;
      v_playoff_rounds := v_playoff_rounds + 1;
    end loop;

    for v_j in 1..(v_bracket / 2) loop
      insert into public.matches (tournament_id, phase, round, slot, home_label, away_label)
      values (
        p_tournament_id,
        'playoff',
        1,
        v_j,
        format('1º Grupo %s', v_groups[((v_j - 1) % v_group_count) + 1]),
        format('2º Grupo %s', v_groups[(v_j % v_group_count) + 1])
      );
    end loop;

    for v_r in 2..v_playoff_rounds loop
      for v_j in 1..(v_bracket / (2 ^ v_r)::int) loop
        select id into v_source_home from public.matches
        where tournament_id = p_tournament_id and phase = 'playoff'
          and round = v_r - 1 and slot = (v_j * 2) - 1;
        select id into v_source_away from public.matches
        where tournament_id = p_tournament_id and phase = 'playoff'
          and round = v_r - 1 and slot = v_j * 2;

        insert into public.matches (
          tournament_id, phase, round, slot, home_source_match_id, away_source_match_id
        ) values (p_tournament_id, 'playoff', v_r, v_j, v_source_home, v_source_away);
      end loop;
    end loop;

    select count(*) into v_created from public.matches where tournament_id = p_tournament_id;
    return v_created;
  end if;

  -- --- Eliminación directa ---------------------------------------------------
  v_size := 2;
  loop
    exit when v_size >= v_count;
    v_size := v_size * 2;
  end loop;

  v_rounds := 0;
  v_seed := v_size;
  loop
    exit when v_seed <= 1;
    v_rounds := v_rounds + 1;
    v_seed := v_seed / 2;
  end loop;

  -- Orden de siembra estándar: el 1 contra el último, el 2 contra el penúltimo, en cada rama.
  v_seed := 2;
  loop
    exit when v_seed > v_size;
    v_next_seeds := '{}';
    for v_j in 1..array_length(v_seed_order, 1) loop
      v_next_seeds := v_next_seeds || array[v_seed_order[v_j], v_seed + 1 - v_seed_order[v_j]];
    end loop;
    v_seed_order := v_next_seeds;
    v_seed := v_seed * 2;
  end loop;

  v_slot_count := v_size / 2;
  v_prev_ids := array_fill(null::uuid, array[v_slot_count]);
  v_prev_byes := array_fill(null::uuid, array[v_slot_count]);

  -- Ronda 1: cruces reales; quien queda libre se siembra en la ronda siguiente.
  for v_j in 1..v_slot_count loop
    v_seed := v_seed_order[(v_j - 1) * 2 + 1];
    v_home := case when v_seed <= v_count then v_teams[v_seed] else null end;
    v_seed := v_seed_order[(v_j - 1) * 2 + 2];
    v_away := case when v_seed <= v_count then v_teams[v_seed] else null end;

    if v_home is not null and v_away is not null then
      insert into public.matches (tournament_id, phase, round, slot, home_team_id, away_team_id)
      values (p_tournament_id, 'playoff', 1, v_j, v_home, v_away)
      returning id into v_match_id;
      v_prev_ids[v_j] := v_match_id;
    else
      v_prev_byes[v_j] := coalesce(v_home, v_away);
    end if;
  end loop;

  -- Rondas 2..n: cada lado sale de un partido o de un pase directo de la ronda anterior.
  for v_r in 2..v_rounds loop
    v_slot_count := v_size / (2 ^ v_r)::int;
    v_cur_ids := array_fill(null::uuid, array[v_slot_count]);
    v_cur_byes := array_fill(null::uuid, array[v_slot_count]);

    for v_j in 1..v_slot_count loop
      v_home := v_prev_byes[(v_j * 2) - 1];
      v_away := v_prev_byes[v_j * 2];
      v_source_home := v_prev_ids[(v_j * 2) - 1];
      v_source_away := v_prev_ids[v_j * 2];

      insert into public.matches (
        tournament_id, phase, round, slot,
        home_team_id, away_team_id, home_source_match_id, away_source_match_id
      ) values (
        p_tournament_id, 'playoff', v_r, v_j,
        v_home, v_away, v_source_home, v_source_away
      )
      returning id into v_match_id;
      v_cur_ids[v_j] := v_match_id;
    end loop;

    v_prev_ids := v_cur_ids;
    v_prev_byes := v_cur_byes;
  end loop;

  select count(*) into v_created from public.matches where tournament_id = p_tournament_id;
  return v_created;
end;
$$;

comment on function public.generate_fixture(uuid, boolean) is
  'Genera el fixture del torneo según su formato: round robin, grupos + playoff (grupos completos y cuadro con siembras) o eliminación directa con pases libres. Reproducible: los equipos se ordenan por nombre. Errores: KR007, KR012, KR013, KR040 menos de dos equipos, KR041 ya hay fixture, KR042 hay resultados. docs/SCOPE-V1.md §3.';

revoke all on function public.generate_fixture(uuid, boolean) from public, anon;
grant execute on function public.generate_fixture(uuid, boolean) to authenticated;
