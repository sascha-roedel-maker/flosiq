(()=>{
"use strict";
const api=window.FLORESQ_MS_API,$=id=>document.getElementById(id);
let sites=[],busy=false;
const roles={operator:"Mitarbeiter",viewer:"Auswertung",manager:"Management"};
const selected=()=>$("siteSelect").value;
function msg(id,value=""){$(id).textContent=value;$(id).hidden=!value;}
function clearCredentials(){$("credentials").hidden=true;$("credList").replaceChildren();}
function locked(){$("panel").hidden=true;$("login").hidden=false;$("logout").hidden=true;clearCredentials();$("members").replaceChildren();$("siteSelect").replaceChildren();sites=[];}
async function call(action,data={}){
 const session=await api.ensureSession();
 const c=window.FLORESQ_MULTISITE_CONFIG;
 const response=await fetch(c.url.replace(/\/$/,"")+"/functions/v1/floresq-admin",{method:"POST",headers:{apikey:c.publicKey,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({action,...data}),cache:"no-store"});
 let result;try{result=await response.json();}catch{throw Error("Server nicht erreichbar.");}
 if(!response.ok){const e=Error(result.error||"Administration nicht verfügbar (HTTP "+response.status+").");e.status=response.status;throw e;}return result;
}
function item(tag,value){const e=document.createElement(tag);e.textContent=value;return e;}
function refreshControls(){const s=sites.find(x=>x.site_key===selected());$("siteState").textContent=s?(s.active?"Aktiv – Anmeldung möglich":"Deaktiviert – Zugriff gesperrt"):"Noch kein Betrieb angelegt.";
 $("toggle").disabled=!s||busy;$("toggle").textContent=s?.active?"Betrieb deaktivieren":"Betrieb aktivieren";
 for(const id of ["userForm","assignForm"]){for(const node of $(id).elements)node.disabled=busy||!s?.active;}
}
async function members(){refreshControls();$("members").replaceChildren();if(!selected()){$("members").append(item("p","Zuerst einen Betrieb anlegen."));return;}
 const result=await call("members",{site:selected()});
 if(!result.members.length)$("members").append(item("p","Noch keine Zugänge."));
 for(const m of result.members){const row=document.createElement("div");row.className="member";const info=document.createElement("div");info.append(item("strong",m.email),item("small",roles[m.role]||m.role),item("small",m.id));const b=item("button","Entziehen");b.className="quiet";b.disabled=busy;b.addEventListener("click",()=>{if(confirm("Zugang für "+m.email+" zu diesem Betrieb wirklich entziehen?"))run(async()=>{await call("revoke",{site:selected(),user:m.id});await members();msg("status","Zugang entzogen.");});});row.append(info,b);$("members").append(row);}
}
async function load(preferred=selected()){const r=await call("sites");sites=r.sites;$("siteSelect").replaceChildren();for(const s of sites){const o=item("option",s.name+" · "+s.site_key+(s.active?"":" (inaktiv)"));o.value=s.site_key;$("siteSelect").append(o);}if(sites.some(s=>s.site_key===preferred))$("siteSelect").value=preferred;await members();}
async function run(fn){if(busy)return;busy=true;msg("error");msg("status");for(const node of $("panel").querySelectorAll("button,input,select"))node.disabled=true;try{await fn();}catch(e){if(e.status===401||e.status===403){await api.signOut();locked();}msg("error",e.message);}finally{busy=false;for(const node of $("panel").querySelectorAll("button,input,select"))node.disabled=false;refreshControls();}}
async function enter(){await call("status");$("login").hidden=true;$("panel").hidden=false;$("logout").hidden=false;await load();}
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();const f=new FormData(e.target),b=e.target.querySelector("button");b.disabled=true;msg("error");try{await api.signIn(String(f.get("email")),String(f.get("password")));e.target.reset();await enter();}catch(err){await api.signOut();locked();msg("error",err.message);}finally{b.disabled=false;}});
$("logout").addEventListener("click",async()=>{if(busy)return;locked();await api.signOut();msg("error");msg("status");});
$("reload").addEventListener("click",()=>run(()=>load()));
$("siteSelect").addEventListener("change",()=>{clearCredentials();run(()=>members());});
$("siteForm").addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.target);run(async()=>{clearCredentials();const r=await call("create-site",{site:f.get("site"),name:f.get("name")});e.target.reset();await load(r.site);msg("status","Betrieb angelegt.");});});
$("toggle").addEventListener("click",()=>{const s=sites.find(x=>x.site_key===selected());if(s&&confirm(s.active?"Betrieb deaktivieren? Alle Zugänge verlieren den Zugriff. Daten bleiben erhalten.":"Betrieb wieder aktivieren?"))run(async()=>{await call("set-active",{site:s.site_key,active:!s.active});await load(s.site_key);msg("status","Status aktualisiert.");});});
$("userForm").addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.target);run(async()=>{clearCredentials();const result=await call("create-user",{site:selected(),email:f.get("email"),role:f.get("role"),verified:f.get("verified")==="on"});e.target.reset();$("credTitle").textContent=result.assigned?"Zugang erstellt":"Konto erstellt – Zuordnung noch offen";for(const [k,v] of [["E-Mail",result.email],["Passwort",result.password],["Konto-ID",result.id]]){$("credList").append(item("dt",k),item("dd",v));}$("credentials").hidden=false;if(!result.assigned)msg("error","Bitte das vorhandene Konto mit der angezeigten ID und E-Mail zuweisen.");await members();});});
$("assignForm").addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.target);run(async()=>{await call("assign-existing",{site:selected(),user:f.get("user"),email:f.get("email"),role:f.get("role")});e.target.reset();clearCredentials();await members();msg("status","Zugang zugewiesen.");});});
$("dismiss").addEventListener("click",clearCredentials);
window.addEventListener("pagehide",()=>{clearCredentials();$("panel").hidden=true;});window.addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
if(!api.ready())$("disabled").hidden=false;else{locked();if(api.readSession())enter().catch(async e=>{await api.signOut();locked();msg("error",e.message);});}
})();
