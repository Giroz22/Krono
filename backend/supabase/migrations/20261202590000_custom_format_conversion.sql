-- Krono · pasar a formato personalizado convierte el cuadro en cruces editables
-- Alcance: `public.update_tournament` deja de bloquear la entrada al formato personalizado y, en
-- su lugar, convierte los partidos existentes a la fase `custom` para que se puedan editar desde el
-- canva. La salida del personalizado hacia un formato automático sigue exigiendo el cuadro vacío.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — pedido del usuario (5/12): «si me equivoqué o quiero cambiar a
--     personalizado y están con todos contra todos, que el fixture lo permita y se pueda editar».
--   * docs/SCOPE-V1.md §11 — un cruce personalizado es un partido real: conserva equipos, cancha,
--     horario, marcador y reloj. La conversión no inventa ni borra resultados.
--
-- Decisiones:
--   * **Convertir, no borrar.** Cada partido con sus dos equipos pasa a fase `custom` conservando
--     equipos, cancha, horario, marcador y estado del reloj. Un partido jugado sigue bloqueado para
--     edición por `KR051`, igual que antes.
--   * **Las siembras y los derivados se descartan.** Un cruce sin los dos equipos (`1º Grupo A`,
--     `Ganador Semifinal`) no se puede editar como cruce personalizado. Si no tiene historia
--     (marcador, reloj o eventos), se borra: era una etiqueta que la conversión reemplaza. Si la
--     tiene, la conversión se rechaza con `KR049` en vez de esconder lo que pasó.
--   * **Las fechas se renumeran.** Los grupos que compartían ronda pasan a una sola fecha
--     personalizada (`group` + `round` → fecha), así el mapa no repite columnas. Las casillas se
--     renumeran por fecha y la posición inicial se rearma en la grilla del canva
--     (`40 + (fecha - 1) * 280`, `40 + (casilla - 1) * 124`).
--   * **Salir del personalizado sigue pidiendo el cuadro vacío** (`KR048`): no hay motor que
--     reemplace cruces armados a mano. Entre formatos automáticos el cambio sigue permitido, como
--     antes.
--
-- Códigos de error:
--   KR048  format_needs_empty_fixture   — hay cruces personalizados y se quiere salir del formato
--   KR049  custom_conversion_blocked    — un cruce sin dos equipos tiene historia y no se descarta

create or replace function public.update_tournament(
  p_id uuid,
  p_name text,
  p_category public.tournament_category,
  p_format public.tournament_format,
  p_starts_on date default null,
  p_ends_on date default null,
  p_venue text default null
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  v_current public.tournament_format;
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select t.format into v_current from public.tournaments t where t.id = p_id;
  if not found then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  if char_length(v_name) < 3 or char_length(v_name) > 120 then
    raise exception 'tournament_name_invalid' using errcode = 'KR009';
  end if;

  if p_starts_on is not null and p_ends_on is not null and p_ends_on < p_starts_on then
    raise exception 'tournament_dates_invalid' using errcode = 'KR010';
  end if;

  if char_length(v_venue) > 120 then
    raise exception 'tournament_venue_too_long' using errcode = 'KR011';
  end if;

  -- Salir del personalizado con cruces cargados: no hay generador que los reemplace.
  if p_format is distinct from v_current
     and v_current = 'custom'
     and exists (select 1 from public.matches m where m.tournament_id = p_id) then
    raise exception 'format_needs_empty_fixture: %', p_id using errcode = 'KR048';
  end if;

  -- Entrar al personalizado: el cuadro existente se vuelve editable.
  if p_format = 'custom' and v_current <> 'custom' then
    -- Un cruce sin los dos equipos no se puede editar a mano. Si tiene historia, no se descarta.
    if exists (
      select 1
      from public.matches m
      where m.tournament_id = p_id
        and (m.home_team_id is null or m.away_team_id is null)
        and (
          m.home_score is not null
          or m.away_score is not null
          or m.clock_state <> 'idle'
          or exists (select 1 from public.match_events e where e.match_id = m.id)
        )
    ) then
      raise exception 'custom_conversion_blocked: %', p_id using errcode = 'KR049';
    end if;

    -- Las siembras y los derivados sin equipos desaparecen; ya no hay cuadro que los resuelva.
    delete from public.matches m
     where m.tournament_id = p_id
       and (m.home_team_id is null or m.away_team_id is null);

    -- Fecha = cada ronda del formato original; casilla = orden dentro de esa fecha. La grilla del
    -- canva se rearma para que los nodos no nazcan superpuestos.
    with convertible as (
      select
        m.id,
        dense_rank() over (
          order by
            case m.phase
              when 'group' then 0
              when 'round_robin' then 1
              when 'playoff' then 2
              else 3
            end,
            m.round
        ) as new_round
      from public.matches m
      where m.tournament_id = p_id
    ),
    numbered as (
      select
        c.id,
        c.new_round,
        row_number() over (
          partition by c.new_round
          order by m.group_name nulls last, m.round, m.slot, m.id
        ) as new_slot
      from convertible c
      join public.matches m on m.id = c.id
    )
    update public.matches m
       set phase = 'custom',
           round = n.new_round::smallint,
           slot = n.new_slot::smallint,
           group_name = null,
           home_label = null,
           away_label = null,
           home_source_match_id = null,
           away_source_match_id = null,
           position_x = 40 + (n.new_round::int - 1) * 280,
           position_y = 40 + (n.new_slot::int - 1) * 124
      from numbered n
     where m.id = n.id;
  end if;

  update public.tournaments t
     set name = v_name,
         category = p_category,
         format = p_format,
         venue = v_venue,
         starts_on = p_starts_on,
         ends_on = p_ends_on
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
) is
  'Edición de los datos de un torneo por quien lo administra (dueño o staff admin). Corrige nombre, categoría, formato, fechas y sede; no toca slug, estado, dueño ni parámetros de plantel. Pasar a personalizado convierte los partidos existentes en cruces editables (y descarta siembras sin historia); salir del personalizado exige el cuadro vacío. Errores: KR007 torneo inexistente, KR009 nombre fuera de 3–120, KR010 ends_on < starts_on, KR011 sede de más de 120, KR012 sin sesión, KR013 sin permiso sobre el torneo, KR048 hay cruces personalizados y se sale del formato, KR049 un cruce sin equipos tiene historia. docs/SCOPE-V1.md §1 y §11.';

revoke all on function public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
) from public, anon;
grant execute on function public.update_tournament(
  uuid,
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
) to authenticated;
