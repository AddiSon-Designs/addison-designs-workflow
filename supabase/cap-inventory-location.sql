alter table public.shop_inventory
  add column cabinet_number smallint,
  add column cabinet_section text,
  add constraint shop_inventory_cabinet_location_check check (
    (cabinet_number is null and cabinet_section is null)
    or (
      cabinet_number is not null and cabinet_number between 1 and 9
      and cabinet_section is not null and cabinet_section in ('A','B')
    )
  );
comment on column public.shop_inventory.cabinet_number is 'Physical cap storage cabinet, 1 through 9; null until assigned.';
comment on column public.shop_inventory.cabinet_section is 'Physical cap storage section, A or B; null until assigned.';
notify pgrst, 'reload schema';