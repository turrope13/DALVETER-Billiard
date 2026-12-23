#!/usr/bin/env python3
"""Real native loss/restore in a fresh Chromium+SwiftShader, without network or storage dependencies."""
import argparse, io, json, re, sys, traceback
from importlib.metadata import version
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
from recover_browser import PIN, verify_runtime
from font_webgl_smoke import Loopback
from smoke_browser import digest, verify_dist

# Observe game-owned debug getters and platform events; do not inject/replace game code.
SETUP=r"""() => {
 const c=document.querySelector('canvas'), gl=c.getContext('webgl2'), ext=gl.getExtension('WEBGL_lose_context');
 if(!ext) throw Error('WEBGL_lose_context unavailable');
 const runtime=window.__dalveter, events=[];
 const snapshot=()=>({frames:window.__frames,phase:runtime.phase,elapsed:runtime.shotTime,speeds:runtime.speeds(),moving:runtime.moving,
   same:c===document.querySelector('canvas') && runtime===window.__dalveter && gl===c.getContext('webgl2'),
   points:document.querySelector('header div:last-child')?.textContent?.trim(),profile:localStorage.getItem('dalveter-billiard-v1')});
 const lose=()=>{qa.before=snapshot();ext.loseContext()};
 const qa=window.qa={c,gl,ext,snapshot,events,lose,
   when:(phase,minimum=0)=>{const wait=()=>{if(runtime.phase===phase && runtime.shotTime>=minimum)lose();else requestAnimationFrame(wait)};requestAnimationFrame(wait)}};
 c.addEventListener('webglcontextlost',ev=>events.push({type:ev.type,real:ev.isTrusted,prevented:ev.defaultPrevented}));
 c.addEventListener('webglcontextrestored',ev=>events.push({type:ev.type,real:ev.isTrusted}));
 return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
}"""

