-- Krono · apodo del deportista en el torneo
--
-- Pedido del usuario (5/12): que el perfil del torneo pueda tener un apodo, editable por la
-- persona vinculada. El apodo de la cuenta (`profiles.display_name`) sigue siendo el nombre
-- público de la persona; este es el apodo con el que juega **ese** torneo y no reemplaza el
-- nombre del plantel (que es el que usa la mesa y el acta).
--
-- Normativo:
--   * docs/SCOPE-V1.md §10 — el deportista vinculado edita su propia fila; el organizador conserva
--     el control del torneo. Un torneo `finished` no se edita.
--   * docs/rules-cmas.md §2 — el nombre del plantel y el gorro identifican al jugador; el apodo es
--     una etiqueta social, no cambia ninguna regla del juego.
--
-- Decisiones:
--   * **Una columna, no dos**: `players.nickname` (1..30) es opcional y vive en la fila del
--     torneo. `profiles.display_name` no se toca: es el nombre visible de la cuenta.
--   * **Quién lo edita**: la persona vinculada (`players.user_id = auth.uid()`) o quien administra
--     el torneo. El capitán, el vice y el delegado no editan el apodo de otra persona: su
--     autoservicio es el gorro y las fotos, no la identidad.
--   * Vacío borra el apodo (`NULL`): se puede dejar de usar sin dejar una cadena en blanco.
--
-- Código nuevo (rango libre 099):
--   KR099  nickname_invalid — el apodo no mide entre 1 y 30 caracteres

-- ---------------------------------------------------------------------------
-- 1. La columna
-- ---------------------------------------------------------------------------

alter table public.players
  add column nickname text check (nickname is null or char_length(btrim(nickname)) between 1 and 30);

comment on column public.players.nickname is
  'Apodo del deportista en este torneo (opcional, 1..30). No reemplaza first_name/last_name: el acta y la mesa siguen usando el nombre del plantel. docs/SCOPE-V1.md §10.';

-- ---------------------------------------------------------------------------
-- 2. La escritura: la persona vinculada o quien administra el torneo
-- ---------------------------------------------------------------------------

create or replace function public.set_player_nickname(p_player_id uuid, p_nickname text)
returns public.players
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_player public.players;
  v_nickname text := nullif(btrim(coalesce(p_nickname, '')), '');
begin
  if v_actor is null then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  select * into v_player from public.players p where p.id = p_player_id;
  if not found then
    raise exception 'player_not_found: %', p_player_id using errcode = 'KR066';
  end if;

  -- La identidad la escribe su dueño o el torneo; no el capitán por el resto del plantel.
  -- `is not distinct from` compara sin el agujero de NULL: una fila sin cuenta no se vuelve
  -- editable por nadie solo porque `user_id = v_actor` dé NULL.
  if not (
    v_player.user_id is not distinct from v_actor
    or app.can_manage_tournament(v_player.tournament_id)
  ) then
    raise exception 'player_not_editable: %', p_player_id using errcode = 'KR041';
  end if;

  if not app.tournament_open(v_player.tournament_id) then
    raise exception 'tournament_closed: %', v_player.tournament_id using errcode = 'KR098';
  end if;

  if v_nickname is not null and char_length(v_nickname) > 30 then
    raise exception 'nickname_invalid' using errcode = 'KR099';
  end if;

  update public.players p
     set nickname = v_nickname
   where p.id = p_player_id
  returning * into v_player;

  return v_player;
end;
$$;

comment on function public.set_player_nickname(uuid, text) is
  'Cambia el apodo del deportista en el torneo; vacío lo borra. Lo edita la persona vinculada o quien administra el torneo. Errores: KR012, KR041, KR066, KR098, KR099. docs/SCOPE-V1.md §10.';

revoke all on function public.set_player_nickname(uuid, text) from public, anon;
grant execute on function public.set_player_nickname(uuid, text) to authenticated;
