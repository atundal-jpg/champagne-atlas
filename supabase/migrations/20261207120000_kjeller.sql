-- Kjelleren: flaskeutsnitt i bildene og fakta om champagnene med kilder.

-- Utsnittet av flasken i et bilde, som andel av bredde og høyde: [x0, y0, x1, y1].
-- Reolen viser bare dette utsnittet; uten utsnitt vises hele bildet.
alter table public.bilder add column utsnitt real[]
  check (utsnitt is null or (array_length(utsnitt, 1) = 4 and 0 <= all (utsnitt) and 1 >= all (utsnitt)
         and utsnitt[1] < utsnitt[3] and utsnitt[2] < utsnitt[4]));

-- Fakta om en produsent, cuvée eller vin. Hver linje har kilde, og bare godkjente vises i appen.
create table public.fakta (
  id uuid primary key default gen_random_uuid(),
  eier uuid not null default auth.uid() references auth.users (id) on delete cascade,
  produsent_id uuid references public.produsenter (id) on delete cascade,
  cuvee_id uuid references public.cuveer (id) on delete cascade,
  vin_id uuid references public.viner (id) on delete cascade,
  tekst text not null check (length(tekst) between 1 and 2000),
  kilde text not null check (length(kilde) between 1 and 200),   -- f.eks. «Produsentens nettside», «Moestue»
  url text check (url is null or url ~ '^https?://'),
  godkjent boolean not null default false,
  rekkefolge int not null default 0,
  opprettet timestamptz not null default now(),
  check (num_nonnulls(produsent_id, cuvee_id, vin_id) >= 1)
);
create index on public.fakta (eier);
create index on public.fakta (produsent_id);
create index on public.fakta (cuvee_id);
create index on public.fakta (vin_id);
alter table public.fakta enable row level security;
grant select, insert, update, delete on public.fakta to authenticated;
create policy "egne rader" on public.fakta for all to authenticated
  using (eier = (select auth.uid())) with check (eier = (select auth.uid()));
