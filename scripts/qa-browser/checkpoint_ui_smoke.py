#!/usr/bin/env python3
"""Exercise the full-app manual local checkpoint UI on a pinned, synthetic Chromium context.

This reusable QA harness does not install/download a browser, access user data,
modify production source, launch CI, migrate profiles or approve a release.
The caller supplies a trusted repository QA helper directory and exact build pins.
"""
from pathlib import Path
import argparse,asyncio,hashlib,importlib,importlib.metadata,json,os,re,sys

KEY='dalveter-billiard-v1';DB='dalveter-billiard-manual-checkpoints';VAULT='Контрольные копии на устройстве'
PROFILE={'coins':777,'cue':'ash','felt':'club','ownedCues':['ash'],'ownedFelts':['club'],'volume':.5,'shake':True,'haptic':True,'camera':'over','wins':3,'losses':1,'streak':1,'bestStreak':2,'lastDaily':'','lastChalk':0,'difficulty':'club','callPocket':False,'dailyBest':2}
WRITER=b'<!doctype html><meta charset=utf-8><title>Synthetic legacy writer</title>'
def digest(x):return hashlib.sha256(x).hexdigest()
INIT=f'''(()=>{{window.qa={{opens:0,adds:0,legacyWrites:0,legacyReads:0}};const open=IDBFactory.prototype.open,add=IDBObjectStore.prototype.add,get=Storage.prototype.getItem,set=Storage.prototype.setItem;IDBFactory.prototype.open=function(n,...args){{if(n==={json.dumps(DB)})qa.opens++;return open.call(this,n,...args);}};IDBObjectStore.prototype.add=function(...args){{if(this.transaction.db.name==={json.dumps(DB)})qa.adds++;return add.apply(this,args);}};Storage.prototype.getItem=function(k){{if(this===localStorage&&k==={json.dumps(KEY)})qa.legacyReads++;return get.call(this,k);}};Storage.prototype.setItem=function(k,v){{if(this===localStorage&&k==={json.dumps(KEY)})qa.legacyWrites++;return set.call(this,k,v);}};}})()'''

HEX=re.compile(r'[a-f0-9]{64}\Z')
HELPERS=('recover_browser.py','smoke_browser.py','font_webgl_smoke.py','browser-pin.json')

def canonical_directory(path):
 path=Path(os.path.abspath(path))
 if path.is_symlink() or not path.is_dir() or path.resolve(strict=True)!=path:
  raise ValueError('Expected regular canonical directory')
 return path

def load_helpers(qa_dir):
 """Use only the explicitly supplied, trusted repository QA helper directory."""
 qa_dir=canonical_directory(qa_dir)
 for name in HELPERS:
  p=qa_dir/name
  if p.is_symlink() or not p.is_file():raise ValueError('Missing or symlinked QA helper: '+name)
 sys.path.insert(0,str(qa_dir))
 try:
  recover=importlib.import_module('recover_browser');smoke=importlib.import_module('smoke_browser');fonts=importlib.import_module('font_webgl_smoke')
  for module,name in ((recover,'recover_browser.py'),(smoke,'smoke_browser.py'),(fonts,'font_webgl_smoke.py')):
   if Path(module.__file__).resolve()!=qa_dir/name:raise ValueError('Unexpected helper module: '+name)
  if Path(recover.PIN).resolve()!=qa_dir/'browser-pin.json':raise ValueError('Unexpected browser pin')
  helpers={name:digest((qa_dir/name).read_bytes()) for name in HELPERS}
  return recover.PIN,recover.verify_runtime,smoke.verify_dist,fonts.Loopback,helpers
 finally:sys.path.pop(0)

