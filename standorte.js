(()=>{
"use strict";
const api=window.FLORESQ_MS_API;
const $=id=>document.getElementById(id);
const fmt=(n,d=0)=>Number(n).toLocaleString("de-DE",{minimumFractionDigits:d,maximumFractionDigits:d});
const roleLabels={viewer:"Nur Auswertung",operator:"Operativ",manager:"Management"};
const categoryLabels={plate:"Tellerrücklauf",prep:"Putzverlust",storage:"MHD / Lager",overproduction:"Überproduktion",other:"Sonstige"};
let session=null, sites=[], generation=0, demo=!api.ready();
function elem(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
function clear(node){node.replaceChildren();}
function err(message=""){$("error").hidden=!message;$("error").textContent=message;}
function range(){
  const date=new Date(),start=new Date(date);start.setDate(date.getDate()-Number($("days").value)+1);
  const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  return{start:iso(start),end:iso(date)};
}
function example(site,days){
  const k=days/7,base=site.key==="demo-nord"?[12.7,6.1,1.4,18.3,0]:[8.2,3.8,.7,10.8,0];
  return {kg:base.reduce((a,b)=>a+b,0)*k,mealCount:Math.round((site.key==="demo-nord"?230:180)*k),mealDays:Math.max(1,Math.round(days*5/7)),wasteRows:Math.round(20*k),categories:Object.fromEntries(Object.keys(categoryLabels).map((name,i)=>[name,base[i]*k]))};
}
function stat(label,value,note){const el=elem("div",undefined,"stat");el.append(elem("span",label),elem("strong",value),elem("span",note));return el;}
function card(site,summary){
  const box=elem("article",undefined,"site"),head=elem("header"),name=elem("div");name.append(elem("h3",site.name),elem("small",demo?"Fiktiver Beispieldatensatz":site.key));head.append(name,elem("span",roleLabels[site.role]||site.role,"role"));box.append(head);
  const numbers=elem("div",undefined,"numbers");
  for(const [label,val] of [["Erfasster Verlust",summary.wasteRows?fmt(summary.kg,2)+" kg":"–"],["Gemeldete Essen",summary.mealDays?fmt(summary.mealCount):"–"]]){const n=elem("div");n.append(elem("small",label),elem("b",val));numbers.append(n);}box.append(numbers);
  const bars=elem("div",undefined,"bars");
  for(const [key,label] of Object.entries(categoryLabels)){
    const value=summary.categories[key]||0,row=elem("div",undefined,"bar-row"),track=elem("div",undefined,"bar-track"),fill=elem("div",undefined,"bar-fill");
    fill.style.width=(summary.kg>0?Math.min(100,value/summary.kg*100):0)+"%";track.append(fill);
    row.append(elem("span",label),track,elem("span",summary.wasteRows?fmt(value,1)+" kg":"–","bar-value"));bars.append(row);
  }
  box.append(bars,elem("small","Essenszahlen an "+summary.mealDays+" Tag(en) erfasst."));
  if(!demo&&["operator","manager"].includes(site.role)){const link=elem("a","Betrieb öffnen","primary");link.style.marginTop="14px";link.href="./index.html?site="+encodeURIComponent(site.key);box.append(link);}
  return box;
}
async function render(){
  const version=++generation;err();$("refresh").disabled=true;
  const {start,end}=range(),days=Number($("days").value);
  try{
    if(!demo){session=await api.ensureSession();sites=await api.sites(session);}
    const snapshot=sites.slice(),data=await Promise.all(snapshot.map(async site=>({site,summary:demo?example(site,days):api.summarize(await api.records(site.key,start,end,session))})));
    if(version!==generation)return;
    const totals=data.reduce((a,x)=>({kg:a.kg+x.summary.kg,mealCount:a.mealCount+x.summary.mealCount,mealDays:a.mealDays+x.summary.mealDays,wasteRows:a.wasteRows+x.summary.wasteRows}),{kg:0,mealCount:0,mealDays:0,wasteRows:0});
    $("totals").replaceChildren(stat("Freigegebene Standorte",String(data.length),"Zugriffsberechtigung"),stat("Erfasster Verlust",totals.wasteRows?fmt(totals.kg,2)+" kg":"–",fmt(totals.wasteRows)+" Wiegungen"+(demo?" (Beispieldaten)":"")),stat("Gemeldete Essen",totals.mealDays?fmt(totals.mealCount):"–",totals.mealDays+" Standort-Tagesmeldungen"));
    $("count").textContent=data.length+" Betriebe";
    $("siteList").replaceChildren(...data.map(x=>card(x.site,x.summary)));
    if(!data.length)$("siteList").append(elem("p","Für dieses Konto ist kein aktiver Standort freigegeben."));
  }catch(e){
    if(version!==generation)return;
    clear($("siteList"));clear($("totals"));$("count").textContent="";
    err(e.message+" Bitte Anmeldung und Standortberechtigung prüfen.");
  }finally{if(version===generation)$("refresh").disabled=false;}
}
function showLogin(){$("adminLink").hidden=true;$("changePassword").hidden=true;$("passwordPanel").hidden=true;$("passwordForm").reset();$("loginPanel").hidden=false;$("overview").hidden=true;$("logout").hidden=true;clear($("siteList"));clear($("totals"));}
async function adminLink(){
  const version=session?.user?.id;
  try{const c=window.FLORESQ_MULTISITE_CONFIG;const r=await fetch(c.url.replace(/\/$/,"")+"/functions/v1/floresq-admin",{method:"POST",headers:{apikey:c.publicKey,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:JSON.stringify({action:"status"}),cache:"no-store"});
  if(r.ok&&(await r.json()).admin===true&&session?.user?.id===version)$("adminLink").hidden=false;}catch{}
}
function showLive(){$("changePassword").hidden=false;adminLink();$("loginPanel").hidden=true;$("overview").hidden=false;$("logout").hidden=false;$("mode").textContent="Cloud";return render();}
$("changePassword").addEventListener("click",()=>{$("passwordPanel").hidden=false;$("passwordNotice").hidden=true;$("passwordPanel").scrollIntoView({block:"start"});});
$("cancelPassword").addEventListener("click",()=>{$("passwordForm").reset();$("passwordPanel").hidden=true;});
$("passwordForm").addEventListener("submit",async e=>{e.preventDefault();err();const f=new FormData(e.target),b=e.target.querySelector("button");if(f.get("next")!==f.get("repeat")){err("Die neuen Passwörter stimmen nicht überein.");return;}b.disabled=true;try{
 const before=await api.ensureSession(),email=before.user.email;
 if(!email)throw Error("E-Mail des Kontos fehlt.");
 const fresh=await api.signIn(email,String(f.get("old")));
 if(fresh.user.id!==before.user.id)throw Error("Ungültiges Konto.");
 await api.request("/auth/v1/user",{method:"PUT",session:fresh,body:{password:String(f.get("next"))}});
 await api.signOut();session=null;sites=[];++generation;showLogin();$("passwordNotice").hidden=false;$("passwordNotice").textContent="Passwort geändert. Bitte mit dem neuen Passwort anmelden.";
 }catch(e){err(e.message);}finally{b.disabled=false;e.target.reset();}});
$("days").addEventListener("change",render);$("refresh").addEventListener("click",render);
$("logout").addEventListener("click",async()=>{++generation;await api.signOut();session=null;sites=[];showLogin();err();});
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();err();const f=new FormData(e.target),button=e.target.querySelector("button");button.disabled=true;try{session=await api.signIn(String(f.get("email")),String(f.get("password")));e.target.reset();await showLive();}catch(error){err(error.message);}finally{button.disabled=false;}});
window.addEventListener("pagehide",()=>{if(!demo)document.querySelector("main").style.visibility="hidden";});
window.addEventListener("pageshow",event=>{if(event.persisted&&!demo)location.reload();});
if(demo){
  $("mode").textContent="Demo · keine Echtdaten";
  $("notice").hidden=false;$("notice").textContent="Vorschau mit fiktiven Daten. Live-Anmeldung und Standorterfassung werden erst nach Einrichtung und Prüfung der Datenbankrechte aktiviert.";
  sites=[{key:"demo-nord",name:"Musterbetrieb Nord",role:"manager"},{key:"demo-sued",name:"Musterbetrieb Süd",role:"manager"}];render();
}else{
  showLogin();
  if(api.readSession())api.ensureSession().then(s=>{session=s;showLive();}).catch(()=>{api.saveSession(null);});
}
})();

