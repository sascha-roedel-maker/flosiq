/* Runs before FLORESQ's existing scripts. No effect on the legacy root app. */
(() => {
  "use strict";
  const query=new URLSearchParams(location.search);
  if(!query.has("site"))return;
  const api=window.FLORESQ_MS_API;
  const siteKey=query.get("site");
  const session=api?.readSession();
  const valid=!!(api?.ready()&&api.validSite(siteKey)&&session?.user?.id&&session?.access_token);
  // Even an invalid site URL MUST NOT read or write the legacy device data.
  const scope=valid?"floresq.ms.v1:"+encodeURIComponent(session.user.id)+":"+encodeURIComponent(siteKey)+":":"floresq.ms.blocked:";
  const storage=Storage.prototype;
  const get=storage.getItem,set=storage.setItem,remove=storage.removeItem;
  storage.getItem=function(key){return get.call(this,this===localStorage?scope+key:key);};
  storage.setItem=function(key,value){return set.call(this,this===localStorage?scope+key:key,value);};
  storage.removeItem=function(key){return remove.call(this,this===localStorage?scope+key:key);};
  const context={siteKey:valid?siteKey:"blocked",accountId:valid?session.user.id:null,scope,valid,authorized:false,role:null,name:null,session:valid?session:null};
  window.FLORESQ_SITE_MODE=context;
  document.documentElement.classList.add("floresq-site-locked");
  function gate(message){
    let el=document.getElementById("floresqSiteGate");
    if(!el){
      el=document.createElement("section");el.id="floresqSiteGate";el.setAttribute("role","status");
      const title=document.createElement("h1");title.textContent="FLORESQ";el.append(title);
      const p=document.createElement("p");p.id="floresqSiteGateText";el.append(p);
      const a=document.createElement("a");a.href="./standorte.html";a.textContent="Zur Standortübersicht";el.append(a);
      document.body.prepend(el);
    }
    document.getElementById("floresqSiteGateText").textContent=message;
  }
  context.block=message=>{context.authorized=false;document.documentElement.classList.add("floresq-site-locked");gate(message);};
  context.unlock=()=>{document.documentElement.classList.remove("floresq-site-locked");document.getElementById("floresqSiteGate")?.remove();};
  context.authorize=async()=>{
    if(!valid)throw Error("Mehrstandort-Zugang nicht freigegeben. Bitte über die Standortübersicht anmelden.");
    const verified=await api.ensureSession();
    if(verified.user.id!==context.accountId)throw Error("Benutzerwechsel: bitte Standort neu öffnen.");
    const site=await api.authorizeSite(context.siteKey,verified);
    if(!["operator","manager"].includes(site.role))throw Error("Dieser Zugang ist nur zur Auswertung berechtigt.");
    context.session=verified;context.role=site.role;context.name=site.name;context.authorized=true;
    return verified;
  };
  document.addEventListener("DOMContentLoaded",()=>{if(document.documentElement.classList.contains("floresq-site-locked"))gate(valid?"Standortberechtigung wird geprüft …":"Standortmodus nicht freigegeben.");},{once:true});
  // A back/forward-cached screen must not resurrect access after logout.
  window.addEventListener("pagehide",()=>document.documentElement.classList.add("floresq-site-locked"));
  window.addEventListener("pageshow",event=>{if(event.persisted){context.authorized=false;location.replace("./standorte.html");}});
})();
