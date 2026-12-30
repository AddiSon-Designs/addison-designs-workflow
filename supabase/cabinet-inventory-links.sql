create table public.cabinet_inventory_links (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.organizations(id) on delete cascade,
 cabinet_number smallint not null check (cabinet_number between 1 and 9),
 access_token text not null unique default translate(rtrim(encode(extensions.gen_random_bytes(32),'base64'),'='),'+/','-_') check (access_token ~ '^[A-Za-z0-9_-]{43}$'),
 enabled boolean not null default true,
 created_at timestamptz not null default now(),
 unique (organization_id,cabinet_number)
);
alter table public.cabinet_inventory_links enable row level security;
revoke all on public.cabinet_inventory_links from public,anon,authenticated;
grant select,insert,update on public.cabinet_inventory_links to service_role;
comment on table public.cabinet_inventory_links is 'Cabinet-scoped no-login inventory links. Accessible only by the cabinet-inventory Edge Function.';
notify pgrst, 'reload schema';