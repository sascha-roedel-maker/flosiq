"""Admin UI smoke test using only a mock API. Live QA verification is separate."""
import os
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
BASE="http://127.0.0.1:8765"
MOCK="https://floresq-test.invalid"
def main():
 with sync_playwright() as p:
  browser=p.chromium.launch(**({'executable_path':os.environ['FLORESQ_CHROMIUM']} if os.environ.get('FLORESQ_CHROMIUM') else {}),args=['--no-sandbox'])
  page=browser.new_page();page.goto(BASE+"/admin.html");page.locator("#disabled").wait_for();assert not page.locator("#panel").is_visible()
  ctx=browser.new_context(viewport={'width':1024,'height':768},service_workers='block')
  sites=[];members={};token=None
  def handler(route):
   req=route.request;path=urlparse(req.url).path;h={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}
   if req.method=='OPTIONS':return route.fulfill(status=204,headers=h)
   def result(status,body):return route.fulfill(status=status,headers=h,json=body)
   if path=='/auth/v1/token':
    user='admin' if req.post_data_json['email']=='admin@example.test' else 'operator'
    return result(200,{'access_token':user,'refresh_token':'mock','expires_in':3600,'user':{'id':user}})
   user=req.headers.get('authorization','').replace('Bearer ','')
   if path=='/auth/v1/user':return result(200,{'id':user})
   if path=='/auth/v1/logout':return route.fulfill(status=204,headers=h)
   if path!='/functions/v1/floresq-admin':return result(404,{})
   if user!='admin':return result(403,{'error':'Kein Administratorzugang.'})
   d=req.post_data_json;a=d['action'];s=d.get('site')
   if a=='status':return result(200,{'admin':True})
   if a=='sites':return result(200,{'sites':sites})
   if a=='create-site':
    sites.append({'site_key':s,'name':d['name'],'active':True});members[s]=[];return result(201,{'site':s})
   if a=='members':return result(200,{'members':members[s]})
   if a=='create-user':
    m={'id':'22222222-2222-4222-8222-222222222222','email':d['email'],'role':d['role']};members[s].append(m);return result(201,dict(m,password='mock-password-not-real',assigned=True))
   if a=='revoke':members[s]=[m for m in members[s] if m['id']!=d['user']];return result(200,{'ok':True})
   if a=='set-active':next(x for x in sites if x['site_key']==s)['active']=d['active'];return result(200,{'ok':True})
   return result(400,{})
  ctx.route('**/multisite-config.js',lambda r:r.fulfill(status=200,content_type='application/javascript',body='window.FLORESQ_MULTISITE_CONFIG={enabled:true,url:"'+MOCK+'",publicKey:"mock"};'))
  ctx.route('https://floresq-test.invalid/**',handler)
  page=ctx.new_page();page.goto(BASE+'/admin.html')
  page.fill('#loginForm [name=email]','operator@example.test');page.fill('#loginForm [name=password]','not-real');page.get_by_role('button',name='Anmelden').click();page.get_by_text('Kein Administratorzugang.').wait_for();assert not page.locator('#panel').is_visible()
  page.fill('#loginForm [name=email]','admin@example.test');page.fill('#loginForm [name=password]','not-real');page.get_by_role('button',name='Anmelden').click();page.get_by_text('Zuerst einen Betrieb anlegen.').wait_for()
  page.fill('#siteForm [name=name]','Musterbetrieb');page.fill('#siteForm [name=site]','1002');page.get_by_role('button',name='Betrieb anlegen').click();page.get_by_text('Betrieb angelegt.',exact=True).wait_for()
  page.fill('#userForm [name=email]','operator@example.test');page.check('#userForm [name=verified]');page.get_by_role('button',name='Zugang erstellen').click();page.locator('#credentials').wait_for();assert 'mock-password-not-real' in page.locator('#credentials').inner_text();page.get_by_role('button',name='Zugangsdaten ausblenden').click();assert not page.locator('#credentials').is_visible();assert 'mock-password-not-real' not in page.locator('body').inner_text()
  page.screenshot(path='/tmp/floresq-admin-tablet.png',full_page=True)
  page.set_viewport_size({'width':390,'height':844});assert page.evaluate('document.documentElement.scrollWidth <= innerWidth');page.screenshot(path='/tmp/floresq-admin-mobile.png',full_page=True)
  page.on('dialog',lambda dialog:dialog.accept());page.get_by_role('button',name='Betrieb deaktivieren').click();page.get_by_text('Status aktualisiert.').wait_for();assert page.locator('#userForm button').is_disabled()
  page.get_by_role('button',name='Entziehen').click();page.get_by_text('Zugang entzogen.').wait_for()
  page.get_by_role('button',name='Abmelden').click();page.locator('#login').wait_for();assert not page.locator('#panel').is_visible()
  browser.close()
  print('PASS: disabled mode, non-admin denial, admin create site/account, password display and clear, deactivate, revoke, logout, mobile and tablet.')
if __name__=='__main__':main()
