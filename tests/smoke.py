"""Browser smoke test; all multi-site network calls are mocked, never production."""
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse, parse_qs
from datetime import date
import json
import os
BASE="http://127.0.0.1:8765"
MOCK="https://floresq-test.invalid"
today=date.today().isoformat()
def fixture(site):
 return [{"site_key":site,"record_type":"flosiq_waste_v1","record_key":"waste:fixture","record_date":today,"payload":{"id":"fixture","date":today,"weight_kg":3.25,"category":"plate","service":"lunch","created_at":today+"T12:00:00Z"}},
 {"site_key":site,"record_type":"flosiq_meal_v1","record_key":"meal:"+today,"record_date":today,"payload":{"date":today,"meals":50,"status":"verified"}}]
def run():
 with sync_playwright() as p:
  browser=p.chromium.launch(**({"executable_path":os.environ["FLORESQ_CHROMIUM"]} if os.environ.get("FLORESQ_CHROMIUM") else {}),args=["--no-sandbox"])
  demo=browser.new_context(viewport={"width":1024,"height":768},service_workers="block")
  page=demo.new_page();page.goto(BASE+"/standorte.html");page.get_by_text("Musterbetrieb Nord",exact=True).wait_for()
  assert page.locator("#mode").inner_text()=="Demo · keine Echtdaten"
  assert page.locator("#siteList article").count()==2
  old=page.locator("#totals").inner_text();page.select_option("#days","30");assert page.locator("#totals").inner_text()!=old
  page.screenshot(path="tests/demo-tablet.png",full_page=True)
  page.set_viewport_size({"width":390,"height":844});page.screenshot(path="tests/demo-mobile.png",full_page=True)
  assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
  # Disabled site mode: must never expose legacy data or enter the old cloud.
  page.goto(BASE+"/index.html?site=other-site",wait_until="domcontentloaded")
  page.locator("#floresqSiteGate").wait_for()
  assert page.locator("html").evaluate("e => e.classList.contains('floresq-site-locked')")
  demo.close()
  ctx=browser.new_context(viewport={"width":1024,"height":768},service_workers="block")
  requests=[]
  def handle(route):
   req=route.request;u=urlparse(req.url)
   if u.netloc!="floresq-test.invalid":return route.abort()
   if req.method=="OPTIONS":return route.fulfill(status=204,headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"})
   qs=parse_qs(u.query);requests.append((req.method,u.path,qs))
   headers={"access-control-allow-origin":"*","content-type":"application/json"}
   auth=req.headers.get("authorization","")
   user="operator-a" if auth=="Bearer token-a" else "manager-m" if auth=="Bearer token-m" else None
   site_list=[{"site_key":"site-a","role":"operator","floresq_sites":{"name":"Betrieb A","active":True}}]
   if user=="manager-m":site_list=[{"site_key":k,"role":"manager","floresq_sites":{"name":n,"active":True}} for k,n in [("site-a","Betrieb A"),("site-b","Betrieb B")]]
   if u.path=="/auth/v1/token":
    body=req.post_data_json;uid="manager-m" if body.get("email")=="manager@example.test" else "operator-a"
    return route.fulfill(status=200,headers=headers,json={"access_token":"token-m" if uid=="manager-m" else "token-a","refresh_token":"refresh-m" if uid=="manager-m" else "refresh-a","expires_in":3600,"user":{"id":uid}})
   if not user:return route.fulfill(status=401,headers=headers,json={})
   if u.path=="/auth/v1/user":return route.fulfill(status=200,headers=headers,json={"id":user})
   if u.path=="/auth/v1/logout":return route.fulfill(status=204,headers=headers)
   if u.path=="/rest/v1/floresq_site_memberships":return route.fulfill(status=200,headers=headers,json=site_list)
   if u.path=="/rest/v1/floresq_site_records":
    site=qs.get("site_key",[""])[0].removeprefix("eq.")
    if site not in [r["site_key"] for r in site_list]:return route.fulfill(status=403,headers=headers,json={})
    typ=qs.get("record_type",[""])[0]
    rows=[r for r in fixture(site) if not typ.startswith("eq.") or r["record_type"]==typ[3:]]
    return route.fulfill(status=200,headers=headers,json=rows)
   route.fulfill(status=404,headers=headers,json={})
  ctx.route("**/multisite-config.js",lambda r:r.fulfill(status=200,content_type="application/javascript",body='window.FLORESQ_MULTISITE_CONFIG={enabled:true,url:"'+MOCK+'",publicKey:"fake-public-key"};'))
  ctx.route("https://**/*",handle)
  page=ctx.new_page();page.goto(BASE+"/standorte.html")
  page.fill("[name=email]","operator@example.test");page.fill("[name=password]","mock-password");page.get_by_role("button",name="Anmelden").click()
  page.get_by_text("Betrieb A",exact=True).wait_for()
  assert page.locator("#siteList article").count()==1
  assert "Betrieb B" not in page.locator("#siteList").inner_text()
  # A manually modified URL for another tenant must stay locked and make no record calls.
  requests.clear()
  page.goto(BASE+"/index.html?site=site-b",wait_until="domcontentloaded")
  page.get_by_text("Standortzugang kann nicht freigegeben werden.",exact=False).wait_for(timeout=15000)
  assert page.locator("html").evaluate("e=>e.classList.contains('floresq-site-locked')")
  assert not any(path=="/rest/v1/floresq_site_records" for _,path,_ in requests)
  # Authorized site: existing UI opens and only the site table/site key are queried.
  page.goto(BASE+"/standorte.html");page.get_by_text("Betrieb A",exact=True).wait_for()
  requests.clear();page.get_by_role("link",name="Betrieb öffnen").click()
  page.wait_for_function("window.FLOSIQ_CLOUD_SYNC && !document.documentElement.classList.contains('floresq-site-locked')",timeout=20000)
  assert page.evaluate("window.FLOSIQ_CLOUD_SYNC.status().site")=="site-a"
  assert page.evaluate("JSON.parse(localStorage.getItem('nm_entries')).length")==1
  assert all(q.get("site_key",[""])[0]=="eq.site-a" for _,path,q in requests if path=="/rest/v1/floresq_site_records")
  assert not any(path=="/rest/v1/iq_sync_records" for _,path,_ in requests)
  page.goto(BASE+"/standorte.html");page.get_by_role("button",name="Abmelden").click()
  page.fill("[name=email]","manager@example.test");page.fill("[name=password]","mock-password");page.get_by_role("button",name="Anmelden").click()
  page.get_by_text("Betrieb B",exact=True).wait_for()
  assert page.locator("#siteList article").count()==2
  browser.close()
  print("PASS: demo, responsive layout, disabled mode, one-site user, denied deep link, authorized operational UI, two-site manager (mock server).")
if __name__=="__main__":run()
