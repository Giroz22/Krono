-- Krono · formato de torneo «personalizado» y nombre del nodo
-- Alcance: el valor de enum que habilita el cuarto formato y la columna donde se guarda el nombre
-- opcional de un cruce. Las RPCs que lo usan llegan en `20261202570000_custom_fixture.sql`.
--
-- Normativo:
--   * docs/SCOPE-V1.md §11 — «el organizador puede elegir formato personalizado y armar el cuadro a
--     mano: nodos con nombre, cruces entre equipos y rondas según lo que decida el torneo». Ese
--     formato no valida el cuadro contra un algoritmo.
--   * docs/SCOPE-V1.md §3 — formatos de la v1: round robin, eliminación directa y grupos + playoff.
--
-- Por qué esta migración va sola (misma razón que `20261202380000_status_cancelled.sql`): un valor
-- de enum nuevo no se puede **usar** en la misma transacción que lo agrega. El runner envuelve cada
-- archivo en su transacción, así que las funciones que comparan contra `'custom'` viven en la
-- migración siguiente. Acá solo se agregan valores y se crea la columna: nada usa `'custom'`.
--
-- Decisiones:
--   * **Dos enums cambian, no uno.** `tournament_format` distingue el torneo personalizado y
--     `match_phase` distingue sus cruces del resto del fixture. Un partido personalizado es un
--     partido real más, con su fase propia, para que el reloj, la mesa y la tabla no necesiten un
--     camino aparte (docs/SCOPE-V1.md §11).
--   * **El nombre es del nodo, no del torneo**: `title` en el cruce, opcional, de 1 a 60 caracteres
--     ya recortados. Nulo significa «sin nombre» y no «nombre vacío»: la RPC normaliza la cadena.

alter type public.tournament_format add value if not exists 'custom';

alter type public.match_phase add value if not exists 'custom';

alter table public.matches
  add column title text check (title is null or char_length(btrim(title)) between 1 and 60);

comment on column public.matches.title is
  'Nombre opcional del nodo personalizado del mapa («Semifinal», «Repechaje»). Nulo si el cruce no tiene nombre. docs/SCOPE-V1.md §11.';
