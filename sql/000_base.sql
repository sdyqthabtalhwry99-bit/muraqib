-- TESTERA: الأساس لقاعدة جديدة (بدون جداول النسخة التجريبية «فاحص»). بعده: 002 ثم 003
create extension if not exists "pgcrypto";
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(), name text not null, phone text, location text,
  created_at timestamptz not null default now());
alter table public.shops enable row level security;
create table if not exists public.iphone_models (
  product_type text primary key, marketing_name text not null, release_year int, design_capacity_mah int);
alter table public.iphone_models enable row level security;
do $$ begin
  create policy "read models" on public.iphone_models for select using (true);
exception when duplicate_object then null; end $$;
