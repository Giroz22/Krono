-- Krono · edición de un torneo existente
-- Alcance de esta migración: la RPC que corrige los datos de un torneo. No agrega columnas, no
-- toca políticas y no cambia privilegios existentes.
--
-- Normativo:
--   * docs/SCOPE-V1.md §1 (Torneo) — el torneo tiene nombre, fechas, sede, categoría y formato; el
--     dueño los define y, lógicamente, los corrige. Un torneo que no se puede editar obliga a
--     borrarlo y a perder su identidad pública.
--   * docs/ARCHITECTURE.md § Autorización — quien puede editar lo decide `app.can_manage_tournament`
--     (dueño o staff con rol `admin`), la misma función que ya usa la política de UPDATE de la
--     tabla. La RPC no inventa un permiso nuevo.
--   * docs/rules-cmas.md 3.1.1 — `squad_max`, `lineup_max` y `self_registration` no son campos de
--     esta edición: no se tocan y no se reciben por parámetro.
--
-- Decisiones de esta migración:
--   * **El slug no cambia.** Es la identidad pública del torneo (URL, enlaces compartidos,
--     invitaciones). Renombrar el torneo corrige el nombre visible, no rompe los enlaces que ya
--     circulan. Si algún día hace falta un alias, será una decisión de producto explícita.
--   * **El estado no es un campo de esta RPC.** Publicar, despublicar y pasar a `finished` son
--     transiciones con reglas propias; acá solo se corrigen los datos.
--   * La edición es total, no parcial: el formulario manda el torneo completo. Un `NULL` limpia el
--     dato (sacar la sede, dejar el torneo sin fechas) y un vacío del cliente llega como `NULL`.
--   * No se revalida la propiedad del dueño: el dueño no cambia por esta vía.
--
-- Códigos de error (familia KR0xx; ver 20261201120000_platform_admin.sql y
-- 20261202120000_create_tournament.sql):
--   KR007  tournament_not_found        — el torneo no existe
--   KR009  tournament_name_invalid     — el nombre, ya recortado, no mide entre 3 y 120
--   KR010  tournament_dates_invalid    — `ends_on` anterior a `starts_on`
--   KR011  tournament_venue_too_long   — la sede recortada supera los 120 caracteres
--   KR012  not_authenticated           — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable     — hay sesión, pero no administra este torneo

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
  v_tournament public.tournaments;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if not exists (select 1 from public.tournaments t where t.id = p_id) then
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
  'Edición de los datos de un torneo por quien lo administra (dueño o staff admin). Corrige nombre, categoría, formato, fechas y sede; no toca slug, estado, dueño ni parámetros de plantel. Errores: KR007 torneo inexistente, KR009 nombre fuera de 3–120, KR010 ends_on < starts_on, KR011 sede de más de 120, KR012 sin sesión, KR013 sin permiso sobre el torneo. docs/SCOPE-V1.md §1.';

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
