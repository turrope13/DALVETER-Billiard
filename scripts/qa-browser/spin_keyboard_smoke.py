#!/usr/bin/env python3
"""Real production SpinPad keyboard, accessibility tree and touch smoke; no engine injection."""
import argparse,hashlib,importlib.metadata,json,math,sys,traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
NAME='Винт и оттяжка'
def main():
 assert __debug__
 parser=argparse.ArgumentParser(description=__doc__)
 for name in ('dist','runtime','qa-dir','output'):parser.add_argument('--'+name,required=True,type=Path)
 parser.add_argument('--only',action='append',choices=['320x568-100','320x568-200','568x320-100','568x320-200'])
 a=parser.parse_args();sys.path.insert(0,str(a.qa_dir.resolve()))
 from recover_browser import PIN,verify_runtime
 from smoke_browser import verify_dist
 from font_webgl_smoke import Loopback
 pin=json.loads(PIN.read_text());verify_runtime(a.runtime,pin['runtime']);assert importlib.metadata.version('playwright')==pin['playwright_version']
 digest=lambda b:hashlib.sha256(b).hexdigest()
 m=(a.dist/'offline-assets.json').read_bytes();w=(a.dist/'sw.js').read_bytes();version=json.loads(m)['version']
 files=verify_dist(a.dist,version,digest(m),digest(w));a.output.mkdir(exist_ok=False,parents=True)
 server=Loopback(files);errors=[];external=[];cases=[]
 report={'status':'FAIL','browser':pin['browser_version'],'build_version':version,'manifest_sha256':digest(m),'sw_sha256':digest(w),'cases':cases,'errors':errors,'external':external}
 def save():(a.output/'receipt.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
 def current(p):
  return p.evaluate("""()=>{
   const b=document.querySelector('.club-spin-pad'),m=b.querySelector('span[style]'),g=window.__dalveter,p=document.querySelector('#dv-power');
   const r=b.getBoundingClientRect(),s=getComputedStyle(b);
   return {marker:[parseFloat(m.style.left),parseFloat(m.style.top)],phase:g?.phase,shotTime:g?.shotTime,moving:g?.moving,speeds:g?.speeds(),power:p?.style.transform,
    box:{x:r.x,y:r.y,width:r.width,height:r.height},focus:document.activeElement===b,disabled:b.disabled,outline:[s.outlineStyle,s.outlineWidth,s.outlineColor],values:document.querySelector('#club-spin-values')?.textContent,
    hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),htmlFont:parseFloat(getComputedStyle(document.documentElement).fontSize)}
  }""")
 def marker(p,x,y):
  expected=[50+36*x,50-36*y]
  p.wait_for_function("""a=>{const m=document.querySelector('.club-spin-pad span[style]');return !!m&&Math.abs(parseFloat(m.style.left)-a[0])<0.7&&Math.abs(parseFloat(m.style.top)-a[1])<0.7}""",arg=expected,timeout=15000)
  return current(p)
 def stable(r,before):
  assert r['phase']=='aim' and not r['moving'] and r['speeds']==before['speeds'] and r['shotTime']==before['shotTime'] and r['power']=='scaleY(0)',r
 def focus_tab(p):
  for i in range(40):
   if p.evaluate("document.activeElement?.classList.contains('club-spin-pad')"):return i
   p.keyboard.press('Tab')
  raise AssertionError('Tab never reached spin')
 def ax(cdp):
  root=cdp.send('DOM.getDocument')['root']['nodeId'];node=cdp.send('DOM.querySelector',{'nodeId':root,'selector':'.club-spin-pad'})['nodeId']
  nodes=cdp.send('Accessibility.getPartialAXTree',{'nodeId':node,'fetchRelatives':False})['nodes']
  n=nodes[0];return {'role':n.get('role',{}).get('value'),'name':n.get('name',{}).get('value'),'description':n.get('description',{}).get('value'),'properties':{q['name']:q['value'].get('value') for q in n.get('properties',[])}}
 def snap(p,row,label):
  data=p.screenshot(timeout=30000);name=row['label']+'-'+label+'.png';(a.output/name).write_bytes(data);row.setdefault('screenshots',{})[name]=digest(data)
 def tap(p,name):p.get_by_role('button',name=name,exact=True).tap()
 try:
  with sync_playwright() as pw,pw.chromium.launch(executable_path=str(a.runtime/'chromium-headless-shell'),args=['--disable-background-networking','--use-angle=swiftshader','--enable-unsafe-swiftshader']) as br:
   assert br.version==pin['browser_version']
   for width,height,scale in [(320,568,100),(320,568,200),(568,320,100),(568,320,200)]:
    label=f'{width}x{height}-{scale}'
    if a.only and label not in a.only:continue
    row={'label':label,'checks':[]};cases.append(row)
    with br.new_context(viewport={'width':width,'height':height},reduced_motion='reduce',device_scale_factor=1,has_touch=True,service_workers='block',locale='ru-RU') as ctx:
     ctx.set_default_timeout(120000)
     def route(r):
      if r.request.url.startswith(server.origin+'/'):r.continue_()
      else:external.append(r.request.url);r.abort()
     ctx.route('**/*',route);p=ctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)))
     p.on('console',lambda msg:errors.append(msg.text[:240]) if msg.type=='error' or 'GL_INVALID_' in msg.text else None)
     p.goto(server.origin+'/');p.wait_for_function('window.__frames>2 || document.body.innerText.includes("3D-графика не запустилась")');assert p.evaluate("window.__frames>2"),p.locator("body").inner_text()
     if scale==200:p.evaluate("document.documentElement.style.fontSize='200%'")
     tap(p,'Тренировка');p.wait_for_function("window.__dalveter?.phase==='aim'")
     pad=p.get_by_role('button',name=NAME,exact=True);pad.wait_for()
     p.wait_for_function("document.querySelector('#dv-power')?.style.transform==='scaleY(0)'")
     # Observe actual user events, never patch engine or control state.
     p.evaluate("""()=>{window.spinTrace=[];for(const type of ['pointerdown','pointermove','pointerup','pointercancel','click','keydown','keyup'])document.addEventListener(type,e=>{
       if(e.target.closest?.('.club-spin-pad'))spinTrace.push({type,trusted:e.isTrusted,key:e.key??null,detail:e.detail??null,pointer:e.pointerType??null,x:e.clientX??null,y:e.clientY??null,buttons:e.buttons??null});
     },true)}""")
     start=marker(p,0,0);b=start['box'];assert start['hit'] and b['width']>=44 and b['height']>=44 and b['x']>=0 and b['y']>=0 and b['x']+b['width']<=width+.1 and b['y']+b['height']<=height+.1
     assert start['htmlFont']==(32 if scale==200 else 16)
     row['start']=start;row['checks'].append('target>=44px, visible, hit-test')
     row['tab_steps']=focus_tab(p);focused=current(p);assert focused['focus'] and focused['outline'][0]=='solid' and float(focused['outline'][1].replace('px',''))>=2
     cdp=ctx.new_cdp_session(p);a0=ax(cdp);assert a0['role']=='button' and a0['name']==NAME and 'Боковой винт: 0%' in a0['description'] and 'Вертикальный винт: 0%' in a0['description'] and 'Стрелки' in a0['description']
     assert a0['properties'].get('focusable') and a0['properties'].get('focused')
     row['a11y_initial']=a0;row['checks'].append('trusted Tab and visible focus; native accessible role, current values and instructions')
     for _ in range(3):p.keyboard.press('ArrowRight')
     for _ in range(4):p.keyboard.press('ArrowUp')
     state=marker(p,.3,.4);stable(state,start);a1=ax(cdp)
     assert 'правый 30%' in a1['description'] and 'накат 40%' in a1['description']
     row['after_keyboard']=state;row['a11y_changed']=a1;snap(p,row,'keyboard')
     for _ in range(15):p.keyboard.press('ArrowLeft')
     for _ in range(15):p.keyboard.press('ArrowDown')
     state=marker(p,-1,-1);stable(state,start)
     assert 'левый 100%' in state['values'] and 'оттяжка 100%' in state['values']
     row['checks'].append('trusted arrow keys change two marker axes, clamp at limits, no strike/power/ball motion')
     for reset in ('Home','Enter','Space'):
      p.keyboard.press('ArrowRight');p.keyboard.press('ArrowUp')
      if reset=='Space':
       p.keyboard.down('Space');p.wait_for_timeout(450);stable(current(p),start);p.keyboard.up('Space')
      else:p.keyboard.press(reset)
      stable(marker(p,0,0),start)
     row['checks'].append('Home, Enter, held Space reset both axes without charging/firing')
     # Native touch tap and drag preserve continuous coordinates, not keyboard quantization.
     def touch_to(x,y):
      p.touchscreen.tap(x,y)
      trace=p.evaluate('spinTrace')
      down=[e for e in trace if e['type']=='pointerdown' and e['pointer']=='touch'][-1]
      assert down['trusted'];return down
     b=current(p)['box'];d=touch_to(b['x']+b['width']*.75,b['y']+b['height']*.25)
     calc=lambda e: (max(-1,min(1,(e['x']-b['x'])/b['width']*2-1)),max(-1,min(1,1-(e['y']-b['y'])/b['height']*2)))
     x,y=calc(d);stable(marker(p,x,y),start)
     def native_touch(typ,x=None,y=None):cdp.send('Input.dispatchTouchEvent',{'type':typ,'touchPoints':[] if x is None else [{'x':x,'y':y}]})
     native_touch('touchStart',b['x']+b['width']*.5,b['y']+b['height']*.5)
     native_touch('touchMove',b['x']+b['width']*.15,b['y']+b['height']*.78);native_touch('touchEnd')
     last=[e for e in p.evaluate('spinTrace') if e['type']=='pointermove' and e['pointer']=='touch'][-1]
     assert last['trusted'] and last['buttons'];x,y=calc(last);stable(marker(p,x,y),start)
     trace=p.evaluate('spinTrace');assert all(e['trusted'] for e in trace)
     assert any(e['type']=='click' and e['detail']==0 for e in trace) and any(e['type']=='click' and e['detail']>=1 for e in trace)
     row['trace']=trace;row['checks'].append('trusted touch tap/drag preserve existing coordinate mapping and pointer click does not reset')
     snap(p,row,'touch')
     # In stable hand phase, button is genuinely disabled and native touch cannot move marker.
     tap(p,'Меню');p.wait_for_function("window.__dalveter.phase==='attract'");tap(p,'Девятка');p.wait_for_function("window.__dalveter.phase==='hand'")
     p.wait_for_function("document.querySelector('.club-spin-pad')?.disabled===true")
     disabled=current(p);a2=ax(cdp);assert a2['properties'].get('disabled') and not a2['properties'].get('focusable')
     b=disabled['box'];p.touchscreen.tap(b['x']+b['width']*.5,b['y']+b['height']*.5)
     pad.evaluate('e=>e.focus()');assert not current(p)['focus']
     assert current(p)['marker']==disabled['marker'] and current(p)['phase']=='hand'
     row['disabled']=disabled;row['a11y_disabled']=a2;row['checks'].append('hand phase native disabled semantics, cannot focus, touch does not change marker')
     row['status']='PASS';print('PASS',label,len(row['checks']),flush=True);save()
  assert not errors and not external,(errors,external)
  report['status']='PASS'
 except BaseException as e:report['failure']=repr(e);traceback.print_exc();raise
 finally:server.stop();save()
if __name__=='__main__':main()
