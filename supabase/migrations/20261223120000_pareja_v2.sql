-- Nuestro Libro v2: the message of the invitation, the two farewell confirmations and the catalog card of a dedicated song.
-- Only new nullable columns on tables that already have RLS enabled and no policies (20261222120000_pareja.sql).
alter table public.couples add column if not exists message VARCHAR(280);
alter table public.couples add column if not exists farewell_inviter_at TIMESTAMP WITHOUT TIME ZONE;
alter table public.couples add column if not exists farewell_partner_at TIMESTAMP WITHOUT TIME ZONE;
alter table public.couple_objects add column if not exists music_provider VARCHAR(12);
alter table public.couple_objects add column if not exists music_id VARCHAR(40);
alter table public.couple_objects add column if not exists artwork_url VARCHAR(600);
alter table public.couple_objects add column if not exists preview_url VARCHAR(600);
alter table public.couple_objects add column if not exists store_url VARCHAR(600);
