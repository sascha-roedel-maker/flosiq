const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const code=path=>fs.readFileSync(path,"utf8");
function makeEnv({enabled=true,site=null,account="a",members=["north"],badResponse=false}={}){
 class Storage{constructor(){this.map=new Map()}getItem(k){return this.map.get(String(k))??null}setItem(k,v){this.map.set(String(k),String(v))}removeItem(k){this.map.delete(String(k))}}
 const localStorage=new Storage(),sessionStorage=new Storage(),calls=[];
 localStorage.setItem("nm_entries",JSON.stringify(["legacy"]));
 sessionStorage.setItem("floresq.multisite.session.v1",JSON.stringify({user:{id:account},access_token:"fake",refresh_token:"fake",expires_at:Math.floor(Date.now()/1000)+3600}));
 const ctx={Storage,localStorage,sessionStorage,URLSearchParams,URL,console,Date,JSON,Object,Array,Number,String,Map,Math,
   location:{search:site===null?"":"?site="+site,replace(){}},document:{documentElement:{classList:{add(){},remove(){},contains(){return true}}},addEventListener(){}},
   addEventListener(){},FLORESQ_MULTISITE_CONFIG:{enabled,url:"https://test.invalid",publicKey:"fake"},fetch:async(url,options)=>{
     const u=new URL(url);calls.push({path:u.pathname,params:u.searchParams,options});
     let data;
     if(u.pathname==="/auth/v1/user")data={id:account};
     else if(u.pathname==="/rest/v1/floresq_site_memberships")data=members.map(key=>({site_key:key,role:"operator",floresq_sites:{name:key,active:true}}));
     else if(u.pathname==="/rest/v1/floresq_site_records")data=[{site_key:badResponse?"other":u.searchParams.get("site_key").slice(3),record_type:"flosiq_waste_v1",payload:{weight_kg:3.25,category:"plate"}}];
     else throw Error("Unexpected request "+u.pathname);
     return {ok:true,status:200,json:async()=>data};
   }};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(code("multisite-api.js"),ctx);return{ctx,localStorage,sessionStorage,calls};
}
(async()=>{
 // Application logic tests: membership list, denied direct-site authorization,
 // defense-in-depth against cross-site REST rows, and local-device scoping.
 const a=makeEnv({site:"north"}),api=a.ctx.FLORESQ_MS_API;
 const sess=await api.ensureSession();
 assert.equal((await api.sites(sess)).length,1);
 await assert.rejects(api.authorizeSite("south",sess),/keine Freigabe/);
 assert.equal(a.calls.filter(c=>c.path.endsWith("site_records")).length,0);
 const rows=await api.records("north","2026-12-01","2026-12-24",sess);
 assert.equal(api.summarize(rows).kg,3.25);
 assert.equal(a.calls.at(-1).params.get("site_key"),"eq.north");
 assert.equal(api.summarize([{record_type:"flosiq_meal_v1",payload:{status:"pending",meals:0}}]).mealDays,0);
 const bad=makeEnv({badResponse:true});await assert.rejects(bad.ctx.FLORESQ_MS_API.records("north","2026-12-01","2026-12-24",bad.ctx.FLORESQ_MS_API.readSession()),/Standorttrennung/);
 vm.runInContext(code("multisite-context.js"),a.ctx);
 assert.equal(a.localStorage.getItem("nm_entries"),null);
 a.localStorage.setItem("nm_entries","[]");assert.equal(a.localStorage.map.get("nm_entries"),JSON.stringify(["legacy"]));
 assert.equal(a.localStorage.map.get("floresq.ms.v1:a:north:nm_entries"),"[]");
 assert.equal((await a.ctx.FLORESQ_SITE_MODE.authorize()).user.id,"a");
 const b=makeEnv({site:"south"});vm.runInContext(code("multisite-context.js"),b.ctx);
 await assert.rejects(b.ctx.FLORESQ_SITE_MODE.authorize(),/keine Freigabe/);
 assert.equal(b.ctx.FLORESQ_SITE_MODE.authorized,false);
 const disabled=makeEnv({enabled:false,site:"north"});vm.runInContext(code("multisite-context.js"),disabled.ctx);
 assert.equal(disabled.localStorage.getItem("nm_entries"),null);
 await assert.rejects(disabled.ctx.FLORESQ_SITE_MODE.authorize(),/nicht freigegeben/);
 assert.equal(disabled.calls.length,0);
 const legacy=makeEnv({site:null});vm.runInContext(code("multisite-context.js"),legacy.ctx);
 assert.equal(legacy.localStorage.getItem("nm_entries"),JSON.stringify(["legacy"]));
 // Security invariants in actual integration: never select or mutate legacy table in multi mode.
 const html=code("index.html");
 assert.ok(html.includes('ms?"floresq_site_records":"iq_sync_records"'));
 assert.ok(html.includes('if(ms&&!ms.authorized)return false'));
 assert.ok(html.includes('const merged=ms?new Map():new Map(localMap)'));
 assert.ok(html.includes(code("multisite-context.js")));
 console.log("PASS: site authorization, cross-site response rejection, device namespace, disabled mode, legacy scope, integration invariants (mock/unit only).");
})().catch(err=>{console.error(err);process.exit(1)});
