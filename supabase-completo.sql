-- Execute no SQL Editor do Supabase para ativar todos os novos campos e proteções de segurança

-- 1) Travar valores permitidos em profiles.role (impede que alguém crie role='owner' pelo cadastro público)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'owner_company',
  created_at timestamptz default now()
);

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('owner', 'owner_company', 'client'));

alter table public.profiles enable row level security;

drop policy if exists "profiles_self_select" on public.profiles;
create policy "profiles_self_select" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_self_upsert" on public.profiles;
create policy "profiles_self_upsert" on public.profiles
  for insert with check (auth.uid() = id and role in ('owner_company', 'client'));

-- 2) Horários de funcionamento em companies
alter table public.companies add column if not exists open_time text default '08:00';
alter table public.companies add column if not exists close_time text default '19:00';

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

-- 3) Novos campos em bookings (telefone, profissional e vínculo opcional com cliente logado)
alter table public.bookings add column if not exists client_phone text;
alter table public.bookings add column if not exists professional_name text;
alter table public.bookings add column if not exists client_user_id uuid references auth.users(id) on delete set null;
