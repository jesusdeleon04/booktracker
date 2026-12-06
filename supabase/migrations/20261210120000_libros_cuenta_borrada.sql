-- BookTracker · Tertulia: al borrar una cuenta, se retiran sus libros publicados y se borran sus copias
-- congeladas. Las copias enviadas como obsequio se conservan con sus destinatarios.
-- Solo añade una función y un trigger (no toca datos). Re-ejecutable (idempotente).
-- Requiere la migración 20261209120000_libros_tertulia.sql.

create or replace function public.purge_author_books() returns trigger
language plpgsql security definer set search_path = public as $$
begin
	delete from public.published_books where author_id = old.id;
	delete from public.book_copies
	where owner_id = old.id
	  and id not in (select copy_id from public.book_gifts)
	  and id not in (select copy_id from public.published_books);
	return old;
end;
$$;

revoke all on function public.purge_author_books() from public, anon, authenticated;

drop trigger if exists users_purge_author_books on public.users;
create trigger users_purge_author_books before delete on public.users
	for each row execute function public.purge_author_books();
