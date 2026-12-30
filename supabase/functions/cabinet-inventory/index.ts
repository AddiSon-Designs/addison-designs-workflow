const APP_ORIGIN="https://addison-designs.github.io";
const PAGE_URL=APP_ORIGIN+"/addison-designs-workflow/cabinet.html";
const FIELDS="id,brand,model,color,size,quantity,cabinet_number,cabinet_section,swatch_url,swatch_color1,swatch_color2,updated_at";
const headers={"Access-Control-Allow-Origin":APP_ORIGIN,"Access-Control-Allow-Headers":"authorization,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async request=>{
 if(request.method==="OPTIONS")return new Response("ok",{headers});
 if(request.method!=="POST")return json(405,{error:"Method not allowed."});
 const origin=request.headers.get("Origin");if(origin&&origin!==APP_ORIGIN)return json(403,{error:"Open the cabinet inventory page to continue."});
 const base=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),anon=Deno.env.get("SUPABASE_ANON_KEY");
 if(!base||!service||!anon)return json(503,{error:"Cabinet inventory is not configured."});
 try{
  const raw=await request.text();if(raw.length>8192)return json(413,{error:"Request too large."});
  let body;try{body=JSON.parse(raw)}catch{return json(400,{error:"Invalid request."})}
  if(!body||typeof body!=="object"||Array.isArray(body))return json(400,{error:"Invalid request."});
  const db=async(table,params,options={})=>{
   const url=new URL(base+"/rest/v1/"+table);url.search=new URLSearchParams(params).toString();
   const result=await fetch(url,{...options,headers:{apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json",...(options.headers||{})}});
   if(!result.ok)throw new Error("Inventory service could not complete the request.");
   const text=await result.text();return text?JSON.parse(text):null
  };
  if(body.action==="link"){
   const authorization=request.headers.get("Authorization");if(!authorization?.startsWith("Bearer "))return json(401,{error:"Sign in to create an NFC inventory link."});
   const userResponse=await fetch(base+"/auth/v1/user",{headers:{apikey:anon,Authorization:authorization}});
   if(!userResponse.ok)return json(401,{error:"Sign in again to create the cabinet link."});
   const user=await userResponse.json();
   const profiles=await db("profiles",{user_id:"eq."+user.id,select:"organization_id,role",limit:"1"});
   const profile=profiles[0];if(!profile?.organization_id||profile.role!=="admin")return json(403,{error:"An admin must create cabinet links."});
   const cabinet=body.cabinet;if(!Number.isInteger(cabinet)||cabinet<1||cabinet>9)return json(400,{error:"Choose cabinet 1 through 9."});
   const filter={organization_id:"eq."+profile.organization_id,cabinet_number:"eq."+cabinet,select:"access_token,enabled",limit:"1"};
   let links=await db("cabinet_inventory_links",filter);
   if(!links.length){
    await db("cabinet_inventory_links",{on_conflict:"organization_id,cabinet_number"},{method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},body:JSON.stringify({organization_id:profile.organization_id,cabinet_number:cabinet})});
    links=await db("cabinet_inventory_links",filter)
   }
   if(!links[0]?.enabled)return json(403,{error:"This cabinet link has been disabled."});
   const url=new URL(PAGE_URL);const fragment=new URLSearchParams({key:links[0].access_token});if(["A","B"].includes(body.shelf))fragment.set("shelf",body.shelf);url.hash=fragment.toString();
   return json(200,{url:url.href,cabinet})
  }
  if(!["list","quantity"].includes(body.action))return json(400,{error:"Unsupported cabinet action."});
  if(typeof body.token!=="string"||!(/^[A-Za-z0-9_-]{43}$/).test(body.token))return json(403,{error:"This cabinet link is invalid or has been disabled."});
  const links=await db("cabinet_inventory_links",{access_token:"eq."+body.token,enabled:"eq.true",select:"organization_id,cabinet_number",limit:"1"});
  if(!links.length)return json(403,{error:"This cabinet link is invalid or has been disabled."});
  const link=links[0],scope={organization_id:"eq."+link.organization_id,cabinet_number:"eq."+link.cabinet_number,category:"eq.caps"};
  if(body.action==="list"){
   const items=await db("shop_inventory",{...scope,select:FIELDS,order:"cabinet_section.asc,brand.asc,model.asc,color.asc"});
   return json(200,{cabinet:link.cabinet_number,items})
  }
  if(typeof body.id!=="string"||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).test(body.id))return json(400,{error:"Choose an inventory item."});
  if(!Number.isInteger(body.quantity)||body.quantity<0||body.quantity>2147483647||!Number.isInteger(body.expected_quantity)||body.expected_quantity<0||body.expected_quantity>2147483647)return json(400,{error:"Enter a whole-number quantity, zero or greater."});
  const items=await db("shop_inventory",{...scope,id:"eq."+body.id,quantity:"eq."+body.expected_quantity,select:FIELDS},{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({quantity:body.quantity,updated_at:new Date().toISOString()})});
  if(items.length!==1)return json(409,{error:"This count changed or the item moved. Refresh the cabinet before saving again."});
  return json(200,{item:items[0]})
 }catch(error){console.error("Cabinet inventory request failed");return json(500,{error:"Cabinet inventory could not be updated. Please try again."})}
});