def main():
 if not __debug__: raise RuntimeError("Run without Python optimization")
 parser=argparse.ArgumentParser(description=__doc__)
 for name in ['dist','runtime','output']: parser.add_argument('--'+name,required=True,type=Path)
 for name in ['manifest-version','manifest-sha256','worker-sha256']: parser.add_argument('--'+name,required=True)
 parser.add_argument('--score-only',action='store_true',help='Use the real daily award to prove a nondefault persisted score survives')
 parser.add_argument('--worker-only',action='store_true',help='Use a real nine-ball break and lose context on the native pending safety worker request')
 a=parser.parse_args()
 pin=json.loads(PIN.read_text());verify_runtime(a.runtime,pin['runtime'])
 if version('playwright')!=pin['playwright_version']: raise ValueError('Wrong Playwright version')
 files=verify_dist(a.dist,a.manifest_version,a.manifest_sha256,a.worker_sha256)
 a.output.mkdir(parents=True,exist_ok=False)
 result={'manifest_version':a.manifest_version,'manifest_sha256':a.manifest_sha256,'worker_sha256':a.worker_sha256,
         'browser':pin['browser_version'],'binary_sha256':pin['runtime']['chromium-headless-shell']['sha256'],
         'playwright':version('playwright'),'pillow':version('pillow'),'status':'IN_PROGRESS','cases':[],'errors':[],'external_requests':[]}
 def save(): (a.output/'results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
 def snap_img(p,name):
    png=p.screenshot(timeout=30000)
    (a.output/(name+'.png')).write_bytes(png)
    pixels=Image.open(io.BytesIO(png)).convert('RGB').crop((48,260,300,555)); colors=list(pixels.get_flattened_data())
    green=sum(1 for r,g,b in colors if g-r>12 and g-b>5 and g>43)
    unique=len(set(colors))
    assert green>300 and unique>100,(name,green,unique)
    return {'sha256':digest(png),'playfield_green_px':green,'playfield_colors':unique}
 def close_enough(d): return d['same'] and d['points']!=None
 service=Loopback(files) if a.worker_only else None
 try:
  with sync_playwright() as pw:
   with pw.chromium.launch(executable_path=str(a.runtime/'chromium-headless-shell'),headless=True,args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as browser:
    with browser.new_context(viewport={'width':390,'height':844},service_workers='block',has_touch=True) as ctx:
     origin=service.origin if service else 'http://127.0.0.1:4173'
     def route(r):
      url=r.request.url
      if not url.startswith(origin+'/'): result['external_requests'].append('external');r.abort();return
      asset=files.get(url[len(origin):]);assert asset,'Unverified local asset'
      if service:r.continue_()
      else:r.fulfill(body=asset[0],content_type=asset[1])
     ctx.route('**/*',route)
     p=ctx.new_page();p.set_default_timeout(20000)
     p.on('console',lambda m:result['errors'].append(m.text[:250]) if m.type=='warning' and ('WebGL: INVALID_' in m.text or 'GL_INVALID_' in m.text) else None)
     p.on('pageerror',lambda e:result['errors'].append(str(e)[:250]))
     p.on('console',lambda m:result['errors'].append('console: '+m.text[:250]) if m.type=='error' else None)
     if a.worker_only:
      # Seed only the ordinary random draw so a new nine-ball page is reproducible.
      # Distinct values are important: Three.js generates object UUIDs with Math.random.
      # No ball, verdict, planner, renderer, timer or Worker response is injected.
      p.add_init_script('let seed=0x5ca1ab1e;Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296}')
      result['random_fixture']='xorshift32 seed 0x5ca1ab1e in clean browser context'
     p.goto(origin+'/',wait_until='domcontentloaded');p.wait_for_function('window.__frames>3',timeout=45000)
     result['graphics']=p.evaluate(SETUP)
     assert browser.version==pin['browser_version']
     # Trusted menu/power input. A native event is not, on its own, evidence that the game recovered.
     if a.score_only:
      assert p.evaluate("qa.snapshot().points==='260 очков' && qa.snapshot().profile===null")
      p.get_by_role('button',name='Дневной сбор',exact=True).tap()
      p.wait_for_function("qa.snapshot().points==='410 очков' && JSON.parse(qa.snapshot().profile)?.coins===410")
     if not a.worker_only:
      p.get_by_role('button',name='Тренировка',exact=True).tap();p.wait_for_function("window.qa.snapshot().phase==='aim'")
     if not a.worker_only:result['before_pixels']=snap_img(p,'practice-before')
     def charge(amount=.19):
      # A tap inside the canvas removes ordinary browser focus from a HUD control.
      assert p.evaluate("document.elementFromPoint(130,400)?.tagName")=='CANVAS'
      p.touchscreen.tap(130,400);p.keyboard.down('Space')
      p.wait_for_function("(min)=>new DOMMatrix(getComputedStyle(document.getElementById('dv-power')).transform).d>=min",arg=amount,timeout=30000)
     def cycle(case,phase,from_phase,ready_hook=None):
      item={'name':case};result['cases'].append(item);save()
      p.wait_for_function("window.qa.gl.isContextLost()",timeout=90000)
      p.get_by_text('Партия на паузе',exact=True).wait_for(timeout=4000)
      frozen=p.evaluate('qa.snapshot()');before=p.evaluate('qa.before')
      item.update({'before':before,'lost':frozen});save()
      assert before['phase']==from_phase and frozen['phase']==phase and before['points']==frozen['points'] and before['profile']==frozen['profile']
      assert close_enough(frozen) and frozen['frames']==before['frames'] and frozen['speeds']==before['speeds'] and frozen['elapsed']==before['elapsed']
      assert p.locator('[inert]').count()==1
      p.keyboard.press('Space');p.keyboard.press('ArrowLeft');p.wait_for_timeout(900)
      assert frozen==p.evaluate('qa.snapshot()') and p.evaluate('qa.gl.isContextLost()')
      assert not p.get_by_role('button',name='Продолжить партию').count()
      p.evaluate('qa.ext.restoreContext()');p.wait_for_function('!qa.gl.isContextLost()')
      b=p.get_by_role('button',name='Продолжить партию',exact=True);b.wait_for()
      p.wait_for_timeout(700)
      assert frozen==p.evaluate('qa.snapshot()')
      events=p.evaluate('qa.events.slice(-2)');assert [e['type'] for e in events]==['webglcontextlost','webglcontextrestored'] and all(e['real'] for e in events) and events[0]['prevented']
      if ready_hook: ready_hook()
      b.tap(timeout=30000);p.wait_for_function('n=>window.__frames>n',arg=frozen['frames'],timeout=45000)
      after=p.evaluate('qa.snapshot()');item.update({'native_events':events,'resumed':after,'true_before_and_after_identity':after['same'],'pixels':snap_img(p,case+'-resumed')})
      item['gl_error_after_resume']=p.evaluate('qa.gl.getError()')
      assert item['gl_error_after_resume']==0 and not result['errors'],result['errors']
      assert close_enough(after) and not p.locator('[inert]').count() and not p.get_by_text('Партия на паузе',exact=True).is_visible()
      assert after['points']==frozen['points'] and after['profile']==frozen['profile']
      item['status']='PASS';save();print('PASS',case,flush=True)
     if a.worker_only:
      # Real browser Worker is used. Intercept method edges for observation and trigger loss after native postMessage.
      p.evaluate(r'''() => {
        const qa=window.qa, ids=new WeakMap(), originalPost=Worker.prototype.postMessage, originalTerminate=Worker.prototype.terminate;
        qa.workerEvents=[];
        let count=0;
        Worker.prototype.postMessage=function(...args) {
          if(args[0]?.type!=='search') return originalPost.apply(this,args);
          const id=++count;ids.set(this,id);
          const payload=args[0];
          this.addEventListener('message',e=>qa.workerEvents.push({kind:'reply',id,input:payload.id,phase:qa.snapshot().phase}));
          qa.workerEvents.push({kind:'post',id,input:payload.id,phase:qa.snapshot().phase,balls:payload.balls.length});
          const result=originalPost.apply(this,args);
          if(id===1)qa.lose();
          return result;
        };
        Worker.prototype.terminate=function(...args) {
          const id=ids.get(this);if(id!==undefined)qa.workerEvents.push({kind:'terminate',id,phase:qa.snapshot().phase});
          return originalTerminate.apply(this,args);
        };
      }''')
      p.get_by_role('button',name='Девятка',exact=True).tap()
      p.wait_for_function("qa.snapshot().phase==='hand'")
      p.wait_for_timeout(600)
      # Invalid hand-position tap on the far half of table confirms the existing legal centered cue.
      assert p.evaluate("document.elementFromPoint(185,325)?.tagName")== 'CANVAS'
      p.touchscreen.tap(185,325);p.wait_for_function("qa.snapshot().phase==='aim'")
      p.wait_for_timeout(600)
      result['before_pixels']=snap_img(p,'nine-before')
      bb=p.locator('[aria-label="Сила удара"]').bounding_box();assert bb
      ctx_cdp=ctx.new_cdp_session(p)
      x=bb['x']+bb['width']/2;y=bb['y']+12;end=y+bb['height']*.82*.55
      for kind,coords in [('touchStart',[{'x':x,'y':y}]),('touchMove',[{'x':x,'y':end}]),('touchEnd',[])]:
       ctx_cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':coords})
      p.wait_for_function("qa.snapshot().phase==='shot'",timeout=35000)
      def pending_worker():
       events=p.evaluate('qa.workerEvents')
       result['worker_events_before_resume']=events;save()
       assert [e['kind'] for e in events]==['post','terminate'] and events[0]['phase']=='ai'
      cycle('rival-pending-native-worker','ai','ai',ready_hook=pending_worker)
      p.wait_for_function("qa.workerEvents.filter(x=>x.kind==='post').length===2",timeout=45000)
      p.wait_for_function("qa.snapshot().phase==='shot'",timeout=45000)
      result['worker_events_after_resume']=p.evaluate('qa.workerEvents')
      posts=[x for x in result['worker_events_after_resume'] if x['kind']=='post']
      assert len(posts)==2 and posts[0]['input']!=posts[1]['input'],posts
      assert not any(e['kind']=='reply' and e['id']==1 for e in result['worker_events_after_resume'])
      result['native_worker_bytes_requested']=[x for x in service.requests if 'ai-safety.worker-' in x]
      assert result['native_worker_bytes_requested'];save()
     elif a.score_only:
      p.evaluate('qa.lose()');cycle('nondefault-persisted-points','aim','aim')
      assert p.evaluate("qa.snapshot().points==='410 очков' && JSON.parse(qa.snapshot().profile)?.coins===410")
     else:
      # A human windup that has not struck must disappear and stay canceled.
      charge();p.evaluate("qa.when('stroke')");p.keyboard.up('Space')
      cycle('human-uncommitted','aim','stroke')
      assert p.evaluate("qa.snapshot().phase==='aim' && !qa.snapshot().moving")
      # A fired shot must not be canceled: sample mid-motion, then compare frozen speeds/clock.
      charge(.34);p.evaluate("qa.when('shot',.035)");p.keyboard.up('Space')
      cycle('committed-shot','shot','shot')
      observed=result['cases'][-1];assert observed['lost']['moving'] and observed['resumed']['elapsed']>=observed['lost']['elapsed']
      p.wait_for_function("qa.snapshot().phase==='aim'",timeout=90000)
      p.evaluate("qa.when('replay')");p.get_by_role('button',name='Повтор',exact=True).tap()
      cycle('replay','replay','replay')
      p.wait_for_function("qa.snapshot().phase==='aim'",timeout=90000)
      # Force a real nine-ball foul with a light short shot; no synthetic game state.
      p.get_by_role('button',name='Меню',exact=True).tap();p.get_by_role('button',name='Девятка',exact=True).tap()
      p.wait_for_function("qa.snapshot().phase==='hand'")
      p.touchscreen.tap(185,615);p.wait_for_function("qa.snapshot().phase==='aim'")
      charge(.12);p.evaluate("qa.when('ai')");p.keyboard.up('Space');cycle('rival-wait','ai','ai')
      p.wait_for_function("qa.snapshot().phase==='shot'",timeout=45000)
     assert not result['errors'] and not result['external_requests'],result['errors']
     result['status']='PASS';save()
 except Exception as exc:
  result['status']='FAIL';result['failure_type']=type(exc).__name__;result['failure_line']=traceback.extract_tb(exc.__traceback__)[-1].lineno;result['failure']=str(exc)[:700];save();raise
 finally:
  if service:service.stop()
 print('PASS native active WebGL recovery; not Android/GPU hardware, performance or general PWA acceptance')
if __name__=='__main__':main()
