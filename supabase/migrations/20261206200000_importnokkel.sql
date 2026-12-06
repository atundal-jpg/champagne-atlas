-- Kortlivede nøkler for engangsimport av bilder via edge-funksjonen «bildeimport».
-- Bare SHA-256 av nøkkelen lagres; nøkkelen selv finnes aldri i repoet eller databasen.
create schema if not exists intern;
revoke all on schema intern from public, anon, authenticated;
create table if not exists intern.import_nokkel (
  hash text primary key,
  utloper timestamptz not null
);
create or replace function public.sjekk_import_nokkel(h text) returns boolean
  language sql security definer set search_path = '' stable
  as $$ select exists (select 1 from intern.import_nokkel where hash = h and utloper > now()) $$;
revoke all on function public.sjekk_import_nokkel(text) from public, anon, authenticated;
grant execute on function public.sjekk_import_nokkel(text) to service_role;
