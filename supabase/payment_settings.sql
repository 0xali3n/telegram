-- Run once in Supabase → SQL Editor → Run
-- Single-row payment wallet config (edit from admin console — no code deploy)

create table if not exists public.payment_settings (
  id integer primary key default 1 check (id = 1),
  network_label text not null default 'USDT · TRC20',
  trc20_address text not null,
  -- Optional: custom QR image URL. Leave null to auto-generate from trc20_address.
  qr_image_url text,
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on table public.payment_settings to service_role;

-- Seed demo address (replace in Admin Console → Payment wallet)
insert into public.payment_settings (id, network_label, trc20_address, qr_image_url)
values (1, 'USDT · TRC20', 'TXYZindProtectDemoAddressReplaceMe0001', null)
on conflict (id) do nothing;
