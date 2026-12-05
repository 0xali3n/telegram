-- ============================================================
-- PASTE THIS ONCE in Supabase → SQL Editor (project owner)
-- Only what the product needs. Safe to re-run.
-- ============================================================

-- KEEP (already in your project — do not drop):
--   users, operators, payment_settings, web_orders

-- 1) Portal logins (plain username + password for admin + Telegram DM)
create table if not exists public.customer_accounts (
  telegram_id bigint primary key references public.users (telegram_id) on delete cascade,
  username text not null unique,
  password text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on table public.customer_accounts to service_role;

-- 2) Tip store for channel Open-button (fix permission denied)
create table if not exists public.channel_tips (
  chat_id bigint not null,
  message_id bigint not null,
  tip_text text not null default '',
  photo_file_id text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (chat_id, message_id)
);
create index if not exists channel_tips_expires_idx on public.channel_tips (expires_at);
grant select, insert, update, delete on table public.channel_tips to service_role;

-- 3) Master tip/button settings (single row)
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  tip_teaser text not null default '🔐',
  tip_button_prefix text not null default '🔥',
  tip_button_fallback text not null default 'Open',
  tip_ttl_hours integer not null default 48,
  tip_auto_label boolean not null default true,
  feature_ephemeral boolean not null default true,
  feature_ai_rewrite boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
grant select, insert, update, delete on table public.app_settings to service_role;

-- 4) Drop unused / unused-by-product tables if they exist (optional clutter)
drop table if exists public.bot_runtime;
drop table if exists public.channel_profiles;

-- Done. Expected tables:
-- users | operators | payment_settings | web_orders
-- customer_accounts | channel_tips | app_settings
