/* Shared Supabase REST client for the opt-in multi-site mode.
   The database's RLS policies are the security boundary, never the UI. */
(() => {
  "use strict";
  const config=window.FLORESQ_MULTISITE_CONFIG||{};
  const sessionKey="floresq.multisite.session.v1";
  const validSite=key=>typeof key==="string"&&/^[a-z0-9][a-z0-9-]{0,62}$/.test(key);
  const ready=()=>config.enabled===true&&typeof config.url==="string"&&/^https:\/\//.test(config.url)&&!!config.publicKey;
  function readSession(){try{return JSON.parse(sessionStorage.getItem(sessionKey)||"null");}catch{return null;}}
  function saveSession(session){
    if(session)sessionStorage.setItem(sessionKey,JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
  }
  async function request(path,{method="GET",body,session,headers={}}={}){
    if(!ready())throw Error("Mehrstandort-Cloud ist noch nicht freigegeben.");
    const h={apikey:config.publicKey,...headers};
    if(session?.access_token)h.Authorization="Bearer "+session.access_token;
    if(body!==undefined)h["Content-Type"]="application/json";
    const response=await fetch(config.url.replace(/\/$/,"")+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
    if(!response.ok){const e=new Error("Cloud-Anfrage fehlgeschlagen (HTTP "+response.status+").");e.status=response.status;throw e;}
    return response.status===204?null:response.json();
  }
  const normalized=data=>({...data,expires_at:Math.floor(Date.now()/1000)+Number(data.expires_in||3600)});
  async function signIn(email,password){
    const session=normalized(await request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password}}));
    if(!session?.user?.id||!session.access_token)throw Error("Anmeldung unvollständig.");
    saveSession(session);return session;
  }
  async function ensureSession(){
    let session=readSession();
    if(!session?.access_token||!session?.user?.id)throw Error("Bitte anmelden.");
    if(Number(session.expires_at||0)*1000<=Date.now()+60000){
      if(!session.refresh_token)throw Error("Bitte erneut anmelden.");
      session=normalized(await request("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:{refresh_token:session.refresh_token}}));
      saveSession(session);
    }
    const user=await request("/auth/v1/user",{session});
    if(!user?.id||user.id!==session.user.id)throw Error("Sitzung ist ungültig.");
    return session;
  }
  async function signOut(){
    const session=readSession();saveSession(null);
    if(session?.access_token)try{await request("/auth/v1/logout",{method:"POST",session});}catch{}
  }
  async function sites(session){
    const q=new URLSearchParams({select:"site_key,role,floresq_sites!inner(name,active)",order:"site_key.asc"});
    const rows=await request("/rest/v1/floresq_site_memberships?"+q,{session});
    return (Array.isArray(rows)?rows:[]).filter(r=>validSite(r.site_key)&&r.floresq_sites?.active&&["viewer","operator","manager"].includes(r.role)).map(r=>({key:r.site_key,name:r.floresq_sites.name,role:r.role}));
  }
  async function authorizeSite(siteKey,session){
    if(!validSite(siteKey))throw Error("Ungültiger Standort.");
    const site=(await sites(session)).find(s=>s.key===siteKey);
    if(!site)throw Error("Für diesen Standort liegt keine Freigabe vor.");
    return site;
  }
  async function records(siteKey,start,end,session){
    if(!validSite(siteKey))throw Error("Ungültiger Standort.");
    const result=[];
    // Use fixed 500-row pages; the range is scoped to the requested site.
    for(let offset=0;;offset+=500){
      const q=new URLSearchParams({select:"site_key,record_type,record_key,record_date,payload",site_key:"eq."+siteKey,record_type:"in.(flosiq_waste_v1,flosiq_meal_v1)",record_date:"gte."+start,order:"record_type.asc,record_key.asc",limit:"500",offset:String(offset)});
      q.append("record_date","lte."+end);
      const data=await request("/rest/v1/floresq_site_records?"+q,{session});
      if(!Array.isArray(data))throw Error("Ungültige Cloud-Antwort.");
      // Defense in depth: do not display a cross-site response even if server is misconfigured.
      if(data.some(row=>row.site_key!==siteKey))throw Error("Standorttrennung verletzt. Anzeige gesperrt.");
      result.push(...data);if(data.length<500)return result;
    }
  }
  const number=v=>v!==null&&v!==""&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
  function summarize(rows){
    let kg=0,mealCount=0,mealDays=0,wasteRows=0;
    const categories={plate:0,prep:0,storage:0,overproduction:0,other:0};
    for(const row of rows){
      const p=row.payload||{};
      if(row.record_type==="flosiq_waste_v1"){const w=number(p.weight_kg);if(w!==null){kg+=w;wasteRows++;categories[Object.hasOwn(categories,p.category)?p.category:"other"]+=w;}}
      if(row.record_type==="flosiq_meal_v1"&&!["missing","pending"].includes(p.status)){const m=number(p.meals);if(m!==null){mealCount+=m;mealDays++;}}
    }
    return {kg,mealCount,mealDays,wasteRows,categories};
  }
  window.FLORESQ_MS_API=Object.freeze({ready,validSite,readSession,saveSession,request,signIn,ensureSession,signOut,sites,authorizeSite,records,summarize});
})();
