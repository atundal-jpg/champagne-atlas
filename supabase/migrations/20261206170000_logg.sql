-- Champagne-atlas: produsenter, cuvéer, viner, hendelser og bilder.
-- Alle rader eies av en bruker (eier = auth.uid()) og er bare synlige for eieren (RLS).
-- Landsbyer lagres som historisk INSEE-kode (samme nøkkel som village_insee i kartfila
-- og data/kommuner.json). Lieu-dit = landsby_insee + navn.

-- ---------- Felles ----------
create or replace function public.sett_endret() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.endret := now();
  return new;
end $$;

-- ---------- Produsenter ----------
create table public.produsenter (
  id uuid primary key default gen_random_uuid(),
  eier uuid not null default auth.uid() references auth.users (id) on delete cascade,
  gammel_id text,                                  -- id fra den gamle appen («Champagne-kartet»)
  navn text not null check (length(trim(navn)) > 0),
  landsby_insee text,                              -- hjemlandsby
  landsbyer_insee text[] not null default '{}',    -- landsbyer med vinmarker
  etablert text,
  areal text,
  dyrking text,
  om text,
  kilder jsonb not null default '[]',
  vis_i_kartet boolean not null default true,
  opprettet timestamptz not null default now(),
  endret timestamptz not null default now(),
  unique (eier, gammel_id)
);

-- ---------- Cuvéer ----------
create table public.cuveer (
  id uuid primary key default gen_random_uuid(),
  eier uuid not null default auth.uid() references auth.users (id) on delete cascade,
  produsent_id uuid not null references public.produsenter (id) on delete cascade,
  navn text not null check (length(trim(navn)) > 0),
  stil text,
  druer text,
  landsby_insee text,
  lieu_dit text,
  dosage text,
  notater text,
  opprettet timestamptz not null default now(),
  endret timestamptz not null default now()
);

-- ---------- Viner (en vin = produsent + cuvée + årgang) ----------
create table public.viner (
  id uuid primary key default gen_random_uuid(),
  eier uuid not null default auth.uid() references auth.users (id) on delete cascade,
  gammel_id text,
  produsent_id uuid references public.produsenter (id) on delete set null,
  produsent text not null check (length(trim(produsent)) > 0),   -- navnet slik det står på etiketten
  cuvee_id uuid references public.cuveer (id) on delete set null,
  cuvee text,
  aargang text,                                    -- «2019» eller «NV»
  basisaar text,
  landsby_insee text,
  lieu_dit text,
  stil text,
  druer text,
  dosage numeric(4, 1) check (dosage >= 0),        -- g/l
  dosagekategori text,
  degorgert text,
  vinifisering text,
  reservevin text,
  notater text,
  kjeller integer not null default 0 check (kjeller >= 0),   -- flasker i kjelleren nå
  opprettet timestamptz not null default now(),
  endret timestamptz not null default now(),
  unique (eier, gammel_id)
);

-- ---------- Hendelser: kjøpt eller drukket ----------
create table public.hendelser (
  id uuid primary key default gen_random_uuid(),
  eier uuid not null default auth.uid() references auth.users (id) on delete cascade,
  gammel_id text,
  vin_id uuid not null references public.viner (id) on delete cascade,
  type text not null check (type in ('kjopt', 'drukket')),
  dato date,
  antall integer not null default 1 check (antall > 0),
  pris numeric(10, 2) check (pris >= 0),
  valuta text not null default 'NOK',
  sted text,                                       -- butikk, restaurant, hjemme …
  kilde text check (kilde in ('kjeller', 'ute', 'annet')),   -- for drukket: fra egen kjeller eller ute
  personer text,                                   -- hvem du delte med
  karakter smallint check (karakter between 1 and 5),
  notater text,
  opprettet timestamptz not null default now(),
  endret timestamptz not null default now(),
  unique (eier, gammel_id)
);

-- Kjellerantallet følger hendelsene: kjøpt legger til, drukket fra kjelleren trekker fra.
create or replace function public.oppdater_kjeller() returns trigger
language plpgsql set search_path = '' as $$
declare
  d integer;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    d := case when old.type = 'kjopt' then -old.antall
              when old.type = 'drukket' and old.kilde = 'kjeller' then old.antall else 0 end;
    update public.viner set kjeller = greatest(0, kjeller + d) where id = old.vin_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    d := case when new.type = 'kjopt' then new.antall
              when new.type = 'drukket' and new.kilde = 'kjeller' then -new.antall else 0 end;
    update public.viner set kjeller = greatest(0, kjeller + d) where id = new.vin_id;
  end if;
  return null;
end $$;

-- ---------- Bilder (filene ligger i Storage-bøtta «bilder» under <eier>/…) ----------
create table public.bilder (
  id uuid primary key default gen_random_uuid(),
  eier uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sti text not null unique,                        -- sti i bøtta «bilder», starter med eier-id
  vin_id uuid references public.viner (id) on delete cascade,
  hendelse_id uuid references public.hendelser (id) on delete cascade,
  type text not null default 'etikett' check (type in ('etikett', 'flaske', 'glass', 'annet')),
  opprettet timestamptz not null default now(),
  check (split_part(sti, '/', 1) = eier::text)
);

-- ---------- Indekser ----------
create index on public.produsenter (eier);
create index on public.cuveer (produsent_id);
create index on public.cuveer (eier);
create index on public.viner (eier);
create index on public.viner (produsent_id);
create index on public.viner (cuvee_id);
create index on public.viner (landsby_insee);
create index on public.hendelser (vin_id);
create index on public.hendelser (eier, dato desc);
create index on public.bilder (vin_id);
create index on public.bilder (hendelse_id);
create index on public.bilder (eier);

-- ---------- Triggere ----------
create trigger endret before update on public.produsenter for each row execute function public.sett_endret();
create trigger endret before update on public.cuveer for each row execute function public.sett_endret();
create trigger endret before update on public.viner for each row execute function public.sett_endret();
create trigger endret before update on public.hendelser for each row execute function public.sett_endret();
create trigger kjeller after insert or update or delete on public.hendelser
  for each row execute function public.oppdater_kjeller();

-- ---------- Tilgang: bare innloggede, bare egne rader ----------
do $$
declare t text;
begin
  foreach t in array array['produsenter', 'cuveer', 'viner', 'hendelser', 'bilder'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy "egne rader" on public.%I for all to authenticated
                     using (eier = (select auth.uid())) with check (eier = (select auth.uid()))$p$, t);
  end loop;
end $$;

revoke execute on function public.sett_endret() from public, anon, authenticated;
revoke execute on function public.oppdater_kjeller() from public, anon, authenticated;

-- ---------- Storage: privat bøtte for bilder ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bilder', 'bilder', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;

create policy "bilder: les egne" on storage.objects for select to authenticated
  using (bucket_id = 'bilder' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "bilder: last opp egne" on storage.objects for insert to authenticated
  with check (bucket_id = 'bilder' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "bilder: endre egne" on storage.objects for update to authenticated
  using (bucket_id = 'bilder' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "bilder: slett egne" on storage.objects for delete to authenticated
  using (bucket_id = 'bilder' and (storage.foldername(name))[1] = (select auth.uid())::text);
