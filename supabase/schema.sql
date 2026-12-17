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