def prepare_inputs(dist,runtime,qa_dir,manifest_version,manifest_sha256,worker_sha256):
 """Verify entire pinned artifact and existing signed-runtime files; does not launch Chromium."""
 if not all(HEX.fullmatch(v) for v in (manifest_version,manifest_sha256,worker_sha256)):
  raise ValueError('Expected exact lowercase SHA-256 manifest/version/worker pins')
 dist=canonical_directory(dist);runtime=canonical_directory(runtime)
 PIN,verify_runtime,verify_dist,Loopback,helpers=load_helpers(qa_dir)
 browser_pin=json.loads(PIN.read_bytes());verify_runtime(runtime,browser_pin['runtime'])
 if importlib.metadata.version('playwright')!=browser_pin['playwright_version']:raise ValueError('Unexpected Playwright version')
 files=verify_dist(dist,manifest_version,manifest_sha256,worker_sha256)
 expected={path[1:]:asset[0] for path,asset in files.items() if path!='/'}
 names=set()
 for p in dist.rglob('*'):
  if p.is_symlink() or not (p.is_file() or p.is_dir()):raise ValueError('Unexpected dist entry')
  if p.is_file():names.add(p.relative_to(dist).as_posix())
 if names!=set(expected):raise ValueError('Dist entries differ from exact manifest/worker asset set')
 actual={}
 for name,data in expected.items():
  p=dist/name
  if p.is_symlink() or p.stat().st_size!=len(data) or digest(p.read_bytes())!=digest(data):
   raise ValueError('Verified asset changed: '+name)
  actual[name]=digest(data)
 if '/writer.html' in files:raise ValueError('Reserved QA writer path already exists')
 files['/writer.html']=(WRITER,'text/html')
 pin={'version':manifest_version,'manifest_sha256':manifest_sha256,'worker_sha256':worker_sha256,'files':actual}
 return runtime,files,pin,browser_pin,Loopback,helpers

