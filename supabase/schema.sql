-- Run this once in Supabase Dashboard > SQL Editor for the project used by FiCO.
create table if not exists public.vault_configs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  curve_name text not null default 'secp256k1',
  w_width integer not null default 4,
  d_rows integer not null default 64,
  updated_at timestamptz not null default now()
);

alter table public.vault_configs enable row level security;

drop policy if exists "Users can read their own vault config" on public.vault_configs;
create policy "Users can read their own vault config"
  on public.vault_configs for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own vault config" on public.vault_configs;
create policy "Users can create their own vault config"
  on public.vault_configs for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own vault config" on public.vault_configs;
create policy "Users can update their own vault config"
  on public.vault_configs for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Private helper for the server-side sign-in diagnostic. Only the backend's
-- service-role client may execute this function; never grant it to anon users.
create or replace function public.is_registered_email(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as u
    where pg_catalog.lower(u.email) = pg_catalog.lower(p_email)
  );
$$;

revoke all on function public.is_registered_email(text) from public;
revoke all on function public.is_registered_email(text) from anon, authenticated;
grant execute on function public.is_registered_email(text) to service_role;
