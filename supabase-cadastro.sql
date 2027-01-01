-- Execute no SQL Editor do Supabase para permitir cadastro de empresa pelo próprio usuário autenticado
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'owner_company',
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_self_select" on public.profiles;
create policy "profiles_self_select" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_self_upsert" on public.profiles;
create policy "profiles_self_upsert" on public.profiles
  for insert with check (auth.uid() = id);

alter table public.companies enable row level security;

drop policy if exists "companies_owner_insert" on public.companies;
create policy "companies_owner_insert" on public.companies
  for insert with check (auth.uid() = owner_id);

drop policy if exists "companies_owner_select" on public.companies;
create policy "companies_owner_select" on public.companies
  for select using (auth.uid() = owner_id or status = 'Ativa');

drop policy if exists "companies_owner_update" on public.companies;
create policy "companies_owner_update" on public.companies
  for update using (auth.uid() = owner_id);
