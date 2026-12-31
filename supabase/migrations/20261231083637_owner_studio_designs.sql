create table public.studio_designs (
 id uuid primary key default gen_random_uuid(),
 slug text not null check (slug ~ '^[a-z][a-z0-9-]{2,47}$'),
 package jsonb not null check (jsonb_typeof(package)='object' and octet_length(package::text)<=65536),
 created_by uuid not null,
 created_at timestamptz not null default now(),
 listed boolean not null default false
);
alter table public.studio_designs enable row level security;
revoke all on public.studio_designs from public,anon,authenticated,service_role;
grant select,insert,update(listed) on public.studio_designs to service_role;
create unique index studio_one_listing on public.studio_designs(slug) where listed;
