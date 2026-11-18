-- Admin operators (username/password for Next.js console)
-- Separate from customers in public.users
-- Run once in Supabase → SQL Editor

create table if not exists operators (
  id bigserial primary key,
  username text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on table public.operators to service_role;
grant usage, select on sequence public.operators_id_seq to service_role;
