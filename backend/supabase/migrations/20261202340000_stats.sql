-- Krono · estadísticas del torneo y foto del deportista
-- Normativo: docs/SCOPE-V1.md § estadísticas (reabierto por el usuario). Todo sale de hechos ya
-- registrados —goles, faltas y expulsiones de `match_events`—: no hay tabla de totales que se pueda
-- desincronizar, y anular un evento corrige la estadística sola.
--
-- Decisiones:
--   * Vistas `security_invoker`: la RLS de `match_events` decide qué se cuenta, igual que en vivo.
--   * La foto del deportista sigue el mismo contrato que la del perfil: la fila guarda la **ruta**
--     (`<player_id>/<archivo>`), nunca una URL, y el bucket es público para leerla sin sesión.
--   * Las expulsiones sin minutos (definitivas) suman 0 segundos: son un hecho aparte, y el
--     listado las cuenta en `expulsions`.

alter table public.players
  add column photo_path text;

comment on column public.players.photo_path is
  'Ruta del objeto dentro del bucket `player-photos` (`<player_id>/<archivo>`), nunca una URL.';

alter table public.players
  add constraint players_photo_path_valid check (
    photo_path is null
    or (
      char_length(photo_path) <= 200
      and starts_with(photo_path, id::text || '/')
      and position('..' in photo_path) = 0
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'player-photos',
  'player-photos',
  true,
  2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

create policy player_photos_select_public on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'player-photos');

create policy player_photos_write_staff on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'player-photos'
    and exists (
      select 1 from public.players p
      where p.id::text = (storage.foldername(objects.name))[1]
        and app.can_manage_tournament(p.tournament_id)
    )
  );

create policy player_photos_update_staff on storage.objects
  for update to authenticated
  using (
    bucket_id = 'player-photos'
    and exists (
      select 1 from public.players p
      where p.id::text = (storage.foldername(objects.name))[1]
        and app.can_manage_tournament(p.tournament_id)
    )
  );

create policy player_photos_delete_staff on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'player-photos'
    and exists (
      select 1 from public.players p
      where p.id::text = (storage.foldername(objects.name))[1]
        and app.can_manage_tournament(p.tournament_id)
    )
  );

/** Guarda la ruta de la foto. La ruta la arma el cliente con la carpeta del deportista. */
create or replace function public.set_player_photo(p_player_id uuid, p_path text)
returns public.players
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_player public.players;
  v_tournament uuid;
begin
  select tournament_id into v_tournament from public.players p where p.id = p_player_id;
  if v_tournament is null then
    raise exception 'player_not_found: %', p_player_id using errcode = 'KR040';
  end if;

  if not app.can_manage_tournament(v_tournament) then
    raise exception 'player_not_editable: %', p_player_id using errcode = 'KR041';
  end if;

  update public.players p
     set photo_path = nullif(btrim(coalesce(p_path, '')), '')
   where p.id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.set_player_photo(uuid, text) is
  'Foto del deportista: guarda la ruta dentro del bucket `player-photos`. Errores: KR012, KR040, KR041.';

-- ---------------------------------------------------------------------------
-- Estadísticas
-- ---------------------------------------------------------------------------

drop view if exists public.player_tournament_stats;

create or replace view public.player_tournament_stats
with (security_invoker = true) as
select
  p.id as player_id,
  p.tournament_id,
  p.team_id,
  (select count(*)::int from public.match_events e
    where e.player_id = p.id and e.kind = 'goal' and e.annulled_at is null) as goals,
  (select count(*)::int from public.match_events e
    where e.player_id = p.id and e.kind = 'foul' and e.annulled_at is null) as fouls,
  (select count(*)::int from public.match_events e
    where e.player_id = p.id and e.annulled_at is null
      and (e.is_expulsion or e.kind = 'expulsion')) as expulsions,
  (select coalesce(sum(coalesce(e.expulsion_minutes, 0))::int * 60, 0)
    from public.match_events e
    where e.player_id = p.id and e.annulled_at is null and e.is_expulsion) as expulsion_seconds,
  (select count(*)::int from public.match_events e
    where e.player_id = p.id and e.kind = 'goal' and e.annulled_at is null and e.is_penalty) as penalty_goals
from public.players p;

comment on view public.player_tournament_stats is
  'Goles, faltas, expulsiones y segundos de expulsión por deportista en su torneo. `security_invoker`: la RLS de match_events manda.';

drop view if exists public.team_tournament_stats;

create or replace view public.team_tournament_stats
with (security_invoker = true) as
select
  t.id as team_id,
  t.tournament_id,
  (select count(*)::int from public.match_events e
    join public.matches m on m.id = e.match_id
    where m.tournament_id = t.tournament_id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id = t.id) as goals_for,
  (select count(*)::int from public.match_events e
    join public.matches m on m.id = e.match_id
    where m.tournament_id = t.tournament_id and e.kind = 'goal'
      and e.annulled_at is null and e.team_id <> t.id
      and (m.home_team_id = t.id or m.away_team_id = t.id)) as goals_against,
  (select count(*)::int from public.match_events e
    where e.team_id = t.id and e.kind = 'foul' and e.annulled_at is null) as fouls
from public.teams t;

comment on view public.team_tournament_stats is
  'Goles a favor, en contra (valla) y faltas por equipo en su torneo. `security_invoker`.';

grant select on public.player_tournament_stats to authenticated;
grant select on public.team_tournament_stats to authenticated;
revoke all on function public.set_player_photo(uuid, text) from public, anon;
grant execute on function public.set_player_photo(uuid, text) to authenticated;
