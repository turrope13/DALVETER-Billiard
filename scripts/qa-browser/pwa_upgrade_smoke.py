#!/usr/bin/env python3
"""Native Chromium SW update between exact C5/C6 dist; no skipWaiting/claim or app state injection."""
import argparse, json, threading, importlib.metadata
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
from smoke_browser import digest,verify_dist
from recover_browser import PIN,verify_runtime
from playwright.sync_api import sync_playwright

C5=('729373c8f8859b2f041a385c7ac82635697db8084ea8970369ba1e9aff4143b0','3174d24c0db8216764eb61d2889f93324e40cf18a74144061823be2507e2c1f5','87bf6ab8e72d8522d892e0f925e696fa0c2c2541ca4a8c6dda90c4cb04b387a1')
C6=('8437adf5bc412aaf865986020d61b913e9ed2eac1ee71942ab99ecdf255c8454','0d371953a17a5545449b0cd0004c58adffe05117b4146fd54cee8ef6f6df4304','ae3c8c582a65f34acfaf2ab2f7445c1af946745d2e5479d2da86771ccbd16079')
EMPTY_DOC=b'<!doctype html><meta charset=utf-8><title>Local lifecycle QA observer</title><link rel=icon href="data:,">'
CACHE_SCAN='''async(name)=>{const c=await caches.open(name),out=[];for(const k of await c.keys()){const r=await c.match(k),b=await r.arrayBuffer(),sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');out.push({path:new URL(k.url).pathname.split('/').slice(2).join('/'),bytes:b.byteLength,sha256})}return out.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0)}'''
def main():
 ap=argparse.ArgumentParser(description=__doc__)
 for arg in ('old-dist','new-dist','runtime','output'):ap.add_argument('--'+arg,type=Path,required=True)
 args=ap.parse_args(); assert __debug__
 old=verify_dist(args.old_dist,*C5);new=verify_dist(args.new_dist,*C6)
 pin=json.loads(PIN.read_text());verify_runtime(args.runtime,pin['runtime']);assert importlib.metadata.version('playwright')==pin['playwright_version']
 args.output.mkdir(parents=True,exist_ok=False)
 files={'C5':old,'C6':new};release='C5';requests=[];locked=threading.Lock();running=True
 class Handler(BaseHTTPRequestHandler):
  def do_GET(self):
   path=urlsplit(self.path)
   if self.headers.get('Host')!=f'127.0.0.1:{server.server_port}' or path.scheme or path.netloc or path.query or path.fragment:self.send_error(404);return
   raw=path.path
   with locked:
    if raw=='/qa.html':pair=(EMPTY_DOC,'text/html');rec='qa'
    elif raw.startswith('/billiard/'):
     rec=release;pair=files[rec].get(raw[len('/billiard'):])
    elif raw.startswith('/sibling/'):
     rec='C5-sibling';pair=old.get(raw[len('/sibling'):])
    else:pair=None;rec='unknown'
    requests.append({'version':rec,'path':raw,'found':pair is not None})
   if pair is None:self.send_error(404);return
   blob,mime=pair;self.send_response(200);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(blob)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(blob)
  def log_message(self,*a):pass
 server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{server.server_port}'
 scope=origin+'/billiard/';sibling=origin+'/sibling/'
 report={'status':'IN_PROGRESS','C5_manifest':C5[0],'C5_manifest_sha256':C5[1],'C5_worker_sha256':C5[2],'C6_manifest':C6[0],'C6_manifest_sha256':C6[1],'C6_worker_sha256':C6[2],'browser':pin['browser_version'],'binary_sha256':pin['runtime']['chromium-headless-shell']['sha256'],'steps':[],'errors':[],'external_requests':[]}
 def save(): (args.output/'results.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
 def mark(s):report['steps'].append(s);save();print('PASS',s,flush=True)
 def expected(data):return sorted(({k:a[k] for k in ('path','bytes','sha256')} for a in json.loads(data['/offline-assets.json'][0])['assets']),key=lambda a:a['path'])
 def key(p,scope,version):return p.evaluate('([s,v])=>"dalveter-billiard:"+encodeURIComponent(s)+":"+v',[scope,version])
 def attach(p):
  p.on('pageerror',lambda e:report['errors'].append(str(e)))
  p.on('console',lambda msg:report['errors'].append(msg.text) if msg.type=='error' else None)
 def cache(p,name,expect):
  assert name in p.evaluate('caches.keys()');actual=p.evaluate(CACHE_SCAN,name);assert actual==expect;return actual
 def ready(p):
  p.get_by_role('button',name='Тренировка',exact=True).wait_for(timeout=90000);p.wait_for_function('window.__frames>2',timeout=90000)
 def control(p):p.wait_for_function('!!navigator.serviceWorker.controller',timeout=90000)
 try:
  with sync_playwright() as pw,pw.chromium.launch(executable_path=str(args.runtime/'chromium-headless-shell'),headless=True,args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']) as browser:
   assert browser.version==pin['browser_version'];ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,locale='ru-RU',is_mobile=True,has_touch=True,reduced_motion='reduce')
   ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
   ctx.on('request',lambda r:report['external_requests'].append(r.url) if not r.url.startswith(origin+'/') else None)
   monitor=ctx.new_page();attach(monitor);monitor.goto(origin+'/qa.html',timeout=90000)
   assert monitor.evaluate('navigator.serviceWorker.controller===null')
   monitor.evaluate("async()=>{const r=await navigator.serviceWorker.register('/sibling/sw.js',{scope:'/sibling/',updateViaCache:'none'});window.siblingRegistration=r;const c=await caches.open('qa-unrelated');await c.put('/qa-marker',new Response('untouched sentinel'));}")
   monitor.wait_for_function("window.siblingRegistration?.active?.state==='activated'",timeout=90000)
   sibling_key=key(monitor,sibling,C5[0]);old_key=key(monitor,scope,C5[0]);new_key=key(monitor,scope,C6[0]);report['sibling_cache']=cache(monitor,sibling_key,expected(old));mark('real sibling C5 SW active and cached; unrelated marker exists outside update scope')
   a=ctx.new_page();attach(a);a.goto(scope,wait_until='domcontentloaded',timeout=90000);ready(a)
   a.wait_for_function("async()=>(await navigator.serviceWorker.getRegistration())?.active?.state==='activated'",timeout=90000)
   response=a.reload(wait_until='domcontentloaded',timeout=90000);assert response and response.from_service_worker and digest(response.body())==digest(old['/index.html'][0]);ready(a);control(a)
   report['C5_cached']=cache(monitor,old_key,expected(old));mark('C5 activated, controlled reload, all C5 bytes match')
   assert a.evaluate("localStorage.getItem('dalveter-billiard-v1')") is None
   a.get_by_role('button',name='Дневной сбор',exact=True).tap(timeout=90000)
   a.wait_for_function("JSON.parse(localStorage.getItem('dalveter-billiard-v1'))?.coins===410",timeout=90000)
   raw=a.evaluate("localStorage.getItem('dalveter-billiard-v1')");report['profile_sha256']=digest(raw.encode());report['profile_coins']=410
   a.get_by_role('button',name='Тренировка',exact=True).tap(timeout=90000);a.wait_for_function("window.__dalveter?.phase==='aim'",timeout=90000)
   a.evaluate("window.qaOldController=navigator.serviceWorker.controller;window.qaControllerChanges=0;navigator.serviceWorker.addEventListener('controllerchange',()=>qaControllerChanges++)")
   # A second controlled C5 application tab ensures closing only the first does not activate C6.
   b=ctx.new_page();attach(b);response=b.goto(scope,wait_until='domcontentloaded',timeout=90000);assert response and response.from_service_worker and digest(response.body())==digest(old['/index.html'][0]);ready(b);control(b)
   b.evaluate("window.qaOldController=navigator.serviceWorker.controller;window.qaControllerChanges=0;navigator.serviceWorker.addEventListener('controllerchange',()=>qaControllerChanges++)")
   mark('trusted daily claim persisted 410 points; old C5 game remains active and second old app tab controlled')
   with locked:release='C6'
   monitor.evaluate("async()=>{window.qaReg=await navigator.serviceWorker.getRegistration('/billiard/');window.oldActive=qaReg.active;await qaReg.update()}")
   monitor.wait_for_function("qaReg.waiting?.state==='installed'&&qaReg.active===oldActive",timeout=90000)
   monitor.evaluate('window.newWaiting=qaReg.waiting')
   report['C6_waiting_cached']=cache(monitor,new_key,expected(new));assert old_key in monitor.evaluate('caches.keys()')
   assert a.evaluate("window.__dalveter.phase==='aim'&&navigator.serviceWorker.controller===qaOldController&&qaControllerChanges===0")
   assert b.evaluate("navigator.serviceWorker.controller===qaOldController&&qaControllerChanges===0")
   previous=a.evaluate("async()=>{const b=await (await fetch('./index.html')).arrayBuffer();return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')}")
   assert previous==digest(old['/index.html'][0]);mark('C6 fully installed but waiting; C5 game retains controller, phase and old index')
   a.close();assert monitor.evaluate("qaReg.waiting===newWaiting&&qaReg.active===oldActive")
   assert b.evaluate("navigator.serviceWorker.controller===qaOldController&&qaControllerChanges===0")
   assert old_key in monitor.evaluate('caches.keys()');mark('first old client closes, second retains old active worker; no premature activation')
   b.close();monitor.wait_for_function("qaReg.active===newWaiting&&qaReg.active.state==='activated'&&!qaReg.waiting",timeout=90000)
   keys=monitor.evaluate('caches.keys()');assert old_key not in keys and new_key in keys and sibling_key in keys and 'qa-unrelated' in keys
   assert set(keys)=={new_key,sibling_key,'qa-unrelated'};assert monitor.evaluate("async()=>await (await (await caches.open('qa-unrelated')).match('/qa-marker')).text()")=='untouched sentinel'
   cache(monitor,sibling_key,expected(old));cache(monitor,new_key,expected(new));report['post_activation_keys']=['C6 app scope','C5 sibling scope','unrelated sentinel'];mark('last old app tab closes; native activation removes only previous cache of same scope')
   ctx.set_offline(True);server.shutdown();server.server_close();running=False;n=len(requests)
   p=ctx.new_page();attach(p);response=p.goto(scope,wait_until='domcontentloaded',timeout=90000)
   assert response and response.from_service_worker and digest(response.body())==digest(new['/index.html'][0]);ready(p);control(p)
   assert p.evaluate("localStorage.getItem('dalveter-billiard-v1')")==raw;assert p.get_by_text('410 очков',exact=True).is_visible();assert p.get_by_role('button',name='Сбор взят',exact=True).is_disabled();assert not p.evaluate('navigator.onLine')
   assert len(requests)==n;mark('new C6 tab opens offline with exact old profile and new index hash')
   response=p.reload(wait_until='domcontentloaded',timeout=90000);assert response and response.from_service_worker and digest(response.body())==digest(new['/index.html'][0]);ready(p);assert p.evaluate("localStorage.getItem('dalveter-billiard-v1')")==raw
   assert len(requests)==n;report['http_before_after_offline']=[n,len(requests)];mark('controlled offline C6 reload preserves exact profile; zero new HTTP')
   p.screenshot(path=str(args.output/'offline-c6-profile.png'),timeout=90000);ctx.close()
  assert not report['errors'] and not report['external_requests']
  assert all(r['found'] for r in requests)
  report['status']='PASS'
 except Exception as e:report['status']='FAIL';report['failure']=str(e)
 finally:
  if running:server.shutdown();server.server_close()
  report['requests']=requests;report['screenshots_sha256']={p.name:digest(p.read_bytes()) for p in args.output.glob('*.png')};save()
 print(report['status'],len(report['steps']),'checkpoints',report.get('failure',''),flush=True);return report['status']=='PASS'
if __name__=='__main__':raise SystemExit(0 if main() else 1)
