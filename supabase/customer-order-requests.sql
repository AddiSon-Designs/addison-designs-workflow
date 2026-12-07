-- Customer-submitted order requests. Public customers may submit a request,
-- but only signed-in shop staff can read or update those requests.
create table if not exists public.customer_order_requests (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(btrim(business_name)) between 1 and 200),
  contact_name text not null check (char_length(btrim(contact_name)) between 1 and 160),
  contact_email text not null check (char_length(btrim(contact_email)) between 3 and 254),
  phone text not null check (char_length(btrim(phone)) between 3 and 60),
  invoice_email text not null default '' check (char_length(invoice_email) <= 254),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 30),
  notes text not null default '' check (char_length(notes) <= 3000),
  status text not null default 'new' check (status in ('new','accepted','declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.customer_order_requests
  add column if not exists requested_due_date date,
  add column if not exists color_preferences jsonb not null default '{}'::jsonb,
  add column if not exists artwork_files jsonb not null default '[]'::jsonb;
alter table public.customer_order_requests drop constraint if exists customer_order_requests_artwork_files_check;
alter table public.customer_order_requests add constraint customer_order_requests_artwork_files_check
  check (jsonb_typeof(artwork_files) = 'array' and jsonb_array_length(artwork_files) <= 3 and pg_column_size(artwork_files) <= 4000000);
alter table public.customer_order_requests drop constraint if exists customer_order_requests_color_preferences_check;
alter table public.customer_order_requests add constraint customer_order_requests_color_preferences_check
  check (jsonb_typeof(color_preferences) = 'object' and pg_column_size(color_preferences) <= 3000);
alter table public.customer_order_requests enable row level security;
revoke all on public.customer_order_requests from anon, authenticated;
grant insert (business_name, contact_name, contact_email, phone, invoice_email, items, notes, requested_due_date, color_preferences, artwork_files)
  on public.customer_order_requests to anon;
grant select, update on public.customer_order_requests to authenticated;
drop policy if exists "Public customers can submit order requests" on public.customer_order_requests;
create policy "Public customers can submit order requests"
on public.customer_order_requests for insert to anon
with check (
  status = 'new'
  and char_length(btrim(business_name)) between 1 and 200
  and char_length(btrim(contact_name)) between 1 and 160
  and char_length(btrim(contact_email)) between 3 and 254
  and char_length(btrim(phone)) between 3 and 60
  and jsonb_typeof(items) = 'array'
  and jsonb_array_length(items) between 1 and 30
  and (requested_due_date is null or requested_due_date >= current_date)
  and jsonb_typeof(color_preferences) = 'object'
  and pg_column_size(color_preferences) <= 3000
  and jsonb_typeof(artwork_files) = 'array'
  and jsonb_array_length(artwork_files) <= 3
  and pg_column_size(artwork_files) <= 4000000
);
drop policy if exists "Shop staff can read order requests" on public.customer_order_requests;
create policy "Shop staff can read order requests"
on public.customer_order_requests for select to authenticated
using (exists (select 1 from public.profiles p where p.user_id = (select auth.uid())));
drop policy if exists "Shop staff can update order requests" on public.customer_order_requests;
create policy "Shop staff can update order requests"
on public.customer_order_requests for update to authenticated
using (exists (select 1 from public.profiles p where p.user_id = (select auth.uid())))
with check (exists (select 1 from public.profiles p where p.user_id = (select auth.uid())));
create index if not exists customer_order_requests_status_created_idx
  on public.customer_order_requests (status, created_at desc);
create or replace function public.touch_customer_order_request()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin new.updated_at = now(); return new; end;
$$;
drop trigger if exists customer_order_requests_touch_updated_at on public.customer_order_requests;
create trigger customer_order_requests_touch_updated_at
before update on public.customer_order_requests
for each row execute function public.touch_customer_order_request();
