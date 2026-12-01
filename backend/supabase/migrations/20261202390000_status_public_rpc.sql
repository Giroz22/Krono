-- Krono · estado del torneo y visibilidad, cada uno por su lado
-- Pedido del usuario: además de borrador y publicado hay terminado y cancelado, y la visibilidad
-- (público o privado) es otra cosa. Antes `is_public` se movía con la publicación; ahora se decide
-- aparte, con un interruptor.
--
-- Decisión: dos RPC chiquitas en vez de una que toque las dos cosas: cambiar el estado no cambia la
-- visibilidad y al revés.

create or replace function public.set_tournament_status(
  p_id uuid,
  p_status public.tournament_status
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tournament public.tournaments;
begin
  if not exists (select 1 from public.tournaments t where t.id = p_id) then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  update public.tournaments t
     set status = p_status,
         published_at = case
           when p_status = 'draft' then null
           when p_status = 'published' then coalesce(t.published_at, now())
           else t.published_at
         end
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

create or replace function public.set_tournament_public(
  p_id uuid,
  p_is_public boolean
)
returns public.tournaments
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tournament public.tournaments;
begin
  if not exists (select 1 from public.tournaments t where t.id = p_id) then
    raise exception 'tournament_not_found: %', p_id using errcode = 'KR007';
  end if;

  if not app.can_manage_tournament(p_id) then
    raise exception 'tournament_not_editable: %', p_id using errcode = 'KR013';
  end if;

  update public.tournaments t
     set is_public = p_is_public
   where t.id = p_id
  returning * into v_tournament;

  return v_tournament;
end;
$$;

comment on function public.set_tournament_status(uuid, public.tournament_status) is
  'Estado del torneo: borrador, publicado, en curso, finalizado o cancelado. Errores: KR007, KR013.';

comment on function public.set_tournament_public(uuid, boolean) is
  'Visibilidad del torneo (público o privado), independiente del estado. Errores: KR007, KR013.';

revoke all on function public.set_tournament_status(uuid, public.tournament_status) from public, anon;
revoke all on function public.set_tournament_public(uuid, boolean) from public, anon;
grant execute on function public.set_tournament_status(uuid, public.tournament_status) to authenticated;
grant execute on function public.set_tournament_public(uuid, boolean) to authenticated;
