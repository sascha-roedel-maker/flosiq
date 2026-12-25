// FLORESQ admin API. The service key is only used inside this server process.
const base = Deno.env.get("SUPABASE_URL")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const publicKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const headers = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
class Failure extends Error { constructor(public status:number,message:string){super(message);} }
function reply(status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers});}
async function call(path:string, options:{method?:string;body?:unknown;prefer?:string;token?:string}={}){
 const h:Record<string,string>={apikey:options.token?publicKey:service,Authorization:"Bearer "+(options.token||service),"Content-Type":"application/json"};
 if(options.prefer)h.Prefer=options.prefer;
 const r=await fetch(base+path,{method:options.method||"GET",headers:h,body:options.body===undefined?undefined:JSON.stringify(options.body)});
 if(!r.ok)throw new Failure(r.status,"Server-Anfrage fehlgeschlagen.");
 const raw=await r.text();return raw?JSON.parse(raw):null;
}
const path=(table:string,params:Record<string,string>)=>"/rest/v1/"+table+"?"+new URLSearchParams(params);
const key=(v:unknown)=>{if(typeof v!=="string"||! /^(?!-)[a-z0-9][a-z0-9-]{0,62}$/.test(v))throw new Failure(400,"Ungültige Betriebsnummer (a–z, 0–9, Bindestrich).");return v;};
const uuid=(v:unknown)=>{if(typeof v!=="string"||! /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v))throw new Failure(400,"Ungültiges Konto.");return v;};
const role=(v:unknown)=>{if(v!=="operator"&&v!=="viewer"&&v!=="manager")throw new Failure(400,"Ungültige Rolle.");return v;};
const email=(v:unknown)=>{if(typeof v!=="string"||v.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()))throw new Failure(400,"Ungültige E-Mail-Adresse.");return v.trim().toLowerCase();};
function password(){const bytes=crypto.getRandomValues(new Uint8Array(24));return "Fq!7-"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");}
async function activeSite(site:string){const rows=await call(path("floresq_sites",{site_key:"eq."+site,active:"eq.true",select:"site_key"}));if(rows.length!==1)throw new Failure(404,"Betrieb fehlt oder ist deaktiviert.");}
async function admin(req:Request){
 const auth=req.headers.get("authorization")||"";
 if(!/^Bearer [^\s]+$/.test(auth))throw new Failure(401,"Bitte anmelden.");
 let user;try{user=await call("/auth/v1/user",{token:auth.slice(7)});}catch{throw new Failure(401,"Sitzung ist ungültig.");}
 if(!user?.id||user.is_anonymous||!user.email_confirmed_at)throw new Failure(403,"Bestätigtes Konto erforderlich.");
 const rows=await call(path("floresq_admins",{select:"user_id",user_id:"eq."+uuid(user.id)}));
 if(rows.length!==1)throw new Failure(403,"Kein Administratorzugang.");
 return user;
}
async function getAccount(id:string){const u=await call("/auth/v1/admin/users/"+uuid(id));return {id:u.id,email:u.email||"Konto ohne E-Mail",confirmed:!!u.email_confirmed_at};}
async function assign(site:string,id:string,r:string){
 await call(path("floresq_site_memberships",{on_conflict:"site_key,user_id"}),{method:"POST",body:{site_key:site,user_id:id,role:r},prefer:"resolution=merge-duplicates,return=minimal"});
}
async function handler(req:Request){
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply(405,{error:"Nur POST zugelassen."});
 try{
  await admin(req);
  const raw=await req.text();if(raw.length>8192)throw new Failure(413,"Anfrage zu groß.");
  let data;try{data=JSON.parse(raw);}catch{throw new Failure(400,"Ungültige Anfrage.");}
  if(!data||typeof data!=="object"||Array.isArray(data))throw new Failure(400,"Ungültige Anfrage.");
  switch(data.action){
   case "status":return reply(200,{admin:true});
   case "sites":{
    // Explicit page sizes; never silently truncate a large list.
    const all=[];for(let offset=0;;offset+=200){const rows=await call(path("floresq_sites",{select:"site_key,name,active",order:"site_key.asc",offset:String(offset),limit:"200"}));all.push(...rows);if(rows.length<200)break;if(offset>=9800)throw new Failure(409,"Zu viele Betriebe für diese Ansicht.");}
    return reply(200,{sites:all});
   }
   case "create-site":{
    const site=key(data.site);const name=typeof data.name==="string"?data.name.trim():"";
    if(!name||name.length>120)throw new Failure(400,"Betriebsname (1–120 Zeichen) erforderlich.");
    try{await call(path("floresq_sites",{}),{method:"POST",body:{site_key:site,name},prefer:"return=minimal"});}catch(e){if(e instanceof Failure&&e.status===409)throw new Failure(409,"Betriebsnummer bereits vergeben.");throw e;}
    return reply(201,{site});
   }
   case "set-active":{
    const site=key(data.site);if(typeof data.active!=="boolean")throw new Failure(400,"Status fehlt.");
    const rows=await call(path("floresq_sites",{site_key:"eq."+site,select:"site_key"}),{method:"PATCH",body:{active:data.active},prefer:"return=representation"});
    if(rows.length!==1)throw new Failure(404,"Betrieb nicht gefunden.");return reply(200,{ok:true});
   }
   case "members":{
    const site=key(data.site);const rows=await call(path("floresq_site_memberships",{site_key:"eq."+site,select:"user_id,role",order:"user_id",limit:"501"}));
    if(rows.length>500)throw new Failure(409,"Zu viele Zugänge für diese Ansicht.");
    const members=[];for(let i=0;i<rows.length;i+=8){members.push(...await Promise.all(rows.slice(i,i+8).map(async (m:{user_id:string;role:string})=>({...await getAccount(m.user_id),role:m.role}))));}
    return reply(200,{members});
   }
   case "create-user":{
    const site=key(data.site),r=role(data.role),mail=email(data.email);
    if(data.verified!==true)throw new Failure(400,"Betriebliche E-Mail-Adresse zuerst bestätigen.");
    await activeSite(site);
    // Administrator-controlled creation, not public signup. No email is sent.
    const pw=password();let u;
    try{u=await call("/auth/v1/admin/users",{method:"POST",body:{email:mail,password:pw,email_confirm:true}});}
    catch(e){if(e instanceof Failure&&[400,409,422].includes(e.status))throw new Failure(409,"Konto konnte nicht neu angelegt werden. Falls es schon existiert, vorhandenes Konto zuweisen.");throw e;}
    const id=uuid(u.id);
    // If assignment fails, user has no site data access. Return the recovery ID,
    // never automatically delete an account after ambiguous network failures.
    try{await assign(site,id,r);}catch{return reply(202,{id,email:mail,password:pw,assigned:false});}
    return reply(201,{id,email:mail,password:pw,assigned:true});
   }
   case "assign-existing":{
    const site=key(data.site),id=uuid(data.user),r=role(data.role);await activeSite(site);
    const u=await getAccount(id);if(!u.confirmed||email(data.email)!==u.email.toLowerCase())throw new Failure(400,"Konto-ID und bestätigte E-Mail stimmen nicht überein.");
    await assign(site,id,r);return reply(200,{ok:true});
   }
   case "revoke":{
    const site=key(data.site),id=uuid(data.user);await call(path("floresq_site_memberships",{site_key:"eq."+site,user_id:"eq."+id}),{method:"DELETE",prefer:"return=minimal"});return reply(200,{ok:true});
   }
   default:throw new Failure(400,"Unbekannte Aktion.");
  }
 }catch(e){return reply(e instanceof Failure?e.status:500,{error:e instanceof Failure?e.message:"Interner Fehler. Bitte erneut versuchen."});}
}
Deno.serve(handler);
