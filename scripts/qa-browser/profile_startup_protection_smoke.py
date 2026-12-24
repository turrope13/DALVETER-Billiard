#!/usr/bin/env python3
"""Future native gate for protected startup profile. Synthetic browser context only.
No service-worker upgrade / Android claim. Do not start concurrently with other lanes."""
import argparse,hashlib,importlib.metadata,json,sys,traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
KEY='dalveter-billiard-v1'
FUTURE=json.dumps({'format':'dalveter-billiard-profile','version':2,'profile':{'coins':999,'futureCounter':77}},indent=2)+'\n'
DUP='{"coins":111,"\\u0063oins":777}'
MALFORMED_UTF16='{"coins":777,"future":"'+chr(0xd800)+'"}'
KNOWN='{"coins":777,"wins":4,"shake":false,"volume":"bad"}'
ENUM='{"coins":777,"wins":4,"cue":"futureCue","ownedCues":["ash","brass","futureCue"],"ownedFelts":["club","futureFelt"],"difficulty":"futureDifficulty"}'
def digest(v):return hashlib.sha256(v).hexdigest()
def code_units(raw):return raw.encode('utf-16-le',errors='surrogatepass')
def main():
 assert __debug__
 parser=argparse.ArgumentParser(description=__doc__)
 for name in ('dist','runtime','qa-dir','output'):parser.add_argument('--'+name,required=True,type=Path)
 parser.add_argument('--manifest-version',required=True);parser.add_argument('--manifest-sha256',required=True);parser.add_argument('--worker-sha256',required=True)
 a=parser.parse_args();sys.path.insert(0,str(a.qa_dir.resolve()))
 from recover_browser import PIN,verify_runtime
 from smoke_browser import verify_dist
 from font_webgl_smoke import Loopback
 pin=json.loads(PIN.read_text());verify_runtime(a.runtime,pin['runtime']);assert importlib.metadata.version('playwright')==pin['playwright_version']
 files=verify_dist(a.dist,a.manifest_version,a.manifest_sha256,a.worker_sha256);a.output.mkdir(exist_ok=False,parents=True)
 server=Loopback(files);errors=[];external=[];cases=[]
 report={'status':'FAIL','build':a.manifest_version,'manifest_sha256':a.manifest_sha256,'worker_sha256':a.worker_sha256,'browser':pin['browser_version'],'cases':cases,'errors':errors,'external':external,'scope':'desktop logics real Chromium synthetic localStorage, no SW/Android or physical font scale'}
 def save():(a.output/'receipt.json').write_text(json.dumps(report,indent=2,ensure_ascii=True)+'\n')
 def record(name,**x):cases.append({'name':name,**x});save();print('PASS',name,flush=True)
 def preserve(name,data):
  target=a.output/name;target.write_bytes(data);return {'name':name,'sha256':digest(data),'bytes':len(data)}
 def seed(raw):
  return """(()=>{
   const k='dalveter-billiard-v1',s=Storage.prototype.setItem;
   if(!sessionStorage.getItem('qa-seeded')){s.call(localStorage,k,RAW);sessionStorage.setItem('qa-seeded','yes')}
   window.qaWrites=0;Storage.prototype.setItem=function(key,value){if(this===localStorage&&key===k)qaWrites++;return s.call(this,key,value)};
  })()""".replace('RAW',json.dumps(raw,ensure_ascii=True))
 def same(p,raw):return p.evaluate("localStorage.getItem('dalveter-billiard-v1')==="+json.dumps(raw,ensure_ascii=True))
 def download(p,name,filename):
  with p.expect_download(timeout=120000) as event:p.get_by_role('button',name=name,exact=True).click()
  d=event.value;assert d.failure() is None and d.suggested_filename==filename
  return d.path().read_bytes()
 try:
  with sync_playwright() as pw,pw.chromium.launch(executable_path=str(a.runtime/'chromium-headless-shell'),args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as br:
   assert br.version==pin['browser_version']
   for label,raw in [('future-envelope',FUTURE),('escaped-duplicate',DUP),('malformed-UTF16',MALFORMED_UTF16),('known-root-future-enum',ENUM),('known-partial',KNOWN)]:
    ctx=br.new_context(viewport={'width':320,'height':568},locale='ru-RU',has_touch=True,reduced_motion='reduce',accept_downloads=True,service_workers='block')
    ctx.set_default_timeout(120000)
    def route(r):
     if r.request.url.startswith(server.origin+'/'):r.continue_()
     else:external.append(r.request.url);r.abort()
    ctx.route('**/*',route);ctx.add_init_script(seed(raw));page=ctx.new_page()
    page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text[:250]) if m.type=='error' or 'GL_INVALID_' in m.text else None)
    page.goto(server.origin+'/');page.wait_for_function('window.__frames>2',timeout=120000)
    assert same(page,raw) and page.evaluate('qaWrites')==0
    if label!='known-partial':
     page.get_by_text('Исходный профиль не распознан полностью.',exact=False).first.wait_for()
     page.evaluate("document.documentElement.style.fontSize='200%'")
     # Real keyboard/switch activation and native daily reward exercise ordinary persist paths.
     switch=page.get_by_role('switch',name='Тряска камеры',exact=True);before=switch.get_attribute('aria-checked');switch.click()
     assert switch.get_attribute('aria-checked')!=before
     page.get_by_role('button',name='Дневной сбор',exact=True).click()
     assert same(page,raw) and page.evaluate('qaWrites')==0
     page.get_by_role('button',name='Перенос профиля',exact=True).click()
     assert page.get_by_role('button',name='Выбрать файл',exact=True).is_disabled()
     assert page.locator('input[aria-label="Файл профиля"]').is_disabled()
     snap=download(page,'Скачать необработанную копию для восстановления','dalveter-billiard-raw-recovery.json')
     assert json.loads(snap)=={'format':'dalveter-billiard-raw-recovery','version':1,'raw':raw}
     current=download(page,'Скачать профиль','dalveter-billiard-profile.json')
     projected=json.loads(current)['profile'];assert projected['coins']==(927 if label=='known-root-future-enum' else 410)
     if label=='known-root-future-enum':
      assert projected['wins']==4 and projected['ownedCues']==['ash','brass'] and projected['cue']=='ash' and projected['ownedFelts']==['club'] and projected['difficulty']=='club'
     assert same(page,raw) and page.evaluate('qaWrites')==0
     artifacts=[preserve(label+'-raw-recovery.json',snap),preserve(label+'-session-profile.json',current)]
     artifacts.append(preserve(label+'-protected.png',page.screenshot(timeout=120000)))
     if label in ('future-envelope','known-root-future-enum'):
      checkpoint_name=f"Копия №1 · очки: {projected['coins']}"
      # Actual explicit IndexedDB checkpoint workflow (separate manual vault);
      # restoration must route into protected import failure, not overwrite legacy.
      page.get_by_role('button',name='Контрольные копии на устройстве',exact=True).click()
      page.get_by_role('button',name='Выбрать снимок этой сессии',exact=True).click()
      page.get_by_role('button',name='Создать контрольную копию',exact=True).click()
      checkpoint=page.get_by_role('button',name=checkpoint_name,exact=True);checkpoint.wait_for();checkpoint.click()
      page.get_by_role('button',name='Сравнить копию с текущим профилем',exact=True).click()
      page.get_by_text('Исходная запись не распознана полностью. Импорт остановлен; скачайте её необработанную копию для восстановления.',exact=True).wait_for()
      assert page.get_by_role('button',name='Заменить профиль',exact=True).count()==0
      assert same(page,raw) and page.evaluate('qaWrites')==0
      blocked=preserve(label+'-checkpoint-restore-blocked.png',page.screenshot(timeout=120000))
      page.get_by_role('button',name='Контрольные копии на устройстве',exact=True).click()
      page.get_by_role('button',name=checkpoint_name,exact=True).wait_for()
      assert same(page,raw) and page.evaluate('qaWrites')==0
      record(label+': actual manual checkpoint created; protected restore refused, record survives',original_preserved=True,zero_profile_writes=True,no_import_confirmation=True,manual_checkpoint_still_present=True,screenshot=blocked)
     page.reload();page.wait_for_function('window.__frames>2',timeout=120000);page.get_by_text('Исходный профиль не распознан полностью.',exact=False).first.wait_for()
     assert same(page,raw) and page.evaluate('qaWrites')==0
     record(label,source_utf16le_sha256=digest(code_units(raw)),recovery_sha256=digest(snap),session_profile_sha256=digest(current),zero_profile_writes=True,blocked_native_picker=True,reload_original_preserved=True,artifacts=artifacts)
    else:
     assert page.get_by_text('Исходный профиль не распознан полностью.',exact=False).count()==0
     page.get_by_role('button',name='Дневной сбор',exact=True).click()
     saved=page.evaluate("JSON.parse(localStorage.getItem('dalveter-billiard-v1'))")
     assert saved['coins']==927 and saved['wins']==4 and saved['shake'] is False
     assert len(saved)==18 and page.evaluate('qaWrites')==1
     page.get_by_role('button',name='Перенос профиля',exact=True).click()
     assert page.get_by_role('button',name='Выбрать файл',exact=True).is_enabled()
     incoming={**saved,'coins':42};envelope=json.dumps({'format':'dalveter-billiard-profile','version':1,'profile':incoming}).encode()
     page.locator('input[aria-label="Файл профиля"]').set_input_files({'name':'test-profile.json','mimeType':'application/json','buffer':envelope})
     page.get_by_role('heading',name='Что изменится',exact=True).wait_for();assert page.evaluate('qaWrites')==1
     page.get_by_role('button',name='Заменить профиль',exact=True).click()
     page.get_by_text('Профиль заменён и сохранён.',exact=True).wait_for()
     assert page.evaluate("JSON.parse(localStorage.getItem('dalveter-billiard-v1')).coins")==42 and page.evaluate('qaWrites')==2
     record(label,partialFieldsRetained=True,validImportExplicitlyConfirmed=True,expectedWrites=2,screenshot=preserve('known-partial-import-confirmed.png',page.screenshot(timeout=120000)))
    ctx.close()
  assert not errors and not external,(errors,external);report['status']='PASS'
 except BaseException as e:report['failure']=repr(e);traceback.print_exc();raise
 finally:server.stop();save()
if __name__=='__main__':main()
