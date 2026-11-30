-- Krono · alta de un torneo en borrador desde el servidor
-- Alcance de esta migración: la RPC que crea un torneo y el generador de slug que usa. No toca la
-- tabla `public.tournaments` ni sus políticas, no agrega columnas y no cambia ningún privilegio
-- existente.
--
-- Normativo:
--   * docs/SCOPE-V1.md §1 (Torneo) — cualquier persona registrada puede crear un torneo con nombre,
--     fechas, sede y categoría, sin habilitación previa: el único requisito es tener sesión. El
--     dueño es siempre el actor, nunca un parámetro.
--   * docs/SCOPE-V1.md §1 (Estados) — el alta nace en `draft`; un borrador no es visible
--     públicamente (`tournaments_select_visible`). Crear no publica.
--   * docs/SCOPE-V1.md § Preguntas abiertas (3 — visibilidad por defecto) — **no se resuelve acá**:
--     `is_public` queda en el default del esquema.
--   * docs/rules-cmas.md 3.1.1 — plantel de torneo hasta 12 y convocados a un partido hasta 10: el
--     alta deja `squad_max`/`lineup_max` en el default del esquema (12/10) y `self_registration` en
--     su default. No son parámetros de esta RPC.
--   * docs/ARCHITECTURE.md § Autorización — RLS sigue siendo el límite; la RPC no revalida reglas de
--     visibilidad ni de propiedad, solo escribe una fila cuyo dueño es `auth.uid()`, que es lo que
--     `tournaments_insert_owner` ya exige.
--   * docs/ARCHITECTURE.md § Dónde vive cada cosa — el alta es una función SQL transaccional (RPC),
--     no lógica de cliente: el slug, el estado y los defaults se deciden en la base.
--
-- Decisiones de esta migración:
--   * El slug se deriva en el servidor a partir del nombre: minúsculas, sin acentos, todo lo que no
--     sea `[a-z0-9]` pasa a `-`, se colapsan los guiones, se recortan los extremos y se acota a 60
--     caracteres. El resultado siempre cumple el check del esquema
--     (`^[a-z0-9]+(-[a-z0-9]+)*$`), que sigue siendo la última palabra. `nuevo` está reservado:
--     es la ruta del alta (`/panel/torneos/nuevo`), así que un torneo con ese slug empieza en
--     `nuevo-2` y su detalle sigue siendo alcanzable.
--   * La unicidad se resuelve con sufijo `-2`, `-3`, … dentro de la misma transacción. La consulta
--     corre como dueño de la función (`security definer`), así que ve también los borradores ajenos:
--     sin eso, dos organizadores con el mismo nombre de torneo chocarían contra el `unique` y el
--     segundo recibiría un 23505 crudo en vez de su propio `slug`.
--   * Un `pg_advisory_xact_lock` por slug base serializa a quienes compiten por el mismo nombre: dos
--     altas simultáneas no eligen el mismo sufijo. El `unique` sigue siendo la garantía final.
--   * El nombre se recorta *antes* de validar y se guarda recortado. El `venue` se recorta y el vacío
--     se guarda como NULL, no como cadena vacía.
--   * Los parámetros de categoría y formato son obligatorios (los tipos existen, no hay valor por
--     defecto razonable). Un NULL explícito cae en el `not null` del esquema: esta migración no
--     inventa un código de error para un parámetro que la firma ya declara obligatorio.
--
-- Códigos de error de esta migración (el frontend traduce códigos, no mensajes; la familia KR0xx
-- arranca en 20261201120000_platform_admin.sql con KR001–KR008):
--   KR009  tournament_name_invalid      — el nombre, ya recortado, no mide entre 3 y 120
--   KR010  tournament_dates_invalid     — `ends_on` anterior a `starts_on`
--   KR011  tournament_venue_too_long    — la sede recortada supera los 120 caracteres
--   KR012  not_authenticated            — no hay sesión, o el actor no tiene perfil

-- ---------------------------------------------------------------------------
-- app.slugify: derivación del slug, en un solo lugar
-- ---------------------------------------------------------------------------
-- `translate` en vez de la extensión `unaccent`: el mapeo es explícito, no depende de una extensión
-- habilitada en el proyecto y el resultado es el mismo en local y en la nube. Cubre las vocales
-- acentuadas del español (con sus variantes diacríticas), `ñ` y `ç`; el resto de los caracteres no
-- ASCII cae en la regla general (no es `[a-z0-9]`, se vuelve `-`).
--
-- El recorte a `p_max_length` se hace después de colapsar y antes del segundo `btrim`, para que un
-- corte en medio de una palabra nunca deje un guion colgando al final.