async def suite(args):
 if not __debug__:raise RuntimeError('Run without Python optimization; assertions are safety gates')
 from playwright.async_api import async_playwright,expect
 runtime,files,pin,browser_pin,Loopback,helpers=prepare_inputs(args.dist,args.runtime,args.qa_dir,args.manifest_version,args.manifest_sha256,args.worker_sha256)
 out=args.output.absolute()
 if out.exists() or out.is_symlink():raise ValueError('New output directory required')
 out.mkdir(exist_ok=False,parents=True)
 server=Loopback(files);steps=[];errors=[];external=[];downloads=[];report={'status':'IN_PROGRESS','build':pin,'browser':browser_pin['browser_version'],'source_label':args.source_label,'qa_helpers_sha256':helpers,'steps':steps,'errors':errors,'external':external,'downloads':downloads,'viewport_css':[320,568],'root_text_scale':'200% synthetic CSS, not physical Android accessibility'}
 def mark(label):steps.append(label);print('PASS',label,flush=True)
 async def gated(ctx):
  async def route(r):
   if r.request.url.startswith(server.origin+'/'):await r.continue_()
   else:external.append(r.request.url.split(':')[0]);await r.abort()
  await ctx.route('**/*',route);await ctx.add_init_script(INIT);ctx.set_default_timeout(12000);ctx.set_default_navigation_timeout(16000)
 async def counters(p):return await p.evaluate('({...window.qa})')
 async def value(p):return json.loads(await p.evaluate('(k)=>localStorage.getItem(k)',KEY))
 async def download(p,button,filename,coins):
  async with p.expect_download() as e:await p.get_by_role('button',name=button,exact=True).click()
  d=await e.value;assert d.suggested_filename==filename
  blob=(await d.path()).read_bytes();profile=json.loads(blob);assert profile['format']=='dalveter-billiard-profile' and profile['version']==1 and profile['profile']['coins']==coins
  downloads.append({'name':filename,'coins':coins,'sha256':digest(blob),'size':len(blob)})
 try:
  async with async_playwright() as pw:
   async with await pw.chromium.launch(executable_path=str(runtime/'chromium-headless-shell'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']) as browser:
    report['actual_browser_version']=browser.version
    ctx=await browser.new_context(viewport={'width':320,'height':568},locale='ru-RU',has_touch=True,accept_downloads=True,service_workers='block');await gated(ctx)
    a,b=await ctx.new_page(),await ctx.new_page();a.on('pageerror',lambda e:errors.append(str(e)));b.on('pageerror',lambda e:errors.append(str(e)))
    await b.goto(server.origin+'/writer.html');await b.evaluate('([k,p])=>localStorage.setItem(k,JSON.stringify(p))',[KEY,PROFILE]);await a.goto(server.origin+'/');await a.bring_to_front();await a.evaluate("document.documentElement.style.fontSize='200%'")
    metrics=await a.evaluate("({width:innerWidth,height:innerHeight,font:parseFloat(getComputedStyle(document.documentElement).fontSize),dpr:devicePixelRatio})");assert metrics['width']==320 and metrics['height']==568 and metrics['font']>=32,metrics;report['actual_css']=metrics
    def btn(name):return a.get_by_role('button',name=name,exact=True)
    def stat(text):return a.get_by_role('status').filter(has_text=text).last
    await btn('Перенос профиля').tap();assert (await counters(a))['opens']==0 and (await counters(a))['adds']==0
    await btn(VAULT).tap();await expect(a.get_by_text('Копий в показанном списке: 0 из 32.')).to_be_visible();p=await counters(a);assert p['opens']==1 and p['adds']==0 and p['legacyWrites']==0
    mark('explicit vault open only; no automatic operation or legacy write')
    await btn('Выбрать снимок этой сессии').tap();await expect(btn('Создать контрольную копию')).to_be_visible();q=await counters(a);assert q['adds']==0 and q['legacyWrites']==0 and q['legacyReads']==p['legacyReads']
    box=await btn('Создать контрольную копию').bounding_box();assert box and box['width']>=44 and box['height']>=44,box;report['create_target_css']={k:box[k] for k in ('width','height')};await btn('Создать контрольную копию').tap();await expect(stat('Контрольная копия записана')).to_be_visible();assert (await counters(a))['adds']==1 and (await counters(a))['legacyWrites']==0
    mark('memory copy requires distinct explicit confirmation and writes only IDB')
    await b.evaluate('([k,p])=>localStorage.setItem(k,JSON.stringify(p))',[KEY,{**PROFILE,'coins':797}]);await expect(a.get_by_text('Сохранение здесь остановлено',exact=False).first).to_be_visible()
    await btn('Выбрать снимок сохранённого профиля').click();await expect(btn('Создать контрольную копию')).to_be_visible();await btn('Создать контрольную копию').click();await expect(btn('Копия №2 · очки: 797')).to_be_visible();assert (await counters(a))['adds']==2 and (await counters(a))['legacyWrites']==0
    await btn('Копия №1 · очки: 777').click();await download(a,'Скачать JSON этой копии','dalveter-billiard-checkpoint-1.json',777)
    await btn('Копия №2 · очки: 797').click();await download(a,'Скачать JSON этой копии','dalveter-billiard-checkpoint-2.json',797);assert (await value(a))['coins']==797
    mark('conflict produces separate real JSON downloads with correct 777/797 branches')
    await btn('Копия №1 · очки: 777').click();await btn('Сравнить копию с текущим профилем').click();await expect(stat('Профиль изменился')).to_be_visible();assert await btn('Заменить профиль').count()==0;assert (await counters(a))['legacyWrites']==0 and (await value(a))['coins']==797
    mark('existing import-preview refuses conflicted tab without replacement')
    await a.reload();await a.evaluate("document.documentElement.style.fontSize='200%'");await btn('Перенос профиля').click();assert (await counters(a))['opens']==0
    await btn(VAULT).click();await expect(btn('Копия №1 · очки: 777')).to_be_visible();await btn('Копия №1 · очки: 777').click();await btn('Сравнить копию с текущим профилем').click();await expect(a.get_by_role('heading',name='Что изменится',exact=True)).to_be_visible();assert (await value(a))['coins']==797 and (await counters(a))['legacyWrites']==0
    await btn('Отменить импорт').click();assert (await value(a))['coins']==797 and (await counters(a))['legacyWrites']==0
    await btn(VAULT).click();await btn('Копия №1 · очки: 777').click();await btn('Сравнить копию с текущим профилем').click();await btn('Заменить профиль').click();await expect(stat('Профиль заменён и сохранён.')).to_be_visible();assert (await value(a))['coins']==777 and (await counters(a))['legacyWrites']==1
    mark('reload retains vault; existing explicit comparison/cancel/confirm restores only on confirm')
    await ctx.close()
    ctx2=await browser.new_context(viewport={'width':320,'height':568},accept_downloads=True,service_workers='block');await gated(ctx2);await ctx2.add_init_script("Object.defineProperty(window,'indexedDB',{configurable:true,get(){throw new DOMException('synthetic','SecurityError')}})");c=await ctx2.new_page();c.on('pageerror',lambda e:errors.append(str(e)));await c.goto(server.origin+'/');await c.get_by_role('button',name='Перенос профиля',exact=True).click();await expect(c.get_by_text('Локальные контрольные копии недоступны на этом устройстве. Скачивайте JSON.')).to_be_visible();assert await c.get_by_role('button',name=VAULT,exact=True).count()==0;await download(c,'Скачать профиль','dalveter-billiard-profile.json',260)
    mark('denied browser API removes feature only; ordinary profile download works')
    await ctx2.close()
    ctx3=await browser.new_context(viewport={'width':320,'height':568},accept_downloads=True,service_workers='block');await gated(ctx3)
    # API shape exists; the explicit open itself fails (synthetic denial, not a platform permission claim).
    await ctx3.add_init_script(f"""(()=>{{const orig=IDBFactory.prototype.open;IDBFactory.prototype.open=function(n,...args){{if(n==={json.dumps(DB)})throw new DOMException('synthetic','SecurityError');return orig.call(this,n,...args);}};}})()""")
    d=await ctx3.new_page();d.on('pageerror',lambda e:errors.append(str(e)));await d.goto(server.origin+'/');await d.get_by_role('button',name='Перенос профиля',exact=True).click();await d.get_by_role('button',name=VAULT,exact=True).click();await expect(d.get_by_role('status').filter(has_text='Локальное хранилище копий недоступно')).to_be_visible();assert (await counters(d))['adds']==0 and (await counters(d))['legacyWrites']==0;await download(d,'Скачать профиль','dalveter-billiard-profile.json',260)
    mark('explicit open denial leaves legacy untouched and ordinary download usable')
    assert not errors and not external,(errors,external);await ctx3.close();report.update(status='PASS',passed=len(steps),total=7)
 except BaseException as e:report.update(status='FAIL',failure=repr(e));raise
 finally:server.stop();(out/'receipt.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')

def main():
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('--dist',type=Path,required=True,help='Exact built artifact directory')
 p.add_argument('--runtime',type=Path,required=True,help='Previously verified Chromium runtime directory')
 p.add_argument('--qa-dir',type=Path,required=True,help='Trusted repository QA helpers and browser-pin.json')
 p.add_argument('--output',type=Path,required=True,help='New receipt directory; never overwrite existing evidence')
 p.add_argument('--manifest-version',required=True,help='Content hash in offline-assets.json')
 p.add_argument('--manifest-sha256',required=True,help='Exact SHA-256 of offline-assets.json')
 p.add_argument('--worker-sha256',required=True,help='Exact SHA-256 of sw.js')
 p.add_argument('--source-label',required=True,help='Caller-provided commit or exact artifact label')
 args=p.parse_args()
 if not re.fullmatch(r'[A-Za-z0-9._-]{1,100}',args.source_label):p.error('Short source label required')
 asyncio.run(asyncio.wait_for(suite(args),timeout=110))

if __name__=='__main__':main()
