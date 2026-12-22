-- Todo app: Supabase setup. Paste all of this into the Supabase SQL Editor and click Run.
-- Safe to run more than once.
--
-- The server stores only ciphertext. Row Level Security ensures each signed-in user can
-- reach only their own rows, and the anon key alone can read nothing.

-- ---------- vaults: your data key, wrapped by your passphrase / recovery key ----------
create table if not exists public.vaults (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.vaults enable row level security;

drop policy if exists "own vault" on public.vaults;
create policy "own vault" on public.vaults
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------- records: encrypted lists, tasks and attachment metadata ----------
create table if not exists public.records (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  updated_at bigint not null,          -- client timestamp (ms), used for last-writer-wins
  deleted boolean not null default false,
  data text not null,                  -- base64(iv || AES-GCM ciphertext)
  modified_at timestamptz not null default clock_timestamp()  -- server time, used as the sync cursor
);

create index if not exists records_user_modified on public.records (user_id, modified_at);

alter table public.records enable row level security;

drop policy if exists "own records" on public.records;
create policy "own records" on public.records
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Ignore writes that are older than what is stored, keep ownership fixed, stamp server time.
create or replace function public.records_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.updated_at < old.updated_at then
      return null;
    end if;
    new.user_id := old.user_id;
  end if;
  new.modified_at := clock_timestamp();
  return new;
end;
$$;

drop trigger if exists records_before_write on public.records;
create trigger records_before_write
  before insert or update on public.records
  for each row execute function public.records_before_write();

-- ---------- table privileges ----------
-- Newer Supabase projects don't automatically give the API roles access to new tables, so grant
-- it explicitly. Only signed-in users ("authenticated") get access, limited to what the app does:
-- it reads, inserts and updates (deletes are soft "tombstones"). Row Level Security above still
-- limits every user to their own rows. The anonymous role gets no table access at all.
grant usage on schema public to authenticated;
grant select, insert, update on public.vaults to authenticated;
grant select, insert, update on public.records to authenticated;

-- ---------- keep-alive ----------
-- A tiny function for the GitHub keep-alive job to call anonymously. It touches no data.
create or replace function public.ping()
returns integer
language sql
stable
set search_path = ''
as $$ select 1 $$;

revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;

-- ---------- storage: encrypted file bytes, in a private bucket, one folder per user ----------
insert into storage.buckets (id, name, public)
values ('attachments', 'attachments', false)
on conflict (id) do nothing;

drop policy if exists "own attachments select" on storage.objects;
create policy "own attachments select" on storage.objects
  for select to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own attachments insert" on storage.objects;
create policy "own attachments insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own attachments update" on storage.objects;
create policy "own attachments update" on storage.objects
  for update to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "own attachments delete" on storage.objects;
create policy "own attachments delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);
