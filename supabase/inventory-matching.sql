create or replace function public.shop_inventory_key(p_category text,p_brand text,p_model text,p_color text,p_size text)
returns jsonb language sql immutable set search_path to public,pg_temp as $function$
with normalized as (
 select lower(regexp_replace(btrim(coalesce(p_brand,'')),'[[:space:]]+',' ','g')) brand,
 lower(regexp_replace(btrim(coalesce(p_model,'')),'[[:space:]]+',' ','g')) model,
 regexp_replace(lower(regexp_replace(btrim(coalesce(p_color,'')),'[[:space:]]+',' ','g')),'[[:space:]]*/[[:space:]]*','/','g') color,
 lower(regexp_replace(btrim(coalesce(p_size,'')),'[[:space:]-]','','g')) size
)
select jsonb_build_array(p_category,brand,model,color,
 case
 when p_category='caps' and brand='richardson' and model='112' and size in ('osfm','osfa','os','onesize','adjustable','mdlg','m/l','ml') then 'm/l'
 when size='xxl' then '2xl'
 when size='xxxl' then '3xl'
 when size='xxxxl' then '4xl'
 when size='onesize' then 'os'
 else size end)
from normalized;
$function$;
comment on function public.shop_inventory_key(text,text,text,text,text) is 'Inventory identity ignores slash spacing. Richardson 112 standard adult OSFM/MD-LG/M-L labels match; youth and XL remain distinct. S&S: https://en-pr.ssactivewear.com/p/richardson/112/royal-richardson_112';
notify pgrst, 'reload schema';