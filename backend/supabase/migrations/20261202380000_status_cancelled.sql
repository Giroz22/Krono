-- Krono · estado «cancelado»
-- El torneo no solo nace borrador y se publica: también se cancela. `finished` ya existía.
-- Esta migración solo agrega el valor (Postgres no deja usarlo en la misma transacción).

alter type public.tournament_status add value if not exists 'cancelled' after 'finished';
