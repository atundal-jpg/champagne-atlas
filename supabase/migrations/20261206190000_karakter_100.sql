-- Karakter på drukne flasker går fra 1–5 stjerner til 100-poengskala (50–100).
-- Eksisterende stjerner regnes om grovt: 5→95, 4→90, 3→85, 2→80, 1→75.
alter table public.hendelser drop constraint if exists hendelser_karakter_check;
update public.hendelser set karakter = 70 + 5 * karakter where karakter between 1 and 5;
alter table public.hendelser add constraint hendelser_karakter_check check (karakter between 50 and 100);
comment on column public.hendelser.karakter is 'Poeng 50–100';