create or replace function app.slugify(p_input text, p_max_length integer default 60)
returns text
language sql
immutable
as $$
  select coalesce(
    nullif(
      btrim(
        left(
          btrim(
            regexp_replace(
              translate(
                lower(coalesce(p_input, '')),
                'áàâäãåéèêëíìîïóòôöõúùûüñç',
                'aaaaaaeeeeiiiiooooouuuunc'
              ),
              '[^a-z0-9]+',
              '-',
              'g'
            ),
            '-'
          ),
          p_max_length
        ),
        '-'
      ),
      ''
    ),
    'torneo'
  );
$$;

comment on function app.slugify(text, integer) is
  'Deriva un slug válido para el check de tournaments.slug a partir de un texto libre: minúsculas, sin acentos, no alfanumérico a guion, guiones colapsados y recortados, acotado a p_max_length (60 por defecto). Si no queda ningún carácter utilizable, devuelve torneo.';

-- Helper interno: no se expone por la Data API ni se invoca desde el cliente.
revoke all on function app.slugify(text, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.create_tournament: el alta en borrador
-- ---------------------------------------------------------------------------
-- `returns public.tournaments`: el cliente recibe la fila creada (id y slug incluidos) sin una
-- segunda consulta. La fila se devuelve tal como quedó, no como se pidió.

create or replace function public.create_tournament(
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
  v_owner uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  v_base_slug text;
  v_slug text;
  v_suffix integer := 1;
  v_tournament public.tournaments;
begin
  -- Sin sesión no hay dueño posible. Se comprueba el perfil además del claim porque un JWT de una
  -- cuenta ya borrada seguiría trayendo un `sub`: sin esta guarda el alta terminaría en un 23503
  -- de la foreign key hacia `profiles`.
  if v_owner is null or not exists (select 1 from public.profiles p where p.id = v_owner) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  -- Mismos límites que el check de `tournaments.name`, sobre el nombre ya recortado.
  if char_length(v_name) < 3 or char_length(v_name) > 120 then
    raise exception 'tournament_name_invalid' using errcode = 'KR009';
  end if;

  -- Un borrador puede nacer sin fechas, con una sola o con las dos; la única regla es el orden.
  if p_starts_on is not null and p_ends_on is not null and p_ends_on < p_starts_on then
    raise exception 'tournament_dates_invalid' using errcode = 'KR010';
  end if;

  if char_length(v_venue) > 120 then
    raise exception 'tournament_venue_too_long' using errcode = 'KR011';
  end if;

  v_base_slug := app.slugify(v_name);

  -- Serializa la asignación del sufijo entre altas con el mismo slug base. El lock es transaccional:
  -- se libera solo al terminar la RPC.
  perform pg_advisory_xact_lock(hashtext('public.create_tournament'), hashtext(v_base_slug));

  v_slug := v_base_slug;
  -- Los slugs de rutas fijas del panel no se pueden ocupar: `/panel/torneos/nuevo` es el alta, y un
  -- torneo llamado «Nuevo» con slug `nuevo` dejaría su detalle inalcanzable. Se reserva y el alta
  -- sigue con `nuevo-2`, igual que con un slug ya usado.
  while v_slug = any (array['nuevo'])
     or exists (select 1 from public.tournaments t where t.slug = v_slug) loop
    v_suffix := v_suffix + 1;
    v_slug := v_base_slug || '-' || v_suffix;
  end loop;

  -- Se omite a propósito todo lo que no es dato de entrada: `status` (default 'draft'), `is_public`,
  -- `squad_max`, `lineup_max`, `self_registration` y los timestamps quedan en los defaults del
  -- esquema. Ver el encabezado de la migración.
  insert into public.tournaments (slug, name, category, format, owner_id, venue, starts_on, ends_on)
  values (v_slug, v_name, p_category, p_format, v_owner, v_venue, p_starts_on, p_ends_on)
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.create_tournament(
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
) is
  'Alta de un torneo en borrador. Dueño = auth.uid(); status siempre draft; slug derivado del nombre en el servidor (-2, -3, … si ya existe); squad_max/lineup_max/self_registration/is_public en los defaults del esquema. Devuelve la fila creada. Errores: KR009 nombre fuera de 3–120, KR010 ends_on < starts_on, KR011 sede de más de 120, KR012 sin sesión o sin perfil. docs/SCOPE-V1.md §1; docs/rules-cmas.md 3.1.1.';

-- El alta exige actor: `anon` no puede invocarla. (Los privilegios por defecto de Supabase dan
-- EXECUTE a anon y authenticated; se recorta, igual que en 20261201120000_platform_admin.sql.)
revoke all on function public.create_tournament(
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
) from public, anon;

grant execute on function public.create_tournament(
  text,
  public.tournament_category,
  public.tournament_format,
  date,
  date,
  text
) to authenticated;
