-- Krono · mover un equipo de un cruce a otro (arrastre manual del organizador)
-- Alcance: una sola RPC atómica que intercambia dos lados de dos cruces del mismo torneo.
--
-- Normativo:
--   * docs/SCOPE-V1.md §3 (Fixture) — el organizador decide qué equipo se enfrenta con quién; el
--     canva es de solo lectura para jugadores y externos.
--   * docs/ARCHITECTURE.md § Autorización — mueve solo quien administra el torneo; la RLS de
--     `matches` no tiene escritura, así que esta RPC es la única puerta.
--
-- Decisiones:
--   * **Intercambio, no asignación libre**: mover un equipo a una casilla ocupada intercambia los
--     dos, de modo que ningún equipo se pierde del cuadro por un arrastre mal soltado.
--   * **Un solo movimiento es atómico**: las dos filas se actualizan en la misma transacción; no
--     existe el estado intermedio con el equipo duplicado.
--   * **Lo derivado no se arrastra**: un lado que sale de otro partido o que es una siembra
--     (`1º Grupo A`) no se puede mover a mano; se resuelve con resultados, no con el mouse.
--   * **Un partido jugado no se toca**: si hay marcador, el cruce queda bloqueado.
--
-- Códigos de error (rango 050–059):
--   KR012  not_authenticated          — no hay sesión, o el actor no tiene perfil
--   KR013  tournament_not_editable    — hay sesión, pero no administra este torneo
--   KR050  match_not_found            — alguno de los dos cruces no existe
--   KR051  match_locked               — alguno ya tiene resultado
--   KR053  same_team                  — el intercambio dejaría un equipo contra sí mismo
--   KR054  matches_different_tournament — los cruces son de torneos distintos
--   KR055  slot_invalid               — el lado pedido no es home ni away
--   KR056  slot_derived               — el lado sale de otro partido o de una siembra

create or replace function public.swap_match_teams(
  p_from_match uuid,
  p_from_side text,
  p_to_match uuid,
  p_to_side text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_from public.matches;
  v_to public.matches;
  v_from_team uuid;
  v_to_team uuid;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id = v_actor) then
    raise exception 'not_authenticated' using errcode = 'KR012';
  end if;

  if p_from_side not in ('home', 'away') or p_to_side not in ('home', 'away') then
    raise exception 'slot_invalid' using errcode = 'KR055';
  end if;

  select * into v_from from public.matches m where m.id = p_from_match for update;
  if not found then
    raise exception 'match_not_found: %', p_from_match using errcode = 'KR050';
  end if;

  select * into v_to from public.matches m where m.id = p_to_match for update;
  if not found then
    raise exception 'match_not_found: %', p_to_match using errcode = 'KR050';
  end if;

  if v_from.tournament_id <> v_to.tournament_id then
    raise exception 'matches_different_tournament' using errcode = 'KR054';
  end if;

  if not app.can_manage_tournament(v_from.tournament_id) then
    raise exception 'tournament_not_editable: %', v_from.tournament_id using errcode = 'KR013';
  end if;

  if v_from.home_score is not null or v_from.away_score is not null
     or v_to.home_score is not null or v_to.away_score is not null then
    raise exception 'match_locked' using errcode = 'KR051';
  end if;

  if p_from_side = 'home' then
    v_from_team := v_from.home_team_id;
    if v_from.home_team_id is null then
      raise exception 'slot_derived' using errcode = 'KR056';
    end if;
  else
    v_from_team := v_from.away_team_id;
    if v_from.away_team_id is null then
      raise exception 'slot_derived' using errcode = 'KR056';
    end if;
  end if;

  if p_to_side = 'home' then
    v_to_team := v_to.home_team_id;
    if v_to.home_team_id is null then
      raise exception 'slot_derived' using errcode = 'KR056';
    end if;
  else
    v_to_team := v_to.away_team_id;
    if v_to.away_team_id is null then
      raise exception 'slot_derived' using errcode = 'KR056';
    end if;
  end if;

  -- Un equipo no puede quedar enfrentado consigo mismo.
  if (p_from_side = 'home' and v_to.away_team_id = v_from_team)
     or (p_from_side = 'away' and v_to.home_team_id = v_from_team)
     or (p_to_side = 'home' and v_from.away_team_id = v_to_team)
     or (p_to_side = 'away' and v_from.home_team_id = v_to_team) then
    raise exception 'same_team' using errcode = 'KR053';
  end if;

  update public.matches
     set home_team_id = case when p_from_side = 'home' then v_to_team else home_team_id end,
         away_team_id = case when p_from_side = 'away' then v_to_team else away_team_id end
   where id = p_from_match;

  update public.matches
     set home_team_id = case when p_to_side = 'home' then v_from_team else home_team_id end,
         away_team_id = case when p_to_side = 'away' then v_from_team else away_team_id end
   where id = p_to_match;
end;
$$;

comment on function public.swap_match_teams(uuid, text, uuid, text) is
  'Intercambia un equipo entre dos lados de cruces del mismo torneo. Atómico: las dos filas se actualizan juntas. Solo quien administra el torneo, solo cruces sin resultado y solo lados con equipo explícito. Errores: KR012, KR013, KR050, KR051, KR053, KR054, KR055, KR056. docs/SCOPE-V1.md §3.';

revoke all on function public.swap_match_teams(uuid, text, uuid, text) from public, anon;
grant execute on function public.swap_match_teams(uuid, text, uuid, text) to authenticated;
