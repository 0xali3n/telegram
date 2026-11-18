-- Run after schema / migrate. Only ONE table now.

grant usage on schema public to service_role, authenticated, anon;
grant select, insert, update, delete on table public.users to service_role;
grant select, insert, update, delete on table public.users to authenticated;
grant select, insert, update, delete on table public.operators to service_role;
grant usage, select on all sequences in schema public to service_role;
