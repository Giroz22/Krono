-- Krono · identidad del deportista: documento y correo, en una tabla privada
-- Al cargar el listado de un torneo llegan datos que **no pueden ser públicos**: número de
-- documento de identidad y correo electrónico, de personas adultas y de menores (Sub 19). `players`
-- y `profiles` los lee cualquiera cuando el torneo es público y publicado, así que ahí no van.
--
-- Decisión: tabla aparte, `public.player_identity`, con RLS que la abre solo a quien administra el
-- torneo y a la propia persona. El documento y el correo son datos de la **inscripción** (fila del
-- plantel en ese torneo); el correo de la cuenta vive en `auth.users` y no se duplica como fuente
-- de verdad, acá queda como el dato declarado al inscribirse.
--
-- Por qué no una columna en `players`: RLS es por fila, no por columna. Una columna nueva en
-- `players` sería legible por cualquiera que vea el plantel (docs/SCOPE-V1.md §2 y §6).
--
-- Sin políticas de escritura: la carga la hace la organización con la clave de servicio
-- (`scripts/import-tournament-roster.mjs`). Cuando exista una pantalla para editar documentos,
-- entra por RPC con su validación, no por un `update` suelto.

create table public.player_identity (
  player_id uuid primary key references public.players (id) on delete cascade,
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  document_id text not null check (char_length(btrim(document_id)) between 5 and 20),
  email text not null check (char_length(btrim(email)) between 5 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Un documento identifica a una persona: no puede estar dos veces en el mismo torneo.
  constraint player_identity_document_unique unique (tournament_id, document_id)
);

comment on table public.player_identity is
  'Documento de identidad y correo declarados al inscribir a un deportista. Privada: solo quien administra el torneo y la propia persona. No se expone en la consulta pública (docs/SCOPE-V1.md §6).';

comment on column public.player_identity.document_id is
  'Número de documento de identidad tal como lo declaró la persona. Se usa, entre otras cosas, como contraseña inicial de la cuenta.';

create trigger player_identity_set_updated_at
  before update on public.player_identity
  for each row execute function app.set_updated_at();

create index player_identity_tournament_idx on public.player_identity (tournament_id);

alter table public.player_identity enable row level security;

-- La ve la organización del torneo y la persona dueña de la fila. Nadie más: ni el público, ni el
-- delegado de otro equipo, ni el staff que no administra.
create policy player_identity_select on public.player_identity
  for select to authenticated
  using (
    app.can_manage_tournament(tournament_id)
    or exists (
      select 1 from public.players p
      where p.id = player_identity.player_id and p.user_id = auth.uid()
    )
  );

revoke all on public.player_identity from anon, authenticated;
grant select on public.player_identity to authenticated;

-- `app.can_manage_tournament` incluye al dueño, al staff `admin` y a la administración de
-- plataforma: es el mismo límite que ya protege la edición del torneo (docs/ARCHITECTURE.md).
