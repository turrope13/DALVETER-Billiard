#!/usr/bin/env python3
"""C25 RED / C26 GREEN actual browser SpinPad pointer/lifecycle controls.

Requires exact pinned production artifacts and signed runtime already available.
No user data, game-engine injection, network access, installations, or source edits.
"""
import argparse,hashlib,importlib.metadata,json,sys,traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
NAME='Винт и оттяжка'
OBSERVE="""(()=>{
  window.qaSpin={events:[],life:[],writes:0,explicitCaptures:[],explicitReleases:[]};
  const setCapture=Element.prototype.setPointerCapture,releaseCapture=Element.prototype.releasePointerCapture;
  Element.prototype.setPointerCapture=function(id){if(this.matches('.club-spin-pad'))qaSpin.explicitCaptures.push(id);return setCapture.call(this,id)};
  Element.prototype.releasePointerCapture=function(id){if(this.matches('.club-spin-pad'))qaSpin.explicitReleases.push(id);return releaseCapture.call(this,id)};
  const key='dalveter-billiard-v1',oldSet=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){if(this===localStorage&&k===key)qaSpin.writes++;return oldSet.call(this,k,v)};
  for(const type of ['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture','click','contextmenu']){
    document.addEventListener(type,e=>{
      if(!e.target.closest?.('.club-spin-pad'))return;
      qaSpin.events.push({type,trusted:e.isTrusted,id:e.pointerId??null,primary:e.isPrimary??null,pointer:e.pointerType??null,
       button:e.button??null,buttons:e.buttons??null,x:e.clientX??null,y:e.clientY??null,detail:e.detail??null});
    },true);
  }
  for(const type of ['blur','focus','pagehide']){
    window.addEventListener(type,e=>qaSpin.life.push({type,trusted:e.isTrusted,visibility:document.visibilityState}));
  }
  document.addEventListener('visibilitychange',e=>qaSpin.life.push({type:e.type,trusted:e.isTrusted,visibility:document.visibilityState}));
})()"""
SAMPLE="""()=>{
 const b=document.querySelector('.club-spin-pad'),m=b?.querySelector('span[style]'),g=window.__dalveter,r=b?.getBoundingClientRect();
 const ids=[...new Set(qaSpin.events.map(e=>e.id).filter(x=>x!==null))];
 return {marker:m?[parseFloat(m.style.left),parseFloat(m.style.top)]:null,phase:g?.phase,shotTime:g?.shotTime,
  speeds:g?.speeds(),moving:g?.moving,power:document.querySelector('#dv-power')?.style.transform,disabled:b?.disabled,
  capture:ids.filter(id=>b?.hasPointerCapture(id)),visibility:document.visibilityState,focus:document.hasFocus(),
  rootFont:parseFloat(getComputedStyle(document.documentElement).fontSize),
  box:r?{x:r.x,y:r.y,width:r.width,height:r.height}:null,
  profile:localStorage.getItem('dalveter-billiard-v1'),writes:qaSpin.writes,explicitCaptures:qaSpin.explicitCaptures.slice(),explicitReleases:qaSpin.explicitReleases.slice()};
}"""
def main():
 assert __debug__
 p=argparse.ArgumentParser(description=__doc__)
 for field in ('dist','runtime','qa-dir','output'):p.add_argument('--'+field,type=Path,required=True)
 p.add_argument('--expected-version',required=True);p.add_argument('--manifest-sha256',required=True);p.add_argument('--worker-sha256',required=True)
 p.add_argument('--expect',required=True,choices=('red','green'))
 arg=p.parse_args();sys.path.insert(0,str(arg.qa_dir.resolve()))
 from recover_browser import PIN,verify_runtime
 from smoke_browser import verify_dist
 from font_webgl_smoke import Loopback
 pin=json.loads(PIN.read_text());verify_runtime(arg.runtime,pin['runtime'])
 assert importlib.metadata.version('playwright')==pin['playwright_version']
 files=verify_dist(arg.dist,arg.expected_version,arg.manifest_sha256,arg.worker_sha256)
 files['/qa-observer.html']=(b'<!doctype html><meta charset=utf-8><title>QA observer</title>','text/html')
 arg.output.mkdir(exist_ok=False,parents=True);server=Loopback(files)
 report={'status':'FAIL','expect':arg.expect,'browser':pin['browser_version'],'build_version':arg.expected_version,
 'manifest_sha256':arg.manifest_sha256,'worker_sha256':arg.worker_sha256,'viewport_css':[568,320],'root_text_scale':'200% synthetic CSS',
 'cases':[],'errors':[],'external':[]}
 def save():(arg.output/'receipt.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
 def record(name,passed,**details):
  row={'name':name,'status':'PASS' if passed is True else 'FAIL' if passed is False else 'NOT_RUN',**details};report['cases'].append(row);save()
  print(row['status'],name,flush=True)
 def digest(b):return hashlib.sha256(b).hexdigest()
 try:
  with sync_playwright() as pw,pw.chromium.launch(executable_path=str(arg.runtime/'chromium-headless-shell'),args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as browser:
   assert browser.version==pin['browser_version']
   ctx=browser.new_context(viewport={'width':568,'height':320},device_scale_factor=1,reduced_motion='reduce',service_workers='block',has_touch=True,locale='ru-RU')
   ctx.set_default_timeout(120000)
   def route(r):
    if r.request.url.startswith(server.origin+'/'):r.continue_()
    else:report['external'].append(r.request.url);r.abort()
   ctx.route('**/*',route);page=ctx.new_page();page.add_init_script(OBSERVE)
   page.on('pageerror',lambda e:report['errors'].append(str(e)))
   page.on('console',lambda m:report['errors'].append(m.text[:250]) if m.type=='error' or 'GL_INVALID_' in m.text or 'WebGL: INVALID_' in m.text else None)
   page.goto(server.origin+'/');page.wait_for_function('window.__frames>3',timeout=120000)
   page.evaluate("document.documentElement.style.fontSize='200%'")
   page.get_by_role('button',name='Тренировка',exact=True).tap();page.wait_for_function("window.__dalveter?.phase==='aim'")
   pad=page.get_by_role('button',name=NAME,exact=True);pad.wait_for()
   page.wait_for_function("document.querySelector('#dv-power')?.style.transform==='scaleY(0)'")
   cdp=ctx.new_cdp_session(page)
   sample=lambda:page.evaluate(SAMPLE)
   trace=lambda:page.evaluate('qaSpin.events.slice()')
   life=lambda:page.evaluate('qaSpin.life.slice()')
   def clear():page.evaluate('qaSpin.events.length=0;qaSpin.life.length=0;qaSpin.explicitCaptures.length=0;qaSpin.explicitReleases.length=0')
   def frames(n=2):
    old=page.evaluate('window.__frames');page.wait_for_function('x=>window.__frames>=x',arg=old+n,timeout=120000)
   def screenshot(name):
    f=arg.output/(name+'.png');data=page.screenshot();f.write_bytes(data);return {'name':f.name,'sha256':digest(data)}
   start=sample();assert start['rootFont']==32 and start['box']['width']>=44 and start['box']['height']>=44 and start['phase']=='aim'
   def stable(r):
    return r['phase']=='aim' and not r['moving'] and r['speeds']==start['speeds'] and r['shotTime']==start['shotTime'] and r['power']=='scaleY(0)' and r['profile']==start['profile'] and r['writes']==start['writes']
   def same(a,b):return all(abs(x-y)<0.7 for x,y in zip(a,b))
   def box_point(fx,fy,id):
    b=sample()['box'];return {'x':b['x']+b['width']*fx,'y':b['y']+b['height']*fy,'id':id}
   def dispatch(typ,*points):cdp.send('Input.dispatchTouchEvent',{'type':typ,'touchPoints':list(points)})
   def marker_event(ev,b):
    return [50+36*max(-1,min(1,(ev['x']-b['x'])/b['width']*2-1)),
     50-36*max(-1,min(1,1-(ev['y']-b['y'])/b['height']*2))]
   def reset():
    pad.focus();page.keyboard.press('Home')
    page.wait_for_function("document.querySelector('.club-spin-pad span[style]')?.style.left==='50%'&&document.querySelector('.club-spin-pad span[style]')?.style.top==='50%'")
    frames();clear();assert stable(sample())
   def first_down():
    q=box_point(.34,.66,1);dispatch('touchStart',q);frames(1)
    events=trace();ev=next(e for e in events if e['type']=='pointerdown' and e['pointer']=='touch' and e['primary'])
    assert ev['trusted'] and ev['id'] in sample()['capture']
    return q,ev
   # Native right-click must not update spin or acquire.
   reset();q=box_point(.72,.36,1);page.mouse.click(q['x'],q['y'],button='right');page.keyboard.press('Escape');frames()
   r=sample();events=trace();rights=[e for e in events if e['type']=='pointerdown' and e['button']==2 and e['pointer']=='mouse']
   assert rights and all(e['trusted'] for e in rights)
   record('right mouse pointer denied',same(r['marker'],[50,50]) and not r['capture'] and stable(r),actual=r,trace=events)
   # Real secondary touch begins while primary is captured; only primary can own/move marker.
   reset();primary,ev=first_down();before=sample();secondary=box_point(.68,.35,2)
   dispatch('touchStart',primary,secondary);frames(1);after_second=sample()
   events=trace();second=[e for e in events if e['type']=='pointerdown' and e['pointer']=='touch' and not e['primary']]
   if not second:
    dispatch('touchCancel');record('secondary touch cannot take ownership',None,reason='browser did not dispatch secondary native pointerdown',trace=events)
   else:
    secondary_ev=second[-1];assert secondary_ev['trusted']
    secondary=box_point(.76,.55,2);dispatch('touchMove',primary,secondary);frames(1);after_secondary_move=sample()
    primary=box_point(.25,.50,1);dispatch('touchMove',primary,secondary);frames(1);after_primary_move=sample()
    prim_moves=[e for e in trace() if e['type']=='pointermove' and e['id']==ev['id']];assert prim_moves and prim_moves[-1]['trusted']
    expected=marker_event(prim_moves[-1],after_primary_move['box'])
    # Chromium grants *implicit* capture to touch contacts even when an app
    # never requests it. Application ownership is retained primary capture,
    # only the primary explicit setPointerCapture call, and marker behavior.
    ok=ev['id'] in after_second['capture'] and ev['id'] in after_primary_move['capture'] and after_primary_move['explicitCaptures']==[ev['id']] and ev['id'] not in after_primary_move['explicitReleases'] and same(after_second['marker'],before['marker']) and same(after_secondary_move['marker'],before['marker']) and same(after_primary_move['marker'],expected)
    record('secondary touch cannot take ownership',ok and stable(after_primary_move),before=before,after_second=after_second,after_secondary_move=after_secondary_move,after_primary_move=after_primary_move,expected=expected,note='Native implicit capture for the secondary does not constitute application ownership; explicit capture/release calls and marker behavior are observed separately.',trace=trace())
    dispatch('touchCancel');frames(1);after_cancel=sample();cancels=[e for e in trace() if e['type']=='pointercancel']
    record('native touchCancel releases owned contact without another update',bool(cancels) and all(e['trusted'] for e in cancels) and not after_cancel['capture'] and same(after_cancel['marker'],after_primary_move['marker']) and stable(after_cancel),actual=after_cancel,trace=trace())
   # The RED baseline only needs the same native ownership probes; avoid rerunning heavy context restoration already qualified on C25.
   if arg.expect=='green':
    # Actual Info modal opens while a touch is captured. After close, old movement cannot revive.
    reset();q,ev=first_down();before=sample()
    page.get_by_role('button',name='Информация о ходе и шарах',exact=True).click()
    page.get_by_role('dialog',name='Информация и инструменты').wait_for()
    page.wait_for_function("document.querySelector('.club-spin-pad').disabled");frames(1);opened=sample()
    page.keyboard.press('Escape');page.wait_for_function("!document.querySelector('dialog:modal')&&!document.querySelector('.club-spin-pad').disabled");frames(1)
    q=box_point(.75,.5,1)
    try:dispatch('touchMove',q);dispatch('touchEnd')
    except Exception as e:
     # Browser may have natively cancelled all touch contact during modal activation.
     if 'Touch' not in str(e) and 'touch' not in str(e):raise
     dispatch('touchCancel')
    frames(1);after=sample()
    record('Info modal disables and retires capture; late old pointer cannot revive',opened['disabled'] and not opened['capture'] and not after['capture'] and same(before['marker'],after['marker']) and stable(after),before=before,open=opened,after=after,trace=trace())
    # Native focus/visibility transition via a real second document, not dispatched synthetic blur.
    other=ctx.new_page();other.goto(server.origin+'/qa-observer.html');page.bring_to_front();page.wait_for_function("document.visibilityState==='visible'")
    reset();q,ev=first_down();before=sample();other.bring_to_front()
    page.wait_for_timeout(350);events_before=life();blurred=sample()
    actual_blur=[e for e in events_before if e['trusted'] and (e['type']=='blur' or e['type']=='visibilitychange' and e['visibility']!='visible')]
    page.bring_to_front();page.wait_for_function("document.visibilityState==='visible'");frames(1)
    try:dispatch('touchMove',box_point(.75,.50,1));dispatch('touchEnd')
    except Exception as e:
     if 'Touch' not in str(e) and 'touch' not in str(e):raise
     dispatch('touchCancel')
    frames(1);after=sample()
    record('native browser tab blur/visibility retires capture and stale motion',None if not actual_blur else (not blurred['capture'] and not after['capture'] and same(after['marker'],before['marker']) and stable(after)),before=before,blurred=blurred,after=after,life=life(),trace=trace(),reason=None if actual_blur else 'headless browser did not emit trusted blur or visibility loss')
    other.close();page.bring_to_front()
    # Genuine WebGL loss/restore while pointer held; no engine/store injection.
    reset();q,ev=first_down();before=sample()
    supported=page.evaluate("""()=>{
     const c=document.querySelector('canvas'),gl=c.getContext('webgl2'),ext=gl?.getExtension('WEBGL_lose_context');
     if(!ext)return false;window.qaLoss={gl,ext,events:[]};for(const type of ['webglcontextlost','webglcontextrestored'])c.addEventListener(type,e=>qaLoss.events.push({type,trusted:e.isTrusted,prevented:e.defaultPrevented}));return true;
    }""")
    if not supported:
     dispatch('touchCancel');record('native graphics loss retires owned touch and restoration preserves game',None,reason='WEBGL_lose_context unavailable')
    else:
     page.evaluate('qaLoss.ext.loseContext()');page.wait_for_function('qaLoss.gl.isContextLost()')
     page.get_by_text('Партия на паузе',exact=True).wait_for();page.wait_for_function("document.querySelector('.club-spin-pad').disabled")
     lost=sample()
     try:dispatch('touchMove',box_point(.75,.50,1));dispatch('touchEnd')
     except Exception as e:
      if 'Touch' not in str(e) and 'touch' not in str(e):raise
      dispatch('touchCancel')
     after_stale=sample()
     page.evaluate('qaLoss.ext.restoreContext()');page.wait_for_function('!qaLoss.gl.isContextLost()')
     page.get_by_role('button',name='Продолжить партию',exact=True).tap()
     page.wait_for_function("!document.querySelector('.club-spin-pad').disabled&&window.__dalveter.phase==='aim'");frames(2)
     restored=sample();loss_events=page.evaluate('qaLoss.events')
     ok=lost['disabled'] and not lost['capture'] and same(before['marker'],after_stale['marker']) and same(before['marker'],restored['marker']) and not restored['capture'] and stable(restored)
     assert [e['type'] for e in loss_events[-2:]]==['webglcontextlost','webglcontextrestored'] and all(e['trusted'] for e in loss_events[-2:]) and loss_events[-2]['prevented']
     # New touch after explicit resume must work normally.
     clear();q,ev=first_down();now=sample();expected=marker_event(ev,now['box']);dispatch('touchEnd');frames(1);end=sample()
     record('native graphics loss retires owned touch and restoration preserves game',ok and same(end['marker'],expected) and not end['capture'] and stable(end),before=before,lost=lost,after_stale=after_stale,restored=restored,new_touch=end,expected=expected,loss_events=loss_events,screenshot=screenshot('graphics-restored'))
    # Real same-origin navigation, after React has attached its pagehide listener.
    reset();q,ev=first_down();before=sample()
    page.evaluate("""id=>window.addEventListener('pagehide',e=>{
      const pad=document.querySelector('.club-spin-pad');sessionStorage.setItem('qa-spin-pagehide',JSON.stringify({trusted:e.isTrusted,captured:pad?.hasPointerCapture(id)??false,releases:qaSpin.explicitReleases.slice()}));
    },{once:true})""",ev['id'])
    page.goto(server.origin+'/qa-observer.html')
    hidden=page.evaluate("JSON.parse(sessionStorage.getItem('qa-spin-pagehide')||'null')")
    record('trusted pagehide navigation retires the captured contact',None if hidden is None or not hidden.get('trusted') else not hidden['captured'],before=before,pagehide=hidden,reason='No trusted pagehide receipt' if hidden is None else None)
   assert not report['errors'] and not report['external'],(report['errors'],report['external'])
   ctx.close()
  failed=[r['name'] for r in report['cases'] if r['status']=='FAIL'];passed=sum(r['status']=='PASS' for r in report['cases'])
  report['counts']={'pass':passed,'fail':len(failed),'not_run':sum(r['status']=='NOT_RUN' for r in report['cases'])}
  if arg.expect=='red':
   report['expectation']='RED_CONFIRMED' if 'right mouse pointer denied' in failed else 'UNEXPECTED_RED_RESULT'
   assert report['expectation']=='RED_CONFIRMED',failed
  else:
   report['expectation']='GREEN_CONFIRMED' if not failed else 'UNEXPECTED_GREEN_FAILURE'
   assert not failed,failed
   # Required native primary, multipointer, cancellation and modal tests cannot silently skip.
   required={'right mouse pointer denied','secondary touch cannot take ownership','native touchCancel releases owned contact without another update','Info modal disables and retires capture; late old pointer cannot revive','native graphics loss retires owned touch and restoration preserves game'}
   assert required.issubset({r['name'] for r in report['cases'] if r['status']=='PASS'}),report['counts']
   report['status']='PASS'
 except BaseException as e:report['failure']=repr(e);traceback.print_exc();raise
 finally:server.stop();save()
 if arg.expect=='red':sys.exit(1) # explicit failing-before regression
if __name__=='__main__':main()
