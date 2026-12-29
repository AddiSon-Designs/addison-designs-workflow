alter table public.shop_inventory
 add column swatch_url text,
 add column swatch_color1 text,
 add column swatch_color2 text;
comment on column public.shop_inventory.swatch_url is 'S&S catalog color swatch image selected for this inventory color.';
comment on column public.shop_inventory.swatch_color1 is 'S&S primary hex color for image fallback.';
comment on column public.shop_inventory.swatch_color2 is 'S&S secondary hex color for two-tone image fallback.';
notify pgrst, 'reload schema';