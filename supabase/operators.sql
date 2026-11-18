-- Admin operators (plain password for quick setup — harden later)
-- Run once in Supabase → SQL Editor

create table if not exists operators (
  id bigserial primary key,
  username text not null unique,
  password text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- If you created an older password_hash column, switch to plain password:
alter table public.operators add column if not exists password text;
-- alter table public.operators drop column if exists password_hash;

grant select, insert, update, delete on table public.operators to service_role;
grant usage, select on sequence public.operators_id_seq to service_role;
